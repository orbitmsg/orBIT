import React, { useState, useRef, useEffect } from 'react';
import { useTranslation } from 'react-i18next';
import { motion, AnimatePresence } from 'framer-motion';
import {
  X,
  ArrowLeft,
  RotateCw,
  WifiOff,
  Menu,
  Search,
  Settings,
  User,
  UserPlus,
  Users,
  Bookmark,
  Radio,
} from 'lucide-react';
import { Avatar } from '../../common/Avatar';
import { ArchiveListItem } from './ChatListItems';
import { InChatSidebarSearch } from '../InChatSidebarSearch';
import { CallMiniPlayer } from '../../call/CallMiniPlayer';
import { GlobalAudioPlayer } from '../../audio/GlobalAudioPlayer';
import { ActiveCallBar } from '../../call/ActiveCallBar';
import { ChatPlaceholder } from '../../chat/ChatPlaceholder';
import { useChatStore, type Chat, type IncomingFriendRequest } from '../../../store/useChatStore';
import { useAuthStore } from '../../../store/useAuthStore';
import { useConnectionStore } from '../../../store/useConnectionStore';
import { useCallStore } from '../../../store/useCallStore';
import type { ChannelInfo } from '../../../services/channelService';
import type { UserDirectoryRecord } from '../../../services/supabaseService';

export interface SidebarContentProps {
  isMobileView: boolean;
  isViewingArchive: boolean;
  setIsViewingArchive: (val: boolean) => void;
  archivedChats: Chat[];
  searchQuery: string;
  setSearchQuery: (val: string) => void;
  setShowFriendRequestsModal: (val: boolean) => void;
  incomingFriendRequests: IncomingFriendRequest[];
  isNetworkOnline: boolean;
  handleBannerReconnect: () => void;
  chatListScrollRef: React.RefObject<HTMLDivElement | null>;
  handleChatListScroll: (e: React.UIEvent<HTMLDivElement>) => void;
  showChatScrollbar: () => void;
  handleChatListMouseLeave: () => void;
  chatTrackRef: React.RefObject<HTMLDivElement | null>;
  chatThumbRef: React.RefObject<HTMLDivElement | null>;
  handleScrollbarTrackMouseDown: (e: React.MouseEvent<HTMLDivElement>, el: HTMLElement | null) => void;
  handleScrollbarThumbMouseDown: (e: React.MouseEvent<HTMLDivElement>, el: HTMLElement | null) => void;
  visibleChats: Chat[];
  renderChat: (chat: Chat) => React.ReactNode;
  searchChannelResult: ChannelInfo | null;
  handleSelectFoundChannel: (ch: ChannelInfo) => void;
  globalFoundUsers: UserDirectoryRecord[];
  handleSelectFoundUser: (user: UserDirectoryRecord) => void;
  isLightTheme: boolean;
  setIsMainMenuOpen?: (val: boolean) => void;
  onOpenCreateGroup?: () => void;
  onOpenCreateChannel?: () => void;
  onOpenAddFriend?: () => void;
  onOpenSettings?: () => void;
  onOpenProfile?: () => void;
  hideDock?: boolean;
}

