import React, { useCallback, useEffect, useRef } from 'react';
import { useTranslation } from 'react-i18next';
import { useChatStore, type Chat, type Message } from '../../../store/useChatStore';
import { useAuthStore, getInitialNumericId } from '../../../store/useAuthStore';
import { useConnectionStore } from '../../../store/useConnectionStore';
import { getPusher } from '../../../utils/pusher';
import { ablyService } from '../../../services/ablyService';
import { supabaseService, type OfflineMessageRecord } from '../../../services/supabaseService';
import { gatewayManager } from '../../../services/gatewayManager';
import { groupService } from '../../../services/groupService';
import { generateKeyPair, deriveSharedSecret, deriveRootKey, derivePublicKey, encryptMessage, getDirectChatId } from '../../../lib/crypto';
import { networkManager, type OutboxItem } from '../../../services/networkManager';
import { isValidGroupCode, deriveGroupKey } from '../../../lib/groupCrypto';
import { DoubleRatchet } from '../../../lib/double-ratchet';
import { revalidateDevelopersOnConnection } from '../../ui/DeveloperBadge';
import { sendEncryptedReadReceipt, receiptQueue } from '../../../services/receiptService';
import { showNotification } from '../../../utils/notification';
import { isAppInFocusAndVisible } from './layoutSyncUtils';
import { useProfileSync, isValidProfileString } from './useProfileSync';
import { recordPinStateSystemMessage } from '../../../utils/pinSystemMessage';
import { stripReplyPrefix } from '../../../utils/messageUtils';

export interface UseMainLayoutSyncParams {
  nickname: string | null;
  myCode: string | null;
  step: string;
  addChat: (chat: Partial<Chat>) => void;
  updateChat: (chatId: string, updates: Partial<Chat>) => void;
  addMessage: (chatId: string, message: Message) => void;
  addMessagesBatch: (items: Array<{ chatId: string; message: Message; encryptedText?: string; index?: number }>) => void;
  addIncomingFriendRequest: (req: any) => void;
  setIsNetworkOnline: React.Dispatch<React.SetStateAction<boolean>>;
  subscribeToChat: (chatId: string, sharedSecret: string) => any;
  subscribeToDeliveryUpdates: (chatId: string) => void;
  processedMessageIds: React.MutableRefObject<Set<string>>;
  activeSubscriptions: React.MutableRefObject<Map<string, { channel: any; handler: (data: any) => void }>>;
  ablyMessageUnsubscribes: React.MutableRefObject<Map<string, () => void>>;
}

