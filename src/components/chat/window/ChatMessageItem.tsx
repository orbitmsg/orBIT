import React, { useCallback, useMemo } from 'react';
import { WebACheckIcon } from '../../common/WebAIcons';
import { FileMessageIcon } from '../FileMessageIcon';
import { useTranslation } from 'react-i18next';
import { useChatStore, type Message, type MediaItem, isMessageOutgoing } from '../../../store/useChatStore';
import { mediaManager } from '../../../services/mediaManager';
import { getOrbitaMediaUrl } from '../../../lib/media-utils';
import { GroupedAudioBubble } from '../GroupedAudioBubble';
import { TelegramAlbumGrid } from '../TelegramAlbumGrid';
import { EncryptedMedia } from '../EncryptedMedia';
import { CallMessage } from '../CallMessage';
import { MessageText, renderWithAnimatedEmojis } from '../MessageText';
import { FileMessage } from '../FileMessage';
import { VoiceMessagePlayer } from '../VoiceMessagePlayer';
import { VideoNotePlayer } from '../VideoNotePlayer';
import { TgsPlayer } from '../TgsPlayer';
import { MessageReactions } from '../ReactionBadge';
import { MessageStatus } from '../../MessageStatus';
import { MessageItem } from '../MessageItem';
import { ForwardedMessageBlock } from '../ForwardedMessageBlock';
import { Avatar } from '../../common/Avatar';
import { CustomPinIcon } from '../ChatIcons';
import { ChannelMegaphoneIcon } from '../../common/ChannelMegaphoneIcon';
import { AudioMessageBubble } from '../AudioMessageBubble';
import { orbitFs } from '../chatUtils';
import { parseReplyChain, formatTimeOfDay, arrayBufferToBase64 } from '../../../utils/messageUtils';
import { parseMedia, formatTime, isSameDay } from './chatWindowHelpers';
import { type MediaViewerItem } from '../TelegramMediaViewer';
import { cancelActiveMediaUpload } from './useChatAudioAndFiles';

export interface ChatMessageItemProps {
  index: number;
  msg: Message;
  prevMsg: Message | null;
  nextMsg: Message | null;
  myCode: string;
  myNickname: string;
  myUserId?: string;
  activeChat: any;
  activeChatId: string | null;
  sharedSecret?: string | null;
  bubbleRadius: string | number;
  themeColor: string;
  highlightedIndex: number | null;
  isSelected?: boolean;
  isSelectionMode?: boolean;
  selection?: {
    isSelectionMode: boolean;
    selectedIds: Set<string>;
  };
  editingIndex: number | null;
  editText: string;
  setEditText: (v: string) => void;
  setEditingIndex: (v: number | null) => void;
  memberAvatars: Record<string, string>;
  isMessagePinned: (msgOrId: any) => boolean;
  getDateLabel: (time: number) => string;
  openMediaViewer: (url: string, msgId?: string, items?: MediaViewerItem[], index?: number, originEl?: HTMLElement | null) => void;
  triggerReactionMessage: (id: any, emoji: string) => void;
  triggerEditMessage: (index: number, newText: string) => void | Promise<void>;
  handleMessageClick: (e: React.MouseEvent, id: string) => void;
  handleContextMenu: (e: React.MouseEvent, target: Message | number, isOwn: boolean) => void;
  handleCallPress: () => void;
  handleQuoteClick: (quote: any, index: number) => void;
  handleLinkClick: (url: string) => void;
  handleMessageButtonClick: (btn: any) => void;
  handleOpenDirectChat: (senderId?: string, senderName?: string, memberObj?: any) => void;
  handleRetryMessage?: (indexOrId: number | string) => void;
}

