import React, { useState, useEffect, useRef, useCallback, useMemo } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import { useTranslation } from 'react-i18next';
import { sqliteStorage } from '../../services/sqliteStorage';
import {
  searchEmojis,
  getEmojiByChar,
} from '../../lib/emoji-data';
import { AnimatedEmoji } from './AnimatedEmoji';
import {
  getAnimatedEmojis,
  searchAnimatedEmojis,
  getAnimatedEmojiByChar,
} from '../../lib/animated-emojis';
import {
  addRecentAnimatedEmoji,
  getRecentAnimatedEmojis,
} from '../../services/sqliteStorage';

const ChevronIcon: React.FC<{ size?: number; className?: string; style?: React.CSSProperties }> = ({
  size = 16,
  className,
  style,
}) => (
  <svg
    xmlns="http://www.w3.org/2000/svg"
    viewBox="0 0 24 24"
    width={size}
    height={size}
    className={className}
    style={style}
  >
    <path
      fill="none"
      stroke="currentColor"
      strokeLinecap="round"
      strokeLinejoin="round"
      strokeWidth="2"
      d="m6 9l6 6l6-6"
    />
  </svg>
);

const SearchIcon: React.FC<{ size?: number; style?: React.CSSProperties }> = ({ size = 16, style }) => (
  <svg
    width={size}
    height={size}
    viewBox="0 0 24 24"
    fill="none"
    stroke="currentColor"
    strokeWidth="2"
    strokeLinecap="round"
    strokeLinejoin="round"
    style={style}
  >
    <circle cx="11" cy="11" r="8" />
    <line x1="21" y1="21" x2="16.65" y2="16.65" />
  </svg>
);

const ReplyIcon: React.FC<{ size?: number; style?: React.CSSProperties }> = ({ size = 20, style }) => (
  <svg
    width={size}
    height={size}
    viewBox="0 0 24 24"
    fill="none"
    stroke="currentColor"
    strokeWidth="2"
    strokeLinecap="round"
    strokeLinejoin="round"
    style={style}
  >
    <polyline points="9 14 4 9 9 4" />
    <path d="M20 20v-7a4 4 0 0 0-4-4H4" />
  </svg>
);

const EditIcon: React.FC<{ size?: number; style?: React.CSSProperties }> = ({ size = 20, style }) => (
  <svg
    width={size}
    height={size}
    viewBox="0 0 24 24"
    fill="none"
    stroke="currentColor"
    strokeWidth="2"
    strokeLinecap="round"
    strokeLinejoin="round"
    style={style}
  >
    <path d="M17 3a2.85 2.83 0 1 1 4 4L7.5 20.5 2 22l1.5-5.5Z" />
    <path d="m15 5 4 4" />
  </svg>
);

const CopyImageIcon: React.FC<{ size?: number; style?: React.CSSProperties }> = ({ size = 20, style }) => (
  <svg
    width={size}
    height={size}
    viewBox="0 0 24 24"
    fill="none"
    stroke="currentColor"
    strokeWidth="2"
    strokeLinecap="round"
    strokeLinejoin="round"
    style={style}
  >
    <rect width="18" height="18" x="3" y="3" rx="4" />
    <circle cx="9" cy="9" r="2" />
    <path d="m21 15-3.086-3.086a2 2 0 0 0-2.828 0L6 21" />
  </svg>
);

const CopyTextIcon: React.FC<{ size?: number; style?: React.CSSProperties }> = ({ size = 20, style }) => (
  <svg
    width={size}
    height={size}
    viewBox="0 0 24 24"
    fill="none"
    stroke="currentColor"
    strokeWidth="2"
    strokeLinecap="round"
    strokeLinejoin="round"
    style={style}
  >
    <rect width="13" height="13" x="8" y="8" rx="2" />
    <path d="M4 16c-1.1 0-2-.9-2-2V4c0-1.1.9-2 2-2h10c1.1 0 2 .9 2 2" />
  </svg>
);

