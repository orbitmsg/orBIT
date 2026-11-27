import { createJSONStorage, PersistOptions } from 'zustand/middleware';
import { ipcStorage, pickBestRatchetState } from './storage';
import { ChatState, Message, MAX_MESSAGES_PER_CHAT } from './types';
import { DEFAULT_THEME_TINT_ID, getThemeTintById } from '../../themes';

export const chatStorePersistConfig: PersistOptions<ChatState, any> = {
  name: 'orbita-chat-storage',
  skipHydration: true,
  storage: createJSONStorage(() => ipcStorage),
  partialize: (state) => ({
    usersById: state.usersById,
    chats: state.chats,
    pinnedChatIds: state.pinnedChatIds,
    deletedChatIds: state.deletedChatIds,
    deletedChatSessions: Object.fromEntries(
      Object.entries(state.deletedChatSessions || {}).map(([id, session]) => {
        const { messages: _, ...rest } = (session as any) || {};
        return [id, rest];
      })
    ),
    passcode: state.passcode,
    currentTheme: state.currentTheme,
    themeTintId: state.themeTintId,
    chatColor: state.chatColor,
    tgThemePresetId: state.tgThemePresetId,
    increaseContrast: state.increaseContrast,
    md3Switches: state.md3Switches,
    distanceUnit: state.distanceUnit,
    timeFormat: state.timeFormat,
    chatBackground: state.chatBackground,
    dotOverlay: state.dotOverlay,
    blurProtection: state.blurProtection,
    hideOnBackground: state.hideOnBackground,
    hideFromScreenCapture: state.hideFromScreenCapture,
    proxyActive: state.proxyActive,
    activeProxyInfo: state.activeProxyInfo,
    myCode: state.myCode,
    codeRotationSpeed: state.codeRotationSpeed,
    nextCodeRotationTime: state.nextCodeRotationTime,
    messageTTLSeconds: state.messageTTLSeconds,
    incomingFriendRequests: state.incomingFriendRequests,
    eyeCareEnabled: state.eyeCareEnabled,
    eyeCareOpacity: state.eyeCareOpacity,
    eyeCareDensity: state.eyeCareDensity,
    screenCaptureProtection: state.screenCaptureProtection,
    minimizeToTray: state.minimizeToTray,
    fontFamily: state.fontFamily,
    textScale: state.textScale,
    dotColor: state.dotColor,
    language: state.language,
    headerEnabled: state.headerEnabled,
    headerTitle: state.headerTitle,
    ringEnabled: state.ringEnabled,
    notificationCount: state.notificationCount,
    notificationPosition: state.notificationPosition,
    notificationHideContent: state.notificationHideContent,
    notificationPreviewTheme: state.notificationPreviewTheme,
    bubbleRadius: state.bubbleRadius,
    notificationSoundEnabled: state.notificationSoundEnabled,
    notificationsEnabled: state.notificationsEnabled,
    notificationFlashTaskbar: state.notificationFlashTaskbar,
    notificationVolume: state.notificationVolume,
    notificationShowName: state.notificationShowName,
    notificationShowText: state.notificationShowText,
    notificationNativeWindows: state.notificationNativeWindows,
    notificationRespectFocus: state.notificationRespectFocus,
    appIcon: state.appIcon,
    notificationIcon: state.notificationIcon,
    voiceCallsEnabled: state.voiceCallsEnabled,
    ghostModeEnabled: state.ghostModeEnabled,
    readReceiptsEnabled: state.readReceiptsEnabled,
    typingIndicatorsEnabled: state.typingIndicatorsEnabled,
    linkPreviewsEnabled: state.linkPreviewsEnabled,
    anonymousForwardingEnabled: state.anonymousForwardingEnabled,
    recentEmojis: state.recentEmojis,
    autoUpdate: state.autoUpdate,
    showInSystemTray: state.showInSystemTray,
    autoLaunch: state.autoLaunch,
    sendOnEnter: state.sendOnEnter,
    useImprovedPlayer: state.useImprovedPlayer,
    noiseSuppression: state.noiseSuppression,
    noiseSuppressionMode: state.noiseSuppressionMode,
    noiseSuppressionVoice: state.noiseSuppression,
    noiseSuppressionCalls: state.noiseSuppression,
    cacheSizeLimit: state.cacheSizeLimit,
    mediaCacheLimit: state.mediaCacheLimit,
    cacheCleanupAge: state.cacheCleanupAge,
    autoLoadMedia: state.autoLoadMedia,
    autoLoadPhotos: state.autoLoadPhotos,
    autoLoadVideos: state.autoLoadVideos,
    autoLoadAudio: state.autoLoadAudio,
    autoLoadFiles: state.autoLoadFiles,
    autoLoadMaxPhotoSizeMb: state.autoLoadMaxPhotoSizeMb,
    autoLoadMaxVideoSizeMb: state.autoLoadMaxVideoSizeMb,
    autoLoadMaxAudioSizeMb: state.autoLoadMaxAudioSizeMb,
    autoLoadMaxFileSizeMb: state.autoLoadMaxFileSizeMb,
    stickersAutoplayPanel: state.stickersAutoplayPanel,
    stickersAutoplayChat: state.stickersAutoplayChat,
    emojiAutoplayPicker: state.emojiAutoplayPicker,
    emojiAutoplayChat: state.emojiAutoplayChat,
    emojiAutoplayReactions: state.emojiAutoplayReactions,
    chatAutoPlayVideos: state.chatAutoPlayVideos,
    chatElementAnimations: state.chatElementAnimations,
    messageDeleteAnimation: state.messageDeleteAnimation,
    reactionSendAnimation: state.reactionSendAnimation,
    callAnimationsEnabled: state.callAnimationsEnabled,
    openMediaInSeparateWindow: state.openMediaInSeparateWindow,
    f11FullscreenEnabled: state.f11FullscreenEnabled,
    maskDataOnScreenshot: state.maskDataOnScreenshot,
    draftsByChatId: state.draftsByChatId,
    callSoundsEnabled: state.callSoundsEnabled,
    alwaysRelayCalls: state.alwaysRelayCalls,
    selectedCameraId: state.selectedCameraId,
    selectedMicrophoneId: state.selectedMicrophoneId,
    selectedSpeakerId: state.selectedSpeakerId,
    screenProtectionEnabled: state.screenProtectionEnabled,
    hideMenuBar: state.hideMenuBar,
    folders: state.folders || [],
    activeFolderId: state.activeFolderId,
  }),
  version: 38,
  migrate: (persistedState: any, version: number) => {
    if (version < 33) {
      const state = persistedState;
      if (state.chats) {
        const messagesByChatId: Record<string, Message[]> = {};
        for (const chat of state.chats) {
          if (chat.messages && Array.isArray(chat.messages)) {
            messagesByChatId[chat.id] = chat.messages.slice(-MAX_MESSAGES_PER_CHAT);
            delete chat.messages;
          }
        }
        state.messagesByChatId = messagesByChatId;
      }
      return state;
    }
    if (version < 34) {
      persistedState.autoLoadMedia = true;
      return persistedState;
    }
    if (version < 35) {
      persistedState.noiseSuppression = persistedState.noiseSuppression ?? persistedState.noiseSuppressionCalls ?? persistedState.noiseSuppressionVoice ?? true;
      return persistedState;
    }
    if (version < 36) {
      persistedState.noiseSuppressionMode = persistedState.noiseSuppressionMode ?? (persistedState.noiseSuppression === false ? 'none' : 'standard');
      return persistedState;
    }
    if (version < 37) {
      if (!persistedState.noiseSuppressionMode || persistedState.noiseSuppressionMode === 'krisp') {
        persistedState.noiseSuppressionMode = 'standard';
      }
      return persistedState;
    }
    if (version < 38) {
      persistedState.themeTintId = persistedState.themeTintId || DEFAULT_THEME_TINT_ID;
      if (!persistedState.chatColor) {
        const defaultTint = getThemeTintById(persistedState.themeTintId);
        persistedState.chatColor = defaultTint.dark.bubbleOwnBg;
      }
      return persistedState;
    }
    return persistedState;
  },
  onRehydrateStorage: () => (state) => {
    if (state) {
      if (!state.themeTintId) {
        state.themeTintId = DEFAULT_THEME_TINT_ID;
      }
      state.setHasHydrated(true);
      state.preloadRecentMessagesFromStorage();
    }
    if (state && !Array.isArray(state.pinnedChatIds)) {
      state.pinnedChatIds = [];
    }
    if (state && Array.isArray(state.chats)) {
      const deletedSet = new Set<string>(Array.isArray(state.deletedChatIds) ? state.deletedChatIds : []);
      const activeChatsList = deletedSet.size > 0
        ? state.chats.filter((c) => c && c.id && !deletedSet.has(c.id))
        : state.chats;
      const privateChats = activeChatsList.filter((c) => c.type === 'private' && c.id !== 'notes');
      const groupChats = activeChatsList.filter((c) => c.type === 'group');
      const otherChats = activeChatsList
        .filter((c) => c.type !== 'private' && c.type !== 'group' || c.id === 'notes')
        .filter((c) => !(c.type === 'channel' && !c.isOwner && c.isSubscribed === false))
        .map((c) => ({
          ...c,
          online: false,
        }));

      const messagesMap = state.messagesByChatId || {};
      for (const delId of deletedSet) {
        delete messagesMap[delId];
        for (const key of Object.keys(messagesMap)) {
          if (key.startsWith(`${delId}:`)) {
            delete messagesMap[key];
          }
        }
      }
      if (deletedSet.size > 0 && Array.isArray(state.pinnedChatIds)) {
        state.pinnedChatIds = state.pinnedChatIds.filter((id) => !deletedSet.has(id));
      }

      const getChatScore = (chat: any): number => {
        let score = 0;
        const msgs = messagesMap[chat.id];
        if (Array.isArray(msgs) && msgs.length > 0) {
          score += msgs.length * 10;
        }
        if (chat.ratchetState) {
          score += 50;
          const progress = (Number(chat.ratchetState.sendIndex) || 0) + (Number(chat.ratchetState.recvIndex) || 0);
          score += progress * 5;
        }
        if (chat.sharedSecret) {
          score += 20;
        }
        if (chat.lastMsg && chat.lastMsg !== 'E2EE_SECURE_CHANNEL_READY' && chat.lastMsg !== 'Заявка отправлена') {
          score += 5;
        }
        return score;
      };

      const groupClusters: typeof groupChats[] = [];
      for (const chat of groupChats) {
        let foundCluster = groupClusters.find((cluster) =>
          cluster.some((c) => {
            if (c.id === chat.id) return true;
            if (chat.inviteCode && c.inviteCode && c.inviteCode === chat.inviteCode) return true;
            if (chat.name && c.name && chat.name.trim().toLowerCase() === c.name.trim().toLowerCase()) return true;
            return false;
          })
        );
        if (foundCluster) {
          foundCluster.push(chat);
        } else {
          groupClusters.push([chat]);
        }
      }

      const deduplicatedGroups: typeof groupChats = [];
      for (const cluster of groupClusters) {
        if (cluster.length === 1) {
          deduplicatedGroups.push({ ...cluster[0], online: false });
          continue;
        }

        cluster.sort((a, b) => getChatScore(b) - getChatScore(a));
        let canonical = cluster[0];
        let mergedMessages: Message[] = messagesMap[canonical.id] ? [...messagesMap[canonical.id]] : [];
        const seenMsgKeys = new Set(mergedMessages.map((m) => m.id || `${m.time}_${m.text}`));

        for (let i = 1; i < cluster.length; i++) {
          const dup = cluster[i];
          const dupMsgs = messagesMap[dup.id] || [];
          for (const m of dupMsgs) {
            const key = m.id || `${m.time}_${m.text}`;
            if (!seenMsgKeys.has(key)) {
              seenMsgKeys.add(key);
              mergedMessages.push(m);
            }
          }
          delete messagesMap[dup.id];

          if (typeof window !== 'undefined' && (window as any).orbita?.storageMigrateChat) {
            (window as any).orbita.storageMigrateChat(dup.id, canonical.id).catch(() => {});
          }

          if (state.activeChatId === dup.id) {
            state.activeChatId = canonical.id;
          }
          if (state.activeProfileChatId === dup.id) {
            state.activeProfileChatId = canonical.id;
          }

          canonical = {
            ...dup,
            ...canonical,
            id: canonical.id,
            online: false,
            sharedSecret: canonical.sharedSecret || dup.sharedSecret,
            avatarUrl: canonical.avatarUrl || dup.avatarUrl,
            description: canonical.description || dup.description,
            inviteCode: canonical.inviteCode || dup.inviteCode,
            name: (canonical.name && canonical.name !== 'Unknown') ? canonical.name : dup.name,
          };
        }

        mergedMessages.sort((a, b) => (Number(a.time) || 0) - (Number(b.time) || 0));
        messagesMap[canonical.id] = mergedMessages;
        deduplicatedGroups.push(canonical);
      }

      const isValidString = (val: unknown): val is string =>
        typeof val === 'string' && val.trim().length > 0 && val.trim() !== 'undefined' && val.trim() !== 'null';

      const pickValid = (primary: any, fallback: any) =>
        isValidString(primary) ? primary : (isValidString(fallback) ? fallback : (primary ?? fallback));

      const groups: typeof privateChats[] = [];
      for (const chat of privateChats) {
        let foundGroup = groups.find((group) =>
          group.some((c) => {
            if (c.id === chat.id) return true;
            if (chat.peerCode && c.peerCode && (c.peerCode === chat.peerCode || c.originalPeerCode === chat.peerCode || c.peerCode === chat.originalPeerCode)) return true;
            if (chat.originalPeerCode && c.originalPeerCode && c.originalPeerCode === chat.originalPeerCode) return true;
            if (chat.peerPublicKey && c.peerPublicKey && c.peerPublicKey === chat.peerPublicKey) return true;
            if (chat.numericId && c.numericId && chat.numericId === c.numericId) return true;
            if (chat.username && c.username && chat.username.replace(/^@+/, '').trim().toLowerCase() === c.username.replace(/^@+/, '').trim().toLowerCase()) return true;
            if (chat.name && c.name && chat.name !== 'Unknown' && c.name !== 'Unknown' && chat.name.trim().toLowerCase() === c.name.trim().toLowerCase()) {
              if (chat.peerCode && c.peerCode && chat.peerCode !== c.peerCode) return false;
              if (chat.originalPeerCode && c.originalPeerCode && chat.originalPeerCode !== c.originalPeerCode) return false;
              if (chat.peerPublicKey && c.peerPublicKey && chat.peerPublicKey !== c.peerPublicKey) return false;
              if (chat.numericId && c.numericId && chat.numericId !== c.numericId) return false;
              const u1 = chat.username ? chat.username.replace(/^@+/, '').trim().toLowerCase() : '';
              const u2 = c.username ? c.username.replace(/^@+/, '').trim().toLowerCase() : '';
              if (u1 && u2 && u1 !== u2) return false;
              return true;
            }
            return false;
          })
        );
        if (foundGroup) {
          foundGroup.push(chat);
        } else {
          groups.push([chat]);
        }
      }

      const deduplicatedPrivate: typeof privateChats = [];

      for (const group of groups) {
        if (group.length === 1) {
          deduplicatedPrivate.push({ ...group[0], online: false });
          continue;
        }

        group.sort((a, b) => getChatScore(b) - getChatScore(a));
        let canonical = group[0];
        let mergedMessages: Message[] = messagesMap[canonical.id] ? [...messagesMap[canonical.id]] : [];
        const seenMsgKeys = new Set(mergedMessages.map((m) => m.id || `${m.time}_${m.text}`));

        for (let i = 1; i < group.length; i++) {
          const dup = group[i];
          const dupMsgs = messagesMap[dup.id] || [];
          for (const m of dupMsgs) {
            const key = m.id || `${m.time}_${m.text}`;
            if (!seenMsgKeys.has(key)) {
              seenMsgKeys.add(key);
              mergedMessages.push(m);
            }
          }
          delete messagesMap[dup.id];

          if (typeof window !== 'undefined' && (window as any).orbita?.storageMigrateChat) {
            (window as any).orbita.storageMigrateChat(dup.id, canonical.id).catch(() => {});
          }

          if (state.activeChatId === dup.id) {
            state.activeChatId = canonical.id;
          }
          if (state.activeProfileChatId === dup.id) {
            state.activeProfileChatId = canonical.id;
          }

          canonical = {
            ...dup,
            ...canonical,
            id: canonical.id,
            online: false,
            ratchetState: pickBestRatchetState(canonical.ratchetState, dup.ratchetState),
            sharedSecret: canonical.sharedSecret || dup.sharedSecret,
            peerPublicKey: canonical.peerPublicKey || dup.peerPublicKey,
            avatarUrl: pickValid(canonical.avatarUrl, dup.avatarUrl),
            bannerUrl: pickValid(canonical.bannerUrl, dup.bannerUrl),
            username: pickValid(canonical.username, dup.username),
            description: pickValid(canonical.description, dup.description),
            numericId: pickValid(canonical.numericId, dup.numericId),
            birthday: pickValid(canonical.birthday, dup.birthday),
            peerCode: canonical.peerCode || dup.peerCode,
            originalPeerCode: canonical.originalPeerCode || dup.originalPeerCode,
            name: (canonical.name && canonical.name !== 'Unknown') ? canonical.name : dup.name,
          };
        }

        mergedMessages.sort((a, b) => (Number(a.time) || 0) - (Number(b.time) || 0));
        messagesMap[canonical.id] = mergedMessages;
        deduplicatedPrivate.push(canonical);
      }

      state.chats = [...otherChats, ...deduplicatedGroups, ...deduplicatedPrivate].map((c) => {
        if (typeof c.description === 'string' && /<!--(?:presence|banner|music):.*?-->/.test(c.description)) {
          return {
            ...c,
            description: c.description.replace(/<!--(?:presence|banner|music):.*?-->/g, '').trim() || undefined,
          };
        }
        return c;
      });
      if (state.deletedChatSessions && typeof state.deletedChatSessions === 'object') {
        const cleanedSessions: typeof state.deletedChatSessions = {};
        for (const [sId, session] of Object.entries(state.deletedChatSessions)) {
          if (!session) continue;
          const isNumericSession =
            /^\d{8}$/.test(String(session.peerCode || '')) ||
            /^\d{8}$/.test(String(session.originalPeerCode || '')) ||
            /^\d{8}$/.test(String(session.numericId || ''));
          if (!isNumericSession) continue;
          cleanedSessions[sId] = typeof session.description === 'string' && /<!--(?:presence|banner|music):.*?-->/.test(session.description)
            ? { ...session, description: session.description.replace(/<!--(?:presence|banner|music):.*?-->/g, '').trim() || undefined }
            : session;
        }
        state.deletedChatSessions = cleanedSessions;
      }
      state.messagesByChatId = messagesMap;
      if (state.activeChatId && !state.chats.some((c) => c.id === state.activeChatId)) {
        state.activeChatId = null;
      }
    }
    if (state && state.messagesByChatId) {
      const cleaned: Record<string, Message[]> = {};
      for (const [cId, msgs] of Object.entries(state.messagesByChatId)) {
        if (Array.isArray(msgs)) {
          cleaned[cId] = msgs.map((m) => {
            if (m.uploading || m.status === 'sending' || m.status === 'pending') {
              const hasRemoteUrl = Boolean(m.mediaUrl && !m.mediaUrl.startsWith('blob:') && (m.mediaUrl.startsWith('http') || m.mediaUrl.startsWith('orbita-media:')));
              const hasRemoteItems = Boolean(m.mediaItems && m.mediaItems.length > 0 && m.mediaItems.every((it) => it.url && !it.url.startsWith('blob:') && it.url.startsWith('http')));
              if (hasRemoteUrl || hasRemoteItems || !m.isOutgoing) {
                return { ...m, uploading: false, status: 'sent' as const };
              }
              return { ...m, uploading: false };
            }
            return m;
          });
        }
      }
      state.messagesByChatId = cleaned;
    }
    if (state && typeof window !== 'undefined' && (window as any).orbita) {
      if (typeof state.screenProtectionEnabled === 'boolean' && (window as any).orbita.setScreenProtection) {
        (window as any).orbita.setScreenProtection(state.screenProtectionEnabled).catch(() => {});
      }
      if (typeof state.hideMenuBar === 'boolean' && (window as any).orbita.setHideMenuBar) {
        (window as any).orbita.setHideMenuBar(state.hideMenuBar).catch(() => {});
      }
      if (typeof state.showInSystemTray === 'boolean' && (window as any).orbita.setShowInSystemTray) {
        (window as any).orbita.setShowInSystemTray(state.showInSystemTray).catch(() => {});
      }
    }
  },
};