export const ChatMessageItem: React.FC<ChatMessageItemProps> = ({
  index,
  msg,
  prevMsg,
  nextMsg,
  myCode,
  myNickname,
  myUserId,
  activeChat,
  activeChatId,
  sharedSecret,
  bubbleRadius,
  themeColor,
  highlightedIndex,
  isSelected: isSelectedProp,
  isSelectionMode: isSelectionModeProp,
  selection,
  editingIndex,
  editText,
  setEditText,
  setEditingIndex,
  memberAvatars,
  isMessagePinned,
  getDateLabel,
  openMediaViewer,
  triggerReactionMessage,
  triggerEditMessage,
  handleMessageClick,
  handleContextMenu,
  handleCallPress,
  handleQuoteClick,
  handleLinkClick,
  handleMessageButtonClick,
  handleOpenDirectChat,
  handleRetryMessage,
}) => {
  const { t } = useTranslation();
  const stickersAutoplayChat = useChatStore((s) => s.stickersAutoplayChat);
  const chatElementAnimations = useChatStore((s) => s.chatElementAnimations);
  const timeFormat = useChatStore((s) => s.timeFormat);

  const isOwn = isMessageOutgoing(msg, myCode, myNickname, activeChat, myUserId);
  const media = parseMedia(msg);
  const isSelectionMode = typeof isSelectionModeProp === 'boolean'
    ? isSelectionModeProp
    : Boolean(selection?.isSelectionMode);
  const isSelected = typeof isSelectedProp === 'boolean'
    ? isSelectedProp
    : Boolean(isSelectionMode && msg.id && selection?.selectedIds?.has(msg.id));
  const isHighlighted = index === highlightedIndex;

  const isGif = Boolean(
    (media.url && /\.gif(\?.*)?$/i.test(media.url)) ||
    (msg.mediaUrl && (
      /\.gif(\?.*)?$/i.test(msg.mediaUrl) ||
      msg.mediaUrl.includes('tenor.com') ||
      msg.mediaUrl.includes('giphy.com') ||
      msg.mediaUrl.includes('.giphy.') ||
      msg.mediaUrl.includes('c.tenor.com')
    )) ||
    (msg.text && /^\[GIF\]/i.test(msg.text.trim())) ||
    (msg.mediaName && /\.gif$/i.test(msg.mediaName)) ||
    (msg.mediaName && /^animation\./i.test(msg.mediaName)) ||
    msg.mediaType === 'gif' ||
    (msg.mime === 'image/gif')
  );

  const isSameSender = (m1: Message | null, m2: Message | null) => {
    if (!m1 || !m2) return false;
    const c1 = (m1 as any).senderCode || m1.senderId || m1.sender;
    const c2 = (m2 as any).senderCode || m2.senderId || m2.sender;
    if (c1 && c2 && c1 === c2) return true;
    if (m1.senderId && m2.senderId && m1.senderId === m2.senderId) return true;
    if (m1.sender && m2.sender && m1.sender === m2.sender) return true;
    return false;
  };

  const tPrev = prevMsg ? (typeof prevMsg.time === 'number' ? prevMsg.time : new Date(prevMsg.time).getTime()) : 0;
  const tCur = typeof msg.time === 'number' ? msg.time : new Date(msg.time).getTime();
  const tNext = nextMsg ? (typeof nextMsg.time === 'number' ? nextMsg.time : new Date(nextMsg.time).getTime()) : 0;

  const prevIsOwn = prevMsg ? isMessageOutgoing(prevMsg, myCode, myNickname, activeChat, myUserId) : false;
  const isPrevSameSenderGroup = !!(
    prevMsg &&
    prevMsg.mediaType !== 'system' &&
    prevIsOwn === isOwn &&
    isSameSender(prevMsg, msg) &&
    Math.abs(tCur - tPrev) <= 10 * 60 * 1000 &&
    isSameDay(tPrev, tCur)
  );
  const nextIsOwn = nextMsg ? isMessageOutgoing(nextMsg, myCode, myNickname, activeChat, myUserId) : false;
  const isNextSameSenderGroup = !!(
    nextMsg &&
    nextMsg.mediaType !== 'system' &&
    nextIsOwn === isOwn &&
    isSameSender(nextMsg, msg) &&
    Math.abs(tNext - tCur) <= 10 * 60 * 1000 &&
    isSameDay(tNext, tCur)
  );

  const topGap = (index === 0 || !prevMsg) ? '4px' : (isPrevSameSenderGroup ? '2px' : '6px');

  const baseRadius = typeof bubbleRadius === 'number' ? `${bubbleRadius}px` : bubbleRadius;
  const smallRadius = '8px';

  let customRadius: string;
  if (isOwn) {
    const rTopLeft = baseRadius;
    const rBottomLeft = baseRadius;
    const rTopRight = isPrevSameSenderGroup ? smallRadius : baseRadius;
    const rBottomRight = isNextSameSenderGroup ? smallRadius : baseRadius;
    customRadius = `${rTopLeft} ${rTopRight} ${rBottomRight} ${rBottomLeft}`;
  } else {
    const rTopRight = baseRadius;
    const rBottomRight = baseRadius;
    const rTopLeft = isPrevSameSenderGroup ? smallRadius : baseRadius;
    const rBottomLeft = isNextSameSenderGroup ? smallRadius : baseRadius;
    customRadius = `${rTopLeft} ${rTopRight} ${rBottomRight} ${rBottomLeft}`;
  }

  const isGroup = activeChat?.type === 'group';
  const showGroupAvatar = isGroup && !isOwn && msg.mediaType !== 'system';

  const senderMember = activeChat?.members?.find(
    (m: any) =>
      (m.userId && m.userId === msg.senderId) ||
      (m.userCode && m.userCode === msg.senderId) ||
      ((m as any).user_code && (m as any).user_code === msg.senderId) ||
      ((m as any).user_id && (m as any).user_id === msg.senderId) ||
      (m.userCode && (msg as any).senderCode && m.userCode === (msg as any).senderCode) ||
      (m.nickname && msg.sender && m.nickname === msg.sender)
  ) || null;

  const senderCandidateCodes = useMemo(() => {
    return [
      msg.senderId,
      (msg as any).senderCode,
      (msg as any).senderUserId,
      senderMember?.userId,
      senderMember?.userCode,
      (senderMember as any)?.user_id,
      (senderMember as any)?.user_code,
    ].filter((c): c is string => Boolean(c && typeof c === 'string'));
  }, [msg.senderId, (msg as any).senderCode, (msg as any).senderUserId, senderMember]);

  const senderUserProfile = useMemo(() => {
    const usersById = useChatStore.getState().usersById || {};
    for (const c of senderCandidateCodes) {
      if (usersById[c]) return usersById[c];
    }
    return null;
  }, [senderCandidateCodes]);

  const senderDirectChat = useMemo(() => {
    const allChats = useChatStore.getState().chats || [];
    return allChats.find(
      (c) =>
        c.type === 'private' &&
        c.id !== 'notes' &&
        ((c.peerCode && senderCandidateCodes.includes(c.peerCode)) ||
          (c.originalPeerCode && senderCandidateCodes.includes(c.originalPeerCode)) ||
          ((c as any).userId && senderCandidateCodes.includes((c as any).userId)))
    );
  }, [senderCandidateCodes]);

  const senderNickname =
    senderUserProfile?.nickname ||
    (senderDirectChat?.name && senderDirectChat.name !== senderDirectChat.peerCode ? senderDirectChat.name : undefined) ||
    senderMember?.nickname ||
    msg.sender ||
    '';

  const senderAvatar = (() => {
    if (senderUserProfile?.avatarUrl) return senderUserProfile.avatarUrl;
    if (senderDirectChat?.avatarUrl) return senderDirectChat.avatarUrl;
    for (const c of senderCandidateCodes) {
      if (memberAvatars[c]) return memberAvatars[c];
    }
    if (senderMember?.avatarUrl) return senderMember.avatarUrl;
    if ((senderMember as any)?.avatar_url) return (senderMember as any).avatar_url;
    if ((msg as any).senderAvatar) return (msg as any).senderAvatar;
    if ((msg as any).avatarUrl) return (msg as any).avatarUrl;
    if ((msg as any).senderAvatarUrl) return (msg as any).senderAvatarUrl;
    return null;
  })();

  const timeBadge = useCallback((m: Message, isPinned?: boolean, isFloating?: boolean) => {
    const mIsOwn = isMessageOutgoing(m, myCode, myNickname, activeChat, myUserId);
    const isFailed = m.status === 'failed' || m.status === 'error';
    const badgeColor = isFloating
      ? 'var(--text-main)'
      : mIsOwn
      ? 'color-mix(in srgb, var(--bubble-own-text, #ffffff) 88%, transparent)'
      : 'var(--text-dim)';
    const iconColor = isFloating
      ? 'var(--text-main)'
      : mIsOwn
      ? 'var(--bubble-own-text, #ffffff)'
      : undefined;
    return (
      <span className="tabular-nums select-none message-time-badge" style={{ color: badgeColor, fontSize: orbitFs(11), display: 'inline-flex', alignItems: 'center', lineHeight: 1, userSelect: 'none', WebkitUserSelect: 'none' }}>
        {isPinned && (
          <CustomPinIcon size={12} style={{ color: isFloating ? 'var(--text-main)' : (mIsOwn ? 'var(--bubble-own-text, #ffffff)' : 'var(--accent-text, var(--accent-color, #7C3AED))'), userSelect: 'none' }} className="flex-shrink-0 select-none" />
        )}
        {m.isEdited && (
          <span style={{ marginRight: '4px', opacity: 0.75, fontSize: orbitFs(10), fontStyle: 'italic', userSelect: 'none', WebkitUserSelect: 'none' }}>
            {t('chatWindow.edited')}
          </span>
        )}
        <span style={{ userSelect: 'none', WebkitUserSelect: 'none' }}>{formatTime(m.time)}</span>
        {mIsOwn && (
          <span style={{ display: 'inline-flex', width: isFailed ? '20px' : '26px', minWidth: isFailed ? '20px' : '26px', flexShrink: 0, justifyContent: 'flex-end', userSelect: 'none', WebkitUserSelect: 'none' }}>
            <MessageStatus
              status={
                isFailed
                  ? 'failed'
                  : m.status === 'read' || (!m.uploading && m.read)
                  ? 'read'
                  : m.status === 'delivered'
                  ? 'delivered'
                  : m.status === 'sent'
                  ? 'sent'
                  : m.uploading || m.status === 'sending' || m.status === 'pending'
                  ? 'sending'
                  : 'sent'
              }
              isOwn={mIsOwn}
              color={iconColor}
              onRetry={isFailed && handleRetryMessage ? () => handleRetryMessage(m.id || index) : undefined}
            />
          </span>
        )}
      </span>
    );
  }, [myCode, myNickname, activeChat, myUserId, handleRetryMessage, index]);

  const bubbleStyle = useCallback((bIsOwn: boolean, extra?: React.CSSProperties): React.CSSProperties => {
    const baseBg = bIsOwn ? 'var(--chat-bubble-own-bg, var(--accent-color, #7C3AED))' : 'var(--chat-bubble-incoming-bg, var(--surface-container))';
    const selectedBg = bIsOwn
      ? 'color-mix(in srgb, var(--accent-color, #7C3AED) 76%, #000)'
      : 'color-mix(in srgb, var(--chat-bubble-incoming-bg, var(--surface-container)) 78%, var(--accent-color, #7C3AED))';
    const cleanExtra = extra
      ? Object.fromEntries(Object.entries(extra).filter(([_, v]) => v !== undefined))
      : undefined;
    return {
      padding: '6.5px 12px 6.5px 11px',
      borderRadius: bubbleRadius,
      background: isSelected ? selectedBg : baseBg,
      filter: isSelected ? 'brightness(0.9) contrast(1.05)' : 'none',
      border: 'none',
      color: bIsOwn ? 'var(--bubble-own-text, #ffffff)' : 'var(--chat-bubble-incoming-text, var(--text-main))',
      fontSize: orbitFs(12),
      maxWidth: 'min(440px, 75%)',
      transition: 'background 0.15s ease, filter 0.15s ease',
      ...cleanExtra,
    };
  }, [bubbleRadius, isSelected]);

  const renderMediaGroup = useCallback((m: Message, _idx: number, cRadius?: string, overrideItems?: MediaItem[]) => {
    const mediaItems = overrideItems || m.mediaItems;
    if (!mediaItems || mediaItems.length === 0) return null;

    const isAudioItem = (item: MediaItem) =>
      item.type === 'audio' ||
      item.mime?.startsWith('audio/') ||
      /\.(mp3|wav|flac|aac|ogg|m4a|opus|wma|ape|alac)$/i.test(item.name || '');

    const isVisualItem = (item: MediaItem) =>
      item.type === 'photo' ||
      item.type === 'video' ||
      item.mime?.startsWith('image/') ||
      item.mime?.startsWith('video/') ||
      /\.(jpg|jpeg|png|gif|webp|mp4|mov|avi|webm|mkv|m4v)$/i.test(item.name || '');

    const hasAudio = mediaItems.some(isAudioItem);
    const hasPhotoOrVideo = mediaItems.some(isVisualItem);

    const mIsOwn = isMessageOutgoing(m, myCode, myNickname, activeChat, myUserId);

    if (hasAudio && !hasPhotoOrVideo) {
      return (
        <GroupedAudioBubble
          items={mediaItems}
          sharedSecret={sharedSecret || undefined}
          msg={m}
          chatId={activeChatId || undefined}
          timeNode={timeBadge(m, isMessagePinned(m))}
          isOwn={mIsOwn}
          onCancelUpload={m.uploading ? () => {
            if (activeChatId && m.id) {
              useChatStore.getState().deleteMessage(activeChatId, m.id);
            }
          } : undefined}
        />
      );
    }

    if (hasPhotoOrVideo) {
      const itemsToRender = mediaItems.slice(0, 10).map((it) => ({
        ...it,
        preview: (it as any).preview || (it.url?.startsWith('data:') || it.url?.startsWith('blob:') ? it.url : undefined),
      }));
      const viewerItems: MediaViewerItem[] = itemsToRender.map((item, vIdx) => {
        const isVGif = Boolean(
          item.type === 'gif' ||
          m.mediaType === 'gif' ||
          item.mime === 'image/gif' ||
          /\.gif(\?.*)?$/i.test(item.name || item.url || '') ||
          Boolean(item.url && (item.url.includes('tenor.com') || item.url.includes('giphy.com'))) ||
          (m.text && /^\[GIF\]/i.test(m.text.trim()))
        );
        const effectiveSecret = item.key || (item as any).mediaKey || m.mediaKey || (m as any).key || sharedSecret || undefined;
        const directUrl = getOrbitaMediaUrl(item.url, effectiveSecret, activeChatId || undefined, m.id, item.name, item.mime) || undefined;
        const senderId = m.senderId || (mIsOwn ? myUserId : undefined);
        const actualSender = (senderId ? (senderId === myUserId ? myNickname : useChatStore.getState().usersById[senderId]?.nickname) : undefined) || m.sender;
        return {
          id: `${m.id || 'msg'}_${vIdx}_${item.url}`,
          url: item.url,
          directUrl,
          type: isVGif ? 'gif' : ((item.type === 'video' || item.mime?.startsWith('video/') || /\.(mp4|mov|avi|webm|mkv|m4v)$/i.test(item.name || '')) ? 'video' : 'photo'),
          name: item.name,
          mime: item.mime,
          key: item.key || (item as any).mediaKey || m.mediaKey || (m as any).key,
          sharedSecret: effectiveSecret,
          duration: item.duration,
          width: item.width || m.width,
          height: item.height || m.height,
          sender: actualSender,
          senderId,
          isOwn: mIsOwn,
          time: m.time,
          chatId: activeChatId || undefined,
          messageId: m.id,
          thumbnail: (item as any).preview || item.thumbnail || (m as any).preview || item.blurPreview || m.blurPreview,
          blurPreview: item.blurPreview || m.blurPreview,
        };
      });

      const cleanGroupCaption = m.text ? m.text.replace(/^\[(?:Photo|GIF|Sticker|Video)\]\s*(https?:\/\/[^\s]+)?/i, '').trim() : '';
      return (
        <TelegramAlbumGrid
          chatId={activeChatId || undefined}
          items={itemsToRender}
          sharedSecret={sharedSecret || undefined}
          msg={m}
          timeNode={timeBadge(m, isMessagePinned(m), !cleanGroupCaption)}
          customRadius={cRadius}
          isOwn={mIsOwn}
          onMediaClick={(tileIdx, e) => {
            const clicked = viewerItems[tileIdx];
            if (clicked) {
              openMediaViewer(clicked.url, m.id, viewerItems, tileIdx, e?.currentTarget || null);
            }
          }}
          maxWidth={440}
        />
      );
    }

    return (
      <div
        className="grouped-files-bubble flex flex-col gap-1 p-2 select-none"
        style={{
          width: '280px',
          boxSizing: 'border-box',
          position: 'relative',
          userSelect: 'none',
          WebkitUserSelect: 'none',
        }}
      >
        <style>{`
          .grouped-files-bubble,
          .grouped-files-bubble * {
            -webkit-user-select: none !important;
            -moz-user-select: none !important;
            -ms-user-select: none !important;
            user-select: none !important;
            -webkit-user-drag: none !important;
          }
        `}</style>
        {mediaItems.map((file, fIdx) => (
          <div
            key={fIdx}
            className="flex items-center gap-2.5 p-1.5 rounded-lg transition-colors cursor-pointer select-none"
            onClick={async () => {
              try {
                let arrayBuffer: ArrayBuffer | null = null;
                if (file.url.startsWith('data:') || file.url.startsWith('blob:')) {
                  const res = await fetch(file.url);
                  const b = await res.blob();
                  arrayBuffer = await b.arrayBuffer();
                } else if (sharedSecret || file.key || m.mediaKey) {
                  const item = await mediaManager.getMedia(file.url, file.key || m.mediaKey || sharedSecret || '', file.name, activeChatId || undefined, m.id);
                  if (item?.blobUrl) {
                    const res = await fetch(item.blobUrl);
                    const b = await res.blob();
                    arrayBuffer = await b.arrayBuffer();
                  }
                } else {
                  const item = await mediaManager.getMedia(file.url, '', file.name, activeChatId || undefined, m.id);
                  if (item?.blobUrl) {
                    const res = await fetch(item.blobUrl);
                    const b = await res.blob();
                    arrayBuffer = await b.arrayBuffer();
                  } else {
                    const res = await fetch(file.url);
                    const b = await res.blob();
                    arrayBuffer = await b.arrayBuffer();
                  }
                }
                if (arrayBuffer) {
                  const base64 = arrayBufferToBase64(arrayBuffer);
                  if (window.orbita && window.orbita.openFile) {
                    await window.orbita.openFile(base64, file.name || 'file');
                  }
                }
              } catch (err) {
                console.error('Failed to open grouped file:', err);
              }
            }}
          >
            <FileMessageIcon
              fileName={file.name}
              size={36}
              className="flex-shrink-0"
              style={{ color: mIsOwn ? 'var(--bubble-own-text, #ffffff)' : 'var(--accent-text, var(--accent-color))' }}
            />
            <div className="flex-1 min-w-0 select-none pr-11">
              <div className="text-[13px] font-semibold truncate select-none leading-snug" style={{ color: mIsOwn ? 'var(--bubble-own-text, #ffffff)' : 'var(--chat-bubble-incoming-text, var(--text-main))' }}>{file.name}</div>
              {file.size ? (
                <div className="text-[11px] font-medium mt-0.5 select-none tabular-nums" style={{ color: mIsOwn ? 'color-mix(in srgb, var(--bubble-own-text, #ffffff) 78%, transparent)' : 'var(--text-dim)' }}>
                  {file.size > 1024 * 1024 ? `${(file.size / (1024 * 1024)).toFixed(1)} MB` : `${Math.round(file.size / 1024)} KB`}
                </div>
              ) : null}
            </div>
          </div>
        ))}
        {m.text ? (
          <div className="flex items-end justify-between gap-3 px-1 pt-1 select-none">
            <div className="text-[13.5px] leading-snug break-words flex-1 select-none" style={{ color: mIsOwn ? 'var(--bubble-own-text, #ffffff)' : 'var(--chat-bubble-incoming-text, var(--text-main))' }}>
              {renderWithAnimatedEmojis(m.text, 24, 'mg', m.id)}
            </div>
            <div className="flex items-center justify-end gap-1 flex-shrink-0 select-none">
              {timeBadge(m, isMessagePinned(m))}
            </div>
          </div>
        ) : (
          <div
            style={{
              position: 'absolute',
              bottom: mIsOwn ? '3px' : '5px',
              right: mIsOwn ? '4px' : '8px',
              display: 'flex',
              alignItems: 'center',
              gap: '2px',
              pointerEvents: 'none',
              userSelect: 'none',
              lineHeight: 1,
              zIndex: 2,
            }}
          >
            {timeBadge(m, isMessagePinned(m))}
          </div>
        )}
      </div>
    );
  }, [sharedSecret, isMessagePinned, timeBadge, myCode, myNickname, activeChat, activeChatId]);

  const renderReactionBadges = useCallback((m: Message, idx: number, topOffset = 0) => {
    const hasReactions = Boolean(
      m.reactions &&
      Object.entries(m.reactions).some(([k, u]) => !k.startsWith('_') && Array.isArray(u) && u.length > 0)
    );
    if (!hasReactions) return null;

    const isShort = !m.text || m.text.length < 35;
    const mIsOwn = isMessageOutgoing(m, myCode, myNickname, activeChat, myUserId);
    const isChannel = activeChat?.type === 'channel';
    return (
      <div style={{ display: 'flex', width: '100%', justifyContent: mIsOwn ? 'flex-end' : 'flex-start', marginTop: topOffset ? `${topOffset}px` : undefined }}>
        <MessageReactions
          reactions={m.reactions}
          onToggleReaction={(emoji) => triggerReactionMessage(m.id || idx, emoji)}
          isOwn={mIsOwn}
          activeChatId={activeChatId || undefined}
          isChannel={isChannel}
          isSmallMessage={isShort}
        />
      </div>
    );
  }, [myCode, myNickname, activeChat, activeChatId, myUserId, triggerReactionMessage]);

  const wrapWithGroupAvatar = (content: React.ReactNode) => {
    if (!showGroupAvatar) {
      return content;
    }
    return (
      <div style={{ display: 'flex', alignItems: 'flex-end', width: '100%' }}>
        <div
          style={{
            width: 34,
            height: 34,
            flexShrink: 0,
            marginRight: 10,
            marginBottom: 0,
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
          }}
        >
          {!isNextSameSenderGroup ? (
            <div
              onClick={(e) => {
                e.stopPropagation();
                handleOpenDirectChat((msg as any).senderCode || (senderMember as any)?.userCode || (senderMember as any)?.user_code || msg.senderId, senderNickname, senderMember);
              }}
              className="cursor-pointer flex-shrink-0"
            >
              <Avatar
                src={senderAvatar}
                alt={senderNickname}
                className="w-[34px] h-[34px]"
                style={{ width: 34, height: 34, borderRadius: '50%', flexShrink: 0 }}
              />
            </div>
          ) : (
            <div style={{ width: 34, height: 34 }} />
          )}
        </div>
        <div style={{ flex: 1, minWidth: 0, display: 'flex', flexDirection: 'column', alignItems: 'flex-start' }}>
          {content}
        </div>
      </div>
    );
  };

  const highlightWrapperStyle: React.CSSProperties = {
    width: '100%',
    backgroundColor: isSelected
      ? 'color-mix(in srgb, var(--accent-color) 16%, transparent)'
      : isHighlighted
      ? 'color-mix(in srgb, var(--accent-color) 22%, transparent)'
      : 'transparent',
    borderRadius: isSelected ? '10px' : '0px',
    transition: 'background-color 0.16s ease',
    paddingTop: topGap,
    paddingBottom: isSelected ? '2px' : '0px',
    paddingRight: '0px',
    paddingLeft: '0px',
    boxSizing: 'border-box',
    position: 'relative',
    cursor: isSelectionMode ? 'pointer' : 'default',
    userSelect: isSelectionMode ? 'none' : undefined,
    WebkitUserSelect: isSelectionMode ? 'none' : undefined,
  };

  const renderSelectionCircle = () => {
    return (
      <div
        style={{
          position: 'absolute',
          left: '8px',
          bottom: '4px',
          width: '22px',
          height: '22px',
          borderRadius: '50%',
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'center',
          backgroundColor: isSelected ? 'var(--accent-color, #7C3AED)' : 'rgba(255, 255, 255, 0.12)',
          border: isSelected ? '2px solid var(--accent-color, #7C3AED)' : '2px solid rgba(255, 255, 255, 0.72)',
          boxShadow: '0 1px 4px rgba(0, 0, 0, 0.25)',
          transform: isSelectionMode ? (isSelected ? 'scale(1)' : 'scale(0.95)') : 'scale(0.75)',
          opacity: isSelectionMode ? 1 : 0,
          transition: 'background-color 0.14s ease, border-color 0.14s ease, transform 0.16s cubic-bezier(0.2, 0.8, 0.2, 1), opacity 0.14s ease',
          pointerEvents: 'none',
          zIndex: 10,
          boxSizing: 'border-box',
        }}
      >
        {isSelected && (
          <WebACheckIcon size={14} style={{ color: 'var(--accent-on-color, #ffffff)' }} />
        )}
      </div>
    );
  };

  const selectionShiftStyle: React.CSSProperties = {
    transform: isSelectionMode && !isOwn ? 'translateX(38px)' : 'translateX(0px)',
    transition: 'transform 0.2s cubic-bezier(0.2, 0.8, 0.2, 1)',
    pointerEvents: isSelectionMode ? 'none' : undefined,
  };

  const renderContent = () => {
    if (msg.mediaType === 'system') {
      const timeStr = new Date(msg.time).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
      let displayedText = msg.text;
      if (typeof displayedText === 'string' && displayedText.trim().startsWith('{')) {
        try {
          const parsed = JSON.parse(displayedText);
          if (parsed.text) displayedText = parsed.text;
        } catch {}
      }
      if (msg.systemType === 'call' || msg.systemType === 'call_ended') {
        return null;
      }
      if (msg.systemType) {
        const act = msg.actorNickname || '';
        const trg = msg.targetNickname || '';
        if (msg.systemType === 'create') {
          displayedText = act ? t('system.group_created', { actor: act, defaultValue: `${act} создал(а) лобби` }) : t('system.group_created_generic', { defaultValue: 'Лобби создано' });
        } else if (msg.systemType === 'invite' && act) {
          displayedText = t('system.member_invited', { actor: act, target: trg, defaultValue: `${act} пригласил(а) ${trg} в лобби` });
        } else if (msg.systemType === 'join') {
          displayedText = act ? t('system.member_joined', { actor: act, defaultValue: `${act} вступил(а) в лобби` }) : t('system.member_joined_generic', { defaultValue: 'Участник вступил в лобби' });
        } else if (msg.systemType === 'join_link') {
          displayedText = act ? t('system.member_joined_link', { actor: act, defaultValue: `${act} вступил(а) в лобби по ссылке-приглашению` }) : t('system.member_joined_link_generic', { defaultValue: 'Участник вступил в лобби по ссылке-приглашению' });
        } else if (msg.systemType === 'pin') {
          displayedText = act ? t('system.message_pinned', { actor: act, defaultValue: `${act} закрепил(а) сообщение` }) : t('system.message_pinned_generic', { defaultValue: 'Сообщение закреплено' });
        } else if (msg.systemType === 'title' && act) {
          displayedText = t('system.title_changed', { actor: act, defaultValue: `${act} изменил(а) имя лобби` });
        } else if (msg.systemType === 'avatar' && act) {
          displayedText = t('system.avatar_changed', { actor: act, defaultValue: `${act} изменил(а) аватарку лобби` });
        } else if (msg.systemType === 'admin' && act) {
          displayedText = t('system.promoted_admin', { actor: act, target: trg, defaultValue: `${act} назначил(а) ${trg} администратором` });
        } else if (msg.systemType === 'unadmin' && act) {
          displayedText = t('system.demoted_admin', { actor: act, target: trg, defaultValue: `${act} снял(а) ${trg} с администратора` });
        } else if (msg.systemType === 'kick' && act) {
          displayedText = t('system.member_removed', { actor: act, target: trg, defaultValue: `${act} удалил(а) ${trg} из лобби` });
        }
      }
      if (!displayedText || displayedText === '[ENCRYPTED MESSAGE]') {
        displayedText = t('system.system_event', { defaultValue: 'Системное сообщение' });
      }

      const targetPin = msg.systemType === 'pin' ? activeChat?.pinnedMessage : null;
      const canScrollToPin = Boolean(targetPin && (targetPin.id || targetPin.messageId));
      const handleSystemClick = () => {
        if (!canScrollToPin || !targetPin) return;
        handleQuoteClick({
          id: targetPin.messageId || targetPin.id,
          sender: targetPin.sender || '',
          text: targetPin.text || '',
          time: String(targetPin.time || 0),
        }, index);
      };

      return (
        <div
          data-message="true"
          data-message-id={msg.id}
          className={`flex justify-center items-center w-full my-1.5 select-none ${canScrollToPin ? 'cursor-pointer pointer-events-auto' : 'pointer-events-none'}`}
          style={{ userSelect: 'none', WebkitUserSelect: 'none' }}
          onClick={canScrollToPin ? handleSystemClick : undefined}
        >
          <div
            style={{
              backgroundColor: 'var(--surface-container)',
              color: 'var(--text-main)',
              fontSize: '12px',
              fontWeight: 500,
              padding: '3px 6px 3px 12px',
              borderRadius: '9999px',
              display: 'inline-flex',
              flexDirection: 'row',
              alignItems: 'center',
              justifyContent: 'center',
              boxShadow: 'none',
              border: 'none',
              outline: 'none',
              filter: 'none',
              backdropFilter: 'none',
              WebkitBackdropFilter: 'none',
              userSelect: 'none',
              WebkitUserSelect: 'none',
              maxWidth: '92%',
              gap: '6px',
              whiteSpace: 'nowrap',
              cursor: canScrollToPin ? 'pointer' : 'default',
            }}
          >
            <span className="truncate">{displayedText}</span>
            <span
              style={{
                fontSize: '11px',
                fontWeight: 600,
                color: 'var(--text-dim)',
                backgroundColor: 'var(--surface-container-soft)',
                padding: '1px 7px',
                borderRadius: '9999px',
                lineHeight: 1.35,
                flexShrink: 0,
                boxShadow: 'none',
                filter: 'none',
                backdropFilter: 'none',
                WebkitBackdropFilter: 'none',
              }}
            >
              {timeStr}
            </span>
          </div>
        </div>
      );
    }

    const mediaItems = msg.mediaItems;
    const isSingleImageOrVideo = (media.type === 'image' || media.type === 'video' || media.type === 'gif') && Boolean(media.url || msg.mediaUrl || msg.uploading);
    const effectiveMediaItems = (mediaItems && mediaItems.length > 0)
      ? mediaItems
      : (isSingleImageOrVideo ? [{
          type: media.type === 'gif' ? ('gif' as const) : ((media.type === 'video' || msg.mime?.startsWith('video/') || /\.(mp4|mov|avi|webm|mkv|m4v)$/i.test(media.fileName || msg.mediaName || '')) ? ('video' as const) : ('photo' as const)),
          url: media.url || msg.mediaUrl || '',
          name: media.fileName || msg.mediaName || '',
          mime: msg.mime,
          key: msg.mediaKey || (msg as any).key || (msg as any).media_key,
          duration: msg.duration,
          width: msg.width,
          height: msg.height,
          preview: msg.preview || msg.thumbnail || null,
          blurPreview: msg.blurPreview,
          thumbnail: msg.thumbnail || msg.preview || msg.blurPreview,
          uploading: msg.uploading,
          uploadedMb: msg.uploadedMb,
          size: msg.fileSize,
        }] : null);

    if (effectiveMediaItems && effectiveMediaItems.length > 0) {
      const isPhotoGroup = effectiveMediaItems.some((it) => it.type === 'photo' || it.type === 'video' || it.type === 'gif');
      const cleanCaption = msg.text ? msg.text.replace(/^\[(?:Photo|GIF|Sticker|Video)\]\s*(https?:\/\/[^\s]+)?/i, '').trim() : '';
      const hasCaption = Boolean(cleanCaption);

      let photoRadius = customRadius;
      if (isPhotoGroup) {
        const pR = Math.max(parseFloat(baseRadius) || 16, 20);
        if (isOwn) {
          const rTopRight = isPrevSameSenderGroup ? 8 : pR;
          const rBottomRight = isNextSameSenderGroup ? 8 : pR;
          photoRadius = `${pR}px ${rTopRight}px ${rBottomRight}px ${pR}px`;
        } else {
          const rTopLeft = isPrevSameSenderGroup ? 8 : pR;
          const rBottomLeft = isNextSameSenderGroup ? 8 : pR;
          photoRadius = `${rTopLeft}px ${pR}px ${pR}px ${rBottomLeft}px`;
        }
      }

      return (
        <div
          data-message-row="true"
          data-message-id={msg.id}
          data-is-own={isOwn ? 'true' : 'false'}
          style={{ ...highlightWrapperStyle }}
          data-datelabel={getDateLabel(msg.time)}
          onClick={(e) => {
            if (isSelectionMode && msg.id) {
              handleMessageClick(e, msg.id);
            }
          }}
          onContextMenu={(e) => {
            if (isSelectionMode) {
              handleContextMenu(e, msg, isOwn);
            }
          }}
        >
          {renderSelectionCircle()}
          <div style={selectionShiftStyle}>
          {wrapWithGroupAvatar(
            <div style={{ display: 'flex', alignItems: 'flex-end', width: '100%' }}>
              <div
                data-message="true"
                data-message-id={msg.id}
                data-is-own={isOwn ? 'true' : 'false'}
                data-sender={msg.sender}
                data-read={String(msg.read)}
                data-datelabel={getDateLabel(msg.time)}
                className={`group relative flex flex-col ${isOwn ? 'items-end' : 'items-start'}`}
                style={{
                  transformOrigin: isOwn ? 'top right' : 'top left',
                  flex: 1,

                }}
                onContextMenu={(e) => handleContextMenu(e, msg, isOwn)}
              >
                <div
                  data-bubble="true"
                  className="relative"
                  style={bubbleStyle(isOwn, {
                    borderRadius: isPhotoGroup ? photoRadius : customRadius,
                    padding: isPhotoGroup ? (hasCaption ? '2px 2px 4px 2px' : '0px') : '0px',
                    ...(isPhotoGroup && !hasCaption ? { background: 'transparent', border: 'none' } : {}),
                    overflow: (isPhotoGroup && !hasCaption) ? 'visible' : 'hidden',
                    width: 'fit-content',
                    maxWidth: 'min(440px, 75%)',
                    display: 'flex',
                    flexDirection: 'column',
                    alignItems: isOwn ? 'flex-end' : 'flex-start',
                    alignSelf: isOwn ? 'flex-end' : 'flex-start',
                    boxSizing: 'border-box',
                  })}
                >
                  {msg.forwardedFrom && (
                    <div className="p-2 pb-1 select-none">
                      <ForwardedMessageBlock forwarded={msg.forwardedFrom} isOwn={isOwn} themeColor={themeColor} />
                    </div>
                  )}
                  {renderMediaGroup(msg, index, isPhotoGroup ? photoRadius : customRadius, effectiveMediaItems)}
                </div>
                {renderReactionBadges(msg, index, 5)}
              </div>
            </div>
          )}
          </div>
        </div>
      );
    }

    if (!media.type && editingIndex !== index) {
      const isPinned = isMessagePinned(msg);
      return (
        <div
          data-message-row="true"
          data-message-id={msg.id}
          data-is-own={isOwn ? 'true' : 'false'}
          style={{ ...highlightWrapperStyle }}
          data-datelabel={getDateLabel(msg.time)}
          onClick={(e) => {
            if (isSelectionMode && msg.id) {
              handleMessageClick(e, msg.id);
            }
          }}
          onContextMenu={(e) => {
            if (isSelectionMode) {
              handleContextMenu(e, msg, isOwn);
            }
          }}
        >
          {renderSelectionCircle()}
          <div style={selectionShiftStyle}>
          {wrapWithGroupAvatar(
            <MessageItem
              msg={msg}
              isOwn={isOwn}
              isPinned={isPinned}
              onContextMenu={(e) => handleContextMenu(e, msg, isOwn)}
              themeColor={themeColor}
              bubbleRadius={customRadius}
              currentUserId={myUserId || myNickname}
              onToggleReaction={(emoji) => triggerReactionMessage(msg.id || index, emoji)}
              onQuoteClick={(q) => handleQuoteClick(q, index)}
              isGroup={isGroup}
              isPrevSameSender={isPrevSameSenderGroup}
              onLinkClick={handleLinkClick}
              onButtonClick={handleMessageButtonClick}
              onSenderClick={(sId, sName) => handleOpenDirectChat((msg as any).senderCode || (senderMember as any)?.userCode || (senderMember as any)?.user_code || sId || msg.senderId, sName || senderNickname, senderMember)}
              activeChat={activeChat}
              onRetry={handleRetryMessage ? () => handleRetryMessage(msg.id || index) : undefined}
            />
          )}
          </div>
        </div>
      );
    }

    const { quotes, body: mainText } = parseReplyChain(msg.text);

    return (
      <div
          data-message-row="true"
          data-message-id={msg.id}
          data-is-own={isOwn ? 'true' : 'false'}
          style={{ ...highlightWrapperStyle }}
          data-datelabel={getDateLabel(msg.time)}
          onClick={(e) => {
            if (isSelectionMode && msg.id) {
              handleMessageClick(e, msg.id);
            }
          }}
          onContextMenu={(e) => {
            if (isSelectionMode) {
              handleContextMenu(e, msg, isOwn);
            }
          }}
        >
          {renderSelectionCircle()}
          <div style={selectionShiftStyle}>
        {wrapWithGroupAvatar(
          <div style={{ display: 'flex', alignItems: 'flex-end', width: '100%' }}>
          <div
            data-message="true"
            data-message-id={msg.id}
            data-is-own={isOwn ? 'true' : 'false'}
            data-sender={msg.sender}
            data-read={String(msg.read)}
            data-datelabel={getDateLabel(msg.time)}
            className={`group relative flex flex-col ${isOwn ? 'items-end' : 'items-start'}`}
            style={{
              transformOrigin: isOwn ? 'top right' : 'top left',
              flex: 1,

            }}
            onContextMenu={(e) => handleContextMenu(e, msg, isOwn)}
          >
            {msg.forwardedFrom && (
              <div className="mb-1 select-none" style={{ maxWidth: 'min(440px, 75%)' }}>
                <ForwardedMessageBlock forwarded={msg.forwardedFrom} isOwn={isOwn} themeColor={themeColor} />
              </div>
            )}
            {media.type === 'sticker' && (
              <div
                data-bubble="true"
                className={`relative w-fit flex flex-col ${isOwn ? 'items-end' : 'items-start'} group select-none`}
                style={{ padding: '0px', overflowAnchor: 'none', overflow: 'visible' }}
                onContextMenu={(e) => handleContextMenu(e, msg, isOwn)}
              >
                <div
                  className="relative w-[180px] h-[180px] max-w-[min(180px,70vw)] max-h-[min(180px,70vw)] flex items-center justify-center"
                  style={{ overflow: 'visible' }}
                >
                  {media.url && media.url.toLowerCase().endsWith('.tgs') ? (
                    <TgsPlayer
                      src={media.url}
                      loop={true}
                      autoplay={Boolean(stickersAutoplayChat && chatElementAnimations !== false)}
                      staticOnly={!stickersAutoplayChat || chatElementAnimations === false}
                      className="w-full h-full select-none cursor-pointer active:scale-[0.98] transition-transform"
                    />
                  ) : (
                    <img
                      src={media.url!}
                      alt=""
                      className="w-full h-full object-contain select-none cursor-pointer"
                      style={{ userSelect: 'none', WebkitUserSelect: 'none' }}
                      loading="lazy"
                    />
                  )}
                  <div
                    className="absolute select-none tabular-nums opacity-0 group-hover:opacity-100 transition-opacity duration-150 message-time-badge tg-media-time-pill"
                    style={{
                      position: 'absolute',
                      bottom: '15px',
                      left: isOwn ? '-105px' : undefined,
                      right: !isOwn ? '-105px' : undefined,
                      fontSize: '11px',
                      display: 'inline-flex',
                      alignItems: 'center',
                      lineHeight: 1,
                      zIndex: 2,
                      userSelect: 'none',
                      WebkitUserSelect: 'none',
                    }}
                  >
                    {msg.isEdited && (
                      <span style={{ marginRight: '4px', opacity: 0.75, fontSize: '10px', fontStyle: 'italic', userSelect: 'none', WebkitUserSelect: 'none' }}>
                        {t('chatWindow.edited')}
                      </span>
                    )}
                    <span style={{ userSelect: 'none', WebkitUserSelect: 'none' }}>{formatTimeOfDay(msg.time, timeFormat)}</span>
                    {isOwn && (msg.status || msg.read) && (
                      <span style={{ display: 'inline-flex', alignItems: 'center', marginLeft: '5px', flexShrink: 0, userSelect: 'none', WebkitUserSelect: 'none' }}>
                        <MessageStatus
                          status={
                            (msg.status === 'failed' || msg.status === 'error')
                              ? 'failed'
                              : (msg.status === 'read' || msg.read)
                              ? 'read'
                              : (msg.status || 'sent')
                          }
                          isOwn={isOwn}
                          color="var(--text-main)"
                          onRetry={(msg.status === 'failed' || msg.status === 'error') && handleRetryMessage ? () => handleRetryMessage(msg.id || index) : undefined}
                        />
                      </span>
                    )}
                  </div>
                </div>
              </div>
            )}

            {media.type === 'image' && (
              <div
                className="max-w-[min(440px, 75%)] relative overflow-hidden shadow-lg cursor-pointer"
                style={{
                  border: 'none',
                  maxWidth: 'min(440px, 75%)',
                  width: msg.width && msg.height && msg.height > 0
                    ? `${Math.min(440, (msg.width / msg.height) < 1 ? Math.round(380 * Math.max(0.6, msg.width / msg.height)) : msg.width)}px`
                    : 'min(440px, 75vw)',
                  borderRadius: customRadius || bubbleRadius,
                  overflow: 'hidden',
                  WebkitMaskImage: '-webkit-radial-gradient(white, black)',
                }}
              >
                <EncryptedMedia
                  url={media.url!}
                  type="image"
                  sharedSecret={msg.mediaKey || sharedSecret || undefined}
                  chatId={activeChatId || undefined}
                  messageId={msg.id}
                  bubbleRadius={customRadius || bubbleRadius}
                  width={msg.width}
                  height={msg.height}
                  duration={msg.duration || (msg as any).audioMetadata?.duration}
                  isGif={isGif}
                  isOwn={isOwn}
                  fileSize={msg.fileSize || (msg as any).size}
                  preview={(msg.preview || (msg as any).thumbnail || (media.url?.startsWith('data:') || media.url?.startsWith('blob:') ? media.url : undefined)) || undefined}
                  thumbnail={(msg.thumbnail || msg.preview) || undefined}
                  blurPreview={(msg.blurPreview || msg.thumbnail) || undefined}
                  isUploading={Boolean(msg.uploading && msg.status !== 'sent' && msg.status !== 'delivered' && msg.status !== 'read')}
                  onCancelUpload={() => {
                    if (msg.status === 'sent' || msg.status === 'delivered' || msg.status === 'read') return;
                    cancelActiveMediaUpload((msg as any).chatId || (msg as any).chat_id || activeChatId, msg.id);
                  }}
                  timeNode={!(msg.text?.trim() && msg.text.trim().replace(/^\[(?:Photo|GIF|Sticker|Video)\]\s*https?:\/\/[^\s]+$/i, '').trim()) ? timeBadge(msg, isMessagePinned(msg), true) : undefined}
                  onClick={(e) => openMediaViewer(media.url!, msg.id, undefined, undefined, e?.currentTarget || null)}
                  onContextMenu={(e: React.MouseEvent) => handleContextMenu(e, msg, isOwn)}
                />
              </div>
            )}

            {media.type === 'video' && (
              <div
                className="max-w-[min(440px, 75%)] relative overflow-hidden shadow-lg cursor-pointer"
                style={{
                  border: 'none',
                  maxWidth: 'min(440px, 75%)',
                  width: msg.width && msg.height && msg.height > 0
                    ? `${Math.min(440, (msg.width / msg.height) < 1 ? Math.round(380 * Math.max(0.6, msg.width / msg.height)) : msg.width)}px`
                    : 'min(440px, 75vw)',
                  borderRadius: customRadius || bubbleRadius,
                  overflow: 'hidden',
                  WebkitMaskImage: '-webkit-radial-gradient(white, black)',
                }}
              >
                <EncryptedMedia
                  url={media.url!}
                  type="video"
                  sharedSecret={msg.mediaKey || sharedSecret || undefined}
                  chatId={activeChatId || undefined}
                  messageId={msg.id}
                  bubbleRadius={customRadius || bubbleRadius}
                  width={msg.width}
                  height={msg.height}
                  duration={msg.duration || (msg as any).audioMetadata?.duration}
                  isGif={isGif}
                  isOwn={isOwn}
                  fileSize={msg.fileSize || (msg as any).size}
                  preview={(msg.preview || (msg as any).thumbnail || (media.url?.startsWith('data:') && !media.url.startsWith('data:video') ? media.url : undefined)) || undefined}
                  thumbnail={(msg.thumbnail || msg.preview) || undefined}
                  blurPreview={(msg.blurPreview || msg.thumbnail) || undefined}
                  isUploading={Boolean(msg.uploading && msg.status !== 'sent' && msg.status !== 'delivered' && msg.status !== 'read')}
                  onCancelUpload={() => {
                    if (msg.status === 'sent' || msg.status === 'delivered' || msg.status === 'read') return;
                    cancelActiveMediaUpload((msg as any).chatId || (msg as any).chat_id || activeChatId, msg.id);
                  }}
                  timeNode={!(msg.text?.trim() && msg.text.trim().replace(/^\[(?:Photo|GIF|Sticker|Video)\]\s*https?:\/\/[^\s]+$/i, '').trim()) ? timeBadge(msg, isMessagePinned(msg), true) : undefined}
                  onClick={(e) => openMediaViewer(media.url!, msg.id, undefined, undefined, e?.currentTarget || null)}
                  onContextMenu={(e: React.MouseEvent) => handleContextMenu(e, msg, isOwn)}
                />
              </div>
            )}

            {(media.type === 'image' || media.type === 'video') && msg.text?.trim() && msg.text.trim().replace(/^\[(?:Photo|GIF|Sticker|Video)\]\s*https?:\/\/[^\s]+$/i, '').trim() && (
              <div
                onContextMenu={(e) => handleContextMenu(e, msg, isOwn)}
                className="max-w-[min(440px, 75%)] min-w-[60px] w-fit mt-1"
                style={bubbleStyle(isOwn, isMessagePinned(msg) ? { outline: '1px solid color-mix(in srgb, var(--md-sys-color-primary) 35%, transparent)' } : {})}
              >
                <MessageText text={msg.text.replace(/^\[(?:Photo|GIF|Sticker|Video)\]\s*https?:\/\/[^\s]+/i, '').trim() || msg.text} timeNode={timeBadge(msg, isMessagePinned(msg))} themeColor={isOwn ? 'var(--bubble-own-text, #ffffff)' : 'var(--accent-text, var(--accent-color))'} isOwn={isOwn} isPinned={isMessagePinned(msg)} onLinkClick={handleLinkClick} />
              </div>
            )}

            {!media.type && (
              <div
                data-bubble="true"
                onContextMenu={(e) => handleContextMenu(e, msg, isOwn)}
                className="max-w-[min(440px, 75%)] min-w-[60px] w-fit relative"
                style={bubbleStyle(isOwn, {
                  borderRadius: customRadius,
                  ...(editingIndex === index ? { outline: '1px solid color-mix(in srgb, var(--md-sys-color-primary) 50%, transparent)' } : {}),
                  ...(isMessagePinned(msg) ? { outline: '1px solid color-mix(in srgb, var(--md-sys-color-primary) 35%, transparent)' } : {}),
                })}
              >
                {editingIndex === index ? (
                  <div className="flex flex-col gap-2" style={{ minWidth: '160px' }}>
                    <input
                      value={editText}
                      onChange={(e) => setEditText(e.target.value)}
                      onKeyDown={(e) => { if (e.key === 'Enter') { triggerEditMessage(index, editText); setEditingIndex(null); setEditText(''); } if (e.key === 'Escape') { setEditingIndex(null); setEditText(''); } }}
                      className="bg-transparent border-b outline-none py-1 select-text w-full"
                      style={{ borderColor: isOwn ? 'color-mix(in srgb, var(--bubble-own-text, #ffffff) 35%, transparent)' : 'var(--border-color)', color: isOwn ? 'var(--bubble-own-text, #ffffff)' : 'var(--chat-bubble-incoming-text, var(--text-main))', fontSize: orbitFs(11) }}
                      autoFocus
                    />
                    <div className="flex gap-2 justify-end select-none">
                      <button type="button" onClick={() => { setEditingIndex(null); setEditText(''); }} className="uppercase" style={{ color: isOwn ? 'color-mix(in srgb, var(--bubble-own-text, #ffffff) 75%, transparent)' : 'var(--text-dim)', fontSize: orbitFs(8) }}>{t('common.cancel')}</button>
                      <button type="button" onClick={() => { triggerEditMessage(index, editText); setEditingIndex(null); setEditText(''); }} className="uppercase font-bold" style={{ color: isOwn ? 'var(--bubble-own-text, #ffffff)' : 'var(--accent-text, var(--accent-color, #7C3AED))', fontSize: orbitFs(8) }}>{t('common.save')}</button>
                    </div>
                  </div>
                ) : quotes.length > 0 ? (
                  <div className="flex flex-col min-w-0" style={{ gap: '4px' }}>
                    {quotes.map((q, depth) => (
                      <div
                        key={`${index}-${depth}-${q.time}`}
                        className="flex w-full items-start gap-2 mb-0.5"
                        style={{
                          padding: '5px 10px',
                          backgroundColor: isOwn ? 'color-mix(in srgb, var(--bubble-own-text, #ffffff) 15%, transparent)' : 'color-mix(in srgb, var(--accent-color) 12%, transparent)',
                          borderRadius: '0 6px 6px 0',
                          borderLeft: isOwn ? '3px solid var(--bubble-own-text, #ffffff)' : '3px solid var(--accent-text, var(--accent-color))',
                        }}
                      >
                        <div className="flex-1 min-w-0">
                          <p className="truncate font-semibold flex items-center gap-1" style={{ color: isOwn ? 'var(--bubble-own-text, #ffffff)' : 'var(--accent-text, var(--accent-color))', fontSize: '12.5px', lineHeight: '1.2' }}>
                            {activeChat?.type === 'channel' && <ChannelMegaphoneIcon size={12} className="flex-shrink-0" />}
                            <span>{q.sender}</span>
                          </p>
                          <p className="truncate" style={{ color: isOwn ? 'color-mix(in srgb, var(--bubble-own-text, #ffffff) 90%, transparent)' : 'var(--chat-bubble-incoming-text, var(--text-main))', fontSize: '13px', lineHeight: '1.35', marginTop: '2px' }}>{q.text}</p>
                        </div>
                      </div>
                    ))}
                    <MessageText text={mainText} timeNode={timeBadge(msg, isMessagePinned(msg))} themeColor={isOwn ? 'var(--bubble-own-text, #ffffff)' : 'var(--accent-text, var(--accent-color))'} isOwn={isOwn} onLinkClick={handleLinkClick} />
                  </div>
                ) : (
                  <MessageText text={mainText} timeNode={timeBadge(msg, isMessagePinned(msg))} themeColor={isOwn ? 'var(--bubble-own-text, #ffffff)' : 'var(--accent-text, var(--accent-color))'} isOwn={isOwn} onLinkClick={handleLinkClick} />
                )}
              </div>
            )}

            {media.type === 'music' && (
              <div data-bubble="true">
              <AudioMessageBubble
                msg={msg}
                chatId={activeChatId || undefined}
                sharedSecret={msg.mediaKey || sharedSecret || undefined}
                bubbleRadius={customRadius}
                onContextMenu={(e) => handleContextMenu(e, msg, isOwn)}
                timeNode={timeBadge(msg, isMessagePinned(msg))}
                isOwn={isOwn}
                reactions={msg.reactions}
                onToggleReaction={(emoji) => triggerReactionMessage(msg.id || index, emoji)}
                onCancelUpload={msg.uploading ? () => {
                  cancelActiveMediaUpload(activeChatId, msg.id);
                } : undefined}
              />
              </div>
            )}

            {media.type === 'video_note' && (
              <div data-bubble="true" onContextMenu={(e) => handleContextMenu(e, msg, isOwn)}>
                <VideoNotePlayer
                  url={media.url!}
                  fileName={media.fileName}
                  sharedSecret={msg.mediaKey || sharedSecret || undefined}
                  mime={media.mime}
                  chatId={activeChatId || undefined}
                  messageId={msg.id}
                  msg={msg}
                  timeNode={timeBadge(msg, isMessagePinned(msg), true)}
                  isOwn={isOwn}
                  reactions={msg.reactions}
                  onToggleReaction={(emoji) => triggerReactionMessage(msg.id || index, emoji)}
                  onContextMenu={(e) => handleContextMenu(e, msg, isOwn)}
                  onCancelUpload={msg.uploading ? () => {
                    cancelActiveMediaUpload(activeChatId, msg.id);
                  } : undefined}
                />
              </div>
            )}

            {media.type === 'voice' && (
              <div data-bubble="true" onContextMenu={(e) => handleContextMenu(e, msg, isOwn)}>
                <VoiceMessagePlayer
                  url={media.url!}
                  fileName={media.fileName}
                  sharedSecret={msg.mediaKey || sharedSecret || undefined}
                  mime={media.mime}
                  chatId={activeChatId || undefined}
                  messageId={msg.id}
                  msg={msg}
                  timeNode={timeBadge(msg, isMessagePinned(msg))}
                  isOwn={isOwn}
                  customRadius={customRadius}
                  reactions={msg.reactions}
                  onToggleReaction={(emoji) => triggerReactionMessage(msg.id || index, emoji)}
                  onCancelUpload={msg.uploading ? () => {
                    cancelActiveMediaUpload(activeChatId, msg.id);
                  } : undefined}
                />
              </div>
            )}

            {media.type === 'file' && (
              <div data-bubble="true" onContextMenu={(e) => handleContextMenu(e, msg, isOwn)}>
                <FileMessage
                  url={media.url!}
                  fileName={media.fileName}
                  sharedSecret={msg.mediaKey || sharedSecret || undefined}
                  chatId={activeChatId || undefined}
                  messageId={msg.id}
                  size={media.size || msg.fileSize || (msg as any).size}
                  timeNode={timeBadge(msg, isMessagePinned(msg))}
                  isOwn={isOwn}
                  customRadius={customRadius}
                  isUploading={msg.uploading || msg.status === 'sending'}
                />
              </div>
            )}

            {media.type === 'call' && (
              <div data-bubble="true" onContextMenu={(e) => handleContextMenu(e, msg, isOwn)}>
                <CallMessage msg={msg} chatId={activeChatId!} onCall={handleCallPress} isOwn={isOwn} customRadius={customRadius} />
              </div>
            )}
            {media.type !== 'voice' && media.type !== 'music' && media.type !== 'video_note' && renderReactionBadges(msg, index)}
          </div>
        </div>
        )}
        </div>
      </div>
    );
  };

  return renderContent();
};
