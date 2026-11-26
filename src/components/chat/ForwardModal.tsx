import React, { useState, useMemo, useEffect, useRef, useCallback } from 'react';
import { createPortal } from 'react-dom';
import { motion, AnimatePresence } from 'framer-motion';
import { useTranslation } from 'react-i18next';
import { X, Search, Bookmark, Check, Send } from 'lucide-react';
import { useChatStore, Message, Chat } from '../../store/useChatStore';
import { Avatar } from '../common/Avatar';

interface ForwardModalProps {
  isOpen: boolean;
  onClose: () => void;
  messagesToForward: Message[];
  onForward: (targetChatId: string) => void;
}

type RecipientItem = Chat | { id: 'notes'; name: string; type: 'notes' };

export const ForwardModal: React.FC<ForwardModalProps> = ({
  isOpen,
  onClose,
  messagesToForward,
  onForward,
}) => {
  const { t } = useTranslation();
  const [searchQuery, setSearchQuery] = useState('');
  const [selectedChatId, setSelectedChatId] = useState<string | null>(null);
  const [activeFolderId, setActiveFolderId] = useState<string | null>(null);
  const searchInputRef = useRef<HTMLInputElement>(null);

  const chats = useChatStore((s) => s.chats);
  const pinnedChatIds = useChatStore((s) => s.pinnedChatIds);
  const folders = useChatStore((s) => s.folders);
  const activeChatId = useChatStore((s) => s.activeChatId);
  const usersById = useChatStore((s) => s.usersById);
  const messagesByChatId = useChatStore((s) => s.messagesByChatId);

  useEffect(() => {
    if (isOpen) {
      setSearchQuery('');
      setSelectedChatId(null);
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
      const nameMatch = c.name.toLowerCase().includes(q);
      if (nameMatch) return true;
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

  const selectedRecipient = useMemo(
    () => (selectedChatId ? allRecipients.find((c) => c.id === selectedChatId) || null : null),
    [selectedChatId, allRecipients]
  );

  const handleConfirm = useCallback(() => {
    if (!selectedChatId) return;
    onForward(selectedChatId);
  }, [selectedChatId, onForward]);

  useEffect(() => {
    if (!isOpen) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        e.stopPropagation();
        onClose();
      } else if (e.key === 'Enter' && selectedChatId) {
        e.preventDefault();
        e.stopPropagation();
        handleConfirm();
      }
    };
    window.addEventListener('keydown', handleKeyDown, true);
    return () => window.removeEventListener('keydown', handleKeyDown, true);
  }, [isOpen, selectedChatId, handleConfirm, onClose]);

  const getSubtitle = (chat: RecipientItem): { text: string; accent?: boolean } => {
    if (chat.id === 'notes') {
      return { text: t('forward.saved_messages_sub', 'Личные заметки') };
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
    const profile = (c.peerCode ? usersById[c.peerCode] : undefined) || usersById[c.id];
    if (c.online) {
      return { text: t('forward.online', 'в сети'), accent: true };
    }
    const username = c.username || profile?.username;
    if (username) {
      return { text: `@${username.replace(/^@+/, '')}` };
    }
    return { text: t('forward.dialog', 'Диалог') };
  };

  if (!isOpen) return null;

  const content = (
    <AnimatePresence>
      <motion.div
        initial={{ opacity: 0 }}
        animate={{ opacity: 1 }}
        exit={{ opacity: 0 }}
        transition={{ duration: 0.14 }}
        className="fixed inset-0 z-[500] flex items-center justify-center p-4 select-none"
        style={{
          backgroundColor: 'rgba(0, 0, 0, 0.55)',
          backdropFilter: 'none',
          WebkitBackdropFilter: 'none',
        }}
        onClick={onClose}
      >
        <motion.div
          initial={{ opacity: 0, scale: 0.96, y: 8 }}
          animate={{ opacity: 1, scale: 1, y: 0 }}
          exit={{ opacity: 0, scale: 0.96, y: 8 }}
          transition={{ duration: 0.16, ease: 'easeOut' }}
          onClick={(e) => e.stopPropagation()}
          style={{
            width: '100%',
            maxWidth: '420px',
            height: 'min(600px, 84vh)',
            backgroundColor: 'color-mix(in srgb, var(--bg-secondary, #1e1b2e) 96%, #000)',
            borderRadius: '20px',
            border: 'none',
            boxShadow: '0 24px 60px rgba(0, 0, 0, 0.55)',
            display: 'flex',
            flexDirection: 'column',
            overflow: 'hidden',
            boxSizing: 'border-box',
          }}
        >
          <div
            style={{
              padding: '14px 16px 8px',
              display: 'flex',
              alignItems: 'center',
              gap: '10px',
              flexShrink: 0,
            }}
          >
            <button
              type="button"
              onClick={onClose}
              aria-label={t('common.cancel', 'Отмена')}
              style={{
                width: '36px',
                height: '36px',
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
                e.currentTarget.style.backgroundColor = 'var(--surface-hover)';
                e.currentTarget.style.color = 'var(--text-main)';
              }}
              onMouseLeave={(e) => {
                e.currentTarget.style.backgroundColor = 'transparent';
                e.currentTarget.style.color = 'var(--text-dim)';
              }}
            >
              <X size={20} />
            </button>

            <h3
              style={{
                margin: 0,
                fontSize: '18px',
                fontWeight: 600,
                color: 'var(--text-main)',
                flex: 1,
                minWidth: 0,
              }}
            >
              {t('forward.forward_to', 'Переслать...')}
            </h3>

            {messagesToForward.length > 1 && (
              <span
                style={{
                  fontSize: '12px',
                  fontWeight: 600,
                  padding: '3px 9px',
                  borderRadius: '999px',
                  backgroundColor: 'color-mix(in srgb, var(--accent-color, #9b7dd4) 16%, transparent)',
                  color: 'var(--accent-color, #9b7dd4)',
                }}
              >
                {messagesToForward.length}
              </span>
            )}
          </div>

          <div style={{ padding: '4px 16px 8px', flexShrink: 0 }}>
            <div
              style={{
                display: 'flex',
                alignItems: 'center',
                flexWrap: 'wrap',
                gap: '6px',
                backgroundColor: 'var(--surface-container-soft, rgba(128, 128, 128, 0.14))',
                borderRadius: '20px',
                padding: '6px 12px',
                minHeight: '40px',
                boxSizing: 'border-box',
              }}
            >
              {selectedRecipient ? (
                <button
                  type="button"
                  onClick={() => setSelectedChatId(null)}
                  aria-label={selectedRecipient.name}
                  style={{
                    display: 'inline-flex',
                    alignItems: 'center',
                    gap: '6px',
                    padding: '2px 8px 2px 3px',
                    borderRadius: '999px',
                    backgroundColor: 'color-mix(in srgb, var(--accent-color, #9b7dd4) 22%, transparent)',
                    color: 'var(--text-main)',
                    border: 'none',
                    fontSize: '13px',
                    fontWeight: 500,
                    cursor: 'pointer',
                    maxWidth: '180px',
                  }}
                >
                  {selectedRecipient.id === 'notes' ? (
                    <span
                      style={{
                        width: '22px',
                        height: '22px',
                        borderRadius: '50%',
                        backgroundColor: 'var(--accent-color, #9b7dd4)',
                        display: 'inline-flex',
                        alignItems: 'center',
                        justifyContent: 'center',
                        color: 'var(--accent-on-color, #fff)',
                        flexShrink: 0,
                      }}
                    >
                      <Bookmark size={12} />
                    </span>
                  ) : (
                    <Avatar
                      src={(selectedRecipient as Chat).avatarUrl}
                      alt={selectedRecipient.name}
                      className="w-[22px] h-[22px] rounded-full flex-shrink-0"
                      style={{ borderRadius: '9999px' }}
                    />
                  )}
                  <span className="truncate">{selectedRecipient.name}</span>
                  <X size={13} style={{ color: 'var(--text-dim)', flexShrink: 0 }} />
                </button>
              ) : (
                <Search size={16} style={{ color: 'var(--text-dim)', flexShrink: 0 }} />
              )}

              <input
                ref={searchInputRef}
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder={selectedRecipient ? '' : t('forward.search_placeholder', 'Поиск...')}
                aria-label={t('forward.search_placeholder', 'Поиск...')}
                style={{
                  background: 'transparent',
                  border: 'none',
                  outline: 'none',
                  color: 'var(--text-main)',
                  fontSize: '14px',
                  flex: 1,
                  minWidth: '80px',
                  userSelect: 'text',
                  WebkitUserSelect: 'text',
                }}
              />

              {searchQuery && (
                <button
                  type="button"
                  onClick={() => setSearchQuery('')}
                  aria-label={t('common.cancel', 'Отмена')}
                  style={{
                    background: 'transparent',
                    border: 'none',
                    color: 'var(--text-dim)',
                    cursor: 'pointer',
                    padding: '2px',
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                  }}
                >
                  <X size={15} />
                </button>
              )}
            </div>
          </div>

          {!searchQuery.trim() && folders.length > 0 && (
            <div
              className="scrollbar-none"
              style={{
                display: 'flex',
                alignItems: 'center',
                gap: '4px',
                padding: '0 16px 8px',
                overflowX: 'auto',
                flexShrink: 0,
              }}
            >
              <button
                type="button"
                onClick={() => setActiveFolderId(null)}
                aria-label={t('forward.all_chats', 'Все')}
                style={{
                  padding: '5px 12px',
                  borderRadius: '999px',
                  border: 'none',
                  fontSize: '13px',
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
                      padding: '5px 12px',
                      borderRadius: '999px',
                      border: 'none',
                      fontSize: '13px',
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

          <div
            className="custom-chat-scrollbar"
            style={{
              flex: 1,
              minHeight: 0,
              overflowY: 'auto',
              margin: '0 14px',
              padding: '6px',
              borderRadius: '18px 18px 0 0',
              backgroundColor: 'color-mix(in srgb, var(--bg-primary, #12101a) 55%, transparent)',
              display: 'flex',
              flexDirection: 'column',
              gap: '2px',
            }}
          >
            {filteredChats.length === 0 ? (
              <div
                style={{
                  flex: 1,
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  padding: '32px 16px',
                  color: 'var(--text-dim)',
                  fontSize: '14px',
                }}
              >
                {t('forward.no_chats', 'Чаты не найдены')}
              </div>
            ) : (
              filteredChats.map((chat) => {
                const isNotes = chat.id === 'notes';
                const isCurrent = chat.id === activeChatId;
                const isSelected = selectedChatId === chat.id;
                const subtitle = getSubtitle(chat);

                return (
                  <button
                    key={chat.id}
                    type="button"
                    onClick={() => setSelectedChatId((prev) => (prev === chat.id ? null : chat.id))}
                    onDoubleClick={() => onForward(chat.id)}
                    aria-label={chat.name}
                    style={{
                      display: 'flex',
                      alignItems: 'center',
                      gap: '12px',
                      padding: '8px 10px',
                      borderRadius: '12px',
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
                        e.currentTarget.style.backgroundColor = 'var(--surface-hover, rgba(255,255,255,0.06))';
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
                        <>
                          <Avatar
                            src={(chat as Chat).avatarUrl}
                            alt={chat.name}
                            className="w-11 h-11 rounded-full"
                            style={{ borderRadius: '9999px' }}
                          />
                          {(chat as Chat).type === 'private' && (chat as Chat).online && (
                            <span
                              style={{
                                position: 'absolute',
                                right: '1px',
                                bottom: '1px',
                                width: '11px',
                                height: '11px',
                                borderRadius: '50%',
                                backgroundColor: 'var(--accent-color, #9b7dd4)',
                                border: '2px solid var(--bg-secondary, #1e1b2e)',
                              }}
                            />
                          )}
                        </>
                      )}
                    </div>

                    <div style={{ flex: 1, minWidth: 0, display: 'flex', flexDirection: 'column' }}>
                      <div style={{ display: 'flex', alignItems: 'center', gap: '6px' }}>
                        <span
                          style={{
                            fontSize: '15px',
                            fontWeight: 500,
                            color: 'var(--text-main)',
                            overflow: 'hidden',
                            textOverflow: 'ellipsis',
                            whiteSpace: 'nowrap',
                          }}
                        >
                          {chat.name}
                        </span>
                        {isCurrent && (
                          <span
                            style={{
                              fontSize: '11.5px',
                              color: 'var(--accent-color, #9b7dd4)',
                              fontWeight: 500,
                              flexShrink: 0,
                            }}
                          >
                            ({t('forward.current', 'текущий')})
                          </span>
                        )}
                      </div>
                      <span
                        style={{
                          fontSize: '13px',
                          color: subtitle.accent ? 'var(--accent-color, #9b7dd4)' : 'var(--text-dim)',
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
                        width: '22px',
                        height: '22px',
                        borderRadius: '50%',
                        flexShrink: 0,
                        display: 'flex',
                        alignItems: 'center',
                        justifyContent: 'center',
                        border: isSelected ? 'none' : '2px solid rgba(255, 255, 255, 0.25)',
                        backgroundColor: isSelected ? 'var(--accent-color, #9b7dd4)' : 'transparent',
                        color: 'var(--accent-on-color, #ffffff)',
                        transition: 'all 0.14s ease',
                        boxSizing: 'border-box',
                      }}
                    >
                      {isSelected && <Check size={14} strokeWidth={3} />}
                    </div>
                  </button>
                );
              })
            )}
          </div>

          <div
            style={{
              padding: '10px 14px 14px',
              flexShrink: 0,
            }}
          >
            <button
              type="button"
              disabled={!selectedChatId}
              onClick={handleConfirm}
              aria-label={selectedChatId ? t('chatWindow.forward', 'Переслать') : t('forward.select_chat', 'Выберите чат')}
              style={{
                width: '100%',
                height: '44px',
                borderRadius: '12px',
                border: 'none',
                backgroundColor: selectedChatId
                  ? 'var(--accent-color, #9b7dd4)'
                  : 'var(--surface-container-soft, rgba(128, 128, 128, 0.14))',
                color: selectedChatId
                  ? 'var(--accent-on-color, #ffffff)'
                  : 'var(--text-dim)',
                fontSize: '14.5px',
                fontWeight: 600,
                cursor: selectedChatId ? 'pointer' : 'default',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                gap: '8px',
                transition: 'background-color 0.16s ease, color 0.16s ease',
              }}
            >
              {selectedChatId && <Send size={16} />}
              <span>
                {selectedChatId
                  ? t('chatWindow.forward', 'Переслать')
                  : t('forward.select_chat', 'Выберите чат')}
              </span>
            </button>
          </div>
        </motion.div>
      </motion.div>
    </AnimatePresence>
  );

  if (typeof document !== 'undefined') {
    return createPortal(content, document.body);
  }
  return content;
};
