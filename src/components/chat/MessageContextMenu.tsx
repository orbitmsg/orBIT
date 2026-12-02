import React, { useState, useEffect, useRef, useCallback, useMemo } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import { useTranslation } from 'react-i18next';
import { resolveStaticEmojiSource } from './AnimatedEmoji';
import { EmojiSpriteCanvasGrid, SpriteEmojiCanvasIcon, type SpriteEmojiItem, type SpriteGridEntry } from './EmojiSpriteCanvasGrid';
import { getAnimatedEmojis, getAnimatedEmojiByChar, searchAnimatedEmojis } from '../../lib/animated-emojis';
import { prewarmSpriteAndWebp } from '../../services/tgsSpriteCache';
import { useChatStore, type MessageReadReceipt } from '../../store/useChatStore';
export { DEFAULT_QUICK_REACTIONS, QUICK_REACTIONS } from '../../services/reactionHistory';
import { formatTimeOfDay } from '../../utils/messageUtils';
import { ArrowLeft, Eye, ListMusic } from 'lucide-react';
import { Avatar } from '../common/Avatar';
import { groupService } from '../../services/groupService';
import {
  DEFAULT_QUICK_REACTIONS,
  normalizeReactionChar,
  resolveToChar,
  initReactionHistory,
  getAllFrequentReactionsSync,
  recordReactionUsage,
  subscribeReactionHistory,
} from '../../services/reactionHistory';
import {
  WebADownIcon,
  WebASearchIcon,
  WebAReplyIcon,
  WebAEditIcon,
  WebACopyMediaIcon,
  WebACopyIcon,
  WebAPinIcon,
  WebAUnpinIcon,
  WebADownloadIcon,
  WebAForwardIcon,
  WebASelectIcon,
  WebADeleteIcon,
  WebAReloadIcon,
} from '../common/WebAIcons';

export interface ContextMenuState {
  visible: boolean;
  x: number;
  y: number;
  messageIndex: number;
  messageId?: string;
  isOwn: boolean;
  type: 'text' | 'singleImage' | 'multipleImages' | 'file' | 'sticker';
  hasMultipleImages: boolean;
  isAudioMusic?: boolean;
  isFailed?: boolean;
  isRead?: boolean;
  readAt?: number;
  msgTime?: number;
  chatId?: string | null;
  chatType?: 'private' | 'bot' | 'group';
  readBy?: MessageReadReceipt[];
}

