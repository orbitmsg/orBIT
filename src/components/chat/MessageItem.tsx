import React, { useMemo, useRef, useEffect } from 'react';
import { useTranslation } from 'react-i18next';
import { DeveloperBadge } from '../ui/DeveloperBadge';
import { Pin } from 'lucide-react';
import { Message, Chat, useChatStore } from '../../store/useChatStore';
import { useAuthStore } from '../../store/useAuthStore';
import { parseReplyChain, countEmojis, formatTimeOfDay, formatPreviewText } from '../../utils/messageUtils';
import { SafeMarkdownText } from '../common/SafeMarkdownText';
import { isEmojiOnly } from '../../lib/emoji-data';
import { MessageStatus } from '../MessageStatus';
import { MessageReactions } from './ReactionBadge';
import { ChannelMegaphoneIcon } from '../common/ChannelMegaphoneIcon';
import { ForwardedMessageBlock } from './ForwardedMessageBlock';
import { isValidLinkPreview } from '../../utils/linkPreviewUtils';
import { MessageText } from './MessageText';
import { AnimatedEmoji } from './AnimatedEmoji';
import { emojiSyncManager } from '../../services/emojiSyncManager';
import { playSingleEmojiEffect } from '../../utils/reactionBurst';
import { maskPersonName } from '../../utils/screenshotMask';
import { VideoNoteQuoteThumb } from './VideoNoteQuoteThumb';

const playedSingleEmojiIds = new Set<string>();

interface MessageItemProps {
  msg: Message;
  isOwn: boolean;
  isPinned: boolean;
  onContextMenu: (e: React.MouseEvent) => void;
  themeColor: string;
  bubbleRadius: number | string;
  currentUserId?: string;
  onToggleReaction?: (emoji: string) => void;
  onQuoteClick?: (q: { id?: string; sender: string; text: string; time: string }) => void;
  isGroup?: boolean;
  isPrevSameSender?: boolean;
  onLinkClick?: (url: string) => void;
  onButtonClick?: (button: { text: string; action: string; channelId?: string; url?: string; data?: string; icon?: 'channel' | 'backup' | 'help' | 'link' }) => void;
  onSenderClick?: (senderId?: string, senderName?: string) => void;
  activeChat?: Chat;
  onRetry?: (messageId: string) => void;
}

