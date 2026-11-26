import { useEffect, useRef, useState, useCallback, useMemo } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import { useCallStore } from '../../store/useCallStore';
import { useChatStore } from '../../store/useChatStore';
import { useAuthStore } from '../../store/useAuthStore';
import { liveKitService, type ParticipantInfo } from '../../services/livekitService';
import { groupLiveKitService } from '../../services/groupLiveKitService';
import { useTranslation } from 'react-i18next';
import { VideoOff, X, Maximize2, Minimize2 } from 'lucide-react';
import type { RemoteTrack } from 'livekit-client';
import { Avatar } from '../common/Avatar';
import { CallVerificationBadge } from './CallVerificationBadge';
import { ScreenSharePickerModal } from './ScreenSharePickerModal';
import { generateKeyPair, generateChatId, getDirectChatId } from '../../lib/crypto';

import { GroupParticipantTile, ExpandedGroupParticipantTile } from './GroupParticipantTiles';
import { CallDualStreamView } from './CallDualStreamView';
import { CallWindowControls } from './CallWindowControls';

export const CallWindow = () => {
  const { t } = useTranslation();
  const activeCall = useCallStore((state) => state.activeCall);
  const callState = useCallStore((state) => state.callState);
  const isPreparing = callState === 'preparing';
  const isRinging = callState === 'ringing';
  const isConnecting = callState === 'connecting';
  const isConnected = callState === 'connected';
  const isEnded = callState === 'ended';
  const isMinimized = useCallStore((state) => state.isMinimized);
  const duration = useCallStore((state) => state.duration);
  const isMicEnabled = useCallStore((state) => state.isMicEnabled);
  const isVideoEnabled = useCallStore((state) => state.isVideoEnabled);
  const isScreenSharing = useCallStore((state) => state.isScreenSharing);
  const statusMessage = useCallStore((state) => state.statusMessage);
  const endCall = useCallStore((state) => state.endCall);
  const initiateCall = useCallStore((state) => state.initiateCall);
  const toggleMic = useCallStore((state) => state.toggleMic);
  const toggleVideo = useCallStore((state) => state.toggleVideo);
  const toggleScreenShare = useCallStore((state) => state.toggleScreenShare);
  const myNickname = useCallStore((state) => state.myNickname);
  const remoteScreenShareTrack = useCallStore((state) => state.remoteScreenShareTrack);

  const [isRemoteVideoActive, setIsRemoteVideoActive] = useState<boolean>(false);
  const [isLocalVideoActive, setIsLocalVideoActive] = useState<boolean>(false);
  const [isRemoteScreenShareActive, setIsRemoteScreenShareActive] = useState<boolean>(false);
  const [isFullscreen, setIsFullscreen] = useState<boolean>(false);
  const [hasCamera, setHasCamera] = useState<boolean>(false);
  const [expandedShare, setExpandedShare] = useState<'remote' | 'local' | null>(null);

  useEffect(() => {
    if (expandedShare === 'remote' && !isRemoteVideoActive && !isRemoteScreenShareActive) {
      setExpandedShare(null);
    }
    if (expandedShare === 'local' && !isScreenSharing) {
      setExpandedShare(null);
    }
  }, [expandedShare, isRemoteVideoActive, isRemoteScreenShareActive, isScreenSharing]);
  useEffect(() => {
    const checkDevices = async () => {
      try {
        if (!navigator.mediaDevices?.enumerateDevices) {
          setHasCamera(false);
          return;
        }
        const devices = await navigator.mediaDevices.enumerateDevices();
        const videoInputs = devices.filter((d) => d.kind === 'videoinput');
        setHasCamera(videoInputs.length > 0);
      } catch {
        setHasCamera(false);
      }
    };

    checkDevices();
    navigator.mediaDevices?.addEventListener?.('devicechange', checkDevices);
    return () => {
      navigator.mediaDevices?.removeEventListener?.('devicechange', checkDevices);
    };
  }, []);

  const chat = useChatStore((state) =>
    activeCall ? state.chats.find((c) => c.id === activeCall.chatId) : null
  );
  const isGroupCall = chat?.type === 'group' || activeCall?.chatType === 'group' || Boolean(activeCall?.roomName?.startsWith('group-call-'));
  const otherName = chat?.name || activeCall?.chatId || '';
  const otherAvatar = chat?.avatarUrl || null;
  const [groupParticipants, setGroupParticipants] = useState<ParticipantInfo[]>([]);
  const [expandedGroupParticipant, setExpandedGroupParticipant] = useState<ParticipantInfo | null>(null);

  const formatParticipantsCount = useCallback((count: number) => {
    const mod10 = count % 10;
    const mod100 = count % 100;
    if (mod100 >= 11 && mod100 <= 19) {
      return t('call.participants_other', { count, defaultValue: `${count} участников` });
    }
    if (mod10 === 1) {
      return t('call.participants_1', { count, defaultValue: `${count} участник` });
    }
    if (mod10 >= 2 && mod10 <= 4) {
      return t('call.participants_2_4', { count, defaultValue: `${count} участника` });
    }
    return t('call.participants_other', { count, defaultValue: `${count} участников` });
  }, [t]);

  const handleOpenChat = useCallback((participant: ParticipantInfo) => {
    if (participant.isLocal) return;
    const memberInfo: any = chat?.members?.find(
      (m: any) =>
        (m.userCode && (m.userCode === participant.identity || participant.identity.includes(m.userCode))) ||
        (m.user_code && (m.user_code === participant.identity || participant.identity.includes(m.user_code))) ||
        (m.userId && (m.userId === participant.identity || participant.identity.includes(m.userId))) ||
        (m.user_id && (m.user_id === participant.identity || participant.identity.includes(m.user_id)))
    );
    const candidateCodes = new Set<string>();
    if (memberInfo?.userCode) candidateCodes.add(memberInfo.userCode);
    if (memberInfo?.user_code) candidateCodes.add(memberInfo.user_code);
    if (memberInfo?.userId) candidateCodes.add(memberInfo.userId);
    if (memberInfo?.user_id) candidateCodes.add(memberInfo.user_id);
    if (participant.identity) candidateCodes.add(participant.identity);

    const myCode = useChatStore.getState().myCode;
    const myUid = useAuthStore.getState().userId;
    const myIds = [myCode, myUid].filter((x): x is string => typeof x === 'string' && x.length > 0);
    myIds.forEach((id) => candidateCodes.delete(id));
    if (candidateCodes.size === 0) return;

    const targetAvatar = memberInfo?.avatarUrl || memberInfo?.avatar_url || (participant as any)?.avatarUrl || null;
    const candidates = Array.from(candidateCodes);
    const target36 = candidates.find((c) => c.length === 36);
    const targetCode = target36 || candidates.find((c) => c.length !== 64) || candidates[0];
    if (!targetCode) return;

    const directChatIds = new Set<string>();
    for (const myId of myIds) {
      for (const code of candidates) {
        directChatIds.add(getDirectChatId(myId, code));
      }
    }

    const chatStore = useChatStore.getState();
    const matchingChats = chatStore.chats.filter(
      (c) =>
        c.type === 'private' &&
        c.id !== 'notes' &&
        (directChatIds.has(c.id) ||
          (c.peerCode && candidateCodes.has(c.peerCode)) ||
          (c.originalPeerCode && candidateCodes.has(c.originalPeerCode)) ||
          ((c as any).userId && candidateCodes.has((c as any).userId)) ||
          (targetAvatar && c.avatarUrl && c.avatarUrl === targetAvatar))
    );
    const existing = matchingChats.find((c) => c.peerCode && c.peerCode.length === 36) || matchingChats[0];

    if (existing) {
      matchingChats.forEach((c) => {
        if (c.id !== existing.id && c.peerCode && c.peerCode.length === 64) {
          chatStore.deleteChat(c.id);
        }
      });
      chatStore.setActiveChat(existing.id);
    } else {
      const myKeys = generateKeyPair();
      const preferredMyId = myCode || myIds.find((id) => id.length === 36) || myIds[0];
      const newChatId = (preferredMyId && targetCode) ? getDirectChatId(preferredMyId, targetCode) : generateChatId();
      chatStore.addChat({
        id: newChatId,
        type: 'private',
        name: participant.name || memberInfo?.nickname || 'User',
        lastMsg: '',
        online: false,
        isChatInitiator: true,
        sharedSecret: myKeys.privateKey,
        avatarUrl: memberInfo?.avatarUrl || memberInfo?.avatar_url || undefined,
        peerCode: targetCode,
        originalPeerCode: targetCode,
      });
      chatStore.setActiveChat(newChatId);
    }
    useCallStore.getState().setMinimized(true);
    try {
      (window as any).orbita?.showWindow?.();
    } catch {}
  }, [chat?.members]);

  useEffect(() => {
    if (!isConnected || !isGroupCall) return;
    const updateList = () => {
      setGroupParticipants(groupLiveKitService.getParticipants());
    };
    updateList();
    groupLiveKitService.on('participantsChanged', updateList);
    groupLiveKitService.on('activeSpeakersChanged', updateList);
    groupLiveKitService.on('trackSubscribed', updateList);
    groupLiveKitService.on('trackUnsubscribed', updateList);
    groupLiveKitService.on('trackMuted', updateList);
    groupLiveKitService.on('trackUnmuted', updateList);
    groupLiveKitService.on('cameraChanged', updateList);
    groupLiveKitService.on('screenShareChanged', updateList);
    groupLiveKitService.on('remoteScreenShareChanged', updateList);
    return () => {
      groupLiveKitService.off('participantsChanged', updateList);
      groupLiveKitService.off('activeSpeakersChanged', updateList);
      groupLiveKitService.off('trackSubscribed', updateList);
      groupLiveKitService.off('trackUnsubscribed', updateList);
      groupLiveKitService.off('trackMuted', updateList);
      groupLiveKitService.off('trackUnmuted', updateList);
      groupLiveKitService.off('cameraChanged', updateList);
      groupLiveKitService.off('screenShareChanged', updateList);
      groupLiveKitService.off('remoteScreenShareChanged', updateList);
    };
  }, [isConnected, isGroupCall]);

  const allGroupParticipants = useMemo(() => {
    if (groupParticipants.length > 0) return groupParticipants;
    return [{
      identity: myNickname || 'local',
      name: myNickname || 'Вы',
      audioEnabled: isMicEnabled,
      videoEnabled: isVideoEnabled,
      screenShareEnabled: isScreenSharing,
      isSpeaking: false,
      isLocal: true,
    }];
  }, [groupParticipants, myNickname, isMicEnabled, isVideoEnabled, isScreenSharing]);

  useEffect(() => {
    if (expandedGroupParticipant) {
      const current = allGroupParticipants.find((p) => p.identity === expandedGroupParticipant.identity);
      if (!current) {
        setExpandedGroupParticipant(null);
      } else if (current !== expandedGroupParticipant) {
        setExpandedGroupParticipant(current);
      }
    }
  }, [allGroupParticipants, expandedGroupParticipant]);

  const remoteAudioContainerRef = useRef<HTMLDivElement>(null);
  const remoteVideoRef = useRef<HTMLVideoElement>(null);
  const bgVideoRef = useRef<HTMLVideoElement>(null);
  const localVideoRef = useRef<HTMLVideoElement>(null);
  const remoteScreenShareRef = useRef<HTMLVideoElement>(null);
  const localScreenShareRef = useRef<HTMLVideoElement>(null);
  const callContainerRef = useRef<HTMLDivElement>(null);
  const previewStreamRef = useRef<MediaStream | null>(null);
  const attachedElements = useRef<Map<string, HTMLMediaElement>>(new Map());

  const attachRemoteScreenShare = useCallback((el: HTMLVideoElement | null) => {
    remoteScreenShareRef.current = el;
    if (el) {
      const track = liveKitService.getRemoteScreenShareTrack();
      if (track) track.attach(el);
    }
  }, []);

  const attachLocalScreenShare = useCallback((el: HTMLVideoElement | null) => {
    localScreenShareRef.current = el;
    if (el) {
      const track = liveKitService.getScreenShareTrack();
      if (track) track.attach(el);
    }
  }, []);

  const attachLocalVideo = useCallback((el: HTMLVideoElement | null) => {
    localVideoRef.current = el;
    if (el) {
      const track = liveKitService.getLocalVideoTrack();
      if (track) track.attach(el);
    }
  }, []);

  const attachRemoteVideo = useCallback((el: HTMLVideoElement | null) => {
    remoteVideoRef.current = el;
    if (el) {
      const track = liveKitService.getRemoteVideoTrack();
      if (track) track.attach(el);
    }
  }, []);



  const hasLocalScreenShare = (isConnected || isConnecting) && isScreenSharing;
  const hasRemoteStream = isRemoteVideoActive || isRemoteScreenShareActive;
  const isDualStream = hasRemoteStream && hasLocalScreenShare;
  const hasAnyActiveStream = hasRemoteStream || hasLocalScreenShare;

  const currentRoomName = activeCall?.roomName;
  const prevRoomRef = useRef<string | null>(null);

  useEffect(() => {
    if (currentRoomName !== prevRoomRef.current) {
      prevRoomRef.current = currentRoomName || null;
      setIsRemoteVideoActive(false);
      setIsLocalVideoActive(false);
      setIsRemoteScreenShareActive(false);
      setIsFullscreen(false);
      setExpandedShare(null);
      setLocalDuration(0);
    }
  }, [currentRoomName]);

  useEffect(() => {
    if (!isConnected && !isConnecting) {
      setIsRemoteVideoActive(false);
      setIsLocalVideoActive(false);
      setIsRemoteScreenShareActive(false);
      setIsFullscreen(false);
      setExpandedShare(null);
    }
  }, [isConnected, isConnecting]);

  const [localDuration, setLocalDuration] = useState<number>(0);

  useEffect(() => {
    if (!isConnected) {
      setLocalDuration(duration);
      return;
    }
    const start = activeCall?.startTime && activeCall.startTime > 0 ? activeCall.startTime : Date.now();
    const tick = () => {
      setLocalDuration(Math.max(0, Math.floor((Date.now() - start) / 1000)));
    };
    tick();
    const interval = setInterval(tick, 1000);
    return () => clearInterval(interval);
  }, [isConnected, activeCall?.startTime, duration]);

  useEffect(() => {
    if (isRemoteScreenShareActive && remoteScreenShareRef.current) {
      const track = liveKitService.getRemoteScreenShareTrack();
      if (track) {
        track.attach(remoteScreenShareRef.current);
      }
    }
  }, [isRemoteScreenShareActive]);

  useEffect(() => {
    if (isRemoteVideoActive && remoteVideoRef.current) {
      const track = liveKitService.getRemoteVideoTrack();
      if (track) {
        track.attach(remoteVideoRef.current);
        if (bgVideoRef.current) {
          track.attach(bgVideoRef.current);
        }
      }
    }
  }, [isRemoteVideoActive]);

  const handleToggleFullscreen = useCallback(() => {
    if (!document.fullscreenElement) {
      callContainerRef.current?.requestFullscreen?.().catch(() => {});
      setIsFullscreen(true);
    } else {
      document.exitFullscreen?.().catch(() => {});
      setIsFullscreen(false);
    }
  }, []);

  useEffect(() => {
    const handleFsChange = () => {
      setIsFullscreen(!!document.fullscreenElement);
    };
    document.addEventListener('fullscreenchange', handleFsChange);
    return () => document.removeEventListener('fullscreenchange', handleFsChange);
  }, []);

  useEffect(() => {
    const handleTrackSubscribed = (track: RemoteTrack) => {
      if (track.kind === 'video') {
        if (track.source === 'screen_share') {
          setIsRemoteScreenShareActive(true);
          if (remoteScreenShareRef.current) {
            track.attach(remoteScreenShareRef.current);
          }
        } else {
          setIsRemoteVideoActive(true);
          if (remoteVideoRef.current) {
            track.attach(remoteVideoRef.current);
          }
          if (bgVideoRef.current) {
            track.attach(bgVideoRef.current);
          }
        }
      }
    };

    const handleTrackUnsubscribed = (track: RemoteTrack) => {
      if (track.kind === 'video') {
        if (track.source === 'screen_share') {
          if (remoteScreenShareRef.current) {
            track.detach(remoteScreenShareRef.current);
          }
          setIsRemoteScreenShareActive(false);
        } else {
          if (remoteVideoRef.current) {
            track.detach(remoteVideoRef.current);
          }
          if (bgVideoRef.current) {
            track.detach(bgVideoRef.current);
          }
          setIsRemoteVideoActive(false);
        }
      }
    };

    const handleTrackMuted = () => {
      const track = liveKitService.getRemoteVideoTrack();
      setIsRemoteVideoActive(!!(track && !track.isMuted));
      const sTrack = liveKitService.getRemoteScreenShareTrack();
      setIsRemoteScreenShareActive(!!(sTrack && !sTrack.isMuted));
    };

    const handleTrackUnmuted = () => {
      const track = liveKitService.getRemoteVideoTrack();
      if (track && remoteVideoRef.current) {
        track.attach(remoteVideoRef.current);
        if (bgVideoRef.current) {
          track.attach(bgVideoRef.current);
        }
        setIsRemoteVideoActive(true);
      }
      const sTrack = liveKitService.getRemoteScreenShareTrack();
      if (sTrack && remoteScreenShareRef.current) {
        sTrack.attach(remoteScreenShareRef.current);
        setIsRemoteScreenShareActive(true);
      }
    };

    liveKitService.on('trackSubscribed', handleTrackSubscribed);
    liveKitService.on('trackUnsubscribed', handleTrackUnsubscribed);
    liveKitService.on('trackMuted', handleTrackMuted);
    liveKitService.on('trackUnmuted', handleTrackUnmuted);

    return () => {
      liveKitService.off('trackSubscribed', handleTrackSubscribed);
      liveKitService.off('trackUnsubscribed', handleTrackUnsubscribed);
      liveKitService.off('trackMuted', handleTrackMuted);
      liveKitService.off('trackUnmuted', handleTrackUnmuted);
      attachedElements.current.forEach((el) => el.remove());
      attachedElements.current.clear();
      if (remoteVideoRef.current) {
        const track = liveKitService.getRemoteVideoTrack();
        if (track) {
          track.detach(remoteVideoRef.current);
          if (bgVideoRef.current) {
            track.detach(bgVideoRef.current);
          }
        }
      }
      if (remoteScreenShareRef.current) {
        const sTrack = liveKitService.getRemoteScreenShareTrack();
        if (sTrack) {
          sTrack.detach(remoteScreenShareRef.current);
        }
      }
    };
  }, []);

  useEffect(() => {
    if (!isConnected) {
      setIsRemoteVideoActive(false);
      setIsRemoteScreenShareActive(false);
      return;
    }
    const sTrack = liveKitService.getRemoteScreenShareTrack();
    if (sTrack && !sTrack.isMuted && remoteScreenShareRef.current) {
      sTrack.attach(remoteScreenShareRef.current);
      setIsRemoteScreenShareActive(true);
    }
    const track = liveKitService.getRemoteVideoTrack();
    if (track && !track.isMuted && remoteVideoRef.current) {
      track.attach(remoteVideoRef.current);
      if (bgVideoRef.current && (!sTrack || sTrack.isMuted)) {
        track.attach(bgVideoRef.current);
      }
      setIsRemoteVideoActive(true);
    }
  }, [isConnected]);

  useEffect(() => {
    if (!bgVideoRef.current) return;
    if (isRemoteScreenShareActive) {
      if (bgVideoRef.current.srcObject) {
        bgVideoRef.current.srcObject = null;
      }
    } else if (isRemoteVideoActive) {
      const track = liveKitService.getRemoteVideoTrack();
      if (track) {
        if (remoteVideoRef.current) track.attach(remoteVideoRef.current);
        track.attach(bgVideoRef.current);
      }
    }
  }, [isRemoteScreenShareActive, isRemoteVideoActive]);

  useEffect(() => {
    if (remoteScreenShareTrack) {
      if (remoteScreenShareRef.current) remoteScreenShareTrack.attach(remoteScreenShareRef.current);
      if (bgVideoRef.current) bgVideoRef.current.srcObject = null;
      setIsRemoteScreenShareActive(true);
    } else {
      setIsRemoteScreenShareActive(false);
      if (bgVideoRef.current) {
        bgVideoRef.current.srcObject = null;
        const rTrack = liveKitService.getRemoteVideoTrack();
        if (rTrack && !rTrack.isMuted) rTrack.attach(bgVideoRef.current);
      }
    }
  }, [remoteScreenShareTrack]);

  useEffect(() => {
    if (!isConnected || !isScreenSharing) {
      if (localScreenShareRef.current) {
        const track = liveKitService.getScreenShareTrack();
        if (track) track.detach(localScreenShareRef.current);
      }
      return;
    }
    const track = liveKitService.getScreenShareTrack();
    if (track && localScreenShareRef.current) {
      track.attach(localScreenShareRef.current);
    }
    const onScreenChanged = (enabled: boolean, tr: any) => {
      if (enabled && tr && localScreenShareRef.current) {
        tr.attach(localScreenShareRef.current);
      } else if (!enabled && localScreenShareRef.current) {
        tr?.detach(localScreenShareRef.current);
      }
    };
    liveKitService.on('screenShareChanged', onScreenChanged);
    return () => {
      liveKitService.off('screenShareChanged', onScreenChanged);
      if (localScreenShareRef.current && track) {
        track.detach(localScreenShareRef.current);
      }
    };
  }, [isConnected, isScreenSharing]);

  useEffect(() => {
    if (isRemoteScreenShareActive && remoteScreenShareRef.current) {
      const track = liveKitService.getRemoteScreenShareTrack();
      if (track) track.attach(remoteScreenShareRef.current);
    }
    if (hasLocalScreenShare && localScreenShareRef.current) {
      const track = liveKitService.getScreenShareTrack();
      if (track) track.attach(localScreenShareRef.current);
    }
    if (isLocalVideoActive && localVideoRef.current) {
      const track = liveKitService.getLocalVideoTrack();
      if (track) track.attach(localVideoRef.current);
    }
    if (isRemoteVideoActive && remoteVideoRef.current) {
      const track = liveKitService.getRemoteVideoTrack();
      if (track) track.attach(remoteVideoRef.current);
    }
  }, [isRemoteScreenShareActive, hasLocalScreenShare, isLocalVideoActive, isRemoteVideoActive, isDualStream, expandedShare]);

  useEffect(() => {
    if (!isConnected) return;
    const attachLocal = () => {
      if (isVideoEnabled) {
        const track = liveKitService.getLocalVideoTrack();
        if (track && localVideoRef.current) {
          track.attach(localVideoRef.current);
          setIsLocalVideoActive(true);
        } else {
          setIsLocalVideoActive(false);
        }
      } else {
        const track = liveKitService.getLocalVideoTrack();
        if (track && localVideoRef.current) {
          track.detach(localVideoRef.current);
        }
        setIsLocalVideoActive(false);
      }
    };
    attachLocal();
    liveKitService.on('cameraChanged', attachLocal);
    return () => {
      liveKitService.off('cameraChanged', attachLocal);
      const track = liveKitService.getLocalVideoTrack();
      if (track && localVideoRef.current) {
        track.detach(localVideoRef.current);
      }
    };
  }, [isConnected, isVideoEnabled]);

  useEffect(() => {
    if (isConnected || isPreparing) {
      if (previewStreamRef.current) {
        previewStreamRef.current.getTracks().forEach((t) => t.stop());
        previewStreamRef.current = null;
      }
      if (isPreparing) {
        setIsLocalVideoActive(false);
      }
      return;
    }
    if (!isVideoEnabled) {
      if (previewStreamRef.current) {
        previewStreamRef.current.getTracks().forEach((t) => t.stop());
        previewStreamRef.current = null;
      }
      setIsLocalVideoActive(false);
      return;
    }
    let cancelled = false;
    navigator.mediaDevices
      ?.getUserMedia({
        video: { width: { ideal: 1920 }, height: { ideal: 1080 }, frameRate: { ideal: 60 }, facingMode: 'user' },
        audio: false,
      })
      .then((stream) => {
        if (cancelled) {
          stream.getTracks().forEach((t) => t.stop());
          return;
        }
        previewStreamRef.current = stream;
        if (localVideoRef.current) {
          localVideoRef.current.srcObject = stream;
          localVideoRef.current.play().catch(() => {});
        }
        setIsLocalVideoActive(true);
      })
      .catch(() => {
        setIsLocalVideoActive(false);
      });

    return () => {
      cancelled = true;
      if (previewStreamRef.current) {
        previewStreamRef.current.getTracks().forEach((t) => t.stop());
        previewStreamRef.current = null;
      }
    };
  }, [isConnected, isPreparing, isVideoEnabled]);

  if (!activeCall) return null;
  if (activeCall.chatId?.startsWith('lobby_') || activeCall.roomName?.startsWith('lobby-voice-')) return null;

  const formatDuration = (seconds: number) => {
    const totalSecs = Math.max(0, Math.floor(seconds));
    const h = Math.floor(totalSecs / 3600);
    const m = Math.floor((totalSecs % 3600) / 60);
    const s = Math.floor(totalSecs % 60);
    if (h > 0) {
      return `${h.toString().padStart(2, '0')}:${m.toString().padStart(2, '0')}:${s.toString().padStart(2, '0')}`;
    }
    return `${m.toString().padStart(2, '0')}:${s.toString().padStart(2, '0')}`;
  };

  const handleCancel = () => {
    endCall();
  };

  const handleCall = () => {
    initiateCall();
  };

  if (callState === 'ringing' && activeCall.direction === 'incoming') {
    return (
      <AnimatePresence>
        <motion.div
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          className="fixed inset-0 z-[400] flex items-center justify-center p-4 bg-black/55 backdrop-blur-sm select-none"
          style={{
            userSelect: 'none',
            WebkitUserSelect: 'none',
          }}
        >
          <div ref={remoteAudioContainerRef} style={{ display: 'none' }} />
          <div
            className="relative w-full max-w-[440px] h-[80vh] max-h-[640px] rounded-2xl overflow-hidden shadow-2xl flex flex-col items-center justify-between isolate"
            style={{
              background: 'linear-gradient(160deg, #1b2432 0%, #141720 100%)',
            }}
          >
            <div className="absolute inset-0 z-0 pointer-events-none" style={{ transform: 'scale(1.1)' }}>
              <Avatar
                src={otherAvatar}
                alt={otherName}
                className="w-full h-full object-cover pointer-events-none"
                style={{ fontSize: '120px', borderRadius: 0 }}
              />
            </div>
            <div
              className="absolute inset-0 z-[1] pointer-events-none"
              style={{
                background: 'linear-gradient(180deg, rgba(0, 0, 0, 0.36) 0%, rgba(0, 0, 0, 0.14) 45%, rgba(0, 0, 0, 0.56) 100%)',
              }}
            />
            <div
              className="relative z-10 w-full flex flex-col items-center pt-16 pb-8 px-6 text-white select-none"
              style={{
                background: 'linear-gradient(180deg, rgba(0, 0, 0, 0.24) 0%, transparent 100%)',
              }}
            >
              <h2 className="text-2xl font-semibold tracking-tight text-white text-center drop-shadow-sm">
                {otherName}
              </h2>
              <p className="mt-1.5 text-sm font-medium text-white/85 text-center drop-shadow-sm">
                {activeCall.callType === 'video' ? t('call.incoming_video_call') : t('call.incoming_audio_call')}
              </p>
            </div>
            <div className="relative z-20 pb-6 pt-2">
              <CallWindowControls
                isIncoming
                isPreparing={false}
                isRinging={false}
                isConnecting={false}
                isConnected={false}
                isEnded={false}
                isMicEnabled={isMicEnabled}
                isVideoEnabled={isVideoEnabled}
                hasLocalScreenShare={false}
                sendAction={(act) => {
                  if (act === 'answerCall' && myNickname) {
                    useCallStore.getState().answerCall(myNickname);
                  }
                }}
                handleToggleMic={() => toggleMic()}
                handleToggleVideo={() => toggleVideo()}
                handleToggleScreenShare={() => toggleScreenShare()}
                handleHangupOrCancel={() => useCallStore.getState().rejectCall()}
              />
            </div>
          </div>
        </motion.div>
      </AnimatePresence>
    );
  }

  const handleMinimizeModal = () => {
    if (isEnded) {
      handleCancel();
    } else {
      useCallStore.getState().setMinimized(true);
    }
  };

  return (
    <div
      className={`fixed inset-0 z-[400] flex items-center justify-center select-none ${isFullscreen ? 'p-0 bg-black' : 'p-4 bg-black/55 backdrop-blur-sm'}`}
      style={{
        display: isMinimized ? 'none' : 'flex',
        userSelect: 'none',
        WebkitUserSelect: 'none',
      }}
      onClick={handleMinimizeModal}
    >
      <div
        ref={callContainerRef}
        onClick={(e) => e.stopPropagation()}
        className={`relative flex flex-col items-center justify-between overflow-hidden isolate shadow-2xl ${
          isFullscreen
            ? 'w-full h-full max-w-none max-h-none rounded-none'
            : 'w-full max-w-[440px] h-[80vh] max-h-[640px] rounded-2xl'
        }`}
        style={{
          background: 'linear-gradient(160deg, #1b2432 0%, #141720 100%)',
        }}
      >
        <div ref={remoteAudioContainerRef} style={{ display: 'none' }} />

        {!isGroupCall && (
          <div
            className="absolute inset-0 z-0 pointer-events-none transition-all duration-300"
            style={{
              transform: 'scale(1.1)',
              filter: hasAnyActiveStream ? 'blur(10px)' : undefined,
            }}
          >
            <Avatar
              src={otherAvatar}
              alt={otherName}
              className="w-full h-full object-cover pointer-events-none"
              style={{ fontSize: '120px', borderRadius: 0 }}
            />
          </div>
        )}

        <div
          className="absolute inset-0 z-[1] pointer-events-none"
          style={{
            background: 'linear-gradient(180deg, rgba(0, 0, 0, 0.34) 0%, rgba(0, 0, 0, 0.14) 45%, rgba(0, 0, 0, 0.56) 100%)',
          }}
        />

        {!isGroupCall && (isDualStream || hasRemoteStream || hasLocalScreenShare) && (
          <div className="absolute inset-0 z-[2] flex items-center justify-center bg-black/85">
            {isDualStream ? (
              <CallDualStreamView
                expandedShare={expandedShare}
                setExpandedShare={setExpandedShare}
                isRemoteScreenShareActive={isRemoteScreenShareActive}
                isRemoteVideoActive={isRemoteVideoActive}
                otherName={otherName}
                attachRemoteScreenShare={attachRemoteScreenShare}
                attachRemoteVideo={attachRemoteVideo}
                attachLocalScreenShare={attachLocalScreenShare}
              />
            ) : hasRemoteStream ? (
              <>
                <video
                  ref={attachRemoteScreenShare}
                  autoPlay
                  playsInline
                  muted
                  onClick={() => setExpandedShare(expandedShare === 'remote' ? null : 'remote')}
                  className="w-full h-full object-contain cursor-pointer"
                  style={{ display: isRemoteScreenShareActive ? 'block' : 'none' }}
                />
                <video
                  ref={attachRemoteVideo}
                  autoPlay
                  playsInline
                  muted
                  onClick={() => setExpandedShare(expandedShare === 'remote' ? null : 'remote')}
                  className={`w-full h-full cursor-pointer ${expandedShare === 'remote' ? 'object-contain' : 'object-cover'}`}
                  style={{ display: !isRemoteScreenShareActive && isRemoteVideoActive ? 'block' : 'none' }}
                />
              </>
            ) : hasLocalScreenShare ? (
              <video
                ref={attachLocalScreenShare}
                autoPlay
                playsInline
                muted
                className="w-full h-full object-contain"
              />
            ) : null}
          </div>
        )}

        <div className="absolute top-0 left-0 right-0 z-30 flex items-center justify-between p-3 pointer-events-none">
          <button
            type="button"
            onClick={handleToggleFullscreen}
            aria-label={isFullscreen ? t('call.exit_fullscreen') : t('call.fullscreen')}
            className="pointer-events-auto w-9 h-9 rounded-full flex items-center justify-center border-0 outline-none cursor-pointer text-white transition-colors"
            style={{ backgroundColor: 'rgba(0, 0, 0, 0.25)' }}
          >
            {isFullscreen ? <Minimize2 size={18} /> : <Maximize2 size={18} />}
          </button>

          {isConnected && !isGroupCall && activeCall?.verificationEmojis && activeCall.verificationEmojis.length === 4 && (
            <div className="pointer-events-auto">
              <CallVerificationBadge emojis={activeCall.verificationEmojis} peerName={otherName} />
            </div>
          )}

          <button
            type="button"
            onClick={handleMinimizeModal}
            aria-label={isEnded ? t('call.close') : t('call.minimize')}
            className="pointer-events-auto w-9 h-9 rounded-full flex items-center justify-center border-0 outline-none cursor-pointer text-white transition-colors"
            style={{ backgroundColor: 'rgba(0, 0, 0, 0.25)' }}
          >
            <X size={18} />
          </button>
        </div>

        <AnimatePresence>
          {!isGroupCall && isLocalVideoActive && (
            <motion.div
              initial={{ opacity: 0, scale: 0.85 }}
              animate={{ opacity: 1, scale: 1 }}
              exit={{ opacity: 0, scale: 0.85 }}
              drag
              dragConstraints={{ top: -200, left: -240, right: 0, bottom: 0 }}
              dragElastic={0.05}
              className="absolute right-4 bottom-[6.75rem] z-[25] w-32 h-44 sm:w-36 sm:h-48 rounded-xl overflow-hidden shadow-2xl bg-black/75 cursor-grab active:cursor-grabbing select-none"
            >
              <video
                ref={attachLocalVideo}
                autoPlay
                playsInline
                muted
                className="w-full h-full object-cover -scale-x-100"
              />
            </motion.div>
          )}
          {!isGroupCall && isVideoEnabled && !hasCamera && (
            <motion.div
              initial={{ opacity: 0, scale: 0.9 }}
              animate={{ opacity: 1, scale: 1 }}
              exit={{ opacity: 0, scale: 0.9 }}
              className="absolute top-16 right-4 z-[25] w-44 rounded-xl shadow-2xl bg-black/80 backdrop-blur-md p-3 flex flex-col items-center justify-center text-center select-none"
            >
              <VideoOff size={24} className="text-amber-400 mb-1.5" />
              <span className="text-xs font-medium text-white/90 leading-snug">
                {t('call.no_camera_available')}
              </span>
            </motion.div>
          )}
        </AnimatePresence>

        {isGroupCall ? (
          <div className="relative z-10 w-full flex-1 flex flex-col items-center min-h-0 pt-14 px-3 overflow-hidden">
            {isConnected && (
              <div
                className="inline-flex flex-col items-center justify-center select-none px-4 py-1.5 rounded-full mb-2"
                style={{
                  backgroundColor: 'rgba(0, 0, 0, 0.25)',
                  backdropFilter: 'blur(12px)',
                }}
              >
                <div className="text-xs font-semibold text-white truncate max-w-[200px] leading-tight">
                  {chat?.name || t('call.group_call')}
                </div>
                <div className="text-[11px] font-medium text-white/75 flex items-center gap-1.5 mt-0.5">
                  <span>{formatParticipantsCount(allGroupParticipants.length)}</span>
                  <span className="opacity-50">·</span>
                  <span className="font-mono">{formatDuration(localDuration > 0 ? localDuration : duration)}</span>
                </div>
              </div>
            )}
            {expandedGroupParticipant ? (
              <div className="fixed inset-0 z-40 bg-black flex items-center justify-center p-3 sm:p-5 select-none">
                <div className="relative w-full h-full flex items-center justify-center">
                  <ExpandedGroupParticipantTile
                    participant={expandedGroupParticipant}
                    chatMembers={chat?.members}
                    isLocalVideoActive={isLocalVideoActive}
                    isScreenSharing={isScreenSharing}
                    isMicEnabled={isMicEnabled}
                    onAvatarClick={handleOpenChat}
                  />
                  <button
                    type="button"
                    onClick={() => setExpandedGroupParticipant(null)}
                    aria-label={t('call.exit_fullscreen')}
                    className="absolute top-4 right-4 z-50 p-2.5 rounded-xl bg-black/60 hover:bg-black/80 text-white/90 transition-all border-0 cursor-pointer"
                  >
                    <Minimize2 size={20} />
                  </button>
                </div>
              </div>
            ) : (
              <div className="w-full h-full flex-1 flex flex-col items-center justify-start sm:justify-center p-2 min-h-0 overflow-y-auto custom-scrollbar">
                <div className={`grid gap-3 w-full mx-auto items-center justify-center py-2 ${
                  allGroupParticipants.length <= 1 ? 'grid-cols-1 max-w-sm' :
                  allGroupParticipants.length <= 4 ? 'grid-cols-1 sm:grid-cols-2 max-w-3xl' :
                  'grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 max-w-4xl'
                }`}>
                  {allGroupParticipants.map((p) => (
                    <GroupParticipantTile
                      key={p.identity}
                      participant={p}
                      chatMembers={chat?.members}
                      isLocalVideoActive={isLocalVideoActive}
                      isScreenSharing={isScreenSharing}
                      isMicEnabled={isMicEnabled}
                      onTileClick={(part) => setExpandedGroupParticipant(part)}
                      onAvatarClick={handleOpenChat}
                    />
                  ))}
                </div>
              </div>
            )}
          </div>
        ) : (
          <div
            className="relative z-10 w-full flex flex-col items-center pt-16 pb-8 px-6 text-white pointer-events-none select-none"
            style={{
              background: 'linear-gradient(180deg, rgba(0, 0, 0, 0.24) 0%, transparent 100%)',
            }}
          >
            <h1 className="text-2xl font-semibold tracking-tight text-white text-center truncate max-w-full drop-shadow-sm">
              {otherName}
            </h1>
            <span className="mt-1 text-sm font-medium text-white/85 tabular-nums text-center drop-shadow-sm">
              {isConnected
                ? formatDuration(localDuration > 0 ? localDuration : duration)
                : statusMessage || (isPreparing ? t('call.video_call_hint') : '')}
            </span>
          </div>
        )}

        <div className="relative z-30 w-full flex flex-col items-center gap-2 pb-5 pt-2">
          {hasLocalScreenShare && (
            <div
              className="inline-flex items-center justify-center select-none px-4 py-1 rounded-full"
              style={{
                backgroundColor: 'rgba(0, 0, 0, 0.35)',
                backdropFilter: 'blur(12px)',
              }}
            >
              <span className="text-xs font-medium text-white/90">
                {t('call.sharing_your_screen')}
              </span>
            </div>
          )}
          <CallWindowControls
            isIncoming={false}
            isPreparing={isPreparing}
            isRinging={isRinging}
            isConnecting={isConnecting}
            isConnected={isConnected}
            isEnded={isEnded}
            isMicEnabled={isMicEnabled}
            isVideoEnabled={isVideoEnabled}
            hasLocalScreenShare={hasLocalScreenShare}
            sendAction={(act) => {
              if (act === 'initiateCall') handleCall();
            }}
            handleToggleMic={() => toggleMic()}
            handleToggleVideo={() => toggleVideo()}
            handleToggleScreenShare={() => toggleScreenShare()}
            handleHangupOrCancel={() => handleCancel()}
          />
        </div>

        <ScreenSharePickerModal />
      </div>
    </div>
  );
};
