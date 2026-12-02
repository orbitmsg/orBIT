import React, { useCallback, useEffect } from 'react';
import { useChatStore, type Message } from '../../../store/useChatStore';
import { useAuthStore, getInitialNumericId } from '../../../store/useAuthStore';
import { useToastStore } from '../../../store/useToastStore';
import { ablyService } from '../../../services/ablyService';
import { aivenRelayService } from '../../../services/aivenRelayService';
import { supportService } from '../../../services/supportService';
import { getPusher } from '../../../utils/pusher';
import { generateChatId, getDirectChatId, generateKeyPair } from '../../../lib/crypto';
import { parseOrbitaLink } from '../../../utils/inviteLink';
import { useDevicePermissionStore } from '../../../store/useDevicePermissionStore';
import { buildReplyQuoteText } from '../../../utils/messageUtils';

export interface UseChatChannelsAndCallsProps {
  activeChatId: string | null;
  activeChat: any;
  messages: Message[];
  setHighlightedIndex: (idx: number | null) => void;
  setReplyingTo: React.Dispatch<React.SetStateAction<any>>;
  setInputText: React.Dispatch<React.SetStateAction<string>>;
  inputRef: React.RefObject<any>;
  setUnsafeLinkData: React.Dispatch<React.SetStateAction<{ isOpen: boolean; url: string }>>;
  myCode: string;
  myNickname: string;
  voiceCallsEnabled: boolean;
  startCall: (chatId: string, type: 'audio' | 'video', nickname: string) => Promise<any>;
  showToast: (msg: string) => void;
  t: (key: string, defaultVal?: any) => string;
}

export interface UseChatChannelsAndCallsReturn {
  handleLinkClick: (url: string) => void;
  handleOpenDirectChat: (senderId?: string, senderName?: string, memberObj?: any) => void;
  handleOpenSenderProfile: (senderId?: string, senderName?: string, senderAvatar?: string | null) => void;
  handleAudioCallPress: () => Promise<void>;
  handleCallPress: () => Promise<void>;
  handleMediaGoToMessage: (msgId: string) => void;
  handleMediaForwardMessage: (msgId: string) => void;
  handleMediaDeleteMessage: (msgId: string) => void;
  handleMessageButtonClick: (btn: { text: string; action: string; url?: string; data?: string }) => void;
}