export const useMainLayoutSync = ({
  nickname,
  myCode,
  step,
  addChat,
  updateChat,
  addMessage,
  addMessagesBatch,
  addIncomingFriendRequest,
  setIsNetworkOnline,
  subscribeToChat,
  subscribeToDeliveryUpdates,
  processedMessageIds,
  activeSubscriptions,
  ablyMessageUnsubscribes,
}: UseMainLayoutSyncParams) => {
  const { t } = useTranslation();
  const isLoadingPendingRef = useRef(false);

  const loadPendingHandshakes = useCallback(async () => {
    if (typeof navigator !== 'undefined' && !navigator.onLine) return;
    if (!nickname && !myCode) return;
    const currentNumericId = useAuthStore.getState().numericId;
    const currentUsername = useAuthStore.getState().username;
    const cleanUsername = currentUsername ? currentUsername.replace(/^@+/, '').trim().toLowerCase() : null;
    const keysToCheck = Array.from(new Set([
      myCode,
      useAuthStore.getState().userId,
      currentNumericId,
      cleanUsername,
      cleanUsername ? `@${cleanUsername}` : null,
    ].filter(Boolean))) as string[];
    const processedIds = new Set<string>();

    try {
      const records = await supabaseService.getPendingHandshakesBatch(keysToCheck).catch(() => []);

      for (const hs of records) {
        if (processedIds.has(hs.id)) continue;
        processedIds.add(hs.id);

        const currentChats = useChatStore.getState().chats;
        const hsSenderClean = hs.sender_nickname ? hs.sender_nickname.trim().toLowerCase() : null;
        const existingHsChat = currentChats.find(
          c => c.id === hs.chat_id || (c.type === 'private' && (
            (hs.sender_code && (c.peerCode === hs.sender_code || c.originalPeerCode === hs.sender_code || c.numericId === hs.sender_code)) ||
            (hs.recipient_code && c.peerCode === hs.recipient_code) ||
            (hsSenderClean && c.name && c.name !== 'Unknown' && c.name.trim().toLowerCase() === hsSenderClean)
          ))
        );
        if (useChatStore.getState().deletedChatIds?.includes(hs.chat_id)) {
          await supabaseService.markHandshakeConsumed(hs.id);
          continue;
        }

        if (existingHsChat) {
          if (!existingHsChat.sharedSecret || !existingHsChat.ratchetState) {
            const myKeys = generateKeyPair();
            const sharedSecret = deriveSharedSecret(myKeys.privateKey, hs.sender_public_key);
            const rootKey = deriveRootKey(sharedSecret);
            const ratchet = DoubleRatchet.initSymmetric(rootKey, myKeys.privateKey, myKeys.publicKey, hs.sender_public_key);
            const peerCodeForOffline = hs.sender_code || hs.recipient_code || existingHsChat.peerCode;
            updateChat(existingHsChat.id, {
              sharedSecret,
              ratchetState: ratchet.getState(),
              isChatInitiator: false,
              peerCode: peerCodeForOffline,
              avatarUrl: hs.sender_avatar_url || existingHsChat.avatarUrl,
            });
            subscribeToChat(existingHsChat.id, sharedSecret);
            subscribeToDeliveryUpdates(existingHsChat.id);
            if (peerCodeForOffline) {
              supabaseService.sendOfflineHandshake(
                existingHsChat.id,
                `CONFIRM:${peerCodeForOffline}`,
                nickname || '',
                myKeys.publicKey,
                useAuthStore.getState().avatarUrl || null,
                myCode || ''
              ).catch(() => {});
            }
          }
          await supabaseService.markHandshakeConsumed(hs.id);
          continue;
        }

        const myKeys = generateKeyPair();
        const sharedSecret = deriveSharedSecret(myKeys.privateKey, hs.sender_public_key);
        const rootKey = deriveRootKey(sharedSecret);

        const ratchet = DoubleRatchet.initSymmetric(rootKey, myKeys.privateKey, myKeys.publicKey, hs.sender_public_key);
        const peerCodeForOffline = hs.sender_code || hs.recipient_code;

        addChat({
          id: hs.chat_id,
          type: 'private',
          name: hs.sender_nickname,
          lastMsg: 'E2EE_SECURE_CHANNEL_READY',
          online: false,
          sharedSecret: sharedSecret,
          isChatInitiator: false,
          ratchetState: ratchet.getState(),
          avatarUrl: hs.sender_avatar_url ?? undefined,
          peerCode: peerCodeForOffline,
        });

        subscribeToChat(hs.chat_id, sharedSecret);
        subscribeToDeliveryUpdates(hs.chat_id);

        if (peerCodeForOffline) {
          supabaseService.sendOfflineHandshake(
            hs.chat_id,
            `CONFIRM:${peerCodeForOffline}`,
            nickname || '',
            myKeys.publicKey,
            useAuthStore.getState().avatarUrl || null,
            myCode || ''
          ).catch((err) => console.warn('[Handshake] Failed to save offline confirmation by code:', err));
        }

        if (hs.sender_nickname && hs.sender_nickname !== peerCodeForOffline) {
          supabaseService.sendOfflineHandshake(
            hs.chat_id,
            `CONFIRM:${hs.sender_nickname}`,
            nickname || '',
            myKeys.publicKey,
            useAuthStore.getState().avatarUrl || null,
            myCode || ''
          ).catch((err) => console.warn('[Handshake] Failed to save offline confirmation by nick:', err));
        }

        await supabaseService.markHandshakeConsumed(hs.id);

        if (hs.sender_code) {
          revalidateDevelopersOnConnection(hs.sender_code);
        }
      }

      const confirmKeys = keysToCheck.map(k => `CONFIRM:${k}`);
      const confirmations = await supabaseService.getPendingHandshakesBatch(confirmKeys).catch(() => []);

      for (const conf of confirmations) {
        const currentChats = useChatStore.getState().chats;
        const confSenderClean = conf.sender_nickname ? conf.sender_nickname.trim().toLowerCase() : null;
        const existing = currentChats.find(
          c => c.id === conf.chat_id || (c.type === 'private' && (
            (conf.sender_code && (c.peerCode === conf.sender_code || c.originalPeerCode === conf.sender_code || c.numericId === conf.sender_code)) ||
            (confSenderClean && c.name && c.name !== 'Unknown' && c.name.trim().toLowerCase() === confSenderClean)
          ))
        );

        if (!existing) {
          if (useChatStore.getState().deletedChatIds?.includes(conf.chat_id)) {
            await supabaseService.markHandshakeConsumed(conf.id).catch(() => {});
          }
          continue;
        }

        if (existing.sharedSecret && !existing.ratchetState) {
          const initiatorPrivateKey = existing.sharedSecret;
          const initiatorPublicKey = derivePublicKey(initiatorPrivateKey);
          const sharedSecret = deriveSharedSecret(initiatorPrivateKey, conf.sender_public_key);
          const rootKey = deriveRootKey(sharedSecret);
          const ratchet = DoubleRatchet.initSymmetric(rootKey, initiatorPrivateKey, initiatorPublicKey, conf.sender_public_key);

          const peerCode = conf.sender_code || existing.peerCode || (existing.name && /^\d{8}$/.test(existing.name.trim()) ? existing.name.trim() : undefined);
          if (peerCode) {
            revalidateDevelopersOnConnection(peerCode);
          }
          const safeLastMsg = existing.lastMsg && existing.lastMsg !== 'Заявка отправлена' && existing.lastMsg !== 'E2EE_SECURE_CHANNEL_READY'
            ? existing.lastMsg
            : 'E2EE_SECURE_CHANNEL_READY';
          updateChat(existing.id, {
            name: isValidProfileString(conf.sender_nickname) ? conf.sender_nickname.trim() : existing.name,
            lastMsg: safeLastMsg,
            online: false,
            sharedSecret: sharedSecret,
            ratchetState: ratchet.getState(),
            avatarUrl: isValidProfileString(conf.sender_avatar_url) ? conf.sender_avatar_url.trim() : existing.avatarUrl,
            peerCode: peerCode,
          });
          subscribeToChat(existing.id, sharedSecret);
          subscribeToDeliveryUpdates(existing.id);
          if (conf.chat_id !== existing.id) {
            subscribeToChat(conf.chat_id, sharedSecret);
            subscribeToDeliveryUpdates(conf.chat_id);
          }

          await supabaseService.markHandshakeConsumed(conf.id);
        } else if (existing.ratchetState) {
          await supabaseService.markHandshakeConsumed(conf.id);
        }
        }
      } catch (err) {
      console.error('[MainLayout] Failed to load pending handshakes:', err);
    }
  }, [nickname, myCode, addIncomingFriendRequest, updateChat]);

  const seenPayloadSignaturesRef = useRef<Set<string>>(new Set());
  const lastGroupSyncTimeRef = useRef<number>(0);

  const loadPendingGroups = useCallback(async () => {
    if (!myCode && !nickname) return;
    const now = Date.now();
    if (now - lastGroupSyncTimeRef.current < 600000) return;
    lastGroupSyncTimeRef.current = now;
    try {
      const currentUid = useAuthStore.getState().userId;
      const serverGroups = await groupService.fetchMyGroups(myCode || '', currentUid);
      if (!serverGroups || serverGroups.length === 0) return;
      const currentChats = useChatStore.getState().chats;
      const currentIds = new Set(currentChats.map((c) => c.id));
      for (const g of serverGroups) {
        if (useChatStore.getState().deletedChatIds?.includes(g.id)) continue;
        if (currentIds.has(g.id)) {
          useChatStore.getState().updateChat(g.id, {
            name: g.name,
            description: g.description || '',
            avatarUrl: g.avatarUrl || undefined,
            members: (g.members || []) as any[],
            membersCount: g.membersCount || g.members?.length || 1,
            role: (g.role as any) || 'member',
          });
          continue;
        }
        useChatStore.getState().addChat({
          id: g.id,
          type: 'group',
          name: g.name,
          description: g.description || '',
          lastMsg: 'E2EE_SECURE_CHANNEL_READY',
          online: false,
          sharedSecret: g.sharedSecret,
          role: (g.role as any) || 'member',
          inviteCode: g.code,
          creatorNickname: g.creatorNickname,
          creatorCode: g.creatorCode || undefined,
          avatarUrl: g.avatarUrl || undefined,
          members: (g.members || []) as any[],
          membersCount: g.membersCount || 1,
          createdAt: g.createdAt || Date.now(),
          unreadCount: 0,
          lastReadTimestamp: Date.now(),
          muted: false,
          notificationsEnabled: true,
        });
      }
    } catch {}
  }, [myCode, nickname]);

  const loadPendingMessages = useCallback(async () => {
    if (typeof navigator !== 'undefined' && !navigator.onLine) return;
    if (!nickname && !myCode) return;
    if (isLoadingPendingRef.current) {
      return;
    }
    isLoadingPendingRef.current = true;
    try {
      const currentNumericId = useAuthStore.getState().numericId;
      const currentUsername = useAuthStore.getState().username;
      const cleanUsername = currentUsername ? currentUsername.replace(/^@+/, '').trim().toLowerCase() : null;
      const cleanNick = nickname ? nickname.trim().toLowerCase() : null;
      const keysToCheck = Array.from(new Set([
        myCode,
        useAuthStore.getState().userId,
        currentNumericId,
        cleanUsername,
        cleanUsername ? `@${cleanUsername}` : null,
        nickname,
        cleanNick,
      ].filter(Boolean))) as string[];

      const processBatch = async (batch: OfflineMessageRecord[]) => {
        if (batch.length === 0) return;
        const batchMessages: Array<{ chatId: string; message: any }> = [];
        const deliveredIds: string[] = [];
        const readReceiptsToSend: Array<{ chatId: string; msgId: string }> = [];
        const ratchetStateUpdates = new Map<string, any>();
        const preDecryptedByRecordId = new Map<string, string | null>();
        const receiptUpdates = new Map<string, { targetIds: Set<string>; targetTime?: number; readAt: number }>();
        const deleteActions: Array<{ chatId: string; messageId: string }> = [];
        const profileCache = new Map<string, any>();
        const seenPayloadSignatures = seenPayloadSignaturesRef.current;

        for (const record of batch) {
          if (processedMessageIds.current.has(record.id)) {
            continue;
          }

          const deletedChatIds = useChatStore.getState().deletedChatIds || [];
          const directFallbackId = (myCode && record.sender_id) ? getDirectChatId(myCode, record.sender_id) : null;
          if (deletedChatIds.includes(record.chat_id) || (directFallbackId && deletedChatIds.includes(directFallbackId))) {
            processedMessageIds.current.add(record.id);
            deliveredIds.push(record.id);
            continue;
          }

          const payloadSig = `${record.dh_public_key || ''}_${record.message_index ?? ''}_${record.ciphertext?.slice(0, 64) || ''}`;
          if (seenPayloadSignatures.has(payloadSig)) {
            processedMessageIds.current.add(record.id);
            deliveredIds.push(record.id);
            continue;
          }
          seenPayloadSignatures.add(payloadSig);

          const currentChats = useChatStore.getState().chats;
          const senderIdClean = (record.sender_id || '').trim();
          const senderLower = senderIdClean.toLowerCase();

          let chat = currentChats.find((c) => {
            if (c.id === record.chat_id) return true;
            if (c.type === 'private' && senderIdClean) {
              if (c.peerCode && c.peerCode === senderIdClean) return true;
              if (c.originalPeerCode && c.originalPeerCode === senderIdClean) return true;
              if (c.numericId && c.numericId === senderIdClean) return true;
              if (c.username && c.username.replace(/^@+/, '').trim().toLowerCase() === senderLower.replace(/^@+/, '')) return true;
              if (c.name && c.name.trim().toLowerCase() === senderLower) return true;
              if (myCode && c.peerCode && getDirectChatId(myCode, c.peerCode) === record.chat_id) return true;
              if (myCode && getDirectChatId(myCode, senderIdClean) === c.id) return true;
            }
            return false;
          });

          if (!chat && senderIdClean) {
            let pub = profileCache.get(senderIdClean);
            if (pub === undefined) {
              pub = await supabaseService.lookupPublicProfile(senderIdClean).catch(() => null);
              profileCache.set(senderIdClean, pub || null);
            }
            if (pub) {
              const pubUser = pub.username ? pub.username.replace(/^@+/, '').trim().toLowerCase() : null;
              chat = currentChats.find((c) => {
                if (c.type !== 'private') return false;
                if (pub.user_code && (c.peerCode === pub.user_code || c.originalPeerCode === pub.user_code)) return true;
                if (pub.numeric_id && c.numericId === pub.numeric_id) return true;
                if (pubUser && c.username && c.username.replace(/^@+/, '').trim().toLowerCase() === pubUser) return true;
                if (pub.nickname && c.name && c.name.trim().toLowerCase() === pub.nickname.trim().toLowerCase()) return true;
                return false;
              });
            }
          }

          if (chat && (!chat.sharedSecret || !chat.ratchetState)) {
            const establishedChat = currentChats.find((c) => {
              if (c.id === chat!.id || c.type !== 'private') return false;
              if (!c.sharedSecret || !c.ratchetState) return false;
              if (c.peerCode && chat!.peerCode && c.peerCode === chat!.peerCode) return true;
              if (c.numericId && chat!.numericId && c.numericId === chat!.numericId) return true;
              if (c.username && chat!.username && c.username.trim().toLowerCase() === chat!.username.trim().toLowerCase()) return true;
              if (c.name && chat!.name && c.name.trim().toLowerCase() === chat!.name.trim().toLowerCase()) return true;
              return false;
            });
            if (establishedChat) {
              chat = establishedChat;
            }
          }
          if (!chat) {
            const restored = useChatStore.getState().restoreDeletedChat(record.chat_id);
            if (restored) {
              chat = restored;
              if (chat.sharedSecret) {
                subscribeToChat(chat.id, chat.sharedSecret);
                subscribeToDeliveryUpdates(chat.id);
              }
            }
          }

          if (!chat) {
            let senderNick = record.sender_id;
            let senderAvatar: string | undefined = undefined;
            let senderBanner: string | undefined = undefined;
            let senderUsername: string | undefined = undefined;
            let senderBio: string | undefined = undefined;
            let senderBirthday: string | undefined = undefined;
            let senderNumericId: string | undefined = undefined;

            if (record.dh_public_key === 'PRE_HANDSHAKE' || (!record.dh_public_key && record.ciphertext?.startsWith('{'))) {
              try {
                const parsed = JSON.parse(record.ciphertext);
                if (parsed.sender) senderNick = parsed.sender;
                if (parsed.avatarUrl) senderAvatar = parsed.avatarUrl;
                if (parsed.bannerUrl) senderBanner = parsed.bannerUrl;
              } catch {}
            }

            try {
              let pub = profileCache.get(record.sender_id);
              if (pub === undefined) {
                pub = await supabaseService.lookupPublicProfile(record.sender_id);
                profileCache.set(record.sender_id, pub || null);
              }
              if (pub) {
                if (pub.nickname) senderNick = pub.nickname;
                if (pub.avatar_url) senderAvatar = pub.avatar_url;
                if (pub.banner_url) senderBanner = pub.banner_url;
                if (pub.username) senderUsername = pub.username;
                if (pub.bio) senderBio = pub.bio;
                if (pub.birthday) senderBirthday = pub.birthday;
                if (pub.numeric_id) senderNumericId = pub.numeric_id;
              }
            } catch {}

            const newChatObj: Partial<Chat> = {
              id: record.chat_id,
              type: 'private',
              name: senderNick,
              peerCode: record.sender_id,
              originalPeerCode: record.sender_id,
              avatarUrl: senderAvatar,
              bannerUrl: senderBanner,
              username: senderUsername,
              description: senderBio,
              birthday: senderBirthday,
              numericId: senderNumericId || getInitialNumericId(record.sender_id),
              lastMsg: '',
              online: false,
              unreadCount: 0,
              createdAt: new Date(record.created_at).getTime() || Date.now(),
              notificationsEnabled: true,
            };
            addChat(newChatObj);
            subscribeToChat(record.chat_id, record.chat_id);
            subscribeToDeliveryUpdates(record.chat_id);
            const chatsAfterAdd = useChatStore.getState().chats;
            const senderNickClean = senderNick ? senderNick.trim().toLowerCase() : null;
            chat = chatsAfterAdd.find(c => c.id === record.chat_id || (c.type === 'private' && (
              c.peerCode === record.sender_id ||
              c.originalPeerCode === record.sender_id ||
              c.numericId === record.sender_id ||
              (senderNickClean && c.name && c.name !== 'Unknown' && c.name.trim().toLowerCase() === senderNickClean)
            ))) || (newChatObj as Chat);
          }

          const targetChatId = chat?.id || record.chat_id;
          let messageData: any = null;

          if (record.dh_public_key === 'PRE_HANDSHAKE' || (!record.dh_public_key && record.ciphertext?.startsWith('{'))) {
            try {
              messageData = JSON.parse(record.ciphertext);
            } catch {
              processedMessageIds.current.add(record.id);
              deliveredIds.push(record.id);
              continue;
            }
          } else {
            const activeRatchetState = ratchetStateUpdates.get(targetChatId) || chat?.ratchetState;
            if (!chat || !chat.sharedSecret || !activeRatchetState) {
              continue;
            }

            let decrypted: string | null | undefined = preDecryptedByRecordId.get(record.id);
            if (decrypted === undefined) {
              const currentIdx = batch.indexOf(record);
              const batchForChat = batch
                .slice(currentIdx)
                .filter((r) => {
                  if (processedMessageIds.current.has(r.id) || preDecryptedByRecordId.has(r.id)) return false;
                  if (r.dh_public_key === 'PRE_HANDSHAKE' || (!r.dh_public_key && r.ciphertext?.startsWith('{'))) return false;
                  return r.chat_id === record.chat_id || r.chat_id === targetChatId || (r.sender_id && (r.sender_id === chat!.peerCode || r.sender_id === chat!.originalPeerCode));
                });

              if (batchForChat.length > 1) {
                const batchRes = await DoubleRatchet.decryptBatchWithState(
                  activeRatchetState,
                  batchForChat.map((r) => ({
                    ciphertext: r.ciphertext,
                    index: r.message_index,
                    dhPublicKey: r.dh_public_key,
                    prevChainCount: r.prev_chain_count ?? undefined,
                  }))
                );
                batchForChat.forEach((r, idx) => {
                  preDecryptedByRecordId.set(r.id, batchRes.plaintexts[idx] ?? null);
                });
                ratchetStateUpdates.set(targetChatId, batchRes.state);
                decrypted = batchRes.plaintexts[0] ?? null;
              } else {
                const ratchet = DoubleRatchet.fromState(activeRatchetState);
                decrypted = await ratchet.decrypt(
                  record.ciphertext,
                  record.message_index,
                  record.dh_public_key,
                  record.prev_chain_count ?? undefined,
                );
                if (decrypted !== null) {
                  ratchetStateUpdates.set(targetChatId, ratchet.getState());
                }
              }
            }
            if (decrypted === null) {
              continue;
            }

            try {
              messageData = JSON.parse(decrypted);
            } catch {
              processedMessageIds.current.add(record.id);
              deliveredIds.push(record.id);
              continue;
            }
          }

          if (messageData?.type === 'edit') {
            processedMessageIds.current.add(record.id);
            const targetId = messageData.targetMessageId || messageData.messageId;
            const newText = messageData.text || '';
            const currentMsgs = useChatStore.getState().messagesByChatId[targetChatId] || [];
            const targetIndex = targetId
              ? currentMsgs.findIndex((m) => m.id === targetId)
              : (messageData.editIndex !== undefined ? messageData.editIndex : -1);
            if (targetIndex >= 0 && currentMsgs[targetIndex]) {
              const updatedMsgs = [...currentMsgs];
              const updatedMsg = {
                ...updatedMsgs[targetIndex],
                text: newText,
                isEdited: true,
                editedAt: messageData.editedAt || Date.now(),
              };
              updatedMsgs[targetIndex] = updatedMsg;
              useChatStore.setState((s) => ({
                messagesByChatId: {
                  ...s.messagesByChatId,
                  [targetChatId]: updatedMsgs,
                },
                chats: s.chats.map((c) => c.id === targetChatId ? { ...c, lastMsg: newText } : c),
              }));
              if (updatedMsg.id && typeof window !== 'undefined' && (window as any).orbita?.storageAddMessage) {
                (window as any).orbita.storageAddMessage(targetChatId, updatedMsg.id, updatedMsg).catch(() => {});
              }
            }
            deliveredIds.push(record.id);
            continue;
          }

          if (messageData?.type === 'reaction') {
            processedMessageIds.current.add(record.id);
            const targetId = messageData.messageId || messageData.id;
            if (targetId && messageData.emoji) {
              useChatStore.getState().setReaction(
                targetChatId,
                targetId,
                messageData.emoji,
                messageData.senderId || messageData.sender || record.sender_id,
                messageData.action || 'add'
              );
            }
            deliveredIds.push(record.id);
            continue;
          }

          if (messageData?.type === 'pin' || messageData?.type === 'pin-message') {
            processedMessageIds.current.add(record.id);
            if (messageData.pinData) {
              updateChat(targetChatId, { pinnedMessage: messageData.pinData });
              const actor = messageData.sender || messageData.actorNickname || messageData.pinData?.pinnedBy || '';
              const isAlreadyAdded = (useChatStore.getState().messagesByChatId[targetChatId] || []).some(
                (m) => m.systemType === 'pin' && Math.abs((m.time || 0) - (messageData.pinData?.pinnedAt || Date.now())) < 5000
              );
              if (!isAlreadyAdded) {
                const sysMsg: Message = messageData.systemMessage || {
                  id: `sys_pin_${Date.now()}_${Math.random().toString(36).substring(2, 7)}`,
                  sender: 'system',
                  text: `${actor || 'Собеседник'} закрепил(а) сообщение`,
                  time: messageData.pinData?.pinnedAt || Date.now(),
                  status: 'sent',
                  mediaType: 'system',
                  systemType: 'pin',
                  actorNickname: actor,
                };
                addMessage(targetChatId, sysMsg);
                try {
                  (window as any).orbita?.storageAddMessage?.(targetChatId, sysMsg.id, sysMsg);
                } catch {}
              }
            }
            deliveredIds.push(record.id);
            continue;
          }

          if (messageData?.type === 'unpin' || messageData?.type === 'unpin-message') {
            processedMessageIds.current.add(record.id);
            updateChat(targetChatId, { pinnedMessage: null });
            recordPinStateSystemMessage({
              chatId: targetChatId,
              action: 'unpin',
              actor: messageData.sender || messageData.actorNickname || '',
              timestamp: messageData.systemMessage?.time || Date.now(),
              systemMessage: messageData.systemMessage,
            });
            deliveredIds.push(record.id);
            continue;
          }

          if (messageData?.type === 'delete-message' || messageData?.type === 'delete' || messageData?.type === 'delete-messages') {
            processedMessageIds.current.add(record.id);
            const targetIds: string[] = Array.isArray(messageData.targetMessageIds) && messageData.targetMessageIds.length > 0
              ? messageData.targetMessageIds
              : (messageData.targetMessageId ? [messageData.targetMessageId] : (messageData.messageId ? [messageData.messageId] : []));
            for (const tid of targetIds) {
              if (tid) deleteActions.push({ chatId: targetChatId, messageId: tid });
            }
            deliveredIds.push(record.id);
            continue;
          }

          if (messageData?.type === 'media-listened' && messageData.messageId) {
            processedMessageIds.current.add(record.id);
            useChatStore.getState().markVoiceListened(targetChatId, messageData.messageId);
            deliveredIds.push(record.id);
            continue;
          }

          if (messageData?.type === 'receipt' || messageData?.type === 'read' || messageData?.receiptType === 'read') {
            processedMessageIds.current.add(record.id);
            const rawIds: unknown[] = messageData.messageIds || [messageData.messageId];
            const targetIds = new Set<string>(rawIds.filter((id): id is string => typeof id === 'string' && id.length > 0));
            const existingUpdate = receiptUpdates.get(targetChatId);
            if (existingUpdate) {
              targetIds.forEach(id => existingUpdate.targetIds.add(id));
              if (messageData.time && (!existingUpdate.targetTime || messageData.time > existingUpdate.targetTime)) {
                existingUpdate.targetTime = messageData.time;
              }
            } else {
              receiptUpdates.set(targetChatId, {
                targetIds,
                targetTime: messageData.time,
                readAt: messageData.time || Date.now(),
              });
            }
            deliveredIds.push(record.id);
            continue;
          }

          const msgId = messageData?.id || record.id;
          const isActiveChat = useChatStore.getState().activeChatId === targetChatId && typeof document !== 'undefined' && document.visibilityState === 'visible';

          batchMessages.push({
            chatId: targetChatId,
            message: {
              id: msgId,
              chatId: targetChatId,
              index: record.message_index ?? messageData?.index,
              senderId: record.sender_id,
              sender: messageData?.sender || chat.name || record.sender_id,
              isOutgoing: false,
              text: messageData.text || '',
              time: (typeof messageData?.time === 'number' && messageData.time > 0) ? messageData.time : new Date(record.created_at).getTime(),
              read: isActiveChat,
              mediaType: messageData.mediaType || (messageData.mediaItems && messageData.mediaItems.length > 0 ? messageData.mediaItems[0]?.type : null) || null,
              mediaUrl: messageData.mediaUrl || (messageData.mediaItems && messageData.mediaItems.length > 0 ? messageData.mediaItems[0]?.url : null) || null,
              mediaName: messageData.mediaName || (messageData.mediaItems && messageData.mediaItems.length > 0 ? messageData.mediaItems[0]?.name : null) || null,
              mediaKey: messageData.mediaKey || messageData.key || messageData.media_key || (messageData.mediaItems && messageData.mediaItems.length > 0 ? (messageData.mediaItems[0]?.key || messageData.mediaItems[0]?.mediaKey) : null) || null,
              mime: messageData.mime || (messageData.mediaItems && messageData.mediaItems.length > 0 ? messageData.mediaItems[0]?.mime : null) || null,
              mediaItems: messageData.mediaItems && Array.isArray(messageData.mediaItems) ? messageData.mediaItems.map((it: any) => ({
                ...it,
                key: it.key || it.mediaKey || messageData.mediaKey || messageData.key,
              })) : undefined,
              width: messageData.width || undefined,
              height: messageData.height || undefined,
              blurPreview: messageData.blurPreview || messageData.thumbnail || undefined,
              thumbnail: messageData.thumbnail || messageData.blurPreview || undefined,
              audioMetadata: messageData.audioMetadata || undefined,
              fileSize: messageData.fileSize || messageData.size || undefined,
              duration: messageData.duration || undefined,
              waveform: messageData.waveform || undefined,
              linkPreview: messageData.linkPreview || undefined,
              forwardedFrom: messageData.forwardedFrom || undefined,
            },
          });

          if (isActiveChat) {
            readReceiptsToSend.push({ chatId: targetChatId, msgId });
          }

          processedMessageIds.current.add(record.id);
          deliveredIds.push(record.id);
        }

        for (const [chatId, rState] of ratchetStateUpdates.entries()) {
          updateChat(chatId, { ratchetState: rState });
        }

        if (deleteActions.length > 0) {
          const delByChat = new Map<string, string[]>();
          for (const del of deleteActions) {
            const arr = delByChat.get(del.chatId) || [];
            arr.push(del.messageId);
            delByChat.set(del.chatId, arr);
          }
          for (const [dChatId, dIds] of delByChat.entries()) {
            if (dIds.length === 1) {
              useChatStore.getState().deleteMessage(dChatId, dIds[0]);
            } else {
              useChatStore.getState().deleteMessages(dChatId, dIds);
            }
          }
        }

        if (receiptUpdates.size > 0) {
          useChatStore.setState((s) => {
            const updatedMap = { ...s.messagesByChatId };
            for (const [tChatId, rInfo] of receiptUpdates.entries()) {
              const currentMsgs = updatedMap[tChatId] || [];
              updatedMap[tChatId] = currentMsgs.map((m) => {
                const isTarget = (m.id && rInfo.targetIds.has(m.id)) || (rInfo.targetTime && m.time <= rInfo.targetTime && m.isOutgoing);
                if (isTarget) {
                  return { ...m, read: true, status: 'read' as const, readAt: rInfo.readAt };
                }
                return m;
              });
            }
            return { messagesByChatId: updatedMap };
          });
        }

        if (batchMessages.length > 0) {
          batchMessages.sort((a, b) => {
            const tA = Number(a.message.time) || 0;
            const tB = Number(b.message.time) || 0;
            if (tA !== tB) return tA - tB;
            return (a.message.index ?? 0) - (b.message.index ?? 0);
          });
          addMessagesBatch(batchMessages);
          for (const item of batchMessages) {
            if (item.message.id) {
              receiptQueue.queueDelivered(item.chatId, item.message.id);
            }
          }
        }

        for (const item of readReceiptsToSend) {
          sendEncryptedReadReceipt(item.chatId, [item.msgId], Date.now());
        }

        if (readReceiptsToSend.length > 0) {
          const byChat = new Map<string, string[]>();
          for (const item of readReceiptsToSend) {
            const list = byChat.get(item.chatId) || [];
            list.push(item.msgId);
            byChat.set(item.chatId, list);
          }
          for (const [cId, ids] of byChat.entries()) {
            supabaseService.purgeServerMessages(cId, ids);
          }
        }

        if (deliveredIds.length > 0) {
          Promise.allSettled(
            deliveredIds.map((id) => supabaseService.markMessageDelivered(id))
          ).catch(() => {});
        }
      };

      const rawRecords = await supabaseService.getPendingMessagesBatch(keysToCheck).catch(() => []);
      const recordsMap = new Map<string, OfflineMessageRecord>();
      for (const record of rawRecords) {
        if (!recordsMap.has(record.id)) {
          recordsMap.set(record.id, record);
        }
      }
      const records = Array.from(recordsMap.values()).sort((a, b) => {
        const timeA = new Date(a.created_at).getTime();
        const timeB = new Date(b.created_at).getTime();
        if (timeA !== timeB) return timeA - timeB;
        return (a.message_index ?? 0) - (b.message_index ?? 0);
      });

      if (records.length > 0) {
        const activeId = useChatStore.getState().activeChatId;
        const visibleChats = useChatStore.getState().chats.slice(0, 10);
        const priorityChatIds = new Set([activeId, ...visibleChats.map((c) => c.id)].filter(Boolean) as string[]);

        const priorityBatch: OfflineMessageRecord[] = [];
        const remainingBatch: OfflineMessageRecord[] = [];

        for (const record of records) {
          if (priorityChatIds.has(record.chat_id)) {
            priorityBatch.push(record);
          } else {
            remainingBatch.push(record);
          }
        }

        await processBatch(priorityBatch);
        if (remainingBatch.length > 0) {
          await processBatch(remainingBatch);
        }
      }

      try {
        const nonRecords = await supabaseService.getPendingNonMessagesBatch(keysToCheck).catch(() => []);
        const nonDeliveredIds: string[] = [];
        const nonBatchMessages: Array<{ chatId: string; message: any }> = [];

          for (const record of nonRecords) {
            if (processedMessageIds.current.has(record.id)) continue;
            processedMessageIds.current.add(record.id);

            let messageData;
            try {
              messageData = JSON.parse(record.ciphertext);
            } catch {
              nonDeliveredIds.push(record.id);
              continue;
            }

            if (messageData?.type === 'chat-deleted' || (messageData?.type === 'system' && messageData.action === 'delete-chat') || messageData?.action === 'delete-chat') {
              const targetChat = useChatStore.getState().chats.find(c => c.id === record.chat_id);
              const recordTime = new Date(record.created_at).getTime();
              if (targetChat && targetChat.createdAt && recordTime && recordTime < targetChat.createdAt) {
                nonDeliveredIds.push(record.id);
                continue;
              }
              if (activeSubscriptions.current.has(record.chat_id)) {
                const sub = activeSubscriptions.current.get(record.chat_id)!;
                sub.channel.unbind_all();
                getPusher().unsubscribe(`private-chat-${record.chat_id}`);
                activeSubscriptions.current.delete(record.chat_id);
              }
              if (ablyMessageUnsubscribes.current.has(record.chat_id)) {
                const unsub = ablyMessageUnsubscribes.current.get(record.chat_id)!;
                unsub();
                ablyMessageUnsubscribes.current.delete(record.chat_id);
              }
              useChatStore.getState().deleteChat(record.chat_id);
              if (useChatStore.getState().activeChatId === record.chat_id) {
                useChatStore.getState().setActiveChat(null);
              }
              nonDeliveredIds.push(record.id);
              continue;
            }

            if (messageData?.type === 'system') {
              if (messageData.action === 'clear-history') {
                useChatStore.setState((state) => ({
                  messagesByChatId: {
                    ...state.messagesByChatId,
                    [record.chat_id]: [],
                  }
                }));
                updateChat(record.chat_id, {
                  lastMsg: t('common.history_cleared'),
                  unreadCount: 0,
                  lastReadTimestamp: Date.now()
                });
                nonDeliveredIds.push(record.id);
                continue;
              }
            }

            if (useChatStore.getState().deletedChatIds?.includes(record.chat_id)) {
              nonDeliveredIds.push(record.id);
              continue;
            }

            if (messageData?.type === 'group-added' && messageData?.group) {
              const g = messageData.group;
              if (g.id && g.code) {
                const existing = useChatStore.getState().chats.find((c) => c.id === g.id || c.inviteCode === g.code);
                if (!existing) {
                  const sharedSecret = g.sharedSecret || (isValidGroupCode(g.code) ? deriveGroupKey(g.code) : undefined);
                  useChatStore.setState((s) => ({
                    chats: [{
                      id: g.id,
                      type: 'group' as const,
                      name: g.name,
                      description: g.description || '',
                      lastMsg: 'E2EE_SECURE_CHANNEL_READY',
                      online: false,
                      sharedSecret,
                      role: 'member' as const,
                      inviteCode: g.code,
                      creatorNickname: g.creatorNickname,
                      creatorCode: g.creatorCode || undefined,
                      avatarUrl: g.avatarUrl || undefined,
                      members: g.members || [],
                      membersCount: g.membersCount || 1,
                      maxMembers: g.maxMembers || 10,
                      createdAt: g.createdAt || Date.now(),
                      unreadCount: 0,
                      lastReadTimestamp: Date.now(),
                      muted: false,
                      notificationsEnabled: true,
                    }, ...s.chats],
                  }));
                }
              }
              nonDeliveredIds.push(record.id);
              continue;
            }

            const currentChats = useChatStore.getState().chats;
            const chat = currentChats.find(c => c.id === record.chat_id);
            if (!chat) {
              continue;
            }

            if (messageData?.type === 'edit') {
              processedMessageIds.current.add(record.id);
              const targetId = messageData.targetMessageId || messageData.messageId;
              const newText = messageData.text || '';
              const currentMsgs = useChatStore.getState().messagesByChatId[record.chat_id] || [];
              const targetIndex = targetId
                ? currentMsgs.findIndex((m) => m.id === targetId)
                : (messageData.editIndex !== undefined ? messageData.editIndex : -1);
              if (targetIndex >= 0 && currentMsgs[targetIndex]) {
                const updatedMsgs = [...currentMsgs];
                const updatedMsg = {
                  ...updatedMsgs[targetIndex],
                  text: newText,
                  isEdited: true,
                  editedAt: messageData.editedAt || Date.now(),
                };
                updatedMsgs[targetIndex] = updatedMsg;
                useChatStore.setState((s) => ({
                  messagesByChatId: {
                    ...s.messagesByChatId,
                    [record.chat_id]: updatedMsgs,
                  },
                  chats: s.chats.map((c) => c.id === record.chat_id ? { ...c, lastMsg: newText } : c),
                }));
                if (updatedMsg.id && typeof window !== 'undefined' && (window as any).orbita?.storageAddMessage) {
                  (window as any).orbita.storageAddMessage(record.chat_id, updatedMsg.id, updatedMsg).catch(() => {});
                }
              }
              nonDeliveredIds.push(record.id);
              continue;
            }

            if (messageData?.type === 'media-listened' && messageData.messageId) {
              processedMessageIds.current.add(record.id);
              useChatStore.getState().markVoiceListened(record.chat_id, messageData.messageId);
              nonDeliveredIds.push(record.id);
              continue;
            }

            if (messageData?.type === 'reaction') {
              processedMessageIds.current.add(record.id);
              const targetId = messageData.messageId || messageData.id;
              if (targetId && messageData.emoji) {
                useChatStore.getState().setReaction(
                  record.chat_id,
                  targetId,
                  messageData.emoji,
                  messageData.senderId || messageData.sender || record.sender_id,
                  messageData.action || 'add'
                );
              }
              nonDeliveredIds.push(record.id);
              continue;
            }

            if (messageData?.type === 'pin' || messageData?.type === 'pin-message') {
              processedMessageIds.current.add(record.id);
              if (messageData.pinData) {
                updateChat(record.chat_id, { pinnedMessage: messageData.pinData });
                const actor = messageData.sender || messageData.actorNickname || messageData.pinData?.pinnedBy || '';
                const isAlreadyAdded = (useChatStore.getState().messagesByChatId[record.chat_id] || []).some(
                  (m) => m.systemType === 'pin' && Math.abs((m.time || 0) - (messageData.pinData?.pinnedAt || Date.now())) < 5000
                );
                if (!isAlreadyAdded) {
                  const sysMsg: Message = messageData.systemMessage || {
                    id: `sys_pin_${Date.now()}_${Math.random().toString(36).substring(2, 7)}`,
                    sender: 'system',
                    text: `${actor || 'Участник'} закрепил(а) сообщение`,
                    time: messageData.pinData?.pinnedAt || Date.now(),
                    status: 'sent',
                    mediaType: 'system',
                    systemType: 'pin',
                    actorNickname: actor,
                  };
                  addMessage(record.chat_id, sysMsg);
                  try {
                    (window as any).orbita?.storageAddMessage?.(record.chat_id, sysMsg.id, sysMsg);
                  } catch {}
                }
              }
              nonDeliveredIds.push(record.id);
              continue;
            }

            if (messageData?.type === 'unpin' || messageData?.type === 'unpin-message') {
              processedMessageIds.current.add(record.id);
              updateChat(record.chat_id, { pinnedMessage: null });
              recordPinStateSystemMessage({
                chatId: record.chat_id,
                action: 'unpin',
                actor: messageData.sender || messageData.actorNickname || '',
                timestamp: messageData.systemMessage?.time || Date.now(),
                systemMessage: messageData.systemMessage,
              });
              nonDeliveredIds.push(record.id);
              continue;
            }

          if (messageData?.type === 'delete-message' || messageData?.type === 'delete' || messageData?.type === 'delete-messages') {
              const targetIds: string[] = Array.isArray(messageData.targetMessageIds) && messageData.targetMessageIds.length > 0
                ? messageData.targetMessageIds
                : (messageData.targetMessageId ? [messageData.targetMessageId] : (messageData.messageId ? [messageData.messageId] : []));
              if (targetIds.length === 1) {
                useChatStore.getState().deleteMessage(record.chat_id, targetIds[0]);
              } else if (targetIds.length > 1) {
                useChatStore.getState().deleteMessages(record.chat_id, targetIds);
              }
              nonDeliveredIds.push(record.id);
              continue;
            }

            if (messageData?.type === 'account-deleted' || messageData?.isDeleted === true || messageData?.nickname === '__ORBITA_DELETED__') {
              const currentMyCode = useChatStore.getState().myCode;
              const myUserId = useAuthStore.getState().userId;
              const isMine =
                (myUserId && (messageData.senderUserId === myUserId || messageData.senderId === myUserId)) ||
                (currentMyCode && (messageData.senderCode === currentMyCode || messageData.senderId === currentMyCode));
              if (!isMine) {
                const currentChatsForDelete = useChatStore.getState().chats;
                for (const c of currentChatsForDelete) {
                  if (c.type !== 'private' || c.id === 'notes' || c.id === 'system_support') continue;
                  const matches =
                    c.id === record.chat_id ||
                    (messageData.senderCode && (c.peerCode === messageData.senderCode || c.originalPeerCode === messageData.senderCode || c.numericId === messageData.senderCode)) ||
                    (messageData.numericId && (c.numericId === messageData.numericId || c.peerCode === messageData.numericId)) ||
                    (messageData.senderUserId && c.id === messageData.senderUserId);
                  if (matches) {
                    updateChat(c.id, {
                      isDeletedAccount: true,
                      name: '__ORBITA_DELETED__',
                      avatarUrl: undefined,
                      bannerUrl: undefined,
                      username: undefined,
                      description: undefined,
                      birthday: undefined,
                      profileMusic: null,
                      online: false,
                      lastSeen: undefined,
                    });
                  }
                }
              }
              nonDeliveredIds.push(record.id);
              continue;
            }

            if (messageData?.type === 'profile-update') {
              const currentMyCode = useChatStore.getState().myCode;
              const myUserId = useAuthStore.getState().userId;
              const isMine =
                (myUserId && (messageData.userId === myUserId || messageData.senderUserId === myUserId || messageData.senderId === myUserId)) ||
                (currentMyCode && (messageData.senderCode === currentMyCode || messageData.senderId === currentMyCode));
              if (isMine) {
                nonDeliveredIds.push(record.id);
                continue;
              }
              supabaseService.invalidateProfileCache(
                messageData.senderCode,
                messageData.senderUserId,
                messageData.userId,
                messageData.numericId,
                record.chat_id
              );
              const clearedFields = Array.isArray(messageData.clearedFields) ? messageData.clearedFields : [];
              const updates: Partial<Chat> = {};
              if (messageData.avatarUrl === null || clearedFields.includes('avatarUrl')) {
                (updates as any).avatarUrl = null;
              } else if (isValidProfileString(messageData.avatarUrl)) {
                updates.avatarUrl = messageData.avatarUrl.trim();
              }
              if (Array.isArray(messageData.avatars)) {
                updates.avatars = messageData.avatars.filter((u: any) => isValidProfileString(u));
              }
              if (messageData.bannerUrl === null || clearedFields.includes('bannerUrl')) {
                (updates as any).bannerUrl = null;
              } else if (isValidProfileString(messageData.bannerUrl)) {
                updates.bannerUrl = messageData.bannerUrl.trim();
              }
              if (isValidProfileString(messageData.nickname)) updates.name = messageData.nickname.trim();
              if (messageData.bio === null || clearedFields.includes('bio')) {
                (updates as any).description = null;
              } else if (isValidProfileString(messageData.bio)) {
                updates.description = messageData.bio.trim();
              }
              if (messageData.username === null || clearedFields.includes('username')) {
                (updates as any).username = null;
              } else if (isValidProfileString(messageData.username)) {
                updates.username = messageData.username.trim();
              }
              if (messageData.birthday === null || clearedFields.includes('birthday')) {
                (updates as any).birthday = null;
              } else if (isValidProfileString(messageData.birthday)) {
                updates.birthday = messageData.birthday.trim();
              }
              if (messageData.profileMusic !== undefined) updates.profileMusic = messageData.profileMusic || null;
              if (isValidProfileString(messageData.senderCode) && (!currentMyCode || messageData.senderCode !== currentMyCode)) {
                updates.peerCode = messageData.senderCode.trim();
                updates.originalPeerCode = messageData.senderCode.trim();
              }
              if (Object.keys(updates).length > 0) {
                const currentChatsForUpdate = useChatStore.getState().chats;
                const matchedChat = currentChatsForUpdate.find((c) =>
                  c.id === record.chat_id ||
                  (c.type === 'private' && updates.peerCode && (c.peerCode === updates.peerCode || c.originalPeerCode === updates.peerCode))
                );
                updateChat(matchedChat ? matchedChat.id : record.chat_id, updates);
              }
              nonDeliveredIds.push(record.id);
              continue;
            }

            const msgId = messageData?.id || record.id;
            const currentChatsNon = useChatStore.getState().chats;
            const nonSenderClean = (record.sender_id || '').trim().toLowerCase();
            const matchingChat = currentChatsNon.find(c =>
              c.id === record.chat_id || (c.type === 'private' && (
                c.peerCode === record.sender_id ||
                c.originalPeerCode === record.sender_id ||
                c.numericId === record.sender_id ||
                (c.name && c.name !== 'Unknown' && c.name.trim().toLowerCase() === nonSenderClean)
              ))
            );
            const nonTargetChatId = matchingChat ? matchingChat.id : record.chat_id;
            const isNonActiveChat = useChatStore.getState().activeChatId === nonTargetChatId && typeof document !== 'undefined' && document.visibilityState === 'visible';
            nonBatchMessages.push({
              chatId: nonTargetChatId,
              message: {
                id: msgId,
                senderId: record.sender_id,
                sender: messageData?.sender || matchingChat?.name || record.sender_id,
                isOutgoing: false,
                text: messageData.text || '',
                time: new Date(record.created_at).getTime(),
                read: isNonActiveChat,
                mediaType: messageData.mediaType || (messageData.mediaItems && messageData.mediaItems.length > 0 ? messageData.mediaItems[0]?.type : null) || null,
                mediaUrl: messageData.mediaUrl || (messageData.mediaItems && messageData.mediaItems.length > 0 ? messageData.mediaItems[0]?.url : null) || null,
                mediaName: messageData.mediaName || (messageData.mediaItems && messageData.mediaItems.length > 0 ? messageData.mediaItems[0]?.name : null) || null,
                mediaKey: messageData.mediaKey || messageData.key || messageData.media_key || (messageData.mediaItems && messageData.mediaItems.length > 0 ? (messageData.mediaItems[0]?.key || messageData.mediaItems[0]?.mediaKey) : null) || null,
                mime: messageData.mime || (messageData.mediaItems && messageData.mediaItems.length > 0 ? messageData.mediaItems[0]?.mime : null) || null,
                mediaItems: messageData.mediaItems && Array.isArray(messageData.mediaItems) ? messageData.mediaItems.map((it: any) => ({
                  ...it,
                  key: it.key || it.mediaKey || messageData.mediaKey || messageData.key,
                })) : undefined,
                blurPreview: messageData.blurPreview || undefined,
                thumbnail: messageData.thumbnail || undefined,
                audioMetadata: messageData.audioMetadata || undefined,
                fileSize: messageData.fileSize || messageData.size || undefined,
                duration: messageData.duration || undefined,
                waveform: messageData.waveform || undefined,
                linkPreview: messageData.linkPreview || undefined,
                forwardedFrom: messageData.forwardedFrom || undefined,
                width: messageData.width || undefined,
                height: messageData.height || undefined,
              },
            });

            nonDeliveredIds.push(record.id);
          }

          if (nonBatchMessages.length > 0) {
            addMessagesBatch(nonBatchMessages);
            const activeId = useChatStore.getState().activeChatId;
            for (const item of nonBatchMessages) {
              const isRecent = (Date.now() - (Number(item.message.time) || 0)) < 30000;
              if (isRecent && (item.chatId !== activeId || !isAppInFocusAndVisible())) {
                const targetChat = useChatStore.getState().chats.find((c) => c.id === item.chatId);
                const senderName = item.message.sender || targetChat?.name || 'Orbita';
                let bodyText = stripReplyPrefix(item.message.text || '');
                if (item.message.mediaType === 'voice' || /^\[Audio\]\s+voice_/i.test(bodyText) || /^voice_\d+/i.test(bodyText) || bodyText.includes('voice_')) {
                  bodyText = t('chatWindow.voice_message') || 'Голосовое сообщение';
                } else if (item.message.mediaType === 'sticker' || (/^\[Sticker\]/i.test(bodyText) || /(\.stickers|\/stickers|stickers\/|bisquit)/i.test(bodyText))) {
                  bodyText = t('chatWindow.sticker') || 'Стикер';
                } else if (item.message.mediaType === 'image' || item.message.mediaType === 'photo' || /^\[Photo\]/i.test(bodyText)) {
                  bodyText = t('chatWindow.photo') || 'Фотография';
                } else if (item.message.mediaType === 'video_note' || /^\[VideoNote\]/i.test(bodyText)) {
                  bodyText = t('chatWindow.video_note') || 'Видеосообщение';
                } else if (item.message.mediaType === 'video' || /^\[Video\]/i.test(bodyText)) {
                  bodyText = t('chatWindow.video') || 'Видео';
                } else if (item.message.mediaType === 'audio' || /^\[Audio\]/i.test(bodyText)) {
                  bodyText = item.message.mediaName || t('chatWindow.audio') || 'Аудиозапись';
                } else if (item.message.mediaType === 'file' || /^\[File\]/i.test(bodyText)) {
                  bodyText = item.message.mediaName || t('chatWindow.file') || 'Файл';
                } else if (!bodyText) {
                  bodyText = t('chatWindow.new_message') || 'Новое сообщение';
                }
                if (targetChat?.type === 'group') {
                  const groupTitle = targetChat.name || '';
                  const sender = (item.message.sender && item.message.sender !== 'system') ? item.message.sender : '';
                  const isSys = item.message.mediaType === 'system' || (item.message as any).systemType || (typeof bodyText === 'string' && sender && bodyText.startsWith(sender));
                  const finalBody = (sender && !isSys) ? `${sender}: ${bodyText}` : bodyText;
                  showNotification(groupTitle, finalBody, item.chatId, targetChat?.avatarUrl || null, true);
                } else {
                  showNotification(senderName, bodyText, item.chatId, targetChat?.avatarUrl || null);
                }
              }
            }
          }

          if (nonDeliveredIds.length > 0) {
            Promise.allSettled(
              nonDeliveredIds.map((id) => supabaseService.markNonMessageDelivered(id))
            ).catch(() => {});
          }
      } catch (err) {
        console.warn('[MainLayout] Failed to load non_messages:', err);
      }
    } catch (err) {
      console.error('[MainLayout] Failed to load pending messages:', err);
    } finally {
      isLoadingPendingRef.current = false;
    }
  }, [nickname, myCode, addMessage, addMessagesBatch, updateChat]);

  const {
    recoverCorruptedFriendProfiles,
    reconcileSelfProfile,
    syncOfflineFriendProfiles,
  } = useProfileSync({
    nickname,
    myCode,
    updateChat,
  });

  const loadPendingHandshakesRef = useRef(loadPendingHandshakes);
  loadPendingHandshakesRef.current = loadPendingHandshakes;
  const loadPendingMessagesRef = useRef(loadPendingMessages);
  loadPendingMessagesRef.current = loadPendingMessages;
  const loadPendingGroupsRef = useRef(loadPendingGroups);
  loadPendingGroupsRef.current = loadPendingGroups;
  const recoverProfilesRef = useRef(recoverCorruptedFriendProfiles);
  recoverProfilesRef.current = recoverCorruptedFriendProfiles;
  const reconcileSelfProfileRef = useRef(reconcileSelfProfile);
  reconcileSelfProfileRef.current = reconcileSelfProfile;
  const syncOfflineProfilesRef = useRef(syncOfflineFriendProfiles);
  syncOfflineProfilesRef.current = syncOfflineFriendProfiles;

  const lastSyncTimeRef = useRef<number>(0);
  const isSyncingRef = useRef<boolean>(false);

  useEffect(() => {
    if (step !== 'main' || (!nickname && !myCode)) return;

    let isDestroyed = false;

    const syncAll = async (force = false) => {
      if (isDestroyed || isSyncingRef.current) return;
      if (!force && typeof document !== 'undefined' && document.visibilityState === 'hidden') return;
      const now = Date.now();
      const hasRealtime =
        ablyService.getConnectionState() === 'connected' ||
        getPusher().connection.state === 'connected';
      const minInterval = force ? 2000 : (hasRealtime ? 300000 : 60000);
      if (now - lastSyncTimeRef.current < minInterval) return;
      const isInitialOrReconnecting = lastSyncTimeRef.current === 0 || !useConnectionStore.getState().isServerConnected;
      lastSyncTimeRef.current = now;
      isSyncingRef.current = true;
      if (isInitialOrReconnecting) {
        useConnectionStore.getState().setSyncing(true);
      }

      const syncingSafetyTimer = setTimeout(() => {
        if (!isDestroyed) {
          useConnectionStore.getState().setSyncing(false);
        }
      }, 4000);

      try {
        const navOnline = typeof navigator !== 'undefined' ? navigator.onLine : true;
        if (!navOnline) {
          setIsNetworkOnline(false);
          useConnectionStore.getState().setNetworkStatus('offline');
          return;
        }

        setIsNetworkOnline(true);

        const pusher = getPusher();
        if (pusher.connection.state === 'disconnected' || pusher.connection.state === 'unavailable' || pusher.connection.state === 'failed') {
          try {
            pusher.connect();
          } catch (e) {
            console.warn('[Reconnect] Pusher connect error:', e);
          }
        }

        const ablyState = ablyService.getConnectionState();
        if (ablyState === 'disconnected' || ablyState === 'suspended' || ablyState === 'failed') {
          ablyService.reconnect();
        } else if (ablyState === 'initialized' && (nickname || myCode)) {
          ablyService.connect(myCode || nickname || '').catch(() => {});
        }

        if (pusher.connection.state === 'connected' || ablyState === 'connected') {
          useConnectionStore.getState().markServerReachable();
        }

        const gatewayPromise = gatewayManager.selectFastestGateway(false).then((gw) => {
          const healthy = Boolean(gw && gw.status !== 'unhealthy');
          if (healthy) {
            setIsNetworkOnline(true);
            useConnectionStore.getState().markServerReachable();
          }
          return healthy;
        });

        await Promise.allSettled([
          loadPendingHandshakesRef.current(),
          loadPendingMessagesRef.current(),
          gatewayPromise,
        ]);

        clearTimeout(syncingSafetyTimer);
        useConnectionStore.getState().setSyncing(false);

        Promise.allSettled([
          reconcileSelfProfileRef.current(),
          syncOfflineProfilesRef.current(),
        ]).catch(() => {});

        await useConnectionStore.getState().evaluateNetworkState(false);
      } catch (err) {
        console.warn('[SyncManager] Sync cycle warning:', err);
        await useConnectionStore.getState().evaluateNetworkState(false);
      } finally {
        clearTimeout(syncingSafetyTimer);
        isSyncingRef.current = false;
        useConnectionStore.getState().setSyncing(false);
      }
    };

    recoverProfilesRef.current().catch(() => {});
    syncAll(true);

    const handleOnline = () => {
      setIsNetworkOnline(true);
      useConnectionStore.getState().reconnectCriticalServices();
      syncAll(true);
    };

    const handleOffline = () => {
      setIsNetworkOnline(false);
      useConnectionStore.getState().setNetworkStatus('offline');
    };

    const getFocusMinInterval = () => {
      const hasRealtime =
        ablyService.getConnectionState() === 'connected' ||
        getPusher().connection.state === 'connected';
      return hasRealtime ? 300000 : 60000;
    };

    const handleFocus = () => {
      const now = Date.now();
      if (now - lastSyncTimeRef.current >= getFocusMinInterval()) {
        syncAll(true);
      }
    };

    const handleSyncNow = () => {
      lastSyncTimeRef.current = 0;
      syncAll(true);
    };

    const unsubResume = window.orbita?.onSystemResume?.(() => {
      setIsNetworkOnline(true);
      useConnectionStore.getState().reconnectCriticalServices();
      syncAll(true);
    });

    const handleVisibility = () => {
      if (typeof document !== 'undefined' && document.visibilityState === 'visible') {
        const now = Date.now();
        if (now - lastSyncTimeRef.current >= getFocusMinInterval()) {
          syncAll(true);
        }
      }
    };

    window.addEventListener('online', handleOnline);
    window.addEventListener('offline', handleOffline);
    window.addEventListener('focus', handleFocus);
    window.addEventListener('visibilitychange', handleVisibility);
    window.addEventListener('orbita:sync-now', handleSyncNow);

    const interval = setInterval(() => {
      if (typeof document !== 'undefined' && document.visibilityState === 'hidden') return;
      syncAll(false);
    }, 180000);
    const checkTimer = setInterval(() => {
      if (isDestroyed) return;
      if (typeof document !== 'undefined' && document.visibilityState === 'hidden') return;
      const navOnline = typeof navigator !== 'undefined' ? navigator.onLine : true;
      if (!navOnline) {
        setIsNetworkOnline(false);
        useConnectionStore.getState().setNetworkStatus('offline');
      } else {
        const ablyState = ablyService.getConnectionState();
        if (ablyState === 'disconnected' || ablyState === 'suspended' || ablyState === 'failed') {
          ablyService.reconnect();
        }
        const pusher = getPusher();
        if (pusher.connection.state === 'disconnected' || pusher.connection.state === 'unavailable' || pusher.connection.state === 'failed') {
          try {
            pusher.connect();
          } catch {}
        }
        useConnectionStore.getState().evaluateNetworkState(false);
      }
    }, 30000);

    return () => {
      isDestroyed = true;
      unsubResume?.();
      window.removeEventListener('online', handleOnline);
      window.removeEventListener('offline', handleOffline);
      window.removeEventListener('focus', handleFocus);
      window.removeEventListener('visibilitychange', handleVisibility);
      window.removeEventListener('orbita:sync-now', handleSyncNow);
      clearInterval(interval);
      clearInterval(checkTimer);
    };
  }, [step, nickname, myCode]);

  useEffect(() => {
    if (!myCode) return;
    return () => {};
  }, [myCode]);

  useEffect(() => {
    const unsubOutbox = networkManager.registerOutboxExecutor(async (item: OutboxItem) => {
      const chat = useChatStore.getState().chats.find((c) => c.id === item.chatId);
      if (!chat) return true;

      const myUserId = useAuthStore.getState().userId;
      const mySenderCode = myCode || '';

      if (item.chatType === 'group') {
        let groupSecret = chat.sharedSecret || deriveGroupKey(chat.id);
        if (!groupSecret) return false;
        const ciphertext = await encryptMessage(JSON.stringify({
          id: item.id,
          senderId: mySenderCode,
          sender: item.sender,
          text: item.text,
          time: item.time,
          mediaType: item.mediaPayload?.type || item.sanitizedMediaItems?.[0]?.type || null,
          mediaUrl: item.mediaPayload?.url || item.sanitizedMediaItems?.[0]?.url || null,
          mediaName: item.mediaPayload?.name || item.sanitizedMediaItems?.[0]?.name || null,
          mediaKey: item.mediaPayload?.key || item.sanitizedMediaItems?.[0]?.key || null,
          width: item.mediaPayload?.width || item.sanitizedMediaItems?.[0]?.width || null,
          height: item.mediaPayload?.height || item.sanitizedMediaItems?.[0]?.height || null,
          duration: item.mediaPayload?.duration || item.sanitizedMediaItems?.[0]?.duration || null,
          waveform: item.mediaPayload?.waveform || null,
          thumbnail: item.mediaPayload?.thumbnail || item.sanitizedMediaItems?.[0]?.thumbnail || null,
          blurPreview: item.mediaPayload?.blurPreview || item.sanitizedMediaItems?.[0]?.blurPreview || null,
          mime: item.mediaPayload?.mime || item.sanitizedMediaItems?.[0]?.mime || null,
          mediaItems: item.sanitizedMediaItems,
          linkPreview: item.linkPreview,
        }), groupSecret);
        const res = await groupService.sendGroupMessage({
          id: item.id,
          groupId: item.chatId,
          senderCode: mySenderCode,
          senderId: myUserId || mySenderCode,
          senderNickname: item.sender,
          ciphertext,
          mediaType: item.mediaPayload?.type || item.sanitizedMediaItems?.[0]?.type || null,
          mediaUrl: item.mediaPayload?.url || item.sanitizedMediaItems?.[0]?.url || null,
          mediaName: item.mediaPayload?.name || item.sanitizedMediaItems?.[0]?.name || null,
          mediaKey: item.mediaPayload?.key || item.sanitizedMediaItems?.[0]?.key || null,
          width: item.mediaPayload?.width || item.sanitizedMediaItems?.[0]?.width || null,
          height: item.mediaPayload?.height || item.sanitizedMediaItems?.[0]?.height || null,
          duration: item.mediaPayload?.duration || item.sanitizedMediaItems?.[0]?.duration || null,
          waveform: item.mediaPayload?.waveform || null,
          thumbnail: item.mediaPayload?.thumbnail || item.sanitizedMediaItems?.[0]?.thumbnail || null,
          blurPreview: item.mediaPayload?.blurPreview || item.sanitizedMediaItems?.[0]?.blurPreview || null,
          mime: item.mediaPayload?.mime || item.sanitizedMediaItems?.[0]?.mime || null,
        });
        if (res) {
          useChatStore.getState().updateMessageStatus(item.chatId, item.id, 'sent');
          return true;
        }
        return false;
      }

      const recipientTargets = item.recipientTargets && item.recipientTargets.length > 0
        ? item.recipientTargets
        : [chat.peerCode, chat.originalPeerCode, chat.numericId, chat.username].filter(Boolean) as string[];

      const plaintext = JSON.stringify({
        id: item.id,
        senderId: mySenderCode,
        sender: item.sender,
        text: item.text,
        time: item.time,
        mediaType: item.mediaPayload?.type || item.sanitizedMediaItems?.[0]?.type || null,
        mediaUrl: item.mediaPayload?.url || item.sanitizedMediaItems?.[0]?.url || null,
        mediaName: item.mediaPayload?.name || item.sanitizedMediaItems?.[0]?.name || null,
        mediaKey: item.mediaPayload?.key || item.sanitizedMediaItems?.[0]?.key || null,
        mime: item.mediaPayload?.mime || item.sanitizedMediaItems?.[0]?.mime || null,
        mediaItems: item.sanitizedMediaItems,
        blurPreview: item.mediaPayload?.blurPreview || undefined,
        thumbnail: item.mediaPayload?.thumbnail || undefined,
        width: item.mediaPayload?.width || undefined,
        height: item.mediaPayload?.height || undefined,
        fileSize: item.mediaPayload?.size || undefined,
        duration: item.mediaPayload?.duration || undefined,
        waveform: item.mediaPayload?.waveform || undefined,
        linkPreview: item.linkPreview,
      });

      if (!chat.ratchetState) {
        const results = await Promise.allSettled(
          recipientTargets.map((rId) =>
            supabaseService.sendOfflineMessage(
              item.chatId,
              myUserId || mySenderCode || item.sender,
              rId,
              plaintext,
              0,
              'PRE_HANDSHAKE',
              item.id
            )
          )
        );
        const success = results.some((r) => r.status === 'fulfilled');
        if (success) {
          useChatStore.getState().updateMessageStatus(item.chatId, item.id, 'sent');
          return true;
        }
        return false;
      }

      const ratchet = DoubleRatchet.fromState(chat.ratchetState);
      if (!ratchet.canSend()) return false;
      const { ciphertext, index, dhPublicKey, prevChainCount } = await ratchet.encrypt(plaintext);
      useChatStore.getState().updateChat(item.chatId, { ratchetState: ratchet.getState() });

      let ablyOk = false;
      try {
        await ablyService.sendMessage(item.chatId, {
          sender: item.sender,
          senderCode: mySenderCode,
          senderId: myUserId || mySenderCode,
          ciphertext,
          type: 'message',
          index,
          dhPublicKey,
          prevChainCount,
          messageId: item.id,
          chatId: item.chatId,
        });
        ablyOk = true;
      } catch {}

      const offlineResults = await Promise.allSettled(
        recipientTargets.map((rId) =>
          supabaseService.sendOfflineMessage(
            item.chatId,
            myUserId || mySenderCode || item.sender,
            rId,
            ciphertext,
            index,
            dhPublicKey,
            item.id,
            prevChainCount
          )
        )
      );
      const offlineOk = offlineResults.some((r) => r.status === 'fulfilled');

      if (ablyOk || offlineOk) {
        useChatStore.getState().updateMessageStatus(item.chatId, item.id, 'sent');
        return true;
      }
      return false;
    });

    return () => {
      unsubOutbox();
    };
  }, [myCode]);


};
