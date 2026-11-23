import { useState, useRef, useEffect, useMemo, useCallback, memo } from 'react';
import { motion } from 'framer-motion';
import {
  Search,
  Settings,
  Clock,
  Smile,
  PawPrint,
  Utensils,
  Trophy,
  Compass,
  Lightbulb,
  Heart,
  Flag,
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
import { AnimatedEmoji } from './AnimatedEmoji';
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
const EMOJI_ROW_HEIGHT = 40;
const EMOJI_HEADER_HEIGHT = 28;
const EMOJI_SPACER_HEIGHT = 8;
const PICKER_WIDTH_DESKTOP = 350;
const PICKER_HEIGHT_DESKTOP = 650;
const MOBILE_BREAKPOINT = 650;
const MOBILE_HEIGHT = 420;

const EMOJI_CATEGORY_CONFIG = [
  { id: 'people', icon: Smile, labelKey: 'cat_smileys', fallback: 'Смайлы' },
  { id: 'nature', icon: PawPrint, labelKey: 'cat_animals', fallback: 'Животные' },
  { id: 'foods', icon: Utensils, labelKey: 'cat_food', fallback: 'Еда' },
  { id: 'activity', icon: Trophy, labelKey: 'cat_activities', fallback: 'Активности' },
  { id: 'places', icon: Compass, labelKey: 'cat_places', fallback: 'Места' },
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
      className="w-full h-full flex items-center justify-center p-0.5 rounded-lg hover:bg-[var(--surface-hover)] cursor-pointer bg-transparent border-0 select-none"
      aria-label={item.name}
    >
      <div className="w-full h-full flex items-center justify-center pointer-events-none select-none">
        <AnimatedEmoji
          src={item.path || `/stickers/RestrictedEmoji_tgs/${item.file}`}
          file={item.file}
          char={item.char}
          id={item.id}
          size={30}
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

  useEffect(() => {
    onTabChange?.(activeTab);
  }, []);

  useEffect(() => {
    const people = getAnimatedEmojisByCategory('people');
    const urls = people.map((it) => it.path || `/stickers/RestrictedEmoji_tgs/${it.file}`);
    batchPreloadAnimatedEmojis(urls);

    if (typeof requestIdleCallback !== 'undefined') {
      const handle = requestIdleCallback(() => {
        const all = getAnimatedEmojis();
        const allUrls = all.map((it) => it.path || `/stickers/RestrictedEmoji_tgs/${it.file}`);
        batchPreloadAnimatedEmojis(allUrls);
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
        borderTopLeftRadius: 10,
        borderTopRightRadius: 10,
        borderBottomLeftRadius: 0,
        borderBottomRightRadius: 0,
      };
    }

    if (!anchorEl) {
      return { top: -9999, left: -9999, width: PICKER_WIDTH_DESKTOP, height: PICKER_HEIGHT_DESKTOP };
    }

    const anchorRect = anchorEl.getBoundingClientRect();

    let headerBottom = 86;
    let headerRight = windowDimensions.width;
    if (headerEl) {
      const headerRect = headerEl.getBoundingClientRect();
      headerBottom = headerRect.bottom;
      headerRight = headerRect.right;
    } else {
      const headerDom = document.querySelector('header');
      if (headerDom) {
        headerBottom = headerDom.getBoundingClientRect().bottom;
      }
    }

    const topMargin = 10;
    const bottomMargin = 16;
    const minTop = headerBottom + topMargin;
    const pickerBottom = anchorRect.top - bottomMargin;

    const availableHeight = Math.max(160, pickerBottom - minTop);
    const height = Math.min(PICKER_HEIGHT_DESKTOP, availableHeight);
    const top = pickerBottom - height;

    const width = Math.min(PICKER_WIDTH_DESKTOP, windowDimensions.width - 20);
    const rightBound = headerEl ? Math.min(windowDimensions.width - 10, headerRight - 8) : windowDimensions.width - 10;
    const left = Math.max(10, rightBound - width);
    const rightMargin = Math.max(0, (headerEl ? headerRight : windowDimensions.width) - (left + width));

    return {
      position: 'fixed' as const,
      top,
      left,
      width: width + rightMargin,
      height: height + bottomMargin,
      paddingRight: rightMargin,
      paddingBottom: bottomMargin,
      boxSizing: 'border-box' as const,
    };
  }, [anchorEl, headerEl, isMobile, windowDimensions, headerRectTick]);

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

  const { emojiCategoryScrollOffsets, totalEmojiHeight, emojiItemsWithOffset } = useMemo(() => {
    const items: EmojiVirtualItem[] = [];
    const cOffsets: Record<string, number> = {};
    let currentOffset = 0;

    if (recentAnimatedList.length > 0) {
      cOffsets['recent'] = currentOffset;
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

      cOffsets[cat.id] = currentOffset;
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
      emojiCategoryScrollOffsets: cOffsets,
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

  const activeEmojiCategory = useMemo(() => {
    if (emojiScrollTop <= 15) {
      return recentAnimatedList.length > 0 ? 'recent' : 'people';
    }
    let current = recentAnimatedList.length > 0 ? 'recent' : 'people';
    if (recentAnimatedList.length > 0 && emojiScrollTop < (emojiCategoryScrollOffsets['people'] || 0) - 20) {
      return 'recent';
    }
    for (const cat of EMOJI_CATEGORY_CONFIG) {
      const off = emojiCategoryScrollOffsets[cat.id];
      if (typeof off === 'number' && emojiScrollTop >= off - 24) {
        current = cat.id;
      }
    }
    return current;
  }, [emojiScrollTop, emojiCategoryScrollOffsets, recentAnimatedList.length]);

  const handleJumpToCategory = useCallback((catId: string) => {
    const el = document.getElementById(`emoji-cat-header-${catId}`);
    if (el) {
      el.scrollIntoView({ behavior: 'smooth', block: 'start' });
      return;
    }
    const targetOffset = emojiCategoryScrollOffsets[catId];
    if (typeof targetOffset === 'number' && emojiScrollRef.current) {
      emojiScrollRef.current.scrollTo({
        top: Math.max(0, targetOffset - 4),
        behavior: 'smooth',
      });
    }
  }, [emojiCategoryScrollOffsets]);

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

  const { stickerVirtualItems, packScrollOffsets } = useMemo(() => {
    type VirtualItem =
      | { type: 'header'; packId: string; title: string; height: number }
      | { type: 'row'; id: string; packId: string; stickers: StickerItem[]; height: number }
      | { type: 'spacer'; id: string; height: number };

    const items: VirtualItem[] = [];
    const pOffsets: Record<string, number> = {};
    let currentOffset = 0;

    if (recentStickers.length > 0) {
      pOffsets['recent'] = currentOffset;
      items.push({ type: 'header', packId: 'recent', title: t('emojiPicker.recent', 'Недавние'), height: 28 });
      currentOffset += 28;

      for (let i = 0; i < recentStickers.length; i += 4) {
        items.push({
          type: 'row',
          id: `recent-row-${i}`,
          packId: 'recent',
          stickers: recentStickers.slice(i, i + 4),
          height: 82,
        });
        currentOffset += 82;
      }

      items.push({ type: 'spacer', id: 'recent-spacer', height: 12 });
      currentOffset += 12;
    }

    for (const pack of STICKER_PACKS) {
      pOffsets[pack.id] = currentOffset;
      items.push({ type: 'header', packId: pack.id, title: pack.title, height: 28 });
      currentOffset += 28;

      for (let i = 0; i < pack.stickers.length; i += 4) {
        items.push({
          type: 'row',
          id: `${pack.id}-row-${i}`,
          packId: pack.id,
          stickers: pack.stickers.slice(i, i + 4),
          height: 82,
        });
        currentOffset += 82;
      }

      items.push({ type: 'spacer', id: `${pack.id}-spacer`, height: 12 });
      currentOffset += 12;
    }

    return {
      stickerVirtualItems: items,
      packScrollOffsets: pOffsets,
    };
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

  const tabs: Array<{ id: TabType; label: string }> = [
    { id: 'emoji', label: t('emojiPicker.emojis', 'Эмодзи') },
    { id: 'stickers', label: t('emojiPicker.stickers', 'Стикеры') },
    { id: 'gif', label: t('emojiPicker.gif', 'GIF') },
  ];

  return (
    <motion.div
      ref={pickerRef}
      initial={{ opacity: 0, y: 8 }}
      animate={{ opacity: 1, y: 0 }}
      exit={{ opacity: 0, y: 8 }}
      transition={{ duration: 0.22, ease: [0.16, 1, 0.3, 1] }}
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
          borderRadius: 10,
          backgroundColor: 'var(--settings-bg, var(--bg-secondary, #211d2f))',
          boxShadow: 'none',
          backdropFilter: 'none',
          WebkitBackdropFilter: 'none',
          filter: 'none',
        }}
      >
          <div className="pt-2.5 px-3 pb-1 flex-shrink-0 flex flex-col gap-2">
            <div className="flex items-center justify-around relative pb-1">
              {tabs.map((tab) => {
                const isActive = activeTab === tab.id;
                return (
                  <button
                    key={tab.id}
                    type="button"
                    onClick={() => {
                      setActiveTab(tab.id);
                      setSearchQuery('');
                      onTabChange?.(tab.id);
                    }}
                    className={`relative py-1 px-4 text-sm font-semibold transition-colors duration-150 ${isActive ? 'text-[var(--text-main)]' : 'text-[var(--text-dim)] hover:text-[var(--text-main)]'
                      }`}
                    style={{ background: 'none', border: 'none', cursor: 'pointer' }}
                  >
                    {tab.label}
                    {isActive && (
                      <div
                        className="absolute bottom-[-5px] left-0 right-0 h-[2.5px] rounded-full"
                        style={{ backgroundColor: 'var(--accent-color, #7C3AED)' }}
                      />
                    )}
                  </button>
                );
              })}
            </div>

            <div className="relative flex items-center rounded-full px-3 py-1.5 mx-[10px]" style={{ backgroundColor: 'var(--surface-container)' }}>
              <Search size={16} className="text-[var(--text-dim)] mr-2 flex-shrink-0" />
              <input
                ref={searchInputRef}
                type="text"
                value={searchQuery}
                onChange={handleSearchChange}
                placeholder={t('emojiPicker.search', 'Поиск')}
                className="w-full bg-transparent border-none outline-none text-sm text-[var(--text-main)] placeholder:text-[var(--text-dim)]"
                style={{ userSelect: 'text', WebkitUserSelect: 'text' }}
              />
              {searchQuery && (
                <button
                  type="button"
                  onClick={() => setSearchQuery('')}
                  className="text-[var(--text-dim)] hover:text-[var(--text-main)] text-xs px-1"
                  aria-label={t('common.cancel', 'Отмена')}
                >
                  ✕
                </button>
              )}
            </div>
          </div>

          <div className="flex-1 overflow-hidden">
            {activeTab === 'emoji' && (
              <div
                ref={emojiScrollRef}
                onScroll={handleEmojiScroll}
                className="custom-chat-scrollbar h-full overflow-y-auto overflow-x-hidden"
                style={{
                  padding: '0 8px 10px 8px',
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
                            className="px-1 text-xs font-semibold text-[var(--text-dim)] select-none flex items-center"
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
                  padding: '0 8px 24px 8px',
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
                            className="px-1 pt-2 pb-1 text-xs font-semibold text-[var(--text-dim)] select-none flex items-center"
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

          <div className="h-10 px-2 flex-shrink-0 flex items-center justify-between bg-transparent">
            {activeTab === 'emoji' && (
              <div className="flex items-center justify-between w-full px-1 overflow-x-auto scrollbar-none gap-0.5">
                {recentAnimatedList.length > 0 && (
                  <button
                    type="button"
                    onClick={() => handleJumpToCategory('recent')}
                    className={`w-7 h-7 rounded-md p-1 hover:bg-[var(--surface-hover)] active:scale-95 transition-all flex items-center justify-center flex-shrink-0 bg-transparent border-0 cursor-pointer ${
                      activeEmojiCategory === 'recent'
                        ? 'text-[var(--accent-color, #7C3AED)] bg-[var(--surface-active)]'
                        : 'text-[var(--text-dim)] hover:text-[var(--text-main)]'
                    }`}
                    aria-label={t('emojiPicker.recent', 'Недавние')}
                  >
                    <Clock size={16} />
                  </button>
                )}
                {EMOJI_CATEGORY_CONFIG.map((cat) => {
                  const Icon = cat.icon;
                  const isActive = activeEmojiCategory === cat.id;
                  const label = t(`emojiPicker.${cat.labelKey}`, cat.fallback);
                  return (
                    <button
                      key={cat.id}
                      type="button"
                      onClick={() => handleJumpToCategory(cat.id)}
                      className={`w-7 h-7 rounded-md p-1 hover:bg-[var(--surface-hover)] active:scale-95 transition-all flex items-center justify-center flex-shrink-0 bg-transparent border-0 cursor-pointer ${
                        isActive
                          ? 'text-[var(--accent-color, #7C3AED)] bg-[var(--surface-active)]'
                          : 'text-[var(--text-dim)] hover:text-[var(--text-main)]'
                      }`}
                      aria-label={label}
                    >
                      <Icon size={16} />
                    </button>
                  );
                })}
              </div>
            )}

            {activeTab === 'stickers' && (
              <div className="flex items-center gap-1.5 overflow-x-auto w-full px-1 scrollbar-none">
                {recentStickers.length > 0 && (
                  <button
                    type="button"
                    onClick={() => {
                      const targetOffset = packScrollOffsets['recent'];
                      if (typeof targetOffset === 'number' && stickersScrollRef.current) {
                        stickersScrollRef.current.scrollTo({ top: targetOffset, behavior: 'smooth' });
                      }
                    }}
                    className="w-7 h-7 rounded-md overflow-hidden p-0.5 hover:bg-[var(--surface-hover)] active:scale-95 transition-all flex items-center justify-center flex-shrink-0 bg-transparent border-0 cursor-pointer text-[var(--text-dim)] hover:text-[var(--text-main)]"
                    aria-label={t('emojiPicker.recent', 'Недавние')}
                  >
                    <Clock size={16} />
                  </button>
                )}
                {STICKER_PACKS.map((pack) => (
                  <button
                    key={pack.id}
                    type="button"
                    onClick={() => {
                      const targetOffset = packScrollOffsets[pack.id];
                      if (typeof targetOffset === 'number' && stickersScrollRef.current) {
                        stickersScrollRef.current.scrollTo({ top: targetOffset, behavior: 'smooth' });
                      }
                    }}
                    className="w-7 h-7 rounded-md overflow-hidden p-0.5 hover:bg-[var(--surface-hover)] active:scale-95 transition-all flex items-center justify-center flex-shrink-0 bg-transparent border-0 cursor-pointer"
                    aria-label={pack.title}
                  >
                    {pack.avatarUrl.endsWith('.tgs') ? (
                      <TgsPlayer src={pack.avatarUrl} loop={false} autoplay={false} className="w-full h-full pointer-events-none" />
                    ) : (
                      <img src={pack.avatarUrl} alt="" className="w-full h-full object-contain pointer-events-none" />
                    )}
                  </button>
                ))}
                <button
                  type="button"
                  className="p-1 text-[var(--text-dim)] hover:text-[var(--text-main)] transition-colors flex-shrink-0 ml-auto bg-transparent border-0 cursor-pointer"
                  aria-label={t('emojiPicker.sticker_settings', 'Настройки стикеров')}
                >
                  <Settings size={16} />
                </button>
              </div>
            )}

            {activeTab === 'gif' && (
              <div className="flex items-center justify-between w-full px-1 overflow-x-auto scrollbar-none gap-1">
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
                      className={`text-sm px-1.5 py-0.5 rounded transition-all flex-shrink-0 ${isSelected ? 'bg-[var(--surface-active)] scale-110' : 'opacity-60 hover:opacity-100'
                        }`}
                      aria-label={r.label}
                    >
                      {r.emoji}
                    </button>
                  );
                })}
              </div>
            )}
          </div>
        </div>
      </motion.div>
  );
};