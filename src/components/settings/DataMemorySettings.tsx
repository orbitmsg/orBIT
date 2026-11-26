import React, { useState, useEffect, useCallback, useMemo } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import { useTranslation } from 'react-i18next';
import { Check, Trash2, RefreshCw, Database, Folder, ExternalLink, RotateCcw, Cpu } from 'lucide-react';
import { useChatStore, type Chat } from '../../store/useChatStore';
import { Avatar } from '../common/Avatar';
import { NotesAvatar } from '../common/NotesAvatar';
import { BotAvatar } from '../common/BotAvatar';
import { mediaManager } from '../../services/mediaManager';
import { M3Switch, MD3 } from '../chat/SettingsScreen';
import { TelegramStorageChart, type StorageChartPart } from './TelegramStorageChart';
import { CacheClearingModal } from './CacheClearingModal';

interface TelegramLimitSliderProps {
  label: string;
  value: number;
  min: number;
  max: number;
  step: number;
  formatValue: (val: number) => string;
  onChange?: (val: number) => void;
  onChangeCommitted?: (val: number) => void;
  compact?: boolean;
}

const TelegramLimitSlider: React.FC<TelegramLimitSliderProps> = ({
  label,
  value,
  min,
  max,
  step,
  formatValue,
  onChange,
  onChangeCommitted,
  compact = false,
}) => {
  const [dragValue, setDragValue] = useState<number | null>(null);
  const effectiveVal = dragValue !== null ? dragValue : value;
  const pct = max > min ? Math.max(0, Math.min(100, ((effectiveVal - min) / (max - min)) * 100)) : 0;

  return (
    <div style={{ padding: compact ? '6px 16px 12px' : '10px 16px 12px' }}>
      <div
        style={{
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
          gap: 12,
          marginBottom: compact ? 8 : 10,
        }}
      >
        <span
          style={{
            fontSize: compact ? 13 : 14,
            fontWeight: 400,
            color: compact ? MD3.onSurfaceVar : 'var(--md-on-surface, var(--text-main))',
          }}
        >
          {label}
        </span>
        <span
          style={{
            fontSize: compact ? 13 : 14,
            fontWeight: 600,
            color: 'var(--accent-text, var(--accent-color, #4EA8FF))',
            fontVariantNumeric: 'tabular-nums',
            flexShrink: 0,
          }}
        >
          {formatValue(effectiveVal)}
        </span>
      </div>

      <div style={{ position: 'relative', height: 18, display: 'flex', alignItems: 'center' }}>
        <div
          style={{
            position: 'absolute',
            left: 0,
            right: 0,
            height: 3,
            borderRadius: 2,
            backgroundColor: 'var(--surface-container-strong, rgba(128, 128, 128, 0.25))',
          }}
        />
        <div
          style={{
            position: 'absolute',
            left: 0,
            width: `${pct}%`,
            height: 3,
            borderRadius: 2,
            backgroundColor: 'var(--accent-color, #4EA8FF)',
          }}
        />
        <div
          style={{
            position: 'absolute',
            left: `calc(${pct}% - 7px)`,
            width: 14,
            height: 14,
            borderRadius: '50%',
            backgroundColor: 'var(--accent-color, #4EA8FF)',
            boxShadow: '0 1px 4px rgba(0, 0, 0, 0.35)',
            pointerEvents: 'none',
          }}
        />
        <input
          type="range"
          min={min}
          max={max}
          step={step}
          value={effectiveVal}
          aria-label={label}
          onChange={(e) => {
            const next = Number(e.target.value);
            setDragValue(next);
            onChange?.(next);
          }}
          onMouseUp={(e) => {
            const finalVal = Number((e.target as HTMLInputElement).value);
            setDragValue(null);
            onChangeCommitted?.(finalVal);
          }}
          onTouchEnd={(e) => {
            const finalVal = Number((e.target as HTMLInputElement).value);
            setDragValue(null);
            onChangeCommitted?.(finalVal);
          }}
          style={{
            position: 'absolute',
            inset: 0,
            width: '100%',
            height: '100%',
            opacity: 0,
            margin: 0,
            cursor: 'pointer',
          }}
        />
      </div>
    </div>
  );
};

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
  rawChatIds: string[];
  chatName: string;
  chatType?: Chat['type'];
  avatarUrl?: string;
  count: number;
  size: number;
}