const PinIcon: React.FC<{ size?: number; style?: React.CSSProperties }> = ({ size = 20, style }) => (
  <svg
    width={size}
    height={size}
    viewBox="0 0 24 24"
    fill="none"
    stroke="currentColor"
    strokeWidth="2"
    strokeLinecap="round"
    strokeLinejoin="round"
    style={style}
  >
    <line x1="12" y1="17" x2="12" y2="22" />
    <path d="M5 17h14v-1.76a2 2 0 0 0-1.11-1.79l-1.78-.89A2 2 0 0 1 15 10.77V7h1a1 1 0 0 0 1-1V5a1 1 0 0 0-1-1H8a1 1 0 0 0-1 1v1a1 1 0 0 0 1 1h1v3.77a2 2 0 0 1-1.11 1.79l-1.78.89A2 2 0 0 0 5 15.24Z" />
  </svg>
);

const UnpinIcon: React.FC<{ size?: number; style?: React.CSSProperties }> = ({ size = 20, style }) => (
  <svg
    width={size}
    height={size}
    viewBox="0 0 24 24"
    fill="none"
    stroke="currentColor"
    strokeWidth="2"
    strokeLinecap="round"
    strokeLinejoin="round"
    style={style}
  >
    <line x1="2" y1="2" x2="22" y2="22" />
    <line x1="12" y1="17" x2="12" y2="22" />
    <path d="M9 9v1.77a2 2 0 0 1-1.11 1.79l-1.78.89A2 2 0 0 0 5 15.24V17h12" />
    <path d="M15 9.34V7h1a1 1 0 0 0 1-1V5a1 1 0 0 0-1-1H8" />
  </svg>
);

const DownloadIcon: React.FC<{ size?: number; style?: React.CSSProperties }> = ({ size = 20, style }) => (
  <svg
    width={size}
    height={size}
    viewBox="0 0 24 24"
    fill="none"
    stroke="currentColor"
    strokeWidth="2"
    strokeLinecap="round"
    strokeLinejoin="round"
    style={style}
  >
    <path d="M12 4v12m0 0-4-4m4 4 4-4" />
    <path d="M4 17v2a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2v-2" />
  </svg>
);

const ForwardIcon: React.FC<{ size?: number; style?: React.CSSProperties }> = ({ size = 20, style }) => (
  <svg
    width={size}
    height={size}
    viewBox="0 0 24 24"
    fill="none"
    stroke="currentColor"
    strokeWidth="2"
    strokeLinecap="round"
    strokeLinejoin="round"
    style={style}
  >
    <polyline points="15 14 20 9 15 4" />
    <path d="M4 20v-7a4 4 0 0 1 4-4h12" />
  </svg>
);

const SelectIcon: React.FC<{ size?: number; style?: React.CSSProperties }> = ({ size = 20, style }) => (
  <svg
    width={size}
    height={size}
    viewBox="0 0 24 24"
    fill="none"
    stroke="currentColor"
    strokeWidth="2"
    strokeLinecap="round"
    strokeLinejoin="round"
    style={style}
  >
    <circle cx="12" cy="12" r="9" />
    <polyline points="9 12 11 14 15 10" />
  </svg>
);

const DeleteIcon: React.FC<{ size?: number; style?: React.CSSProperties }> = ({ size = 20, style }) => (
  <svg
    width={size}
    height={size}
    viewBox="0 0 24 24"
    fill="none"
    stroke="currentColor"
    strokeWidth="2"
    strokeLinecap="round"
    strokeLinejoin="round"
    style={style}
  >
    <path d="M3 6h18" />
    <path d="M19 6v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6" />
    <path d="M8 6V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2" />
  </svg>
);

