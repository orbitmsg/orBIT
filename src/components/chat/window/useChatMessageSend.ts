import React, { useCallback } from 'react';
import { useChatStore, type Message, type MediaItem, type LinkPreviewData, type AudioMetadata } from '../../../store/useChatStore';
import { useAuthStore } from '../../../store/useAuthStore';
import { getPusher } from '../../../utils/pusher';
import { ablyService } from '../../../services/ablyService';
import { aivenRelayService } from '../../../services/aivenRelayService';
import { supportService } from '../../../services/supportService';
import { networkManager } from '../../../services/networkManager';
import { p2pDataService } from '../../../services/p2pDataService';
import { generateKeyPair, ensureValidUuid } from '../../../lib/crypto';
import { DoubleRatchet } from '../../../lib/double-ratchet';
import { truncateText, formatTime, generateEphemeralKey, encryptFile } from './chatWindowHelpers';
import { buildReplyQuoteText } from '../../../utils/messageUtils';
import { mediaManager } from '../../../services/mediaManager';
import { groupService } from '../../../services/groupService';
import { type AttachedFile } from '../FileAttachmentModal';

export interface UseChatMessageSendProps {
  activeChatId: string | null;
  activeChat: any;
  myCode: string;
  myNickname: string;
  myUserId?: string;
  myAvatarUrl?: string | null;
  updateChat: (chatId: string, partial: any) => void;
  addMessage: (chatId: string, message: Message) => void;
  replyingTo: any;
  setReplyingTo: React.Dispatch<React.SetStateAction<any>>;
  inputText: string;
  setInputText: React.Dispatch<React.SetStateAction<string>>;
  inputRef: React.RefObject<any>;
  sendQueueRef: React.MutableRefObject<Promise<void>>;
  draftDebounceTimerRef: React.MutableRefObject<any>;
  setAttachedFiles: React.Dispatch<React.SetStateAction<AttachedFile[]>>;
  setIsAttachmentModalOpen: (v: boolean) => void;
  atBottomRef: React.MutableRefObject<boolean>;
  setShowScrollDown: (v: boolean) => void;
  scrollToBottom: (smooth?: boolean) => void;
  stopTyping: () => void;
  t: (key: string, defaultVal?: any) => string;
}

export interface UseChatMessageSendReturn {
  triggerMessage: (
    text: string,
    mediaPayload?: {
      type: string;
      url: string;
      key?: string;
      name?: string;
      mime?: string;
      audioMetadata?: AudioMetadata;
      duration?: number;
      waveform?: number[];
      size?: number;
      width?: number;
      height?: number;
      blurPreview?: string;
      thumbnail?: string;
      preview?: string;
      senderId?: string;
    },
    linkPreviewPayload?: LinkPreviewData,
    existingMessageId?: string,
    mediaItemsPayload?: MediaItem[],
    forwardedFromPayload?: Message['forwardedFrom'],
    targetChatIdParam?: string
  ) => Promise<void>;
  handleSendMessage: (overrideText?: string, linkPreview?: LinkPreviewData) => void;
  forwardMessagesToChats: (targetChatIds: string[], msgsToFwd: Message[], comment?: string) => Promise<void>;
  handleSendAsTxt: (caption: string) => Promise<void>;
  handleRetryMessage: (indexOrId: number | string) => Promise<void>;
}

