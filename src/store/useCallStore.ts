import { create } from 'zustand';
import { liveKitService, ParticipantInfo } from '../services/livekitService';
import { groupLiveKitService } from '../services/groupLiveKitService';
import { getPusher, getGroupPusher } from '../utils/pusher';
import { useChatStore } from './useChatStore';
import { useAuthStore } from './useAuthStore';
import { callSoundService } from '../services/callSoundService';
import { generateCallVerificationEmojis } from '../lib/call-verification';
import { useAudioStore } from './useAudioStore';
import { gatewayManager } from '../services/gatewayManager';
import { ablyService } from '../services/ablyService';
import { groupService } from '../services/groupService';
import { lobbyService } from '../services/lobbyService';
import { deriveGroupKey } from '../lib/groupCrypto';
import { generateKeyPair, generateChatId, getDirectChatId, deriveSharedSecret } from '../lib/crypto';
import { sqliteStorage } from '../services/sqliteStorage';
import i18n from '../i18n';

import type {
  CallType,
  CallDirection,
  CallState,
  CallEndedStatus,
  IncomingCall,
  ActiveCall,
  CallStore,
} from './call/types';
import { createCallMessage } from './call/createCallMessage';

export type {
  CallType,
  CallDirection,
  CallState,
  CallEndedStatus,
  IncomingCall,
  ActiveCall,
  CallStore,
};

const LOG_PREFIX = '[CallStore]';

function isSeparateCallWindowMode(): boolean {
  return (
    typeof window !== 'undefined' &&
    !!(window as any).orbita?.openCallWindow &&
    !!useChatStore.getState().openCallInSeparateWindow
  );
}

function computeCallSessionSecret(
  chat: any,
  chatId: string,
  roomName: string,
  ephemeralPrivateKey?: string,
  peerEphemeralPublicKey?: string,
): string | undefined {
  let ecdhSecret = '';
  if (ephemeralPrivateKey && peerEphemeralPublicKey) {
    try {
      ecdhSecret = deriveSharedSecret(ephemeralPrivateKey, peerEphemeralPublicKey);
    } catch {}
  }
  const chatSecret = chat?.sharedSecret || '';
  if (ecdhSecret && chatSecret) {
    return `${ecdhSecret}:${chatSecret}`;
  }
  if (ecdhSecret) {
    return ecdhSecret;
  }
  if (chatSecret) {
    return chatSecret;
  }
  if (chat?.ratchetState?.rootKey) {
    return chat.ratchetState.rootKey;
  }
  return chatId ? deriveGroupKey(chatId) : deriveGroupKey(roomName);
}
const NO_ANSWER_TIMEOUT_MS = 60000;
const INCOMING_AUTO_REJECT_MS = 60000;
const CONNECTING_TIMEOUT_MS = 25000;
const SIGNAL_RETRY_TIMES = 3;
const SIGNAL_RETRY_DELAY_MS = 1500;
let durationTimer: ReturnType<typeof setInterval> | null = null;
let noAnswerTimer: ReturnType<typeof setTimeout> | null = null;
let incomingAutoRejectTimer: ReturnType<typeof setTimeout> | null = null;
let connectingTimeoutTimer: ReturnType<typeof setTimeout> | null = null;
let ringingOfferIntervalTimer: ReturnType<typeof setInterval> | null = null;
let peerLeftGraceTimer: ReturnType<typeof setTimeout> | null = null;
let groupCallHeartbeatTimer: ReturnType<typeof setInterval> | null = null;
let listenersAttached = false;
let activationInProgress = false;

let prefetchedToken: { roomName: string; token: string; url: string; identity: string; fetchedAt: number } | null = null;
let lastSeenOfferRoom: string | null = null;

function getLivekitParticipantIdentity(nick: string): { identity: string; name: string } {
  const myUserId = useAuthStore.getState().userId;
  const myCode = useChatStore.getState().myCode;
  const uniqueTag = myUserId || myCode || 'user';
  const sessionNonce = Math.random().toString(36).slice(2, 6);
  return {
    identity: `${nick}_${uniqueTag}_${sessionNonce}`,
    name: nick,
  };
}

async function fetchLivekitToken(room: string, identity: string, name?: string, _isGroup?: boolean): Promise<{ token: string; url: string }> {
  const endpoint = '/token';
  const res = await gatewayManager.fetch(endpoint, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ room, identity, name: name || identity }),
  });
  if (!res.ok) {
    let errorText = '';
    try { errorText = await res.text(); } catch { errorText = `HTTP ${res.status}`; }
    throw new Error(`Token request failed: ${res.status}: ${errorText}`);
  }
  const data = await res.json();
  if (typeof data.token !== 'string' || typeof data.url !== 'string') {
    throw new Error(`Invalid token response: expected { token, url }, got ${JSON.stringify(data)}`);
  }
  let url = data.url;
  if (!url || !url.startsWith('wss://')) {
    url = 'wss://orbita-qd7zok2r.livekit.cloud';
  }
  return { token: data.token, url };
}

let savedPeerVolume = 100;
let savedMicVolume = 100;

sqliteStorage.get('orbita_call_peer_volume').then((val) => {
  if (val) {
    const v = Number(val);
    if (!isNaN(v)) {
      savedPeerVolume = v;
      liveKitService.setPeerVolume(v / 100);
      useCallStore.setState({ peerVolume: v });
    }
  }
}).catch(() => {});

sqliteStorage.get('orbita_call_mic_volume').then((val) => {
  if (val) {
    const v = Number(val);
    if (!isNaN(v)) {
      savedMicVolume = v;
      liveKitService.setMicVolume(v / 100);
      useCallStore.setState({ micVolume: v });
    }
  }
}).catch(() => {});

function sendCallSignal(chatId: string, payload: Record<string, any>) {
  const myUserId = useAuthStore.getState().userId;
  const myCode = useChatStore.getState().myCode;
  const fullPayload: Record<string, any> = {
    ...payload,
    senderUserId: payload.senderUserId || myUserId || undefined,
    senderCode: payload.senderCode || myCode || undefined,
    senderId: payload.senderId || myUserId || myCode || payload.sender,
  };
  try {
    const pusher = getPusher();
    const channel = pusher.subscribe(`private-chat-${chatId}`);
    const send = () => {
      try {
        channel.trigger('client-message', fullPayload);
        console.log(`${LOG_PREFIX} Signal sent:`, fullPayload.type, 'chatId:', chatId);
      } catch (err) {
        console.error(`${LOG_PREFIX} Failed to trigger signal:`, err);
      }
    };
    if (channel.subscribed) send();
    else channel.bind('pusher:subscription_succeeded', send);
  } catch (err) {
    console.error(`${LOG_PREFIX} sendCallSignal error:`, err);
  }

  try {
    ablyService.sendMessage(chatId, fullPayload);
  } catch (err) {
    console.error(`${LOG_PREFIX} ably sendCallSignal error:`, err);
  }
}

let activeSignalRetryTimers: ReturnType<typeof setTimeout>[] = [];

function clearSignalRetryTimers() {
  activeSignalRetryTimers.forEach((timer) => clearTimeout(timer));
  activeSignalRetryTimers = [];
}

function sendCallSignalReliable(chatId: string, payload: Record<string, unknown>, times = SIGNAL_RETRY_TIMES) {
  let sent = 0;
  const fire = () => {
    sendCallSignal(chatId, payload);
    sent++;
    if (sent < times) {
      const timer = setTimeout(() => {
        const idx = activeSignalRetryTimers.indexOf(timer);
        if (idx !== -1) activeSignalRetryTimers.splice(idx, 1);
        fire();
      }, SIGNAL_RETRY_DELAY_MS);
      activeSignalRetryTimers.push(timer);
    }
  };
  fire();
}

function clearAllTimers() {
  clearSignalRetryTimers();
  if (durationTimer) { clearInterval(durationTimer); durationTimer = null; }
  if (noAnswerTimer) { clearTimeout(noAnswerTimer); noAnswerTimer = null; }
  if (incomingAutoRejectTimer) { clearTimeout(incomingAutoRejectTimer); incomingAutoRejectTimer = null; }
  if (connectingTimeoutTimer) { clearTimeout(connectingTimeoutTimer); connectingTimeoutTimer = null; }
  if (ringingOfferIntervalTimer) { clearInterval(ringingOfferIntervalTimer); ringingOfferIntervalTimer = null; }
  if (peerLeftGraceTimer) { clearTimeout(peerLeftGraceTimer); peerLeftGraceTimer = null; }
  if (groupCallHeartbeatTimer) { clearInterval(groupCallHeartbeatTimer); groupCallHeartbeatTimer = null; }
  prefetchedToken = null;
}

