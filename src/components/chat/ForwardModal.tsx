import React, { useState, useMemo, useEffect, useRef, useCallback } from 'react';
import { createPortal } from 'react-dom';
import { motion, AnimatePresence } from 'framer-motion';
import { useTranslation } from 'react-i18next';
import { Bookmark, Check, X } from 'lucide-react';
import { useChatStore, Message, Chat } from '../../store/useChatStore';
import { resolveThemeMode } from '../../theme';
import { Avatar } from '../common/Avatar';
import { formatLastSeen } from '../../utils/messageUtils';
import { WebACloseIcon, WebASearchIcon } from '../common/WebAIcons';
import { SendIcon } from './input/MessageInputIcons';

interface ForwardModalProps {
  isOpen: boolean;
  onClose: () => void;
  messagesToForward: Message[];
  onForward: (targetChatIds: string[], comment?: string) => void;
}

type RecipientItem = Chat | { id: 'notes'; name: string; type: 'notes' };

export const ForwardModal: React.FC<ForwardModalProps> = ({
  isOpen,
  onClose,
  onForward,
}) => {
  const { t } = useTranslation();
  const currentTheme = useChatStore((s) => s.currentTheme);
  const isLight = resolveThemeMode(currentTheme) === 'light';
  const [searchQuery, setSearchQuery] = useState('');
  const [caption, setCaption] = useState('');
  const [selectedIds, setSelectedIds] = useState<string[]>([]);
  const [activeFolderId, setActiveFolderId] = useState<string | null>(null);
  const searchInputRef = useRef<HTMLInputElement>(null);
  const topPeersRef = useRef<HTMLDivElement>(null);
  const topPeersDragRef = useRef({ active: false, moved: false, startX: 0, startScrollLeft: 0 });
  const backdropMouseDownRef = useRef(false);
  const [isDraggingTopPeers, setIsDraggingTopPeers] = useState(false);

  useEffect(() => {
    const handleMouseMove = (e: MouseEvent) => {
      const drag = topPeersDragRef.current;
      const el = topPeersRef.current;
      if (!drag.active || !el) return;
      const dx = e.clientX - drag.startX;
      if (!drag.moved && Math.abs(dx) > 4) {
        drag.moved = true;
        setIsDraggingTopPeers(true);
      }
      if (drag.moved) {
        el.scrollLeft = drag.startScrollLeft - dx;
      }
    };
    const handleMouseUp = () => {
      if (!topPeersDragRef.current.active) return;
      topPeersDragRef.current.active = false;
      setIsDraggingTopPeers(false);
      if (topPeersDragRef.current.moved) {
        setTimeout(() => {
          topPeersDragRef.current.moved = false;
        }, 0);
      }
    };
    window.addEventListener('mousemove', handleMouseMove);
    window.addEventListener('mouseup', handleMouseUp);
    return () => {
      window.removeEventListener('mousemove', handleMouseMove);
      window.removeEventListener('mouseup', handleMouseUp);
    };
  }, []);

  const chats = useChatStore((s) => s.chats);
  const pinnedChatIds = useChatStore((s) => s.pinnedChatIds);
  const folders = useChatStore((s) => s.folders);
  const messagesByChatId = useChatStore((s) => s.messagesByChatId);

  useEffect(() => {
    if (isOpen) {
      setSearchQuery('');
      setCaption('');
      setSelectedIds([]);
      setActiveFolderId(null);
      const timer = setTimeout(() => {
        searchInputRef.current?.focus();
      }, 60);
      return () => clearTimeout(timer);
    }
  }, [isOpen]);

  const allRecipients = useMemo<RecipientItem[]>(() => {
    const pinnedSet = new Set(pinnedChatIds || []);
    const allowedChats = chats.filter((c) => {
      if (c.isBlocked || c.id === 'notes') return false;
      if (c.type === 'channel' && !c.isOwner && c.role !== 'owner' && c.role !== 'admin') {
        return false;
      }
      return true;
    });

    const sortedChats = [...allowedChats].sort((a, b) => {
      const aPinned = pinnedSet.has(a.id) ? 1 : 0;
      const bPinned = pinnedSet.has(b.id) ? 1 : 0;
      if (aPinned !== bPinned) return bPinned - aPinned;
      const aMsgs = messagesByChatId[a.id];
      const bMsgs = messagesByChatId[b.id];
      const aLastMsgTime = aMsgs && aMsgs.length > 0 ? (aMsgs[aMsgs.length - 1].time || 0) : 0;
      const bLastMsgTime = bMsgs && bMsgs.length > 0 ? (bMsgs[bMsgs.length - 1].time || 0) : 0;
      const aTime = Math.max(aLastMsgTime, a.updatedAt || 0, a.createdAt || 0);
      const bTime = Math.max(bLastMsgTime, b.updatedAt || 0, b.createdAt || 0);
      return bTime - aTime;
    });

    return [
      { id: 'notes', name: t('forward.notes', 'Избранное'), type: 'notes' },
      ...sortedChats,
    ];
  }, [chats, pinnedChatIds, messagesByChatId, t]);

  const topPeers = useMemo(() => {
    return allRecipients.slice(0, 15);
  }, [allRecipients]);

  const filteredChats = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    const cleanQ = q.replace(/^@+/, '');

    let base = allRecipients;
    if (!q && activeFolderId) {
      const folder = folders.find((f) => f.id === activeFolderId);
      if (folder) {
        const folderSet = new Set(folder.chatIds);
        base = base.filter((c) => c.id === 'notes' || folderSet.has(c.id));
      }
    }

    if (!q) return base;

    return base.filter((c) => {
      if (c.name.toLowerCase().includes(q)) return true;
      if (c.id === 'notes') {
        return 'избранное'.includes(q) || 'saved messages'.includes(q) || 'notes'.includes(q);
      }
      const chat = c as Chat;
      if (chat.username && chat.username.toLowerCase().includes(cleanQ)) {
        return true;
      }
      return false;
    });
  }, [allRecipients, searchQuery, activeFolderId, folders]);

  const selectedRecipients = useMemo(() => {
    const map = new Map<string, RecipientItem>(allRecipients.map((r) => [r.id, r]));
    return selectedIds.map((id) => map.get(id)).filter((r): r is RecipientItem => Boolean(r));
  }, [selectedIds, allRecipients]);

  const handleToggleSelection = useCallback((chatId: string) => {
    setSelectedIds((prev) =>
      prev.includes(chatId) ? prev.filter((id) => id !== chatId) : [...prev, chatId]
    );
  }, []);

  const handleForwardToMultiple = useCallback(() => {
    if (selectedIds.length === 0) return;
    onForward(selectedIds, caption || undefined);
  }, [selectedIds, caption, onForward]);

  useEffect(() => {
    if (!isOpen) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        e.stopPropagation();
        onClose();
      } else if (
        e.key === 'Enter' &&
        !e.isComposing &&
        !e.metaKey &&
        !e.ctrlKey &&
        !e.altKey &&
        !e.shiftKey &&
        selectedIds.length > 0
      ) {
        e.preventDefault();
        e.stopPropagation();
        handleForwardToMultiple();
      }
    };
    window.addEventListener('keydown', handleKeyDown, true);
    return () => window.removeEventListener('keydown', handleKeyDown, true);
  }, [isOpen, selectedIds.length, handleForwardToMultiple, onClose]);

  const getSubtitle = (chat: RecipientItem): { text: string; online?: boolean } => {
    if (chat.id === 'notes') {
      return { text: t('forward.saved_messages_sub', 'Сохранить на память') };
    }
    const c = chat as Chat;
    if (c.type === 'channel') {
      const count = c.subscribersCount || c.members?.length;
      return { text: count ? `${t('forward.channel', 'Канал')} • ${count}` : t('forward.channel', 'Канал') };
    }
    if (c.type === 'group') {
      const count = c.membersCount || c.members?.length;
      return { text: count ? `${t('forward.group', 'Лобби')} • ${count}` : t('forward.group', 'Лобби') };
    }
    if (c.online) {
      return { text: t('userStatus.online', 'в сети'), online: true };
    }
    return { text: formatLastSeen(c.lastSeen, t) };
  };

  const selectedCount = selectedIds.length;
  const showComposer = selectedCount >= 2;
  const hasSearch = Boolean(searchQuery.trim());
  const showTopPeers = topPeers.length > 0 && !hasSearch;
  const showFolders = folders.length > 0 && !hasSearch;

  const content = (
    <AnimatePresence>
      {isOpen && (
      <motion.div
        key="weba-forward-backdrop"
        initial={{ opacity: 0 }}
        animate={{ opacity: 1 }}
        exit={{ opacity: 0 }}
        transition={{ duration: 0.2, ease: 'easeInOut' }}
        className="weba-forward-modal fixed inset-0 z-[500] flex items-center justify-center p-4 select-none"
        style={{
          backgroundColor: isLight ? 'rgba(0, 0, 0, 0.35)' : 'rgba(0, 0, 0, 0.72)',
        }}
        onMouseDown={(e) => {
          backdropMouseDownRef.current = e.target === e.currentTarget;
        }}
        onClick={(e) => {
          if (backdropMouseDownRef.current && e.target === e.currentTarget) {
            onClose();
          }
          backdropMouseDownRef.current = false;
        }}
      >
        <style>{`
          @keyframes picker-chip-appear {
            from {
              transform: scale(0.8);
              opacity: 0;
            }
          }
          .weba-picker-top-scroll::-webkit-scrollbar {
            display: none;
          }
          .weba-picker-top-scroll {
            scrollbar-width: none;
          }
          .weba-picker-chip {
            animation: picker-chip-appear 0.2s ease-out;
          }
          .weba-picker-chip:hover .weba-picker-chip-close {
            opacity: 1;
          }
          .weba-picker-chip-close {
            opacity: 0;
            transition: opacity 0.15s ease;
          }
        `}</style>
          <motion.div
            initial={{ opacity: 0, y: -16 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: 16 }}
            transition={{ duration: 0.2, ease: 'easeInOut' }}
            onMouseDown={(e) => {
              backdropMouseDownRef.current = false;
              e.stopPropagation();
            }}
            onClick={(e) => e.stopPropagation()}
            style={{
              width: '100%',
              maxWidth: '26.25rem',
              height: 'min(38.75rem, 84vh)',
              backgroundColor: isLight ? 'rgba(255, 255, 255, 0.88)' : 'var(--tg-menu-bg, rgba(33, 33, 33, 0.72))',
              backdropFilter: 'var(--tg-menu-backdrop-filter, blur(50px)) saturate(1.4)',
              WebkitBackdropFilter: 'var(--tg-menu-backdrop-filter, blur(50px)) saturate(1.4)',
              boxShadow: isLight ? '0 14px 40px rgba(0, 0, 0, 0.16)' : 'var(--tg-menu-shadow, 0 8px 32px rgba(0, 0, 0, 0.45))',
              borderRadius: '20px',
              border: isLight ? '1px solid rgba(0, 0, 0, 0.08)' : 'none',
              display: 'flex',
              flexDirection: 'column',
              overflow: 'hidden',
              position: 'relative',
              boxSizing: 'border-box',
            }}
          >
            <div
              style={{
                display: 'flex',
                flexShrink: 0,
                alignItems: 'center',
                minHeight: '3.5rem',
                padding: '0.5rem 0.75rem 0.25rem',
              }}
            >
              <button
                type="button"
                onClick={onClose}
                aria-label={t('common.cancel', 'Отмена')}
                style={{
                  width: '2.5rem',
                  height: '2.5rem',
                  borderRadius: '50%',
                  background: 'transparent',
                  border: 'none',
                  color: 'var(--text-dim)',
                  cursor: 'pointer',
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  flexShrink: 0,
                  transition: 'background-color 0.15s, color 0.15s',
                }}
                onMouseEnter={(e) => {
                  e.currentTarget.style.backgroundColor = 'var(--surface-hover, rgba(255, 255, 255, 0.08))';
                  e.currentTarget.style.color = 'var(--text-main)';
                }}
                onMouseLeave={(e) => {
                  e.currentTarget.style.backgroundColor = 'transparent';
                  e.currentTarget.style.color = 'var(--text-dim)';
                }}
              >
                <WebACloseIcon size={20} />
              </button>

              <div
                style={{
                  overflow: 'hidden',
                  flex: '1 1 auto',
                  margin: '0 0.75rem',
                  fontSize: '1.2rem',
                  fontWeight: 600,
                  color: 'var(--text-main)',
                  textOverflow: 'ellipsis',
                  whiteSpace: 'nowrap',
                }}
              >
                {t('forward.forward_to', 'Переслать в')}
              </div>
            </div>

            <div
              style={{
                flex: 1,
                minHeight: 0,
                display: 'flex',
                flexDirection: 'column',
                padding: '0 1rem',
                overflow: 'hidden',
              }}
            >
              <div
                style={{
                  display: 'flex',
                  flexShrink: 0,
                  gap: '0.5rem',
                  alignItems: 'center',
                  minHeight: '2.375rem',
                  maxHeight: '5.5rem',
                  padding: '0.25rem 0.625rem',
                  borderRadius: '1.5rem',
                  backgroundColor: isLight ? 'rgba(0, 0, 0, 0.055)' : 'rgba(255, 255, 255, 0.06)',
                  boxShadow: isLight ? 'none' : '0 1px 4px rgba(0, 0, 0, 0.08)',
                  overflowX: 'auto',
                  overflowY: 'hidden',
                  whiteSpace: 'nowrap',
                  boxSizing: 'border-box',
                }}
              >
                {selectedRecipients.length === 0 && (
                  <span
                    style={{
                      marginInlineStart: '0.375rem',
                      color: 'var(--text-dim)',
                      opacity: 0.75,
                      display: 'inline-flex',
                      flexShrink: 0,
                    }}
                  >
                    <WebASearchIcon size={20} />
                  </span>
                )}

                {selectedRecipients.map((recipient) => (
                  <button
                    key={recipient.id}
                    type="button"
                    onClick={() => handleToggleSelection(recipient.id)}
                    aria-label={recipient.name}
                    className="weba-picker-chip"
                    style={{
                      flexShrink: 0,
                      maxWidth: '10rem',
                      display: 'inline-flex',
                      alignItems: 'center',
                      gap: '0.375rem',
                      height: '2rem',
                      padding: '0 0.625rem 0 0.1875rem',
                      borderRadius: '1rem',
                      border: 'none',
                      backgroundColor: 'color-mix(in srgb, var(--accent-color, #9b7dd4) 20%, transparent)',
                      color: 'var(--accent-color, #9b7dd4)',
                      fontSize: '0.875rem',
                      fontWeight: 500,
                      cursor: 'pointer',
                      position: 'relative',
                    }}
                  >
                    <div style={{ position: 'relative', width: '1.625rem', height: '1.625rem', flexShrink: 0 }}>
                      {recipient.id === 'notes' ? (
                        <div
                          style={{
                            width: '100%',
                            height: '100%',
                            borderRadius: '50%',
                            backgroundColor: 'var(--accent-color, #9b7dd4)',
                            display: 'flex',
                            alignItems: 'center',
                            justifyContent: 'center',
                            color: 'var(--accent-on-color, #fff)',
                          }}
                        >
                          <Bookmark size={13} />
                        </div>
                      ) : (
                        <Avatar
                          src={(recipient as Chat).avatarUrl}
                          alt={recipient.name}
                          className="w-full h-full rounded-full"
                          style={{ borderRadius: '9999px' }}
                        />
                      )}
                      <div
                        className="weba-picker-chip-close"
                        style={{
                          position: 'absolute',
                          inset: 0,
                          borderRadius: '50%',
                          backgroundColor: 'var(--accent-color, #9b7dd4)',
                          color: 'var(--accent-on-color, #fff)',
                          display: 'flex',
                          alignItems: 'center',
                          justifyContent: 'center',
                        }}
                      >
                        <X size={13} />
                      </div>
                    </div>
                    <span style={{ overflow: 'hidden', textOverflow: 'ellipsis' }}>
                      {recipient.name}
                    </span>
                  </button>
                ))}

                <div
                  style={{
                    display: 'flex',
                    flex: 1,
                    alignItems: 'center',
                    minWidth: '8rem',
                    gap: '0.375rem',
                  }}
                >
                  {selectedRecipients.length > 0 && (
                    <span
                      style={{
                        color: 'var(--text-dim)',
                        opacity: 0.75,
                        display: 'inline-flex',
                        flexShrink: 0,
                      }}
                    >
                      <WebASearchIcon size={18} />
                    </span>
                  )}
                  <input
                    ref={searchInputRef}
                    type="text"
                    value={searchQuery}
                    onChange={(e) => setSearchQuery(e.target.value)}
                    placeholder={t('forward.search_placeholder', 'Поиск')}
                    aria-label={t('forward.search_placeholder', 'Поиск')}
                    style={{
                      flex: 1,
                      minWidth: 0,
                      height: 'auto',
                      padding: '0 0.25rem',
                      border: 'none',
                      fontSize: '0.95rem',
                      lineHeight: '1.5rem',
                      color: 'var(--text-main)',
                      backgroundColor: 'transparent',
                      outline: 'none',
                      userSelect: 'text',
                      WebkitUserSelect: 'text',
                    }}
                  />
                </div>
              </div>

              {(showTopPeers || showFolders) && (
                <div style={{ flexShrink: 0, marginTop: '0.75rem' }}>
                  {showTopPeers && (
                    <div
                      style={{
                        borderRadius: '1.25rem',
                        backgroundColor: isLight ? 'rgba(0, 0, 0, 0.04)' : 'rgba(255, 255, 255, 0.05)',
                        overflow: 'hidden',
                      }}
                    >
                      <div
                        ref={topPeersRef}
                        onMouseDown={(e) => {
                          if (e.button !== 0 || !topPeersRef.current) return;
                          topPeersDragRef.current = {
                            active: true,
                            moved: false,
                            startX: e.clientX,
                            startScrollLeft: topPeersRef.current.scrollLeft,
                          };
                        }}
                        onWheel={(e) => {
                          if (topPeersRef.current) {
                            const delta = Math.abs(e.deltaX) > Math.abs(e.deltaY) ? e.deltaX : e.deltaY;
                            if (delta !== 0) {
                              topPeersRef.current.scrollLeft += delta;
                            }
                          }
                        }}
                        className="weba-picker-top-scroll"
                        style={{
                          overflowX: 'auto',
                          overflowY: 'hidden',
                          display: 'flex',
                          gap: '0.125rem',
                          padding: '0.375rem',
                          whiteSpace: 'nowrap',
                          cursor: isDraggingTopPeers ? 'grabbing' : 'grab',
                        }}
                      >
                        {topPeers.map((peer) => {
                          const isNotes = peer.id === 'notes';
                          const isSelected = selectedIds.includes(peer.id);

                          return (
                            <button
                              key={`top-${peer.id}`}
                              type="button"
                              onClick={() => {
                                if (topPeersDragRef.current.moved) return;
                                handleToggleSelection(peer.id);
                              }}
                              aria-label={peer.name}
                              style={{
                                cursor: isDraggingTopPeers ? 'grabbing' : 'pointer',
                                display: 'flex',
                                flexDirection: 'column',
                                alignItems: 'center',
                                minWidth: '4.35rem',
                                maxWidth: '4.35rem',
                                padding: '0.45rem 0.25rem 0.35rem',
                                borderRadius: '0.9rem',
                                border: 'none',
                                backgroundColor: 'transparent',
                                transition: 'background-color 0.15s',
                                flexShrink: 0,
                              }}
                              onMouseEnter={(e) => {
                                e.currentTarget.style.backgroundColor = 'var(--surface-hover, rgba(255, 255, 255, 0.06))';
                              }}
                              onMouseLeave={(e) => {
                                e.currentTarget.style.backgroundColor = 'transparent';
                              }}
                            >
                              <div style={{ position: 'relative', marginBottom: '0.28rem' }}>
                                {isNotes ? (
                                  <div
                                    style={{
                                      width: '44px',
                                      height: '44px',
                                      borderRadius: '50%',
                                      backgroundColor: 'var(--accent-color, #9b7dd4)',
                                      display: 'flex',
                                      alignItems: 'center',
                                      justifyContent: 'center',
                                      color: 'var(--accent-on-color, #ffffff)',
                                    }}
                                  >
                                    <Bookmark size={20} />
                                  </div>
                                ) : (
                                  <Avatar
                                    src={(peer as Chat).avatarUrl}
                                    alt={peer.name}
                                    className="w-[44px] h-[44px] rounded-full"
                                    style={{ borderRadius: '9999px' }}
                                  />
                                )}
                                <div
                                  style={{
                                    position: 'absolute',
                                    zIndex: 1,
                                    right: '-2px',
                                    bottom: '-2px',
                                    transform: isSelected ? 'scale(1)' : 'scale(0)',
                                    opacity: isSelected ? 1 : 0,
                                    display: 'flex',
                                    alignItems: 'center',
                                    justifyContent: 'center',
                                    width: '20px',
                                    height: '20px',
                                    borderRadius: '50%',
                                    border: '2px solid var(--bg-secondary)',
                                    backgroundColor: 'var(--accent-color, #9b7dd4)',
                                    color: 'var(--accent-on-color, #fff)',
                                    transition: 'transform 0.15s, opacity 0.15s',
                                  }}
                                >
                                  <Check size={11} strokeWidth={3} />
                                </div>
                              </div>
                              <div
                                style={{
                                  overflow: 'hidden',
                                  width: '100%',
                                  fontSize: '0.74rem',
                                  lineHeight: '0.95rem',
                                  color: isSelected ? 'var(--accent-color, #9b7dd4)' : 'var(--text-main)',
                                  textAlign: 'center',
                                  textOverflow: 'ellipsis',
                                  whiteSpace: 'nowrap',
                                  transition: 'color 0.15s',
                                }}
                              >
                                {peer.name}
                              </div>
                            </button>
                          );
                        })}
                      </div>
                    </div>
                  )}

                  {showFolders && (
                    <div
                      className="scrollbar-none"
                      style={{
                        display: 'flex',
                        alignItems: 'center',
                        gap: '0.25rem',
                        marginTop: '0.5rem',
                        overflowX: 'auto',
                      }}
                    >
                      <button
                        type="button"
                        onClick={() => setActiveFolderId(null)}
                        aria-label={t('forward.all_chats', 'Все')}
                        style={{
                          padding: '0.35rem 0.75rem',
                          borderRadius: '0.75rem',
                          border: 'none',
                          fontSize: '0.84rem',
                          fontWeight: 500,
                          cursor: 'pointer',
                          flexShrink: 0,
                          backgroundColor: activeFolderId === null
                            ? 'color-mix(in srgb, var(--accent-color, #9b7dd4) 20%, transparent)'
                            : 'transparent',
                          color: activeFolderId === null
                            ? 'var(--accent-color, #9b7dd4)'
                            : 'var(--text-dim)',
                        }}
                      >
                        {t('forward.all_chats', 'Все')}
                      </button>
                      {folders.map((folder) => {
                        const isActive = activeFolderId === folder.id;
                        return (
                          <button
                            key={folder.id}
                            type="button"
                            onClick={() => setActiveFolderId(folder.id)}
                            aria-label={folder.name}
                            style={{
                              padding: '0.35rem 0.75rem',
                              borderRadius: '0.75rem',
                              border: 'none',
                              fontSize: '0.84rem',
                              fontWeight: 500,
                              cursor: 'pointer',
                              flexShrink: 0,
                              backgroundColor: isActive
                                ? 'color-mix(in srgb, var(--accent-color, #9b7dd4) 20%, transparent)'
                                : 'transparent',
                              color: isActive
                                ? 'var(--accent-color, #9b7dd4)'
                                : 'var(--text-dim)',
                            }}
                          >
                            {folder.name}
                          </button>
                        );
                      })}
                    </div>
                  )}
                </div>
              )}

              <div
                className="custom-chat-scrollbar"
                style={{
                  flex: 1,
                  minHeight: 0,
                  overflowX: 'hidden',
                  overflowY: 'auto',
                  marginTop: '0.75rem',
                  marginBottom: '1rem',
                  padding: '0.375rem 0.5rem 5.5rem',
                  borderRadius: '1.25rem',
                  backgroundColor: isLight ? 'rgba(0, 0, 0, 0.035)' : 'rgba(255, 255, 255, 0.04)',
                  display: 'flex',
                  flexDirection: 'column',
                  gap: '2px',
                  maskImage: 'linear-gradient(to bottom, #000 0%, #000 calc(100% - 7.75rem), rgba(0, 0, 0, 0.35) calc(100% - 4rem), transparent calc(100% - 0.75rem))',
                  WebkitMaskImage: 'linear-gradient(to bottom, #000 0%, #000 calc(100% - 7.75rem), rgba(0, 0, 0, 0.35) calc(100% - 4rem), transparent calc(100% - 0.75rem))',
                }}
              >
                {filteredChats.length === 0 ? (
                  <div
                    style={{
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'center',
                      height: '100%',
                      padding: '1rem',
                      color: 'var(--text-dim)',
                      fontSize: '0.9rem',
                    }}
                  >
                    {t('forward.no_chats', 'Чаты не найдены')}
                  </div>
                ) : (
                  filteredChats.map((chat) => {
                    const isNotes = chat.id === 'notes';
                    const isSelected = selectedIds.includes(chat.id);
                    const subtitle = getSubtitle(chat);

                    return (
                      <button
                        key={chat.id}
                        type="button"
                        onClick={() => handleToggleSelection(chat.id)}
                        aria-label={chat.name}
                        style={{
                          display: 'flex',
                          alignItems: 'center',
                          gap: '0.75rem',
                          padding: '0.45rem 0.625rem',
                          borderRadius: '0.875rem',
                          backgroundColor: isSelected
                            ? 'color-mix(in srgb, var(--accent-color, #9b7dd4) 12%, transparent)'
                            : 'transparent',
                          border: 'none',
                          width: '100%',
                          cursor: 'pointer',
                          transition: 'background-color 0.14s ease',
                          textAlign: 'left',
                          boxSizing: 'border-box',
                        }}
                        onMouseEnter={(e) => {
                          if (!isSelected) {
                            e.currentTarget.style.backgroundColor = 'var(--surface-hover, rgba(255, 255, 255, 0.06))';
                          }
                        }}
                        onMouseLeave={(e) => {
                          if (!isSelected) {
                            e.currentTarget.style.backgroundColor = 'transparent';
                          }
                        }}
                      >
                        <div style={{ flexShrink: 0, position: 'relative' }}>
                          {isNotes ? (
                            <div
                              style={{
                                width: '42px',
                                height: '42px',
                                borderRadius: '50%',
                                backgroundColor: 'var(--accent-color, #9b7dd4)',
                                display: 'flex',
                                alignItems: 'center',
                                justifyContent: 'center',
                                color: 'var(--accent-on-color, #ffffff)',
                              }}
                            >
                              <Bookmark size={19} />
                            </div>
                          ) : (
                            <Avatar
                              src={(chat as Chat).avatarUrl}
                              alt={chat.name}
                              className="w-[42px] h-[42px] rounded-full"
                              style={{ borderRadius: '9999px' }}
                            />
                          )}
                        </div>

                        <div style={{ flex: 1, minWidth: 0, display: 'flex', flexDirection: 'column' }}>
                          <span
                            style={{
                              fontSize: '0.96rem',
                              fontWeight: 500,
                              color: 'var(--text-main)',
                              overflow: 'hidden',
                              textOverflow: 'ellipsis',
                              whiteSpace: 'nowrap',
                            }}
                          >
                            {chat.name}
                          </span>
                          <span
                            style={{
                              fontSize: '0.82rem',
                              color: subtitle.online ? 'var(--accent-color, #9b7dd4)' : 'var(--text-dim)',
                              overflow: 'hidden',
                              textOverflow: 'ellipsis',
                              whiteSpace: 'nowrap',
                              marginTop: '1px',
                            }}
                          >
                            {subtitle.text}
                          </span>
                        </div>

                        <div
                          style={{
                            width: '1.375rem',
                            height: '1.375rem',
                            borderRadius: '50%',
                            flexShrink: 0,
                            display: 'flex',
                            alignItems: 'center',
                            justifyContent: 'center',
                            border: isSelected ? '2px solid var(--accent-color, #9b7dd4)' : `2px solid ${isLight ? 'rgba(0, 0, 0, 0.24)' : 'rgba(255, 255, 255, 0.25)'}`,
                            backgroundColor: isSelected ? 'var(--accent-color, #9b7dd4)' : 'transparent',
                            color: 'var(--accent-on-color, #ffffff)',
                            transition: 'background-color 0.15s, border-color 0.15s',
                            boxSizing: 'border-box',
                          }}
                        >
                          {isSelected && <Check size={13} strokeWidth={3} />}
                        </div>
                      </button>
                    );
                  })
                )}
              </div>
            </div>

            <div
              style={{
                position: 'absolute',
                zIndex: 3,
                right: 0,
                bottom: 0,
                left: 0,
                padding: '4.25rem 1rem 1rem',
                background: isLight
                  ? 'linear-gradient(to top, rgba(255, 255, 255, 0.98) 0%, rgba(255, 255, 255, 0.9) 48%, rgba(255, 255, 255, 0.42) 78%, transparent 100%)'
                  : 'linear-gradient(to top, rgba(8, 8, 12, 0.99) 0%, rgba(8, 8, 12, 0.9) 48%, rgba(8, 8, 12, 0.45) 78%, transparent 100%)',
                pointerEvents: 'none',
              }}
            >
              <div style={{ pointerEvents: 'auto' }}>
              {!showComposer ? (
                <button
                  type="button"
                  disabled={selectedCount === 0}
                  onClick={handleForwardToMultiple}
                  aria-label={selectedCount === 0 ? t('forward.select_chat', 'Выберите чаты') : t('chatWindow.forward', 'Переслать')}
                  style={{
                    width: '100%',
                    height: '2.875rem',
                    borderRadius: '1.5rem',
                    border: 'none',
                    backgroundColor: selectedCount === 0
                      ? (isLight ? 'rgba(0, 0, 0, 0.08)' : 'rgba(255, 255, 255, 0.08)')
                      : 'var(--accent-color, #9b7dd4)',
                    color: selectedCount === 0
                      ? 'var(--text-dim)'
                      : 'var(--accent-on-color, #ffffff)',
                    fontSize: '0.95rem',
                    fontWeight: 600,
                    cursor: selectedCount === 0 ? 'default' : 'pointer',
                    transition: 'background-color 0.16s ease, color 0.16s ease, opacity 0.16s ease',
                  }}
                >
                  {selectedCount === 0
                    ? t('forward.select_chat', 'Выберите чаты')
                    : t('chatWindow.forward', 'Переслать')}
                </button>
              ) : (
                <div style={{ display: 'flex' }}>
                  <div
                    style={{
                      display: 'flex',
                      flex: 1,
                      gap: '0.5rem',
                      alignItems: 'center',
                      padding: '0.1875rem',
                      paddingInlineStart: '1rem',
                      borderRadius: '1.5rem',
                      backgroundColor: isLight ? 'rgba(0, 0, 0, 0.06)' : 'rgba(255, 255, 255, 0.08)',
                      boxShadow: isLight ? '0 2px 8px rgba(0, 0, 0, 0.06)' : '0 2px 8px rgba(0, 0, 0, 0.15)',
                    }}
                  >
                    <input
                      type="text"
                      value={caption}
                      onChange={(e) => setCaption(e.target.value)}
                      placeholder={t('forward.caption_placeholder', 'Добавить подпись...')}
                      aria-label={t('forward.caption_placeholder', 'Добавить подпись...')}
                      style={{
                        flex: 1,
                        minWidth: 0,
                        height: '2rem',
                        padding: 0,
                        border: 'none',
                        fontSize: '0.95rem',
                        lineHeight: '2rem',
                        color: 'var(--text-main)',
                        backgroundColor: 'transparent',
                        outline: 'none',
                        userSelect: 'text',
                        WebkitUserSelect: 'text',
                      }}
                    />
                    <button
                      type="button"
                      onClick={handleForwardToMultiple}
                      aria-label={t('chatWindow.forward', 'Переслать')}
                      style={{
                        display: 'flex',
                        flexShrink: 0,
                        alignItems: 'center',
                        justifyContent: 'center',
                        height: '2.625rem',
                        padding: '0 1.0625rem',
                        borderRadius: '1.375rem',
                        border: 'none',
                        backgroundColor: 'var(--accent-color, #9b7dd4)',
                        color: 'var(--accent-on-color, #ffffff)',
                        cursor: 'pointer',
                        gap: '0.375rem',
                        fontSize: '0.875rem',
                        fontWeight: 600,
                      }}
                    >
                      <SendIcon />
                    </button>
                  </div>
                </div>
              )}
              </div>
            </div>
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>
  );

  if (typeof document !== 'undefined') {
    return createPortal(content, document.body);
  }
  return content;
};