export const SidebarContent: React.FC<SidebarContentProps> = ({
  isMobileView,
  isViewingArchive,
  setIsViewingArchive,
  archivedChats,
  searchQuery,
  setSearchQuery,
  setShowFriendRequestsModal,
  incomingFriendRequests,
  isNetworkOnline,
  handleBannerReconnect,
  chatListScrollRef,
  handleChatListScroll,
  showChatScrollbar,
  handleChatListMouseLeave,
  chatTrackRef,
  chatThumbRef,
  handleScrollbarTrackMouseDown,
  handleScrollbarThumbMouseDown,
  visibleChats,
  renderChat,
  searchChannelResult,
  handleSelectFoundChannel,
  globalFoundUsers,
  handleSelectFoundUser,
  isLightTheme,
  onOpenCreateGroup: _onOpenCreateGroup,
  onOpenCreateChannel: _onOpenCreateChannel,
  onOpenAddFriend,
  onOpenSettings,
  onOpenProfile,
  hideDock: _hideDock,
}) => {
  const { t } = useTranslation();
  const activeChatId = useChatStore((s) => s.activeChatId);
  const inChatSearch = useChatStore((s) => s.inChatSearch);
  const closeInChatSearch = useChatStore((s) => s.closeInChatSearch);
  const chats = useChatStore((s) => s.chats);
  const downloadedUpdateVersion = useChatStore((s) => s.downloadedUpdateVersion);
  const isUpdateBannerDismissed = useChatStore((s) => s.isUpdateBannerDismissed);
  const dismissUpdateBanner = useChatStore((s) => s.dismissUpdateBanner);
  const activeFolderId = useChatStore((s) => s.activeFolderId);
  const isServerConnected = useConnectionStore((s) => s.isServerConnected);
  const isCallMinimized = useCallStore((s) => s.isMinimized);
  const isInChatSearch = Boolean(inChatSearch?.isOpen);

  const surfaceTint = 'var(--surface-container, #212121)';

  const [isBurgerMenuOpen, setIsBurgerMenuOpen] = useState(false);
  const burgerMenuRef = useRef<HTMLDivElement>(null);
  const burgerBtnRef = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    if (!isBurgerMenuOpen) return;
    const handleClickOutside = (e: MouseEvent) => {
      if (
        burgerMenuRef.current &&
        !burgerMenuRef.current.contains(e.target as Node) &&
        burgerBtnRef.current &&
        !burgerBtnRef.current.contains(e.target as Node)
      ) {
        setIsBurgerMenuOpen(false);
      }
    };
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setIsBurgerMenuOpen(false);
      }
    };
    document.addEventListener('mousedown', handleClickOutside);
    document.addEventListener('keydown', handleKeyDown);
    return () => {
      document.removeEventListener('mousedown', handleClickOutside);
      document.removeEventListener('keydown', handleKeyDown);
    };
  }, [isBurgerMenuOpen]);

  const handleOpenSavedMessages = () => {
    const { chats: currentChats, addChat, setActiveChat } = useChatStore.getState();
    const existing = currentChats.find((c) => c.id === 'notes');
    if (!existing) {
      addChat({
        id: 'notes',
        name: t('connectModal.notes', 'Избранное'),
        type: 'notes',
        unreadCount: 0,
      } as any);
    }
    setActiveChat('notes');
  };

  if (isInChatSearch) {
    return (
      <div
        className="flex flex-col h-full overflow-hidden"
        style={{ backgroundColor: 'transparent' }}
      >
        <InChatSidebarSearch
          onClose={closeInChatSearch}
          activeChatId={activeChatId}
          isMobileView={isMobileView}
        />
      </div>
    );
  }

  return (
    <div className={isMobileView ? 'flex flex-col h-full gap-2 p-2' : 'flex flex-col h-full'}>
      {isMobileView && !activeChatId && (isCallMinimized ? <CallMiniPlayer /> : <GlobalAudioPlayer />)}

      {isViewingArchive && (
        <div
          className="px-3 py-2 select-none shrink-0 overflow-hidden"
          style={{
            backgroundColor: 'transparent',
            display: 'flex',
            alignItems: 'center',
            gap: '8px',
          }}
        >
          <button
            type="button"
            onClick={() => setIsViewingArchive(false)}
            aria-label={t('common.back', 'Назад')}
            className="flex items-center justify-center cursor-pointer transition-all active:scale-95 text-[var(--text-dim)] hover:text-[var(--text-main)] hover:bg-[var(--surface-container)] rounded-full shrink-0"
            style={{
              width: '36px',
              height: '36px',
              border: 'none',
              background: 'transparent',
              outline: 'none',
              padding: 0,
            }}
          >
            <ArrowLeft size={20} />
          </button>
          <div className="flex items-center gap-2 flex-1 min-w-0">
            <span className="font-bold text-[16px] text-[var(--text-main)]">
              {t('common.archive', 'Архив')}
            </span>
            <span className="text-xs text-[var(--text-dim)]">
              {archivedChats.length}
            </span>
          </div>
        </div>
      )}

      {isMobileView && !activeChatId && (
        <ActiveCallBar />
      )}

      <div
        className="relative flex-1 min-h-0 flex flex-col"
        style={{ backgroundColor: 'transparent' }}
      >
        {!isViewingArchive && (
          <div className="shrink-0 p-2 flex flex-col gap-1.5 select-none relative z-20">
            <div className="flex items-center gap-2">
              <button
                type="button"
                ref={burgerBtnRef}
                onClick={() => setIsBurgerMenuOpen((prev) => !prev)}
                aria-label={t('mainMenu.open_menu', 'Открыть меню')}
                className="flex items-center justify-center cursor-pointer transition-all active:scale-95 text-[var(--text-dim,#aaaaaa)] hover:text-[var(--text-main,#ffffff)] hover:bg-[var(--surface-hover,rgba(255,255,255,0.08))] rounded-full shrink-0"
                style={{
                  width: '38px',
                  height: '38px',
                  border: 'none',
                  background: isBurgerMenuOpen ? 'var(--surface-active, rgba(255, 255, 255, 0.1))' : 'transparent',
                  outline: 'none',
                  padding: 0,
                }}
              >
                <Menu size={20} />
              </button>

              <div
                className="flex-1 flex items-center gap-2 px-3 py-1.5 transition-colors"
                style={{
                  height: '38px',
                  borderRadius: '9999px',
                  backgroundColor: 'var(--surface-container-soft, rgba(0, 0, 0, 0.24))',
                  border: 'none',
                  outline: 'none',
                  boxSizing: 'border-box',
                }}
              >
                <Search size={16} className="text-[var(--text-dim,#8e8e93)] shrink-0" />
                <input
                  type="text"
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  placeholder={t('search.placeholder', 'Поиск')}
                  aria-label={t('search.placeholder', 'Поиск')}
                  className="w-full bg-transparent border-none outline-none text-[13.5px] text-[var(--text-main,#ffffff)] placeholder-[var(--text-dim,#8e8e93)]"
                  style={{ lineHeight: '18px' }}
                />
                {searchQuery && (
                  <button
                    type="button"
                    onClick={() => setSearchQuery('')}
                    aria-label={t('common.clear', 'Очистить')}
                    className="flex items-center justify-center text-[#8e8e93] hover:text-[#ffffff] cursor-pointer bg-transparent border-none outline-none p-0.5 rounded-full"
                  >
                    <X size={14} />
                  </button>
                )}
              </div>
            </div>

            {incomingFriendRequests.length > 0 && (
              <button
                type="button"
                onClick={() => setShowFriendRequestsModal(true)}
                aria-label={t('friendRequests.pending_banner', 'Запросы на переписку')}
                className="w-full flex items-center justify-between px-3.5 py-2 hover:opacity-90 transition-opacity text-xs font-medium cursor-pointer shadow-none select-none"
                style={{
                  borderRadius: '10px',
                  border: 'none',
                  backgroundColor: surfaceTint,
                  boxShadow: '0 4px 16px rgba(0, 0, 0, 0.45)',
                  color: 'var(--text-main)',
                }}
              >
                <span className="font-semibold text-xs text-[var(--text-main)]">
                  {t('friendRequests.pending_banner', 'Запросы на переписку')}
                </span>
                <span
                  className="px-2 py-0.5 rounded-full font-bold text-[11px]"
                  style={{
                    borderRadius: '9999px',
                    backgroundColor: 'var(--accent-color, #7C3AED)',
                    color: 'var(--accent-on-color, #ffffff)',
                  }}
                >
                  {incomingFriendRequests.length}
                </span>
              </button>
            )}

            <AnimatePresence>
              {isBurgerMenuOpen && (
                <motion.div
                  ref={burgerMenuRef}
                  initial={{ opacity: 0, scale: 0.94, y: -6 }}
                  animate={{ opacity: 1, scale: 1, y: 0 }}
                  exit={{ opacity: 0, scale: 0.94, y: -6 }}
                  transition={{ duration: 0.14, ease: [0.16, 1, 0.3, 1] }}
                  className="absolute top-[50px] left-[8px] z-[300] select-none overflow-hidden flex flex-col"
                  style={{
                    minWidth: '240px',
                    backgroundColor: 'var(--tg-menu-bg, rgba(33, 33, 33, 0.78))',
                    backdropFilter: 'blur(50px) saturate(1.4)',
                    WebkitBackdropFilter: 'blur(50px) saturate(1.4)',
                    borderRadius: '16px',
                    border: 'var(--tg-menu-border, 1px solid rgba(255, 255, 255, 0.08))',
                    boxShadow: 'var(--tg-menu-shadow, 0 8px 28px rgba(0, 0, 0, 0.42), 0 0 1px rgba(255, 255, 255, 0.08))',
                    padding: '6px',
                  }}
                  onClick={(e) => e.stopPropagation()}
                >
                  <button
                    type="button"
                    onClick={() => {
                      setIsBurgerMenuOpen(false);
                      onOpenProfile?.();
                    }}
                    aria-label={t('mainMenu.my_profile', 'Мой профиль')}
                    className="w-full flex items-center gap-3.5 px-3 h-[40px] text-[14px] font-medium transition-colors hover:bg-[var(--tg-menu-item-hover,rgba(255,255,255,0.08))] active:scale-[0.98] rounded-[12px] text-left select-none cursor-pointer outline-none border-none text-[var(--text-main,#ffffff)]"
                    style={{ background: 'transparent' }}
                  >
                    <User size={19} className="text-[var(--text-dim,#aaaaaa)] shrink-0" />
                    <span className="truncate">{t('mainMenu.my_profile', 'Мой профиль')}</span>
                  </button>

                  <button
                    type="button"
                    onClick={() => {
                      setIsBurgerMenuOpen(false);
                      handleOpenSavedMessages();
                    }}
                    aria-label={t('mainMenu.saved_messages', 'Избранное')}
                    className="w-full flex items-center gap-3.5 px-3 h-[40px] text-[14px] font-medium transition-colors hover:bg-[var(--tg-menu-item-hover,rgba(255,255,255,0.08))] active:scale-[0.98] rounded-[12px] text-left select-none cursor-pointer outline-none border-none text-[var(--text-main,#ffffff)]"
                    style={{ background: 'transparent' }}
                  >
                    <Bookmark size={19} className="text-[var(--text-dim,#aaaaaa)] shrink-0" />
                    <span className="truncate">{t('mainMenu.saved_messages', 'Избранное')}</span>
                  </button>

                  <button
                    type="button"
                    onClick={() => {
                      setIsBurgerMenuOpen(false);
                      onOpenSettings?.();
                    }}
                    aria-label={t('mainMenu.settings', 'Настройки')}
                    className="w-full flex items-center gap-3.5 px-3 h-[40px] text-[14px] font-medium transition-colors hover:bg-[var(--tg-menu-item-hover,rgba(255,255,255,0.08))] active:scale-[0.98] rounded-[12px] text-left select-none cursor-pointer outline-none border-none text-[var(--text-main,#ffffff)]"
                    style={{ background: 'transparent' }}
                  >
                    <Settings size={19} className="text-[var(--text-dim,#aaaaaa)] shrink-0" />
                    <span className="truncate">{t('mainMenu.settings', 'Настройки')}</span>
                  </button>

                  <div className="w-full my-1" style={{ height: '1px', backgroundColor: 'var(--border-color, rgba(255, 255, 255, 0.08))' }} />

                  <button
                    type="button"
                    onClick={() => {
                      setIsBurgerMenuOpen(false);
                      onOpenAddFriend?.();
                    }}
                    aria-label={t('mainMenu.add_friend', 'Добавить друга')}
                    className="w-full flex items-center gap-3.5 px-3 h-[40px] text-[14px] font-medium transition-colors hover:bg-[var(--tg-menu-item-hover,rgba(255,255,255,0.08))] active:scale-[0.98] rounded-[12px] text-left select-none cursor-pointer outline-none border-none text-[var(--text-main,#ffffff)]"
                    style={{ background: 'transparent' }}
                  >
                    <UserPlus size={19} className="text-[var(--text-dim,#aaaaaa)] shrink-0" />
                    <span className="truncate">{t('mainMenu.add_friend', 'Добавить друга')}</span>
                  </button>

                  <button
                    type="button"
                    onClick={() => {
                      setIsBurgerMenuOpen(false);
                      _onOpenCreateGroup?.();
                    }}
                    aria-label={t('mainMenu.create_group', 'Создать группу')}
                    className="w-full flex items-center gap-3.5 px-3 h-[40px] text-[14px] font-medium transition-colors hover:bg-[var(--tg-menu-item-hover,rgba(255,255,255,0.08))] active:scale-[0.98] rounded-[12px] text-left select-none cursor-pointer outline-none border-none text-[var(--text-main,#ffffff)]"
                    style={{ background: 'transparent' }}
                  >
                    <Users size={19} className="text-[var(--text-dim,#aaaaaa)] shrink-0" />
                    <span className="truncate">{t('mainMenu.create_group', 'Создать группу')}</span>
                  </button>

                  {_onOpenCreateChannel && (
                    <button
                      type="button"
                      onClick={() => {
                        setIsBurgerMenuOpen(false);
                        _onOpenCreateChannel();
                      }}
                      aria-label={t('mainMenu.create_channel', 'Создать канал')}
                      className="w-full flex items-center gap-3.5 px-3 h-[40px] text-[14px] font-medium transition-colors hover:bg-[var(--tg-menu-item-hover,rgba(255,255,255,0.08))] active:scale-[0.98] rounded-[12px] text-left select-none cursor-pointer outline-none border-none text-[var(--text-main,#ffffff)]"
                      style={{ background: 'transparent' }}
                    >
                      <Radio size={19} className="text-[var(--text-dim,#aaaaaa)] shrink-0" />
                      <span className="truncate">{t('mainMenu.create_channel', 'Создать канал')}</span>
                    </button>
                  )}

                  <div className="w-full my-1" style={{ height: '1px', backgroundColor: 'var(--border-color, rgba(255, 255, 255, 0.08))' }} />
                  <div className="w-full py-1 text-center text-[11px] text-[var(--text-dim,#707579)] select-none pointer-events-none">
                    orBIT Desktop
                  </div>
                </motion.div>
              )}
            </AnimatePresence>
          </div>
        )}

        <div
          className="relative flex-1 min-h-0 flex flex-col overflow-hidden"
          style={{ isolation: 'isolate', transform: 'translateZ(0)' }}
          onMouseEnter={showChatScrollbar}
          onMouseLeave={handleChatListMouseLeave}
        >
          <div
            ref={chatListScrollRef}
            onScroll={handleChatListScroll}
            className="flex-1 chat-list-scrollbar select-none"
            style={{
              marginTop: 0,
              paddingTop: '2px',
              paddingBottom: '8px',
              overflowY: 'scroll',
              overflowX: 'hidden',
            }}
          >
          {isMobileView && chats.length === 0 && (isServerConnected && isNetworkOnline) ? (
            <div className="h-full flex items-center justify-center">
              <ChatPlaceholder />
            </div>
          ) : (
            <div className="flex flex-col w-full">

              {downloadedUpdateVersion && !isUpdateBannerDismissed && (
                <div
                  role="button"
                  tabIndex={-1}
                  onClick={() => {
                    if (typeof window !== 'undefined' && (window as any).orbita?.quitAndInstallUpdate) {
                      (window as any).orbita.quitAndInstallUpdate();
                    }
                  }}
                  aria-label={t('common.install_update', 'Установить обновление')}
                  className="group relative cursor-pointer select-none outline-none focus:outline-none"
                  style={{
                    borderRadius: '14px',
                    margin: '2px 8px 6px 8px',
                    width: 'calc(100% - 16px)',
                    height: '64px',
                    minHeight: '64px',
                    maxHeight: '64px',
                    backgroundColor: 'var(--accent-color, #5c54e5)',
                    color: '#ffffff',
                    border: 'none',
                    outline: 'none',
                    boxShadow: 'none',
                    WebkitTapHighlightColor: 'transparent',
                    padding: '6px 14px',
                    boxSizing: 'border-box',
                    userSelect: 'none',
                    flexShrink: 0,
                    overflow: 'hidden',
                    display: 'flex',
                    alignItems: 'center',
                    transition: 'background-color 0.15s ease',
                  }}
                >
                  <div className="flex items-center min-w-0 w-full h-full">
                    <div
                      style={{
                        width: 22,
                        height: 22,
                        marginRight: 10,
                        flexShrink: 0,
                        display: 'flex',
                        alignItems: 'center',
                        justifyContent: 'center',
                      }}
                    >
                      <RotateCw size={19} color="#ffffff" strokeWidth={2.2} />
                    </div>
                    <div className="flex flex-col min-w-0 flex-1 justify-center overflow-hidden">
                      <span
                        style={{
                          fontSize: '13px',
                          fontWeight: 700,
                          color: '#ffffff',
                          fontFamily: 'inherit',
                          lineHeight: '15px',
                          marginBottom: '2px',
                          whiteSpace: 'nowrap',
                          overflow: 'hidden',
                          textOverflow: 'ellipsis',
                        }}
                      >
                        {t('common.update_available_banner_title', 'Доступно обновление')}
                      </span>
                      <span
                        style={{
                          fontSize: '11px',
                          fontWeight: 400,
                          color: 'rgba(255, 255, 255, 0.88)',
                          lineHeight: '13px',
                          whiteSpace: 'nowrap',
                          overflow: 'hidden',
                          textOverflow: 'ellipsis',
                        }}
                      >
                        {t('common.update_available_banner_desc', 'Нажмите, чтобы перезапустить Orbita')}
                      </span>
                    </div>
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        dismissUpdateBanner();
                      }}
                      aria-label={t('common.close', 'Закрыть')}
                      className="p-1.5 rounded-full hover:bg-black/20 active:bg-black/30 transition-colors text-white/80 hover:text-white shrink-0 ml-2"
                      style={{
                        border: 'none',
                        background: 'transparent',
                        cursor: 'pointer',
                        outline: 'none',
                      }}
                    >
                      <X size={16} />
                    </button>
                  </div>
                </div>
              )}
              {(!isServerConnected || !isNetworkOnline) && (
                <div
                  role="button"
                  tabIndex={-1}
                  onClick={handleBannerReconnect}
                  aria-label={!isNetworkOnline ? t('common.network_offline_title') : t('common.network_connecting_title')}
                  className="group relative cursor-pointer select-none outline-none focus:outline-none focus:ring-0 focus-visible:outline-none"
                  style={{
                    borderRadius: '14px',
                    margin: '2px 8px 6px 8px',
                    width: 'calc(100% - 16px)',
                    height: '64px',
                    minHeight: '64px',
                    maxHeight: '64px',
                    backgroundColor: '#F5C518',
                    color: '#000000',
                    border: 'none',
                    outline: 'none',
                    boxShadow: 'none',
                    WebkitTapHighlightColor: 'transparent',
                    padding: '6px 14px',
                    boxSizing: 'border-box',
                    userSelect: 'none',
                    flexShrink: 0,
                    overflow: 'hidden',
                    display: 'flex',
                    alignItems: 'center',
                    transition: 'background-color 0.12s ease',
                  }}
                >
                  <div className="flex items-center min-w-0 w-full h-full">
                    <div
                      style={{
                        width: 22,
                        height: 22,
                        marginRight: 10,
                        flexShrink: 0,
                        display: 'flex',
                        alignItems: 'center',
                        justifyContent: 'center',
                      }}
                    >
                      {!isNetworkOnline ? (
                        <WifiOff size={19} color="#000000" strokeWidth={2.2} />
                      ) : (
                        <svg
                          className="animate-spin"
                          viewBox="0 0 24 24"
                          width="19"
                          height="19"
                          fill="none"
                          stroke="#000000"
                          strokeWidth="2.5"
                          strokeLinecap="round"
                        >
                          <path d="M21 12a9 9 0 1 1-6.219-8.56" />
                        </svg>
                      )}
                    </div>
                    <div className="flex flex-col min-w-0 flex-1 justify-center overflow-hidden">
                      <span
                        style={{
                          fontSize: '13px',
                          fontWeight: 700,
                          color: '#000000',
                          fontFamily: 'inherit',
                          lineHeight: '15px',
                          marginBottom: '2px',
                          whiteSpace: 'nowrap',
                          overflow: 'hidden',
                          textOverflow: 'ellipsis',
                        }}
                      >
                        {!isNetworkOnline ? t('common.network_offline_title') : t('common.network_connecting_title')}
                      </span>
                      <span
                        style={{
                          fontSize: '11px',
                          fontWeight: 400,
                          color: '#1a1a1a',
                          lineHeight: '13px',
                          whiteSpace: 'normal',
                          wordBreak: 'break-word',
                          display: '-webkit-box',
                          WebkitLineClamp: 2,
                          WebkitBoxOrient: 'vertical',
                          overflow: 'hidden',
                        }}
                      >
                        {!isNetworkOnline ? t('common.network_offline_desc') : t('common.network_connecting_desc')}
                      </span>
                    </div>
                  </div>
                </div>
              )}
              {searchChannelResult && (
                <div className="w-full">
                  <div
                    onClick={() => handleSelectFoundChannel(searchChannelResult)}
                    className="flex items-center gap-3 cursor-pointer transition-colors rounded-2xl"
                    style={{
                      borderRadius: '10px',
                      border: 'none',
                      margin: '2.5px 2px 2.5px 6px',
                      width: 'calc(100% - 8px)',
                      padding: '8px 8px 8px 6px',
                      boxSizing: 'border-box',
                      backgroundColor: 'transparent',
                    }}
                    onMouseEnter={(e) => {
                      e.currentTarget.style.backgroundColor = 'var(--surface-hover, rgba(128, 128, 128, 0.08))';
                    }}
                    onMouseLeave={(e) => {
                      e.currentTarget.style.backgroundColor = 'transparent';
                    }}
                  >
                    <Avatar
                      src={searchChannelResult.avatarUrl}
                      alt={searchChannelResult.name}
                      className="w-12 h-12 rounded-full flex-shrink-0"
                    />
                    <div className="flex-1 min-w-0" style={{ transform: 'translateY(-6px)' }}>
                      <div className="flex items-center gap-1.5">
                        <span className="font-semibold text-[14px] text-[var(--text-main)] truncate">
                          {searchChannelResult.name}
                        </span>
                        {searchChannelResult.isOfficial && (
                          <span
                            className="px-2 py-0.5 rounded-full text-[10px] font-bold"
                            style={{
                              backgroundColor: 'color-mix(in srgb, var(--accent-color, #5865F2) 16%, transparent)',
                              color: 'var(--accent-text, var(--accent-color))',
                            }}
                          >
                            orBIT
                          </span>
                        )}
                      </div>
                      <div className="text-xs text-[var(--text-dim)] truncate mt-0.5">
                        {searchChannelResult.description || `${searchChannelResult.subscribersCount || 1} ${t('createModal.subscribers', 'подписчиков')}`}
                      </div>
                    </div>
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        handleSelectFoundChannel(searchChannelResult);
                      }}
                      aria-label={chats.some(c => c.id === searchChannelResult.id) ? t('common.open', 'Открыть') : t('common.join', 'Вступить')}
                      className="px-3 py-1.5 rounded-xl bg-[var(--accent-color)] text-xs font-semibold hover:opacity-90 transition-opacity border-none outline-none cursor-pointer flex-shrink-0"
                      style={{ borderRadius: '12px', border: 'none', color: 'var(--accent-on-color, #ffffff)' }}
                    >
                      {chats.some(c => c.id === searchChannelResult.id)
                        ? t('common.open', 'Открыть')
                        : t('common.join', 'Вступить')}
                    </button>
                  </div>
                </div>
              )}
              {!isViewingArchive && !searchQuery.trim() && archivedChats.length > 0 && (
                <ArchiveListItem
                  archivedChats={archivedChats}
                  onOpenArchive={() => setIsViewingArchive(true)}
                  t={t}
                  isLightTheme={isLightTheme}
                />
              )}
              {visibleChats.map((chat) => renderChat(chat))}
              {searchQuery.trim().length >= 2 && globalFoundUsers.length > 0 && (
                <div className="w-full">
                  {globalFoundUsers
                    .filter((user) => user.user_code !== 'system_support' && user.username?.toLowerCase() !== 'support')
                    .map((user) => {
                    const myUid = useAuthStore.getState().userId;
                    const myC = useChatStore.getState().myCode;
                    const isMe = user.user_code === myC || user.user_code === myUid;
                    return (
                      <div
                        key={user.user_code}
                        onClick={() => handleSelectFoundUser(user)}
                        className="flex items-center gap-3 cursor-pointer transition-colors rounded-2xl"
                        style={{
                          borderRadius: '10px',
                          border: 'none',
                          margin: '2.5px 2px 2.5px 6px',
                          width: 'calc(100% - 8px)',
                          padding: '10px 8px 10px 6px',
                          minHeight: 60,
                          boxSizing: 'border-box',
                          backgroundColor: 'transparent',
                        }}
                        onMouseEnter={(e) => {
                          e.currentTarget.style.backgroundColor = 'var(--surface-hover, rgba(128, 128, 128, 0.08))';
                        }}
                        onMouseLeave={(e) => {
                          e.currentTarget.style.backgroundColor = 'transparent';
                        }}
                      >
                        <Avatar
                          src={user.avatar_url}
                          alt={user.nickname}
                          className="w-12 h-12 rounded-full flex-shrink-0"
                        />
                        <div className="flex-1 min-w-0" style={{ transform: 'translateY(-6px)' }}>
                          <div className="flex items-center gap-1.5">
                            <span className="font-semibold text-[14px] text-[var(--text-main)] truncate">
                              {user.nickname}
                            </span>
                            {isMe && (
                              <span
                                className="px-2 py-0.5 rounded-full bg-[var(--accent-color)] text-[10px] font-bold"
                                style={{ color: 'var(--accent-on-color, #ffffff)' }}
                              >
                                {t('common.this_is_you', 'Это вы')}
                              </span>
                            )}
                          </div>
                          {user.username && (
                            <div className="text-xs truncate mt-0.5 font-mono" style={{ color: 'var(--accent-text, var(--accent-color, #7C3AED))' }}>
                              @{user.username}
                            </div>
                          )}
                          {!user.username && user.user_code && (
                            <div className="text-xs truncate mt-0.5 font-mono" style={{ color: 'var(--accent-text, var(--accent-color, #7C3AED))' }}>
                              ID: {user.user_code}
                            </div>
                          )}
                          {user.bio && (
                            <div className="text-xs text-[var(--text-dim)] truncate mt-0.5">
                              {user.bio}
                            </div>
                          )}
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
              {activeFolderId && !searchQuery.trim() && visibleChats.length === 0 && (
                <div className="flex flex-col items-center justify-center py-12 px-4 text-center">
                  <span className="text-sm text-[var(--text-dim)]">
                    {t('folderManager.no_chats_in_folder', 'В этой папке пока нет чатов')}
                  </span>
                </div>
              )}
              {searchQuery.trim().length >= 2 && visibleChats.length === 0 && !searchChannelResult && globalFoundUsers.length === 0 && (
                <div className="flex flex-col items-center justify-center py-12 px-4 text-center">
                  <span className="text-sm text-[var(--text-dim)]">
                    {t('search.no_results', 'Ничего не найдено')}
                  </span>
                </div>
              )}
            </div>
          )}
        </div>

        <div
          ref={chatTrackRef}
          className="overlay-scroll-track"
          onMouseDown={(e) => handleScrollbarTrackMouseDown(e, chatListScrollRef.current)}
          style={{
            top: '6px',
            bottom: '18px',
            opacity: 0,
            transition: 'opacity 0.2s ease',
            pointerEvents: 'auto',
          }}
        />

        <div
          ref={chatThumbRef}
          className="overlay-scroll-thumb"
          onMouseDown={(e) => handleScrollbarThumbMouseDown(e, chatListScrollRef.current)}
          style={{
            top: '6px',
            opacity: 0,
            transition: 'opacity 0.2s ease',
            willChange: 'transform',
            pointerEvents: 'auto',
          }}
        />
        </div>
      </div>
    </div>
  );
};