const CATEGORY_CONFIGS = [
  { id: 'photos', color: '#4EA8FF', labelKey: 'settings.images_category', iconUrl: './assets/local_storage/photos.svg' },
  { id: 'stickers', color: '#FFA048', labelKey: 'settings.stickers_category', iconUrl: './assets/local_storage/stickers.svg' },
  { id: 'voice', color: '#5FD46E', labelKey: 'settings.voice_messages_category', iconUrl: './assets/local_storage/music.svg' },
  { id: 'videos', color: '#A875FF', labelKey: 'settings.videos', iconUrl: './assets/local_storage/videos.svg' },
  { id: 'other', color: '#38C6D9', labelKey: 'settings.other_category', iconUrl: './assets/local_storage/documents.svg' },
] as const;

const MIN_CLEARING_ANIMATION_MS = 1600;

function pluralizeRu(n: number, one: string, two: string, five: string): string {
  const mod10 = Math.abs(n) % 10;
  const mod100 = Math.abs(n) % 100;
  if (mod100 >= 11 && mod100 <= 19) return five;
  if (mod10 === 1) return one;
  if (mod10 >= 2 && mod10 <= 4) return two;
  return five;
}

function isNonEmptyAvatar(val: unknown): val is string {
  if (typeof val !== 'string') return false;
  const trimmed = val.trim();
  return Boolean(trimmed && trimmed !== 'undefined' && trimmed !== 'null' && !trimmed.startsWith('undefined') && !trimmed.startsWith('null'));
}

