import React from 'react';
import { useTranslation } from 'react-i18next';
import { ArrowLeft, Hash, Volume2, MoreVertical } from 'lucide-react';
import { useChatStore, type Chat, type ChatAction, type ChatTypingUser } from '../../store/useChatStore';
import { useConnectionStore } from '../../store/useConnectionStore';
import { Avatar } from '../common/Avatar';
import { NotesAvatar } from '../common/NotesAvatar';
import { BotAvatar } from '../common/BotAvatar';
import { OnlineIndicator } from '../common/OnlineIndicator';
import { VerifiedBadge } from '../common/VerifiedBadge';
import { DeveloperBadge } from '../ui/DeveloperBadge';
import { ChannelMegaphoneIcon } from '../common/ChannelMegaphoneIcon';
import { GroupUsersIcon } from '../common/GroupUsersIcon';
import { ActiveCallBar } from '../call/ActiveCallBar';
import { formatLastSeen } from '../../utils/messageUtils';
import { maskChatTitle } from '../../utils/screenshotMask';

interface ChatHeaderProps {
  headerRef: React.RefObject<HTMLDivElement | null>;
  activeChatId: string | null;
  activeChat: Chat | null | undefined;
  activeChannelName?: string;
  isMobileView?: boolean;
  onBack?: () => void;
  isOnline: boolean;
  otherUserTyping: boolean;
  otherUserAction?: ChatAction;
  groupTypingUsers?: ChatTypingUser[];
  isServerConnected: boolean;
  voiceCallsEnabled: boolean;
  onAudioCallPress: () => void;
  onAddMember?: () => void;
  onProfileClick: () => void;
  isSelectionMode?: boolean;
}

export const TypingDots: React.FC = React.memo(() => (
  <span className="orbita-typing-dots" aria-hidden="true">
    <span className="orbita-typing-dot" />
    <span className="orbita-typing-dot" />
    <span className="orbita-typing-dot" />
  </span>
));

export const StickerMorphIcon: React.FC = React.memo(() => (
  <span className="sticker-icon-a" aria-hidden="true" />
));

export const VoiceWaveIcon: React.FC = React.memo(() => (
  <span className="voice-icon-a" aria-hidden="true">
    <span />
    <span />
    <span />
    <span />
  </span>
));

export const ActionIcon: React.FC<{ action?: ChatAction }> = React.memo(({ action }) => {
  if (action === 'sticker') return <StickerMorphIcon />;
  if (action === 'voice') return <VoiceWaveIcon />;
  return <TypingDots />;
});

