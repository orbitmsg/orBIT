import React, { useState, useEffect, useCallback, useMemo } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import { useTranslation } from 'react-i18next';
import { Check, Trash2, RefreshCw, Database, Folder, ExternalLink, RotateCcw, Cpu } from 'lucide-react';
import { useChatStore } from '../../store/useChatStore';
import { Avatar } from '../common/Avatar';
import { mediaManager } from '../../services/mediaManager';
import { BubbleSlider, M3Switch, MD3 } from '../chat/SettingsScreen';

interface DataMemorySettingsProps {
  cacheSizeLimit: number;
  mediaCacheLimit: number;
  cacheCleanupAge: number;
  autoLoadMedia: boolean;
  onCacheSizeLimitChange: (val: number) => Promise<void>;
  onMediaCacheLimitChange: (val: number) => Promise<void>;
  onCacheCleanupAgeChange: (val: number) => Promise<void>;
  onAutoLoadMediaChange: () => void;
}

interface ChatStorageItem {
  chatId: string;
  chatName: string;
  avatarUrl?: string;
  count: number;
  size: number;
}

const CATEGORY_CONFIGS = [
  { id: 'photos', color: '#B08BFF', labelKey: 'settings.images_category' },
  { id: 'stickers', color: '#FFA066', labelKey: 'settings.stickers_category' },
  { id: 'voice', color: '#4ED594', labelKey: 'settings.voice_messages_category' },
  { id: 'videos', color: '#60A5FA', labelKey: 'settings.videos' },
  { id: 'other', color: '#F472B6', labelKey: 'settings.other_category' },
] as const;

const CODE_FILE_ICON_PATH =
  'M10.0303 2C10.6361 2 11.1218 1.99994 11.5303 2.0166C11.5168 2.09653 11.5091 2.1783 11.5088 2.26074L11.5 5.09473C11.4999 6.19183 11.4994 7.16184 11.6045 7.94336C11.7184 8.79041 11.9807 9.6369 12.6719 10.3281C13.3631 11.0193 14.2096 11.2816 15.0566 11.3955C15.8382 11.5006 16.8082 11.5001 17.9053 11.5H21.957C21.9996 12.0342 22 12.6899 22 13.5625V14C22 17.7712 21.9997 19.6566 20.8281 20.8281C19.6566 21.9997 17.7712 22 14 22H10C6.22876 22 4.34345 21.9997 3.17188 20.8281C2.0003 19.6566 2 17.7712 2 14V10C2 6.22876 2.0003 4.34345 3.17188 3.17188C4.34345 2.0003 6.23918 2 10.0303 2ZM11.0146 17.75C10.6005 17.75 10.2647 18.0858 10.2646 18.5C10.2646 18.9142 10.6005 19.25 11.0146 19.25H16.0146C16.4289 19.25 16.7646 18.9142 16.7646 18.5C16.7646 18.0858 16.4288 17.75 16.0146 17.75H11.0146ZM6.49512 12.9238C6.17698 12.6588 5.70366 12.7015 5.43848 13.0195C5.17338 13.3376 5.21622 13.811 5.53418 14.0762L5.76855 14.2715C6.42706 14.8202 6.85857 15.1815 7.13477 15.4873C7.39681 15.7775 7.42186 15.914 7.42188 16C7.42188 16.086 7.39689 16.2224 7.13477 16.5127C6.85857 16.8186 6.42712 17.1797 5.76855 17.7285L5.53418 17.9238C5.21618 18.189 5.17344 18.6623 5.43848 18.9805C5.70368 19.2985 6.17697 19.3413 6.49512 19.0762L6.72949 18.8809C7.35254 18.3617 7.88343 17.9214 8.24805 17.5176C8.62642 17.0985 8.92188 16.6164 8.92188 16C8.92185 15.3837 8.62641 14.9015 8.24805 14.4824C7.88344 14.0787 7.3525 13.6383 6.72949 13.1191L6.49512 12.9238ZM13.0088 2.26562C13.7007 2.53113 14.2649 3.03877 15.3926 4.05371L19.3516 7.61621C20.5682 8.71115 21.2175 9.29582 21.5801 10H18C15.643 10 14.4647 9.99981 13.7324 9.26758C13.0002 8.53534 13 7.35697 13 5L13.0088 2.26562Z';

function pluralizeRu(n: number, one: string, two: string, five: string): string {
  const mod10 = Math.abs(n) % 10;
  const mod100 = Math.abs(n) % 100;
  if (mod100 >= 11 && mod100 <= 19) return five;
  if (mod10 === 1) return one;
  if (mod10 >= 2 && mod10 <= 4) return two;
  return five;
}

function createDonutArc(
  cx: number,
  cy: number,
  rInner: number,
  rOuter: number,
  startAngle: number,
  endAngle: number
): string {
  const isFullCircle = endAngle - startAngle >= 2 * Math.PI - 0.001;
  if (isFullCircle) {
    return [
      `M ${cx} ${cy - rOuter}`,
      `A ${rOuter} ${rOuter} 0 1 1 ${cx} ${cy + rOuter}`,
      `A ${rOuter} ${rOuter} 0 1 1 ${cx} ${cy - rOuter}`,
      `M ${cx} ${cy - rInner}`,
      `A ${rInner} ${rInner} 0 1 0 ${cx} ${cy + rInner}`,
      `A ${rInner} ${rInner} 0 1 0 ${cx} ${cy - rInner}`,
      'Z',
    ].join(' ');
  }

  const x1 = cx + rOuter * Math.cos(startAngle);
  const y1 = cy + rOuter * Math.sin(startAngle);
  const x2 = cx + rOuter * Math.cos(endAngle);
  const y2 = cy + rOuter * Math.sin(endAngle);

  const x3 = cx + rInner * Math.cos(endAngle);
  const y3 = cy + rInner * Math.sin(endAngle);
  const x4 = cx + rInner * Math.cos(startAngle);
  const y4 = cy + rInner * Math.sin(startAngle);

  const largeArc = endAngle - startAngle > Math.PI ? 1 : 0;

  return [
    `M ${x1} ${y1}`,
    `A ${rOuter} ${rOuter} 0 ${largeArc} 1 ${x2} ${y2}`,
    `L ${x3} ${y3}`,
    `A ${rInner} ${rInner} 0 ${largeArc} 0 ${x4} ${y4}`,
    'Z',
  ].join(' ');
}