const RetryIcon: React.FC<{ size?: number; style?: React.CSSProperties }> = ({ size = 20, style }) => (
  <svg
    width={size}
    height={size}
    viewBox="0 0 24 24"
    fill="none"
    stroke="currentColor"
    strokeWidth="2"
    strokeLinecap="round"
    strokeLinejoin="round"
    style={style}
  >
    <path d="M21 2v6h-6" />
    <path d="M3 12a9 9 0 0 1 15-6.7L21 8" />
    <path d="M3 22v-6h6" />
    <path d="M21 12a9 9 0 0 1-15 6.7L3 16" />
  </svg>
);

export interface ContextMenuState {
  visible: boolean;
  x: number;
  y: number;
  messageIndex: number;
  messageId?: string;
  isOwn: boolean;
  type: 'text' | 'singleImage' | 'multipleImages' | 'file' | 'sticker';
  hasMultipleImages: boolean;
  isFailed?: boolean;
}

const FREQUENT_REACTIONS_KEY = 'orbita-frequent-reactions';
const RECENT_REACTIONS_KEY = 'orbita-recent-reactions';
export const DEFAULT_QUICK_REACTIONS = ['❤️', '👍', '🔥', '🥰', '👏', '😁', '🎉'];
export const QUICK_REACTIONS = DEFAULT_QUICK_REACTIONS;

export const clampMenuPosition = (
  x: number,
  y: number,
  menuWidth = 296,
  menuHeight = 380
) => {
  const { innerWidth, innerHeight } = window;
  let adjustedX = x;
  let adjustedY = y;

  const OFFSET_FROM_SIDE = 16;

  if (x + menuWidth > innerWidth - OFFSET_FROM_SIDE) adjustedX = innerWidth - menuWidth - OFFSET_FROM_SIDE;
  if (y + menuHeight > innerHeight - OFFSET_FROM_SIDE) adjustedY = innerHeight - menuHeight - OFFSET_FROM_SIDE;
  if (adjustedX < OFFSET_FROM_SIDE) adjustedX = OFFSET_FROM_SIDE;
  if (adjustedY < OFFSET_FROM_SIDE) adjustedY = OFFSET_FROM_SIDE;

  return { x: adjustedX, y: adjustedY };
};

interface QuickReactionHeaderProps {
  onSelectReaction?: (emoji: string) => void;
  onCloseMenu: () => void;
  isExpanded: boolean;
  setIsExpanded: (val: boolean) => void;
  expandedHeight?: number;
}

