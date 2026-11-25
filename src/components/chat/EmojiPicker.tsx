import { useState, useRef, useEffect, useMemo, useCallback, memo } from 'react';
import { motion } from 'framer-motion';
import {
  Search,
  Smile,
  PawPrint,
  Utensils,
  Trophy,
  Compass,
  Lightbulb,
  Heart,
  Flag,
  ThumbsUp,
  ThumbsDown,
  PartyPopper,
} from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { sqliteStorage } from '../../services/sqliteStorage';
import {
  getAnimatedEmojis,
  getAnimatedEmojisByCategory,
  searchAnimatedEmojis,
  getAnimatedEmojiByChar,
  getAnimatedEmojiById,
  AnimatedEmojiItem,
} from '../../lib/animated-emojis';
import { AnimatedEmoji, preloadStaticEmojiImages, resolveStaticEmojiSource } from './AnimatedEmoji';
import {
  GIF_REACTIONS,
  fetchGifsOnline,
  GifItem,
  STICKER_PACKS,
  StickerItem,
  searchStickers,
} from '../../lib/stickers-and-gifs';
import { TgsPlayer, tgsMasterTicker, clearTgsCache } from './TgsPlayer';
import { useChatStore } from '../../store/useChatStore';
import { batchPreloadAnimatedEmojis } from '../../services/animatedEmojiManager';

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
  onMouseEnter?: () => void;
  onMouseLeave?: () => void;
  onTabChange?: (tab: TabType) => void;
}

type TabType = 'emoji' | 'stickers' | 'gif';

const EMOJI_COLUMNS = 8;
const EMOJI_ROW_HEIGHT = 42;
const EMOJI_HEADER_HEIGHT = 32;
const EMOJI_SPACER_HEIGHT = 6;
const PICKER_WIDTH_DESKTOP = 380;
const PICKER_HEIGHT_DESKTOP = 460;
const MOBILE_BREAKPOINT = 650;
const MOBILE_HEIGHT = 420;

const EMOJI_CATEGORY_CONFIG = [
  { id: 'people', icon: Smile, labelKey: 'cat_smileys', fallback: 'Смайлы и люди' },
  { id: 'nature', icon: PawPrint, labelKey: 'cat_animals', fallback: 'Животные и природа' },
  { id: 'foods', icon: Utensils, labelKey: 'cat_food', fallback: 'Еда и напитки' },
  { id: 'activity', icon: Trophy, labelKey: 'cat_activities', fallback: 'Активности' },
  { id: 'places', icon: Compass, labelKey: 'cat_places', fallback: 'Путешествия и местности' },
  { id: 'objects', icon: Lightbulb, labelKey: 'cat_objects', fallback: 'Предметы' },
  { id: 'symbols', icon: Heart, labelKey: 'cat_symbols', fallback: 'Символы' },
  { id: 'flags', icon: Flag, labelKey: 'cat_flags', fallback: 'Флаги' },
] as const;

type EmojiVirtualItem =
  | { type: 'header'; id: string; title: string; labelKey?: string; height: number }
  | { type: 'row'; id: string; catId: string; items: AnimatedEmojiItem[]; height: number }
  | { type: 'spacer'; id: string; height: number };

interface EmojiItemWithOffset {
  item: EmojiVirtualItem;
  offset: number;
  height: number;
}

const EmojiGridButton = memo<{
  item: AnimatedEmojiItem;
  onSelect: (item: AnimatedEmojiItem) => void;
}>(({ item, onSelect }) => {
  return (
    <button
      type="button"
      onClick={() => onSelect(item)}
      onMouseDown={(e) => e.preventDefault()}
      className="w-full h-full flex items-center justify-center p-0.5 rounded-lg hover:bg-[rgba(255,255,255,0.08)] active:scale-90 transition-transform cursor-pointer bg-transparent border-0 select-none"
      aria-label={item.name}
    >
      <div className="w-full h-full flex items-center justify-center pointer-events-none select-none">
        <AnimatedEmoji
          src={item.path || `/stickers/RestrictedEmoji_tgs/${item.file}`}
          file={item.file}
          char={item.char}
          id={item.id}
          size={32}
          autoplay={false}
          loop={false}
          playOnHover={false}
          staticOnly={true}
        />
      </div>
    </button>
  );
});
EmojiGridButton.displayName = 'EmojiGridButton';

