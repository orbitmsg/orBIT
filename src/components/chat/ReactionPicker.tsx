import React, { useState, useRef, useEffect, useMemo, useCallback } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import { Search } from 'lucide-react';
import { Virtuoso } from 'react-virtuoso';
import { useTranslation } from 'react-i18next';
import {
  sqliteStorage,
  getRecentAnimatedEmojis,
  addRecentAnimatedEmoji,
} from '../../services/sqliteStorage';
import {
  ANIMATED_EMOJI_CATEGORIES,
  getAnimatedEmojisByCategory,
  searchAnimatedEmojis,
  getAnimatedEmojiByChar,
} from '../../lib/animated-emojis';
import { AnimatedEmoji } from './AnimatedEmoji';
import { batchPreloadAnimatedEmojis } from '../../services/animatedEmojiManager';

interface ReactionPickerProps {
  onSelect: (emoji: string) => void;
  onClose: () => void;
  anchorEl: HTMLElement | null;
}

const COLUMNS = 7;
const EMOJI_SIZE = 34;
const GAP = 4;
const PADDING = 4;
const PICKER_WIDTH = COLUMNS * EMOJI_SIZE + (COLUMNS - 1) * GAP + 2 * PADDING + 12;
const PICKER_HEIGHT = 330;

interface ReactionEntry {
  id: string;
  char: string;
  name?: string;
}

type ListItem =
  | { type: 'header'; category: string; label: string }
  | { type: 'row'; emojis: ReactionEntry[] };