export const useCallStore = create<CallStore>((set, get) => {
  const startDurationTimer = () => {
    if (durationTimer) { clearInterval(durationTimer); durationTimer = null; }
    durationTimer = setInterval(() => {
      const s = get();
      if (s.activeCall && s.activeCall.startTime > 0 && s.callState === 'connected') {
        set({ duration: Math.max(0, Math.floor((Date.now() - s.activeCall.startTime) / 1000)) });
      }
    }, 1000);
  };

  const activateConnected = async (syncedConnectedAt?: number) => {
    const s = get();
    if (!s.activeCall) return;

    if (s.callState === 'connected') {
      if (syncedConnectedAt && s.activeCall.startTime === 0) {
        set((st) => {
          if (!st.activeCall) return st;
          return {
            activeCall: {
              ...st.activeCall,
              startTime: syncedConnectedAt,
            },
            duration: Math.max(0, Math.floor((Date.now() - syncedConnectedAt) / 1000)),
          };
        });
      }
      return;
    }

    if (activationInProgress) return;
    activationInProgress = true;
    try {
      set({ statusMessage: i18n.t('call.exchanging_keys') });

      const sessionKey = s.activeCall.verificationSecret
        ? (s.activeCall.verificationSalt ? `${s.activeCall.verificationSecret}:${s.activeCall.verificationSalt}` : s.activeCall.verificationSecret)
        : undefined;
      if (sessionKey) {
        try {
          await liveKitService.setE2EEKey(sessionKey);
        } catch (err) {
          console.warn(`${LOG_PREFIX} E2EE key error:`, err);
        }
      }

      set({ statusMessage: i18n.t('call.connected') });

      const chat = s.activeCall?.chatId ? useChatStore.getState().chats.find((c) => c.id === s.activeCall?.chatId || c.peerCode === s.activeCall?.chatId) : null;
      const isGroup = s.activeCall.chatType === 'group' || chat?.type === 'group';
      let emojis = s.activeCall.verificationEmojis;
      const targetSecret = s.activeCall.verificationSecret || computeCallSessionSecret(
        chat,
        s.activeCall.chatId,
        s.activeCall.roomName,
        s.activeCall.ephemeralPrivateKey,
        s.activeCall.peerEphemeralPublicKey,
      );
      const targetSalt = s.activeCall.verificationSalt || s.activeCall.roomName || (isGroup ? `group-salt-${s.activeCall.chatId}` : 'orbita-salt');
      if (!emojis && targetSecret && targetSalt) {
        try {
          emojis = await generateCallVerificationEmojis(`${targetSecret}:${targetSalt}:${s.activeCall.roomName}`);
        } catch (err) { console.error(`${LOG_PREFIX} Emoji gen error:`, err); }
      }

      const stateAfterCrypto = get();
      if (!stateAfterCrypto.activeCall) return;

      if (noAnswerTimer) { clearTimeout(noAnswerTimer); noAnswerTimer = null; }
      if (connectingTimeoutTimer) { clearTimeout(connectingTimeoutTimer); connectingTimeoutTimer = null; }
      callSoundService.stop();
      callSoundService.play('user_join');

      const svc = isGroup ? groupLiveKitService : liveKitService;
      svc.enableMicrophone().catch(() => {});
      if (stateAfterCrypto.isVideoEnabled || stateAfterCrypto.activeCall.callType === 'video') {
        svc.enableCamera().catch(() => {});
      }

      const connectedAt = syncedConnectedAt
        || (stateAfterCrypto.activeCall.startTime > 0 ? stateAfterCrypto.activeCall.startTime : Date.now());

      if (!isGroup && stateAfterCrypto.activeCall.direction === 'outgoing' && !syncedConnectedAt) {
        sendCallSignalReliable(stateAfterCrypto.activeCall.chatId, {
          type: 'call-connected',
          connectedAt,
          sender: stateAfterCrypto.myNickname || undefined,
          text: '',
          roomName: stateAfterCrypto.activeCall.roomName,
        });
      }

      set((st) => {
        if (!st.activeCall) return st;
        return {
          callState: 'connected',
          statusMessage: '',
          duration: Math.max(0, Math.floor((Date.now() - connectedAt) / 1000)),
          activeCall: { ...st.activeCall, startTime: connectedAt, verificationEmojis: emojis || st.activeCall.verificationEmojis },
        };
      });

      startDurationTimer();
    } finally {
      activationInProgress = false;
    }
  };

  const ensureListeners = () => {
    if (listenersAttached) return;
    listenersAttached = true;

    liveKitService.on('disconnected', () => {
      console.log(`${LOG_PREFIX} LiveKit disconnected event`);
      const state = get();
      if (state.isEnding) return;
      if (state.activeCall?.chatType !== 'private') return;
      if (liveKitService.isCurrentlyConnecting || liveKitService.status === 'reconnecting') return;
      if (state.activeCall && state.callState === 'connected') {
        get().endCall();
      }
    });

    liveKitService.on('reconnecting', () => {
      console.log(`${LOG_PREFIX} LiveKit reconnecting event`);
      const state = get();
      if (state.activeCall?.chatType !== 'private') return;
      if (state.activeCall && state.callState === 'connected') {
        set({ callState: 'connecting', statusMessage: i18n.t('call.reconnecting') || 'Reconnecting...' });
      }
    });

    liveKitService.on('reconnected', () => {
      console.log(`${LOG_PREFIX} LiveKit reconnected event`);
      const state = get();
      if (state.activeCall?.chatType !== 'private') return;
      if (peerLeftGraceTimer) {
        clearTimeout(peerLeftGraceTimer);
        peerLeftGraceTimer = null;
      }
      if (state.activeCall) {
        set({ callState: 'connected', statusMessage: '' });
      }
    });

    liveKitService.on('reconnectFailed', () => {
      console.error(`${LOG_PREFIX} LiveKit reconnect failed`);
      const state = get();
      if (state.activeCall?.chatType !== 'private') return;
      if (state.activeCall) {
        set({ activeCall: { ...state.activeCall, endedStatus: 'failed' }, callState: 'ended', statusMessage: '' });
        get().endCall();
      }
    });

    liveKitService.on('connected', () => {
      const state = get();
      if (state.activeCall?.chatType !== 'private') return;
      const act = state.activeCall;
      if (act) {
        set({ activeCall: { ...act, participants: liveKitService.remoteParticipants } });
      }
      get().updateParticipants(liveKitService.allParticipants);
      const current = get();
      if (current.callState === 'connecting' || current.callState === 'ringing') {
        if (liveKitService.remoteParticipants.length > 0) {
          activateConnected();
        }
      }
    });

    liveKitService.on('trackSubscribed', () => {
      const act = get().activeCall;
      if (act) {
        set({ activeCall: { ...act, participants: liveKitService.remoteParticipants } });
      }
      get().updateParticipants(liveKitService.allParticipants);
      const current = get();
      if (current.callState === 'connecting' || current.callState === 'ringing') {
        activateConnected();
      }
    });

    liveKitService.on('participantsChanged', (participants: ParticipantInfo[]) => {
      const act = get().activeCall;
      if (act) {
        set({ activeCall: { ...act, participants: liveKitService.remoteParticipants } });
      }
      get().updateParticipants(participants);
    });

    liveKitService.on('participantJoined', (participant: ParticipantInfo) => {
      console.log(`${LOG_PREFIX} participantJoined:`, participant.identity);
      if (peerLeftGraceTimer) {
        clearTimeout(peerLeftGraceTimer);
        peerLeftGraceTimer = null;
      }
      const act = get().activeCall;
      if (!act) return;
      const filtered = act.participants.filter((p) => p.identity !== participant.identity);
      set({ activeCall: { ...act, participants: [...filtered, participant] } });
      get().updateParticipants(liveKitService.allParticipants);
      const current = get();
      if (current.callState === 'connecting' || current.callState === 'ringing') activateConnected();
    });

    liveKitService.on('participantLeft', (identity: string) => {
      console.log(`${LOG_PREFIX} participantLeft:`, identity);
      const act = get().activeCall;
      if (!act) return;
      const isGroup = act.chatType === 'group' ||
        useChatStore.getState().chats.find((c) => c.id === act.chatId)?.type === 'group';
      if (!isGroup) {
        if (peerLeftGraceTimer) {
          clearTimeout(peerLeftGraceTimer);
        }
        set({ callState: 'connecting', statusMessage: i18n.t('call.reconnecting') || 'Reconnecting...' });
        peerLeftGraceTimer = setTimeout(() => {
          peerLeftGraceTimer = null;
          const currentCall = get().activeCall;
          if (currentCall && currentCall.roomName === act.roomName) {
            get().handleHangup(act.roomName);
          }
        }, 15000);
        return;
      }
      set({ activeCall: { ...act, participants: act.participants.filter((p) => p.identity !== identity) } });
      get().updateParticipants(liveKitService.allParticipants);
    });

    liveKitService.on('connectionQuality', (quality: string) => {
      const map: Record<string, 'excellent' | 'good' | 'poor' | 'unknown'> = { excellent: 'excellent', good: 'good', poor: 'poor', unknown: 'unknown' };
      get().updateConnectionQuality(map[quality] || 'unknown');
    });

    const lastSoundTimes: Record<string, number> = {};
    const playMediaSound = (type: 'screen' | 'camera' | 'mic', enabled: boolean, identity?: string) => {
      const state = get();
      if (state.callState !== 'connected' || state.isEnding) return;
      if (enabled && (type === 'mic' || type === 'camera') && state.activeCall?.startTime && (Date.now() - state.activeCall.startTime < 2000)) {
        return;
      }
      const key = `${type}_${enabled}_${identity || 'local'}`;
      const now = Date.now();
      if (lastSoundTimes[key] && now - lastSoundTimes[key] < 800) {
        return;
      }
      lastSoundTimes[key] = now;
      if (type === 'mic') {
        callSoundService.play(enabled ? 'unmute' : 'mute');
      } else {
        callSoundService.play(enabled ? 'stream_started' : 'stream_is_over');
      }
    };

    liveKitService.on('micChanged', (enabled: boolean) => {
      set({ isMicEnabled: enabled });
      playMediaSound('mic', enabled, 'local');
    });
    liveKitService.on('remoteMicChanged', (enabled: boolean, identity?: string) => {
      playMediaSound('mic', enabled, identity);
    });
    liveKitService.on('cameraChanged', (enabled: boolean) => {
      set({ isVideoEnabled: enabled });
      const act = get().activeCall;
      if (act) set({ activeCall: { ...act, isVideoEnabled: enabled } });
      playMediaSound('camera', enabled, 'local');
    });
    liveKitService.on('remoteCameraChanged', (enabled: boolean, _track?: any, identity?: string) => {
      playMediaSound('camera', enabled, identity);
    });
    liveKitService.on('screenShareChanged', (enabled: boolean) => {
      set({ isScreenSharing: enabled });
      const act = get().activeCall;
      if (act) set({ activeCall: { ...act, isScreenSharing: enabled } });
      playMediaSound('screen', enabled, 'local');
    });
    liveKitService.on('remoteScreenShareChanged', (active: boolean, track: any, identity?: string) => {
      set({
        remoteScreenShareTrack: active ? track : null,
        remoteScreenShareIdentity: active ? (identity || null) : null,
      });
      playMediaSound('screen', active, identity);
    });
    liveKitService.on('trackMuted', () => {
      get().updateParticipants(liveKitService.allParticipants);
    });
    liveKitService.on('trackUnmuted', () => {
      get().updateParticipants(liveKitService.allParticipants);
    });

    groupLiveKitService.on('disconnected', () => {
      const state = get();
      if (state.isEnding) return;
      if (groupLiveKitService.isCurrentlyConnecting) return;
      if (state.activeCall && state.callState === 'connected' && state.activeCall.chatType === 'group') {
        get().endCall();
      }
    });

    groupLiveKitService.on('connected', () => {
      const act = get().activeCall;
      if (act && act.chatType === 'group') {
        set({ activeCall: { ...act, participants: groupLiveKitService.remoteParticipants } });
        get().updateParticipants(groupLiveKitService.allParticipants);
        const current = get();
        if (current.callState === 'connecting' || current.callState === 'ringing') {
          activateConnected();
        }
      }
    });

    groupLiveKitService.on('trackSubscribed', () => {
      const act = get().activeCall;
      if (act && act.chatType === 'group') {
        set({ activeCall: { ...act, participants: groupLiveKitService.remoteParticipants } });
        get().updateParticipants(groupLiveKitService.allParticipants);
      }
    });

    groupLiveKitService.on('participantJoined', () => {
      const state = get();
      if (state.callState === 'connected') {
        callSoundService.play('user_join');
      }
    });

    groupLiveKitService.on('participantLeft', () => {
      const state = get();
      if (state.callState === 'connected') {
        callSoundService.play('end');
      }
    });

    groupLiveKitService.on('participantsChanged', (participants: ParticipantInfo[]) => {
      const act = get().activeCall;
      if (act && act.chatType === 'group') {
        set({ activeCall: { ...act, participants: groupLiveKitService.remoteParticipants } });
        get().updateParticipants(participants);
      }
    });

    groupLiveKitService.on('micChanged', (enabled: boolean) => {
      const state = get();
      if (state.activeCall && state.activeCall.chatType === 'group') {
        set({ isMicEnabled: enabled });
      }
      playMediaSound('mic', enabled, 'local');
    });
    groupLiveKitService.on('remoteMicChanged', (enabled: boolean, identity?: string) => {
      playMediaSound('mic', enabled, identity);
    });

    groupLiveKitService.on('cameraChanged', (enabled: boolean) => {
      const state = get();
      if (state.activeCall && state.activeCall.chatType === 'group') {
        set({ isVideoEnabled: enabled });
        const act = get().activeCall;
        if (act) set({ activeCall: { ...act, isVideoEnabled: enabled } });
      }
      playMediaSound('camera', enabled, 'local');
    });
    groupLiveKitService.on('remoteCameraChanged', (enabled: boolean, _track?: any, identity?: string) => {
      playMediaSound('camera', enabled, identity);
    });

    groupLiveKitService.on('screenShareChanged', (enabled: boolean) => {
      const state = get();
      if (state.activeCall && state.activeCall.chatType === 'group') {
        set({ isScreenSharing: enabled });
        const act = get().activeCall;
        if (act) set({ activeCall: { ...act, isScreenSharing: enabled } });
      }
      playMediaSound('screen', enabled, 'local');
    });
    groupLiveKitService.on('remoteScreenShareChanged', (active: boolean, _track?: any, identity?: string) => {
      playMediaSound('screen', active, identity);
    });

    groupLiveKitService.on('trackMuted', () => {
      const act = get().activeCall;
      if (act && act.chatType === 'group') {
        get().updateParticipants(groupLiveKitService.allParticipants);
      }
    });

    groupLiveKitService.on('trackUnmuted', () => {
      const act = get().activeCall;
      if (act && act.chatType === 'group') {
        get().updateParticipants(groupLiveKitService.allParticipants);
      }
    });

    liveKitService.on('connectAttempt', (attempt: number, total: number) => {
      const state = get();
      if (!state.activeCall) return;
      if (state.callState === 'ringing' || state.callState === 'preparing') {
        set({ statusMessage: i18n.t('call.requesting_n_of_total', { current: attempt, total }) });
      }
    });

    liveKitService.on('connectSuccess', (attempt: number) => {
      const state = get();
      if (!state.activeCall) return;
      if (attempt > 1) {
        console.log(`${LOG_PREFIX} Connected on attempt ${attempt}`);
      }
      if (state.callState === 'ringing') {
        set({ statusMessage: i18n.t('call.calling') });
      } else if (state.callState === 'connecting') {
        set({ statusMessage: i18n.t('call.connecting') });
      }
    });
  };

  ensureListeners();

  return {
    activeCall: null,
    incomingCall: null,
    callState: 'idle',
    isMicEnabled: false,
    isVideoEnabled: false,
    isScreenSharing: false,
    isScreenPickerOpen: false,
    remoteScreenShareTrack: null,
    remoteScreenShareIdentity: null,
    connectionQuality: 'unknown',
    duration: 0,
    myNickname: null,
    statusMessage: '',
    isEnding: false,
    isMinimized: false,
    processedRoomNames: [],
    peerVolume: isNaN(savedPeerVolume) ? 100 : savedPeerVolume,
    micVolume: isNaN(savedMicVolume) ? 100 : savedMicVolume,

    setPeerVolume: (volume: number) => {
      const clamped = Math.max(0, Math.min(200, Math.round(volume)));
      set({ peerVolume: clamped });
      sqliteStorage.set('orbita_call_peer_volume', String(clamped)).catch(() => {});
      liveKitService.setPeerVolume(clamped / 100);
    },

    setMicVolume: (volume: number) => {
      const clamped = Math.max(0, Math.min(200, Math.round(volume)));
      set({ micVolume: clamped });
      sqliteStorage.set('orbita_call_mic_volume', String(clamped)).catch(() => {});
      liveKitService.setMicVolume(clamped / 100);
    },

    addProcessedRoomName: (roomName) => {
      set((state) => {
        const list = [...state.processedRoomNames, roomName];
        if (list.length > 20) list.shift();
        return { processedRoomNames: list };
      });
    },

    setMinimized: (isMinimized) => set({ isMinimized }),

    isBusy: () => { const s = get(); return !!s.activeCall || !!s.incomingCall; },

    setIncomingCall: (call) => {
      if (incomingAutoRejectTimer) { clearTimeout(incomingAutoRejectTimer); incomingAutoRejectTimer = null; }
      if (!call) {
        callSoundService.stop();
        lastSeenOfferRoom = null;
        set({ incomingCall: null, callState: 'idle', isMinimized: false });
        return;
      }
      if (get().processedRoomNames.includes(call.roomName)) {
        callSoundService.stop();
        return;
      }
      if (lastSeenOfferRoom === call.roomName && (get().incomingCall || get().activeCall)) {
        return;
      }
      lastSeenOfferRoom = call.roomName;
      set({ incomingCall: call, callState: 'ringing', isMinimized: false, isMicEnabled: true });
      try { useAudioStore.getState().pause(); } catch {}
      callSoundService.play('incoming');
        const myNick = get().myNickname || useAuthStore.getState().nickname;
        if (myNick) {
          const { identity: myLivekitIdentity, name: myLivekitName } = getLivekitParticipantIdentity(myNick);
          fetchLivekitToken(call.roomName, myLivekitIdentity, myLivekitName)
            .then((res) => {
              prefetchedToken = {
                roomName: call.roomName,
                token: res.token,
                url: res.url,
                identity: myLivekitIdentity,
                fetchedAt: Date.now(),
              };
            })
            .catch(() => {});
        }
        incomingAutoRejectTimer = setTimeout(() => {
          const s = get();
          if (s.incomingCall && s.incomingCall.roomName === call.roomName) get().rejectCall(true);
        }, INCOMING_AUTO_REJECT_MS);
    },

    startCall: async (chatId, callType, myNickname, customRoomName?: string) => {
      const state = get();
      if (state.isBusy()) return;
      if (!useChatStore.getState().voiceCallsEnabled) return;
      try { useAudioStore.getState().pause(); } catch {}
      try { await liveKitService.stopScreenShare(); } catch {}
      try { sessionStorage.removeItem('orbita_active_call_state'); } catch {}
      const chat = useChatStore.getState().chats.find((c) => c.id === chatId || c.peerCode === chatId);
      const isGroup = chat?.type === 'group';
      const isLobby = chatId.startsWith('lobby_');
      const roomName = customRoomName || (isLobby ? `lobby-voice-${chatId}` : (isGroup ? (chat?.activeCallRoom || `group-call-${chatId}`) : `call-${chatId}-${Date.now()}`));
      const callerEph = isGroup ? undefined : generateKeyPair();
      const verificationSecret = computeCallSessionSecret(chat, chatId, roomName);
      const verificationSalt = isGroup ? `group-salt-${chatId}` : crypto.randomUUID().replace(/-/g, '');
      const isVideo = callType === 'video';

      let precomputedEmojis: string[] | undefined;
      if (isGroup && verificationSecret && verificationSalt) {
        try {
          precomputedEmojis = await generateCallVerificationEmojis(`${verificationSecret}:${verificationSalt}:${roomName}`);
        } catch {}
      }

      if (isGroup) {
        let groupCallStartedAt = 0;
        if (!isLobby) {
          try {
            const activeCallInfo = await groupService.getActiveCall(chatId);
            if (activeCallInfo?.createdAt) {
              groupCallStartedAt = activeCallInfo.createdAt;
            }
          } catch {}
        }

        const sessionKey = verificationSecret ? (verificationSalt ? `${verificationSecret}:${verificationSalt}` : verificationSecret) : undefined;
        const { identity: myLivekitIdentity, name: myLivekitName } = getLivekitParticipantIdentity(myNickname);
        let fetchedToken: string | undefined;
        let fetchedUrl: string | undefined;
        try {
          const res = await fetchLivekitToken(roomName, myLivekitIdentity, myLivekitName, true);
          fetchedToken = res.token;
          fetchedUrl = res.url;
        } catch (err) {
          console.warn(`${LOG_PREFIX} Token fetch error:`, err);
        }

        const isNewCall = !chat?.activeCallRoom && groupCallStartedAt === 0;
        const initialStartTime = groupCallStartedAt || (isNewCall ? Date.now() : 0);
        const initialDuration = initialStartTime > 0 ? Math.max(0, Math.floor((Date.now() - initialStartTime) / 1000)) : 0;

        set({
          myNickname,
          activeCall: {
            chatId,
            roomName,
            direction: 'outgoing',
            callType,
            startTime: initialStartTime,
            participants: [],
            isMuted: false,
            isVideoEnabled: isVideo,
            isScreenSharing: false,
            connectionQuality: 'unknown',
            endedStatus: null,
            verificationSecret,
            verificationSalt,
            verificationEmojis: precomputedEmojis,
            chatType: 'group',
            token: fetchedToken,
            url: fetchedUrl,
          },
          callState: 'connecting',
          statusMessage: i18n.t('call.connecting'),
          isMicEnabled: true,
          isVideoEnabled: isVideo,
          isScreenSharing: false,
          isScreenPickerOpen: false,
          remoteScreenShareTrack: null,
          remoteScreenShareIdentity: null,
          connectionQuality: 'unknown',
          duration: initialDuration,
          isEnding: false,
        });

        const sendGroupCallSignal = (type: string) => {
          try {
            const groupPusher = getGroupPusher();
            const grpCh = groupPusher.subscribe(`presence-group-${chatId}`);
            const payload = { type, roomName, chatId };
            const notifyCall = () => {
              try { grpCh.trigger(`client-${type}`, payload); } catch {}
              try { grpCh.trigger('client-message', payload); } catch {}
            };
            if (grpCh.subscribed) notifyCall(); else grpCh.bind('pusher:subscription_succeeded', notifyCall);
          } catch {}
          try {
            ablyService.sendMessage(chatId, { type, roomName, chatId }).catch(() => {});
          } catch {}
        };

        if (isNewCall && !isLobby) {
          const myCode = useChatStore.getState().myCode;
          groupService.startCall(chatId, roomName, myCode || myNickname, myNickname).catch(() => {});
          useChatStore.getState().updateChat(chatId, { activeCallRoom: roomName });
          sendGroupCallSignal('group-call-started');
        }

        if (groupCallHeartbeatTimer) {
          clearInterval(groupCallHeartbeatTimer);
          groupCallHeartbeatTimer = null;
        }
        if (!isLobby) {
          groupCallHeartbeatTimer = setInterval(() => {
            sendGroupCallSignal('group-call-active');
          }, 10000);
        }

        const isElectronSeparateCallWindow = isSeparateCallWindowMode();
        if (!isElectronSeparateCallWindow && fetchedToken && fetchedUrl) {
          try {
            await groupLiveKitService.connect(roomName, fetchedToken, fetchedUrl, sessionKey);
            await activateConnected();
            await groupLiveKitService.enableMicrophone();
            if (isVideo) {
              await groupLiveKitService.enableCamera();
            }
            const currentAct = get().activeCall;
            if (currentAct) {
              set({ activeCall: { ...currentAct, participants: groupLiveKitService.remoteParticipants } });
            }
            get().updateParticipants(groupLiveKitService.allParticipants);
          } catch (err) {
            console.warn(`${LOG_PREFIX} Initial LiveKit group connect warning:`, err);
            if (get().activeCall && get().callState === 'connecting') {
              get().endCall();
            }
          }
        } else {
          activateConnected();
        }
        return;
      }

      set({
        myNickname,
        activeCall: {
          chatId,
          roomName,
          direction: 'outgoing',
          callType,
          chatType: 'private',
          startTime: 0,
          participants: [],
          isMuted: false,
          isVideoEnabled: isVideo,
          isScreenSharing: false,
          connectionQuality: 'unknown',
          endedStatus: null,
          verificationSecret,
          verificationSalt,
          verificationEmojis: precomputedEmojis,
          ephemeralPrivateKey: callerEph?.privateKey,
          ephemeralPublicKey: callerEph?.publicKey,
        },
        callState: 'preparing', isMicEnabled: true, isVideoEnabled: isVideo, isScreenSharing: false, isScreenPickerOpen: false, remoteScreenShareTrack: null, remoteScreenShareIdentity: null, connectionQuality: 'unknown', duration: 0, statusMessage: '', isEnding: false,
      });
    },

    initiateCall: async () => {
      const state = get();
      if (!state.activeCall || state.callState !== 'preparing') return;
      const { chatId, roomName, verificationSalt, verificationSecret, callType, ephemeralPublicKey } = state.activeCall;
      const myNickname = state.myNickname;
      if (!myNickname) return;
      try { useAudioStore.getState().pause(); } catch {}
      const chat = useChatStore.getState().chats.find((c) => c.id === chatId);
      const isGroup = chat?.type === 'group';
      const effectiveCallType = state.isVideoEnabled ? 'video' : (callType || 'audio');

      if (isGroup) {
        set({ callState: 'connecting', statusMessage: i18n.t('call.connecting'), activeCall: { ...state.activeCall, callType: effectiveCallType } });
        const myCode = useChatStore.getState().myCode;
        groupService.startCall(chatId, roomName, myCode || myNickname, myNickname).catch(() => {});
        useChatStore.getState().updateChat(chatId, { activeCallRoom: roomName });
      } else {
        set({ callState: 'ringing', statusMessage: i18n.t('call.calling'), activeCall: { ...state.activeCall, callType: effectiveCallType } });
        callSoundService.play('outgoing');
        const offerPayload = { type: 'call-offer', sender: myNickname, callType: effectiveCallType, roomName, verificationSalt, ephemeralPublicKey, text: '' };
        sendCallSignal(chatId, offerPayload);
        if (ringingOfferIntervalTimer) { clearInterval(ringingOfferIntervalTimer); ringingOfferIntervalTimer = null; }
        ringingOfferIntervalTimer = setInterval(() => {
          if (get().callState === 'ringing' && get().activeCall?.roomName === roomName) {
            sendCallSignal(chatId, offerPayload);
          } else {
            if (ringingOfferIntervalTimer) { clearInterval(ringingOfferIntervalTimer); ringingOfferIntervalTimer = null; }
          }
        }, 1000);
        noAnswerTimer = setTimeout(() => {
          if (ringingOfferIntervalTimer) { clearInterval(ringingOfferIntervalTimer); ringingOfferIntervalTimer = null; }
          if (get().callState === 'ringing') {
            const act = get().activeCall;
            if (act) set({ activeCall: { ...act, endedStatus: 'missed' }, callState: 'ended' });
            callSoundService.stop();
            callSoundService.play('end');
            sendCallSignalReliable(chatId, { type: 'call-cancel', sender: myNickname, text: '', roomName });
            get().endCall();
          }
        }, NO_ANSWER_TIMEOUT_MS);
      }

      try {
        const sessionKey = verificationSecret ? (verificationSalt ? `${verificationSecret}:${verificationSalt}` : verificationSecret) : undefined;
        const { identity: myLivekitIdentity, name: myLivekitName } = getLivekitParticipantIdentity(myNickname);
        const { token, url } = await fetchLivekitToken(roomName, myLivekitIdentity, myLivekitName, isGroup);
        const act = get().activeCall;
        if (act) set({ activeCall: { ...act, token, url } });
        const isElectronSeparateCallWindow = isSeparateCallWindowMode();
        if (!isElectronSeparateCallWindow) {
          await liveKitService.connect(roomName, token, url, sessionKey);
          if (isGroup) {
            activateConnected();
          } else {
            const cs = get().callState;
            if (cs !== 'ringing' && cs !== 'connecting' && cs !== 'preparing') return;
            if (liveKitService.remoteParticipants.length > 0) activateConnected();
          }
        }
      } catch (err) {
        console.warn(`${LOG_PREFIX} Initial LiveKit connect warning:`, err);
      }
    },

    answerCall: async (myNickname) => {
      const state = get();
      if (!state.incomingCall) return;
      if (state.activeCall) return;
      try { useAudioStore.getState().pause(); } catch {}
      const { chatId, roomName, verificationSalt, callType, ephemeralPublicKey: peerEphemeralPublicKey } = state.incomingCall;
      if (incomingAutoRejectTimer) { clearTimeout(incomingAutoRejectTimer); incomingAutoRejectTimer = null; }
      const chat = useChatStore.getState().chats.find((c) => c.id === chatId || c.peerCode === chatId);
      const calleeEph = generateKeyPair();
      const verificationSecret = computeCallSessionSecret(
        chat,
        chatId,
        roomName,
        calleeEph.privateKey,
        peerEphemeralPublicKey,
      );
      const effectiveSalt = verificationSalt || roomName;
      const isVideo = callType === 'video';
      let answeredEmojis: string[] | undefined;
      if (verificationSecret && effectiveSalt) {
        try {
          answeredEmojis = await generateCallVerificationEmojis(`${verificationSecret}:${effectiveSalt}:${roomName}`);
        } catch {}
      }
      const { identity: myLivekitIdentity, name: myLivekitName } = getLivekitParticipantIdentity(myNickname);
      let initialToken: string | undefined = undefined;
      let initialUrl: string | undefined = undefined;
      if (
        prefetchedToken &&
        prefetchedToken.roomName === roomName &&
        prefetchedToken.identity === myLivekitIdentity &&
        Date.now() - prefetchedToken.fetchedAt < 45000
      ) {
        initialToken = prefetchedToken.token;
        initialUrl = prefetchedToken.url;
        prefetchedToken = null;
      }

      set({
        myNickname, incomingCall: null, callState: 'connecting', statusMessage: i18n.t('call.connecting'),
        activeCall: {
          chatId, roomName, direction: 'incoming', callType: callType || 'audio', startTime: 0,
          participants: [], isMuted: false, isVideoEnabled: isVideo, isScreenSharing: false,
          connectionQuality: 'unknown', endedStatus: null, verificationSecret, verificationSalt,
          verificationEmojis: answeredEmojis,
          ephemeralPrivateKey: calleeEph.privateKey,
          ephemeralPublicKey: calleeEph.publicKey,
          peerEphemeralPublicKey,
          token: initialToken,
          url: initialUrl,
        },
        isMicEnabled: true, isVideoEnabled: isVideo, isScreenSharing: false, isScreenPickerOpen: false,
        remoteScreenShareTrack: null, remoteScreenShareIdentity: null, duration: 0, isEnding: false,
      });
      callSoundService.stop();

      sendCallSignalReliable(chatId, { type: 'call-accept', sender: myNickname, text: '', roomName, ephemeralPublicKey: calleeEph.publicKey });

      if (connectingTimeoutTimer) clearTimeout(connectingTimeoutTimer);
      connectingTimeoutTimer = setTimeout(() => {
        if (get().callState === 'connecting') {
          console.warn(`${LOG_PREFIX} Connecting timeout reached, ending call`);
          const act = get().activeCall;
          if (act) set({ activeCall: { ...act, endedStatus: 'failed' }, callState: 'ended' });
          get().endCall();
        }
      }, CONNECTING_TIMEOUT_MS);

      try {
        const sessionKey = verificationSecret ? (verificationSalt ? `${verificationSecret}:${verificationSalt}` : verificationSecret) : undefined;
        let token = initialToken;
        let url = initialUrl;
        if (!token || !url) {
          const res = await fetchLivekitToken(roomName, myLivekitIdentity, myLivekitName);
          token = res.token;
          url = res.url;
          const actCurrent = get().activeCall;
          if (actCurrent) set({ activeCall: { ...actCurrent, token, url } });
        }
        const isElectronSeparateCallWindow = isSeparateCallWindowMode();
        if (!isElectronSeparateCallWindow) {
          console.log(`${LOG_PREFIX} Answering, connecting to LiveKit:`, url);
          await liveKitService.connect(roomName, token, url, sessionKey);
          console.log(`${LOG_PREFIX} LiveKit connected (incoming)`);
          if (get().callState !== 'connecting') return;
          set({ callState: 'connecting', statusMessage: 'Соединение...' });
          if (liveKitService.remoteParticipants.length > 0) activateConnected();
        }
      } catch (err) {
        console.error(`${LOG_PREFIX} LiveKit connect error (incoming):`, err);
        if (connectingTimeoutTimer) { clearTimeout(connectingTimeoutTimer); connectingTimeoutTimer = null; }
        const act = get().activeCall;
        if (act) { sendCallSignal(chatId, { type: 'call-hangup', sender: myNickname, text: '', roomName }); set({ activeCall: { ...act, endedStatus: 'failed' }, callState: 'ended' }); }
        callSoundService.stop(); callSoundService.play('end');
        get().endCall();
      }
    },

    rejectCall: (silent = false) => {
      const state = get();
      if (incomingAutoRejectTimer) { clearTimeout(incomingAutoRejectTimer); incomingAutoRejectTimer = null; }
      clearSignalRetryTimers();
      callSoundService.stop();
      if (!state.incomingCall) return;
      const { chatId, roomName } = state.incomingCall;
      if (roomName) get().addProcessedRoomName(roomName);
      sendCallSignalReliable(chatId, { type: 'call-reject', sender: state.myNickname || useAuthStore.getState().nickname || undefined, text: '', roomName });
      console.log(`${LOG_PREFIX} Incoming call rejected${silent ? ' (auto)' : ''}`);
      set({ incomingCall: null, activeCall: null, callState: 'idle', duration: 0, statusMessage: '', isEnding: false });
      try { (window as any).orbita?.closeCallWindow?.(); } catch {}
    },

    endCall: (_forceClose = false, remotesOverride?: number) => {
      const state = get();
      clearSignalRetryTimers();
      callSoundService.stop();
      if (!state.activeCall && !state.incomingCall) return;
      if (state.incomingCall && !state.activeCall) {
        get().rejectCall();
        return;
      }
      if (state.isEnding || !state.activeCall) return;
      callSoundService.play('end');
      set({ isEnding: true });
      const activeCall = state.activeCall;
      const { chatId, direction, startTime, roomName } = activeCall;
      if (roomName) get().addProcessedRoomName(roomName);
      if (activeCall.chatType === 'group' && chatId) {
        const myCode = useChatStore.getState().myCode;
        if (myCode) {
          lobbyService.setMemberVoiceChannel(chatId, myCode, null).catch(() => {});
        }
      }
      const duration = startTime > 0 ? Math.max(0, Math.floor((Date.now() - startTime) / 1000)) : 0;
      let endedStatus: CallEndedStatus = activeCall.endedStatus;
      let signalType: string | null = null;
      if (state.callState !== 'ended') {
        switch (state.callState) {
          case 'preparing':
            endedStatus = null;
            signalType = null;
            break;
          case 'ringing': endedStatus = endedStatus || 'missed'; signalType = 'call-cancel'; break;
          case 'connecting': endedStatus = endedStatus || 'failed'; signalType = 'call-hangup'; break;
          case 'connected': endedStatus = 'completed'; signalType = 'call-hangup'; break;
          default: endedStatus = endedStatus || null; signalType = null;
        }
      }
      const currentChat = useChatStore.getState().chats.find((c) => c.id === chatId);
      const isGroup = activeCall.chatType === 'group' || currentChat?.type === 'group';
      if (!isGroup && signalType) {
        sendCallSignalReliable(chatId, { type: signalType, sender: state.myNickname || undefined, text: '', roomName });
      }
      if (isGroup) {
        const { identity: myLivekitIdentity } = getLivekitParticipantIdentity(state.myNickname || '');
        const isRemoteParticipant = (p: any) => {
          if (!p) return false;
          if (p.isLocal === true) return false;
          if (state.myNickname && (p.name === state.myNickname || p.identity === state.myNickname)) return false;
          if (myLivekitIdentity && p.identity === myLivekitIdentity) return false;
          return p.isLocal === false || (p.identity && p.identity !== 'local');
        };
        const activeRemotesCount = activeCall.participants?.filter(isRemoteParticipant).length || 0;
        const livekitRemotesCount = groupLiveKitService.remoteParticipants.length || 0;
        const computedRemotes = Math.max(activeRemotesCount, livekitRemotesCount);
        const isEarlyState = state.callState === 'preparing' || state.callState === 'ringing' || state.callState === 'connecting';
        const remainingRemotes = typeof remotesOverride === 'number'
          ? remotesOverride
          : (isEarlyState ? 0 : computedRemotes);
        const isInitiator = activeCall.direction === 'outgoing';
        const shouldEndForGroup = remainingRemotes === 0 || (isInitiator && isEarlyState);
        if (shouldEndForGroup) {
          if (groupCallHeartbeatTimer) {
            clearInterval(groupCallHeartbeatTimer);
            groupCallHeartbeatTimer = null;
          }
          if (!chatId.startsWith('lobby_')) {
            groupService.endCall(chatId, state.myNickname || undefined).catch(() => {});
            useChatStore.getState().updateChat(chatId, { activeCallRoom: null });
            try {
              const groupPusher = getGroupPusher();
              const grpCh = groupPusher.subscribe(`presence-group-${chatId}`);
              const endPayload = { type: 'group-call-ended', chatId, roomName };
              const sendEnd = () => {
                try { grpCh.trigger('client-group-call-ended', endPayload); } catch {}
                try { grpCh.trigger('client-message', endPayload); } catch {}
              };
              if (grpCh.subscribed) sendEnd(); else grpCh.bind('pusher:subscription_succeeded', sendEnd);
            } catch {}
            try {
              ablyService.sendMessage(chatId, { type: 'group-call-ended', chatId, roomName }).catch(() => {});
            } catch {}
          }
        }
      }
      try { void liveKitService.stopScreenShare(); } catch {}
      try { void groupLiveKitService.stopScreenShare(); } catch {}
      liveKitService.disconnect().catch((err) => console.error(`${LOG_PREFIX} disconnect error:`, err));
      groupLiveKitService.disconnect().catch((err) => console.error(`${LOG_PREFIX} group disconnect error:`, err));
      clearAllTimers();
      activationInProgress = false;
      if (!isGroup && endedStatus !== null && state.myNickname) createCallMessage(chatId, direction, duration, endedStatus);
      console.log(`${LOG_PREFIX} Call ended. status=${endedStatus} duration=${duration}s`);
      try { sessionStorage.removeItem('orbita_active_call_state'); } catch {}
      set({ activeCall: null, incomingCall: null, callState: 'idle', duration: 0, isMicEnabled: false, isVideoEnabled: false, isScreenSharing: false, isScreenPickerOpen: false, remoteScreenShareTrack: null, remoteScreenShareIdentity: null, statusMessage: '', isEnding: false, isMinimized: false });
      try { (window as any).orbita?.closeCallWindow?.(); } catch {}
    },

    handleBusy: (roomName?: string) => {
      const state = get();
      if (!state.activeCall || (roomName && state.activeCall.roomName !== roomName)) return;
      clearSignalRetryTimers();
      set({ callState: 'ended', statusMessage: i18n.t('call.busy'), activeCall: { ...state.activeCall, endedStatus: 'busy' } });
      callSoundService.stop(); callSoundService.play('end');
      get().endCall(false);
    },

    handleReject: (roomName?: string) => {
      const state = get();
      if (!state.activeCall || (roomName && state.activeCall.roomName !== roomName)) return;
      clearSignalRetryTimers();
      set({ callState: 'ended', statusMessage: i18n.t('call.rejected'), activeCall: { ...state.activeCall, endedStatus: 'rejected' } });
      callSoundService.stop(); callSoundService.play('end');
      get().endCall(false);
    },

    handleAccept: async (roomName?: string, peerEphemeralPublicKey?: string) => {
      const state = get();
      if (!state.activeCall || (roomName && state.activeCall.roomName !== roomName)) return;
      clearSignalRetryTimers();
      if (ringingOfferIntervalTimer) { clearInterval(ringingOfferIntervalTimer); ringingOfferIntervalTimer = null; }
      console.log(`${LOG_PREFIX} handleAccept: callee accepted`);
      callSoundService.stop();

      let nextVerificationSecret = state.activeCall.verificationSecret;
      let nextEmojis = state.activeCall.verificationEmojis;
      const effectivePeerKey = peerEphemeralPublicKey || state.activeCall.peerEphemeralPublicKey;
      if (effectivePeerKey && state.activeCall.ephemeralPrivateKey) {
        const chat = useChatStore.getState().chats.find((c) => c.id === state.activeCall?.chatId || c.peerCode === state.activeCall?.chatId);
        nextVerificationSecret = computeCallSessionSecret(
          chat,
          state.activeCall.chatId,
          state.activeCall.roomName,
          state.activeCall.ephemeralPrivateKey,
          effectivePeerKey,
        );
        const effectiveSalt = state.activeCall.verificationSalt || state.activeCall.roomName;
        if (nextVerificationSecret && effectiveSalt) {
          try {
            nextEmojis = await generateCallVerificationEmojis(`${nextVerificationSecret}:${effectiveSalt}:${state.activeCall.roomName}`);
          } catch {}
        }
      }

      set({
        callState: 'connecting',
        statusMessage: i18n.t('call.connecting'),
        activeCall: {
          ...state.activeCall,
          peerEphemeralPublicKey: effectivePeerKey,
          verificationSecret: nextVerificationSecret,
          verificationEmojis: nextEmojis,
        },
      });
      if (noAnswerTimer) { clearTimeout(noAnswerTimer); noAnswerTimer = null; }

      if (connectingTimeoutTimer) clearTimeout(connectingTimeoutTimer);
      connectingTimeoutTimer = setTimeout(() => {
        if (get().callState === 'connecting') {
          console.warn(`${LOG_PREFIX} Caller connecting timeout, ending call`);
          const act = get().activeCall;
          if (act) set({ activeCall: { ...act, endedStatus: 'failed' }, callState: 'ended' });
          get().endCall();
        }
      }, CONNECTING_TIMEOUT_MS);

      const isElectronSeparateCallWindow = isSeparateCallWindowMode();
      if (!isElectronSeparateCallWindow && liveKitService.status !== 'connected' && liveKitService.status !== 'connecting') {
        try {
          const { roomName: actRoomName, verificationSalt, verificationSecret } = get().activeCall || state.activeCall;
          const sessionKey = verificationSecret ? (verificationSalt ? `${verificationSecret}:${verificationSalt}` : verificationSecret) : undefined;
          const { identity: callerIdentity, name: callerName } = getLivekitParticipantIdentity(state.myNickname || 'YOU');
          const { token, url } = await fetchLivekitToken(actRoomName, callerIdentity, callerName);
          await liveKitService.connect(actRoomName, token, url, sessionKey);
        } catch (err) {
          console.error(`${LOG_PREFIX} Caller LiveKit connect error on accept:`, err);
        }
      }

      if (!isElectronSeparateCallWindow && liveKitService.remoteParticipants.length > 0) activateConnected();
    },

    handleConnected: (syncedConnectedAt?: number, roomName?: string, peerEphemeralPublicKey?: string) => {
      console.log(`${LOG_PREFIX} handleConnected with ts:`, syncedConnectedAt);
      const state = get();
      if (!state.activeCall || (roomName && state.activeCall.roomName !== roomName)) return;
      if (peerEphemeralPublicKey && state.activeCall.ephemeralPrivateKey && !state.activeCall.peerEphemeralPublicKey) {
        const chat = useChatStore.getState().chats.find((c) => c.id === state.activeCall?.chatId || c.peerCode === state.activeCall?.chatId);
        const secret = computeCallSessionSecret(
          chat,
          state.activeCall.chatId,
          state.activeCall.roomName,
          state.activeCall.ephemeralPrivateKey,
          peerEphemeralPublicKey,
        );
        const salt = state.activeCall.verificationSalt || state.activeCall.roomName;
        if (secret && salt) {
          generateCallVerificationEmojis(`${secret}:${salt}:${state.activeCall.roomName}`)
            .then((emojis) => {
              set((st) => st.activeCall ? {
                activeCall: {
                  ...st.activeCall,
                  peerEphemeralPublicKey,
                  verificationSecret: secret,
                  verificationEmojis: emojis,
                },
              } : st);
            })
            .catch(() => {});
        }
      }
      if (connectingTimeoutTimer) { clearTimeout(connectingTimeoutTimer); connectingTimeoutTimer = null; }
      if (noAnswerTimer) { clearTimeout(noAnswerTimer); noAnswerTimer = null; }
      clearSignalRetryTimers();
      if (state.callState === 'connected' && !syncedConnectedAt) return;
      activateConnected(syncedConnectedAt);
    },

    handleCancel: (roomName?: string) => {
      console.log(`${LOG_PREFIX} Remote cancelled`);
      const state = get();
      if (roomName && state.activeCall?.roomName !== roomName && state.incomingCall?.roomName !== roomName) return;
      clearSignalRetryTimers();
      callSoundService.stop();
      const room = state.activeCall?.roomName || state.incomingCall?.roomName;
      if (room) get().addProcessedRoomName(room);
      if (!state.activeCall && !state.incomingCall) return;
      if (state.incomingCall && (!state.activeCall || (roomName && state.incomingCall.roomName === roomName))) {
        if (incomingAutoRejectTimer) { clearTimeout(incomingAutoRejectTimer); incomingAutoRejectTimer = null; }
        callSoundService.play('end');
        set({ incomingCall: null, callState: 'idle', statusMessage: '', isEnding: false });
        try { (window as any).orbita?.closeCallWindow?.(); } catch {}
        return;
      }
      if (state.activeCall) {
        if (state.callState === 'preparing') {
          get().endCall(true);
          return;
        }
        set({ activeCall: { ...state.activeCall, endedStatus: 'missed' }, callState: 'ended' });
      }
      get().endCall(false);
    },

    handleHangup: (roomName?: string) => {
      console.log(`${LOG_PREFIX} Remote hung up`);
      const state = get();
      if (roomName && state.activeCall?.roomName !== roomName && state.incomingCall?.roomName !== roomName) return;
      clearSignalRetryTimers();
      callSoundService.stop();
      const room = state.activeCall?.roomName || state.incomingCall?.roomName;
      if (room) get().addProcessedRoomName(room);
      if (!state.activeCall && !state.incomingCall) return;
      if (state.incomingCall && (!state.activeCall || (roomName && state.incomingCall.roomName === roomName))) {
        if (incomingAutoRejectTimer) { clearTimeout(incomingAutoRejectTimer); incomingAutoRejectTimer = null; }
        callSoundService.play('end');
        set({ incomingCall: null, callState: 'idle', statusMessage: '', isEnding: false });
        try { (window as any).orbita?.closeCallWindow?.(); } catch {}
        return;
      }
      if (state.activeCall) {
        const newStatus = state.callState === 'connected' ? 'completed' : 'failed';
        set({ activeCall: { ...state.activeCall, endedStatus: newStatus }, callState: 'ended', statusMessage: '' });
      }
      get().endCall(false);
    },

    setMicEnabled: async (enabled: boolean) => {
      const state = get();
      if (state.isMicEnabled === enabled) return;
      set({ isMicEnabled: enabled });
      if (state.activeCall) set({ activeCall: { ...state.activeCall, isMuted: !enabled } });
      const isElectronSeparateCallWindow = isSeparateCallWindowMode();
      if (!isElectronSeparateCallWindow) {
        try {
          const isGroup = state.activeCall?.chatType === 'group';
          const svc = isGroup ? groupLiveKitService : liveKitService;
          if (enabled) {
            await svc.enableMicrophone();
          } else {
            await svc.disableMicrophone();
          }
        } catch (err) {
          console.error(`${LOG_PREFIX} setMicEnabled failed:`, err);
        }
      }
    },

    toggleMic: async () => {
      return get().setMicEnabled(!get().isMicEnabled);
    },

    toggleVideo: async (explicitVal?: boolean) => {
      const state = get();
      const next = typeof explicitVal === 'boolean' ? explicitVal : !state.isVideoEnabled;
      set({ isVideoEnabled: next });
      if (state.activeCall) set({ activeCall: { ...state.activeCall, isVideoEnabled: next } });
      const isElectronSeparateCallWindow = isSeparateCallWindowMode();
      if (!isElectronSeparateCallWindow) {
        try {
          const isGroup = state.activeCall?.chatType === 'group';
          const svc = isGroup ? groupLiveKitService : liveKitService;
          if (next) {
            await svc.enableCamera();
          } else {
            await svc.disableCamera();
          }
        } catch (err) {
          console.error(`${LOG_PREFIX} toggleVideo failed:`, err);
        }
      }
    },
    openScreenPicker: () => set({ isScreenPickerOpen: true }),
    closeScreenPicker: () => set({ isScreenPickerOpen: false }),

    startScreenShareWithOptions: async (options) => {
      set({ isScreenPickerOpen: false });
      const isElectronSeparateCallWindow = isSeparateCallWindowMode();
      if (!isElectronSeparateCallWindow) {
        try {
          const isGroup = get().activeCall?.chatType === 'group';
          const svc = isGroup ? groupLiveKitService : liveKitService;
          await svc.startScreenShare(options);
        } catch (err) {
          console.error(`${LOG_PREFIX} startScreenShareWithOptions failed:`, err);
        }
      }
    },

    stopScreenShare: async () => {
      const isElectronSeparateCallWindow = isSeparateCallWindowMode();
      if (!isElectronSeparateCallWindow) {
        try {
          const isGroup = get().activeCall?.chatType === 'group';
          const svc = isGroup ? groupLiveKitService : liveKitService;
          await svc.stopScreenShare();
        } catch (err) {
          console.error(`${LOG_PREFIX} stopScreenShare failed:`, err);
        }
      }
    },

    toggleScreenShare: async () => {
      const state = get();
      if (state.isScreenSharing) {
        await state.stopScreenShare();
      } else {
        state.openScreenPicker();
      }
    },

    updateParticipants: (participants) => { const act = get().activeCall; if (act) set({ activeCall: { ...act, participants } }); },

    updateConnectionQuality: (quality) => {
      set({ connectionQuality: quality });
      const act = get().activeCall;
      if (act) set({ activeCall: { ...act, connectionQuality: quality } });
    },

    reset: () => {
      liveKitService.disconnect().catch((err) => console.error(`${LOG_PREFIX} reset disconnect error:`, err));
      clearAllTimers();
      callSoundService.stop();
      activationInProgress = false;
      set({ activeCall: null, incomingCall: null, callState: 'idle', duration: 0, isMicEnabled: false, isVideoEnabled: false, isScreenSharing: false, isScreenPickerOpen: false, remoteScreenShareTrack: null, remoteScreenShareIdentity: null, connectionQuality: 'unknown', statusMessage: '', isEnding: false, isMinimized: false });
    },
  };
});