const StickerGridButton: React.FC<{
  sticker: StickerItem;
  onSelect: (s: StickerItem) => void;
}> = ({ sticker, onSelect }) => {
  const isTgs = sticker.url.endsWith('.tgs');
  const [isHovered, setIsHovered] = useState(false);
  const stickersAutoplayPanel = useChatStore((s) => s.stickersAutoplayPanel);

  return (
    <button
      type="button"
      onClick={() => onSelect(sticker)}
      onMouseEnter={() => setIsHovered(true)}
      onMouseLeave={() => setIsHovered(false)}
      className="relative aspect-square flex items-center justify-center p-1.5 rounded-lg hover:bg-[var(--surface-hover)] cursor-pointer bg-transparent border-0"
      aria-label={sticker.name}
    >
      {isTgs ? (
        <TgsPlayer
          src={sticker.url}
          loop={true}
          autoplay={stickersAutoplayPanel}
          isPlaying={stickersAutoplayPanel ? undefined : isHovered}
          placeholderChar={sticker.emoji}
          className="w-full h-full select-none pointer-events-none"
        />
      ) : (
        <img
          src={sticker.thumbUrl || sticker.url}
          alt=""
          className="w-full h-full object-contain pointer-events-none select-none"
          loading="lazy"
        />
      )}
    </button>
  );
};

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
  onMouseEnter,
  onMouseLeave,
  onTabChange,
}: EmojiPickerProps) => {
  const { t } = useTranslation();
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

  const handleEmotionFilter = useCallback((keyword: string) => {
    setSearchQuery((prev) => (prev === keyword ? '' : keyword));
  }, []);

  useEffect(() => {
    onTabChange?.(activeTab);
  }, []);

  useEffect(() => {
    const people = getAnimatedEmojisByCategory('people');
    const peopleWebps = people
      .map((it) => resolveStaticEmojiSource(it.path, it.file, it.id, it.char))
      .filter((u): u is string => Boolean(u));
    if (peopleWebps.length > 0) {
      preloadStaticEmojiImages(peopleWebps);
    }

    const topTgs = people
      .slice(0, 24)
      .map((it) => it.path || `/stickers/RestrictedEmoji_tgs/${it.file}`);
    batchPreloadAnimatedEmojis(topTgs);

    if (typeof requestIdleCallback !== 'undefined') {
      const handle = requestIdleCallback(() => {
        const all = getAnimatedEmojis();
        const allWebps = all
          .map((it) => resolveStaticEmojiSource(it.path, it.file, it.id, it.char))
          .filter((u): u is string => Boolean(u));
        if (allWebps.length > 0) {
          preloadStaticEmojiImages(allWebps);
        }
      });
      return () => cancelIdleCallback(handle);
    }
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
  }, [anchorEl, isMobile, windowDimensions, headerRectTick]);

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

  const emojiScrollRef = useRef<HTMLDivElement>(null);
  const scrollRafRef = useRef<number | null>(null);
  const scrollStopTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const [emojiScrollTop, setEmojiScrollTop] = useState(0);

  const handleEmojiScroll = useCallback((e: React.UIEvent<HTMLDivElement>) => {
    const top = e.currentTarget.scrollTop;
    tgsMasterTicker.pause();
    if (scrollStopTimerRef.current !== null) {
      clearTimeout(scrollStopTimerRef.current);
    }
    scrollStopTimerRef.current = setTimeout(() => {
      scrollStopTimerRef.current = null;
      tgsMasterTicker.resume();
    }, 70);

    if (scrollRafRef.current === null) {
      scrollRafRef.current = requestAnimationFrame(() => {
        scrollRafRef.current = null;
        setEmojiScrollTop(top);
      });
    }
  }, []);

  useEffect(() => {
    return () => {
      if (scrollRafRef.current !== null) {
        cancelAnimationFrame(scrollRafRef.current);
        scrollRafRef.current = null;
      }
      if (scrollStopTimerRef.current !== null) {
        clearTimeout(scrollStopTimerRef.current);
        scrollStopTimerRef.current = null;
      }
      tgsMasterTicker.resume();
      clearTgsCache();
    };
  }, []);

  useEffect(() => {
    setEmojiScrollTop(0);
    if (emojiScrollRef.current) {
      emojiScrollRef.current.scrollTop = 0;
    }
  }, [activeTab, searchQuery]);

  const { totalEmojiHeight, emojiItemsWithOffset } = useMemo(() => {
    const items: EmojiVirtualItem[] = [];
    let currentOffset = 0;

    if (recentAnimatedList.length > 0) {
      items.push({
        type: 'header',
        id: 'recent',
        title: t('emojiPicker.recent', 'Недавние'),
        height: EMOJI_HEADER_HEIGHT,
      });
      currentOffset += EMOJI_HEADER_HEIGHT;

      for (let i = 0; i < recentAnimatedList.length; i += EMOJI_COLUMNS) {
        items.push({
          type: 'row',
          id: `recent-r-${i}`,
          catId: 'recent',
          items: recentAnimatedList.slice(i, i + EMOJI_COLUMNS),
          height: EMOJI_ROW_HEIGHT,
        });
        currentOffset += EMOJI_ROW_HEIGHT;
      }

      items.push({ type: 'spacer', id: 'recent-spacer', height: EMOJI_SPACER_HEIGHT });
      currentOffset += EMOJI_SPACER_HEIGHT;
    }

    for (const cat of EMOJI_CATEGORY_CONFIG) {
      const catEmojis = getAnimatedEmojisByCategory(cat.id);
      if (catEmojis.length === 0) continue;

      items.push({
        type: 'header',
        id: cat.id,
        title: cat.fallback,
        labelKey: cat.labelKey,
        height: EMOJI_HEADER_HEIGHT,
      });
      currentOffset += EMOJI_HEADER_HEIGHT;

      for (let i = 0; i < catEmojis.length; i += EMOJI_COLUMNS) {
        items.push({
          type: 'row',
          id: `${cat.id}-r-${i}`,
          catId: cat.id,
          items: catEmojis.slice(i, i + EMOJI_COLUMNS),
          height: EMOJI_ROW_HEIGHT,
        });
        currentOffset += EMOJI_ROW_HEIGHT;
      }

      items.push({ type: 'spacer', id: `${cat.id}-spacer`, height: EMOJI_SPACER_HEIGHT });
      currentOffset += EMOJI_SPACER_HEIGHT;
    }

    const itemsWithOffset: EmojiItemWithOffset[] = [];
    let running = 0;
    for (let i = 0; i < items.length; i++) {
      itemsWithOffset.push({
        item: items[i],
        offset: running,
        height: items[i].height,
      });
      running += items[i].height;
    }

    return {
      emojiVirtualItems: items,
      totalEmojiHeight: running,
      emojiItemsWithOffset: itemsWithOffset,
    };
  }, [recentAnimatedList, t]);

  const { visibleEmojiItems, emojiTopSpacer, emojiBottomSpacer } = useMemo(() => {
    if (emojiItemsWithOffset.length === 0) {
      return { visibleEmojiItems: [], emojiTopSpacer: 0, emojiBottomSpacer: 0 };
    }

    const minOffset = Math.max(0, emojiScrollTop - 450);
    const maxOffset = emojiScrollTop + 650 + 600;

    let start = 0;
    let end = emojiItemsWithOffset.length;

    for (let i = 0; i < emojiItemsWithOffset.length; i++) {
      const it = emojiItemsWithOffset[i];
      if (it.offset + it.height >= minOffset) {
        start = i;
        break;
      }
    }

    for (let i = start; i < emojiItemsWithOffset.length; i++) {
      const it = emojiItemsWithOffset[i];
      if (it.offset > maxOffset) {
        end = i;
        break;
      }
    }

    const firstItem = emojiItemsWithOffset[start];
    const lastItem = emojiItemsWithOffset[end - 1] || firstItem;

    const topSpacer = firstItem ? firstItem.offset : 0;
    const bottomSpacer = lastItem
      ? Math.max(0, totalEmojiHeight - (lastItem.offset + lastItem.height))
      : 0;

    return {
      visibleEmojiItems: emojiItemsWithOffset.slice(start, end),
      emojiTopSpacer: topSpacer,
      emojiBottomSpacer: bottomSpacer,
    };
  }, [emojiItemsWithOffset, emojiScrollTop, totalEmojiHeight]);

  const searchedAnimatedEmojis = useMemo(() => {
    if (activeTab !== 'emoji') return [];
    const q = searchQuery.trim();
    if (!q) return [];
    return searchAnimatedEmojis(q);
  }, [activeTab, searchQuery]);

  const searchedEmojiRows = useMemo(() => {
    const rows: AnimatedEmojiItem[][] = [];
    for (let i = 0; i < searchedAnimatedEmojis.length; i += EMOJI_COLUMNS) {
      rows.push(searchedAnimatedEmojis.slice(i, i + EMOJI_COLUMNS));
    }
    return rows;
  }, [searchedAnimatedEmojis]);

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

  const stickersScrollRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (stickersScrollRef.current) {
      stickersScrollRef.current.scrollTop = 0;
    }
  }, [activeTab, searchQuery]);

  const stickerVirtualItems = useMemo(() => {
    type VirtualItem =
      | { type: 'header'; packId: string; title: string; height: number }
      | { type: 'row'; id: string; packId: string; stickers: StickerItem[]; height: number }
      | { type: 'spacer'; id: string; height: number };

    const items: VirtualItem[] = [];

    if (recentStickers.length > 0) {
      items.push({ type: 'header', packId: 'recent', title: t('emojiPicker.recent', 'Недавние'), height: 28 });

      for (let i = 0; i < recentStickers.length; i += 4) {
        items.push({
          type: 'row',
          id: `recent-row-${i}`,
          packId: 'recent',
          stickers: recentStickers.slice(i, i + 4),
          height: 82,
        });
      }

      items.push({ type: 'spacer', id: 'recent-spacer', height: 12 });
    }

    for (const pack of STICKER_PACKS) {
      items.push({ type: 'header', packId: pack.id, title: pack.title, height: 28 });

      for (let i = 0; i < pack.stickers.length; i += 4) {
        items.push({
          type: 'row',
          id: `${pack.id}-row-${i}`,
          packId: pack.id,
          stickers: pack.stickers.slice(i, i + 4),
          height: 82,
        });
      }

      items.push({ type: 'spacer', id: `${pack.id}-spacer`, height: 12 });
    }

    return items;
  }, [recentStickers, t]);

  const filteredStickers = useMemo(() => {
    if (activeTab !== 'stickers') return [];
    const q = searchQuery.trim();
    if (!q) return [];
    return searchStickers(q);
  }, [activeTab, searchQuery]);

  const filteredStickerRows = useMemo(() => {
    const rows: StickerItem[][] = [];
    for (let i = 0; i < filteredStickers.length; i += 4) {
      rows.push(filteredStickers.slice(i, i + 4));
    }
    return rows;
  }, [filteredStickers]);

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
        backgroundColor: 'transparent',
        boxShadow: 'none',
        outline: 'none',
        userSelect: 'none',
        WebkitUserSelect: 'none',
        willChange: 'opacity, transform',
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
      <div
        className="w-full h-full border-none overflow-hidden flex flex-col"
        style={{
          borderRadius: isMobile ? 12 : 20,
          backgroundColor: '#212121',
          boxShadow: '0 8px 32px rgba(0, 0, 0, 0.45)',
          border: 'none',
        }}
      >
        <div className="pt-3 px-3.5 pb-2 flex-shrink-0" style={{ backgroundColor: '#212121' }}>
          <div
            className="relative flex items-center rounded-full px-3"
            style={{
              backgroundColor: 'rgba(0, 0, 0, 0.28)',
              height: '38px',
              boxSizing: 'border-box',
            }}
          >
            <Search size={16} className="text-[#808080] mr-2 flex-shrink-0" />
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
              className="w-full bg-transparent border-none outline-none text-[13.5px] text-[#ffffff] placeholder:text-[#808080]"
              style={{ userSelect: 'text', WebkitUserSelect: 'text' }}
            />
            {searchQuery ? (
              <button
                type="button"
                onClick={() => setSearchQuery('')}
                className="text-[#808080] hover:text-[#ffffff] text-xs px-1.5 py-1 bg-transparent border-none cursor-pointer flex-shrink-0"
                aria-label={t('common.cancel', 'Отмена')}
              >
                ✕
              </button>
            ) : (
              <div className="flex items-center gap-1 text-[#707070] flex-shrink-0 ml-1">
                <button
                  type="button"
                  onClick={() => handleEmotionFilter('любовь')}
                  className="p-1 hover:text-[#ffffff] transition-colors bg-transparent border-none cursor-pointer flex items-center justify-center"
                  aria-label={t('emojiPicker.cat_symbols', 'Символы')}
                >
                  <Heart size={15} />
                </button>
                <button
                  type="button"
                  onClick={() => handleEmotionFilter('👍')}
                  className="p-1 hover:text-[#ffffff] transition-colors bg-transparent border-none cursor-pointer flex items-center justify-center"
                  aria-label="Like"
                >
                  <ThumbsUp size={15} />
                </button>
                <button
                  type="button"
                  onClick={() => handleEmotionFilter('👎')}
                  className="p-1 hover:text-[#ffffff] transition-colors bg-transparent border-none cursor-pointer flex items-center justify-center"
                  aria-label="Dislike"
                >
                  <ThumbsDown size={15} />
                </button>
                <button
                  type="button"
                  onClick={() => handleEmotionFilter('праздник')}
                  className="p-1 hover:text-[#ffffff] transition-colors bg-transparent border-none cursor-pointer flex items-center justify-center"
                  aria-label="Party"
                >
                  <PartyPopper size={15} />
                </button>
                <button
                  type="button"
                  onClick={() => handleEmotionFilter('улыбка')}
                  className="p-1 hover:text-[#ffffff] transition-colors bg-transparent border-none cursor-pointer flex items-center justify-center"
                  aria-label={t('emojiPicker.cat_smileys', 'Смайлы и люди')}
                >
                  <Smile size={15} />
                </button>
              </div>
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
                  className={`text-xs px-2.5 py-1 rounded-full transition-all flex items-center gap-1 flex-shrink-0 cursor-pointer border-none ${
                    isSelected
                      ? 'bg-[var(--accent-color, #7C3AED)] text-[#ffffff]'
                      : 'bg-[rgba(255,255,255,0.08)] text-[#dbdee1] hover:bg-[rgba(255,255,255,0.14)]'
                  }`}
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
            <div
              ref={emojiScrollRef}
              onScroll={handleEmojiScroll}
              className="custom-chat-scrollbar h-full overflow-y-auto overflow-x-hidden"
              style={{
                padding: '0 10px 10px 10px',
                overscrollBehaviorY: 'contain',
              }}
            >
              {searchQuery.trim() ? (
                searchedAnimatedEmojis.length === 0 ? (
                  <div className="flex flex-col flex-1 h-full items-center justify-center gap-2 pt-16">
                    <div className="text-[var(--text-dim)] text-sm">{t('emojiPicker.no_emojis_found', 'Эмодзи не найдены')}</div>
                  </div>
                ) : (
                  <div className="pt-1">
                    {searchedEmojiRows.map((row, rIdx) => (
                      <div
                        key={`searched-emoji-row-${rIdx}`}
                        className="grid grid-cols-8 gap-1 items-center justify-items-center mb-1"
                        style={{ height: `${EMOJI_ROW_HEIGHT}px`, boxSizing: 'border-box' }}
                      >
                        {row.map((item) => (
                          <EmojiGridButton
                            key={item.id}
                            item={item}
                            onSelect={handleSelectEmoji}
                          />
                        ))}
                      </div>
                    ))}
                  </div>
                )
              ) : (
                <div>
                  {emojiTopSpacer > 0 && <div style={{ height: `${emojiTopSpacer}px`, width: '100%' }} />}
                  {visibleEmojiItems.map(({ item }) => {
                    if (item.type === 'header') {
                      return (
                        <div
                          key={`emoji-header-${item.id}`}
                          id={`emoji-cat-header-${item.id}`}
                          className="px-1 text-[13.5px] font-medium text-[#8a8a8a] select-none flex items-center"
                          style={{ height: `${item.height}px`, boxSizing: 'border-box' }}
                        >
                          {item.labelKey ? t(`emojiPicker.${item.labelKey}`, item.title) : item.title}
                        </div>
                      );
                    }
                    if (item.type === 'row') {
                      return (
                        <div
                          key={item.id}
                          className="grid grid-cols-8 gap-1 items-center justify-items-center"
                          style={{ height: `${item.height}px`, boxSizing: 'border-box' }}
                        >
                          {item.items.map((emojiItem) => (
                            <EmojiGridButton
                              key={emojiItem.id}
                              item={emojiItem}
                              onSelect={handleSelectEmoji}
                            />
                          ))}
                        </div>
                      );
                    }
                    return <div key={item.id} style={{ height: `${item.height}px`, boxSizing: 'border-box' }} />;
                  })}
                  {emojiBottomSpacer > 0 && <div style={{ height: `${emojiBottomSpacer}px`, width: '100%' }} />}
                </div>
              )}
            </div>
          )}

          {activeTab === 'stickers' && (
            <div
              ref={stickersScrollRef}
              className="custom-chat-scrollbar h-full overflow-y-auto overflow-x-hidden"
              style={{
                padding: '0 10px 16px 10px',
                overscrollBehaviorY: 'contain',
              }}
            >
              {searchQuery.trim() ? (
                filteredStickers.length === 0 ? (
                  <div className="flex flex-col flex-1 h-full items-center justify-center gap-2 pt-16">
                    <div className="text-[var(--text-dim)] text-sm">{t('emojiPicker.no_stickers_found', 'Стикеры не найдены')}</div>
                  </div>
                ) : (
                  <div className="pt-1">
                    {filteredStickerRows.map((row, rIdx) => (
                      <div key={`filtered-row-${rIdx}`} className="grid grid-cols-4 gap-2 mb-2">
                        {row.map((sticker) => (
                          <StickerGridButton
                            key={sticker.id}
                            sticker={sticker}
                            onSelect={handleSelectSticker}
                          />
                        ))}
                      </div>
                    ))}
                  </div>
                )
              ) : (
                <div>
                  {stickerVirtualItems.map((item) => {
                    if (item.type === 'header') {
                      return (
                        <div
                          key={`header-${item.packId}`}
                          id={`sticker-pack-${item.packId}`}
                          className="px-1 pt-2 pb-1 text-[13.5px] font-medium text-[#8a8a8a] select-none flex items-center"
                          style={{ height: `${item.height}px` }}
                        >
                          {item.title}
                        </div>
                      );
                    }
                    if (item.type === 'row') {
                      return (
                        <div
                          key={item.id}
                          className="grid grid-cols-4 gap-2 mb-2"
                        >
                          {item.stickers.map((sticker) => (
                            <StickerGridButton
                              key={sticker.id}
                              sticker={sticker}
                              onSelect={handleSelectSticker}
                            />
                          ))}
                        </div>
                      );
                    }
                    return <div key={item.id} style={{ height: `${item.height}px` }} />;
                  })}
                </div>
              )}
            </div>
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
                    {row.items.map((gif: GifItem) => (
                      <button
                        key={gif.id}
                        type="button"
                        onClick={() => handleSelectGifItem(gif)}
                        className="relative flex-1 rounded-lg overflow-hidden bg-[var(--surface-container)] active:opacity-70 cursor-pointer"
                        style={{ minHeight: '100px', maxHeight: '140px' }}
                      >
                        <img
                          src={gif.previewUrl}
                          alt=""
                          className="w-full h-full object-cover"
                          loading="lazy"
                        />
                      </button>
                    ))}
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
            backgroundColor: '#212121',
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
              className="p-1 rounded-full transition-colors flex items-center justify-center cursor-pointer border-none bg-transparent hover:text-[#ffffff]"
              style={{
                color: activeTab === 'emoji' ? '#ffffff' : '#7a7a7a',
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

            <button
              type="button"
              onClick={() => {
                setActiveTab('stickers');
                setSearchQuery('');
                onTabChange?.('stickers');
              }}
              className="p-1 rounded-full transition-colors flex items-center justify-center cursor-pointer border-none bg-transparent hover:text-[#ffffff]"
              style={{
                color: activeTab === 'stickers' ? '#ffffff' : '#7a7a7a',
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
              className="p-1 rounded-full transition-colors flex items-center justify-center cursor-pointer border-none bg-transparent hover:text-[#ffffff]"
              style={{
                color: activeTab === 'gif' ? '#ffffff' : '#7a7a7a',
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
          </div>

          <button
            type="button"
            onClick={handleBackspace}
            className="w-9 h-9 rounded-full flex items-center justify-center cursor-pointer border-none bg-transparent hover:bg-[rgba(255,255,255,0.08)] active:scale-95 transition-all text-[#7a7a7a] hover:text-[#ffffff]"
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