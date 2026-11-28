import { sqliteStorage } from '../../../services/sqliteStorage';
import { useEffect } from 'react';
import { useChatStore, type Message, isMessageOutgoing, MAX_MESSAGES_PER_CHAT } from '../../../store/useChatStore';
import { useAuthStore } from '../../../store/useAuthStore';
import { ablyService } from '../../../services/ablyService';
import { aivenRelayService } from '../../../services/aivenRelayService';
import { p2pDataService } from '../../../services/p2pDataService';
import { groupService } from '../../../services/groupService';

import { getPusher, CLIENT_SESSION_ID } from '../../../utils/pusher';
import { ensureValidUuid } from '../../../lib/crypto';
import { mergeReactions } from './chatWindowHelpers';

export interface UseChatRealtimeProps {
  activeChatId: string | null;
  activeChat: any;
  myCode: string;
  myNickname: string;
  myUserId?: string;
}

export const useChatRealtime = ({
  activeChatId,
  activeChat,
  myCode,
  myNickname,
  myUserId,
}: UseChatRealtimeProps) => {
  useEffect(() => {
    if (!activeChatId) return;

    let p2pTimer: ReturnType<typeof setTimeout> | null = null;
    let reactionsTimer: ReturnType<typeof setTimeout> | null = null;

    if (activeChatId !== 'notes') {
      reactionsTimer = setTimeout(() => {
        useChatStore.getState().syncReactionsFromServer(activeChatId);
      }, 600);
    }
    if (activeChat?.type === 'private') {
      p2pTimer = setTimeout(() => {
        p2pDataService.initiate(activeChatId);
      }, 1200);
    } else if (activeChat?.type === 'group') {
      groupService.refreshGroup(activeChatId).catch(() => {});
      groupService.syncGroupMessagesAndKeys(activeChatId).catch(() => {});
    }

    const targetChatId = activeChatId;
    try {
      (window as any).orbita?.storageGetMessages?.(targetChatId).then(async (cached: any[]) => {
        if (useChatStore.getState().activeChatId !== targetChatId) return;
        if (Array.isArray(cached) && cached.length > 0) {
          const cleanBaseId = targetChatId.split(':')[0];
          const [storedReactions, baseStoredReactions] = await Promise.all([
            sqliteStorage.getJson<Record<string, Record<string, string[]>>>(`orbita_reactions_${targetChatId}`, {}),
            cleanBaseId !== targetChatId
              ? sqliteStorage.getJson<Record<string, Record<string, string[]>>>(`orbita_reactions_${cleanBaseId}`, {})
              : Promise.resolve({}),
          ]);
          const allStored: Record<string, Record<string, string[]>> = { ...baseStoredReactions, ...storedReactions };
          const sanitizedCached = cached.map((m) => {
            if (!m) return m;
            if (m.id && allStored[m.id]) {
              m = {
                ...m,
                reactions: mergeReactions(allStored[m.id], m.reactions),
              };
            }
            const validTime = (typeof m.time === 'number' && !isNaN(m.time) && m.time > 0) ? m.time : Date.now();
            let timeFixed = validTime !== m.time ? { ...m, time: validTime } : m;
            const hasMedia = Boolean(timeFixed.mediaType || (timeFixed.mediaItems && timeFixed.mediaItems.length > 0) || timeFixed.mediaUrl);
            if (hasMedia && !timeFixed.senderId) {
              const fallbackSender = timeFixed.isOutgoing
                ? ensureValidUuid(myUserId || useAuthStore.getState().userId, myCode)
                : ensureValidUuid(timeFixed.sender || activeChat?.peerCode);
              timeFixed = { ...timeFixed, senderId: fallbackSender };
            }
            if (hasMedia && timeFixed.mediaItems && Array.isArray(timeFixed.mediaItems)) {
              timeFixed = {
                ...timeFixed,
                mediaItems: timeFixed.mediaItems.map((it: any) => ({
                  ...it,
                  senderId: it.senderId ? ensureValidUuid(it.senderId, timeFixed.senderId) : timeFixed.senderId,
                })),
              };
            }
            if (timeFixed.uploading || timeFixed.status === 'sending' || timeFixed.status === 'pending') {
              const hasRemoteUrl = Boolean(timeFixed.mediaUrl && !timeFixed.mediaUrl.startsWith('blob:') && (timeFixed.mediaUrl.startsWith('http') || timeFixed.mediaUrl.startsWith('orbita-media:')));
              const hasRemoteItems = Boolean(timeFixed.mediaItems && timeFixed.mediaItems.length > 0 && timeFixed.mediaItems.every((it: any) => it.url && !it.url.startsWith('blob:') && (it.url.startsWith('http') || it.url.startsWith('orbita-media:'))));
              if (hasRemoteUrl || hasRemoteItems || !timeFixed.isOutgoing) {
                const fixed = { ...timeFixed, uploading: false, status: 'sent' as const };
                (window as any).orbita?.storageAddMessage?.(targetChatId, m.id, fixed).catch(() => {});
                return fixed;
              }
              const fixed = { ...timeFixed, uploading: false };
              (window as any).orbita?.storageAddMessage?.(targetChatId, m.id, fixed).catch(() => {});
              return fixed;
            }
            return timeFixed;
          });
          useChatStore.setState((state) => {
            if (useChatStore.getState().activeChatId !== targetChatId) return state;
            const nowMsgs = state.messagesByChatId[targetChatId] || [];
            if (nowMsgs.length === 0) {
              return {
                messagesByChatId: {
                  ...state.messagesByChatId,
                  [targetChatId]: sanitizedCached.length > MAX_MESSAGES_PER_CHAT ? sanitizedCached.slice(-MAX_MESSAGES_PER_CHAT) : sanitizedCached,
                },
              };
            }
            const map = new Map<string, any>();
            sanitizedCached.forEach((m) => {
              if (m?.id) {
                const live = nowMsgs.find(n => n.id === m.id);
                map.set(m.id, live ? { ...m, reactions: mergeReactions(live.reactions, m.reactions) } : m);
              }
            });
            nowMsgs.forEach((m) => {
              if (m?.id) {
                const prev = map.get(m.id);
                map.set(m.id, prev ? { ...m, reactions: mergeReactions(m.reactions, prev.reactions) } : m);
              }
            });
            const merged = Array.from(map.values()).sort((a, b) => (Number(a.time) || 0) - (Number(b.time) || 0));
            const hasDifference = merged.length !== nowMsgs.length || merged.some((m, idx) => {
              const cur = nowMsgs[idx];
              if (!cur || cur.id !== m.id) return true;
              if (JSON.stringify(cur.reactions) !== JSON.stringify(m.reactions)) return true;
              if (cur.status !== m.status || cur.text !== m.text) return true;
              return false;
            });
            if (hasDifference) {
              return {
                messagesByChatId: {
                  ...state.messagesByChatId,
                  [targetChatId]: merged.length > MAX_MESSAGES_PER_CHAT ? merged.slice(-MAX_MESSAGES_PER_CHAT) : merged,
                },
              };
            }
            return state;
          });
        }
      });
    } catch {}

    const unsubAbly = ablyService.subscribeToChatMessages(activeChatId, async (data: any) => {
      if (typeof data?.type === 'string' && data.type.startsWith('group-')) {
        groupService.handleRealtimeEvent(data).catch(() => {});
        return;
      }
      if (data?.type === 'reaction' && data?.emoji && data?.sender) {
        const isSelf = Boolean(
          (myUserId && (data.senderUserId === myUserId || data.userId === myUserId || data.senderId === myUserId)) ||
          (myCode && (data.senderCode === myCode || data.senderId === myCode))
        );
        if (isSelf) return;
        const targetId = data.messageId || data.id;
        if (targetId) {
          useChatStore.getState().setReaction(activeChatId, targetId, data.emoji, data.sender, data.action || 'add');
        }
      } else if (data?.type === 'delete' || data?.type === 'delete-message' || data?.type === 'delete-messages') {
        const targetIds = data.targetMessageIds || (data.targetMessageId ? [data.targetMessageId] : (data.messageId ? [data.messageId] : []));
        if (targetIds && targetIds.length > 0) {
          if (targetIds.length === 1) {
            useChatStore.getState().deleteMessage(activeChatId, targetIds[0]);
          } else {
            useChatStore.getState().deleteMessages(activeChatId, targetIds);
          }
        } else if (data.deleteIndex !== undefined) {
          const currentMsgs = useChatStore.getState().messagesByChatId[activeChatId] || [];
          const updated = currentMsgs.filter((_, i) => i !== data.deleteIndex);
          useChatStore.setState((state) => ({
            messagesByChatId: {
              ...state.messagesByChatId,
              [activeChatId]: updated,
            },
          }));
        }
      } else if (data?.type === 'read') {
        const isSelf = Boolean(
          (myUserId && (data.senderUserId === myUserId || data.userId === myUserId || data.senderId === myUserId)) ||
          (myCode && (data.senderCode === myCode || data.senderId === myCode))
        );
        if (isSelf) return;
        const currentMsgs = useChatStore.getState().messagesByChatId[activeChatId] || [];
        const readIds: string[] = [];
        const readMediaUrls: string[] = [];
        const readMsgObjects: Message[] = [];
        const updated = currentMsgs.map((msg) => {
          const isOut = isMessageOutgoing(msg, myCode, myNickname, activeChat, myUserId);
          if (!isOut) return msg;
          if ((data.messageId && msg.id === data.messageId) || (data.readIds && data.readIds.includes(msg.id)) || (data.time && msg.time <= data.time)) {
            const readMsg = { ...msg, read: true, status: 'read' as const, readAt: msg.readAt || data.time || Date.now() };
            if (readMsg.id) readIds.push(readMsg.id);
            readMsgObjects.push(readMsg);
            if (readMsg.mediaUrl) readMediaUrls.push(readMsg.mediaUrl);
            if (readMsg.mediaItems && Array.isArray(readMsg.mediaItems)) {
              for (const item of readMsg.mediaItems) {
                if (item?.url) readMediaUrls.push(item.url);
              }
            }
            return readMsg;
          }
          return msg;
        });
        useChatStore.setState((state) => ({
          messagesByChatId: {
            ...state.messagesByChatId,
            [activeChatId]: updated,
          },
        }));
        if (readIds.length > 0) {
          aivenRelayService.purgeServerMessages(activeChatId, readIds);
        }
        if (readMediaUrls.length > 0) {

        }
        if (typeof window !== 'undefined' && (window as any).orbita?.storageAddMessage) {
          for (const rm of readMsgObjects) {
            if (rm.id) {
              (window as any).orbita.storageAddMessage(activeChatId, rm.id, rm).catch(() => {});
            }
          }
        }
      } else if (data?.type === 'message' || data?.type === 'client-message') {
        handleClientMessage(data);
      }
    });

    const pusher = getPusher();
    const channelName = `private-chat-${activeChatId}`;
    const channel = pusher.subscribe(channelName);

    const handleReaction = (data: { chatId?: string; messageIndex?: number; messageId?: string; id?: string; emoji?: string; sender?: string; action?: 'add' | 'remove' | 'toggle'; type?: string; senderUserId?: string; senderId?: string; senderCode?: string; userId?: string }) => {
      const isSelf = Boolean(
        (myUserId && (data.senderUserId === myUserId || data.userId === myUserId || data.senderId === myUserId)) ||
        (myCode && (data.senderCode === myCode || data.senderId === myCode))
      );
      if (isSelf) return;
      const targetId = data.messageId || data.id;
      if (targetId && data.emoji && data.sender) {
        useChatStore.getState().setReaction(activeChatId, targetId, data.emoji, data.sender, data.action || 'add');
      }
    };

    function handleClientMessage(data: any) {
      if (!activeChatId) return;

      if (typeof data?.type === 'string' && data.type.startsWith('group-')) {
        groupService.handleRealtimeEvent(data).catch(() => {});
        return;
      }

      if (data.type === 'read') {
        const isSelf = Boolean(
          (myUserId && (data.senderUserId === myUserId || data.userId === myUserId || data.senderId === myUserId)) ||
          (myCode && (data.senderCode === myCode || data.senderId === myCode))
        );
        if (isSelf) return;
        const currentMsgs = useChatStore.getState().messagesByChatId[activeChatId] || [];
        const readIds: string[] = [];
        const readMediaUrls: string[] = [];
        const readMsgObjects: Message[] = [];
        const updated = currentMsgs.map((msg) => {
          const isOut = isMessageOutgoing(msg, myCode, myNickname, activeChat, myUserId);
          if (!isOut) return msg;
          if ((data.messageId && msg.id === data.messageId) || (data.readIds && data.readIds.includes(msg.id)) || (data.time && msg.time <= data.time)) {
            const readMsg = { ...msg, read: true, status: 'read' as const, readAt: msg.readAt || data.time || Date.now() };
            if (readMsg.id) readIds.push(readMsg.id);
            readMsgObjects.push(readMsg);
            if (readMsg.mediaUrl) readMediaUrls.push(readMsg.mediaUrl);
            if (readMsg.mediaItems && Array.isArray(readMsg.mediaItems)) {
              for (const item of readMsg.mediaItems) {
                if (item?.url) readMediaUrls.push(item.url);
              }
            }
            return readMsg;
          }
          return msg;
        });
        useChatStore.setState((state) => ({
          messagesByChatId: {
            ...state.messagesByChatId,
            [activeChatId]: updated,
          },
        }));
        if (readIds.length > 0) {
          aivenRelayService.purgeServerMessages(activeChatId, readIds);
        }
        if (readMediaUrls.length > 0) {

        }
        if (typeof window !== 'undefined' && (window as any).orbita?.storageAddMessage) {
          for (const rm of readMsgObjects) {
            if (rm.id) {
              (window as any).orbita.storageAddMessage(activeChatId, rm.id, rm).catch(() => {});
            }
          }
        }
        return;
      }

      if (data.type === 'media-listened' && data.messageId) {
        const isSelf = Boolean(
          (myUserId && (data.senderUserId === myUserId || data.userId === myUserId || data.senderId === myUserId)) ||
          (myCode && (data.senderCode === myCode || data.senderId === myCode))
        );
        if (!isSelf) {
          useChatStore.getState().markVoiceListened(activeChatId, data.messageId);
        }
        return;
      }

      if (data.type === 'delivered') {
        const isSelf = Boolean(
          (myUserId && (data.senderUserId === myUserId || data.userId === myUserId || data.senderId === myUserId)) ||
          (myCode && (data.senderCode === myCode || data.senderId === myCode))
        );
        if (isSelf) return;
        const currentMsgs = useChatStore.getState().messagesByChatId[activeChatId] || [];
        const updated = currentMsgs.map((msg) =>
          (data.messageId && msg.id === data.messageId) || (data.time && msg.time <= data.time && (msg.isOutgoing || isMessageOutgoing(msg, myCode, myNickname, activeChat, myUserId)))
            ? (msg.status === 'read' || msg.read ? msg : { ...msg, status: 'delivered' as const })
            : msg
        );
        useChatStore.setState((state) => ({
          messagesByChatId: {
            ...state.messagesByChatId,
            [activeChatId]: updated,
          },
        }));
        return;
      }

      if (data.type === 'reaction' && data.emoji && data.sender) {
        if (data.sessionId === CLIENT_SESSION_ID) return;
        const currentMyUserId = useAuthStore.getState().userId;
        const currentMyCode = useChatStore.getState().myCode;
        const isSelf = Boolean(
          (currentMyUserId && (data.senderUserId === currentMyUserId || data.userId === currentMyUserId || data.senderId === currentMyUserId)) ||
          (currentMyCode && (data.senderCode === currentMyCode || data.senderId === currentMyCode)) ||
          data.sender === 'YOU'
        );
        if (isSelf) return;
        const targetId = data.messageId || data.id;
        if (targetId) {
          useChatStore.getState().setReaction(activeChatId, targetId, data.emoji, data.sender, data.action || 'add');
        }
      } else if (data.type === 'delete' || data.type === 'delete-message' || data.type === 'delete-messages') {
        const targetIds = data.targetMessageIds || (data.targetMessageId ? [data.targetMessageId] : (data.messageId ? [data.messageId] : []));
        if (targetIds && targetIds.length > 0) {
          if (targetIds.length === 1) {
            useChatStore.getState().deleteMessage(activeChatId, targetIds[0]);
          } else {
            useChatStore.getState().deleteMessages(activeChatId, targetIds);
          }
        } else if (data.deleteIndex !== undefined) {
          const currentMsgs = useChatStore.getState().messagesByChatId[activeChatId] || [];
          const updated = currentMsgs.filter((_, i) => i !== data.deleteIndex);
          useChatStore.setState((state) => ({
            messagesByChatId: {
              ...state.messagesByChatId,
              [activeChatId]: updated,
            },
          }));
        }
      } else if (data.type === 'profile-update') {
        const targetCode = data.userId || data.senderUserId || data.userCode || data.senderCode;
        const newAvatar = data.avatarUrl;
        const newNickname = data.nickname || data.sender;
        if (targetCode && (newNickname || newAvatar !== undefined)) {
          useChatStore.getState().setUserProfile(targetCode, {
            nickname: newNickname,
            avatarUrl: newAvatar,
          });
          const targetDirectChat = useChatStore.getState().chats.find(
            (c: any) =>
              c.type === 'private' &&
              c.id !== 'notes' &&
              (c.peerCode === targetCode || c.originalPeerCode === targetCode || c.userId === targetCode)
          );
          if (targetDirectChat && newNickname && targetDirectChat.name !== newNickname) {
            useChatStore.getState().updateChat(targetDirectChat.id, {
              name: newNickname,
              avatarUrl: newAvatar !== undefined ? newAvatar : targetDirectChat.avatarUrl,
            });
          }
        }
      }
    };

    channel.bind('reaction', handleReaction);
    channel.bind('client-message', handleClientMessage);
    channel.bind('profile-update', handleClientMessage);

    return () => {
      if (reactionsTimer) clearTimeout(reactionsTimer);
      if (p2pTimer) clearTimeout(p2pTimer);
      if (activeChat?.type === 'private') {
        p2pDataService.close(activeChatId);
      }
      unsubAbly();
      channel.unbind('reaction', handleReaction);
      channel.unbind('client-message', handleClientMessage);
      channel.unbind('profile-update', handleClientMessage);
    };
  }, [activeChatId, activeChat?.type, myNickname]);
};
