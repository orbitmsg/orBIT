import { useState, useRef, useEffect, useMemo, useCallback } from 'react';
import { motion } from 'framer-motion';
import { Search } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { sqliteStorage } from '../../services/sqliteStorage';
import {
  getAnimatedEmojis,
  searchAnimatedEmojis,
  getAnimatedEmojiByChar,
  getAnimatedEmojiById,
  AnimatedEmojiItem,
} from '../../lib/animated-emojis';
import { resolveStaticEmojiSource } from './AnimatedEmoji';
import { EmojiSpriteCanvasGrid, type SpriteEmojiItem, type SpriteGridEntry } from './EmojiSpriteCanvasGrid';
import { STICKER_CELL_PX } from '../../services/tgsSpriteCache';
import {
  GIF_REACTIONS,
  fetchGifsOnline,
  GifItem,
  STICKER_PACKS,
  StickerItem,
  searchStickers,
} from '../../lib/stickers-and-gifs';
import { useChatStore } from '../../store/useChatStore';

interface EmojiPickerProps {
  onSelect: (emoji: string) => void;
  onSelectGif?: (gifUrl: string) => void;
  onSelectSticker?: (sticker: StickerItem) => void;
  onClose: () => void;
  onBackspace?: () => void;
  anchorEl: HTMLElement | null;
  headerEl?: HTMLElement | null;
  recentEmojis: string[];
  onRecentUpdate: (emoji: string) => void;
  horizontalOffset?: number;
  zIndex?: number;
  onMouseEnter?: () => void;
  onMouseLeave?: () => void;
  onTabChange?: (tab: TabType) => void;
  anchorMode?: 'input' | 'button';
  emojiOnly?: boolean;
}

type TabType = 'emoji' | 'stickers' | 'gif';

const EMOJI_COLUMNS = 8;
const EMOJI_ROW_HEIGHT = 42;
const STICKER_COLUMNS = 4;
const STICKER_ROW_HEIGHT = 86;
const PICKER_WIDTH_DESKTOP = 380;
const PICKER_HEIGHT_DESKTOP = 460;
const MOBILE_BREAKPOINT = 650;
const MOBILE_HEIGHT = 420;

let cachedAllSpriteEmojis: SpriteEmojiItem[] | null = null;
const spriteEmojiLookup = new Map<string, SpriteEmojiItem>();

function toSpriteEmojiItem(it: AnimatedEmojiItem): SpriteEmojiItem {
  const tgsUrl = it.path || `/stickers/RestrictedEmoji_tgs/${it.file}`;
  const webpUrl = resolveStaticEmojiSource(tgsUrl, it.file, it.id, it.char) || '';
  return {
    id: it.id,
    char: it.char,
    tgsUrl,
    webpUrl,
    name: it.name,
  };
}

function getAllSpriteEmojis(): SpriteEmojiItem[] {
  if (cachedAllSpriteEmojis) return cachedAllSpriteEmojis;
  const all = getAnimatedEmojis();
  const list: SpriteEmojiItem[] = new Array(all.length);
  for (let i = 0; i < all.length; i++) {
    const mapped = toSpriteEmojiItem(all[i]);
    list[i] = mapped;
    if (mapped.id) spriteEmojiLookup.set(mapped.id, mapped);
    if (mapped.char && !spriteEmojiLookup.has(mapped.char)) spriteEmojiLookup.set(mapped.char, mapped);
  }
  cachedAllSpriteEmojis = list;
  return list;
}

export function prewarmEmojiPickerData(): void {
  getAllSpriteEmojis();
}

function stickerToSpriteItem(s: StickerItem): SpriteEmojiItem {
  const isTgs = s.url.toLowerCase().endsWith('.tgs');
  return {
    id: s.id,
    char: s.emoji || '',
    tgsUrl: isTgs ? s.url : '',
    webpUrl: isTgs ? (s.thumbUrl || '') : (s.thumbUrl || s.url),
    name: s.name,
  };
}

let cachedStickerPackEntries: SpriteGridEntry[] | null = null;