export const MessageItem: React.FC<MessageItemProps> = React.memo(
  ({ msg, isOwn, isPinned, onContextMenu, themeColor, bubbleRadius, currentUserId, onToggleReaction, onQuoteClick, isGroup = false, isPrevSameSender = false, onLinkClick, onButtonClick, onSenderClick, activeChat: activeChatProp, onRetry }) => {
    const { t } = useTranslation();
    const myCode = useChatStore((s) => s.myCode);
    const myNickname = useAuthStore((s) => s.nickname);
    const storeActiveChat = useChatStore((s) => s.chats.find(c => c.id === s.activeChatId));
    const activeChat = activeChatProp || storeActiveChat;
    const emojiAutoplayChat = useChatStore((s) => s.emojiAutoplayChat);
    const chatElementAnimations = useChatStore((s) => s.chatElementAnimations);
    const timeFormat = useChatStore((s) => s.timeFormat);
    const isScreenshotMaskActive = useChatStore((s) => s.isScreenshotMaskActive);
    const isEmojiAnimationEnabled = Boolean(emojiAutoplayChat && chatElementAnimations !== false);
    const parsed = useMemo(() => parseReplyChain(msg.text), [msg.text]);
    const isEmoji = useMemo(() => isEmojiOnly(parsed.body) && parsed.body.trim().length > 0, [parsed.body]);
    const emojiCount = useMemo(() => (isEmoji ? countEmojis(parsed.body) : 0), [parsed.body, isEmoji]);

    const timeStr = useMemo(() => formatTimeOfDay(msg.time, timeFormat), [msg.time, timeFormat]);

    const bubbleFontSize = useMemo(() => {
      if (isEmoji) {
        if (emojiCount === 1) return '48px';
        if (emojiCount <= 3) return '32px';
        return '24px';
      }
      return 'inherit';
    }, [isEmoji, emojiCount]);

    const isChannel = activeChat?.type === 'channel';

    const msgReactions = msg.reactions;
    const hasReactions = Boolean(msgReactions && Object.keys(msgReactions).some((k) => !k.startsWith('_') && Array.isArray(msgReactions[k]) && msgReactions[k]!.length > 0));
    const hasLinkPreview = Boolean(
      msg.linkPreview &&
      isValidLinkPreview(msg.linkPreview)
    );

    const isStickerEmoji = isEmoji && (emojiCount === 1 || emojiCount === 2) && !hasLinkPreview && parsed.quotes.length === 0 && !msg.forwardedFrom;
    const isSingleEmoji = isStickerEmoji && emojiCount === 1;
    const singleEmojiRef = useRef<HTMLDivElement>(null);

    useEffect(() => {
      if (!isSingleEmoji || !isEmojiAnimationEnabled || !msg.id) return;
      if (playedSingleEmojiIds.has(msg.id)) return;
      const msgTs = typeof msg.time === 'number' ? msg.time : new Date(msg.time).getTime();
      const ageMs = Date.now() - msgTs;
      if (!Number.isFinite(msgTs) || ageMs < -2000 || ageMs > 4000) return;

      playedSingleEmojiIds.add(msg.id);
      const timer = setTimeout(() => {
        if (singleEmojiRef.current) {
          playSingleEmojiEffect(parsed.body.trim(), singleEmojiRef.current, isOwn);
        }
      }, 120);
      return () => clearTimeout(timer);
    }, [isSingleEmoji, isEmojiAnimationEnabled, msg.id, msg.time, parsed.body, isOwn]);

    const emojiMatches = useMemo(() => {
      if (!isStickerEmoji) return [];
      return parsed.body.match(/(\p{Extended_Pictographic}(?:[\uFE0E\uFE0F]|[\u{1F3FB}-\u{1F3FF}]|\u200D\p{Extended_Pictographic})*|[\u{1F1E6}-\u{1F1FF}]{2})/gu) || [parsed.body.trim()];
    }, [isStickerEmoji, parsed.body]);

    const timeBadge = (
      <span
        className="tabular-nums select-none message-time-badge"
        style={{
          color: isStickerEmoji
            ? 'var(--text-main)'
            : isOwn
            ? 'color-mix(in srgb, var(--bubble-own-text, #ffffff) 88%, transparent)'
            : 'var(--text-dim)',
          fontSize: '11px',
          display: 'inline-flex',
          alignItems: 'center',
          lineHeight: 1,
          userSelect: 'none',
          WebkitUserSelect: 'none',
        }}
      >
        {msg.isEdited && (
          <span style={{ marginRight: '4px', opacity: 0.75, fontSize: '10px', fontStyle: 'italic', userSelect: 'none', WebkitUserSelect: 'none' }}>
            {t('chatWindow.edited')}
          </span>
        )}
        <span style={{ userSelect: 'none', WebkitUserSelect: 'none' }}>{timeStr}</span>
        {isOwn && (
          <span
            style={{
              display: 'inline-flex',
              width: isStickerEmoji ? 'auto' : (msg.status === 'failed' || msg.status === 'error') ? '20px' : '26px',
              minWidth: isStickerEmoji ? 'auto' : (msg.status === 'failed' || msg.status === 'error') ? '20px' : '26px',
              marginLeft: isStickerEmoji ? '5px' : undefined,
              flexShrink: 0,
              justifyContent: 'flex-end',
              userSelect: 'none',
              WebkitUserSelect: 'none',
            }}
          >
            <MessageStatus
              status={
                (msg.status === 'failed' || msg.status === 'error')
                  ? 'failed'
                  : msg.status === 'read' || (!msg.uploading && msg.read)
                  ? 'read'
                  : msg.status === 'delivered'
                  ? 'delivered'
                  : msg.status === 'sent'
                  ? 'sent'
                  : msg.uploading || msg.status === 'sending' || msg.status === 'pending'
                  ? 'sending'
                  : 'sent'
              }
              isOwn={isOwn}
              color={isStickerEmoji ? 'var(--text-main)' : isOwn ? 'var(--bubble-own-text, #ffffff)' : undefined}
              onRetry={(msg.status === 'failed' || msg.status === 'error') && onRetry ? () => onRetry(msg.id || '') : undefined}
            />
          </span>
        )}
      </span>
    );

    const isShortMessage = (parsed.body.length < 35 && !parsed.quotes.length && !msg.linkPreview);

    return (
      <div
        onContextMenu={onContextMenu}
        data-message="true"
        data-message-id={msg.id}
        className={`group relative flex flex-col ${isOwn ? 'items-end' : 'items-start'}`}
        style={{ transformOrigin: isOwn ? 'top right' : 'top left', overflow: 'visible' }}
      >
        <div
          className="flex flex-col"
          style={{
            width: 'fit-content',
            minWidth: hasReactions ? (isOwn ? 140 : 120) : (isStickerEmoji ? 'auto' : 50),
            maxWidth: hasLinkPreview ? 'min(480px, 85vw)' : 'min(440px, 75vw)',
            overflow: 'visible',
          }}
        >
          <div
            data-bubble={isStickerEmoji ? undefined : 'true'}
            className="w-full relative flex flex-col"
            style={{
              padding: isStickerEmoji ? '0px' : isEmoji ? '5px 11px 5px 11px' : '6.5px 12px 6.5px 11px',
              borderRadius: isStickerEmoji ? '0px' : bubbleRadius,
              boxSizing: 'border-box',
              background: isStickerEmoji
                ? 'transparent'
                : isOwn
                ? 'var(--chat-bubble-own-bg, var(--accent-color, #7C3AED))'
                : 'var(--chat-bubble-incoming-bg, var(--surface-container))',
              transition: 'background 0.15s ease',
              color: isOwn
                ? 'var(--bubble-own-text, #ffffff)'
                : 'var(--chat-bubble-incoming-text, var(--text-main))',
              fontSize: isStickerEmoji ? (isSingleEmoji ? '116px' : '64px') : bubbleFontSize,
              overflow: 'visible',
            }}
          >
            {!isOwn && isGroup && msg.sender && !isPrevSameSender && (() => {
              const sMember = activeChat?.members?.find(
                (m) =>
                  (m.userId && m.userId === msg.senderId) ||
                  ((m as any).userCode && (m as any).userCode === msg.senderId) ||
                  ((m as any).user_code && (m as any).user_code === msg.senderId) ||
                  ((m as any).user_id && (m as any).user_id === msg.senderId) ||
                  (m.nickname && msg.sender && m.nickname === msg.sender)
              );
              const sDisplayName = sMember?.nickname || msg.sender;
              const isSenderOwner = Boolean(
                sMember?.role === 'owner' ||
                (activeChat?.creatorCode && (activeChat.creatorCode === msg.senderId || activeChat.creatorCode === (msg as any).senderUserId || activeChat.creatorCode === (msg as any).senderCode)) ||
                (activeChat?.creatorId && (activeChat.creatorId === msg.senderId || activeChat.creatorId === (msg as any).senderUserId)) ||
                activeChat?.members?.some((m) => {
                  const mId = m.userId || (m as any).userCode || (m as any).user_code;
                  const sId = msg.senderId || (msg as any).senderUserId || (msg as any).senderCode;
                  return Boolean(mId && sId && mId === sId && m.role === 'owner');
                })
              );
              const isSenderAdmin = !isSenderOwner && Boolean(
                sMember?.role === 'admin' ||
                activeChat?.members?.some((m) => {
                  const mId = m.userId || (m as any).userCode || (m as any).user_code;
                  const sId = msg.senderId || (msg as any).senderUserId || (msg as any).senderCode;
                  return Boolean(mId && sId && mId === sId && m.role === 'admin');
                })
              );

              return (
                <div
                  className="flex items-center mb-1"
                  style={{
                    width: 'fit-content',
                    maxWidth: '100%',
                  }}
                >
                  <span
                    onClick={(e) => {
                      e.stopPropagation();
                      if (window.getSelection()?.toString()?.trim()) return;
                      onSenderClick?.((msg as any).senderCode || (sMember as any)?.userCode || (sMember as any)?.user_code || msg.senderId, sDisplayName);
                    }}
                    className="font-semibold select-text cursor-text hover:underline"
                    style={{
                      color: 'var(--accent-text, var(--accent-color, #7C3AED))',
                      fontSize: '12.5px',
                      lineHeight: '1.2',
                      userSelect: 'text',
                      WebkitUserSelect: 'text',
                      whiteSpace: 'nowrap',
                      overflow: 'hidden',
                      textOverflow: 'ellipsis',
                      maxWidth: 380,
                    }}
                  >
                    {isScreenshotMaskActive ? maskPersonName(sDisplayName, t('settings.masked_user', 'Пользователь')) : sDisplayName}
                  </span>
                  {isSenderOwner && (
                    <span
                      className="ml-1.5 px-2 py-0.5 rounded-full text-[10px] font-semibold flex-shrink-0 select-none inline-flex items-center"
                      style={{
                        backgroundColor: 'var(--accent-color, #7C3AED)',
                        color: '#ffffff',
                        lineHeight: 1.2,
                        userSelect: 'none',
                        WebkitUserSelect: 'none',
                      }}
                    >
                      {(sMember as any)?.customTitle || (sMember as any)?.roleTitle || t('lobby.role_owner', 'Владелец')}
                    </span>
                  )}
                  {isSenderAdmin && (
                    <span
                      className="ml-1.5 px-2 py-0.5 rounded-full text-[10px] font-semibold flex-shrink-0 select-none inline-flex items-center"
                      style={{
                        backgroundColor: '#4a4d57',
                        color: '#ffffff',
                        lineHeight: 1.2,
                        userSelect: 'none',
                        WebkitUserSelect: 'none',
                      }}
                    >
                      {(sMember as any)?.customTitle || (sMember as any)?.roleTitle || t('lobby.role_admin', 'Админ')}
                    </span>
                  )}
                </div>
              );
            })()}

            {msg.forwardedFrom && (
              <div className="mb-1">
                <ForwardedMessageBlock forwarded={msg.forwardedFrom} isOwn={isOwn} themeColor={themeColor} />
              </div>
            )}

            {parsed.quotes.length > 0 && (
              <div className="flex flex-col min-w-0 mb-1" style={{ gap: '4px' }}>
                {parsed.quotes.map((q, depth) => (
                  <div
                    key={`${depth}-${q.time}`}
                    onClick={(e) => {
                      e.stopPropagation();
                      if (window.getSelection()?.toString()?.trim()) return;
                      onQuoteClick?.(q);
                    }}
                    className="flex w-full items-start gap-2 cursor-pointer hover:opacity-85 transition-opacity"
                    style={{
                      padding: '5px 10px',
                      backgroundColor: isOwn ? 'color-mix(in srgb, var(--bubble-own-text, #ffffff) 15%, transparent)' : 'color-mix(in srgb, var(--accent-color) 12%, transparent)',
                      borderRadius: '0 6px 6px 0',
                      borderLeft: isOwn ? '3px solid var(--bubble-own-text, #ffffff)' : '3px solid var(--accent-text, var(--accent-color))',
                    }}
                  >
                    <div className="flex-1 min-w-0">
                      <div className="flex items-center gap-1">
                        {isChannel && <ChannelMegaphoneIcon size={12} className="flex-shrink-0 select-none" />}
                        <p
                          className="truncate font-semibold select-text cursor-text"
                          style={{
                            color: isOwn ? 'var(--bubble-own-text, #ffffff)' : 'var(--accent-text, var(--accent-color))',
                            fontSize: '12.5px',
                            lineHeight: '1.2',
                            userSelect: 'text',
                            WebkitUserSelect: 'text',
                          }}
                        >
                          {isScreenshotMaskActive ? maskPersonName(q.sender, t('settings.masked_user', 'Пользователь')) : q.sender}
                        </p>
                        {!isScreenshotMaskActive && (
                          <span className="select-none inline-flex items-center">
                            <DeveloperBadge
                              userId={
                                (q as any).senderId ||
                                (q.sender && /^\d{8}$/.test(q.sender.trim()) ? q.sender.trim() : undefined) ||
                                (q.sender === activeChat?.name ? (activeChat?.peerCode || activeChat?.id) : undefined) ||
                                (q.sender === myNickname || q.sender === currentUserId ? myCode : (activeChat?.peerCode || myCode))
                              }
                              size={18}
                            />
                          </span>
                        )}
                      </div>
                      <p
                        className="truncate select-text cursor-text"
                        style={{
                          color: isOwn ? 'color-mix(in srgb, var(--bubble-own-text, #ffffff) 90%, transparent)' : 'var(--chat-bubble-incoming-text, var(--text-main))',
                          fontSize: '13px',
                          lineHeight: '1.35',
                          marginTop: '2px',
                          userSelect: 'text',
                          WebkitUserSelect: 'text',
                        }}
                      >
                        {/^\[VideoNote\]/i.test(q.text.trim()) ? (
                          <span className="inline-flex items-center gap-1.5 align-middle">
                            <VideoNoteQuoteThumb chatId={activeChat?.id} messageId={q.id} size={15} />
                            <span>{t('chatWindow.video_note', 'Видеосообщение')}</span>
                          </span>
                        ) : (
                          <SafeMarkdownText
                            text={formatPreviewText(q.text, t) || t('chatWindow.media_items', 'Медиа')}
                            themeColor={isOwn ? 'var(--bubble-own-text, #ffffff)' : 'var(--accent-text, var(--accent-color))'}
                            onLinkClick={onLinkClick}
                            singleLine={true}
                          />
                        )}
                      </p>
                    </div>
                  </div>
                ))}
              </div>
            )}

            {isStickerEmoji ? (
              <div
                className={`relative w-fit flex flex-col ${isOwn ? 'items-end' : 'items-start'} group select-none`}
                style={{ padding: '0px', overflowAnchor: 'none', overflow: 'visible' }}
              >
                <div
                  className="relative flex items-center justify-center select-none"
                  style={{
                    overflow: 'visible',
                    width: isSingleEmoji ? 116 : 'auto',
                    height: isSingleEmoji ? 116 : 64,
                  }}
                >
                  {isSingleEmoji ? (
                    <div
                      ref={singleEmojiRef}
                      className={`w-[116px] h-[116px] flex items-center justify-center select-none ${isEmojiAnimationEnabled ? 'cursor-pointer active:scale-[0.98] transition-transform' : ''}`}
                      onClick={(e) => {
                        e.stopPropagation();
                        if (isEmojiAnimationEnabled) {
                          if (msg.id) emojiSyncManager.replayAll(msg.id);
                          playSingleEmojiEffect(parsed.body.trim(), e.currentTarget, isOwn);
                        }
                      }}
                    >
                      <AnimatedEmoji
                        emoji={parsed.body.trim()}
                        size={116}
                        autoplay={isEmojiAnimationEnabled}
                        staticOnly={!isEmojiAnimationEnabled}
                        loop={false}
                        syncId={isEmojiAnimationEnabled ? msg.id : undefined}
                      />
                    </div>
                  ) : (
                    <div className="flex items-center gap-1.5 select-none h-[64px]">
                      {emojiMatches.slice(0, 2).map((char, idx) => (
                        <AnimatedEmoji
                          key={`double-emoji-${idx}`}
                          emoji={char}
                          size={64}
                          staticOnly={true}
                          autoplay={false}
                          loop={false}
                        />
                      ))}
                    </div>
                  )}

                  <div
                    className="absolute select-none tabular-nums opacity-0 group-hover:opacity-100 group-[.selected]:opacity-100 group-active:opacity-100 transition-opacity duration-150 message-time-badge tg-media-time-pill"
                    style={{
                      position: 'absolute',
                      bottom: isSingleEmoji ? '15px' : '10px',
                      right: isOwn ? 'calc(100% + 10px)' : undefined,
                      left: !isOwn ? 'calc(100% + 10px)' : undefined,
                      fontSize: '11px',
                      display: 'inline-flex',
                      alignItems: 'center',
                      lineHeight: 1,
                      zIndex: 2,
                      userSelect: 'none',
                      WebkitUserSelect: 'none',
                      whiteSpace: 'nowrap',
                    }}
                  >
                    {timeBadge}
                  </div>
                </div>

                {hasReactions && (
                  <div className="mt-1">
                    <MessageReactions
                      reactions={msg.reactions}
                      onToggleReaction={(emoji) => onToggleReaction?.(emoji)}
                      isOwn={isOwn}
                      activeChatId={activeChat?.id}
                      isChannel={isChannel}
                      isSmallMessage={true}
                    />
                  </div>
                )}
              </div>
            ) : (
              <>
                <MessageText
                  text={parsed.body}
                  timeNode={(!hasLinkPreview && !hasReactions) ? timeBadge : undefined}
                  themeColor={isOwn ? 'var(--bubble-own-text, #ffffff)' : 'var(--accent-text, var(--accent-color))'}
                  isOwn={isOwn}
                  isEmojiOnly={isEmoji}
                  emojiCount={emojiCount}
                  syncId={msg.id}
                  onLinkClick={onLinkClick}
                />

              {hasLinkPreview && (
                <div
                  onClick={(e) => {
                    e.stopPropagation();
                    if (window.getSelection()?.toString()?.trim()) return;
                    if (onLinkClick && msg.linkPreview?.url) {
                      onLinkClick(msg.linkPreview.url);
                    }
                  }}
                  className="flex flex-col w-full min-w-0 mt-2 cursor-pointer hover:opacity-90 transition-opacity"
                  style={{
                    padding: '8px 12px',
                    backgroundColor: isOwn ? 'color-mix(in srgb, var(--bubble-own-text, #ffffff) 12%, transparent)' : 'color-mix(in srgb, var(--accent-color) 10%, var(--surface-container-soft, transparent))',
                    borderRadius: '0 8px 8px 0',
                    borderLeft: isOwn ? '3px solid color-mix(in srgb, var(--bubble-own-text, #ffffff) 75%, transparent)' : '3px solid var(--accent-text, var(--accent-color))',
                  }}
                >
                  {msg.linkPreview!.siteName && (
                    <span
                      className="font-bold text-[12.5px] mb-0.5 truncate select-text cursor-text"
                      style={{ color: isOwn ? 'var(--bubble-own-text, #ffffff)' : 'var(--accent-text, var(--accent-color))' }}
                    >
                      {msg.linkPreview!.siteName}
                    </span>
                  )}
                  {msg.linkPreview!.title &&
                    (!msg.linkPreview!.siteName ||
                      msg.linkPreview!.title.trim().toLowerCase() !== msg.linkPreview!.siteName.trim().toLowerCase()) && (
                    <span
                      className="font-bold text-[13.5px] leading-snug mb-1 line-clamp-2 select-text cursor-text"
                      style={{ color: isOwn ? 'var(--bubble-own-text, #ffffff)' : 'var(--chat-bubble-incoming-text, var(--text-main))' }}
                    >
                      {msg.linkPreview!.title}
                    </span>
                  )}
                  {msg.linkPreview!.description && (
                    <span
                      className="text-[12.5px] leading-normal mb-1.5 opacity-90 line-clamp-4 select-text cursor-text"
                      style={{ color: isOwn ? 'color-mix(in srgb, var(--bubble-own-text, #ffffff) 85%, transparent)' : 'var(--text-dim)' }}
                    >
                      {msg.linkPreview!.description}
                    </span>
                  )}
                  {msg.linkPreview!.image && (
                    <img
                      src={msg.linkPreview!.image}
                      alt=""
                      decoding="async"
                      loading="lazy"
                      className="w-full max-h-72 object-cover rounded-md mt-1"
                      onError={(e) => (e.currentTarget.style.display = 'none')}
                    />
                  )}
                </div>
              )}

              {hasLinkPreview && !hasReactions && (
                <div
                  className="flex justify-end items-center select-none message-time-badge"
                  style={{
                    marginRight: isOwn ? '-9px' : '-7px',
                    marginBottom: '-4.5px',
                    marginTop: '4px',
                    userSelect: 'none',
                    WebkitUserSelect: 'none',
                  }}
                >
                  {timeBadge}
                </div>
              )}

              {hasReactions && (
                <div
                  className="flex items-end justify-between mt-1 w-full select-none"
                  style={{
                    userSelect: 'none',
                    WebkitUserSelect: 'none',
                    gap: '10px',
                    flexWrap: 'nowrap',
                  }}
                >
                  <MessageReactions
                    reactions={msg.reactions}
                    onToggleReaction={(emoji) => onToggleReaction?.(emoji)}
                    isOwn={isOwn}
                    activeChatId={activeChat?.id}
                    isChannel={isChannel}
                    isSmallMessage={isShortMessage}
                  />
                  <div
                    className="flex-shrink-0 select-none message-time-badge ml-auto"
                    style={{
                      display: 'inline-flex',
                      alignItems: 'center',
                      userSelect: 'none',
                      WebkitUserSelect: 'none',
                      lineHeight: 1,
                      alignSelf: 'flex-end',
                      marginRight: isOwn ? '-9px' : '0px',
                      marginBottom: isOwn ? '-4.5px' : '0px',
                    }}
                  >
                    {timeBadge}
                  </div>
                </div>
              )}
            </>
          )}
        </div>

            {msg.buttons && msg.buttons.length > 0 && (
              <div className="flex flex-col w-full select-none" style={{ marginTop: '5px', gap: '5px' }}>
                {msg.buttons.map((btn, bIdx) => (
                  <button
                    key={bIdx}
                    onClick={(e) => {
                      e.stopPropagation();
                      onButtonClick?.(btn);
                    }}
                    aria-label={btn.text}
                    className="w-full flex items-center justify-center px-3.5 py-2 rounded-xl text-[13px] font-semibold transition-all cursor-pointer shadow-sm active:scale-[0.98]"
                    style={{
                      backgroundColor: 'color-mix(in srgb, var(--surface-container) 82%, var(--accent-color) 18%)',
                      color: 'var(--text-main)',
                      border: '1px solid var(--border-color)',
                      outline: 'none',
                      backdropFilter: 'blur(8px)',
                    }}
                    onMouseEnter={(e) => {
                      e.currentTarget.style.backgroundColor = 'color-mix(in srgb, var(--surface-container) 70%, var(--accent-color) 30%)';
                    }}
                    onMouseLeave={(e) => {
                      e.currentTarget.style.backgroundColor = 'color-mix(in srgb, var(--surface-container) 82%, var(--accent-color) 18%)';
                    }}
                  >
                    <span className="truncate">{btn.text}</span>
                  </button>
                ))}
              </div>
            )}
          </div>
        {isPinned && (
          <Pin
            size={10}
            style={{ color: 'var(--accent-text, var(--accent-color, #7C3AED))' }}
            className="mt-1 select-none"
          />
        )}
      </div>
    );
  },
  (prev, next) =>
    prev.msg.id === next.msg.id &&
    prev.msg.status === next.msg.status &&
    prev.msg.text === next.msg.text &&
    prev.msg.reactions === next.msg.reactions &&
    prev.msg.time === next.msg.time &&
    prev.isOwn === next.isOwn &&
    prev.isPinned === next.isPinned &&
    prev.isPrevSameSender === next.isPrevSameSender &&
    prev.bubbleRadius === next.bubbleRadius &&
    prev.currentUserId === next.currentUserId &&
    prev.onButtonClick === next.onButtonClick
);