export const DataMemorySettings: React.FC<DataMemorySettingsProps> = ({
  cacheSizeLimit,
  mediaCacheLimit,
  cacheCleanupAge,
  autoLoadMedia,
  onCacheSizeLimitChange,
  onMediaCacheLimitChange,
  onCacheCleanupAgeChange,
  onAutoLoadMediaChange,
}) => {
  const { t, i18n } = useTranslation();
  const chats = useChatStore((s) => s.chats);
  const autoLoadPhotos = useChatStore((s) => s.autoLoadPhotos);
  const autoLoadVideos = useChatStore((s) => s.autoLoadVideos);
  const autoLoadAudio = useChatStore((s) => s.autoLoadAudio);
  const autoLoadFiles = useChatStore((s) => s.autoLoadFiles);
  const autoLoadMaxPhotoSizeMb = useChatStore((s) => s.autoLoadMaxPhotoSizeMb);
  const autoLoadMaxVideoSizeMb = useChatStore((s) => s.autoLoadMaxVideoSizeMb);
  const autoLoadMaxAudioSizeMb = useChatStore((s) => s.autoLoadMaxAudioSizeMb);
  const autoLoadMaxFileSizeMb = useChatStore((s) => s.autoLoadMaxFileSizeMb);

  const setAutoLoadPhotos = useChatStore((s) => s.setAutoLoadPhotos);
  const setAutoLoadVideos = useChatStore((s) => s.setAutoLoadVideos);
  const setAutoLoadAudio = useChatStore((s) => s.setAutoLoadAudio);
  const setAutoLoadFiles = useChatStore((s) => s.setAutoLoadFiles);
  const setAutoLoadMaxPhotoSizeMb = useChatStore((s) => s.setAutoLoadMaxPhotoSizeMb);
  const setAutoLoadMaxVideoSizeMb = useChatStore((s) => s.setAutoLoadMaxVideoSizeMb);
  const setAutoLoadMaxAudioSizeMb = useChatStore((s) => s.setAutoLoadMaxAudioSizeMb);
  const setAutoLoadMaxFileSizeMb = useChatStore((s) => s.setAutoLoadMaxFileSizeMb);

  const [cacheStats, setCacheStats] = useState<{
    totalCount: number;
    totalSize: number;
    byType: Record<string, { count: number; size: number }>;
  } | null>(null);

  const [chatStatsList, setChatStatsList] = useState<ChatStorageItem[]>([]);
  const [orphanStats, setOrphanStats] = useState<{ count: number; size: number }>({ count: 0, size: 0 });
  const [deviceDisk, setDeviceDisk] = useState<{ total: number; free: number; used: number } | null>(null);

  const [isClearing, setIsClearing] = useState(false);
  const [clearingChatId, setClearingChatId] = useState<string | null>(null);
  const [feedbackToast, setFeedbackToast] = useState<string | null>(null);
  const [folderInfo, setFolderInfo] = useState<{ path: string; isDefault: boolean; exists: boolean } | null>(null);
  const [ramUsage, setRamUsage] = useState<number | null>(null);
  const [isOptimizingRam, setIsOptimizingRam] = useState(false);

  const [selectedCategories, setSelectedCategories] = useState<Record<string, boolean>>({
    photos: true,
    stickers: true,
    voice: true,
    videos: true,
    other: true,
  });

  const [hoveredSliceId, setHoveredSliceId] = useState<string | null>(null);
  const [activeSliceId, setActiveSliceId] = useState<string | null>(null);
  const [showDiskTooltip, setShowDiskTooltip] = useState(false);

  const getCategoryCountLabel = useCallback((id: string, count: number): string => {
    const isRu = i18n.language?.startsWith('ru');
    if (isRu) {
      switch (id) {
        case 'photos':
          return `${count} ${pluralizeRu(count, 'изображение', 'изображения', 'изображений')}`;
        case 'stickers':
          return `${count} ${pluralizeRu(count, 'стикер', 'стикера', 'стикеров')}`;
        case 'voice':
          return `${count} ${pluralizeRu(count, 'голосовое сообщение', 'голосовых сообщения', 'голосовых сообщений')}`;
        case 'videos':
          return `${count} ${pluralizeRu(count, 'видео', 'видео', 'видео')}`;
        case 'other':
        default:
          return `${count} ${pluralizeRu(count, 'файл', 'файла', 'файлов')}`;
      }
    } else {
      switch (id) {
        case 'photos':
          return `${count} ${count === 1 ? 'image' : 'images'}`;
        case 'stickers':
          return `${count} ${count === 1 ? 'sticker' : 'stickers'}`;
        case 'voice':
          return `${count} ${count === 1 ? 'voice message' : 'voice messages'}`;
        case 'videos':
          return `${count} ${count === 1 ? 'video' : 'videos'}`;
        case 'other':
        default:
          return `${count} ${count === 1 ? 'file' : 'files'}`;
      }
    }
  }, [i18n.language]);

  const formatBytes = useCallback((bytes: number): string => {
    if (!bytes || bytes <= 0) return '0 B';
    if (bytes >= 1024 * 1024 * 1024) return `${(bytes / (1024 * 1024 * 1024)).toFixed(1)} GB`;
    if (bytes >= 1024 * 1024) return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
    if (bytes >= 1024) return `${(bytes / 1024).toFixed(1)} KB`;
    return `${bytes} B`;
  }, []);

  const totalDisplay = (v: number) => {
    if (v >= 1024) {
      return `${+(v / 1024).toFixed(1)} GB`;
    }
    return `${Math.round(v)} MB`;
  };

  const mediaDisplay = (v: number) => {
    if (v >= 1024) {
      return `${+(v / 1024).toFixed(1)} GB`;
    }
    return `${Math.round(v)} MB`;
  };

  const ageDisplay = (v: number) => {
    if (v === 0) return t('settings.never');
    const days = Math.round(v / (24 * 60 * 60 * 1000));
    if (days === 0) return t('settings.never');
    if (days === 7) return t('settings.one_week');
    if (days === 14) return t('settings.two_weeks');
    if (days === 30) return t('settings.one_month');
    if (days === 60) return t('settings.two_months');
    if (days === 90) return t('settings.three_months');
    return `${days} ${t('common.days')}`;
  };

  const loadStats = useCallback(async () => {
    if (typeof window === 'undefined' || !window.orbita?.mediaDetailedStats) return;
    try {
      const stats = await window.orbita.mediaDetailedStats();
      setCacheStats(stats);
    } catch {}
  }, []);

  const loadChatStats = useCallback(async () => {
    if (typeof window === 'undefined' || !window.orbita?.mediaChatStats) return;
    try {
      const rows = await window.orbita.mediaChatStats();
      let orphCount = 0;
      let orphBytes = 0;
      const items: ChatStorageItem[] = [];

      for (const r of rows) {
        if (!r.chat_id) {
          orphCount += r.count || 0;
          orphBytes += r.size || 0;
          continue;
        }
        const found = chats.find((c) => c.id === r.chat_id);
        items.push({
          chatId: r.chat_id,
          chatName: found?.name || `ID: ${r.chat_id.slice(0, 10)}`,
          avatarUrl: found?.avatarUrl,
          count: r.count || 0,
          size: r.size || 0,
        });
      }

      items.sort((a, b) => b.size - a.size);
      setChatStatsList(items);
      setOrphanStats({ count: orphCount, size: orphBytes });
    } catch {}
  }, [chats]);

  const loadDiskSpace = useCallback(async () => {
    if (typeof window === 'undefined' || !window.orbita?.getDiskSpace) return;
    try {
      const disk = await window.orbita.getDiskSpace();
      setDeviceDisk(disk);
    } catch {}
  }, []);

  const loadFolderInfo = useCallback(async () => {
    if (typeof window === 'undefined' || !window.orbita?.mediaGetFolderInfo) return;
    try {
      const info = await window.orbita.mediaGetFolderInfo();
      setFolderInfo(info);
    } catch {}
  }, []);

  const loadRamUsage = useCallback(async () => {
    if (typeof window === 'undefined' || !window.orbita?.getMemoryInfo) return;
    try {
      const info = await window.orbita.getMemoryInfo();
      if (info && typeof info.workingSetBytes === 'number') {
        setRamUsage(info.workingSetBytes);
      }
    } catch {}
  }, []);

  const handlePickFolder = async () => {
    if (!window.orbita?.mediaPickFolder) return;
    try {
      const res = await window.orbita.mediaPickFolder();
      if (res?.success) {
        await loadFolderInfo();
        await loadStats();
        await loadChatStats();
        showToast(t('settings.cache_cleared_success'));
      }
    } catch {}
  };

  const handleResetFolder = async () => {
    if (!window.orbita?.mediaResetFolder) return;
    try {
      await window.orbita.mediaResetFolder();
      await loadFolderInfo();
      await loadStats();
      await loadChatStats();
      showToast(t('settings.cache_cleared_success'));
    } catch {}
  };

  const handleOpenFolder = async () => {
    if (!window.orbita?.mediaOpenFolder) return;
    try {
      await window.orbita.mediaOpenFolder();
    } catch {}
  };

  const handleOptimizeRam = async () => {
    if (!window.orbita?.optimizeMemory || isOptimizingRam) return;
    setIsOptimizingRam(true);
    try {
      const res = await window.orbita.optimizeMemory();
      if (res?.memory?.workingSetBytes) {
        setRamUsage(res.memory.workingSetBytes);
      } else {
        await loadRamUsage();
      }
      mediaManager.clearMemoryCache();
      showToast(t('settings.memory_freed_success'));
    } catch {} finally {
      setIsOptimizingRam(false);
    }
  };

  useEffect(() => {
    loadStats();
    loadChatStats();
    loadDiskSpace();
    loadFolderInfo();
    loadRamUsage();
  }, [loadStats, loadChatStats, loadDiskSpace, loadFolderInfo, loadRamUsage]);

  const categoryStats = useMemo(() => {
    const result: Record<string, { count: number; size: number }> = {
      photos: { count: 0, size: 0 },
      stickers: { count: 0, size: 0 },
      voice: { count: 0, size: 0 },
      videos: { count: 0, size: 0 },
      other: { count: 0, size: 0 },
    };

    if (!cacheStats?.byType) return result;

    for (const [mime, data] of Object.entries(cacheStats.byType)) {
      const lower = mime.toLowerCase();
      if (lower.includes('gif') || lower.includes('sticker')) {
        result.stickers.count += data.count;
        result.stickers.size += data.size;
      } else if (lower.startsWith('image/')) {
        result.photos.count += data.count;
        result.photos.size += data.size;
      } else if (lower.startsWith('audio/') || lower.includes('opus') || lower.includes('ogg')) {
        result.voice.count += data.count;
        result.voice.size += data.size;
      } else if (lower.startsWith('video/')) {
        result.videos.count += data.count;
        result.videos.size += data.size;
      } else {
        result.other.count += data.count;
        result.other.size += data.size;
      }
    }

    return result;
  }, [cacheStats]);

  const totalSize = cacheStats?.totalSize || 0;

  const donutSlices = useMemo(() => {
    if (totalSize <= 0) return [];

    const validCategories = CATEGORY_CONFIGS.filter(
      (cfg) => (categoryStats[cfg.id]?.size || 0) > 0
    );
    if (validCategories.length === 0) return [];

    let currentAngle = -Math.PI / 2;
    const isSingle = validCategories.length === 1;

    return validCategories.map((cfg) => {
      const stats = categoryStats[cfg.id] || { count: 0, size: 0 };
      const fraction = stats.size / totalSize;
      const sweep = fraction * 2 * Math.PI;

      const startAngle = currentAngle;
      const endAngle = currentAngle + sweep;
      currentAngle = endAngle;

      const midAngle = (startAngle + endAngle) / 2;
      const percent = Math.round(fraction * 100);

      const arcPath = createDonutArc(110, 110, 56, 96, startAngle, endAngle);

      const dx = Math.cos(midAngle) * 8;
      const dy = Math.sin(midAngle) * 8;

      const labelRadius = 76;
      const labelX = 110 + labelRadius * Math.cos(midAngle);
      const labelY = 110 + labelRadius * Math.sin(midAngle);

      const cosM = Math.cos(midAngle);
      const sinM = Math.sin(midAngle);
      const rOuterPop = 104;
      const anchorX = 110 + rOuterPop * cosM;
      const anchorY = 110 + rOuterPop * sinM;
      const tipDist = 8;

      let tipPlacement: 'right' | 'left' | 'top' | 'bottom' = 'right';
      let tipX = anchorX;
      let tipY = anchorY;

      if (Math.abs(cosM) >= Math.abs(sinM)) {
        if (cosM >= 0) {
          tipPlacement = 'right';
          tipX = anchorX + tipDist;
          tipY = anchorY;
        } else {
          tipPlacement = 'left';
          tipX = anchorX - tipDist;
          tipY = anchorY;
        }
      } else {
        if (sinM >= 0) {
          tipPlacement = 'bottom';
          tipX = anchorX;
          tipY = anchorY + tipDist;
        } else {
          tipPlacement = 'top';
          tipX = anchorX;
          tipY = anchorY - tipDist;
        }
      }

      const particleCount = percent >= 5 ? Math.min(8, Math.max(2, Math.round(percent / 7))) : 0;
      const particles = Array.from({ length: particleCount }).map((_, pIdx) => {
        const pFraction = (pIdx + 0.5) / particleCount;
        const pAngleRad = startAngle + 0.12 + (endAngle - startAngle - 0.24) * pFraction;
        const pAngleDeg = (pAngleRad * 180) / Math.PI;
        const dur = 3.2 + ((pIdx * 1.3) % 2.4);
        const delay = -((pIdx * 1.7) % 3.5);
        return {
          id: `p-${cfg.id}-${pIdx}`,
          angleDeg: pAngleDeg,
          dur,
          delay,
        };
      });

      return {
        ...cfg,
        size: stats.size,
        count: stats.count,
        percent,
        startAngle,
        endAngle,
        midAngle,
        arcPath,
        dx,
        dy,
        labelX,
        labelY,
        anchorX,
        anchorY,
        tipPlacement,
        tipX,
        tipY,
        showLabel: percent >= 7 && !isSingle,
        particles,
      };
    });
  }, [totalSize, categoryStats]);

  const activeSlice = useMemo(() => {
    if (!activeSliceId) return null;
    return donutSlices.find((s) => s.id === activeSliceId) || null;
  }, [activeSliceId, donutSlices]);

  const diskBreakdown = useMemo(() => {
    const orbitBytes = totalSize;
    const rawTotal = deviceDisk?.total || 0;
    const rawFree = deviceDisk?.free || 0;
    const rawUsed = deviceDisk?.used || 0;

    const totalDiskBytes = rawTotal > 0 ? rawTotal : 512 * 1024 * 1024 * 1024;
    const otherDataBytes = Math.max(0, (rawUsed > 0 ? rawUsed : 120 * 1024 * 1024 * 1024) - orbitBytes);
    const freeBytes = rawFree > 0 ? rawFree : Math.max(0, totalDiskBytes - otherDataBytes - orbitBytes);

    const orbitPercent = (orbitBytes / totalDiskBytes) * 100;
    const otherPercent = (otherDataBytes / totalDiskBytes) * 100;

    const orbitBarPercent = Math.max(1.5, Math.min(orbitPercent, 100));
    const otherBarPercent = Math.min(otherPercent, 100 - orbitBarPercent);

    return {
      orbitBytes,
      otherDataBytes,
      freeBytes,
      totalDiskBytes,
      orbitBarPercent,
      otherBarPercent,
    };
  }, [totalSize, deviceDisk]);

  const centerDisplay = useMemo(() => {
    if (totalSize <= 0) return { val: '0', unit: 'MB' };
    if (totalSize >= 1024 * 1024 * 1024) {
      return { val: (totalSize / (1024 * 1024 * 1024)).toFixed(1), unit: 'GB' };
    }
    if (totalSize >= 1024 * 1024) {
      const mb = totalSize / (1024 * 1024);
      return { val: mb >= 100 ? Math.round(mb).toString() : mb.toFixed(1), unit: 'MB' };
    }
    if (totalSize >= 1024) {
      return { val: Math.round(totalSize / 1024).toString(), unit: 'KB' };
    }
    return { val: totalSize.toString(), unit: 'B' };
  }, [totalSize]);

  const diskUsageText = useMemo(() => {
    if (deviceDisk && deviceDisk.total > 0 && totalSize > 0) {
      const percent = (totalSize / deviceDisk.total) * 100;
      if (percent < 0.1) {
        return t('settings.device_space_usage_less_1');
      }
      return t('settings.device_space_usage', { percent: `${percent.toFixed(1)}%` });
    }
    return t('settings.device_space_usage_less_1');
  }, [deviceDisk, totalSize, t]);

  const selectedSize = useMemo(() => {
    return CATEGORY_CONFIGS.reduce((acc, cfg) => {
      if (selectedCategories[cfg.id]) {
        return acc + (categoryStats[cfg.id]?.size || 0);
      }
      return acc;
    }, 0);
  }, [selectedCategories, categoryStats]);

  const allCategoriesSelected = useMemo(() => {
    return CATEGORY_CONFIGS.every((cfg) => selectedCategories[cfg.id]);
  }, [selectedCategories]);

  const toggleCategory = (id: string) => {
    setSelectedCategories((prev) => ({
      ...prev,
      [id]: !prev[id],
    }));
  };

  const showToast = (text: string) => {
    setFeedbackToast(text);
    setTimeout(() => setFeedbackToast(null), 3000);
  };

  const handleClearSelected = async () => {
    if (typeof window === 'undefined' || !window.orbita?.mediaClear) return;
    setIsClearing(true);
    try {
      const catsToClear = CATEGORY_CONFIGS.filter((cfg) => selectedCategories[cfg.id]).map((c) => c.id);
      await window.orbita.mediaClear(catsToClear);
      mediaManager.clearMemoryCache();
      await loadStats();
      await loadChatStats();
      showToast(t('settings.cache_cleared_success'));
    } catch {} finally {
      setIsClearing(false);
    }
  };

  const handleClearChatCache = async (chatId: string) => {
    setClearingChatId(chatId);
    try {
      if (window.orbita?.mediaDeleteByChatId) {
        await window.orbita.mediaDeleteByChatId(chatId);
      }
      await mediaManager.deleteByChatId(chatId);
      await loadStats();
      await loadChatStats();
      showToast(t('settings.cache_cleared_success'));
    } catch {} finally {
      setClearingChatId(null);
    }
  };

  const handleClearOrphanCache = async () => {
    setClearingChatId('orphan');
    try {
      if (window.orbita?.mediaDeleteByChatId) {
        await window.orbita.mediaDeleteByChatId('');
      }
      await loadStats();
      await loadChatStats();
      showToast(t('settings.cache_cleared_success'));
    } catch {} finally {
      setClearingChatId(null);
    }
  };

  return (
    <motion.div
      initial={{ opacity: 0 }}
      animate={{ opacity: 1 }}
      transition={{ duration: 0.18 }}
      style={{ padding: '0 0 36px', userSelect: 'none' }}
    >
      <div
        style={{
          display: 'flex',
          flexDirection: 'column',
          alignItems: 'center',
          padding: '16px 20px 8px',
        }}
        onClick={() => {
          setActiveSliceId(null);
          setShowDiskTooltip(false);
        }}
      >
        <div style={{ position: 'relative', width: 220, height: 220 }}>
          <svg
            width={220}
            height={220}
            viewBox="0 0 220 220"
            style={{ overflow: 'visible' }}
          >
            {donutSlices.length === 0 ? (
              <circle
                cx={110}
                cy={110}
                r={76}
                fill="none"
                stroke="var(--surface-container-strong, rgba(255, 255, 255, 0.08))"
                strokeWidth={40}
              />
            ) : (
              donutSlices.map((slice) => {
                const isPopped = hoveredSliceId === slice.id || activeSliceId === slice.id;
                return (
                  <g
                    key={slice.id}
                    transform={isPopped ? `translate(${slice.dx}, ${slice.dy})` : undefined}
                    style={{
                      transition: 'transform 0.22s cubic-bezier(0.2, 0, 0, 1)',
                      cursor: 'pointer',
                    }}
                    onMouseEnter={() => setHoveredSliceId(slice.id)}
                    onMouseLeave={() => setHoveredSliceId((prev) => (prev === slice.id ? null : prev))}
                    onClick={(e) => {
                      e.stopPropagation();
                      setActiveSliceId((prev) => (prev === slice.id ? null : slice.id));
                    }}
                  >
                    <path
                      d={slice.arcPath}
                      fill={slice.color}
                      stroke="none"
                    />

                    {slice.particles.map((p) => (
                      <g key={p.id} transform={`translate(110, 110) rotate(${p.angleDeg})`}>
                        <g
                          className="donut-flying-particle"
                          style={
                            {
                              '--particle-dur': `${p.dur}s`,
                              '--particle-delay': `${p.delay}s`,
                            } as React.CSSProperties
                          }
                        >
                          <g transform={`rotate(${-p.angleDeg}) scale(0.35) translate(-12, -12)`}>
                            <path
                              d={CODE_FILE_ICON_PATH}
                              fill="rgba(255, 255, 255, 0.65)"
                            />
                          </g>
                        </g>
                      </g>
                    ))}

                    {slice.showLabel && (
                      <text
                        x={slice.labelX}
                        y={slice.labelY}
                        fill="#ffffff"
                        fontSize="12.5"
                        fontWeight="800"
                        textAnchor="middle"
                        dominantBaseline="central"
                        style={{
                          pointerEvents: 'none',
                          textShadow: '0 1px 3px rgba(0,0,0,0.7)',
                        }}
                      >
                        {slice.percent}%
                      </text>
                    )}
                  </g>
                );
              })
            )}

            <circle
              cx={110}
              cy={110}
              r={54}
              fill="transparent"
            />
          </svg>

          <div
            style={{
              position: 'absolute',
              inset: 0,
              display: 'flex',
              flexDirection: 'column',
              alignItems: 'center',
              justifyContent: 'center',
              pointerEvents: 'none',
            }}
          >
            <span
              style={{
                fontSize: 32,
                fontWeight: 800,
                color: 'var(--text-heading, var(--md-on-surface))',
                lineHeight: 1,
              }}
            >
              {centerDisplay.val}
            </span>
            <span
              style={{
                fontSize: 12,
                fontWeight: 700,
                color: 'var(--text-dim, var(--md-on-surface-var))',
                marginTop: 4,
                letterSpacing: '0.06em',
              }}
            >
              {centerDisplay.unit}
            </span>
          </div>

          <AnimatePresence>
            {activeSlice && (
              <motion.div
                initial={{ opacity: 0, scale: 0.9 }}
                animate={{ opacity: 1, scale: 1 }}
                exit={{ opacity: 0, scale: 0.9 }}
                transition={{ duration: 0.15 }}
                style={{
                  position: 'absolute',
                  left: activeSlice.tipX,
                  top: activeSlice.tipY,
                  transform:
                    activeSlice.tipPlacement === 'right'
                      ? 'translate(0, -50%)'
                      : activeSlice.tipPlacement === 'left'
                      ? 'translate(-100%, -50%)'
                      : activeSlice.tipPlacement === 'bottom'
                      ? 'translate(-50%, 0)'
                      : 'translate(-50%, -100%)',
                  zIndex: 40,
                  backgroundColor: 'rgba(0, 0, 0, 0.6)',
                  backdropFilter: 'blur(8px)',
                  WebkitBackdropFilter: 'blur(8px)',
                  border: 'none',
                  outline: 'none',
                  boxShadow: '0 4px 16px rgba(0, 0, 0, 0.45)',
                  borderRadius: 6,
                  padding: '2px 7px',
                  whiteSpace: 'nowrap',
                  pointerEvents: 'none',
                  textAlign: 'center',
                  display: 'flex',
                  flexDirection: 'column',
                  alignItems: 'center',
                }}
              >
                <div
                  style={{
                    fontSize: 9.5,
                    fontWeight: 700,
                    color: '#ffffff',
                    lineHeight: '12px',
                  }}
                >
                  {getCategoryCountLabel(activeSlice.id, activeSlice.count)}
                </div>
                <div
                  style={{
                    fontSize: 8.5,
                    fontWeight: 500,
                    color: 'rgba(255, 255, 255, 0.85)',
                    lineHeight: '11px',
                  }}
                >
                  {formatBytes(activeSlice.size)} · {activeSlice.percent}%
                </div>

                {activeSlice.tipPlacement === 'right' && (
                  <div
                    style={{
                      position: 'absolute',
                      left: -5,
                      top: '50%',
                      transform: 'translateY(-50%)',
                      width: 0,
                      height: 0,
                      borderTop: '4px solid transparent',
                      borderBottom: '4px solid transparent',
                      borderRight: '5px solid rgba(0, 0, 0, 0.6)',
                    }}
                  />
                )}
                {activeSlice.tipPlacement === 'left' && (
                  <div
                    style={{
                      position: 'absolute',
                      right: -5,
                      top: '50%',
                      transform: 'translateY(-50%)',
                      width: 0,
                      height: 0,
                      borderTop: '4px solid transparent',
                      borderBottom: '4px solid transparent',
                      borderLeft: '5px solid rgba(0, 0, 0, 0.6)',
                    }}
                  />
                )}
                {activeSlice.tipPlacement === 'bottom' && (
                  <div
                    style={{
                      position: 'absolute',
                      top: -5,
                      left: '50%',
                      transform: 'translateX(-50%)',
                      width: 0,
                      height: 0,
                      borderLeft: '4px solid transparent',
                      borderRight: '4px solid transparent',
                      borderBottom: '5px solid rgba(0, 0, 0, 0.6)',
                    }}
                  />
                )}
                {activeSlice.tipPlacement === 'top' && (
                  <div
                    style={{
                      position: 'absolute',
                      bottom: -5,
                      left: '50%',
                      transform: 'translateX(-50%)',
                      width: 0,
                      height: 0,
                      borderLeft: '4px solid transparent',
                      borderRight: '4px solid transparent',
                      borderTop: '5px solid rgba(0, 0, 0, 0.6)',
                    }}
                  />
                )}
              </motion.div>
            )}
          </AnimatePresence>
        </div>

        <div
          style={{
            marginTop: 14,
            fontSize: 13,
            color: 'var(--text-dim, var(--md-on-surface-var))',
            textAlign: 'center',
            fontWeight: 500,
          }}
        >
          {diskUsageText}
        </div>

        <div
          style={{
            position: 'relative',
            width: 220,
            marginTop: 12,
            display: 'flex',
            flexDirection: 'column',
            alignItems: 'center',
          }}
        >
          <div
            onClick={(e) => {
              e.stopPropagation();
              setShowDiskTooltip((prev) => !prev);
            }}
            onMouseEnter={() => setShowDiskTooltip(true)}
            onMouseLeave={() => setShowDiskTooltip(false)}
            aria-label={t('settings.device_space_usage_less_1')}
            style={{
              width: '100%',
              height: 7,
              borderRadius: 4,
              backgroundColor: 'rgba(255, 255, 255, 0.08)',
              display: 'flex',
              overflow: 'hidden',
              cursor: 'pointer',
              boxShadow: 'inset 0 1px 2px rgba(0, 0, 0, 0.3)',
            }}
          >
            <div
              style={{
                width: `${diskBreakdown.orbitBarPercent}%`,
                height: '100%',
                backgroundColor: '#B08BFF',
                transition: 'width 0.4s ease',
              }}
            />
            <div
              style={{
                width: `${diskBreakdown.otherBarPercent}%`,
                height: '100%',
                backgroundColor: 'rgba(255, 255, 255, 0.32)',
                transition: 'width 0.4s ease',
              }}
            />
          </div>

          <AnimatePresence>
            {showDiskTooltip && (
              <motion.div
                initial={{ opacity: 0, y: 6, scale: 0.96 }}
                animate={{ opacity: 1, y: 0, scale: 1 }}
                exit={{ opacity: 0, y: 4, scale: 0.96 }}
                transition={{ duration: 0.15 }}
                style={{
                  position: 'absolute',
                  bottom: 'calc(100% + 10px)',
                  zIndex: 50,
                  backgroundColor: '#1b1726',
                  border: '1px solid rgba(255, 255, 255, 0.12)',
                  boxShadow: '0 12px 32px rgba(0, 0, 0, 0.75)',
                  borderRadius: 12,
                  padding: '10px 14px',
                  minWidth: 230,
                  pointerEvents: 'none',
                }}
              >
                <div style={{ display: 'flex', flexDirection: 'column', gap: 6, fontSize: 12 }}>
                  <div
                    style={{
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'space-between',
                      gap: 16,
                    }}
                  >
                    <span
                      style={{
                        display: 'flex',
                        alignItems: 'center',
                        gap: 8,
                        color: 'var(--text-heading, #fff)',
                        fontWeight: 500,
                      }}
                    >
                      <span
                        style={{
                          width: 8,
                          height: 8,
                          borderRadius: '50%',
                          backgroundColor: '#B08BFF',
                          flexShrink: 0,
                        }}
                      />
                      {t('settings.storage_orbit_cache')}
                    </span>
                    <span style={{ fontWeight: 700, color: 'var(--text-heading, #fff)' }}>
                      {formatBytes(diskBreakdown.orbitBytes)}
                    </span>
                  </div>

                  <div
                    style={{
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'space-between',
                      gap: 16,
                    }}
                  >
                    <span
                      style={{
                        display: 'flex',
                        alignItems: 'center',
                        gap: 8,
                        color: 'var(--text-dim, rgba(255,255,255,0.7))',
                        fontWeight: 500,
                      }}
                    >
                      <span
                        style={{
                          width: 8,
                          height: 8,
                          borderRadius: '50%',
                          backgroundColor: 'rgba(255, 255, 255, 0.35)',
                          flexShrink: 0,
                        }}
                      />
                      {t('settings.storage_other_data')}
                    </span>
                    <span
                      style={{
                        fontWeight: 600,
                        color: 'var(--text-dim, rgba(255,255,255,0.85))',
                      }}
                    >
                      {formatBytes(diskBreakdown.otherDataBytes)}
                    </span>
                  </div>

                  <div
                    style={{
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'space-between',
                      gap: 16,
                    }}
                  >
                    <span
                      style={{
                        display: 'flex',
                        alignItems: 'center',
                        gap: 8,
                        color: 'var(--text-dim, rgba(255,255,255,0.7))',
                        fontWeight: 500,
                      }}
                    >
                      <span
                        style={{
                          width: 8,
                          height: 8,
                          borderRadius: '50%',
                          backgroundColor: 'rgba(255, 255, 255, 0.12)',
                          flexShrink: 0,
                        }}
                      />
                      {t('settings.storage_free')}
                    </span>
                    <span
                      style={{
                        fontWeight: 600,
                        color: 'var(--text-dim, rgba(255,255,255,0.85))',
                      }}
                    >
                      {formatBytes(diskBreakdown.freeBytes)}
                    </span>
                  </div>

                  <div
                    style={{
                      height: 1,
                      backgroundColor: 'rgba(255, 255, 255, 0.08)',
                      margin: '2px 0',
                    }}
                  />

                  <div
                    style={{
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'space-between',
                      gap: 16,
                    }}
                  >
                    <span
                      style={{
                        display: 'flex',
                        alignItems: 'center',
                        gap: 8,
                        color: 'var(--text-heading, #fff)',
                        fontWeight: 600,
                      }}
                    >
                      <span
                        style={{
                          width: 8,
                          height: 8,
                          borderRadius: 2,
                          backgroundColor: 'rgba(255, 255, 255, 0.8)',
                          flexShrink: 0,
                        }}
                      />
                      {t('settings.storage_total')}
                    </span>
                    <span style={{ fontWeight: 700, color: 'var(--text-heading, #fff)' }}>
                      {formatBytes(diskBreakdown.totalDiskBytes)}
                    </span>
                  </div>
                </div>

                <div
                  style={{
                    position: 'absolute',
                    bottom: -5,
                    left: '50%',
                    transform: 'translateX(-50%) rotate(45deg)',
                    width: 10,
                    height: 10,
                    backgroundColor: '#1b1726',
                    borderRight: '1px solid rgba(255, 255, 255, 0.12)',
                    borderBottom: '1px solid rgba(255, 255, 255, 0.12)',
                  }}
                />
              </motion.div>
            )}
          </AnimatePresence>
        </div>
      </div>

      <div
        style={{
          backgroundColor: MD3.surface,
          borderRadius: 16,
          margin: '12px 10px 0',
          padding: '8px 0',
          overflow: 'hidden',
        }}
      >
        {CATEGORY_CONFIGS.map((cfg) => {
          const size = categoryStats[cfg.id]?.size || 0;
          const isChecked = !!selectedCategories[cfg.id];
          const percent = totalSize > 0 ? Math.round((size / totalSize) * 100) : 0;

          return (
            <div
              key={cfg.id}
              onClick={() => toggleCategory(cfg.id)}
              style={{
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'space-between',
                padding: '12px 16px',
                cursor: 'pointer',
                transition: 'background-color 0.15s ease',
              }}
              onMouseEnter={(e) => (e.currentTarget.style.backgroundColor = 'var(--surface-hover, rgba(255, 255, 255, 0.04))')}
              onMouseLeave={(e) => (e.currentTarget.style.backgroundColor = 'transparent')}
            >
              <div style={{ display: 'flex', alignItems: 'center', gap: 14 }}>
                <div
                  style={{
                    width: 20,
                    height: 20,
                    borderRadius: '50%',
                    backgroundColor: isChecked ? cfg.color : 'transparent',
                    border: isChecked ? 'none' : '2px solid var(--md-outline-med, var(--text-dim))',
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                    transition: 'all 0.15s ease',
                    flexShrink: 0,
                  }}
                >
                  {isChecked && <Check size={13} color="#ffffff" strokeWidth={3} />}
                </div>

                <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                  <span style={{ fontSize: 14, fontWeight: 500, color: 'var(--md-on-surface, var(--text-main))' }}>
                    {t(cfg.labelKey)}
                  </span>
                  {size > 0 && (
                    <span style={{ fontSize: 13, fontWeight: 600, color: 'var(--text-dim, var(--md-on-surface-var))' }}>
                      {percent}%
                    </span>
                  )}
                </div>
              </div>

              <div style={{ fontSize: 13.5, fontWeight: 600, color: 'var(--md-on-surface, var(--text-main))' }}>
                {formatBytes(size)}
              </div>
            </div>
          );
        })}

        <div style={{ padding: '14px 16px 8px' }}>
          <button
            type="button"
            onClick={handleClearSelected}
            disabled={selectedSize === 0 || isClearing}
            aria-label={
              allCategoriesSelected
                ? t('settings.clear_all_action', { size: formatBytes(selectedSize) })
                : t('settings.clear_selected_action', { size: formatBytes(selectedSize) })
            }
            style={{
              width: '100%',
              height: 44,
              borderRadius: 22,
              border: 'none',
              backgroundColor: selectedSize > 0 && !isClearing ? 'var(--accent-color, #7C3AED)' : 'var(--surface-muted, rgba(255, 255, 255, 0.08))',
              color: selectedSize > 0 && !isClearing ? 'var(--accent-on-color, #ffffff)' : 'var(--text-dim)',
              opacity: selectedSize > 0 && !isClearing ? 1 : 0.65,
              fontSize: 14,
              fontWeight: 600,
              cursor: selectedSize > 0 && !isClearing ? 'pointer' : 'default',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              gap: 8,
              transition: 'all 0.15s ease',
            }}
          >
            {isClearing && <RefreshCw size={16} className="animate-spin" />}
            <span>
              {allCategoriesSelected
                ? t('settings.clear_all_action', { size: formatBytes(selectedSize) })
                : t('settings.clear_selected_action', { size: formatBytes(selectedSize) })}
            </span>
          </button>
        </div>
      </div>

      <div style={{ padding: '10px 20px 14px', fontSize: 12, color: 'var(--text-dim, var(--md-on-surface-var))', lineHeight: 1.45 }}>
        {t('settings.cloud_storage_notice')}
      </div>

      <div style={{ marginBottom: 20 }}>
        <div style={{ fontSize: 12, fontWeight: 600, color: MD3.onSurfaceVar, padding: '0 20px', marginBottom: 8 }}>
          {t('settings.media_folder_title')}
        </div>
        <div style={{ backgroundColor: MD3.surface, borderRadius: 16, margin: '0 10px', padding: '14px 16px', display: 'flex', flexDirection: 'column', gap: 12 }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 10, minWidth: 0 }}>
            <div style={{ width: 34, height: 34, borderRadius: 10, backgroundColor: 'var(--accent-glow-light, rgba(88, 101, 242, 0.15))', color: 'var(--accent-text, var(--accent-color, #a78bfa))', display: 'flex', alignItems: 'center', justifyContent: 'center', flexShrink: 0 }}>
              <Folder size={18} />
            </div>
            <div style={{ minWidth: 0, flex: 1 }}>
              <div style={{ fontSize: 13, fontWeight: 600, color: 'var(--md-on-surface, var(--text-main))', wordBreak: 'break-all' }}>
                {folderInfo?.path || '...'}
              </div>
              <div style={{ fontSize: 11.5, color: folderInfo?.exists ? 'var(--text-dim, var(--md-on-surface-var))' : '#f59e0b', marginTop: 2 }}>
                {folderInfo?.exists ? (folderInfo.isDefault ? t('settings.reset_folder_default') : 'Custom') : t('settings.media_folder_not_created')}
              </div>
            </div>
          </div>
          <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
            <button
              type="button"
              onClick={handlePickFolder}
              aria-label={t('settings.change_folder')}
              style={{ display: 'flex', alignItems: 'center', gap: 6, padding: '6px 12px', borderRadius: 8, border: 'none', backgroundColor: 'var(--accent-color, #7c3aed)', color: 'var(--accent-on-color, #ffffff)', fontSize: 12.5, fontWeight: 500, cursor: 'pointer' }}
            >
              <Folder size={14} />
              <span>{t('settings.change_folder')}</span>
            </button>
            <button
              type="button"
              onClick={handleOpenFolder}
              aria-label={t('settings.open_in_explorer')}
              style={{ display: 'flex', alignItems: 'center', gap: 6, padding: '6px 12px', borderRadius: 8, border: 'none', backgroundColor: 'var(--surface-container-strong, var(--surface-muted))', color: 'var(--md-on-surface, var(--text-main))', fontSize: 12.5, fontWeight: 500, cursor: 'pointer' }}
            >
              <ExternalLink size={14} />
              <span>{t('settings.open_in_explorer')}</span>
            </button>
            {folderInfo && !folderInfo.isDefault && (
              <button
                type="button"
                onClick={handleResetFolder}
                aria-label={t('settings.reset_folder_default')}
                style={{ display: 'flex', alignItems: 'center', gap: 6, padding: '6px 12px', borderRadius: 8, border: 'none', backgroundColor: 'var(--surface-container-strong, var(--surface-muted))', color: 'var(--md-on-surface, var(--text-main))', fontSize: 12.5, fontWeight: 500, cursor: 'pointer' }}
              >
                <RotateCcw size={14} />
                <span>{t('settings.reset_folder_default')}</span>
              </button>
            )}
          </div>
        </div>
        <div style={{ padding: '8px 20px 0', fontSize: 12, color: 'var(--text-dim, var(--md-on-surface-var))', lineHeight: 1.45 }}>
          {t('settings.media_folder_desc')}
        </div>
      </div>

      <div style={{ marginBottom: 20 }}>
        <div style={{ fontSize: 12, fontWeight: 600, color: MD3.onSurfaceVar, padding: '0 20px', marginBottom: 8 }}>
          {t('settings.memory_management_title')}
        </div>
        <div style={{ backgroundColor: MD3.surface, borderRadius: 16, margin: '0 10px', padding: '14px 16px', display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 12 }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 10, minWidth: 0 }}>
            <div style={{ width: 34, height: 34, borderRadius: 10, backgroundColor: 'rgba(16, 185, 129, 0.15)', color: '#10b981', display: 'flex', alignItems: 'center', justifyContent: 'center', flexShrink: 0 }}>
              <Cpu size={18} />
            </div>
            <div style={{ minWidth: 0, flex: 1 }}>
              <div style={{ fontSize: 13, fontWeight: 600, color: 'var(--md-on-surface, var(--text-main))' }}>
                {t('settings.current_ram_usage', { size: formatBytes(ramUsage || 0) })}
              </div>
              <div style={{ fontSize: 11.5, color: 'var(--text-dim, var(--md-on-surface-var))', marginTop: 2 }}>
                {t('settings.memory_management_desc')}
              </div>
            </div>
          </div>
          <button
            type="button"
            onClick={handleOptimizeRam}
            disabled={isOptimizingRam}
            aria-label={t('settings.optimize_ram_action')}
            style={{ display: 'flex', alignItems: 'center', gap: 6, padding: '7px 14px', borderRadius: 8, border: 'none', backgroundColor: 'var(--accent-color, #7c3aed)', color: 'var(--accent-on-color, #ffffff)', fontSize: 12.5, fontWeight: 500, cursor: isOptimizingRam ? 'default' : 'pointer', flexShrink: 0 }}
          >
            {isOptimizingRam ? <RefreshCw size={14} className="animate-spin" /> : <Cpu size={14} />}
            <span>{t('settings.optimize_ram_action')}</span>
          </button>
        </div>
      </div>

      <div style={{ marginTop: 8, marginBottom: 24 }}>
        <div
          style={{
            fontSize: 12,
            fontWeight: 600,
            color: MD3.onSurfaceVar,
            padding: '0 20px',
            marginBottom: 8,
          }}
        >
          {t('settings.chats_storage_header')}
        </div>

        <div
          style={{
            backgroundColor: MD3.surface,
            borderRadius: 16,
            margin: '0 10px',
            overflow: 'hidden',
          }}
        >
          {chatStatsList.length === 0 && orphanStats.size === 0 ? (
            <div style={{ padding: '24px 20px', textAlign: 'center', color: MD3.onSurfaceVar, fontSize: 13 }}>
              {t('settings.no_chats_cached')}
            </div>
          ) : (
            <>
              {chatStatsList.map((item) => (
                <div
                  key={item.chatId}
                  style={{
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'space-between',
                    padding: '12px 16px',
                    borderBottom: 'none',
                  }}
                >
                  <div style={{ display: 'flex', alignItems: 'center', gap: 12, minWidth: 0, flex: 1 }}>
                    <div style={{ width: 38, height: 38, borderRadius: '50%', overflow: 'hidden', flexShrink: 0 }}>
                      {item.avatarUrl ? (
                        <Avatar src={item.avatarUrl} alt={item.chatName} style={{ width: 38, height: 38 }} />
                      ) : (
                        <div
                          style={{
                            width: 38,
                            height: 38,
                            backgroundColor: 'var(--accent-glow-light, rgba(88, 101, 242, 0.25))',
                            color: 'var(--accent-text, var(--accent-color, #ffffff))',
                            display: 'flex',
                            alignItems: 'center',
                            justifyContent: 'center',
                            fontSize: 15,
                            fontWeight: 600,
                          }}
                        >
                          {item.chatName.charAt(0).toUpperCase()}
                        </div>
                      )}
                    </div>

                    <div style={{ minWidth: 0, flex: 1 }}>
                      <div style={{ fontSize: 14, fontWeight: 600, color: 'var(--md-on-surface, var(--text-main))', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>
                        {item.chatName}
                      </div>
                      <div style={{ fontSize: 12, color: MD3.onSurfaceVar, marginTop: 2 }}>
                        {t('settings.files_count_short', { count: item.count })}
                      </div>
                    </div>
                  </div>

                  <div style={{ display: 'flex', alignItems: 'center', gap: 12, flexShrink: 0 }}>
                    <span style={{ fontSize: 13.5, fontWeight: 600, color: 'var(--md-on-surface, var(--text-main))' }}>
                      {formatBytes(item.size)}
                    </span>
                    <button
                      type="button"
                      onClick={() => handleClearChatCache(item.chatId)}
                      disabled={clearingChatId === item.chatId}
                      aria-label={t('settings.clear_chat_cache')}
                      style={{
                        padding: 6,
                        border: 'none',
                        backgroundColor: 'transparent',
                        color: MD3.onSurfaceVar,
                        cursor: 'pointer',
                        borderRadius: '50%',
                        display: 'flex',
                        alignItems: 'center',
                        justifyContent: 'center',
                        transition: 'color 0.15s ease, background-color 0.15s ease',
                      }}
                      onMouseEnter={(e) => {
                        e.currentTarget.style.color = MD3.error;
                        e.currentTarget.style.backgroundColor = 'var(--md-error-cont, rgba(255, 89, 90, 0.1))';
                      }}
                      onMouseLeave={(e) => {
                        e.currentTarget.style.color = MD3.onSurfaceVar;
                        e.currentTarget.style.backgroundColor = 'transparent';
                      }}
                    >
                      {clearingChatId === item.chatId ? (
                        <RefreshCw size={16} className="animate-spin" />
                      ) : (
                        <Trash2 size={16} />
                      )}
                    </button>
                  </div>
                </div>
              ))}

              {orphanStats.size > 0 && (
                <div
                  style={{
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'space-between',
                    padding: '12px 16px',
                  }}
                >
                  <div style={{ display: 'flex', alignItems: 'center', gap: 12, minWidth: 0, flex: 1 }}>
                    <div
                      style={{
                        width: 38,
                        height: 38,
                        borderRadius: '50%',
                        backgroundColor: 'var(--surface-muted, rgba(255, 255, 255, 0.08))',
                        color: MD3.onSurfaceVar,
                        display: 'flex',
                        alignItems: 'center',
                        justifyContent: 'center',
                        flexShrink: 0,
                      }}
                    >
                      <Database size={18} />
                    </div>

                    <div style={{ minWidth: 0, flex: 1 }}>
                      <div style={{ fontSize: 14, fontWeight: 600, color: 'var(--md-on-surface, var(--text-main))' }}>
                        {t('settings.other_chats_media')}
                      </div>
                      <div style={{ fontSize: 12, color: MD3.onSurfaceVar, marginTop: 2 }}>
                        {t('settings.files_count_short', { count: orphanStats.count })}
                      </div>
                    </div>
                  </div>

                  <div style={{ display: 'flex', alignItems: 'center', gap: 12, flexShrink: 0 }}>
                    <span style={{ fontSize: 13.5, fontWeight: 600, color: 'var(--md-on-surface, var(--text-main))' }}>
                      {formatBytes(orphanStats.size)}
                    </span>
                    <button
                      type="button"
                      onClick={handleClearOrphanCache}
                      disabled={clearingChatId === 'orphan'}
                      aria-label={t('settings.clear_chat_cache')}
                      style={{
                        padding: 6,
                        border: 'none',
                        backgroundColor: 'transparent',
                        color: MD3.onSurfaceVar,
                        cursor: 'pointer',
                        borderRadius: '50%',
                        display: 'flex',
                        alignItems: 'center',
                        justifyContent: 'center',
                      }}
                    >
                      {clearingChatId === 'orphan' ? (
                        <RefreshCw size={16} className="animate-spin" />
                      ) : (
                        <Trash2 size={16} />
                      )}
                    </button>
                  </div>
                </div>
              )}
            </>
          )}
        </div>
      </div>

      <div style={{ marginBottom: 12 }}>
        <div
          style={{
            fontSize: 12,
            fontWeight: 600,
            color: MD3.onSurfaceVar,
            padding: '0 20px',
            marginBottom: 8,
          }}
        >
          {t('settings.limits_section_title')}
        </div>

        <div
          style={{
            backgroundColor: MD3.surface,
            borderRadius: 16,
            margin: '0 10px',
            padding: '16px 0',
          }}
        >
          <BubbleSlider
            value={cacheSizeLimit}
            onChangeCommitted={onCacheSizeLimitChange}
            min={100 * 1024 * 1024}
            max={10 * 1024 * 1024 * 1024}
            step={100 * 1024 * 1024}
            label={t('settings.total_cache_limit')}
            formatValue={(v) => totalDisplay(v / (1024 * 1024))}
          />

          <BubbleSlider
            value={mediaCacheLimit}
            onChangeCommitted={onMediaCacheLimitChange}
            min={100 * 1024 * 1024}
            max={8 * 1024 * 1024 * 1024}
            step={100 * 1024 * 1024}
            label={t('settings.media_cache_limit')}
            formatValue={(v) => mediaDisplay(v / (1024 * 1024))}
          />

          <BubbleSlider
            value={cacheCleanupAge}
            onChangeCommitted={onCacheCleanupAgeChange}
            min={0}
            max={90 * 24 * 60 * 60 * 1000}
            step={7 * 24 * 60 * 60 * 1000}
            label={t('settings.cache_cleanup_age')}
            formatValue={(v) => ageDisplay(v)}
          />

          <div style={{ padding: '8px 20px 0' }}>
            <div
              style={{
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'space-between',
                padding: '12px 0 4px',
                gap: 12,
              }}
            >
              <div style={{ flex: 1, minWidth: 0 }}>
                <div style={{ fontSize: 14, fontWeight: 600, color: MD3.onSurface }}>
                  {t('settings.auto_load_media')}
                </div>
                <div style={{ fontSize: 12, color: MD3.onSurfaceVar, marginTop: 2 }}>
                  {t('settings.auto_load_media_desc')}
                </div>
              </div>
              <M3Switch checked={autoLoadMedia} onChange={onAutoLoadMediaChange} />
            </div>

            {autoLoadMedia && (
              <div style={{ display: 'flex', flexDirection: 'column', gap: 14, marginTop: 14, paddingBottom: 12 }}>
                <div style={{ padding: '10px 14px', borderRadius: 12, backgroundColor: 'var(--surface-container-soft, rgba(255, 255, 255, 0.03))', border: '1px solid var(--border-color, rgba(255, 255, 255, 0.05))' }}>
                  <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
                    <span style={{ fontSize: 13, fontWeight: 500, color: MD3.onSurface }}>{t('settings.auto_load_photos')}</span>
                    <M3Switch checked={autoLoadPhotos} onChange={() => setAutoLoadPhotos(!autoLoadPhotos)} />
                  </div>
                  {autoLoadPhotos && (
                    <div style={{ marginTop: 6 }}>
                      <BubbleSlider
                        value={autoLoadMaxPhotoSizeMb}
                        min={1}
                        max={30}
                        step={1}
                        formatValue={(v) => t('settings.auto_load_up_to', { size: v })}
                        onChange={(v) => setAutoLoadMaxPhotoSizeMb(v)}
                        ariaLabel={t('settings.auto_load_photos')}
                      />
                    </div>
                  )}
                </div>

                <div style={{ padding: '10px 14px', borderRadius: 12, backgroundColor: 'var(--surface-container-soft, rgba(255, 255, 255, 0.03))', border: '1px solid var(--border-color, rgba(255, 255, 255, 0.05))' }}>
                  <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
                    <span style={{ fontSize: 13, fontWeight: 500, color: MD3.onSurface }}>{t('settings.auto_load_videos')}</span>
                    <M3Switch checked={autoLoadVideos} onChange={() => setAutoLoadVideos(!autoLoadVideos)} />
                  </div>
                  {autoLoadVideos && (
                    <div style={{ marginTop: 6 }}>
                      <BubbleSlider
                        value={autoLoadMaxVideoSizeMb}
                        min={5}
                        max={100}
                        step={5}
                        formatValue={(v) => t('settings.auto_load_up_to', { size: v })}
                        onChange={(v) => setAutoLoadMaxVideoSizeMb(v)}
                        ariaLabel={t('settings.auto_load_videos')}
                      />
                    </div>
                  )}
                </div>

                <div style={{ padding: '10px 14px', borderRadius: 12, backgroundColor: 'var(--surface-container-soft, rgba(255, 255, 255, 0.03))', border: '1px solid var(--border-color, rgba(255, 255, 255, 0.05))' }}>
                  <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
                    <span style={{ fontSize: 13, fontWeight: 500, color: MD3.onSurface }}>{t('settings.auto_load_audio')}</span>
                    <M3Switch checked={autoLoadAudio} onChange={() => setAutoLoadAudio(!autoLoadAudio)} />
                  </div>
                  {autoLoadAudio && (
                    <div style={{ marginTop: 6 }}>
                      <BubbleSlider
                        value={autoLoadMaxAudioSizeMb}
                        min={1}
                        max={50}
                        step={1}
                        formatValue={(v) => t('settings.auto_load_up_to', { size: v })}
                        onChange={(v) => setAutoLoadMaxAudioSizeMb(v)}
                        ariaLabel={t('settings.auto_load_audio')}
                      />
                    </div>
                  )}
                </div>

                <div style={{ padding: '10px 14px', borderRadius: 12, backgroundColor: 'var(--surface-container-soft, rgba(255, 255, 255, 0.03))', border: '1px solid var(--border-color, rgba(255, 255, 255, 0.05))' }}>
                  <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
                    <span style={{ fontSize: 13, fontWeight: 500, color: MD3.onSurface }}>{t('settings.auto_load_files')}</span>
                    <M3Switch checked={autoLoadFiles} onChange={() => setAutoLoadFiles(!autoLoadFiles)} />
                  </div>
                  {autoLoadFiles && (
                    <div style={{ marginTop: 6 }}>
                      <BubbleSlider
                        value={autoLoadMaxFileSizeMb}
                        min={1}
                        max={100}
                        step={5}
                        formatValue={(v) => t('settings.auto_load_up_to', { size: v })}
                        onChange={(v) => setAutoLoadMaxFileSizeMb(v)}
                        ariaLabel={t('settings.auto_load_files')}
                      />
                    </div>
                  )}
                </div>
              </div>
            )}
          </div>
        </div>

        <div style={{ padding: '10px 20px', fontSize: 12, color: 'var(--text-dim, var(--md-on-surface-var))', lineHeight: 1.45 }}>
          {t('settings.limits_section_desc')}
        </div>
      </div>

      <AnimatePresence>
        {feedbackToast && (
          <motion.div
            initial={{ opacity: 0, y: 16 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: 16 }}
            style={{
              position: 'fixed',
              bottom: 24,
              left: '50%',
              transform: 'translateX(-50%)',
              backgroundColor: 'var(--surface-container-strong, #232428)',
              border: '1px solid var(--border-color, rgba(255, 255, 255, 0.12))',
              color: 'var(--text-main, #ffffff)',
              padding: '10px 20px',
              borderRadius: 20,
              fontSize: 13,
              fontWeight: 500,
              boxShadow: '0 8px 24px rgba(0,0,0,0.4)',
              zIndex: 9999,
            }}
          >
            {feedbackToast}
          </motion.div>
        )}
      </AnimatePresence>
    </motion.div>
  );
};