export const QuickReactionHeader: React.FC<QuickReactionHeaderProps> = ({
  onSelectReaction,
  onCloseMenu,
  isExpanded,
  setIsExpanded,
  expandedHeight = 320,
}) => {
  const { t } = useTranslation();
  const [searchQuery, setSearchQuery] = useState('');
  const [displayLimit, setDisplayLimit] = useState(98);
  const searchInputRef = useRef<HTMLInputElement>(null);

  const [recentEmojis, setRecentEmojis] = useState<string[]>([...DEFAULT_QUICK_REACTIONS]);

  useEffect(() => {
    Promise.all([
      sqliteStorage.getJson<string[]>(FREQUENT_REACTIONS_KEY, []),
      getRecentAnimatedEmojis().catch(() => []),
    ]).then(([frequent, recentAnimated]) => {
      const merged = [
        ...(Array.isArray(frequent) ? frequent : []),
        ...(Array.isArray(recentAnimated) ? recentAnimated : []),
        ...DEFAULT_QUICK_REACTIONS,
      ];
      const unique = Array.from(new Set(merged)).slice(0, 36);
      if (unique.length > 0) {
        setRecentEmojis(unique);
      }
    }).catch(() => {});
  }, []);

  const handleSelect = useCallback(
    (emoji: string) => {
      onSelectReaction?.(emoji);
      addRecentAnimatedEmoji(emoji).catch(() => {});
      setRecentEmojis((prev) => {
        const updated = [emoji, ...prev.filter((e) => e !== emoji)].slice(0, 36);
        sqliteStorage.setJson(FREQUENT_REACTIONS_KEY, updated).catch(() => {});
        sqliteStorage.setJson(RECENT_REACTIONS_KEY, updated).catch(() => {});
        return updated;
      });
      onCloseMenu();
    },
    [onSelectReaction, onCloseMenu]
  );

  useEffect(() => {
    if (!isExpanded) {
      setDisplayLimit(98);
      setSearchQuery('');
    } else if (searchInputRef.current) {
      searchInputRef.current.focus();
    }
  }, [isExpanded]);

  const allEmojisList = useMemo(() => {
    if (!isExpanded) return [];
    if (searchQuery.trim()) {
      const animResults = searchAnimatedEmojis(searchQuery);
      if (animResults.length > 0) {
        return animResults.map((a) => ({ id: a.id, char: a.char }));
      }
      return searchEmojis(searchQuery);
    }
    const list: { id: string; char: string }[] = [];
    const seen = new Set<string>();
    for (const char of recentEmojis) {
      const anim = getAnimatedEmojiByChar(char);
      if (anim && !seen.has(anim.id)) {
        seen.add(anim.id);
        list.push({ id: anim.id, char: anim.char });
      } else {
        const em = getEmojiByChar(char);
        if (em && !seen.has(em.id)) {
          seen.add(em.id);
          list.push({ id: em.id, char: em.char });
        }
      }
    }
    const animatedCatalog = getAnimatedEmojis();
    for (const item of animatedCatalog) {
      if (!seen.has(item.id)) {
        seen.add(item.id);
        list.push({ id: item.id, char: item.char });
      }
    }
    return list;
  }, [isExpanded, searchQuery, recentEmojis]);

  const displayedEmojis = useMemo(() => {
    if (searchQuery.trim()) return allEmojisList;
    return allEmojisList.slice(0, displayLimit);
  }, [allEmojisList, searchQuery, displayLimit]);

  const handleGridScroll = useCallback((e: React.UIEvent<HTMLDivElement>) => {
    const { scrollTop, scrollHeight, clientHeight } = e.currentTarget;
    if (scrollHeight - scrollTop - clientHeight < 120) {
      const targetLimit = Math.ceil((scrollTop + clientHeight + 180) / 40) * 7;
      setDisplayLimit((prev) => Math.min(allEmojisList.length, Math.max(prev + 70, targetLimit)));
    }
  }, [allEmojisList.length]);

  return (
    <motion.div
      initial={false}
      animate={{
        height: isExpanded ? expandedHeight : 44,
        borderRadius: isExpanded ? '18px' : '9999px',
      }}
      transition={{ duration: 0.35, ease: [0.16, 1, 0.3, 1] }}
      className="relative select-none overflow-hidden flex flex-col"
      style={{
        width: '296px',
        backgroundColor: '#212121',
        border: 'none',
        boxShadow: isExpanded ? '0 8px 32px rgba(0, 0, 0, 0.5)' : '0 4px 20px rgba(0, 0, 0, 0.45)',
        willChange: 'height, border-radius',
      }}
    >
      <div className="flex items-center justify-between px-2 w-full h-[44px] flex-shrink-0 relative">
        <div
          className="flex-1 min-w-0 h-full flex items-center mr-1"
          style={{ overflow: isExpanded ? 'hidden' : 'visible' }}
        >
          <AnimatePresence mode="wait" initial={false}>
            {!isExpanded ? (
              <motion.div
                key="collapsed-reactions"
                initial={{ opacity: 0, x: -6 }}
                animate={{ opacity: 1, x: 0 }}
                exit={{ opacity: 0, x: -6 }}
                transition={{ duration: 0.2 }}
                className="flex items-center gap-[2px] h-full"
              >
                {recentEmojis.slice(0, 7).map((emoji) => (
                  <button
                    key={emoji}
                    type="button"
                    onClick={() => handleSelect(emoji)}
                    aria-label={emoji}
                    className="flex items-center justify-center flex-shrink-0 cursor-pointer transition-transform duration-150 ease-out hover:scale-125"
                    style={{
                      lineHeight: 1,
                      width: '34px',
                      height: '34px',
                      border: 'none',
                      background: 'transparent',
                      padding: 0,
                      userSelect: 'none',
                      borderRadius: '50%',
                    }}
                  >
                    <AnimatedEmoji
                      emoji={emoji}
                      size={26}
                      autoplay={false}
                      loop={false}
                      playOnHover={false}
                      staticOnly={true}
                      style={{ pointerEvents: 'none' }}
                      fallback={<span className="emoji-font" style={{ fontSize: '24px', lineHeight: 1 }}>{emoji}</span>}
                    />
                  </button>
                ))}
              </motion.div>
            ) : (
              <motion.div
                key="expanded-search"
                initial={{ opacity: 0, x: 6 }}
                animate={{ opacity: 1, x: 0 }}
                exit={{ opacity: 0, x: 6 }}
                transition={{ duration: 0.2 }}
                className="relative flex-1 flex items-center rounded-full px-2.5"
                style={{
                  backgroundColor: 'rgba(0, 0, 0, 0.28)',
                  border: 'none',
                  height: '32px',
                }}
              >
                <SearchIcon size={14} style={{ color: '#8e8e93', marginRight: '6px', flexShrink: 0 }} />
                <input
                  ref={searchInputRef}
                  type="text"
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  placeholder={t('common.search', 'Поиск')}
                  className="w-full bg-transparent border-none outline-none text-[13px]"
                  style={{
                    color: '#ffffff',
                    userSelect: 'text',
                    WebkitUserSelect: 'text',
                  }}
                />
              </motion.div>
            )}
          </AnimatePresence>
        </div>

        <button
          type="button"
          onClick={(e) => {
            e.stopPropagation();
            setIsExpanded(!isExpanded);
          }}
          aria-label={isExpanded ? t('common.collapse', 'Свернуть') : t('common.expand', 'Развернуть')}
          className="w-7 h-7 rounded-full transition-colors flex items-center justify-center flex-shrink-0 cursor-pointer ml-1"
          style={{
            backgroundColor: 'rgba(255, 255, 255, 0.08)',
            color: '#ffffff',
            border: 'none',
          }}
          onMouseEnter={(e) => {
            e.currentTarget.style.backgroundColor = 'rgba(255, 255, 255, 0.16)';
          }}
          onMouseLeave={(e) => {
            e.currentTarget.style.backgroundColor = 'rgba(255, 255, 255, 0.08)';
          }}
        >
          <motion.div
            animate={{ rotate: isExpanded ? 180 : 0 }}
            transition={{ duration: 0.35, ease: [0.16, 1, 0.3, 1] }}
            style={{ display: 'flex', alignItems: 'center', justifyContent: 'center' }}
          >
            <ChevronIcon size={16} />
          </motion.div>
        </button>
      </div>

      <AnimatePresence>
        {isExpanded && (
          <motion.div
            initial={{ opacity: 0, y: 8 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: 8 }}
            transition={{ duration: 0.3, ease: [0.16, 1, 0.3, 1] }}
            className="flex-1 overflow-y-auto overflow-x-hidden px-2 pb-2 custom-chat-scrollbar"
            onScroll={handleGridScroll}
          >
            <div className="grid grid-cols-7 gap-1 justify-items-center pt-1">
              {displayedEmojis.map((emoji) => (
                <button
                  key={emoji.id}
                  type="button"
                  onClick={() => handleSelect(emoji.char)}
                  aria-label={emoji.char}
                  className="flex items-center justify-center cursor-pointer rounded-xl transition-all hover:scale-115"
                  style={{
                    width: 36,
                    height: 36,
                    border: 'none',
                    background: 'transparent',
                    padding: 0,
                    borderRadius: '10px',
                  }}
                  onMouseEnter={(e) => {
                    e.currentTarget.style.backgroundColor = 'rgba(255, 255, 255, 0.08)';
                  }}
                  onMouseLeave={(e) => {
                    e.currentTarget.style.backgroundColor = 'transparent';
                  }}
                >
                  <AnimatedEmoji
                    emoji={emoji.char}
                    size={26}
                    autoplay={false}
                    loop={false}
                    playOnHover={false}
                    staticOnly={true}
                    style={{ pointerEvents: 'none' }}
                    fallback={<span className="emoji-font" style={{ fontSize: '24px', lineHeight: 1 }}>{emoji.char}</span>}
                  />
                </button>
              ))}
            </div>
          </motion.div>
        )}
      </AnimatePresence>
    </motion.div>
  );
};