function getStickerPackEntries(): SpriteGridEntry[] {
  if (cachedStickerPackEntries) return cachedStickerPackEntries;
  const entries: SpriteGridEntry[] = [{ type: 'spacer', id: 'st-top', height: 4 }];
  for (const pack of STICKER_PACKS) {
    entries.push({
      type: 'header',
      id: `pack-${pack.id}`,
      catId: pack.id,
      title: pack.title,
      height: 30,
    });
    for (let i = 0; i < pack.stickers.length; i += STICKER_COLUMNS) {
      entries.push({
        type: 'row',
        id: `${pack.id}-row-${i}`,
        items: pack.stickers.slice(i, i + STICKER_COLUMNS).map(stickerToSpriteItem),
        height: STICKER_ROW_HEIGHT,
      });
    }
    entries.push({ type: 'spacer', id: `${pack.id}-sp`, height: 8 });
  }
  cachedStickerPackEntries = entries;
  return entries;
}

export const EmojiPicker = ({
  onSelect,
  onSelectGif,
  onSelectSticker,
  onClose,
  onBackspace,
  anchorEl,
  headerEl,
  recentEmojis,
  onRecentUpdate,
  zIndex,
  onMouseEnter,
  onMouseLeave,
  onTabChange,
  anchorMode = 'input',
  emojiOnly = false,
}: EmojiPickerProps) => {
  const { t } = useTranslation();
  const emojiAutoplayPicker = useChatStore((s) => s.emojiAutoplayPicker);
  const stickersAutoplayPanel = useChatStore((s) => s.stickersAutoplayPanel);
  const chatElementAnimations = useChatStore((s) => s.chatElementAnimations);
  const isEmojiPickerAnimated = Boolean(emojiAutoplayPicker && chatElementAnimations !== false);
  const isStickerPanelAnimated = Boolean(stickersAutoplayPanel && chatElementAnimations !== false);
  const isStickerHoverAnimated = Boolean(chatElementAnimations !== false && !stickersAutoplayPanel);
  const [activeTab, setActiveTab] = useState<TabType>('emoji');
  const [searchQuery, setSearchQuery] = useState('');
  const [activeGifReaction, setActiveGifReaction] = useState('trending');

  const handleBackspace = useCallback(() => {
    if (onBackspace) {
      onBackspace();
    } else {
      try {
        document.execCommand('delete');
      } catch {}
    }
  }, [onBackspace]);

  useEffect(() => {
    onTabChange?.(activeTab);
  }, []);

  const pickerRef = useRef<HTMLDivElement>(null);
  const searchInputRef = useRef<HTMLInputElement>(null);
  const [headerRectTick, setHeaderRectTick] = useState(0);

  useEffect(() => {
    if (!headerEl || typeof ResizeObserver === 'undefined') return;
    const ro = new ResizeObserver(() => setHeaderRectTick((v) => v + 1));
    ro.observe(headerEl);
    return () => ro.disconnect();
  }, [headerEl]);

  const [windowDimensions, setWindowDimensions] = useState(() => ({
    width: typeof window !== 'undefined' ? window.innerWidth : 1200,
    height: typeof window !== 'undefined' ? window.innerHeight : 800,
  }));

  const [isMobile, setIsMobile] = useState(() =>
    typeof window !== 'undefined' ? window.innerWidth < MOBILE_BREAKPOINT : false
  );

  useEffect(() => {
    const handleResize = () => {
      setWindowDimensions({
        width: window.innerWidth,
        height: window.innerHeight,
      });
      setIsMobile(window.innerWidth < MOBILE_BREAKPOINT);
    };
    window.addEventListener('resize', handleResize);
    return () => window.removeEventListener('resize', handleResize);
  }, []);

  const [recentAnimatedIds, setRecentAnimatedIds] = useState<string[]>(() => {
    const fromStorage = sqliteStorage.getRecentAnimatedEmojisSync();
    if (fromStorage && fromStorage.length > 0) return fromStorage;
    return recentEmojis || [];
  });

  useEffect(() => {
    sqliteStorage.getRecentAnimatedEmojis().then((list) => {
      if (Array.isArray(list) && list.length > 0) {
        setRecentAnimatedIds((prev) => {
          if (prev.length === list.length && prev.every((v, i) => v === list[i])) return prev;
          return list;
        });
      }
    }).catch(() => {});
  }, []);

  const recentAnimatedList = useMemo(() => {
    const list: AnimatedEmojiItem[] = [];
    const seen = new Set<string>();
    for (const key of recentAnimatedIds) {
      if (!key || seen.has(key)) continue;
      const item = getAnimatedEmojiByChar(key) || getAnimatedEmojiById(key);
      if (item && !seen.has(item.id)) {
        seen.add(item.id);
        list.push(item);
      }
    }
    return list;
  }, [recentAnimatedIds]);

  const handleSelectEmoji = useCallback(
    (item: AnimatedEmojiItem) => {
      const selectedValue = item.char || item.id;
      onSelect(selectedValue);
      onRecentUpdate(selectedValue);
      sqliteStorage.addRecentAnimatedEmoji(item.id || item.char).catch(() => {});
      setRecentAnimatedIds((prev) => {
        const id = item.id || item.char;
        return [id, ...prev.filter((x) => x !== id)].slice(0, 32);
      });
    },
    [onSelect, onRecentUpdate]
  );

  const handleSelectGifItem = useCallback(
    (gif: GifItem) => {
      if (onSelectGif) {
        let finalUrl = gif.url;
        if (finalUrl && finalUrl.includes('giphy.com') && finalUrl.endsWith('.gif')) {
          finalUrl = finalUrl.replace(/\/giphy\.gif$/i, '/giphy.mp4').replace(/\.gif$/i, '.mp4');
        }
        onSelectGif(finalUrl);
      }
      onClose();
    },
    [onSelectGif, onClose]
  );

  const [recentStickerIds, setRecentStickerIds] = useState<string[]>([]);

  useEffect(() => {
    sqliteStorage.getJson<string[]>('orbita-recent-stickers', []).then((list) => {
      if (Array.isArray(list) && list.length > 0) {
        setRecentStickerIds(list);
      }
    }).catch(() => {});
  }, []);

  const allStickersMap = useMemo(() => {
    const map = new Map<string, StickerItem>();
    for (const p of STICKER_PACKS) {
      for (const s of p.stickers) {
        map.set(s.id, s);
      }
    }
    return map;
  }, []);

  const recentStickers = useMemo(() => {
    const res: StickerItem[] = [];
    for (const id of recentStickerIds) {
      const st = allStickersMap.get(id);
      if (st) res.push(st);
    }
    return res;
  }, [recentStickerIds, allStickersMap]);

  const handleSelectSticker = useCallback(
    (sticker: StickerItem) => {
      setRecentStickerIds((prev) => {
        const next = [sticker.id, ...prev.filter((id) => id !== sticker.id)].slice(0, 16);
        sqliteStorage.setJson('orbita-recent-stickers', next).catch(() => {});
        return next;
      });
      if (onSelectSticker) {
        onSelectSticker(sticker);
      }
      requestAnimationFrame(() => {
        onClose();
      });
    },
    [onSelectSticker, onClose]
  );

  const handleSearchChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    setSearchQuery(e.target.value);
  };

  const handleKeyDown = (e: React.KeyboardEvent) => {
    if (e.key === 'Escape') onClose();
  };

  const positionStyle = useMemo(() => {
    if (isMobile) {
      return {
        position: 'fixed' as const,
        bottom: 0,
        left: 0,
        right: 0,
        width: '100%',
        height: Math.min(MOBILE_HEIGHT, windowDimensions.height * 0.7),
        borderTopLeftRadius: 16,
        borderTopRightRadius: 16,
        borderBottomLeftRadius: 0,
        borderBottomRightRadius: 0,
      };
    }

    if (!anchorEl) {
      return { top: -9999, left: -9999, width: PICKER_WIDTH_DESKTOP, height: PICKER_HEIGHT_DESKTOP };
    }

    const anchorRect = anchorEl.getBoundingClientRect();
    if (anchorMode === 'button') {
      const width = Math.min(352, windowDimensions.width - 32);
      const bottom = anchorRect.top - 6;
      const availableHeight = Math.max(180, bottom - 16);
      const height = Math.min(340, availableHeight);
      const top = Math.max(16, bottom - height);
      const rightEdge = anchorRect.left + anchorRect.width * 3;
      let left = rightEdge - width;
      if (left < 16) left = 16;
      if (left + width > windowDimensions.width - 16) {
        left = windowDimensions.width - width - 16;
      }

      return {
        position: 'fixed' as const,
        top,
        left,
        width,
        height,
        boxSizing: 'border-box' as const,
      };
    }

    const inputContainer = anchorEl.closest('div[style*="border-radius"]') || anchorEl.parentElement;
    const containerRect = inputContainer ? inputContainer.getBoundingClientRect() : anchorRect;

    const width = Math.min(PICKER_WIDTH_DESKTOP, windowDimensions.width - 32);
    const bottom = (containerRect ? containerRect.top : anchorRect.top) - 10;
    const availableHeight = Math.max(160, bottom - 60);
    const height = Math.min(PICKER_HEIGHT_DESKTOP, availableHeight);
    const top = Math.max(16, bottom - height);

    const rightEdge = containerRect ? containerRect.right : anchorRect.right;
    let left = rightEdge - width;
    if (left < 16) left = 16;
    if (left + width > windowDimensions.width - 16) {
      left = windowDimensions.width - width - 16;
    }

    return {
      position: 'fixed' as const,
      top,
      left,
      width,
      height,
      boxSizing: 'border-box' as const,
    };
  }, [anchorEl, anchorMode, isMobile, windowDimensions, headerRectTick]);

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

  useEffect(() => {
    if (searchInputRef.current) {
      searchInputRef.current.focus();
    }
  }, [activeTab]);

  const emojiGridEntries: SpriteGridEntry[] = useMemo(() => {
    const q = searchQuery.trim();
    if (q) {
      const found = searchAnimatedEmojis(q);
      const entries: SpriteGridEntry[] = [
        { type: 'spacer', id: 'search-top', height: 4 },
      ];
      for (let i = 0; i < found.length; i += EMOJI_COLUMNS) {
        entries.push({
          type: 'row',
          id: `search-r-${i}`,
          items: found.slice(i, i + EMOJI_COLUMNS).map(toSpriteEmojiItem),
          height: EMOJI_ROW_HEIGHT,
        });
      }
      return entries;
    }

    const allItems = getAllSpriteEmojis();
    const ordered: SpriteEmojiItem[] = [];
    const seenIds = new Set<string>();

    for (let i = 0; i < recentAnimatedList.length; i++) {
      const item = recentAnimatedList[i];
      if (!seenIds.has(item.id)) {
        seenIds.add(item.id);
        ordered.push(spriteEmojiLookup.get(item.id) || toSpriteEmojiItem(item));
      }
    }

    for (let i = 0; i < allItems.length; i++) {
      const item = allItems[i];
      if (!seenIds.has(item.id)) {
        seenIds.add(item.id);
        ordered.push(item);
      }
    }

    const entries: SpriteGridEntry[] = [
      { type: 'spacer', id: 'emoji-top', height: 4 },
    ];
    for (let i = 0; i < ordered.length; i += EMOJI_COLUMNS) {
      entries.push({
        type: 'row',
        id: `em-r-${i}`,
        items: ordered.slice(i, i + EMOJI_COLUMNS),
        height: EMOJI_ROW_HEIGHT,
      });
    }
    entries.push({ type: 'spacer', id: 'emoji-bottom', height: 6 });
    return entries;
  }, [recentAnimatedList, searchQuery]);

  const stickerGridEntries: SpriteGridEntry[] = useMemo(() => {
    const q = searchQuery.trim();
    if (q) {
      const found = searchStickers(q);
      const entries: SpriteGridEntry[] = [{ type: 'spacer', id: 'st-search-top', height: 4 }];
      for (let i = 0; i < found.length; i += STICKER_COLUMNS) {
        entries.push({
          type: 'row',
          id: `st-search-${i}`,
          items: found.slice(i, i + STICKER_COLUMNS).map(stickerToSpriteItem),
          height: STICKER_ROW_HEIGHT,
        });
      }
      return entries;
    }
    if (recentStickers.length === 0) {
      return getStickerPackEntries();
    }
    const entries: SpriteGridEntry[] = [{ type: 'spacer', id: 'st-top', height: 4 }];
    for (let i = 0; i < recentStickers.length; i += STICKER_COLUMNS) {
      entries.push({
        type: 'row',
        id: `st-recent-${i}`,
        items: recentStickers.slice(i, i + STICKER_COLUMNS).map(stickerToSpriteItem),
        height: STICKER_ROW_HEIGHT,
      });
    }
    const base = getStickerPackEntries();
    for (let i = 1; i < base.length; i++) {
      entries.push(base[i]);
    }
    return entries;
  }, [recentStickers, searchQuery]);

  const handleSelectSpriteSticker = useCallback(
    (spriteItem: SpriteEmojiItem) => {
      const st = allStickersMap.get(spriteItem.id);
      if (st) {
        handleSelectSticker(st);
      }
    },
    [allStickersMap, handleSelectSticker]
  );

  const gridWidth = typeof positionStyle.width === 'number'
    ? positionStyle.width
    : windowDimensions.width;
  const gridHeight = Math.max(80, Number(positionStyle.height || PICKER_HEIGHT_DESKTOP) - 58 - 48);

  const [gifs, setGifs] = useState<GifItem[]>([]);
  const [isGifLoading, setIsGifLoading] = useState(false);

  useEffect(() => {
    if (activeTab !== 'gif') return;

    let isMounted = true;
    setIsGifLoading(true);

    const timer = setTimeout(async () => {
      try {
        const data = await fetchGifsOnline(searchQuery, activeGifReaction, 60);
        if (isMounted) {
          setGifs(data);
          setIsGifLoading(false);
        }
      } catch {
        if (isMounted) setIsGifLoading(false);
      }
    }, searchQuery.trim() ? 250 : 0);

    return () => {
      isMounted = false;
      clearTimeout(timer);
    };
  }, [activeTab, searchQuery, activeGifReaction]);

  const gifRows = useMemo(() => {
    const rows: any[] = [];
    for (let i = 0; i < gifs.length; i += 2) {
      rows.push({ type: 'gifs', items: gifs.slice(i, i + 2) });
    }
    return rows;
  }, [gifs]);

  const [renderedGifCount, setRenderedGifCount] = useState(12);

  useEffect(() => {
    setRenderedGifCount(12);
  }, [searchQuery, activeTab]);

  const visibleGifRows = useMemo(() => {
    return gifRows.slice(0, renderedGifCount);
  }, [gifRows, renderedGifCount]);

  const unrenderedGifBottomCount = gifRows.length - visibleGifRows.length;
  const virtualGifBottomHeight = unrenderedGifBottomCount > 0 ? unrenderedGifBottomCount * 120 : 0;

  const handleGifScroll = useCallback((e: React.UIEvent<HTMLDivElement>) => {
    const el = e.currentTarget;
    const renderedHeight = renderedGifCount * 120;
    if (el.scrollTop + el.clientHeight >= renderedHeight - 350) {
      if (renderedGifCount < gifRows.length) {
        const targetCount = Math.ceil((el.scrollTop + el.clientHeight + 450) / 120);
        setRenderedGifCount((prev) => Math.min(gifRows.length, Math.max(prev + 12, targetCount)));
      }
    }
  }, [renderedGifCount, gifRows.length]);

  const handleSelectSpriteEmoji = useCallback(
    (spriteItem: SpriteEmojiItem) => {
      const fullItem = getAnimatedEmojiById(spriteItem.id) || getAnimatedEmojiByChar(spriteItem.char);
      if (fullItem) {
        handleSelectEmoji(fullItem);
      } else {
        handleSelectEmoji({
          id: spriteItem.id,
          char: spriteItem.char,
          file: '',
          path: spriteItem.tgsUrl,
          name: spriteItem.name || spriteItem.char,
          category: 'people',
          keywords: [],
        });
      }
    },
    [handleSelectEmoji]
  );

  return (
    <motion.div
      ref={pickerRef}
      initial={{ opacity: 0, y: 8 }}
      animate={{ opacity: 1, y: 0 }}
      exit={{ opacity: 0, y: 8 }}
      transition={{ duration: 0.2, ease: [0.16, 1, 0.3, 1] }}
      className="fixed z-[350] select-none"
      style={{
        ...positionStyle,
        ...(zIndex !== undefined ? { zIndex } : {}),
        borderRadius: isMobile ? 12 : 20,
        backgroundColor: 'var(--tg-menu-bg, rgba(33, 33, 33, 0.72))',
        backdropFilter: 'var(--tg-menu-backdrop-filter, blur(50px)) saturate(1.4)',
        WebkitBackdropFilter: 'var(--tg-menu-backdrop-filter, blur(50px)) saturate(1.4)',
        boxShadow: 'var(--tg-menu-shadow, 0 8px 32px rgba(0, 0, 0, 0.45))',
        color: 'var(--text-main)',
        border: 'none',
        overflow: 'hidden',
        outline: 'none',
        userSelect: 'none',
        WebkitUserSelect: 'none',
      }}
      onMouseDown={(e) => {
        if ((e.target as HTMLElement).tagName !== 'INPUT') {
          e.preventDefault();
        }
      }}
      onKeyDown={handleKeyDown}
      onMouseEnter={onMouseEnter}
      onMouseLeave={onMouseLeave}
    >
      <div className="w-full h-full border-none overflow-hidden flex flex-col">
        <div className="pt-3 px-3.5 pb-2 flex-shrink-0" style={{ backgroundColor: 'transparent' }}>
          <div
            className="relative flex items-center rounded-full px-3"
            style={{
              backgroundColor: 'var(--surface-container-soft, rgba(128, 128, 128, 0.14))',
              height: '38px',
              boxSizing: 'border-box',
            }}
          >
            <Search size={16} className="mr-2 flex-shrink-0" style={{ color: 'var(--text-dim)' }} />
            <input
              ref={searchInputRef}
              type="text"
              value={searchQuery}
              onChange={handleSearchChange}
              placeholder={
                activeTab === 'emoji'
                  ? t('emojiPicker.search_emojis', 'Поиск эмодзи')
                  : activeTab === 'stickers'
                  ? t('emojiPicker.search_stickers', 'Поиск стикеров')
                  : t('emojiPicker.search_gifs', 'Поиск GIF')
              }
              className="w-full bg-transparent border-none outline-none text-[13.5px] text-[var(--text-main)] placeholder:text-[var(--text-dim)]"
              style={{ userSelect: 'text', WebkitUserSelect: 'text' }}
            />
            {searchQuery && (
              <button
                type="button"
                onClick={() => setSearchQuery('')}
                className="text-[var(--text-dim)] hover:text-[var(--text-main)] text-xs px-1.5 py-1 bg-transparent border-none cursor-pointer flex-shrink-0"
                aria-label={t('common.cancel', 'Отмена')}
              >
                ✕
              </button>
            )}
          </div>
        </div>

        {activeTab === 'gif' && (
          <div className="flex items-center gap-1.5 px-3.5 pb-2 overflow-x-auto scrollbar-none flex-shrink-0">
            {GIF_REACTIONS.map((r) => {
              const isSelected = activeGifReaction === r.key;
              return (
                <button
                  key={r.key}
                  type="button"
                  onClick={() => {
                    setActiveGifReaction(r.key);
                    setSearchQuery('');
                  }}
                  className="text-xs px-2.5 py-1 rounded-full transition-all flex items-center gap-1 flex-shrink-0 cursor-pointer border-none"
                  style={{
                    backgroundColor: isSelected
                      ? 'var(--accent-color, #7C3AED)'
                      : 'var(--surface-container-soft, rgba(128, 128, 128, 0.14))',
                    color: isSelected
                      ? 'var(--accent-on-color, #ffffff)'
                      : 'var(--text-main)',
                  }}
                  aria-label={r.label}
                >
                  <span>{r.emoji}</span>
                  <span>{r.label}</span>
                </button>
              );
            })}
          </div>
        )}

        <div className="flex-1 overflow-hidden relative">
          {activeTab === 'emoji' && (
            searchQuery.trim() && emojiGridEntries.length <= 1 ? (
              <div className="flex flex-col flex-1 h-full items-center justify-center gap-2">
                <div className="text-[var(--text-dim)] text-sm">{t('emojiPicker.no_emojis_found', 'Эмодзи не найдены')}</div>
              </div>
            ) : (
              <EmojiSpriteCanvasGrid
                width={gridWidth}
                height={gridHeight}
                entries={emojiGridEntries}
                columns={EMOJI_COLUMNS}
                iconSize={32}
                paddingX={10}
                animate={isEmojiPickerAnimated}
                resetScrollKey={searchQuery}
                onSelectItem={handleSelectSpriteEmoji}
                className="w-full h-full"
              />
            )
          )}

          {activeTab === 'stickers' && (
            searchQuery.trim() && stickerGridEntries.length <= 1 ? (
              <div className="flex flex-col flex-1 h-full items-center justify-center gap-2">
                <div className="text-[var(--text-dim)] text-sm">{t('emojiPicker.no_stickers_found', 'Стикеры не найдены')}</div>
              </div>
            ) : (
              <EmojiSpriteCanvasGrid
                width={gridWidth}
                height={gridHeight}
                entries={stickerGridEntries}
                columns={STICKER_COLUMNS}
                iconSize={74}
                cellPx={STICKER_CELL_PX}
                paddingX={10}
                animate={isStickerPanelAnimated}
                animateOnHover={isStickerHoverAnimated}
                resetScrollKey={searchQuery}
                onSelectItem={handleSelectSpriteSticker}
                className="w-full h-full"
              />
            )
          )}

          {activeTab === 'gif' && (
            gifRows.length === 0 ? (
              <div className="flex flex-col flex-1 h-full items-center justify-center gap-2">
                {isGifLoading ? (
                  <div className="text-[var(--text-dim)] text-sm animate-pulse">{t('emojiPicker.loading_gif', 'Загрузка GIF...')}</div>
                ) : (
                  <div className="text-[var(--text-dim)] text-sm">{t('emojiPicker.no_gifs_found', 'Гифки не найдены')}</div>
                )}
              </div>
            ) : (
              <div
                onScroll={handleGifScroll}
                className="custom-chat-scrollbar h-full overflow-y-auto overflow-x-hidden"
                style={{
                  padding: `0 10px 10px 10px`,
                  overscrollBehaviorY: 'contain',
                  transform: 'translateZ(0)',
                  willChange: 'scroll-position',
                }}
              >
                {visibleGifRows.map((row, idx) => (
                  <div key={`gif-row-${idx}`} className="flex gap-2 mb-2">
                    {row.items.map((gif: GifItem) => {
                      const isVideoPreview = /\.(mp4|webm)(\?.*)?$/i.test(gif.previewUrl || '');
                      return (
                        <button
                          key={gif.id}
                          type="button"
                          onClick={() => handleSelectGifItem(gif)}
                          className="relative flex-1 rounded-lg overflow-hidden bg-[var(--surface-container)] active:opacity-70 cursor-pointer"
                          style={{ minHeight: '100px', maxHeight: '140px' }}
                        >
                          {isVideoPreview ? (
                            <video
                              src={gif.previewUrl}
                              autoPlay
                              loop
                              muted
                              playsInline
                              preload="metadata"
                              className="w-full h-full object-cover"
                              style={{ display: 'block', pointerEvents: 'none' }}
                            />
                          ) : (
                            <img
                              src={gif.previewUrl}
                              alt=""
                              className="w-full h-full object-cover"
                              loading="lazy"
                            />
                          )}
                        </button>
                      );
                    })}
                  </div>
                ))}
                {virtualGifBottomHeight > 0 && (
                  <div style={{ height: `${virtualGifBottomHeight}px`, flexShrink: 0 }} />
                )}
              </div>
            )
          )}
        </div>

        <div
          className="h-12 px-4 flex-shrink-0 flex items-center justify-between"
          style={{
            backgroundColor: 'transparent',
            userSelect: 'none',
          }}
        >
          <div style={{ width: 36, height: 36 }} />

          <div className="flex items-center gap-7">
            <button
              type="button"
              onClick={() => {
                setActiveTab('emoji');
                setSearchQuery('');
                onTabChange?.('emoji');
              }}
              className="p-1 rounded-full transition-colors flex items-center justify-center cursor-pointer border-none bg-transparent hover:text-[var(--text-main)]"
              style={{
                color: activeTab === 'emoji' ? 'var(--text-main)' : 'var(--text-dim)',
              }}
              aria-label={t('emojiPicker.emojis', 'Эмодзи')}
            >
              <svg viewBox="0 0 24 24" width="23" height="23" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                <circle cx="12" cy="12" r="10" />
                <path d="M8 14s1.5 2 4 2 4-2 4-2" />
                <line x1="9" y1="9" x2="9.01" y2="9" strokeWidth="2.5" />
                <line x1="15" y1="9" x2="15.01" y2="9" strokeWidth="2.5" />
              </svg>
            </button>

            {!emojiOnly && (
              <>
                <button
                  type="button"
                  onClick={() => {
                    setActiveTab('stickers');
                    setSearchQuery('');
                    onTabChange?.('stickers');
                  }}
                  className="p-1 rounded-full transition-colors flex items-center justify-center cursor-pointer border-none bg-transparent hover:text-[var(--text-main)]"
                  style={{
                    color: activeTab === 'stickers' ? 'var(--text-main)' : 'var(--text-dim)',
                  }}
                  aria-label={t('emojiPicker.stickers', 'Стикеры')}
                >
                  <svg viewBox="0 0 24 24" width="23" height="23" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                    <path d="M4 16V6a2 2 0 0 1 2-2h12a2 2 0 0 1 2 2v8l-6 6H6a2 2 0 0 1-2-2Z" />
                    <path d="M14 20v-4a2 2 0 0 1 2-2h4" />
                    <line x1="8.5" y1="10" x2="8.51" y2="10" strokeWidth="2.5" />
                    <line x1="15.5" y1="10" x2="15.51" y2="10" strokeWidth="2.5" />
                    <path d="M9 13.5c.8 1 2.2 1 3 0" />
                  </svg>
                </button>

                <button
                  type="button"
                  onClick={() => {
                    setActiveTab('gif');
                    setSearchQuery('');
                    onTabChange?.('gif');
                  }}
                  className="p-1 rounded-full transition-colors flex items-center justify-center cursor-pointer border-none bg-transparent hover:text-[var(--text-main)]"
                  style={{
                    color: activeTab === 'gif' ? 'var(--text-main)' : 'var(--text-dim)',
                  }}
                  aria-label={t('emojiPicker.gifs', 'GIF')}
                >
                  <div
                    style={{
                      display: 'inline-flex',
                      alignItems: 'center',
                      justifyContent: 'center',
                      border: '2px solid currentColor',
                      borderRadius: '6px',
                      padding: '0 4px',
                      height: '19px',
                      fontSize: '11px',
                      fontWeight: 800,
                      lineHeight: 1,
                      letterSpacing: '0.02em',
                    }}
                  >
                    GIF
                  </div>
                </button>
              </>
            )}
          </div>

          <button
            type="button"
            onClick={handleBackspace}
            className="w-9 h-9 rounded-full flex items-center justify-center cursor-pointer border-none bg-transparent hover:bg-[var(--surface-hover,rgba(128,128,128,0.14))] active:scale-95 transition-all text-[var(--text-dim)] hover:text-[var(--text-main)]"
            aria-label={t('common.delete', 'Удалить')}
          >
            <svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
              <rect x="3" y="4" width="18" height="16" rx="4" />
              <line x1="9" y1="9" x2="15" y2="15" />
              <line x1="15" y1="9" x2="9" y2="15" />
            </svg>
          </button>
        </div>
      </div>
    </motion.div>
  );
};