export const ChatHeader: React.FC<ChatHeaderProps> = ({
  headerRef,
  activeChatId,
  activeChat,
  activeChannelName,
  isMobileView,
  onBack,
  isOnline,
  otherUserTyping,
  otherUserAction,
  groupTypingUsers,
  isServerConnected,
  voiceCallsEnabled,
  onAudioCallPress,
  onProfileClick,
  isSelectionMode = false,
}) => {
  const { t } = useTranslation();
  const isScreenshotMaskActive = useChatStore((s) => s.isScreenshotMaskActive);
  const networkStatus = useConnectionStore((s) => s.networkStatus);
  const isLobby = Boolean(activeChatId?.startsWith('lobby_') || activeChat?.id?.startsWith('lobby_') || (activeChat as any)?.isLobby);
  const cleanChannel = activeChannelName
    ? (activeChannelName.replace(/^#+/, '').trim() === 'основной' ? 'Основной чат' : activeChannelName.replace(/^#+/, '').trim())
    : activeChat?.name;

  return (
    <div
      ref={headerRef as any}
      className="sticky top-0 z-20 w-full pointer-events-none"
      style={{
        backgroundColor: 'transparent',
        overflow: 'visible',
        padding: isMobileView ? '8px 10px 0 10px' : '8px 16px 0 16px',
      }}
    >
      <header
        className="flex justify-center w-full relative z-10"
        style={{
          padding: 0,
          opacity: isSelectionMode ? 0 : 1,
          pointerEvents: isSelectionMode ? 'none' : 'auto',
          transition: 'opacity 0.14s ease',
        }}
      >
        <div
          className="flex items-center justify-between w-full"
          style={{
            maxWidth: isMobileView ? '100%' : '720px',
            backgroundColor: 'var(--tg-menu-bg, rgba(33, 33, 33, 0.72))',
            backdropFilter: 'var(--tg-menu-backdrop-filter, blur(50px)) saturate(1.4)',
            WebkitBackdropFilter: 'var(--tg-menu-backdrop-filter, blur(50px)) saturate(1.4)',
            boxShadow: 'var(--tg-menu-shadow, 0 8px 28px rgba(0, 0, 0, 0.35))',
            border: 'none',
            borderRadius: '9999px',
            padding: isMobileView ? '4px 6px 4px 6px' : '4px 14px 4px 5px',
            minHeight: '48px',
            height: '48px',
            margin: '0 auto',
            boxSizing: 'border-box',
            transform: 'translateZ(0)',
            willChange: 'transform',
          }}
        >
          <div
            className="flex items-center gap-2.5 flex-1 min-w-0"
            onClick={() => {
              if (window.getSelection()?.toString()?.trim()) return;
              onProfileClick();
            }}
            style={{ cursor: 'pointer' }}
          >
            {isMobileView && onBack && (
              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  onBack();
                }}
                aria-label={t('chatWindow.back')}
                className="tg-btn-icon h-8 w-8"
              >
                <ArrowLeft size={18} />
              </button>
            )}
            <div className="relative flex-shrink-0">
              {activeChatId === 'notes' ? (
                <NotesAvatar className="w-[38px] h-[38px] rounded-full" style={{ borderRadius: '9999px' }} />
              ) : (activeChat?.isDeletedAccount || activeChat?.name === '__ORBITA_DELETED__') ? (
                <Avatar src={undefined} alt={t('profile.deleted_account', 'Удаленный аккаунт')} className="w-[38px] h-[38px] rounded-full flex-shrink-0" style={{ borderRadius: '9999px' }} />
              ) : activeChat?.avatarUrl ? (
                <Avatar src={activeChat?.avatarUrl} alt={activeChat?.name} className="w-[38px] h-[38px] rounded-full flex-shrink-0" style={{ borderRadius: '9999px' }} />
              ) : activeChat?.type === 'bot' ? (
                <BotAvatar className="w-[38px] h-[38px] rounded-full" style={{ borderRadius: '9999px' }} />
              ) : (
                <Avatar src={activeChat?.avatarUrl} alt={activeChat?.name} className="w-[38px] h-[38px] rounded-full flex-shrink-0" style={{ borderRadius: '9999px' }} />
              )}
              {(!activeChat?.type || activeChat.type === 'private') && activeChatId !== 'notes' && !activeChat?.isDeletedAccount && activeChat?.name !== '__ORBITA_DELETED__' && (
                <OnlineIndicator
                  online={isOnline}
                  size="xs"
                  ringColor="var(--bg-secondary, #212121)"
                  ariaLabel={t('chatWindow.online')}
                />
              )}
            </div>
            <div className="flex flex-col min-w-0 flex-1 justify-center" style={{ gap: '1px' }}>
              <div className="flex items-center gap-1.5 min-w-0">
                {activeChat?.type === 'channel' && (
                  <ChannelMegaphoneIcon size={16} className="flex-shrink-0 text-[var(--accent-text,var(--accent-color))] select-none" style={{ marginRight: 2 }} />
                )}
                {activeChat?.type === 'group' && (
                  activeChannelName ? (
                    activeChannelName.toLowerCase().includes('голос') || activeChannelName.toLowerCase().includes('voice') ? (
                      <Volume2 size={18} className="flex-shrink-0 text-[#80848e] select-none" style={{ marginRight: 2 }} />
                    ) : (
                      <Hash size={18} className="flex-shrink-0 text-[#80848e] select-none" style={{ marginRight: 2 }} />
                    )
                  ) : (
                    <GroupUsersIcon size={16} className="flex-shrink-0 text-[var(--accent-text,var(--accent-color))] select-none" style={{ marginRight: 2 }} />
                  )
                )}
                <h2
                  className="font-semibold text-[14.5px] truncate select-text cursor-text m-0"
                  onClick={(e) => {
                    if (window.getSelection()?.toString()?.trim()) {
                      e.stopPropagation();
                    }
                  }}
                  style={{ color: 'var(--text-heading, var(--text-main))', lineHeight: '18px', userSelect: 'text', WebkitUserSelect: 'text' }}
                >
                  {activeChatId === 'notes'
                    ? t('connectModal.notes')
                    : isScreenshotMaskActive
                    ? maskChatTitle(activeChat?.type, t)
                    : (activeChat?.isDeletedAccount || activeChat?.name === '__ORBITA_DELETED__')
                    ? t('profile.deleted_account', 'Удаленный аккаунт')
                    : cleanChannel}
                </h2>
                {!activeChat?.isDeletedAccount && activeChat?.name !== '__ORBITA_DELETED__' && (activeChat?.isOfficial || activeChatId === 'system_support') && (
                  <VerifiedBadge size={18} className="flex-shrink-0" />
                )}
                {!isScreenshotMaskActive && !activeChat?.isDeletedAccount && activeChat?.name !== '__ORBITA_DELETED__' && (
                  <DeveloperBadge
                    userId={activeChat?.peerCode || activeChat?.originalPeerCode || (activeChat?.name && /^\d{8}$/.test(activeChat.name.trim()) ? activeChat.name.trim() : undefined) || (activeChat?.type === 'private' ? (activeChatId ?? undefined) : undefined)}
                    nickname={activeChat?.name}
                    username={activeChat?.username}
                    numericId={activeChat?.numericId}
                    size={20}
                  />
                )}
                {activeChat?.type === 'channel' && activeChat.isOfficial && (
                  <span
                    className="px-2 py-0.5 rounded-full text-[10px] font-bold uppercase tracking-wider flex-shrink-0"
                    style={{
                      backgroundColor: 'color-mix(in srgb, var(--accent-color) 16%, transparent)',
                      color: 'var(--accent-text, var(--accent-color))',
                    }}
                  >
                    {t('channel.official')}
                  </span>
                )}
              </div>
              <div className="select-none leading-[16px] truncate whitespace-nowrap overflow-hidden min-w-0" style={{ userSelect: 'none', WebkitUserSelect: 'none' }}>
                {activeChatId === 'notes' ? null : activeChat?.type === 'channel' ? (
                  <span className="text-[12.5px] font-normal text-[var(--text-dim,#aaaaaa)]">
                    {activeChat.subscribersCount
                      ? `${activeChat.subscribersCount.toLocaleString('ru-RU')} ${(() => { const n = activeChat.subscribersCount || 0; const m10 = n % 10; const m100 = n % 100; if (m10 === 1 && m100 !== 11) return 'подписчик'; if (m10 >= 2 && m10 <= 4 && (m100 < 10 || m100 >= 20)) return 'подписчика'; return 'подписчиков'; })()}`
                      : t('channel.subscribers_none', 'подписчиков пока нет')}
                  </span>
                ) : activeChat?.type === 'group' ? (
                  groupTypingUsers && groupTypingUsers.length > 0 ? (
                    <span className="text-[12.5px] font-medium text-[var(--accent-text,var(--accent-color))] inline-flex items-center gap-1.5">
                      <span>
                        {(() => {
                          const count = groupTypingUsers.length;
                          const first = groupTypingUsers[0];
                          const act = first.action || 'typing';
                          const getSingleText = () => {
                            if (act === 'sticker') return t('chatWindow.is_choosing_sticker_single');
                            if (act === 'voice') return t('chatWindow.is_recording_voice_single');
                            return t('chatWindow.is_typing_single');
                          };
                          const getPluralText = () => {
                            if (act === 'sticker') return t('chatWindow.are_choosing_sticker_plural');
                            if (act === 'voice') return t('chatWindow.are_recording_voice_plural');
                            return t('chatWindow.are_typing_plural');
                          };
                          if (count === 1) {
                            return `${first.nickname} ${getSingleText()}`;
                          }
                          if (count === 2) {
                            return `${groupTypingUsers[0].nickname}, ${groupTypingUsers[1].nickname} ${getPluralText()}`;
                          }
                          if (count === 3) {
                            return `${groupTypingUsers[0].nickname}, ${groupTypingUsers[1].nickname}, ${groupTypingUsers[2].nickname} ${getPluralText()}`;
                          }
                          return `${groupTypingUsers[0].nickname}, ${groupTypingUsers[1].nickname} ${t('chatWindow.and_more_typing', { count: count - 2, defaultValue: `и еще ${count - 2} активны` })}`;
                        })()}
                      </span>
                      <ActionIcon action={groupTypingUsers[0].action} />
                    </span>
                  ) : isLobby ? null : (
                    <span className="text-[12.5px] font-normal text-[var(--text-dim,#aaaaaa)]">
                      {activeChat.onlineCount && activeChat.onlineCount > 0
                        ? t('groupSettings.members_and_online', {
                            count: activeChat.membersCount || activeChat.members?.length || 1,
                            online: Math.min(activeChat.membersCount || activeChat.members?.length || 1, activeChat.onlineCount),
                          })
                        : t('groupSettings.members_count', {
                            count: activeChat.membersCount || activeChat.members?.length || 1,
                          })}
                    </span>
                  )
                ) : activeChat?.type === 'bot' ? (
                  activeChat.username ? (
                    <span className="text-[12.5px] font-normal text-[var(--text-dim,#aaaaaa)] font-mono">
                      @{activeChat.username}
                    </span>
                  ) : null
                ) : !isServerConnected || networkStatus === 'offline' ? (
                  <span
                    className="text-[12.5px] font-medium inline-flex items-center gap-1.5"
                    style={{ color: 'var(--accent-text, var(--accent-color))' }}
                  >
                    <svg
                      className="tg-updating-spinner shrink-0"
                      viewBox="0 0 32 32"
                      width="13"
                      height="13"
                      fill="none"
                      aria-hidden="true"
                    >
                      <circle
                        className="tg-updating-spinner-circle"
                        cx="16"
                        cy="16"
                        r="12"
                        stroke="currentColor"
                        strokeWidth="3"
                      />
                    </svg>
                    <span>
                      {networkStatus === 'offline'
                        ? t('common.network_waiting', 'Ожидание сети...')
                        : t('common.network_connecting_title', 'Соединение...')}
                    </span>
                  </span>
                ) : (
                  <span
                    className="text-[12.5px] font-normal"
                    style={{
                      color: (!activeChat?.isDeletedAccount && activeChat?.name !== '__ORBITA_DELETED__' && isOnline) ? 'var(--accent-text, var(--accent-color))' : 'var(--text-dim, #aaaaaa)',
                    }}
                  >
                    {(activeChat?.isDeletedAccount || activeChat?.name === '__ORBITA_DELETED__') ? (
                      t('profile.deleted_last_seen', 'был(а) очень давно')
                    ) : otherUserTyping && activeChatId !== 'notes' ? (
                      <span className="text-[12.5px] font-medium inline-flex items-center gap-1.5" style={{ color: 'var(--accent-text, var(--accent-color))' }}>
                        <span>
                          {otherUserAction === 'sticker'
                            ? t('chatWindow.choosing_sticker')
                            : otherUserAction === 'voice'
                            ? t('chatWindow.recording_voice')
                            : t('chatWindow.typing')}
                        </span>
                        <ActionIcon action={otherUserAction} />
                      </span>
                    ) : (
                      isOnline ? t('chatWindow.online') : (activeChat?.lastSeen ? formatLastSeen(activeChat.lastSeen, t) : t('chatWindow.offline'))
                    )}
                  </span>
                )}
              </div>
            </div>
          </div>
          <div className="flex items-center gap-0.5">
            <button
              type="button"
              className="tg-btn-icon w-9 h-9"
              onClick={(e) => {
                e.stopPropagation();
                useChatStore.getState().openInChatSearch('this_chat');
              }}
              aria-label={t('common.search', 'Поиск')}
            >
              <svg xmlns="http://www.w3.org/2000/svg" width="19" height="19" viewBox="0 0 24 24">
                <path fill="currentColor" d="M21.71 20.29L18 16.61A9 9 0 1 0 16.61 18l3.68 3.68a1 1 0 0 0 1.42 0a1 1 0 0 0 0-1.39M11 18a7 7 0 1 1 7-7a7 7 0 0 1-7 7" />
              </svg>
            </button>
            {activeChatId !== 'notes' && activeChat?.type !== 'channel' && voiceCallsEnabled && (
              <button
                type="button"
                className="tg-btn-icon w-9 h-9"
                onClick={(e) => {
                  e.stopPropagation();
                  onAudioCallPress();
                }}
                aria-label={t('call.call', 'Позвонить')}
              >
                <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" width="19" height="19">
                  <path fill="currentColor" d="m19.23 15.26l-2.54-.29a1.99 1.99 0 0 0-1.64.57l-1.84 1.84a15.05 15.05 0 0 1-6.59-6.59l1.85-1.85c.43-.43.64-1.03.57-1.64l-.29-2.52a2 2 0 0 0-1.99-1.77H5.03c-1.13 0-2.07.94-2 2.07c.53 8.54 7.36 15.36 15.89 15.89c1.13.07 2.07-.87 2.07-2v-1.73c.01-1.01-.75-1.86-1.76-1.98" />
                </svg>
              </button>
            )}
            <button
              type="button"
              className="tg-btn-icon w-9 h-9"
              onClick={(e) => {
                e.stopPropagation();
                if (onProfileClick) onProfileClick();
              }}
              aria-label={t('common.more', 'Ещё')}
            >
              <MoreVertical size={19} />
            </button>
          </div>
        </div>
      </header>
      {activeChat?.type !== 'group' && !activeChat?.id?.startsWith('lobby_') && (
        <ActiveCallBar
          style={{
            maxWidth: isMobileView ? '100%' : '720px',
            width: '100%',
            margin: '6px auto 0 auto',
          }}
        />
      )}
    </div>
  );
};