export const clampMenuPosition = (
  x: number,
  y: number,
  menuWidth = 296,
  menuHeight = 360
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

const GRID_COLS = 7;
const GRID_ROW_HEIGHT = 40;

interface QuickReactionHeaderProps {
  onSelectReaction?: (emoji: string, sourceRect?: { left: number; top: number; width: number; height: number } | null) => void;
  onCloseMenu: () => void;
  isExpanded: boolean;
  setIsExpanded: (val: boolean) => void;
  expandedHeight?: number;
  isOwn?: boolean;
}

export const QuickReactionHeader: React.FC<QuickReactionHeaderProps> = ({
  onSelectReaction,
  onCloseMenu,
  isExpanded,
  setIsExpanded,
  expandedHeight = 320,
  isOwn = false,
}) => {
  const { t } = useTranslation();
  const emojiAutoplayReactions = useChatStore((s) => s.emojiAutoplayReactions);
  const chatElementAnimations = useChatStore((s) => s.chatElementAnimations);
  const isEmojiAnimationEnabled = Boolean(emojiAutoplayReactions && chatElementAnimations !== false);

  const [searchQuery, setSearchQuery] = useState('');
  const searchInputRef = useRef<HTMLInputElement>(null);

  const [recentEmojis, setRecentEmojis] = useState<string[]>(() => getAllFrequentReactionsSync());

  useEffect(() => {
    const initialChars = getAllFrequentReactionsSync().slice(0, 14);
    const warmupItems: Array<{ tgsUrl?: string; webpUrl?: string }> = [];
    for (const ch of initialChars) {
      const resolved = normalizeReactionChar(resolveToChar(ch)) || resolveToChar(ch);
      const anim = getAnimatedEmojiByChar(resolved);
      const tgsUrl = anim ? (anim.path || `/stickers/RestrictedEmoji_tgs/${anim.file}`) : undefined;
      const webpUrl = resolveStaticEmojiSource(anim?.path, anim?.file, anim?.id, resolved);
      if (tgsUrl || webpUrl) warmupItems.push({ tgsUrl, webpUrl });
    }
    if (warmupItems.length > 0) {
      prewarmSpriteAndWebp(warmupItems);
    }

    initReactionHistory().then((list) => {
      setRecentEmojis(list);
    });
    return subscribeReactionHistory((list) => {
      setRecentEmojis(list);
    });
  }, []);

  const handleSelect = useCallback(
    (
      rawEmoji: string,
      sourceRectOrEvent?: { left: number; top: number; width: number; height: number } | React.MouseEvent
    ) => {
      const emoji = resolveToChar(rawEmoji);
      let sourceRect: { left: number; top: number; width: number; height: number } | null = null;
      if (sourceRectOrEvent && 'left' in sourceRectOrEvent && typeof (sourceRectOrEvent as any).left === 'number') {
        sourceRect = sourceRectOrEvent as { left: number; top: number; width: number; height: number };
      } else if (sourceRectOrEvent && 'currentTarget' in sourceRectOrEvent) {
        const rect = (sourceRectOrEvent.currentTarget as HTMLElement)?.getBoundingClientRect?.();
        if (rect) {
          sourceRect = { left: rect.left, top: rect.top, width: rect.width, height: rect.height };
        }
      }
      onSelectReaction?.(emoji, sourceRect);
      recordReactionUsage(emoji);
      onCloseMenu();
    },
    [onSelectReaction, onCloseMenu]
  );

  useEffect(() => {
    if (!isExpanded) {
      setSearchQuery('');
    } else if (searchInputRef.current) {
      searchInputRef.current.focus();
    }
  }, [isExpanded]);

  const reactionItems: SpriteEmojiItem[] = useMemo(() => {
    const q = searchQuery.trim();
    if (q) {
      return searchAnimatedEmojis(q).map((item) => {
        const tgsUrl = item.path || `/stickers/RestrictedEmoji_tgs/${item.file}`;
        const webpUrl = resolveStaticEmojiSource(tgsUrl, item.file, item.id, item.char) || '';
        return {
          id: item.id,
          char: item.char,
          tgsUrl,
          webpUrl,
          name: item.name,
        };
      });
    }

    const list: SpriteEmojiItem[] = [];
    const seenIds = new Set<string>();
    const seenChars = new Set<string>();

    const addAnimItem = (item: { id: string; char: string; file: string; path: string; name?: string }) => {
      if (seenIds.has(item.id) || seenChars.has(item.char)) return;
      seenIds.add(item.id);
      seenChars.add(item.char);
      const tgsUrl = item.path || `/stickers/RestrictedEmoji_tgs/${item.file}`;
      const webpUrl = resolveStaticEmojiSource(tgsUrl, item.file, item.id, item.char) || '';
      list.push({
        id: item.id,
        char: item.char,
        tgsUrl,
        webpUrl,
        name: item.name,
      });
    };

    for (const raw of recentEmojis) {
      const ch = normalizeReactionChar(resolveToChar(raw)) || resolveToChar(raw);
      const anim = getAnimatedEmojiByChar(ch);
      if (anim) addAnimItem(anim);
    }
    const allAnimated = getAnimatedEmojis();
    for (let i = 0; i < allAnimated.length; i++) {
      addAnimItem(allAnimated[i]);
    }
    return list;
  }, [recentEmojis, searchQuery]);

  const reactionGridEntries: SpriteGridEntry[] = useMemo(() => {
    const entries: SpriteGridEntry[] = [
      { type: 'spacer', id: 'top-pad', height: 6 },
    ];
    for (let i = 0; i < reactionItems.length; i += GRID_COLS) {
      entries.push({
        type: 'row',
        id: `rx-row-${i}`,
        items: reactionItems.slice(i, i + GRID_COLS),
        height: GRID_ROW_HEIGHT,
      });
    }
    entries.push({ type: 'spacer', id: 'bottom-pad', height: 6 });
    return entries;
  }, [reactionItems]);

  const quickBarItems: SpriteEmojiItem[] = useMemo(() => {
    const picked: SpriteEmojiItem[] = [];
    const seen = new Set<string>();
    const addChar = (raw: string) => {
      const ch = normalizeReactionChar(resolveToChar(raw)) || resolveToChar(raw);
      if (!ch || seen.has(ch)) return;
      seen.add(ch);
      const anim = getAnimatedEmojiByChar(ch);
      const tgsUrl = anim ? (anim.path || `/stickers/RestrictedEmoji_tgs/${anim.file}`) : '';
      const webpUrl = resolveStaticEmojiSource(tgsUrl, anim?.file, anim?.id, ch) || '';
      picked.push({
        id: anim?.id || ch,
        char: ch,
        tgsUrl,
        webpUrl,
        name: anim?.name,
      });
    };
    for (const raw of recentEmojis) {
      if (picked.length >= 7) break;
      addChar(raw);
    }
    for (const c of DEFAULT_QUICK_REACTIONS) {
      if (picked.length >= 7) break;
      addChar(c);
    }
    return picked;
  }, [recentEmojis]);

  return (
    <div className="relative select-none" style={{ width: '296px' }}>
      <motion.div
        initial={false}
        animate={{
          height: isExpanded ? expandedHeight : 44,
          borderRadius: isExpanded ? 16 : 22,
        }}
        transition={{ duration: 0.35, ease: [0.16, 1, 0.3, 1] }}
        className="overflow-hidden flex flex-col w-full relative z-[2]"
        style={{
          border: 'none',
          boxShadow: isExpanded ? 'var(--tg-menu-shadow, 0 8px 32px rgba(0, 0, 0, 0.45))' : 'var(--tg-menu-shadow, 0 4px 16px rgba(0, 0, 0, 0.35))',
          willChange: 'height, border-radius',
        }}
      >
        <div
          className="pointer-events-none absolute inset-0 z-0"
          style={{
            backgroundColor: 'var(--tg-menu-bg, rgba(33, 33, 33, 0.72))',
            backdropFilter: 'var(--tg-menu-backdrop-filter, blur(50px)) saturate(1.4)',
            WebkitBackdropFilter: 'var(--tg-menu-backdrop-filter, blur(50px)) saturate(1.4)',
            contain: 'strict',
          }}
        />
        <div className="flex items-center justify-between px-2 w-full h-[44px] flex-shrink-0 relative z-[20]">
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
                {quickBarItems.map((item) => (
                    <button
                      key={item.char}
                      type="button"
                      onMouseDown={(e) => e.stopPropagation()}
                      onClick={(e) => handleSelect(item.char, e)}
                      aria-label={item.name || item.char}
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
                      <span className="pointer-events-none flex items-center justify-center select-none" style={{ width: '28px', height: '28px' }}>
                        <SpriteEmojiCanvasIcon
                          tgsUrl={item.tgsUrl}
                          webpUrl={item.webpUrl}
                          char={item.char}
                          size={28}
                          animate={isEmojiAnimationEnabled}
                        />
                      </span>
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
                  backgroundColor: 'var(--surface-container-soft, rgba(0, 0, 0, 0.22))',
                  border: 'none',
                  height: '32px',
                }}
              >
                <WebASearchIcon size={16} style={{ color: 'var(--text-dim, #8e8e93)', marginRight: '6px', flexShrink: 0 }} />
                <input
                  ref={searchInputRef}
                  type="text"
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  placeholder={t('common.search', 'Поиск')}
                  className="w-full bg-transparent border-none outline-none text-[13px]"
                  style={{
                    color: 'var(--text-main, #ffffff)',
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
          className="w-8 h-8 rounded-full transition-colors flex items-center justify-center flex-shrink-0 cursor-pointer ml-1"
          style={{
            backgroundColor: 'var(--surface-container-soft, rgba(255, 255, 255, 0.08))',
            color: 'var(--text-main, #ffffff)',
            border: 'none',
          }}
          onMouseEnter={(e) => {
            e.currentTarget.style.backgroundColor = 'var(--surface-hover, rgba(255, 255, 255, 0.16))';
          }}
          onMouseLeave={(e) => {
            e.currentTarget.style.backgroundColor = 'var(--surface-container-soft, rgba(255, 255, 255, 0.08))';
          }}
        >
          <motion.div
            animate={{ rotate: isExpanded ? 180 : 0 }}
            transition={{ duration: 0.35, ease: [0.16, 1, 0.3, 1] }}
            style={{ display: 'flex', alignItems: 'center', justifyContent: 'center' }}
          >
            <WebADownIcon size={18} />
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
            className="flex-1 w-full overflow-hidden relative z-[1]"
            style={{ height: expandedHeight - 44 }}
          >
            <EmojiSpriteCanvasGrid
              width={296}
              height={expandedHeight - 44}
              entries={reactionGridEntries}
              columns={GRID_COLS}
              iconSize={28}
              paddingX={8}
              animate={isEmojiAnimationEnabled}
              resetScrollKey={searchQuery}
              onSelectItem={(item, rect) => handleSelect(item.char, rect)}
            />
          </motion.div>
        )}
      </AnimatePresence>
      </motion.div>

      <AnimatePresence>
        {!isExpanded && (
          <motion.div
            initial={{ opacity: 0, scale: 0.5 }}
            animate={{ opacity: 1, scale: 1 }}
            exit={{ opacity: 0, scale: 0.5 }}
            transition={{ duration: 0.15 }}
            style={{ pointerEvents: 'none' }}
          >
            <div
              style={{
                position: 'absolute',
                width: '14px',
                height: '14px',
                borderRadius: '50%',
                backgroundColor: 'var(--tg-menu-bg, rgba(33, 33, 33, 0.72))',
                backdropFilter: 'var(--tg-menu-backdrop-filter, blur(50px)) saturate(1.4)',
                WebkitBackdropFilter: 'var(--tg-menu-backdrop-filter, blur(50px)) saturate(1.4)',
                bottom: '-7px',
                ...(isOwn ? { right: '22px' } : { left: '22px' }),
                boxShadow: 'var(--tg-menu-shadow, 0 2px 6px rgba(0, 0, 0, 0.35))',
                zIndex: 1,
              }}
            />
            <div
              style={{
                position: 'absolute',
                width: '7px',
                height: '7px',
                borderRadius: '50%',
                backgroundColor: 'var(--tg-menu-bg, rgba(33, 33, 33, 0.72))',
                backdropFilter: 'var(--tg-menu-backdrop-filter, blur(50px)) saturate(1.4)',
                WebkitBackdropFilter: 'var(--tg-menu-backdrop-filter, blur(50px)) saturate(1.4)',
                bottom: '-18px',
                ...(isOwn ? { right: '14px' } : { left: '14px' }),
                boxShadow: 'var(--tg-menu-shadow, 0 2px 4px rgba(0, 0, 0, 0.3))',
                zIndex: 1,
              }}
            />
          </motion.div>
        )}
      </AnimatePresence>
    </div>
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
  onAddToPlaylist?: () => void;
  onForward?: () => void;
  onSelect: () => void;
  onSelectReaction?: (emoji: string, sourceRect?: { left: number; top: number; width: number; height: number } | null) => void;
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
  onAddToPlaylist,
  onForward,
  onSelect,
  onSelectReaction,
  canManageMessages,
  onRetry,
}) => {
  const { t, i18n } = useTranslation();
  const menuRef = useRef<HTMLDivElement>(null);
  const [isExpanded, setIsExpanded] = useState(false);
  const [menuView, setMenuView] = useState<'main' | 'seenBy'>('main');
  const [liveReaders, setLiveReaders] = useState<MessageReadReceipt[]>(menu.readBy || []);
  const [isLoadingReaders, setIsLoadingReaders] = useState(false);

  useEffect(() => {
    setMenuView('main');
    setLiveReaders(menu.readBy || []);
    if (menu.visible && menu.chatType === 'group' && menu.chatId && menu.messageId) {
      setIsLoadingReaders(true);
      groupService
        .fetchMessageReaders(menu.chatId, menu.messageId)
        .then((readers) => {
          if (Array.isArray(readers)) {
            setLiveReaders(readers);
          }
        })
        .catch(() => {})
        .finally(() => setIsLoadingReaders(false));
    }
  }, [menu.visible, menu.chatType, menu.chatId, menu.messageId, menu.readBy]);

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
  const timeFormat = useChatStore.getState().timeFormat;
  const showSeconds = useChatStore.getState().showSeconds;
  const activeLang = i18n.language || 'en';

  const formatReadTimeLabel = (): string | null => {
    if (!menu.isOwn || (!menu.readAt && !menu.isRead)) return null;
    if (!menu.readAt) return t('message.read_status', 'Прочитано');
    const readDate = new Date(menu.readAt);
    const nowDate = new Date();
    const timePart = formatTimeOfDay(menu.readAt, timeFormat, showSeconds);
    const sameDay = readDate.toDateString() === nowDate.toDateString();
    if (sameDay) {
      return t('message.read_at', { time: timePart, defaultValue: `Прочитано в ${timePart}` });
    }
    const dayStr = readDate.toLocaleDateString(activeLang, { day: 'numeric', month: 'short' });
    return t('message.read_at_date', { date: dayStr, time: timePart, defaultValue: `Прочитано ${dayStr} в ${timePart}` });
  };

  const readLabel = formatReadTimeLabel();

  const items: { label: string; onClick: () => void; icon: React.ReactNode; isDanger?: boolean }[] = [];

  if (menu.isFailed && onRetry) {
    items.push({
      label: t('common.retry', 'Повторить'),
      onClick: onRetry,
      icon: <WebAReloadIcon size={20} />,
      isDanger: false,
    });
  }

  if (canManageMessages !== false) {
    items.push({
      label: t('common.reply', 'Ответить'),
      onClick: onReply,
      icon: <WebAReplyIcon size={20} />,
      isDanger: false,
    });
  }

  if (canManageMessages !== false && menu.isOwn && (menu.type === 'text' || menu.type === 'singleImage')) {
    items.push({
      label: t('common.edit', 'Изменить'),
      onClick: onEdit,
      icon: <WebAEditIcon size={20} />,
      isDanger: false,
    });
  }

  if (menu.type === 'singleImage' && onCopyImage) {
    items.push({
      label: t('chatWindow.copy_image', 'Копировать изображение'),
      onClick: onCopyImage,
      icon: <WebACopyMediaIcon size={20} />,
      isDanger: false,
    });
  }

  if (menu.type === 'text' && onCopy) {
    items.push({
      label: t('chatWindow.copy_text', 'Копировать текст'),
      onClick: onCopy,
      icon: <WebACopyIcon size={20} />,
      isDanger: false,
    });
  }

  if (canManageMessages !== false) {
    items.push({
      label: isPinned ? t('common.unpin', 'Открепить') : t('common.pin', 'Закрепить'),
      onClick: onPin,
      icon: isPinned ? <WebAUnpinIcon size={20} /> : <WebAPinIcon size={20} />,
      isDanger: false,
    });
  }

  if (menu.isAudioMusic && onAddToPlaylist) {
    items.push({
      label: t('profile.add_to_playlist', 'Добавить в плейлист'),
      onClick: onAddToPlaylist,
      icon: <ListMusic size={19} />,
      isDanger: false,
    });
  }

  if ((menu.type === 'singleImage' || menu.type === 'multipleImages' || menu.type === 'file') && onSaveAs) {
    items.push({
      label: t('chatWindow.download', 'Загрузка'),
      onClick: onSaveAs,
      icon: <WebADownloadIcon size={20} />,
      isDanger: false,
    });
  }

  if (onForward) {
    items.push({
      label: t('common.forward', 'Переслать'),
      onClick: onForward,
      icon: <WebAForwardIcon size={20} />,
      isDanger: false,
    });
  }

  items.push({
    label: t('chatWindow.select', 'Выбрать'),
    onClick: onSelect,
    icon: <WebASelectIcon size={20} />,
    isDanger: false,
  });

  if (canManageMessages !== false) {
    items.push({
      label: t('common.delete', 'Удалить'),
      onClick: onDelete,
      icon: <WebADeleteIcon size={20} />,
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
      className="fixed z-[300] select-none flex flex-col"
      style={{
        left: menu.x,
        top: menu.y,
        transformOrigin: menu.isOwn ? 'top right' : 'top left',
        width: '296px',
      }}
    >
      <div className="relative z-[2] w-full">
        <QuickReactionHeader
          onSelectReaction={onSelectReaction}
          onCloseMenu={close}
          isExpanded={isExpanded}
          setIsExpanded={setIsExpanded}
          expandedHeight={320}
          isOwn={menu.isOwn}
        />
      </div>

      <motion.div
        initial={{ opacity: 0, scale: 0.95 }}
        animate={{
          opacity: isExpanded ? 0 : 1,
          scale: isExpanded ? 0.95 : 1,
          y: isExpanded ? -6 : 0,
          pointerEvents: isExpanded ? 'none' : 'auto',
        }}
        transition={{ duration: 0.2, ease: [0.16, 1, 0.3, 1] }}
        className="select-none overflow-hidden absolute top-[56px] z-[1]"
        style={{
          left: menu.isOwn ? 0 : 'auto',
          right: menu.isOwn ? 'auto' : 0,
          minWidth: menuView === 'seenBy' ? '248px' : '180px',
          width: menuView === 'seenBy' ? '264px' : 'max-content',
          backgroundColor: 'var(--tg-menu-bg, rgba(33, 33, 33, 0.72))',
          backdropFilter: 'blur(50px) saturate(1.4)',
          WebkitBackdropFilter: 'blur(50px) saturate(1.4)',
          borderRadius: '16px',
          border: 'none',
          boxShadow: 'var(--tg-menu-shadow, 0 8px 28px rgba(0, 0, 0, 0.44))',
          padding: '4px 0',
          display: 'flex',
          flexDirection: 'column',
        }}
      >
        {menuView === 'seenBy' ? (
          <div className="flex flex-col w-full">
            <button
              type="button"
              onClick={() => setMenuView('main')}
              aria-label={t('common.back', 'Назад')}
              className="flex items-center gap-2 px-3 py-2 border-none bg-transparent text-left cursor-pointer text-[var(--text-main)] hover:bg-[var(--tg-menu-item-hover,rgba(255,255,255,0.08))]"
              style={{ borderBottom: '1px solid var(--surface-border, rgba(255,255,255,0.08))' }}
            >
              <ArrowLeft size={16} className="shrink-0" />
              <span className="text-[13.5px] font-semibold truncate">
                {t('group.seenByHeader', { count: liveReaders.length, defaultValue: `Прочитали (${liveReaders.length})` })}
              </span>
            </button>
            <div className="max-h-[250px] overflow-y-auto py-1 custom-scrollbar">
              {isLoadingReaders && liveReaders.length === 0 ? (
                <div className="px-4 py-3 text-[12.5px] text-[var(--text-dim)]">{t('common.loading', 'Загрузка...')}</div>
              ) : liveReaders.length === 0 ? (
                <div className="px-4 py-3 text-[12.5px] text-[var(--text-dim)]">{t('group.noReadersYet', 'Пока никто не прочитал')}</div>
              ) : (
                liveReaders.map((r) => {
                  const rDate = new Date(r.readAt);
                  const nowDate = new Date();
                  const timePart = formatTimeOfDay(r.readAt, timeFormat, showSeconds);
                  const readTimeText = rDate.toDateString() === nowDate.toDateString()
                    ? timePart
                    : `${rDate.toLocaleDateString(activeLang, { day: 'numeric', month: 'short' })} ${timePart}`;
                  return (
                    <div
                      key={`${r.userId}_${r.readAt}`}
                      className="flex items-center gap-2.5 px-3 py-1.5"
                    >
                      <Avatar src={r.avatarUrl} alt={r.nickname || r.userId} className="w-7 h-7 rounded-full shrink-0" />
                      <div className="flex-1 min-w-0">
                        <div className="text-[13px] font-medium text-[var(--text-main)] truncate">
                          {r.nickname || r.userCode || r.userId}
                        </div>
                        <div className="text-[11px] text-[var(--text-dim)]">
                          {readTimeText}
                        </div>
                      </div>
                    </div>
                  );
                })
              )}
            </div>
          </div>
        ) : (
        <>
        {items.map((item, idx) => (
          <button
            key={idx}
            type="button"
            onClick={() => {
              item.onClick();
              close();
            }}
            className="flex items-center text-[14px] leading-[14px] font-[500] normal-case transition-all cursor-pointer select-none active:scale-[0.96]"
            style={{
              height: '32px',
              padding: '4px 12px',
              margin: '0 4px',
              color: item.isDanger ? '#ff595a' : 'var(--text-main, #ffffff)',
              borderRadius: '12px',
              border: 'none',
              backgroundColor: 'transparent',
              textAlign: 'start',
            }}
            onMouseEnter={(e) => {
              e.currentTarget.style.backgroundColor = item.isDanger
                ? 'rgba(255, 89, 90, 0.12)'
                : 'var(--tg-menu-item-hover, var(--surface-hover, rgba(255, 255, 255, 0.08)))';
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
                width: '20px',
                height: '20px',
                marginInlineEnd: '20px',
                flexShrink: 0,
                color: item.isDanger ? '#ff595a' : 'currentColor',
              }}
            >
              {item.icon}
            </span>
            <span className="whitespace-nowrap" style={{ paddingRight: '12px' }}>
              {item.label}
            </span>
          </button>
        ))}
        {menu.chatType === 'group' && menu.isOwn && !menu.isFailed ? (
          <button
            type="button"
            onClick={() => {
              if (liveReaders.length > 0) setMenuView('seenBy');
            }}
            aria-label={t('group.seenByCount', { count: liveReaders.length, defaultValue: `Прочитали: ${liveReaders.length}` })}
            className="flex items-center justify-between w-full border-none bg-transparent text-left select-none cursor-pointer hover:bg-[var(--tg-menu-item-hover,rgba(255,255,255,0.08))]"
            style={{
              marginTop: '4px',
              padding: '6px 12px',
              borderTop: '1px solid var(--surface-border, rgba(255, 255, 255, 0.08))',
              color: 'var(--text-dim, #9e9ea6)',
              fontSize: '12px',
              fontWeight: 500,
              gap: '8px',
            }}
          >
            <div className="flex items-center gap-2 min-w-0">
              <Eye size={15} style={{ color: liveReaders.length > 0 ? 'var(--accent-text, var(--accent-color, #8774E1))' : 'currentColor' }} className="shrink-0" />
              <span className="truncate whitespace-nowrap">
                {liveReaders.length > 0
                  ? t('group.seenByCount', { count: liveReaders.length, defaultValue: `Прочитали: ${liveReaders.length}` })
                  : t('group.noReadersYet', 'Пока никто не прочитал')}
              </span>
            </div>
            {liveReaders.length > 0 && (
              <div className="flex items-center -space-x-1.5 shrink-0">
                {liveReaders.slice(0, 3).map((r) => (
                  <Avatar key={r.userId} src={r.avatarUrl} alt={r.nickname || r.userId} className="w-4 h-4 rounded-full ring-1 ring-[var(--bg-secondary,#212121)]" />
                ))}
              </div>
            )}
          </button>
        ) : readLabel && (
          <div
            className="flex items-center select-none"
            style={{
              marginTop: '4px',
              padding: '6px 12px 4px',
              borderTop: '1px solid var(--surface-border, rgba(255, 255, 255, 0.08))',
              color: 'var(--text-dim, #9e9ea6)',
              fontSize: '12px',
              fontWeight: 500,
              gap: '10px',
            }}
          >
            <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="var(--accent-text, var(--accent-color, #8774E1))" strokeWidth="2.1" strokeLinecap="round" strokeLinejoin="round" className="shrink-0">
              <path d="M1.5 12.5l5 5L17 7" />
              <path d="M7.5 12.5l5 5L23 7" />
            </svg>
            <span className="truncate whitespace-nowrap">{readLabel}</span>
          </div>
        )}
        </>
        )}
      </motion.div>
    </motion.div>
  );
};