export const useChatMessageSend = ({
  activeChatId,
  activeChat,
  myCode,
  myNickname,
  myUserId,
  myAvatarUrl,
  updateChat,
  addMessage,
  replyingTo,
  setReplyingTo,
  inputText,
  setInputText,
  inputRef,
  sendQueueRef,
  draftDebounceTimerRef,
  setAttachedFiles,
  setIsAttachmentModalOpen,
  atBottomRef,
  setShowScrollDown,
  scrollToBottom,
  stopTyping,
  t,
}: UseChatMessageSendProps): UseChatMessageSendReturn => {
  const triggerMessage = async (
    text: string,
    mediaPayload?: {
      type: string;
      url: string;
      key?: string;
      name?: string;
      mime?: string;
      audioMetadata?: AudioMetadata;
      duration?: number;
      waveform?: number[];
      size?: number;
      width?: number;
      height?: number;
      blurPreview?: string;
      thumbnail?: string;
      preview?: string;
      senderId?: string;
    },
    linkPreviewPayload?: LinkPreviewData,
    existingMessageId?: string,
    mediaItemsPayload?: MediaItem[],
    forwardedFromPayload?: Message['forwardedFrom'],
    targetChatIdParam?: string
  ) => {
    const targetChatId = targetChatIdParam || activeChatId;
    if (!targetChatId) return;
    const baseTargetId = targetChatId.includes(':') ? targetChatId.split(':')[0] : targetChatId;
    const targetChat = useChatStore.getState().chats.find((c) => c.id === targetChatId || c.id === baseTargetId) || activeChat;
    const effectiveSenderUuid = ensureValidUuid(myUserId || useAuthStore.getState().userId, myCode);
    if (mediaPayload) {
      mediaPayload.senderId = mediaPayload.senderId || effectiveSenderUuid;
    }
    const resolvedMediaItems = mediaItemsPayload ? mediaItemsPayload.map((item) => ({
      ...item,
      senderId: item.senderId || effectiveSenderUuid,
    })) : undefined;

    if (targetChatId === 'notes') {
      if (existingMessageId) {
        useChatStore.setState((state) => {
          const currentMsgs = state.messagesByChatId[targetChatId] || [];
          return {
            messagesByChatId: {
              ...state.messagesByChatId,
              [targetChatId]: currentMsgs.map((m) =>
                m.id === existingMessageId
                  ? {
                      ...m,
                      text,
                      status: 'sent' as const,
                      uploading: false,
                      mediaType: (mediaPayload?.type as any) || (mediaItemsPayload && mediaItemsPayload.length > 0 ? (mediaItemsPayload[0]?.type as any) : m.mediaType),
                      mediaUrl: mediaPayload?.url || (mediaItemsPayload && mediaItemsPayload.length > 0 ? mediaItemsPayload[0]?.url : m.mediaUrl),
                      mediaKey: mediaPayload?.key || (mediaItemsPayload && mediaItemsPayload.length > 0 ? mediaItemsPayload[0]?.key : m.mediaKey),
                      mediaName: mediaPayload?.name || (mediaItemsPayload && mediaItemsPayload.length > 0 ? mediaItemsPayload[0]?.name : m.mediaName),
                      mime: mediaPayload?.mime || (mediaItemsPayload && mediaItemsPayload.length > 0 ? mediaItemsPayload[0]?.mime : m.mime),
                      duration: mediaPayload?.duration || (mediaItemsPayload && mediaItemsPayload.length > 0 ? mediaItemsPayload[0]?.duration : m.duration),
                      waveform: mediaPayload?.waveform || m.waveform,
                      audioMetadata: mediaPayload?.audioMetadata || m.audioMetadata,
                      width: mediaPayload?.width || (mediaItemsPayload && mediaItemsPayload.length > 0 ? mediaItemsPayload[0]?.width : m.width),
                      height: mediaPayload?.height || (mediaItemsPayload && mediaItemsPayload.length > 0 ? mediaItemsPayload[0]?.height : m.height),
                      fileSize: mediaPayload?.size || (mediaItemsPayload && mediaItemsPayload.length > 0 ? mediaItemsPayload[0]?.size : m.fileSize),
                      blurPreview: mediaPayload?.blurPreview || (mediaItemsPayload && mediaItemsPayload.length > 0 ? mediaItemsPayload[0]?.blurPreview : m.blurPreview),
                      thumbnail: ((mediaPayload?.thumbnail || mediaPayload?.preview || mediaPayload?.blurPreview || (mediaItemsPayload && (mediaItemsPayload[0]?.thumbnail || mediaItemsPayload[0]?.preview)) || m.thumbnail) || undefined) as string | undefined,
                      preview: mediaPayload?.preview || (mediaItemsPayload && mediaItemsPayload.length > 0 ? (mediaItemsPayload[0]?.preview as any) : m.preview),
                      mediaItems: resolvedMediaItems || m.mediaItems,
                      senderId: m.senderId || effectiveSenderUuid,
                    }
                  : m
              ),
            },
          };
        });
        const currentMsgs = useChatStore.getState().messagesByChatId[targetChatId] || [];
        const target = currentMsgs.find((m) => m.id === existingMessageId);
        if (target) {
          (window as any).orbita?.storageAddMessage?.(targetChatId, existingMessageId, target).catch(() => {});
        }
      } else {
        const localMessage: Message = {
          id: `msg_${Date.now()}_${Math.random().toString(36).substr(2, 9)}`,
          senderId: effectiveSenderUuid,
          sender: myNickname,
          isOutgoing: true,
          text: text,
          time: Date.now(),
          read: true,
          status: 'sent',
          mediaType: (mediaPayload?.type as any) || (mediaItemsPayload && mediaItemsPayload.length > 0 ? (mediaItemsPayload[0]?.type as any) : undefined),
          mediaUrl: mediaPayload?.url || (mediaItemsPayload && mediaItemsPayload.length > 0 ? mediaItemsPayload[0]?.url : undefined),
          mediaName: mediaPayload?.name || (mediaItemsPayload && mediaItemsPayload.length > 0 ? mediaItemsPayload[0]?.name : undefined),
          mediaKey: mediaPayload?.key || (mediaItemsPayload && mediaItemsPayload.length > 0 ? mediaItemsPayload[0]?.key : undefined),
          mime: mediaPayload?.mime || (mediaItemsPayload && mediaItemsPayload.length > 0 ? mediaItemsPayload[0]?.mime : undefined),
          audioMetadata: mediaPayload?.audioMetadata,
          duration: mediaPayload?.duration || (mediaItemsPayload && mediaItemsPayload.length > 0 ? mediaItemsPayload[0]?.duration : undefined),
          waveform: mediaPayload?.waveform,
          width: mediaPayload?.width || (mediaItemsPayload && mediaItemsPayload.length > 0 ? mediaItemsPayload[0]?.width : undefined),
          height: mediaPayload?.height || (mediaItemsPayload && mediaItemsPayload.length > 0 ? mediaItemsPayload[0]?.height : undefined),
          fileSize: mediaPayload?.size || (mediaItemsPayload && mediaItemsPayload.length > 0 ? mediaItemsPayload[0]?.size : undefined),
          blurPreview: mediaPayload?.blurPreview || (mediaItemsPayload && mediaItemsPayload.length > 0 ? mediaItemsPayload[0]?.blurPreview : undefined),
          thumbnail: ((mediaPayload?.thumbnail || mediaPayload?.preview || mediaPayload?.blurPreview || (mediaItemsPayload && (mediaItemsPayload[0]?.thumbnail || mediaItemsPayload[0]?.preview))) || undefined) as string | undefined,
          preview: mediaPayload?.preview || (mediaItemsPayload && mediaItemsPayload.length > 0 ? (mediaItemsPayload[0]?.preview as any) : undefined),
          mediaItems: mediaItemsPayload,
          linkPreview: linkPreviewPayload,
          forwardedFrom: forwardedFromPayload,
        };
        addMessage(targetChatId, localMessage);
      }
      setInputText('');
      setReplyingTo(null);
      requestAnimationFrame(() => scrollToBottom(false));
      return;
    }

    if (targetChatId === 'system_support') {
      if (existingMessageId) {
        useChatStore.setState((state) => {
          const currentMsgs = state.messagesByChatId[targetChatId] || [];
          return {
            messagesByChatId: {
              ...state.messagesByChatId,
              [targetChatId]: currentMsgs.map((m) =>
                m.id === existingMessageId
                  ? {
                      ...m,
                      text,
                      status: 'sent' as const,
                      uploading: false,
                      mediaType: (mediaPayload?.type as any) || (mediaItemsPayload && mediaItemsPayload.length > 0 ? (mediaItemsPayload[0]?.type as any) : m.mediaType),
                      mediaUrl: mediaPayload?.url || (mediaItemsPayload && mediaItemsPayload.length > 0 ? mediaItemsPayload[0]?.url : m.mediaUrl),
                      mediaKey: mediaPayload?.key || (mediaItemsPayload && mediaItemsPayload.length > 0 ? mediaItemsPayload[0]?.key : m.mediaKey),
                      mediaName: mediaPayload?.name || (mediaItemsPayload && mediaItemsPayload.length > 0 ? mediaItemsPayload[0]?.name : m.mediaName),
                      mime: mediaPayload?.mime || (mediaItemsPayload && mediaItemsPayload.length > 0 ? mediaItemsPayload[0]?.mime : m.mime),
                      duration: mediaPayload?.duration || (mediaItemsPayload && mediaItemsPayload.length > 0 ? mediaItemsPayload[0]?.duration : m.duration),
                      waveform: mediaPayload?.waveform || m.waveform,
                      audioMetadata: mediaPayload?.audioMetadata || m.audioMetadata,
                      width: mediaPayload?.width || (mediaItemsPayload && mediaItemsPayload.length > 0 ? mediaItemsPayload[0]?.width : m.width),
                      height: mediaPayload?.height || (mediaItemsPayload && mediaItemsPayload.length > 0 ? mediaItemsPayload[0]?.height : m.height),
                      fileSize: mediaPayload?.size || (mediaItemsPayload && mediaItemsPayload.length > 0 ? mediaItemsPayload[0]?.size : m.fileSize),
                      blurPreview: mediaPayload?.blurPreview || (mediaItemsPayload && mediaItemsPayload.length > 0 ? mediaItemsPayload[0]?.blurPreview : m.blurPreview),
                      thumbnail: ((mediaPayload?.thumbnail || mediaPayload?.preview || mediaPayload?.blurPreview || (mediaItemsPayload && (mediaItemsPayload[0]?.thumbnail || mediaItemsPayload[0]?.preview)) || m.thumbnail) || undefined) as string | undefined,
                      preview: mediaPayload?.preview || (mediaItemsPayload && mediaItemsPayload.length > 0 ? (mediaItemsPayload[0]?.preview as any) : m.preview),
                      mediaItems: resolvedMediaItems || m.mediaItems,
                      senderId: m.senderId || effectiveSenderUuid,
                    }
                  : m
              ),
            },
          };
        });
        const currentMsgs = useChatStore.getState().messagesByChatId[targetChatId] || [];
        const target = currentMsgs.find((m) => m.id === existingMessageId);
        if (target) {
          (window as any).orbita?.storageAddMessage?.(targetChatId, existingMessageId, target).catch(() => {});
        }
      } else {
        const localMessage: Message = {
          id: `msg_${Date.now()}_${Math.random().toString(36).substr(2, 9)}`,
          senderId: effectiveSenderUuid,
          sender: myNickname,
          isOutgoing: true,
          text: text,
          time: Date.now(),
          read: true,
          status: 'sent',
          mediaType: (mediaPayload?.type as any) || (mediaItemsPayload && mediaItemsPayload.length > 0 ? (mediaItemsPayload[0]?.type as any) : undefined),
          mediaUrl: mediaPayload?.url || (mediaItemsPayload && mediaItemsPayload.length > 0 ? mediaItemsPayload[0]?.url : undefined),
          mediaName: mediaPayload?.name || (mediaItemsPayload && mediaItemsPayload.length > 0 ? mediaItemsPayload[0]?.name : undefined),
          mediaKey: mediaPayload?.key || (mediaItemsPayload && mediaItemsPayload.length > 0 ? mediaItemsPayload[0]?.key : undefined),
          mime: mediaPayload?.mime || (mediaItemsPayload && mediaItemsPayload.length > 0 ? mediaItemsPayload[0]?.mime : undefined),
          audioMetadata: mediaPayload?.audioMetadata,
          duration: mediaPayload?.duration || (mediaItemsPayload && mediaItemsPayload.length > 0 ? mediaItemsPayload[0]?.duration : undefined),
          waveform: mediaPayload?.waveform,
          width: mediaPayload?.width || (mediaItemsPayload && mediaItemsPayload.length > 0 ? mediaItemsPayload[0]?.width : undefined),
          height: mediaPayload?.height || (mediaItemsPayload && mediaItemsPayload.length > 0 ? mediaItemsPayload[0]?.height : undefined),
          fileSize: mediaPayload?.size || (mediaItemsPayload && mediaItemsPayload.length > 0 ? mediaItemsPayload[0]?.size : undefined),
          blurPreview: mediaPayload?.blurPreview || (mediaItemsPayload && mediaItemsPayload.length > 0 ? mediaItemsPayload[0]?.blurPreview : undefined),
          thumbnail: ((mediaPayload?.thumbnail || mediaPayload?.preview || mediaPayload?.blurPreview || (mediaItemsPayload && (mediaItemsPayload[0]?.thumbnail || mediaItemsPayload[0]?.preview))) || undefined) as string | undefined,
          preview: mediaPayload?.preview || (mediaItemsPayload && mediaItemsPayload.length > 0 ? (mediaItemsPayload[0]?.preview as any) : undefined),
          mediaItems: mediaItemsPayload,
          forwardedFrom: forwardedFromPayload,
        };
        addMessage(targetChatId, localMessage);
      }
      updateChat(targetChatId, { lastMsg: mediaPayload?.name || (mediaItemsPayload && mediaItemsPayload.length > 0 ? '[MediaGroup]' : text) || '📎' });
      setInputText('');
      setReplyingTo(null);
      requestAnimationFrame(() => scrollToBottom(false));
      const mediaSummary = mediaItemsPayload && mediaItemsPayload.length > 0
        ? mediaItemsPayload.map((f) => `[${f.type}] ${f.name} (${f.url})`).join('\n')
        : mediaPayload ? `[${mediaPayload.type}] ${mediaPayload.name || ''} (${mediaPayload.url})` : '';
      const fullText = text ? (mediaSummary ? `${text}\n\n${mediaSummary}` : text) : mediaSummary;
      supportService.handleUserMessage(fullText, t, mediaPayload?.url || mediaItemsPayload?.[0]?.url, mediaPayload?.type || mediaItemsPayload?.[0]?.type);
      return;
    }

    const chat = useChatStore.getState().chats.find((c) => c.id === targetChatId || c.id === baseTargetId) || targetChat;

    const pusher = getPusher();
    if (!chat) return;

    const messageId = existingMessageId || `msg_${Date.now()}_${Math.random().toString(36).substr(2, 9)}`;
    const networkAudioMetadata = mediaPayload?.audioMetadata ? {
      title: mediaPayload.audioMetadata.title,
      artist: mediaPayload.audioMetadata.artist,
      duration: mediaPayload.audioMetadata.duration,
      size: mediaPayload.audioMetadata.size,
    } : null;

    const isVisualMedia = mediaPayload ? (mediaPayload.type === 'photo' || mediaPayload.type === 'video' || mediaPayload.type === 'video_note') : false;
    const localMessage: Message = {
      id: messageId,
      senderId: effectiveSenderUuid,
      sender: myNickname,
      isOutgoing: true,
      text: text,
      time: Date.now(),
      read: false,
      status: targetChatId === 'notes' ? 'sent' : 'sending',
      mediaType: (mediaPayload?.type as any) || (mediaItemsPayload && mediaItemsPayload.length > 0 ? (mediaItemsPayload[0]?.type as any) : undefined),
      mediaUrl: mediaPayload?.url || (mediaItemsPayload && mediaItemsPayload.length > 0 ? mediaItemsPayload[0]?.url : undefined),
      mediaName: mediaPayload?.name || (mediaItemsPayload && mediaItemsPayload.length > 0 ? mediaItemsPayload[0]?.name : undefined),
      mediaKey: mediaPayload?.key || (mediaItemsPayload && mediaItemsPayload.length > 0 ? mediaItemsPayload[0]?.key : undefined),
      mime: mediaPayload?.mime || (mediaItemsPayload && mediaItemsPayload.length > 0 ? mediaItemsPayload[0]?.mime : undefined),
      audioMetadata: mediaPayload?.audioMetadata,
      duration: mediaPayload?.duration || (mediaItemsPayload && mediaItemsPayload.length > 0 ? mediaItemsPayload[0]?.duration : undefined),
      waveform: mediaPayload?.waveform,
      width: mediaPayload?.width || (mediaItemsPayload && mediaItemsPayload.length > 0 ? mediaItemsPayload[0]?.width : undefined),
      height: mediaPayload?.height || (mediaItemsPayload && mediaItemsPayload.length > 0 ? mediaItemsPayload[0]?.height : undefined),
      fileSize: mediaPayload?.size || (mediaItemsPayload && mediaItemsPayload.length > 0 ? mediaItemsPayload[0]?.size : undefined),
      blurPreview: isVisualMedia ? (mediaPayload?.blurPreview || (mediaItemsPayload && mediaItemsPayload[0]?.blurPreview) || undefined) : undefined,
      thumbnail: isVisualMedia ? (((mediaPayload?.thumbnail || mediaPayload?.preview || mediaPayload?.blurPreview || (mediaItemsPayload && (mediaItemsPayload[0]?.thumbnail || mediaItemsPayload[0]?.preview))) || undefined) as string | undefined) : undefined,
      preview: isVisualMedia ? (mediaPayload?.preview || (mediaItemsPayload && mediaItemsPayload[0]?.preview) || undefined) : undefined,
      mediaItems: mediaItemsPayload,
      linkPreview: linkPreviewPayload,
      forwardedFrom: forwardedFromPayload,
    };

    const effectiveChatKey = targetChatId;

    if (existingMessageId) {
      useChatStore.setState((state) => {
        const currentMsgs = state.messagesByChatId[effectiveChatKey] || [];
        const updated = currentMsgs.map((m) =>
          m.id === messageId
            ? {
                ...m,
                text,
                status: (targetChatId === 'notes' ? 'sent' : 'sending') as Message['status'],
                uploading: false,
                mediaType: (mediaPayload?.type as any) || (mediaItemsPayload && mediaItemsPayload.length > 0 ? (mediaItemsPayload[0]?.type as any) : m.mediaType),
                mediaUrl: mediaPayload?.url || (mediaItemsPayload && mediaItemsPayload.length > 0 ? mediaItemsPayload[0]?.url : m.mediaUrl),
                mediaKey: mediaPayload?.key || (mediaItemsPayload && mediaItemsPayload.length > 0 ? mediaItemsPayload[0]?.key : m.mediaKey),
                mediaName: mediaPayload?.name || (mediaItemsPayload && mediaItemsPayload.length > 0 ? mediaItemsPayload[0]?.name : m.mediaName),
                mime: mediaPayload?.mime || (mediaItemsPayload && mediaItemsPayload.length > 0 ? mediaItemsPayload[0]?.mime : m.mime),
                duration: mediaPayload?.duration || (mediaItemsPayload && mediaItemsPayload.length > 0 ? mediaItemsPayload[0]?.duration : m.duration),
                waveform: mediaPayload?.waveform || m.waveform,
                audioMetadata: mediaPayload?.audioMetadata || m.audioMetadata,
                width: mediaPayload?.width || (mediaItemsPayload && mediaItemsPayload.length > 0 ? mediaItemsPayload[0]?.width : m.width),
                height: mediaPayload?.height || (mediaItemsPayload && mediaItemsPayload.length > 0 ? mediaItemsPayload[0]?.height : m.height),
                fileSize: mediaPayload?.size || (mediaItemsPayload && mediaItemsPayload.length > 0 ? mediaItemsPayload[0]?.size : m.fileSize),
                blurPreview: isVisualMedia ? (mediaPayload?.blurPreview || (mediaItemsPayload && mediaItemsPayload[0]?.blurPreview) || m.blurPreview) : m.blurPreview,
                thumbnail: isVisualMedia ? (((mediaPayload?.thumbnail || mediaPayload?.preview || mediaPayload?.blurPreview || (mediaItemsPayload && (mediaItemsPayload[0]?.thumbnail || mediaItemsPayload[0]?.preview)) || m.thumbnail) || undefined) as string | undefined) : m.thumbnail,
                preview: isVisualMedia ? (mediaPayload?.preview || (mediaItemsPayload && mediaItemsPayload[0]?.preview) || m.preview) : m.preview,
                mediaItems: resolvedMediaItems || m.mediaItems,
                senderId: m.senderId || effectiveSenderUuid,
              }
            : m
        );
        const target = updated.find((m) => m.id === messageId);
        if (target) {
          (window as any).orbita?.storageAddMessage?.(effectiveChatKey, messageId, target).catch(() => {});
          if (effectiveChatKey !== targetChatId) {
            (window as any).orbita?.storageAddMessage?.(targetChatId, messageId, target).catch(() => {});
          }
        }
        return {
          messagesByChatId: {
            ...state.messagesByChatId,
            [effectiveChatKey]: updated,
            ...(effectiveChatKey !== targetChatId ? { [targetChatId]: updated } : {}),
          },
        };
      });
    } else {
      addMessage(effectiveChatKey, localMessage);
      if (effectiveChatKey !== targetChatId) {
        addMessage(targetChatId, { ...localMessage, chatId: targetChatId });
      }
    }

    sendQueueRef.current = sendQueueRef.current.then(async () => {
      try {
        const isVisual = mediaPayload ? (mediaPayload.type === 'photo' || mediaPayload.type === 'video') : false;
        const sanitizePreview = (val?: string | null) => {
          if (!val) return null;
          if (val.startsWith('data:') && val.length > 4096) return null;
          return val;
        };

        const safeBlurPreview = isVisual ? sanitizePreview(mediaPayload?.blurPreview) : null;
        const safeThumbnail = isVisual ? (sanitizePreview(mediaPayload?.thumbnail) || safeBlurPreview) : null;

        const sanitizedMediaItems = mediaItemsPayload && mediaItemsPayload.length > 0 ? mediaItemsPayload.map((f) => {
          const isFVisual = f.type === 'photo' || f.type === 'video' || (f.type as any) === 'video_note';
          const fBlur = isFVisual ? sanitizePreview(f.blurPreview) : undefined;
          const fThumb = isFVisual ? (sanitizePreview(f.thumbnail) || fBlur) : undefined;
          return {
            type: f.type,
            url: f.url,
            name: f.name,
            mime: f.mime,
            size: f.size,
            key: f.key,
            width: f.width,
            height: f.height,
            duration: f.duration,
            blurPreview: fBlur || undefined,
            thumbnail: fThumb || undefined,
            senderId: f.senderId || effectiveSenderUuid,
            audioMetadata: f.audioMetadata ? {
              title: f.audioMetadata.title,
              artist: f.audioMetadata.artist,
              duration: f.audioMetadata.duration,
              size: f.audioMetadata.size,
            } : undefined,
          };
        }) : null;

        const messageData = {
          id: messageId,
          senderId: effectiveSenderUuid,
          sender: myNickname,
          avatarUrl: myAvatarUrl || null,
          text,
          time: localMessage.time || Date.now(),
          mediaType: mediaPayload?.type || (sanitizedMediaItems && sanitizedMediaItems.length > 0 ? sanitizedMediaItems[0]?.type : null),
          mediaUrl: mediaPayload?.url || (sanitizedMediaItems && sanitizedMediaItems.length > 0 ? sanitizedMediaItems[0]?.url : null),
          mediaName: mediaPayload?.name || (sanitizedMediaItems && sanitizedMediaItems.length > 0 ? sanitizedMediaItems[0]?.name : null),
          mediaKey: mediaPayload?.key || (mediaPayload as any)?.mediaKey || (sanitizedMediaItems && sanitizedMediaItems.length > 0 ? (sanitizedMediaItems[0]?.key || (sanitizedMediaItems[0] as any)?.mediaKey) : null),
          mime: mediaPayload?.mime || (sanitizedMediaItems && sanitizedMediaItems.length > 0 ? sanitizedMediaItems[0]?.mime : null),
          audioMetadata: networkAudioMetadata,
          duration: mediaPayload?.duration || (sanitizedMediaItems && sanitizedMediaItems.length > 0 ? sanitizedMediaItems[0]?.duration : null),
          waveform: mediaPayload?.waveform || null,
          width: mediaPayload?.width || (sanitizedMediaItems && sanitizedMediaItems.length > 0 ? sanitizedMediaItems[0]?.width : null),
          height: mediaPayload?.height || (sanitizedMediaItems && sanitizedMediaItems.length > 0 ? sanitizedMediaItems[0]?.height : null),
          fileSize: mediaPayload?.size || (sanitizedMediaItems && sanitizedMediaItems.length > 0 ? sanitizedMediaItems[0]?.size : null),
          blurPreview: safeBlurPreview,
          thumbnail: safeThumbnail,
          mediaItems: sanitizedMediaItems,
          linkPreview: linkPreviewPayload || null,
          forwardedFrom: forwardedFromPayload || null,
        };

        let freshChat = useChatStore.getState().chats.find(c => c.id === targetChatId);
        if (freshChat?.type === 'group') {
          const replyMatch = typeof messageData.text === 'string'
            ? messageData.text.match(/^↩\s*\[id:([^:\]]+)/)
            : null;
          const resolvedReplyToId = replyMatch?.[1]?.trim() || undefined;
          await groupService.sendEncryptedMessage(
            targetChatId,
            {
              v: 'gm1',
              text: messageData.text,
              sender: myNickname,
              senderCode: myCode,
              senderId: effectiveSenderUuid,
              senderAvatarUrl: myAvatarUrl || null,
              mediaType: messageData.mediaType as any,
              mediaUrl: messageData.mediaUrl || undefined,
              mediaName: messageData.mediaName || undefined,
              mediaKey: messageData.mediaKey || undefined,
              mime: messageData.mime || undefined,
              fileSize: messageData.fileSize || undefined,
              mediaItems: (messageData.mediaItems || undefined) as any,
              audioMetadata: (messageData.audioMetadata || undefined) as any,
              thumbnail: messageData.thumbnail || undefined,
              blurPreview: messageData.blurPreview || undefined,
              duration: messageData.duration || undefined,
              waveform: messageData.waveform || undefined,
              width: messageData.width || undefined,
              height: messageData.height || undefined,
              linkPreview: messageData.linkPreview || undefined,
              forwardedFrom: messageData.forwardedFrom || undefined,
            },
            messageId,
            'chat',
            resolvedReplyToId,
            () => {
              useChatStore.getState().updateMessageStatus(targetChatId, messageId, 'sent');
              networkManager.removeOutboxItem(messageId).catch(() => {});
            }
          );
          useChatStore.getState().updateMessageStatus(targetChatId, messageId, 'sent');
          networkManager.removeOutboxItem(messageId).catch(() => {});
          return;
        }
        let x3dhInitPayload: any = undefined;

        if (freshChat?.isDraft) {
          const friendCode = freshChat.peerCode || targetChat?.peerCode;
          let myKeys = generateKeyPair();
          let sharedSecret = myKeys.privateKey;
          let ratchetState = undefined;
          let x3dhData: any = undefined;

          if (friendCode) {
            const bundle = await aivenRelayService.fetchPreKeyBundle(friendCode);
            const myAuth = useAuthStore.getState();
            if (bundle && myAuth.identityKeyPair) {
              const { x3dhInitiator } = await import('../../../lib/x3dh');
              try {
                const sk = await x3dhInitiator(
                  myAuth.identityKeyPair,
                  myKeys,
                  bundle.identityKey,
                  bundle.signedPreKey,
                  bundle.identitySigningKey || '',
                  bundle.preKeySignature,
                  bundle.oneTimePreKey?.publicKey
                );
                const { deriveRootKey } = await import('../../../lib/crypto');
                const rootKey = deriveRootKey(sk);
                const ratchet = DoubleRatchet.initSymmetric(rootKey, myKeys.privateKey, myKeys.publicKey, bundle.signedPreKey);
                
                sharedSecret = sk;
                ratchetState = ratchet.getState();
                x3dhData = {
                  isX3DH: true,
                  identityKey: myAuth.identityKeyPair.publicKey,
                  usedPreKey: bundle.signedPreKey,
                  usedOneTimePreKey: bundle.oneTimePreKey?.publicKey,
                };
                x3dhInitPayload = {
                  k: myKeys.publicKey,
                  senderCode: myCode,
                  senderNickname: myNickname,
                  avatarUrl: myAvatarUrl || null,
                  ...x3dhData,
                };
              } catch (err) {
                console.error('[X3DH] Fallback to legacy handshake:', err);
              }
            }
          }

          const myUsername = useAuthStore.getState().username;
          const myBio = useAuthStore.getState().bio;
          const myBirthday = useAuthStore.getState().birthday;
          const myBannerUrl = useAuthStore.getState().bannerUrl;
          const myNumericId = useAuthStore.getState().numericId;
          const reqPayload: any = {
            senderNickname: myNickname,
            senderCode: myCode,
            publicKey: myKeys.publicKey,
            avatarUrl: myAvatarUrl,
            bannerUrl: myBannerUrl,
            chatId: targetChatId,
            numericId: myNumericId,
            username: myUsername,
            bio: myBio,
            birthday: myBirthday,
            ...x3dhData,
          };

          updateChat(targetChatId, {
            isDraft: false,
            sharedSecret: sharedSecret,
            ratchetState: ratchetState,
            isChatInitiator: true,
            lastMsg: x3dhData ? 'E2EE_SECURE_CHANNEL_READY' : '',
          });
          freshChat = {
            ...freshChat,
            isDraft: false,
            sharedSecret: sharedSecret,
            ratchetState: ratchetState,
            isChatInitiator: true,
          };

          if (friendCode) {
            const allHandshakeTargets = new Set<string>([friendCode]);
            if (freshChat.numericId) allHandshakeTargets.add(freshChat.numericId);
            if (freshChat.username) allHandshakeTargets.add(freshChat.username);

            for (const target of allHandshakeTargets) {
              try {
                const chanName = `private-handshake-${target}`;
                const chan = pusher.channel(chanName) || pusher.subscribe(chanName);
                const doSend = () => {
                  try {
                    chan.trigger('client-request-identity', reqPayload);
                  } catch {}
                  chan.unbind('pusher:subscription_succeeded', doSend);
                  setTimeout(() => {
                    try { pusher.unsubscribe(chanName); } catch {}
                  }, 5000);
                };
                if (chan.subscribed) doSend();
                else chan.bind('pusher:subscription_succeeded', doSend);
              } catch {}
              ablyService.sendHandshakeRequest(target, reqPayload).catch(() => {});
              const offlinePubKey = x3dhData
                ? JSON.stringify({ k: myKeys.publicKey, x3dh: x3dhData })
                : myKeys.publicKey;
              aivenRelayService.sendOfflineHandshake(
                targetChatId,
                target,
                myNickname,
                offlinePubKey,
                myAvatarUrl || null,
                myCode
              ).catch(() => {});
            }
          }
        }

        if (!freshChat?.ratchetState) {
          const recipientTargets = Array.from(new Set([
            targetChat?.peerCode,
            freshChat?.peerCode,
            targetChat?.originalPeerCode,
            freshChat?.originalPeerCode,
            targetChat?.numericId,
            freshChat?.numericId,
            targetChat?.username,
            freshChat?.username,
            targetChat?.name && targetChat.name !== 'Unknown' && targetChat.name !== myNickname ? targetChat.name : undefined,
            freshChat?.name && freshChat.name !== 'Unknown' && freshChat.name !== myNickname ? freshChat.name : undefined,
          ].filter((t): t is string => Boolean(t && t !== myCode && t !== myUserId))));
          if (targetChat?.type === 'private' || freshChat?.type === 'private') {
            const currentMsgs = useChatStore.getState().messagesByChatId[targetChatId] || [];
            const targetIdx = currentMsgs.findIndex((m) => m.id === messageId);
            const preHandshakeIndex = targetIdx >= 0 ? targetIdx : currentMsgs.length;
            const plaintext = JSON.stringify(messageData);

            const primaryTarget = freshChat?.peerCode || targetChat?.peerCode || freshChat?.originalPeerCode || targetChat?.originalPeerCode;
            const targetsForOffline = primaryTarget ? [primaryTarget] : recipientTargets.slice(0, 1);

            Promise.allSettled(
              targetsForOffline.map((recipientId) =>
                aivenRelayService.sendOfflineMessage(
                  targetChatId,
                  myCode || myUserId || myNickname,
                  recipientId,
                  plaintext,
                  preHandshakeIndex,
                  'PRE_HANDSHAKE',
                  messageId,
                )
              )
            ).catch(() => {});

            const firstPreItem = sanitizedMediaItems?.[0];
            const preHandshakePayload = {
              mediaType: mediaPayload?.type || firstPreItem?.type || null,
              mediaUrl: mediaPayload?.url || firstPreItem?.url || null,
              mediaName: mediaPayload?.name || firstPreItem?.name || null,
              mediaKey: mediaPayload?.key || firstPreItem?.key || (mediaPayload as any)?.mediaKey || null,
              mime: mediaPayload?.mime || firstPreItem?.mime || null,
              width: mediaPayload?.width || firstPreItem?.width || null,
              height: mediaPayload?.height || firstPreItem?.height || null,
              duration: mediaPayload?.duration || firstPreItem?.duration || null,
              waveform: mediaPayload?.waveform || null,
              ...(sanitizedMediaItems && sanitizedMediaItems.length > 0 ? { mediaItems: sanitizedMediaItems } : {}),
              sender: myNickname,
              avatarUrl: myAvatarUrl || null,
              senderCode: myCode,
              senderId: effectiveSenderUuid,
              senderUserId: effectiveSenderUuid,
              ciphertext: plaintext,
              type: 'message',
              index: preHandshakeIndex,
              dhPublicKey: 'PRE_HANDSHAKE',
              messageId,
              chatId: targetChatId,
            };

            p2pDataService.send(targetChatId, preHandshakePayload);
            ablyService.sendMessage(targetChatId, preHandshakePayload).catch(() => {});

            try {
              const channel = pusher.channel(`private-chat-${targetChatId}`) || pusher.subscribe(`private-chat-${targetChatId}`);
              const doSendPusher = () => {
                try {
                  const jsonStr = JSON.stringify(preHandshakePayload);
                  if (jsonStr.length < 9800) {
                    channel.trigger('client-message', preHandshakePayload);
                  } else {
                    const { mediaItems: _, ...compactPayload } = preHandshakePayload;
                    channel.trigger('client-message', compactPayload);
                  }
                } catch {}
              };
              if (channel.subscribed) doSendPusher(); else channel.bind('pusher:subscription_succeeded', doSendPusher);
            } catch {}

            for (const recipientId of recipientTargets) {
              try {
                const chanName = `private-handshake-${recipientId}`;
                const hsChannel = pusher.channel(chanName) || pusher.subscribe(chanName);
                const doSendDirect = () => {
                  try {
                    const jsonStr = JSON.stringify(preHandshakePayload);
                    if (jsonStr.length < 9800) {
                      hsChannel.trigger('client-message', preHandshakePayload);
                    } else {
                      const { mediaItems: _, ...compactPayload } = preHandshakePayload;
                      hsChannel.trigger('client-message', compactPayload);
                    }
                  } catch {}
                };
                if (hsChannel.subscribed) doSendDirect();
                else hsChannel.bind('pusher:subscription_succeeded', doSendDirect);
              } catch {}
              try {
                ablyService.sendMessage(recipientId, preHandshakePayload).catch(() => {});
              } catch {}
            }

            useChatStore.getState().updateMessageStatus(targetChatId, messageId, 'sent');
            networkManager.removeOutboxItem(messageId).catch(() => {});
          }
          return;
        }

        const ratchet = DoubleRatchet.fromState(freshChat.ratchetState);

        if (!ratchet.canSend()) {
          return;
        }

        const plaintext = JSON.stringify(messageData);
        const { ciphertext, index, dhPublicKey, prevChainCount } = await ratchet.encryptAsync(plaintext);

        updateChat(targetChatId, { ratchetState: ratchet.getState() });

        const firstRatchetItem = sanitizedMediaItems?.[0];
        const payload: any = {
          mediaType: mediaPayload?.type || firstRatchetItem?.type || null,
          mediaUrl: mediaPayload?.url || firstRatchetItem?.url || null,
          mediaName: mediaPayload?.name || firstRatchetItem?.name || null,
          mediaKey: mediaPayload?.key || firstRatchetItem?.key || (mediaPayload as any)?.mediaKey || null,
          mime: mediaPayload?.mime || firstRatchetItem?.mime || null,
          width: mediaPayload?.width || firstRatchetItem?.width || null,
          height: mediaPayload?.height || firstRatchetItem?.height || null,
          duration: mediaPayload?.duration || firstRatchetItem?.duration || null,
          waveform: mediaPayload?.waveform || null,
          ...(sanitizedMediaItems && sanitizedMediaItems.length > 0 ? { mediaItems: sanitizedMediaItems } : {}),
          ...(x3dhInitPayload ? { x3dhInit: x3dhInitPayload } : {}),
          sender: myNickname,
          avatarUrl: myAvatarUrl || null,
          senderCode: myCode,
          senderId: effectiveSenderUuid,
          senderUserId: effectiveSenderUuid,
          ciphertext,
          type: 'message',
          index,
          dhPublicKey,
          prevChainCount,
          messageId,
          chatId: targetChatId,
        };

        const recipientTargets = Array.from(new Set([
          freshChat?.peerCode,
          targetChat?.peerCode,
          freshChat?.originalPeerCode,
          targetChat?.originalPeerCode,
          freshChat?.numericId,
          targetChat?.numericId,
          freshChat?.username,
          targetChat?.username,
          freshChat?.name && freshChat.name !== 'Unknown' && freshChat.name !== myNickname ? freshChat.name : undefined,
          targetChat?.name && targetChat.name !== 'Unknown' && targetChat.name !== myNickname ? targetChat.name : undefined,
        ].filter((t): t is string => Boolean(t && t !== myCode && t !== myUserId))));

        const primaryTarget = freshChat?.peerCode || targetChat?.peerCode || freshChat?.originalPeerCode || targetChat?.originalPeerCode;
        const targetsForOffline = primaryTarget ? [primaryTarget] : recipientTargets.slice(0, 1);

        if (p2pDataService.isP2pReady(targetChatId)) {
          const p2pAcked = await p2pDataService.sendWithAck(targetChatId, payload, 850);
          if (p2pAcked) {
            useChatStore.getState().updateMessageStatus(targetChatId, messageId, 'sent');
            networkManager.removeOutboxItem(messageId).catch(() => {});
            return;
          }
        } else if (freshChat?.type === 'private' || targetChat?.type === 'private') {
          p2pDataService.initiate(targetChatId).catch(() => {});
        }

        ablyService.sendMessage(targetChatId, payload).catch(() => {});

        try {
          const channel = pusher.channel(`private-chat-${targetChatId}`) || pusher.subscribe(`private-chat-${targetChatId}`);
          const doSendPusher = () => {
            try {
              const jsonStr = JSON.stringify(payload);
              if (jsonStr.length < 9800) {
                channel.trigger('client-message', payload);
              } else {
                const { mediaItems: _, ...compactPayload } = payload;
                channel.trigger('client-message', compactPayload);
              }
            } catch {}
          };
          if (channel.subscribed) doSendPusher(); else channel.bind('pusher:subscription_succeeded', doSendPusher);
        } catch {}

        const directTargets = primaryTarget ? [primaryTarget] : recipientTargets.slice(0, 2);
        for (const recipientId of directTargets) {
          try {
            const chanName = `private-handshake-${recipientId}`;
            const hsChannel = pusher.channel(chanName) || pusher.subscribe(chanName);
            const doSendDirect = () => {
              try {
                const jsonStr = JSON.stringify(payload);
                if (jsonStr.length < 9800) {
                  hsChannel.trigger('client-message', payload);
                } else {
                  const { mediaItems: _, ...compactPayload } = payload;
                  hsChannel.trigger('client-message', compactPayload);
                }
              } catch {}
            };
            if (hsChannel.subscribed) doSendDirect();
            else hsChannel.bind('pusher:subscription_succeeded', doSendDirect);
          } catch {}
          try {
            ablyService.sendMessage(recipientId, payload).catch(() => {});
          } catch {}
        }

        if (freshChat?.type === 'private' || targetChat?.type === 'private') {
          Promise.allSettled(
            targetsForOffline.map((recipientId) =>
              aivenRelayService.sendOfflineMessage(
                targetChatId,
                myCode || myUserId || myNickname,
                recipientId,
                ciphertext,
                index,
                dhPublicKey,
                messageId,
                prevChainCount
              )
            )
          ).catch(() => {});
        }

        useChatStore.getState().updateMessageStatus(targetChatId, messageId, 'sent');
        networkManager.removeOutboxItem(messageId).catch(() => {});
      } catch (err) {
        useChatStore.getState().updateMessageStatus(targetChatId, messageId, 'failed');
      }
    }).catch(() => {});
  };

  const sendForwardedMessagesToChat = useCallback(async (targetChatId: string, fwdMsgs: Message[]) => {
    const isAnon = useChatStore.getState().anonymousForwardingEnabled;
    const targetChatObj = useChatStore.getState().chats.find((c) => c.id === targetChatId) || null;
    const granteeTargets: string[] = targetChatId === 'notes'
      ? []
      : targetChatObj?.type === 'group'
      ? (targetChatObj.members || []).map((m) => m.userCode).filter((x): x is string => Boolean(x))
      : [targetChatObj?.peerCode, targetChatObj?.originalPeerCode, targetChatObj?.numericId, targetChatId].filter((x): x is string => Boolean(x));

    for (const msg of fwdMsgs) {
      const sourceMsgId = msg.forwardedFrom?.sourceMessageId || msg.id || `msg_${msg.time}_${Math.random().toString(36).slice(2, 7)}`;
      const sourceChat = msg.forwardedFrom?.sourceChatId || msg.chatId || activeChatId || undefined;
      const forwardRefId = msg.forwardedFrom?.forwardRefId || `fwd_${sourceMsgId}`;

      if (targetChatId && targetChatId !== 'notes' && granteeTargets.length > 0) {
        const forwardUrls: Array<{ refId: string; url: string | null; key: string | null }> = [];
        if (msg.mediaUrl) {
          forwardUrls.push({ refId: forwardRefId, url: msg.mediaUrl, key: msg.mediaKey || null });
        }
        if (Array.isArray(msg.mediaItems) && msg.mediaItems.length > 0) {
          msg.mediaItems.forEach((mi, idx) => {
            if (mi?.url && mi.url !== msg.mediaUrl) {
              forwardUrls.push({ refId: `${forwardRefId}_item_${idx}`, url: mi.url, key: mi.key || msg.mediaKey || null });
            }
          });
        }
        if (forwardUrls.length === 0) {
          forwardUrls.push({ refId: forwardRefId, url: null, key: null });
        }
        for (const entry of forwardUrls) {
          aivenRelayService.grantForwardedMessageAccess({
            refId: entry.refId,
            sourceChatId: isAnon ? 'anonymous' : sourceChat,
            sourceMessageId: sourceMsgId,
            creatorCode: myCode || myUserId || myNickname,
            granteeCodes: granteeTargets,
            isAnonymous: isAnon,
            mediaUrl: entry.url,
            mediaKey: entry.key,
          }).catch(() => {});
        }
      }

      const forwardedFrom = isAnon
        ? {
            isAnonymous: true,
            isIdHidden: true,
            sourceMessageId: sourceMsgId,
            forwardRefId,
            time: msg.time,
          }
        : {
            isAnonymous: false,
            isIdHidden: false,
            sender: msg.sender,
            senderId: msg.senderId,
            senderAvatarUrl: msg.forwardedFrom?.senderAvatarUrl || null,
            sourceMessageId: sourceMsgId,
            forwardRefId,
            chatId: sourceChat,
            time: msg.time,
          };

      const mediaPayload = msg.mediaUrl ? {
        type: msg.mediaType || 'photo',
        url: msg.mediaUrl,
        key: msg.mediaKey,
        name: msg.mediaName,
        mime: msg.mime,
        audioMetadata: msg.audioMetadata,
        duration: msg.duration,
        waveform: msg.waveform,
        size: msg.fileSize,
        width: msg.width,
        height: msg.height,
        thumbnail: msg.thumbnail,
        blurPreview: msg.blurPreview,
      } : undefined;

      await triggerMessage(
        msg.text || '',
        mediaPayload,
        msg.linkPreview,
        undefined,
        msg.mediaItems,
        forwardedFrom,
        targetChatId
      );
    }
  }, [activeChatId, myCode, myUserId, myNickname, triggerMessage]);

  const forwardMessagesToChats = useCallback(async (targetChatIds: string[], msgsToFwd: Message[], comment?: string) => {
    if (!targetChatIds.length || !msgsToFwd.length) return;
    const cleanComment = comment?.trim() || '';
    for (const targetChatId of targetChatIds) {
      await sendForwardedMessagesToChat(targetChatId, msgsToFwd);
      if (cleanComment) {
        await triggerMessage(cleanComment, undefined, undefined, undefined, undefined, undefined, targetChatId);
      }
    }
  }, [sendForwardedMessagesToChat, triggerMessage]);

  const handleSendMessage = useCallback(async (overrideText?: string, linkPreview?: LinkPreviewData) => {
    const textToSend = (typeof overrideText === 'string' ? overrideText : inputText).trim();
    const pendingFwd = useChatStore.getState().pendingForwardMessages;
    if (!textToSend && (!pendingFwd || pendingFwd.length === 0)) return;

    if (draftDebounceTimerRef.current) {
      clearTimeout(draftDebounceTimerRef.current);
      draftDebounceTimerRef.current = null;
    }
    const currentId = activeChatId || useChatStore.getState().activeChatId;
    if (currentId) {
      useChatStore.getState().clearDraft(currentId);
    }
    setInputText('');
    stopTyping();

    if (pendingFwd && pendingFwd.length > 0 && currentId) {
      useChatStore.getState().setPendingForwardMessages(null);
      await sendForwardedMessagesToChat(currentId, pendingFwd);
    }

    if (textToSend) {
      if (replyingTo) {
        const cleanText = buildReplyQuoteText(replyingTo);
        const idTag = replyingTo.senderId ? `[id:${replyingTo.id || ''}:${replyingTo.senderId}] ` : (replyingTo.id ? `[id:${replyingTo.id}] ` : '');
        await triggerMessage(`↩ ${idTag}${replyingTo.sender}: ${truncateText(cleanText, 200)}, ${formatTime(replyingTo.time)}\n${textToSend}`, undefined, linkPreview);
      } else {
        await triggerMessage(textToSend, undefined, linkPreview);
      }
    }
    setReplyingTo(null);
    inputRef.current?.focus();

    atBottomRef.current = true;
    setShowScrollDown(false);

    scrollToBottom(false);
    requestAnimationFrame(() => {
      scrollToBottom(false);
    });
  }, [inputText, activeChatId, stopTyping, replyingTo, triggerMessage, scrollToBottom]);

  const handleSendAsTxt = async (_caption: string) => {
    if (!activeChatId || !inputText.trim()) return;
    const textContent = inputText.trim();

    try {
      const base64Content = btoa(unescape(encodeURIComponent(textContent)));
      const tempPath = await window.orbita?.writeTempFile(base64Content);
      if (!tempPath) return;

      const sizeMb = new Blob([textContent]).size / (1024 * 1024);

      const txtFile: AttachedFile = {
        filePath: tempPath,
        preview: null,
        name: 'message.txt',
        sizeMb,
        fileType: 'document',
        uploadedMb: 0,
        uploading: false,
        error: null,
        uploadedUrl: null,
      };

      if (draftDebounceTimerRef.current) {
        clearTimeout(draftDebounceTimerRef.current);
        draftDebounceTimerRef.current = null;
      }
      if (activeChatId) useChatStore.getState().clearDraft(activeChatId);
      setAttachedFiles([txtFile]);
      setIsAttachmentModalOpen(true);
      setInputText('');
    } catch (err) {
      console.error('Failed to create txt file:', err);
    }
  };

  const handleRetryMessage = useCallback(async (indexOrId: number | string) => {
    if (!activeChatId) return;
    const msgs = useChatStore.getState().messagesByChatId[activeChatId] || [];
    const targetMsg = typeof indexOrId === 'string'
      ? msgs.find((m) => m.id === indexOrId)
      : (typeof indexOrId === 'number' && indexOrId >= 0 ? msgs[indexOrId] : null);

    if (!targetMsg || !targetMsg.id) return;

    useChatStore.getState().updateMessageStatus(activeChatId, targetMsg.id, 'sending');

    let finalMediaUrl = targetMsg.mediaUrl;
    let finalMediaKey = targetMsg.mediaKey;
    const isLocalMedia = Boolean(targetMsg.mediaUrl && !targetMsg.mediaUrl.startsWith('http://') && !targetMsg.mediaUrl.startsWith('https://'));
    const localPath = (targetMsg as any).localFilePath || (isLocalMedia ? targetMsg.mediaUrl : null);

    if (isLocalMedia && localPath && typeof window !== 'undefined' && window.orbita?.uploadMedia) {
      try {
        let fileBytes: ArrayBuffer | null = null;
        if (window.orbita?.rustReadFileFast) {
          const bin = await window.orbita.rustReadFileFast(localPath);
          if (bin) fileBytes = (bin.buffer as ArrayBuffer).slice(bin.byteOffset, bin.byteOffset + bin.byteLength);
        }
        if (!fileBytes && (window.orbita as any)?.readFileAsArrayBuffer) {
          fileBytes = await (window.orbita as any).readFileAsArrayBuffer(localPath);
        }
        if (fileBytes) {
          finalMediaKey = generateEphemeralKey();
          const encryptedBlob = await encryptFile(fileBytes, finalMediaKey || '');
          const encryptedAb = await encryptedBlob.arrayBuffer();
          const tempPath = await window.orbita?.writeTempFile(new Uint8Array(encryptedAb), undefined);
          if (tempPath) {
            const publicId = `orbita_${Date.now()}_${Math.random().toString(36).substr(2, 6)}`;
            const result = await window.orbita?.uploadMedia(tempPath, publicId);
            window.orbita?.deleteTempFile?.(tempPath);
            if (result && result.success && result.secure_url) {
              finalMediaUrl = result.secure_url;
              const localBlob = new Blob([fileBytes], { type: targetMsg.mime || 'application/octet-stream' });
              mediaManager.setDirectDecryptedMedia(result.secure_url, finalMediaKey, localBlob, targetMsg.mime || 'application/octet-stream', activeChatId);
            } else {
              useChatStore.getState().updateMessageStatus(activeChatId, targetMsg.id, 'error');
              return;
            }
          }
        }
      } catch {
        useChatStore.getState().updateMessageStatus(activeChatId, targetMsg.id, 'error');
        return;
      }
    }

    const mediaPayload = finalMediaUrl ? {
      type: targetMsg.mediaType || 'photo',
      url: finalMediaUrl,
      key: finalMediaKey,
      name: targetMsg.mediaName,
      mime: targetMsg.mime,
      audioMetadata: targetMsg.audioMetadata,
      duration: targetMsg.duration,
      waveform: targetMsg.waveform,
      size: targetMsg.fileSize,
      width: targetMsg.width,
      height: targetMsg.height,
      thumbnail: targetMsg.thumbnail,
      blurPreview: targetMsg.blurPreview,
    } : undefined;

    await triggerMessage(
      targetMsg.text || '',
      mediaPayload,
      targetMsg.linkPreview,
      targetMsg.id,
      targetMsg.mediaItems
    );
  }, [activeChatId, triggerMessage]);

  return {
    triggerMessage,
    handleSendMessage,
    forwardMessagesToChats,
    handleSendAsTxt,
    handleRetryMessage,
  };
};