export const useChatChannelsAndCalls = ({
  activeChatId,
  activeChat,
  messages,
  setHighlightedIndex,
  setReplyingTo,
  setInputText,
  inputRef,
  setUnsafeLinkData,
  myCode,
  myNickname,
  voiceCallsEnabled,
  startCall,
  showToast,
  t,
}: UseChatChannelsAndCallsProps): UseChatChannelsAndCallsReturn => {

  const openUserByUsername = useCallback((rawTarget: string) => {
    const targetUsername = rawTarget.replace(/^@+/, '').trim().toLowerCase();
    if (!targetUsername) return;

    const myUid = useAuthStore.getState().userId;
    const myUserCode = useChatStore.getState().myCode;
    const myUsername = useAuthStore.getState().username?.toLowerCase();

    if (targetUsername === myUsername || targetUsername === myUserCode?.toLowerCase() || targetUsername === myUid?.toLowerCase()) {
      useChatStore.getState().setActiveChat('notes');
      useChatStore.getState().setActiveProfileChatId('notes');
      return;
    }

    const currentChats = useChatStore.getState().chats;
    const existingChat = currentChats.find(
      (c) =>
        c.type === 'private' &&
        ((c.username && c.username.toLowerCase() === targetUsername) ||
          c.peerCode?.toLowerCase() === targetUsername ||
          c.originalPeerCode?.toLowerCase() === targetUsername)
    );

    if (existingChat) {
      useChatStore.getState().setActiveChat(existingChat.id);
      useChatStore.getState().setActiveProfileChatId(existingChat.id);
      return;
    }

    aivenRelayService.lookupProfileByUsername(targetUsername).then((user) => {
      if (!user) {
        useToastStore.getState().showToast(t('chatWindow.userNotFound'), 'text');
        return;
      }

      const currentList = useChatStore.getState().chats;
      const matched = currentList.find(
        (c) =>
          c.type === 'private' &&
          (c.peerCode === user.user_code ||
            c.originalPeerCode === user.user_code ||
            (user.numeric_id && c.numericId === user.numeric_id) ||
            (user.username && c.username && c.username.toLowerCase() === user.username.toLowerCase()))
      );

      if (matched) {
        useChatStore.getState().setActiveChat(matched.id);
        useChatStore.getState().setActiveProfileChatId(matched.id);
        return;
      }

      const brokenChat = currentList.find((c) => c.id === user.user_code);
      if (brokenChat) {
        useChatStore.getState().deleteChat(user.user_code);
      }

      const myC = useChatStore.getState().myCode;
      const newChatId = (myC && user.user_code && /^\d{8}$/.test(user.user_code))
        ? getDirectChatId(myC, user.user_code)
        : generateChatId();
      const draftChat = {
        id: newChatId,
        type: 'private' as const,
        name: user.nickname || 'User',
        avatarUrl: user.avatar_url || undefined,
        bannerUrl: user.banner_url || undefined,
        username: user.username || undefined,
        numericId: user.numeric_id || getInitialNumericId(user.user_code),
        description: user.bio || undefined,
        birthday: user.birthday || undefined,
        peerCode: user.user_code,
        originalPeerCode: user.user_code,
        lastMsg: '',
        online: false,
        unreadCount: 0,
        createdAt: Date.now(),
        notificationsEnabled: true,
        isDraft: false,
        isChatInitiator: true,
        peerPublicKey: user.public_key || null,
      };

      useChatStore.getState().addChat(draftChat as any);
      useChatStore.getState().setActiveChat(newChatId);
      useChatStore.getState().setActiveProfileChatId(newChatId);
    }).catch(() => {
      useToastStore.getState().showToast(t('chatWindow.userNotFound'), 'text');
    });
  }, [t]);

  const handleLinkClick = useCallback((url: string) => {
    const cleanUrl = url.trim();
    const parsed = parseOrbitaLink(cleanUrl);

    if (parsed) {
      if (parsed.kind === 'slug') {
        const lowerSlug = parsed.identifier.toLowerCase();
        const existingUser = useChatStore.getState().chats.find(
          (c) =>
            c.type === 'private' &&
            ((c.username && c.username.toLowerCase() === lowerSlug) ||
              c.peerCode?.toLowerCase() === lowerSlug ||
              c.originalPeerCode?.toLowerCase() === lowerSlug)
        );
        if (existingUser) {
          useChatStore.getState().setActiveChat(existingUser.id);
          useChatStore.getState().setActiveProfileChatId(existingUser.id);
          return;
        }
        openUserByUsername(lowerSlug);
        return;
      }
      if (parsed.kind === 'user') {
        openUserByUsername(parsed.identifier);
        return;
      }
    }

    if (cleanUrl.startsWith('@')) {
      const handle = cleanUrl.slice(1).toLowerCase();
      const store = useChatStore.getState();
      const curChat = store.chats.find((c) => c.id === store.activeChatId);
      if (curChat?.type === 'group' && Array.isArray(curChat.members)) {
        const matchedMember = curChat.members.find((m) => {
          const uname = (m.username || '').replace(/^@+/, '').toLowerCase();
          const nname = (m.nickname || '').replace(/\s+/g, '_').toLowerCase();
          const code = (m.userCode || '').toLowerCase();
          return (uname && uname === handle) || (nname && nname === handle) || (code && code === handle);
        });
        if (matchedMember && matchedMember.userCode) {
          const existingDirect = store.chats.find(
            (c) => c.type === 'private' && (c.peerCode === matchedMember.userCode || c.originalPeerCode === matchedMember.userCode || c.id === matchedMember.userCode)
          );
          if (existingDirect) {
            store.setActiveProfileChatId(existingDirect.id);
            return;
          }
          if (matchedMember.username) {
            openUserByUsername(matchedMember.username);
            return;
          }
        }
      }
      openUserByUsername(cleanUrl);
      return;
    }

    setUnsafeLinkData({ isOpen: true, url: cleanUrl });
  }, [setUnsafeLinkData, openUserByUsername]);

  const resolveOrCreateDirectChat = useCallback((senderId?: string, senderName?: string, memberObj?: any): string | null => {
    const chatStore = useChatStore.getState();
    const storeMyCode = chatStore.myCode;
    const myUid = useAuthStore.getState().userId;
    const myIds = [storeMyCode, myUid].filter((x): x is string => typeof x === 'string' && x.length > 0);

    const candidateCodes = new Set<string>();
    if (senderId) candidateCodes.add(senderId);
    if (memberObj?.userCode) candidateCodes.add(memberObj.userCode);
    if (memberObj?.user_code) candidateCodes.add(memberObj.user_code);
    if (memberObj?.userId) candidateCodes.add(memberObj.userId);
    if (memberObj?.user_id) candidateCodes.add(memberObj.user_id);
    const targetAvatar = memberObj?.avatarUrl || memberObj?.avatar_url || null;

    if (senderId && myIds.includes(senderId)) {
      return 'notes';
    }

    myIds.forEach((myId) => candidateCodes.delete(myId));
    if (candidateCodes.size === 0) return null;

    for (const code of Array.from(candidateCodes)) {
      for (const c of chatStore.chats) {
        if (c.type === 'private' && c.id !== 'notes') {
          if (
            (c.peerCode && candidateCodes.has(c.peerCode)) ||
            (c.originalPeerCode && candidateCodes.has(c.originalPeerCode)) ||
            ((c as any).userId && candidateCodes.has((c as any).userId)) ||
            (targetAvatar && c.avatarUrl && c.avatarUrl === targetAvatar)
          ) {
            if (c.peerCode) candidateCodes.add(c.peerCode);
            if (c.originalPeerCode) candidateCodes.add(c.originalPeerCode);
            if ((c as any).userId) candidateCodes.add((c as any).userId);
          }
        }
      }
      for (const u of Object.values(chatStore.usersById || {})) {
        if (u.id === code || (u as any).userId === code || (u as any).userCode === code || (u as any).user_code === code) {
          if (u.id) candidateCodes.add(u.id);
          if ((u as any).userCode) candidateCodes.add((u as any).userCode);
          if ((u as any).userId) candidateCodes.add((u as any).userId);
        }
      }
    }
    myIds.forEach((myId) => candidateCodes.delete(myId));

    const isHyphenatedUuid = (s: string) => /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(s);
    const candidateArray = Array.from(candidateCodes);
    const nonUuid = candidateArray.find((c) => !isHyphenatedUuid(c) && c.length !== 64);
    const targetCode = nonUuid || candidateArray.find((c) => c.length !== 64) || candidateArray[0];
    if (!targetCode) return null;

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
          (targetAvatar && c.avatarUrl && c.avatarUrl === targetAvatar))
    );
    const existing = matchingChats.find((c) => c.peerCode && /^\d{8}$/.test(c.peerCode)) || matchingChats[0];

    if (existing) {
      matchingChats.forEach((c) => {
        if (c.id !== existing.id && c.peerCode && c.peerCode.length === 64) {
          chatStore.deleteChat(c.id);
        }
      });
      return existing.id;
    }

    const myKeys = generateKeyPair();
    const preferredMyId = storeMyCode || myIds.find((id) => /^\d{8}$/.test(id)) || myIds[0];
    const newChatId = (preferredMyId && targetCode) ? getDirectChatId(preferredMyId, targetCode) : generateChatId();
    const cachedUser = chatStore.usersById?.[targetCode];
    const targetName = memberObj?.nickname || cachedUser?.nickname || senderName || targetCode;
    const targetAv = targetAvatar || cachedUser?.avatarUrl || null;
    chatStore.addChat({
      id: newChatId,
      type: 'private',
      name: targetName,
      lastMsg: '',
      online: false,
      isChatInitiator: true,
      sharedSecret: myKeys.privateKey,
      avatarUrl: targetAv || undefined,
      username: memberObj?.username || cachedUser?.username || undefined,
      numericId: getInitialNumericId(targetCode),
      peerCode: targetCode,
      originalPeerCode: targetCode,
    });
    return newChatId;
  }, []);

  const handleOpenDirectChat = useCallback((senderId?: string, senderName?: string, memberObj?: any) => {
    const resolvedId = resolveOrCreateDirectChat(senderId, senderName, memberObj);
    if (resolvedId) {
      useChatStore.getState().setActiveChat(resolvedId);
    }
  }, [resolveOrCreateDirectChat]);

  const handleOpenSenderProfile = useCallback((senderId?: string, senderName?: string, senderAvatar?: string | null) => {
    const groupMember = Array.isArray(activeChat?.members)
      ? activeChat.members.find((m: any) => (
          (senderId && (m.userCode === senderId || m.userCode === senderId.trim())) ||
          (senderName && m.nickname === senderName)
        ))
      : undefined;
    const resolvedId = resolveOrCreateDirectChat(senderId, senderName, groupMember || (senderAvatar ? { avatarUrl: senderAvatar } : undefined));
    if (resolvedId) {
      useChatStore.getState().setActiveProfileChatId(resolvedId);
    }
  }, [activeChat?.members, resolveOrCreateDirectChat]);

  const handleAudioCallPress = useCallback(async () => {
    if (!activeChatId) return;
    if (activeChatId === 'notes') {
      showToast(t('chatWindow.calls_not_available'));
      return;
    }
    if (!voiceCallsEnabled) {
      showToast(t('settings.voice_calls_disabled'));
      return;
    }
    const micGranted = await useDevicePermissionStore.getState().requestPermission('microphone');
    if (!micGranted) return;
    startCall(activeChatId, 'audio', myNickname).catch((err) => {
      console.error('[Call] Error starting call:', err);
      showToast(t('call.connection_error'));
    });
  }, [activeChatId, myNickname, startCall, t, showToast, voiceCallsEnabled]);

  const handleCallPress = handleAudioCallPress;

  const handleMediaGoToMessage = useCallback((msgId: string) => {
    const el = document.querySelector(`[data-message-id="${msgId}"]`);
    if (el) {
      el.scrollIntoView({ behavior: 'smooth', block: 'center' });
      const idx = messages.findIndex((m) => m.id === msgId);
      if (idx !== -1) {
        setHighlightedIndex(idx);
        setTimeout(() => setHighlightedIndex(null), 2000);
      }
    }
  }, [messages, setHighlightedIndex]);

  const handleMediaForwardMessage = useCallback((msgId: string) => {
    const msg = messages.find((m) => m.id === msgId);
    if (msg) {
      setReplyingTo({
        id: msg.id,
        index: messages.indexOf(msg),
        sender: msg.sender,
        text: msg.text || buildReplyQuoteText(msg),
        time: msg.time,
      });
    }
  }, [messages, setReplyingTo]);

  const handleMediaDeleteMessage = useCallback((msgId: string) => {
    if (activeChatId) {
      useChatStore.getState().deleteMessage(activeChatId, msgId);
      try {
        (window as any).orbita?.storageDeleteMessage?.(msgId);
      } catch {}
      const payload = {
        sender: myNickname,
        text: '',
        type: 'delete-message',
        targetMessageId: msgId,
      };
      ablyService.sendMessage(activeChatId, payload).catch(() => {});
      const pusher = getPusher();
      const channel = pusher.subscribe(`private-chat-${activeChatId}`);
      const send = () => {
        try {
          channel.trigger('client-message', payload);
        } catch {}
      };
      if (channel.subscribed) send(); else channel.bind('pusher:subscription_succeeded', send);
      const myUid = useAuthStore.getState().userId;
      const recipientTargets = Array.from(new Set([
        activeChat?.peerCode,
        activeChat?.name && /^\d{8}$/.test(activeChat.name.trim()) ? activeChat.name.trim() : undefined,
      ].filter((x): x is string => Boolean(x && x !== myCode && x !== myUid))));
      for (const rId of recipientTargets) {
        aivenRelayService.deleteMessage(activeChatId, msgId, rId, myCode).catch(() => {});
      }
    }
  }, [activeChat?.peerCode, activeChat?.name, activeChatId, myCode, myNickname]);

  useEffect(() => {
    const handleAction = (action: any) => {
      if (!action) return;
      if (action.chatId && action.chatId !== activeChatId) return;
      if (action.type === 'GOTO_MESSAGE' && action.messageId) {
        handleMediaGoToMessage(action.messageId);
      } else if (action.type === 'FORWARD_MESSAGE' && action.messageId) {
        handleMediaForwardMessage(action.messageId);
      } else if (action.type === 'DELETE_MESSAGE' && action.messageId) {
        handleMediaDeleteMessage(action.messageId);
      } else if (action.type === 'OPEN_ALL_MEDIA') {
        const targetChat = action.chatId || activeChatId;
        if (targetChat) {
          useChatStore.getState().setActiveProfileChatId(targetChat);
        }
      }
    };

    let bc: BroadcastChannel | null = null;
    try {
      bc = new BroadcastChannel('orbita-media-action-channel');
      bc.onmessage = (e) => handleAction(e.data);
    } catch {}

    let mediaBc: BroadcastChannel | null = null;
    try {
      mediaBc = new BroadcastChannel('orbita-media-channel');
      mediaBc.onmessage = (e) => {
        if (e.data?.type === 'REQUEST_MEDIA_PAYLOAD') {
          try {
            mediaBc?.postMessage({
              type: 'SYNC_USERS',
              usersById: useChatStore.getState().usersById,
              myUserId: useAuthStore.getState().userId,
              myNickname: useAuthStore.getState().nickname,
            });
          } catch {}
        }
      };
    } catch {}

    const orbita = (window as any).orbita;
    const unsub = orbita?.onMediaAction?.((action: any) => handleAction(action));

    return () => {
      bc?.close();
      mediaBc?.close();
      unsub?.();
    };
  }, [activeChatId, handleMediaGoToMessage, handleMediaForwardMessage, handleMediaDeleteMessage]);

  const handleMessageButtonClick = useCallback((btn: { text: string; action: string; url?: string; data?: string }) => {
    if (btn.action === 'open_backup') {
      useChatStore.getState().openSettings('backup');
      return;
    }

    if (btn.action === 'send_command') {
      return;
    }

    if (btn.action === 'reply_ticket' && btn.data) {
      setInputText(`/reply ${btn.data} `);
      setTimeout(() => {
        inputRef.current?.focus();
      }, 50);
      return;
    }

    if (btn.action === 'close_ticket' && btn.data) {
      supportService.closeTicket(btn.data);
      return;
    }

    if (btn.action === 'open_url' && btn.url) {
      window.open(btn.url, '_blank', 'noopener,noreferrer');
      return;
    }
  }, [setInputText, inputRef]);

  return {
    handleLinkClick,
    handleOpenDirectChat,
    handleOpenSenderProfile,
    handleAudioCallPress,
    handleCallPress,
    handleMediaGoToMessage,
    handleMediaForwardMessage,
    handleMediaDeleteMessage,
    handleMessageButtonClick,
  };
};