let lastKnownCallState = 'idle';
let persistentBc: BroadcastChannel | null = null;

const syncCallState = (state: CallStore) => {
  if (typeof window === 'undefined') return;
  const isStandaloneCallWindow = window.location.pathname.includes('call.html') || new URLSearchParams(window.location.search).get('view') === 'call' || window.location.hash === '#call';
  if (isStandaloneCallWindow) return;
  const chat = state.activeCall
    ? useChatStore.getState().chats.find((c) => c.id === state.activeCall?.chatId)
    : state.incomingCall ? useChatStore.getState().chats.find((c) => c.id === state.incomingCall?.chatId) : null;
  const myAvatar = useAuthStore.getState().avatarUrl || null;
  const knownAvatars: Record<string, string> = {};
  for (const c of (useChatStore.getState().chats || [])) {
    if (c.avatarUrl) {
      if (c.peerCode) knownAvatars[c.peerCode] = c.avatarUrl;
      if (c.id) knownAvatars[c.id] = c.avatarUrl;
    }
  }
  for (const u of Object.values(useChatStore.getState().usersById || {})) {
    if ((u as any)?.avatarUrl) {
      if ((u as any).id) knownAvatars[(u as any).id] = (u as any).avatarUrl;
    }
  }
  const members = (chat?.members || []).map((m: any) => {
    const avatar = m.avatarUrl || m.avatar_url || (m.userId ? knownAvatars[m.userId] : null) || (m.userCode ? knownAvatars[m.userCode] : null);
    return avatar ? { ...m, avatarUrl: avatar } : m;
  });
  const payload = {
    activeCall: state.activeCall ? {
      ...state.activeCall,
      chatType: chat?.type || state.activeCall.chatType || 'private',
      members,
      otherName: chat?.name || state.activeCall.chatId,
      otherAvatar: chat?.avatarUrl || null,
      verificationEmojis: state.activeCall.verificationEmojis,
      verificationSecret: state.activeCall.verificationSecret,
      verificationSalt: state.activeCall.verificationSalt,
    } : null,
    myAvatar,
    knownAvatars,
    incomingCall: state.incomingCall ? { ...state.incomingCall, otherName: chat?.name || state.incomingCall.from, otherAvatar: chat?.avatarUrl || null } : null,
    callState: state.callState, isMicEnabled: state.isMicEnabled, isVideoEnabled: state.isVideoEnabled, isScreenSharing: state.isScreenSharing, duration: state.duration, statusMessage: state.statusMessage, myNickname: state.myNickname,
    peerVolume: state.peerVolume, micVolume: state.micVolume,
    noiseSuppressionMode: useChatStore.getState().noiseSuppressionMode || (useChatStore.getState().noiseSuppression ? 'standard' : 'none'),
  };
  try {
    if (state.callState !== 'idle' && state.callState !== 'ended') {
      sessionStorage.setItem('orbita_active_call_state', JSON.stringify(payload));
    } else {
      sessionStorage.removeItem('orbita_active_call_state');
    }
  } catch {}
  const useSeparateWindow = isSeparateCallWindowMode();
  if (useSeparateWindow) {
    try { (window as any).orbita?.sendCallState?.(payload); } catch {}
    try {
      if (!persistentBc) persistentBc = new BroadcastChannel('orbita-call-channel');
      persistentBc.postMessage({ type: 'CALL_STATE_UPDATE', payload });
    } catch {}
  }
  const prevCallState = lastKnownCallState;
  lastKnownCallState = state.callState;
  if (useSeparateWindow && state.callState !== 'idle' && state.callState !== 'ended' && prevCallState === 'idle') {
    try { (window as any).orbita?.openCallWindow?.(payload); } catch {}
  } else if (state.callState === 'idle' || state.callState === 'ended' || !useSeparateWindow) {
    try { (window as any).orbita?.closeCallWindow?.(); } catch {}
  }
};

