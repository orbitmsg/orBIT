import React, { useCallback, useMemo, useState } from 'react';
import { Archive } from 'lucide-react';
import { DeveloperBadge } from '../../ui/DeveloperBadge';
import { ActionIcon } from '../../chat/ChatHeader';
import { CustomPinIcon } from '../../chat/ChatIcons';
import { Avatar } from '../../common/Avatar';
import { NotesAvatar } from '../../common/NotesAvatar';
import { BotAvatar } from '../../common/BotAvatar';
import { OnlineIndicator } from '../../common/OnlineIndicator';
import { VerifiedBadge } from '../../common/VerifiedBadge';
import { MessageStatus } from '../../MessageStatus';
import { useChatStore, isMessageOutgoing, type Chat } from '../../../store/useChatStore';
import { useAuthStore } from '../../../store/useAuthStore';
import { formatTimeOfDay } from '../../../utils/messageUtils';
import { getLastMsgDisplay } from './getLastMsgDisplay';
import { maskChatTitle } from '../../../utils/screenshotMask';

export const formatUnreadCount = (count: number): string => {
  if (count === 0) return '';
  return count.toString().replace(/\B(?=(\d{3})+(?!\d))/g, ' ');
};

export const RailFolderIcon: React.FC<{ size?: number; className?: string; style?: React.CSSProperties }> = ({
  size = 20,
  className,
  style,
}) => (
  <svg
    xmlns="http://www.w3.org/2000/svg"
    viewBox="0 0 512 512"
    width={size}
    height={size}
    className={className}
    style={style}
  >
    <path
      fill="currentColor"
      d="M64 480h384c35.3 0 64-28.7 64-64V160c0-35.3-28.7-64-64-64H288c-10.1 0-19.6-4.7-25.6-12.8l-19.2-25.6C231.1 41.5 212.1 32 192 32H64C28.7 32 0 60.7 0 96v320c0 35.3 28.7 64 64 64"
    />
  </svg>
);