export const DataMemorySettings: React.FC<DataMemorySettingsProps> = React.memo(({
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
  const usersById = useChatStore((s) => s.usersById);
  const messagesByChatId = useChatStore((s) => s.messagesByChatId);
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
  const [statsLoaded, setStatsLoaded] = useState(false);

  const [chatStatsList, setChatStatsList] = useState<ChatStorageItem[]>([]);
  const [orphanStats, setOrphanStats] = useState<{ count: number; size: number; rawChatIds: string[] }>({
    count: 0,
    size: 0,
    rawChatIds: [],
  });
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
          return `${count} ${pluralizeRu(count, 'голосовое', 'голосовых', 'голосовых')}`;
        case 'videos':
          return `${count} ${pluralizeRu(count, 'видео', 'видео', 'видео')}`;
        case 'other':
        default:
          return `${count} ${pluralizeRu(count, 'файл', 'файла', 'файлов')}`;
      }
    }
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
  }, [i18n.language]);

  const formatFilesCount = useCallback((count: number): string => {
    if (i18n.language?.startsWith('ru')) {
      return `${count} ${pluralizeRu(count, 'файл', 'файла', 'файлов')}`;
    }
    return count === 1
      ? t('settings.files_count_one', { count })
      : t('settings.files_count_short', { count });
  }, [i18n.language, t]);

  const formatBytes = useCallback((bytes: number): string => {
    if (!bytes || bytes <= 0) return '0 B';
    if (bytes >= 1024 * 1024 * 1024) return `${(bytes / (1024 * 1024 * 1024)).toFixed(1)} GB`;
    if (bytes >= 1024 * 1024) return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
    if (bytes >= 1024) return `${(bytes / 1024).toFixed(1)} KB`;
    return `${bytes} B`;
  }, []);

  const totalDisplay = (v: number) => (v >= 1024 ? `${+(v / 1024).toFixed(1)} GB` : `${Math.round(v)} MB`);
  const mediaDisplay = (v: number) => (v >= 1024 ? `${+(v / 1024).toFixed(1)} GB` : `${Math.round(v)} MB`);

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
    if (typeof window === 'undefined' || !window.orbita?.mediaDetailedStats) {
      setStatsLoaded(true);
      return;
    }
    try {
      const stats = await window.orbita.mediaDetailedStats();
      setCacheStats(stats);
    } catch {} finally {
      setStatsLoaded(true);
    }
  }, []);

  const resolveChatByRawId = useCallback(
    (rawChatId: string): Chat | null => {
      if (!rawChatId) return null;
      const baseId = rawChatId.includes(':') ? rawChatId.split(':')[0] : rawChatId;
      const candidates = Array.from(
        new Set([
          rawChatId,
          baseId,
          baseId.startsWith('lobby_') ? baseId.replace(/^lobby_/, '') : `lobby_${baseId}`,
        ])
      );

      for (const cand of candidates) {
        const lower = cand.toLowerCase();
        const found = chats.find(
          (c) =>
            c.id === cand ||
            c.id.toLowerCase() === lower ||
            c.peerCode === cand ||
            c.originalPeerCode === cand ||
            c.numericId === cand
        );
        if (found) return found;
      }

      if (rawChatId.startsWith('msg_') || rawChatId.startsWith('gmsg_')) {
        for (const [storeChatId, msgs] of Object.entries(messagesByChatId || {})) {
          if (Array.isArray(msgs) && msgs.some((m) => m.id === rawChatId)) {
            const ownerBase = storeChatId.includes(':') ? storeChatId.split(':')[0] : storeChatId;
            const ownerChat = chats.find((c) => c.id === storeChatId || c.id === ownerBase);
            if (ownerChat) return ownerChat;
          }
        }
      }

      return null;
    },
    [chats, messagesByChatId]
  );

  const resolveChatAvatar = useCallback(
    (chat: Chat): string | undefined => {
      if (isNonEmptyAvatar(chat.avatarUrl)) return chat.avatarUrl;
      const profileKeys = [chat.id, chat.peerCode, chat.originalPeerCode, chat.numericId].filter(
        (k): k is string => Boolean(k)
      );
      for (const key of profileKeys) {
        const u = usersById?.[key];
        if (u && isNonEmptyAvatar(u.avatarUrl)) return u.avatarUrl;
      }
      if (chat.type === 'private') {
        const msgs = messagesByChatId?.[chat.id];
        if (Array.isArray(msgs)) {
          for (let i = msgs.length - 1; i >= 0; i--) {
            const m = msgs[i];
            if (!m.isOutgoing) {
              const senderPic = m.senderAvatarUrl || m.senderAvatar || m.avatarUrl;
              if (isNonEmptyAvatar(senderPic)) return senderPic;
              if (m.senderId && isNonEmptyAvatar(usersById?.[m.senderId]?.avatarUrl)) {
                return usersById[m.senderId].avatarUrl || undefined;
              }
            }
          }
        }
      }
      return undefined;
    },
    [usersById, messagesByChatId]
  );

  const loadChatStats = useCallback(async () => {
    if (typeof window === 'undefined' || !window.orbita?.mediaChatStats) return;
    try {
      const rows = await window.orbita.mediaChatStats();
      let orphCount = 0;
      let orphBytes = 0;
      const orphRawIds: string[] = [];
      const mergedMap = new Map<string, ChatStorageItem>();

      for (const r of rows) {
        const count = r.count || 0;
        const size = r.size || 0;
        if (size <= 0 && count <= 0) continue;

        if (!r.chat_id) {
          orphCount += count;
          orphBytes += size;
          continue;
        }

        const found = resolveChatByRawId(r.chat_id);
        if (!found) {
          orphCount += count;
          orphBytes += size;
          orphRawIds.push(r.chat_id);
          continue;
        }

        const resolvedName =
          found.name ||
          usersById?.[found.id]?.nickname ||
          (found.peerCode ? usersById?.[found.peerCode]?.nickname : '') ||
          t('settings.other_chats_media');
        const resolvedAvatar = resolveChatAvatar(found);

        const existing = mergedMap.get(found.id);
        if (existing) {
          existing.count += count;
          existing.size += size;
          if (!existing.rawChatIds.includes(r.chat_id)) {
            existing.rawChatIds.push(r.chat_id);
          }
          if (!existing.avatarUrl && resolvedAvatar) {
            existing.avatarUrl = resolvedAvatar;
          }
        } else {
          mergedMap.set(found.id, {
            chatId: found.id,
            rawChatIds: [r.chat_id],
            chatName: resolvedName,
            chatType: found.type,
            avatarUrl: resolvedAvatar,
            count,
            size,
          });
        }
      }

      const items = Array.from(mergedMap.values()).sort((a, b) => b.size - a.size);
      setChatStatsList(items);
      setOrphanStats({
        count: orphCount,
        size: orphBytes,
        rawChatIds: Array.from(new Set(orphRawIds)),
      });
    } catch {}
  }, [resolveChatByRawId, resolveChatAvatar, usersById, t]);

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

  const showToast = (text: string) => {
    setFeedbackToast(text);
    setTimeout(() => setFeedbackToast(null), 3000);
  };

  const handlePickFolder = async () => {
    if (!window.orbita?.mediaPickFolder) return;
    try {
      const res = await window.orbita.mediaPickFolder();
      if (res?.success) {
        await Promise.all([loadFolderInfo(), loadStats(), loadChatStats()]);
        showToast(t('settings.cache_cleared_success'));
      }
    } catch {}
  };

  const handleResetFolder = async () => {
    if (!window.orbita?.mediaResetFolder) return;
    try {
      await window.orbita.mediaResetFolder();
      await Promise.all([loadFolderInfo(), loadStats(), loadChatStats()]);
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
      if (lower.includes('gif') || lower.includes('sticker') || lower.includes('webp')) {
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

  const chartParts: StorageChartPart[] = useMemo(
    () =>
      CATEGORY_CONFIGS.map((cfg) => ({
        id: cfg.id,
        color: cfg.color,
        size: categoryStats[cfg.id]?.size || 0,
        count: categoryStats[cfg.id]?.count || 0,
        iconUrl: cfg.iconUrl,
      })),
    [categoryStats]
  );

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

    const orbitBarPercent = orbitBytes > 0 ? Math.max(2, Math.min(orbitPercent, 100)) : 0;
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
    if (totalSize <= 0) {
      return t('settings.device_space_usage_less_1');
    }
    if (deviceDisk && deviceDisk.total > 0) {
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

  const handleClearSelected = async () => {
    if (typeof window === 'undefined' || !window.orbita?.mediaClear || isClearing || selectedSize <= 0) return;
    const freedBytes = selectedSize;
    const startedAt = Date.now();
    setIsClearing(true);
    setActiveSliceId(null);
    try {
      const catsToClear = CATEGORY_CONFIGS.filter((cfg) => selectedCategories[cfg.id]).map((c) => c.id);
      await window.orbita.mediaClear(catsToClear);
      mediaManager.clearMemoryCache();
      const elapsed = Date.now() - startedAt;
      if (elapsed < MIN_CLEARING_ANIMATION_MS) {
        await new Promise((r) => setTimeout(r, MIN_CLEARING_ANIMATION_MS - elapsed));
      }
      await Promise.all([loadStats(), loadChatStats()]);
      setSelectedCategories({
        photos: true,
        stickers: true,
        voice: true,
        videos: true,
        other: true,
      });
      showToast(t('settings.cache_cleared_freed', { size: formatBytes(freedBytes) }));
    } catch {} finally {
      setIsClearing(false);
    }
  };

  const handleClearChatCache = async (item: ChatStorageItem) => {
    if (isClearing) return;
    const startedAt = Date.now();
    setClearingChatId(item.chatId);
    setIsClearing(true);
    try {
      const ids = item.rawChatIds.length > 0 ? item.rawChatIds : [item.chatId];
      for (const rawId of ids) {
        if (window.orbita?.mediaDeleteByChatId) {
          await window.orbita.mediaDeleteByChatId(rawId);
        }
        await mediaManager.deleteByChatId(rawId);
      }
      await mediaManager.deleteByChatId(item.chatId);
      const elapsed = Date.now() - startedAt;
      if (elapsed < MIN_CLEARING_ANIMATION_MS) {
        await new Promise((r) => setTimeout(r, MIN_CLEARING_ANIMATION_MS - elapsed));
      }
      await Promise.all([loadStats(), loadChatStats()]);
      showToast(t('settings.cache_cleared_freed', { size: formatBytes(item.size) }));
    } catch {} finally {
      setClearingChatId(null);
      setIsClearing(false);
    }
  };

  const handleClearOrphanCache = async () => {
    if (isClearing) return;
    const startedAt = Date.now();
    setClearingChatId('orphan');
    setIsClearing(true);
    try {
      if (window.orbita?.mediaDeleteByChatId) {
        await window.orbita.mediaDeleteByChatId('');
        for (const rawId of orphanStats.rawChatIds) {
          await window.orbita.mediaDeleteByChatId(rawId);
          await mediaManager.deleteByChatId(rawId);
        }
      }
      const elapsed = Date.now() - startedAt;
      if (elapsed < MIN_CLEARING_ANIMATION_MS) {
        await new Promise((r) => setTimeout(r, MIN_CLEARING_ANIMATION_MS - elapsed));
      }
      await Promise.all([loadStats(), loadChatStats()]);
      showToast(t('settings.cache_cleared_freed', { size: formatBytes(orphanStats.size) }));
    } catch {} finally {
      setClearingChatId(null);
      setIsClearing(false);
    }
  };

  const renderChatRowAvatar = (item: ChatStorageItem) => {
    if (item.chatId === 'notes') {
      return <NotesAvatar className="w-[40px] h-[40px] rounded-full" style={{ width: 40, height: 40, borderRadius: '9999px' }} />;
    }
    if (item.chatType === 'bot' && !item.avatarUrl) {
      return <BotAvatar className="w-[40px] h-[40px] rounded-full" style={{ width: 40, height: 40, borderRadius: '9999px' }} />;
    }
    return (
      <Avatar
        src={item.avatarUrl}
        alt={item.chatName}
        size={128}
        className="w-[40px] h-[40px] rounded-full"
        style={{ width: 40, height: 40 }}
      />
    );
  };

  return (
    <div style={{ padding: '0 0 36px', userSelect: 'none' }}>
      <CacheClearingModal
        isOpen={isClearing}
        title={t('settings.clearing_cache_title')}
        subtitle={t('settings.clearing_cache_desc')}
      />

      <div
        style={{
          display: 'flex',
          flexDirection: 'column',
          alignItems: 'center',
          padding: '18px 20px 10px',
        }}
        onClick={() => {
          setActiveSliceId(null);
          setShowDiskTooltip(false);
        }}
      >
        <TelegramStorageChart
          parts={chartParts}
          totalSize={totalSize}
          isLoaded={statsLoaded}
          centerValue={centerDisplay.val}
          centerUnit={centerDisplay.unit}
          emptyLabel={t('settings.cache_empty_title')}
          activePartId={activeSliceId}
          onSelectPart={setActiveSliceId}
          getCountLabel={getCategoryCountLabel}
          formatBytes={formatBytes}
        />

        <div
          style={{
            marginTop: totalSize <= 0 && statsLoaded ? 20 : 12,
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
            width: 196,
            marginTop: 10,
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
            aria-label={diskUsageText}
            style={{
              width: '100%',
              height: 5,
              borderRadius: 3,
              backgroundColor: 'var(--surface-container-strong, rgba(128, 128, 128, 0.2))',
              display: 'flex',
              overflow: 'hidden',
              cursor: 'pointer',
            }}
          >
            {diskBreakdown.orbitBarPercent > 0 && (
              <div
                style={{
                  width: `${diskBreakdown.orbitBarPercent}%`,
                  height: '100%',
                  backgroundColor: 'var(--accent-color, #4EA8FF)',
                  transition: 'width 0.4s ease',
                }}
              />
            )}
            <div
              style={{
                width: `${diskBreakdown.otherBarPercent}%`,
                height: '100%',
                backgroundColor: 'var(--text-dim, rgba(128, 128, 128, 0.45))',
                opacity: 0.45,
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
                  backgroundColor: 'var(--tg-menu-bg, rgba(33, 33, 33, 0.88))',
                  backdropFilter: 'var(--tg-menu-backdrop-filter, blur(24px))',
                  WebkitBackdropFilter: 'var(--tg-menu-backdrop-filter, blur(24px))',
                  boxShadow: 'var(--tg-menu-shadow, 0 10px 28px rgba(0, 0, 0, 0.35))',
                  borderRadius: 12,
                  padding: '10px 14px',
                  minWidth: 230,
                  pointerEvents: 'none',
                }}
              >
                <div style={{ display: 'flex', flexDirection: 'column', gap: 6, fontSize: 12 }}>
                  <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 16 }}>
                    <span style={{ display: 'flex', alignItems: 'center', gap: 8, color: 'var(--text-main)', fontWeight: 500 }}>
                      <span style={{ width: 8, height: 8, borderRadius: '50%', backgroundColor: 'var(--accent-color, #4EA8FF)', flexShrink: 0 }} />
                      {t('settings.storage_orbit_cache')}
                    </span>
                    <span style={{ fontWeight: 700, color: 'var(--text-main)' }}>
                      {formatBytes(diskBreakdown.orbitBytes)}
                    </span>
                  </div>

                  <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 16 }}>
                    <span style={{ display: 'flex', alignItems: 'center', gap: 8, color: 'var(--text-dim)', fontWeight: 500 }}>
                      <span style={{ width: 8, height: 8, borderRadius: '50%', backgroundColor: 'var(--text-dim)', opacity: 0.55, flexShrink: 0 }} />
                      {t('settings.storage_other_data')}
                    </span>
                    <span style={{ fontWeight: 600, color: 'var(--text-main)' }}>
                      {formatBytes(diskBreakdown.otherDataBytes)}
                    </span>
                  </div>

                  <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 16 }}>
                    <span style={{ display: 'flex', alignItems: 'center', gap: 8, color: 'var(--text-dim)', fontWeight: 500 }}>
                      <span style={{ width: 8, height: 8, borderRadius: '50%', backgroundColor: 'var(--surface-container-strong, rgba(128, 128, 128, 0.25))', flexShrink: 0 }} />
                      {t('settings.storage_free')}
                    </span>
                    <span style={{ fontWeight: 600, color: 'var(--text-main)' }}>
                      {formatBytes(diskBreakdown.freeBytes)}
                    </span>
                  </div>

                  <div style={{ height: 1, backgroundColor: 'var(--border-color, rgba(128, 128, 128, 0.16))', margin: '2px 0' }} />

                  <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 16 }}>
                    <span style={{ display: 'flex', alignItems: 'center', gap: 8, color: 'var(--text-main)', fontWeight: 600 }}>
                      <span style={{ width: 8, height: 8, borderRadius: 2, backgroundColor: 'var(--text-main)', flexShrink: 0 }} />
                      {t('settings.storage_total')}
                    </span>
                    <span style={{ fontWeight: 700, color: 'var(--text-main)' }}>
                      {formatBytes(diskBreakdown.totalDiskBytes)}
                    </span>
                  </div>
                </div>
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

          return (
            <div
              key={cfg.id}
              onClick={() => toggleCategory(cfg.id)}
              onMouseEnter={(e) => {
                e.currentTarget.style.backgroundColor = 'var(--surface-hover, rgba(128, 128, 128, 0.08))';
                if (size > 0) setActiveSliceId(cfg.id);
              }}
              onMouseLeave={(e) => {
                e.currentTarget.style.backgroundColor = 'transparent';
                setActiveSliceId((prev) => (prev === cfg.id ? null : prev));
              }}
              style={{
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'space-between',
                padding: '11px 16px',
                cursor: 'pointer',
                transition: 'background-color 0.15s ease',
              }}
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

                <span style={{ fontSize: 14, fontWeight: 500, color: 'var(--md-on-surface, var(--text-main))' }}>
                  {t(cfg.labelKey)}
                </span>
              </div>

              <div style={{ fontSize: 13.5, fontWeight: 600, color: 'var(--accent-text, var(--accent-color, var(--text-main)))' }}>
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
              height: 42,
              borderRadius: 12,
              border: 'none',
              backgroundColor: selectedSize > 0 && !isClearing ? 'var(--accent-color, #7C3AED)' : 'var(--surface-container-strong, rgba(128, 128, 128, 0.14))',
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
                {folderInfo?.exists
                  ? (folderInfo.isDefault ? t('settings.reset_folder_default') : t('settings.custom_folder'))
                  : t('settings.media_folder_not_created')}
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
                    padding: '11px 16px',
                    transition: 'background-color 0.15s ease',
                  }}
                  onMouseEnter={(e) => (e.currentTarget.style.backgroundColor = 'var(--surface-hover, rgba(128, 128, 128, 0.06))')}
                  onMouseLeave={(e) => (e.currentTarget.style.backgroundColor = 'transparent')}
                >
                  <div style={{ display: 'flex', alignItems: 'center', gap: 12, minWidth: 0, flex: 1 }}>
                    <div style={{ width: 40, height: 40, borderRadius: '50%', overflow: 'hidden', flexShrink: 0 }}>
                      {renderChatRowAvatar(item)}
                    </div>

                    <div style={{ minWidth: 0, flex: 1 }}>
                      <div style={{ fontSize: 14, fontWeight: 600, color: 'var(--md-on-surface, var(--text-main))', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>
                        {item.chatName}
                      </div>
                      <div style={{ fontSize: 12, color: MD3.onSurfaceVar, marginTop: 2 }}>
                        {formatFilesCount(item.count)}
                      </div>
                    </div>
                  </div>

                  <div style={{ display: 'flex', alignItems: 'center', gap: 12, flexShrink: 0 }}>
                    <span style={{ fontSize: 13.5, fontWeight: 600, color: 'var(--md-on-surface, var(--text-main))' }}>
                      {formatBytes(item.size)}
                    </span>
                    <button
                      type="button"
                      onClick={() => handleClearChatCache(item)}
                      disabled={clearingChatId === item.chatId || isClearing}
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
                    padding: '11px 16px',
                    transition: 'background-color 0.15s ease',
                  }}
                  onMouseEnter={(e) => (e.currentTarget.style.backgroundColor = 'var(--surface-hover, rgba(128, 128, 128, 0.06))')}
                  onMouseLeave={(e) => (e.currentTarget.style.backgroundColor = 'transparent')}
                >
                  <div style={{ display: 'flex', alignItems: 'center', gap: 12, minWidth: 0, flex: 1 }}>
                    <div
                      style={{
                        width: 40,
                        height: 40,
                        borderRadius: '50%',
                        backgroundColor: 'var(--surface-container-strong, rgba(128, 128, 128, 0.16))',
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
                        {formatFilesCount(orphanStats.count)}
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
                      disabled={clearingChatId === 'orphan' || isClearing}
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

      <div style={{ marginBottom: 16 }}>
        <div
          style={{
            backgroundColor: MD3.surface,
            borderRadius: 16,
            margin: '0 10px',
            padding: '4px 0 8px',
          }}
        >
          <div
            style={{
              fontSize: 13,
              fontWeight: 600,
              color: 'var(--accent-text, var(--accent-color, #4EA8FF))',
              padding: '12px 16px 4px',
            }}
          >
            {t('settings.limits_section_title')}
          </div>

          <TelegramLimitSlider
            value={cacheSizeLimit}
            onChangeCommitted={onCacheSizeLimitChange}
            min={100 * 1024 * 1024}
            max={10 * 1024 * 1024 * 1024}
            step={100 * 1024 * 1024}
            label={t('settings.total_cache_limit')}
            formatValue={(v) => totalDisplay(v / (1024 * 1024))}
          />

          <TelegramLimitSlider
            value={mediaCacheLimit}
            onChangeCommitted={onMediaCacheLimitChange}
            min={100 * 1024 * 1024}
            max={8 * 1024 * 1024 * 1024}
            step={100 * 1024 * 1024}
            label={t('settings.media_cache_limit')}
            formatValue={(v) => mediaDisplay(v / (1024 * 1024))}
          />

          <TelegramLimitSlider
            value={cacheCleanupAge}
            onChangeCommitted={onCacheCleanupAgeChange}
            min={0}
            max={90 * 24 * 60 * 60 * 1000}
            step={7 * 24 * 60 * 60 * 1000}
            label={t('settings.cache_cleanup_age')}
            formatValue={(v) => ageDisplay(v)}
          />
        </div>

        <div style={{ padding: '8px 20px 0', fontSize: 12, color: 'var(--text-dim, var(--md-on-surface-var))', lineHeight: 1.45 }}>
          {t('settings.limits_section_desc')}
        </div>
      </div>

      <div style={{ marginBottom: 12 }}>
        <div
          style={{
            backgroundColor: MD3.surface,
            borderRadius: 16,
            margin: '0 10px',
            padding: '4px 0 6px',
            overflow: 'hidden',
          }}
        >
          <div
            style={{
              fontSize: 13,
              fontWeight: 600,
              color: 'var(--accent-text, var(--accent-color, #4EA8FF))',
              padding: '12px 16px 2px',
            }}
          >
            {t('settings.auto_load_section_title', 'Автозагрузка медиа')}
          </div>

          <div
            onClick={onAutoLoadMediaChange}
            style={{
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'space-between',
              padding: '10px 16px 12px',
              gap: 12,
              cursor: 'pointer',
            }}
          >
            <div style={{ flex: 1, minWidth: 0 }}>
              <div style={{ fontSize: 14, fontWeight: 500, color: MD3.onSurface }}>
                {t('settings.auto_load_media')}
              </div>
              <div style={{ fontSize: 12, color: MD3.onSurfaceVar, marginTop: 2, lineHeight: 1.35 }}>
                {t('settings.auto_load_media_desc')}
              </div>
            </div>
            <M3Switch checked={autoLoadMedia} onChange={onAutoLoadMediaChange} />
          </div>

          {autoLoadMedia && (
            <div style={{ borderTop: '1px solid var(--border-color, rgba(128, 128, 128, 0.1))' }}>
              {[
                {
                  key: 'photos',
                  label: t('settings.auto_load_photos'),
                  checked: autoLoadPhotos,
                  toggle: () => setAutoLoadPhotos(!autoLoadPhotos),
                  val: autoLoadMaxPhotoSizeMb,
                  min: 1,
                  max: 30,
                  step: 1,
                  setVal: setAutoLoadMaxPhotoSizeMb,
                },
                {
                  key: 'videos',
                  label: t('settings.auto_load_videos'),
                  checked: autoLoadVideos,
                  toggle: () => setAutoLoadVideos(!autoLoadVideos),
                  val: autoLoadMaxVideoSizeMb,
                  min: 5,
                  max: 100,
                  step: 5,
                  setVal: setAutoLoadMaxVideoSizeMb,
                },
                {
                  key: 'audio',
                  label: t('settings.auto_load_audio'),
                  checked: autoLoadAudio,
                  toggle: () => setAutoLoadAudio(!autoLoadAudio),
                  val: autoLoadMaxAudioSizeMb,
                  min: 1,
                  max: 50,
                  step: 1,
                  setVal: setAutoLoadMaxAudioSizeMb,
                },
                {
                  key: 'files',
                  label: t('settings.auto_load_files'),
                  checked: autoLoadFiles,
                  toggle: () => setAutoLoadFiles(!autoLoadFiles),
                  val: autoLoadMaxFileSizeMb,
                  min: 1,
                  max: 100,
                  step: 5,
                  setVal: setAutoLoadMaxFileSizeMb,
                },
              ].map((row, idx) => (
                <div
                  key={row.key}
                  style={{
                    borderTop: idx > 0 ? '1px solid var(--border-color, rgba(128, 128, 128, 0.08))' : 'none',
                  }}
                >
                  <div
                    onClick={row.toggle}
                    style={{
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'space-between',
                      padding: '11px 16px',
                      cursor: 'pointer',
                    }}
                  >
                    <div style={{ display: 'flex', flexDirection: 'column', gap: 1 }}>
                      <span style={{ fontSize: 14, fontWeight: 500, color: MD3.onSurface }}>
                        {row.label}
                      </span>
                      {row.checked && (
                        <span style={{ fontSize: 12, color: MD3.onSurfaceVar }}>
                          {t('settings.auto_load_up_to', { size: row.val })}
                        </span>
                      )}
                    </div>
                    <M3Switch checked={row.checked} onChange={row.toggle} />
                  </div>
                  {row.checked && (
                    <TelegramLimitSlider
                      compact
                      label={row.label}
                      value={row.val}
                      min={row.min}
                      max={row.max}
                      step={row.step}
                      formatValue={(v) => t('settings.auto_load_up_to', { size: v })}
                      onChange={row.setVal}
                    />
                  )}
                </div>
              ))}
            </div>
          )}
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
              backgroundColor: 'var(--tg-menu-bg, rgba(35, 36, 40, 0.9))',
              backdropFilter: 'var(--tg-menu-backdrop-filter, blur(24px))',
              WebkitBackdropFilter: 'var(--tg-menu-backdrop-filter, blur(24px))',
              color: 'var(--text-main, #ffffff)',
              padding: '10px 20px',
              borderRadius: 20,
              fontSize: 13,
              fontWeight: 500,
              boxShadow: 'var(--tg-menu-shadow, 0 8px 24px rgba(0, 0, 0, 0.4))',
              zIndex: 9999,
            }}
          >
            {feedbackToast}
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
});