const handleCallAction = (action: { type: string; payload?: any }) => {
  const store = useCallStore.getState();
  switch (action.type) {
    case 'initiateCall': store.initiateCall(); break;
    case 'answerCall': store.answerCall(store.myNickname || action.payload || 'Пользователь'); break;
    case 'rejectCall': store.rejectCall(); break;
    case 'cancelCall':
      lastKnownCallState = 'idle';
      try { void liveKitService.stopScreenShare(); } catch {}
      store.endCall(true, action.payload?.remainingRemotes ?? 0);
      try { (window as any).orbita?.closeCallWindow?.(); } catch {}
      break;
    case 'endCall':
      try { void liveKitService.stopScreenShare(); } catch {}
      store.endCall(false, action.payload?.remainingRemotes);
      break;
    case 'toggleMic':
      if (typeof action.payload === 'boolean') {
        store.setMicEnabled(action.payload);
      } else {
        store.toggleMic();
      }
      break;
    case 'setMicEnabled':
      store.setMicEnabled(!!action.payload);
      break;
    case 'toggleVideo': store.toggleVideo(action.payload); break;
    case 'toggleScreenShare': store.toggleScreenShare(); break;
    case 'startScreenShareWithOptions': store.startScreenShareWithOptions(action.payload); break;
    case 'stopScreenShare': store.stopScreenShare(); break;
    case 'setPeerVolume': store.setPeerVolume(action.payload); break;
    case 'setMicVolume': store.setMicVolume(action.payload); break;
    case 'setNoiseSuppressionMode':
      useChatStore.getState().setNoiseSuppressionMode(action.payload);
      liveKitService.setNoiseSuppressionMode(action.payload);
      break;
    case 'switchAudioDevice':
      if (action.payload?.kind && action.payload?.deviceId) {
        liveKitService.switchDevice(action.payload.kind, action.payload.deviceId);
        if (action.payload.kind === 'audioinput') useChatStore.getState().setSelectedMicrophoneId(action.payload.deviceId);
        if (action.payload.kind === 'audiooutput') useChatStore.getState().setSelectedSpeakerId(action.payload.deviceId);
      }
      break;
    case 'syncMediaState':
      if (action.payload) {
        useCallStore.setState(action.payload);
      }
      break;
    case 'activateConnected':
      if (connectingTimeoutTimer) { clearTimeout(connectingTimeoutTimer); connectingTimeoutTimer = null; }
      if (noAnswerTimer) { clearTimeout(noAnswerTimer); noAnswerTimer = null; }
      callSoundService.stop();
      store.handleConnected(action.payload);
      break;
    case 'openChat':
      if (action.payload) {
        useCallStore.getState().setMinimized(true);
        try {
          (window as any).orbita?.showWindow?.();
        } catch {}
        const { chatId, peerCode, name, avatarUrl } = action.payload;
        const chatStore = useChatStore.getState();
        if (chatId && chatStore.chats.some(c => c.id === chatId)) {
          chatStore.setActiveChat(chatId);
        } else if (peerCode) {
          const myCode = chatStore.myCode;
          const myUid = useAuthStore.getState().userId;
          const myIds = [myCode, myUid].filter((x): x is string => typeof x === 'string' && x.length > 0);

          const candidateCodes = new Set<string>();
          candidateCodes.add(peerCode);
          for (const c of chatStore.chats) {
            if (c.members) {
              const mb = c.members.find((m: any) => m.userId === peerCode || m.userCode === peerCode || (m as any).user_code === peerCode || (m as any).user_id === peerCode);
              if (mb?.userCode) candidateCodes.add(mb.userCode);
              if ((mb as any)?.user_code) candidateCodes.add((mb as any).user_code);
              if (mb?.userId) candidateCodes.add(mb.userId);
            }
          }
          for (const u of Object.values(chatStore.usersById || {})) {
            if (u.id === peerCode || (u as any).userId === peerCode || (u as any).userCode === peerCode || (u as any).user_code === peerCode) {
              if (u.id) candidateCodes.add(u.id);
              if ((u as any).userCode) candidateCodes.add((u as any).userCode);
              if ((u as any).userId) candidateCodes.add((u as any).userId);
            }
          }
          myIds.forEach((id) => candidateCodes.delete(id));

          const candidateArray = Array.from(candidateCodes);
          const target36 = candidateArray.find((c) => c.length === 36);
          const targetCode = target36 || candidateArray.find((c) => c.length !== 64) || candidateArray[0];

          const directChatIds = new Set<string>();
          for (const mId of myIds) {
            for (const cCode of candidateArray) {
              directChatIds.add(getDirectChatId(mId, cCode));
            }
          }

          const matchingChats = chatStore.chats.filter(
            (c) =>
              c.type === 'private' &&
              c.id !== 'notes' &&
              (directChatIds.has(c.id) ||
                (c.peerCode && candidateCodes.has(c.peerCode)) ||
                (c.originalPeerCode && candidateCodes.has(c.originalPeerCode)) ||
                ((c as any).userId && candidateCodes.has((c as any).userId)) ||
                (avatarUrl && c.avatarUrl && c.avatarUrl === avatarUrl))
          );
          const existing = matchingChats.find((c) => c.peerCode && c.peerCode.length === 36) || matchingChats[0];
          if (existing) {
            matchingChats.forEach((c) => {
              if (c.id !== existing.id && c.peerCode && c.peerCode.length === 64) {
                chatStore.deleteChat(c.id);
              }
            });
            chatStore.setActiveChat(existing.id);
          } else if (targetCode) {
            const myKeys = generateKeyPair();
            const preferredMyId = myCode || myIds.find((id) => id.length === 36) || myIds[0];
            const newChatId = (preferredMyId && targetCode) ? getDirectChatId(preferredMyId, targetCode) : generateChatId();
            chatStore.addChat({
              id: newChatId,
              type: 'private',
              name: name || 'User',
              lastMsg: '',
              online: false,
              isChatInitiator: true,
              sharedSecret: myKeys.privateKey,
              avatarUrl: avatarUrl || undefined,
              peerCode: targetCode,
              originalPeerCode: targetCode,
            });
            chatStore.setActiveChat(newChatId);
          }
        }
      }
      break;
  }
};

if (typeof window !== 'undefined') {
  const isStandaloneCallWindow = window.location.pathname.includes('call.html') || new URLSearchParams(window.location.search).get('view') === 'call' || window.location.hash === '#call';
  if (!isStandaloneCallWindow) {
    window.addEventListener('beforeunload', () => {
      const cur = useCallStore.getState();
      if (cur.callState !== 'idle' && cur.callState !== 'ended') {
        cur.endCall(true);
      }
    });
    useCallStore.subscribe((state) => { syncCallState(state); });
    const orbita = (window as any).orbita;
    orbita?.onCallAction?.((action: any) => { handleCallAction(action); });
    try {
      const bc = new BroadcastChannel('orbita-call-channel');
      bc.onmessage = (event) => {
        if (event.data?.type === 'CALL_ACTION') handleCallAction({ type: event.data.action, payload: event.data.payload });
        else if (event.data?.type === 'REQUEST_CALL_STATE') syncCallState(useCallStore.getState());
        else if (event.data?.type === 'OPEN_CHAT' && event.data?.payload) {
          handleCallAction({ type: 'openChat', payload: event.data.payload });
        }
      };
    } catch {}
  }
}