export const ChatListItem = React.memo(({
  chat,
  isActive: isActiveProp,
  isPinned,
  onSelect,
  onContextMenu,
  nickname,
  myCode,
  t,
  isLightTheme,
}: {
  chat: Chat;
  isActive?: boolean;
  isPinned: boolean;
  onSelect: (id: string) => void;
  onContextMenu: (e: React.MouseEvent, id: string) => void;
  nickname: string;
  myCode?: string;
  t: any;
  isLightTheme: boolean;
}) => {
  const storeIsActive = useChatStore((s) => s.activeChatId === chat.id);
  const isActive = isActiveProp !== undefined ? isActiveProp : storeIsActive;
  const lastMsg = useChatStore(
    useCallback((s) => {
      const msgs = s.messagesByChatId[chat.id];
      return msgs && msgs.length > 0 ? msgs[msgs.length - 1] : null;
    }, [chat.id])
  );
  const timeFormat = useChatStore((s) => s.timeFormat);
  const timeStr = lastMsg ? formatTimeOfDay(lastMsg.time, timeFormat) : '';
  const myUserId = useAuthStore((s) => s.userId);
  const isOwn = isMessageOutgoing(lastMsg, myCode, nickname, chat, myUserId);
  const status = isOwn && (lastMsg?.status || lastMsg?.read) ? ((lastMsg?.status === 'read' || lastMsg?.read) ? 'read' : lastMsg?.status) : undefined;

  const rawDraft = useChatStore(
    useCallback((s) => s.draftsByChatId[chat.id], [chat.id])
  );
  const draftText = rawDraft ? rawDraft.trim() : '';
  const showDraft = !!(draftText && !isActive);

  const chatTypingUsers = useChatStore(
    useCallback((s) => s.typingByChatId[chat.id], [chat.id])
  );
  const isChatTyping = Array.isArray(chatTypingUsers) && chatTypingUsers.length > 0;
  const isScreenshotMaskActive = useChatStore((s) => s.isScreenshotMaskActive);

  const [isHovered, setIsHovered] = useState(false);

  if (chat.id === 'system_support') return null;

  const rowBg = isLightTheme
    ? isActive
      ? '#dcdcdc'
      : isHovered
      ? '#e8e8e8'
      : 'transparent'
    : isActive
    ? isHovered
      ? 'rgba(255, 255, 255, 0.12)'
      : 'rgba(255, 255, 255, 0.07)'
    : isHovered
    ? 'rgba(255, 255, 255, 0.10)'
    : 'transparent';
  const ringColor = isActive || isHovered ? (isLightTheme ? '#dcdcdc' : '#2d2d2d') : (isLightTheme ? '#f5f5f5' : '#212121');

  return (
    <div
      onClick={() => onSelect(chat.id)}
      onContextMenu={(e) => onContextMenu(e, chat.id)}
      onMouseEnter={() => setIsHovered(true)}
      onMouseLeave={() => setIsHovered(false)}
      className="rp group relative cursor-pointer select-none transition-colors duration-120 ease-out"
      style={{
        borderRadius: '12px',
        margin: '1px 8px',
        width: 'calc(100% - 16px)',
        backgroundColor: rowBg,
        border: 'none',
        outline: 'none',
        padding: '4px 8px 4px 8px',
        minHeight: 57,
        boxSizing: 'border-box',
        contentVisibility: 'auto',
        containIntrinsicSize: '57px',
        contain: 'layout style',
        position: 'relative',
        overflow: 'hidden',
        transition: 'background-color 0.12s ease',
      }}
    >
      <div className="flex justify-between items-center min-w-0">
        <div style={{ width: 49, height: 49, marginRight: 12, flexShrink: 0, position: 'relative' }}>
          {chat.id === 'notes' ? (
            <NotesAvatar className="w-[49px] h-[49px] rounded-full" style={{ borderRadius: '9999px' }} />
          ) : (chat.isDeletedAccount || chat.name === '__ORBITA_DELETED__') ? (
            <Avatar src={undefined} alt={t('profile.deleted_account', 'Удаленный аккаунт')} className="w-[49px] h-[49px] rounded-full" style={{ borderRadius: '9999px' }} />
          ) : chat.avatarUrl ? (
            <Avatar src={chat.avatarUrl} alt={chat.name} className="w-[49px] h-[49px] rounded-full" style={{ borderRadius: '9999px' }} />
          ) : chat.type === 'bot' ? (
            <BotAvatar className="w-[49px] h-[49px] rounded-full" style={{ borderRadius: '9999px' }} />
          ) : (
            <Avatar src={chat.avatarUrl} alt={chat.name} className="w-[49px] h-[49px] rounded-full" style={{ borderRadius: '9999px' }} />
          )}
          {chat.type === 'private' && chat.id !== 'notes' && !chat.isDeletedAccount && chat.name !== '__ORBITA_DELETED__' && (
            <OnlineIndicator
              online={chat.online}
              size="sm"
              ringColor={ringColor}
              color="var(--accent-color, #917bbd)"
              className="z-[2]"
              ariaLabel={chat.online ? t('userStatus.online', 'В сети') : undefined}
            />
          )}
        </div>
        <div className="flex flex-col min-w-0 flex-1" style={{ transform: 'translateY(-6px)' }}>
          <div className="flex items-center gap-1.5 mb-0.5 min-w-0">
            <div className="flex items-center gap-1 min-w-0 flex-1">
              <span
                className="text-[13.5px] font-semibold truncate whitespace-nowrap overflow-hidden text-ellipsis min-w-0"
                style={{
                  color: isActive ? 'var(--text-heading, var(--text-main))' : 'var(--text-main)',
                  fontFamily: 'inherit'
                }}
              >
                {chat.id === 'notes'
                  ? t('connectModal.notes')
                  : isScreenshotMaskActive
                  ? maskChatTitle(chat.type, t)
                  : (chat.isDeletedAccount || chat.name === '__ORBITA_DELETED__')
                  ? t('profile.deleted_account', 'Удаленный аккаунт')
                  : chat.name}
              </span>
              {(chat.isOfficial || chat.id === 'system_support') && (
                <VerifiedBadge size={16} className="flex-shrink-0" />
              )}
              {!isScreenshotMaskActive && !chat.isDeletedAccount && chat.name !== '__ORBITA_DELETED__' && (
                <DeveloperBadge
                  userId={chat.peerCode || chat.originalPeerCode || (chat.name && /^\d{8}$/.test(chat.name.trim()) ? chat.name.trim() : undefined) || (chat.type === 'private' ? chat.id : undefined)}
                  nickname={chat.name}
                  username={chat.username}
                  numericId={chat.numericId}
                  size={24}
                  style={{ pointerEvents: 'none' }}
                />
              )}
            </div>
            <div className="ml-auto flex items-center flex-shrink-0" style={{ marginRight: '0px' }}>
              {chat.type === 'group' && chat.activeCall && (
                <span
                  className="inline-flex items-center justify-center rounded-full mr-1.5"
                  style={{
                    width: '8px',
                    height: '8px',
                    backgroundColor: '#22c55e',
                    boxShadow: '0 0 6px rgba(34, 197, 94, 0.7)',
                  }}
                />
              )}
              {status && (
                <div style={{ display: 'flex', alignItems: 'center', marginRight: '2px', transform: 'translateY(-1.5px)' }}>
                  <MessageStatus
                    status={status}
                    isOwn={true}
                    color={status === 'read' ? 'var(--accent-text, var(--accent-color, #7C3AED))' : 'var(--text-dim, #757575)'}
                  />
                </div>
              )}
              {timeStr && (
                <span
                  className="text-[12px] font-medium tabular-nums whitespace-nowrap leading-none flex items-center"
                  style={{
                    color: 'var(--text-dim, #808080)',
                  }}
                >
                  {timeStr}
                </span>
              )}
            </div>
          </div>
          <div className="flex items-center min-w-0 w-full overflow-hidden">
            <div
              className="text-[13px] font-normal whitespace-nowrap overflow-hidden text-ellipsis flex-1 min-w-0"
              style={{
                color: isChatTyping
                  ? 'var(--accent-text, var(--accent-color, #7C3AED))'
                  : showDraft
                  ? 'var(--text-main)'
                  : 'var(--text-dim, #8e8e93)',
                textTransform: 'none',
                fontFamily: 'inherit',
                pointerEvents: 'none',
              }}
            >
              {isScreenshotMaskActive ? (
                <span className="truncate block min-w-0">
                  {t('settings.masked_message', 'Сообщение скрыто')}
                </span>
              ) : isChatTyping ? (
                <span className="inline-flex items-center gap-1 min-w-0 truncate font-medium" style={{ color: 'var(--accent-text, var(--accent-color))' }}>
                  <ActionIcon action={chatTypingUsers[0]?.action} />
                  <span className="truncate">
                    {(() => {
                      const first = chatTypingUsers[0];
                      const act = (first?.action || 'typing') as string;
                      if (act === 'sticker') return t('chatWindow.choosing_sticker');
                      if (act === 'video_note' || act === 'recordRound') return t('chatWindow.recording_video_note', 'записывает видеосообщение');
                      if (act === 'voice') return t('chatWindow.recording_voice');
                      return t('chatWindow.typing');
                    })()}
                  </span>
                </span>
              ) : showDraft ? (
                <span className="truncate block min-w-0">
                  <span style={{ color: '#ef4444', fontWeight: 600 }}>{t('chatWindow.draft', 'Черновик')}: </span>
                  <span>{draftText}</span>
                </span>
              ) : (
                getLastMsgDisplay(chat, lastMsg, t, isOwn)
              )}
            </div>

            {(isPinned || (chat.unreadCount ?? 0) > 0) && (
              <div className="ml-1.5 flex items-center gap-1.5 flex-shrink-0">
                {isPinned && (
                  <CustomPinIcon size={13} style={{ color: 'var(--accent-text, var(--accent-color, #7C3AED))' }} className="flex-shrink-0" />
                )}
                {(chat.unreadCount ?? 0) > 0 && (
                  <span
                    className="text-[12px] font-bold rounded-full flex-shrink-0"
                    style={{
                      backgroundColor: 'var(--accent-color, #7C3AED)',
                      color: 'var(--accent-on-color, #ffffff)',
                      padding: '1px 7px',
                      minWidth: '22px',
                      lineHeight: '1.3',
                      borderRadius: '9999px',
                      textAlign: 'center',
                    }}
                  >
                    {formatUnreadCount(chat.unreadCount!)}
                  </span>
                )}
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}, (prev, next) => {
  return (
    prev.chat.id === next.chat.id &&
    prev.chat.name === next.chat.name &&
    prev.chat.avatarUrl === next.chat.avatarUrl &&
    prev.chat.unreadCount === next.chat.unreadCount &&
    prev.chat.updatedAt === next.chat.updatedAt &&
    prev.chat.lastMsg === next.chat.lastMsg &&
    prev.chat.online === next.chat.online &&
    prev.chat.muted === next.chat.muted &&
    prev.chat.memberCount === next.chat.memberCount &&
    prev.chat.activeCall === next.chat.activeCall &&
    prev.isActive === next.isActive &&
    prev.isPinned === next.isPinned &&
    prev.nickname === next.nickname &&
    prev.myCode === next.myCode &&
    prev.isLightTheme === next.isLightTheme &&
    prev.onSelect === next.onSelect &&
    prev.onContextMenu === next.onContextMenu
  );
});

export const ArchiveListItem = React.memo(({
  archivedChats,
  onOpenArchive,
  t,
  isLightTheme,
}: {
  archivedChats: Chat[];
  onOpenArchive: () => void;
  t: any;
  isLightTheme: boolean;
}) => {
  const totalUnread = useMemo(() => {
    return archivedChats.reduce((sum, c) => sum + (c.unreadCount || 0), 0);
  }, [archivedChats]);
  const isScreenshotMaskActive = useChatStore((s) => s.isScreenshotMaskActive);
  const [isHovered, setIsHovered] = useState(false);

  return (
    <div
      onClick={onOpenArchive}
      onMouseEnter={() => setIsHovered(true)}
      onMouseLeave={() => setIsHovered(false)}
      className="rp group relative cursor-pointer select-none transition-colors duration-120 ease-out"
      style={{
        borderRadius: '12px',
        margin: '1px 8px',
        width: 'calc(100% - 16px)',
        backgroundColor: isHovered
          ? (isLightTheme ? 'rgba(0, 0, 0, 0.05)' : 'rgba(255, 255, 255, 0.08)')
          : 'transparent',
        border: 'none',
        outline: 'none',
        padding: '4px 8px 4px 8px',
        minHeight: 57,
        boxSizing: 'border-box',
        position: 'relative',
        overflow: 'hidden',
        transition: 'background-color 0.12s ease',
      }}
    >
      <div className="flex justify-between items-center min-w-0">
        <div style={{ width: 49, height: 49, marginRight: 12, flexShrink: 0, position: 'relative' }}>
          <div
            className="rounded-full"
            style={{
              width: 49,
              height: 49,
              borderRadius: '9999px',
              backgroundColor: 'var(--surface-container-strong, rgba(128, 128, 128, 0.16))',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              color: 'var(--text-main)',
            }}
          >
            <Archive size={20} strokeWidth={2.2} />
          </div>
        </div>
        <div className="flex flex-col min-w-0 flex-1" style={{ transform: 'translateY(-6px)' }}>
          <div className="flex items-center gap-1.5 mb-0.5 min-w-0">
            <span
              className="text-[14px] font-bold truncate whitespace-nowrap overflow-hidden text-ellipsis min-w-0"
              style={{
                color: 'var(--text-heading, var(--text-main))',
                fontFamily: 'inherit',
              }}
            >
              {t('common.archive', 'Архив')}
            </span>
            {totalUnread > 0 && (
              <div className="ml-auto flex items-center flex-shrink-0">
                <span
                  className="text-[12px] font-bold rounded-full flex-shrink-0"
                  style={{
                    backgroundColor: 'var(--accent-color, #7C3AED)',
                    color: 'var(--accent-on-color, #ffffff)',
                    padding: '1px 7px',
                    minWidth: '22px',
                    lineHeight: '1.3',
                    borderRadius: '9999px',
                    textAlign: 'center',
                  }}
                >
                  {formatUnreadCount(totalUnread)}
                </span>
              </div>
            )}
          </div>
          <div className="text-[13px] font-normal whitespace-nowrap overflow-hidden text-ellipsis min-w-0">
            {archivedChats.map((c, i) => {
              const hasUnread = (c.unreadCount ?? 0) > 0;
              return (
                <React.Fragment key={c.id}>
                  {i > 0 && <span style={{ color: 'var(--text-dim, #8e8e93)' }}>, </span>}
                  <span
                    style={{
                      color: hasUnread ? 'var(--text-main)' : 'var(--text-dim, #8e8e93)',
                      fontWeight: hasUnread ? 600 : 400,
                    }}
                  >
                    {c.id === 'notes'
                      ? t('connectModal.notes')
                      : isScreenshotMaskActive
                      ? maskChatTitle(c.type, t)
                      : c.name}
                  </span>
                </React.Fragment>
              );
            })}
          </div>
        </div>
      </div>
    </div>
  );
}, (prev, next) => {
  if (prev.isLightTheme !== next.isLightTheme) return false;
  if (prev.onOpenArchive !== next.onOpenArchive) return false;
  if (prev.archivedChats.length !== next.archivedChats.length) return false;
  for (let i = 0; i < prev.archivedChats.length; i++) {
    const a = prev.archivedChats[i];
    const b = next.archivedChats[i];
    if (a.id !== b.id || a.unreadCount !== b.unreadCount || a.name !== b.name) {
      return false;
    }
  }
  return true;
});