export const ReactionPicker: React.FC<ReactionPickerProps> = ({
  onSelect,
  onClose,
  anchorEl,
}) => {
  const { t } = useTranslation();
  const [searchQuery, setSearchQuery] = useState('');
  const pickerRef = useRef<HTMLDivElement>(null);
  const searchInputRef = useRef<HTMLInputElement>(null);

  const [recentEmojis, setRecentEmojis] = useState<string[]>(['❤️', '👍', '🔥', '🥰', '👏']);

  useEffect(() => {
    getRecentAnimatedEmojis()
      .then((list) => {
        if (Array.isArray(list) && list.length > 0) {
          setRecentEmojis(list);
          return;
        }
        return sqliteStorage.getJson<string[]>('orbita-recent-reactions', ['❤️', '👍', '🔥', '🥰', '👏']);
      })
      .then((list) => {
        if (Array.isArray(list) && list.length > 0) {
          setRecentEmojis(list);
        }
      })
      .catch(() => {});
  }, []);

  const handleSelect = useCallback(
    (emojiChar: string) => {
      onSelect(emojiChar);
      addRecentAnimatedEmoji(emojiChar).catch(() => {});
      setRecentEmojis((prev) => {
        const updated = [emojiChar, ...prev.filter((e) => e !== emojiChar)].slice(0, 14);
        sqliteStorage.setJson('orbita-recent-reactions', updated).catch(() => {});
        return updated;
      });
      onClose();
    },
    [onSelect, onClose]
  );

  useEffect(() => {
    if (searchInputRef.current) {
      searchInputRef.current.focus();
    }
    const firstCat = getAnimatedEmojisByCategory('people');
    const urls = firstCat.slice(0, 80).map((item) => item.path || `/stickers/RestrictedEmoji_tgs/${item.file}`);
    batchPreloadAnimatedEmojis(urls);
  }, []);

  useEffect(() => {
    const handleClickOutside = (e: MouseEvent) => {
      if (
        pickerRef.current &&
        !pickerRef.current.contains(e.target as Node) &&
        anchorEl &&
        !anchorEl.contains(e.target as Node)
      ) {
        onClose();
      }
    };
    document.addEventListener('mousedown', handleClickOutside);
    return () => document.removeEventListener('mousedown', handleClickOutside);
  }, [anchorEl, onClose]);

  const groupedRows = useMemo((): ListItem[] => {
    if (searchQuery.trim()) {
      const results = searchAnimatedEmojis(searchQuery);
      const rows: ListItem[] = [];
      for (let i = 0; i < results.length; i += COLUMNS) {
        rows.push({
          type: 'row',
          emojis: results.slice(i, i + COLUMNS).map((item) => ({
            id: item.id,
            char: item.char,
            name: item.name,
          })),
        });
      }
      return rows;
    }

    const rows: ListItem[] = [];

    const recentItems: ReactionEntry[] = [];
    const seenRecent = new Set<string>();
    for (const char of recentEmojis) {
      const animated = getAnimatedEmojiByChar(char);
      if (animated && !seenRecent.has(animated.id)) {
        seenRecent.add(animated.id);
        recentItems.push({ id: animated.id, char: animated.char, name: animated.name });
      } else if (!seenRecent.has(char)) {
        seenRecent.add(char);
        recentItems.push({ id: char, char });
      }
    }

    if (recentItems.length > 0) {
      rows.push({ type: 'header', category: 'recent', label: t('chat.recent', 'Недавние') });
      for (let i = 0; i < recentItems.length; i += COLUMNS) {
        rows.push({ type: 'row', emojis: recentItems.slice(i, i + COLUMNS) });
      }
    }

    const categoryTitles: Record<string, string> = {
      people: t('chat.smileys', 'Смайлы и люди'),
      nature: t('chat.animals', 'Животные и природа'),
      foods: t('chat.food', 'Еда и напитки'),
      activity: t('chat.activities', 'Активности'),
      places: t('chat.travel', 'Путешествия и места'),
      objects: t('chat.objects', 'Предметы'),
      symbols: t('chat.symbols', 'Символы'),
      flags: t('chat.flags', 'Флаги'),
    };

    for (const cat of ANIMATED_EMOJI_CATEGORIES) {
      const emojis = getAnimatedEmojisByCategory(cat.id);
      if (emojis.length === 0) continue;
      rows.push({
        type: 'header',
        category: cat.id,
        label: categoryTitles[cat.id] || cat.id,
      });
      for (let i = 0; i < emojis.length; i += COLUMNS) {
        rows.push({
          type: 'row',
          emojis: emojis.slice(i, i + COLUMNS).map((item) => ({
            id: item.id,
            char: item.char,
            name: item.name,
          })),
        });
      }
    }

    return rows;
  }, [searchQuery, recentEmojis, t]);

  const renderItem = (_index: number, item: ListItem) => {
    if (item.type === 'header') {
      return (
        <div className="px-2 py-1 text-[11px] font-semibold text-white/50 uppercase tracking-wider select-none">
          {item.label}
        </div>
      );
    }

    return (
      <div
        className="grid px-1"
        style={{
          gridTemplateColumns: `repeat(${COLUMNS}, ${EMOJI_SIZE}px)`,
          gap: GAP,
          padding: `0 ${PADDING}px`,
          contain: 'layout style paint',
        }}
      >
        {item.emojis.map((emoji) => (
          <button
            key={emoji.id}
            type="button"
            onClick={() => handleSelect(emoji.char)}
            aria-label={emoji.name || emoji.char}
            className="flex items-center justify-center rounded-lg hover:bg-white/10 transition-colors"
            style={{
              width: EMOJI_SIZE,
              height: EMOJI_SIZE,
              cursor: 'pointer',
              border: 'none',
              background: 'none',
              padding: 0,
            }}
          >
            <AnimatedEmoji
              emoji={emoji.char}
              char={emoji.char}
              id={emoji.id}
              size={28}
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
    );
  };

  const positionStyle = useMemo(() => {
    if (!anchorEl) {
      return { top: 0, left: 0 };
    }

    const rect = anchorEl.getBoundingClientRect();
    let left = rect.left;
    let top = rect.top - PICKER_HEIGHT - 8;

    if (left + PICKER_WIDTH > window.innerWidth) {
      left = window.innerWidth - PICKER_WIDTH - 12;
    }
    if (left < 12) {
      left = 12;
    }

    if (top < 12) {
      top = rect.bottom + 8;
    }

    return { top, left };
  }, [anchorEl]);

  return (
    <AnimatePresence>
      <motion.div
        ref={pickerRef}
        initial={{ opacity: 0, scale: 0.95, y: 10 }}
        animate={{ opacity: 1, scale: 1, y: 0 }}
        exit={{ opacity: 0, scale: 0.95, y: 10 }}
        transition={{ duration: 0.15, ease: 'easeOut' }}
        style={{
          position: 'fixed',
          top: positionStyle.top,
          left: positionStyle.left,
          width: `${PICKER_WIDTH}px`,
          height: `${PICKER_HEIGHT}px`,
          zIndex: 99999,
          backgroundColor: 'var(--surface-container-strong, #1f1b2e)',
          borderRadius: '16px',
          boxShadow: '0 12px 40px rgba(0, 0, 0, 0.6)',
          border: '1px solid rgba(255, 255, 255, 0.12)',
          userSelect: 'none',
          WebkitUserSelect: 'none',
          display: 'flex',
          flexDirection: 'column',
          overflow: 'hidden',
        }}
      >
        <div className="px-2.5 pt-2 pb-1 flex-shrink-0 flex flex-col gap-1.5">
          <div className="relative flex items-center bg-white/10 rounded-full px-2.5 py-1 border border-white/5">
            <Search size={14} className="text-white/40 mr-1.5 flex-shrink-0" />
            <input
              ref={searchInputRef}
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder={t('common.search')}
              className="w-full bg-transparent border-none outline-none text-xs text-white placeholder:text-white/30"
              style={{ userSelect: 'text', WebkitUserSelect: 'text' }}
            />
          </div>
        </div>

        <div className="flex-1 overflow-hidden px-1 py-1" style={{ overflowX: 'hidden' }}>
          {groupedRows.length === 0 ? (
            <div className="flex items-center justify-center py-4 text-white/40 text-xs">
              {t('common.no_results')}
            </div>
          ) : (
            <Virtuoso
              style={{ height: '100%', width: '100%', willChange: 'transform' }}
              data={groupedRows}
              itemContent={renderItem}
              increaseViewportBy={300}
              initialTopMostItemIndex={0}
            />
          )}
        </div>
      </motion.div>
    </AnimatePresence>
  );
};