interface MessageContextMenuProps {
  menu: ContextMenuState;
  setMenu: React.Dispatch<React.SetStateAction<ContextMenuState>>;
  onReply: () => void;
  onEdit: () => void;
  onPin: () => void;
  onDelete: () => void;
  isPinned: boolean;
  onCopy?: () => void;
  onCopyImage?: () => void;
  onSaveAs?: () => void;
  onForward?: () => void;
  onSelect: () => void;
  onSelectReaction?: (emoji: string) => void;
  canManageMessages?: boolean;
  onRetry?: () => void;
}

export const MessageContextMenu: React.FC<MessageContextMenuProps> = ({
  menu,
  setMenu,
  onReply,
  onEdit,
  onPin,
  onDelete,
  isPinned,
  onCopy,
  onCopyImage,
  onSaveAs,
  onForward,
  onSelect,
  onSelectReaction,
  canManageMessages,
  onRetry,
}) => {
  const { t } = useTranslation();
  const menuRef = useRef<HTMLDivElement>(null);
  const [isExpanded, setIsExpanded] = useState(false);

  useEffect(() => {
    const handleClickOutside = (e: MouseEvent) => {
      if (menuRef.current && !menuRef.current.contains(e.target as Node)) {
        setMenu((prev) => ({ ...prev, visible: false }));
      }
    };
    if (menu.visible) {
      document.addEventListener('mousedown', handleClickOutside);
      return () => document.removeEventListener('mousedown', handleClickOutside);
    }
  }, [menu.visible, setMenu]);

  if (!menu.visible) return null;

  const close = () => setMenu((prev) => ({ ...prev, visible: false }));

  const items: { label: string; onClick: () => void; icon: React.ReactNode; isDanger?: boolean }[] = [];

  if (menu.isFailed && onRetry) {
    items.push({
      label: t('common.retry', 'Повторить'),
      onClick: onRetry,
      icon: <RetryIcon size={20} />,
      isDanger: false,
    });
  }

  if (canManageMessages !== false) {
    items.push({
      label: t('common.reply', 'Ответить'),
      onClick: onReply,
      icon: <ReplyIcon size={20} />,
      isDanger: false,
    });
  }

  if (canManageMessages !== false && menu.isOwn && (menu.type === 'text' || menu.type === 'singleImage')) {
    items.push({
      label: t('common.edit', 'Изменить'),
      onClick: onEdit,
      icon: <EditIcon size={20} />,
      isDanger: false,
    });
  }

  if (menu.type === 'singleImage' && onCopyImage) {
    items.push({
      label: t('chatWindow.copy_image', 'Копировать изображение'),
      onClick: onCopyImage,
      icon: <CopyImageIcon size={20} />,
      isDanger: false,
    });
  }

  if (menu.type === 'text' && onCopy) {
    items.push({
      label: t('chatWindow.copy_text', 'Копировать текст'),
      onClick: onCopy,
      icon: <CopyTextIcon size={20} />,
      isDanger: false,
    });
  }

  if (canManageMessages !== false) {
    items.push({
      label: isPinned ? t('common.unpin', 'Открепить') : t('common.pin', 'Закрепить'),
      onClick: onPin,
      icon: isPinned ? <UnpinIcon size={20} /> : <PinIcon size={20} />,
      isDanger: false,
    });
  }

  if ((menu.type === 'singleImage' || menu.type === 'multipleImages' || menu.type === 'file') && onSaveAs) {
    items.push({
      label: t('chatWindow.download', 'Загрузка'),
      onClick: onSaveAs,
      icon: <DownloadIcon size={20} />,
      isDanger: false,
    });
  }

  if (onForward) {
    items.push({
      label: t('common.forward', 'Переслать'),
      onClick: onForward,
      icon: <ForwardIcon size={20} />,
      isDanger: false,
    });
  }

  items.push({
    label: t('chatWindow.select', 'Выбрать'),
    onClick: onSelect,
    icon: <SelectIcon size={20} />,
    isDanger: false,
  });

  if (canManageMessages !== false) {
    items.push({
      label: t('common.delete', 'Удалить'),
      onClick: onDelete,
      icon: <DeleteIcon size={20} />,
      isDanger: true,
    });
  }

  return (
    <motion.div
      ref={menuRef}
      initial={{ opacity: 0, scale: 0.95 }}
      animate={{ opacity: 1, scale: 1 }}
      exit={{ opacity: 0, scale: 0.95 }}
      transition={{ duration: 0.12 }}
      className="fixed z-[300] select-none"
      style={{
        left: menu.x,
        top: menu.y,
        transformOrigin: 'top left',
        width: '296px',
      }}
    >
      <div className="relative z-[2]">
        <QuickReactionHeader
          onSelectReaction={onSelectReaction}
          onCloseMenu={close}
          isExpanded={isExpanded}
          setIsExpanded={setIsExpanded}
          expandedHeight={320}
        />
      </div>

      <motion.div
        animate={{
          opacity: isExpanded ? 0 : 1,
          scale: isExpanded ? 0.95 : 1,
          y: isExpanded ? -6 : 0,
          pointerEvents: isExpanded ? 'none' : 'auto',
        }}
        transition={{ duration: 0.2, ease: [0.16, 1, 0.3, 1] }}
        className="select-none overflow-hidden absolute top-[50px] left-0 z-[1]"
        style={{
          width: '216px',
          backgroundColor: '#212121',
          borderRadius: '16px',
          border: 'none',
          boxShadow: '0 8px 28px rgba(0, 0, 0, 0.45)',
          padding: '5px',
          display: 'flex',
          flexDirection: 'column',
          gap: '2px',
        }}
      >
        {items.map((item, idx) => (
          <button
            key={idx}
            type="button"
            onClick={() => {
              item.onClick();
              close();
            }}
            className="w-full flex items-center text-[14px] font-normal normal-case transition-colors cursor-pointer select-none"
            style={{
              height: '38px',
              padding: '0 12px',
              gap: '14px',
              color: item.isDanger ? '#ff595a' : '#ffffff',
              borderRadius: '10px',
              border: 'none',
              backgroundColor: 'transparent',
            }}
            onMouseEnter={(e) => {
              e.currentTarget.style.backgroundColor = item.isDanger
                ? 'rgba(255, 89, 90, 0.12)'
                : 'rgba(255, 255, 255, 0.08)';
            }}
            onMouseLeave={(e) => {
              e.currentTarget.style.backgroundColor = 'transparent';
            }}
          >
            <span
              style={{
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                width: 20,
                height: 20,
                flexShrink: 0,
                color: item.isDanger ? '#ff595a' : '#ffffff',
              }}
            >
              {item.icon}
            </span>
            <span className="whitespace-nowrap">{item.label}</span>
          </button>
        ))}
      </motion.div>
    </motion.div>
  );
};
