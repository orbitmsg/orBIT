import React, { useEffect, useId, useMemo, useState } from 'react';
import { createPortal } from 'react-dom';
import { AnimatePresence, motion } from 'framer-motion';
import {
  ChevronRight,
  ListMusic,
  ListPlus,
  Music,
  Pause,
  Play,
  Plus,
  Repeat,
  Repeat1,
  Shuffle,
  SkipBack,
  SkipForward,
  Star,
  Trash2,
  X,
} from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { useAudioStore, type Track } from '../../store/useAudioStore';
import { useToastStore } from '../../store/useToastStore';
import type { ProfileMusic, ProfileMusicTrack } from '../../store/chat/types';
import { hasActiveSelection } from '../../utils/clipboardToast';
import {
  addTrackToMyProfilePlaylist,
  extractCoverThemeColor,
  normalizeProfilePlaylist,
  type CoverThemePalette,
} from '../../utils/profileMusic';

interface ProfileMusicBarProps {
  music?: ProfileMusic | null;
  chatId: string;
  ownerName?: string;
  canEdit?: boolean;
  isUploading?: boolean;
  onPickMusic?: () => void;
  onRemoveMusic?: (index?: number) => void;
  onSetPrimaryTrack?: (index: number) => void;
  variant?: 'modal' | 'panel' | 'screen';
}

const formatDuration = (sec?: number): string => {
  if (!sec || !Number.isFinite(sec) || sec <= 0) return '0:00';
  const total = Math.floor(sec);
  const mins = Math.floor(total / 60);
  const secs = total % 60;
  return `${mins}:${secs.toString().padStart(2, '0')}`;
};

const toStoreTrack = (t: ProfileMusicTrack, idx: number, chatId: string): Track => ({
  id: t.id || `profile_music_${chatId}_${idx}_${t.url}`,
  chatId,
  title: t.title || 'Music',
  artist: t.artist || '',
  duration: t.duration || 0,
  cover: t.cover || null,
  url: t.url,
  sharedSecret: t.key || '',
  mediaType: 'audio',
  message: t.mime ? ({ mime: t.mime, mediaName: t.title } as any) : undefined,
});

const OrbitaWatermarkPattern: React.FC<{ color: string; opacity?: number }> = ({ color, opacity = 0.24 }) => {
  const uid = useId().replace(/:/g, '');
  const patternId = `orbita-music-pat-${uid}`;
  const maskId = `orbita-music-mask-${uid}`;

  return (
    <svg
      aria-hidden="true"
      width="100%"
      height="100%"
      style={{
        position: 'absolute',
        inset: 0,
        pointerEvents: 'none',
        userSelect: 'none',
      }}
    >
      <defs>
        <pattern
          id={patternId}
          width="42"
          height="42"
          patternUnits="userSpaceOnUse"
          patternTransform="rotate(-18)"
        >
          <g transform="translate(8, 8) scale(0.026)" fill={color} opacity={opacity}>
            <path d="M 678.5 239.0 A 340 340 0 1 0 816.0 376.5 L 780.7 411.8 A 290 290 0 1 1 643.2 274.3 Z" />
            <path d="M 603.7 313.8 A 240 240 0 1 0 741.2 451.3 L 705.2 487.3 A 190 190 0 1 1 567.7 349.8 Z" />
            <rect x="605" y="355" width="85" height="85" />
            <rect x="690" y="270" width="85" height="85" />
            <rect x="775" y="185" width="85" height="85" />
          </g>
        </pattern>
        <linearGradient id={maskId} x1="0%" y1="0%" x2="100%" y2="0%">
          <stop offset="0%" stopColor="#000000" stopOpacity="0" />
          <stop offset="32%" stopColor="#ffffff" stopOpacity="0.22" />
          <stop offset="72%" stopColor="#ffffff" stopOpacity="0.88" />
          <stop offset="100%" stopColor="#ffffff" stopOpacity="1" />
        </linearGradient>
        <mask id={`${maskId}-m`}>
          <rect width="100%" height="100%" fill={`url(#${maskId})`} />
        </mask>
      </defs>
      <rect width="100%" height="100%" fill={`url(#${patternId})`} mask={`url(#${maskId}-m)`} />
    </svg>
  );
};

export const ProfileMusicBar: React.FC<ProfileMusicBarProps> = ({
  music,
  chatId,
  ownerName,
  canEdit = false,
  isUploading = false,
  onPickMusic,
  onRemoveMusic,
  onSetPrimaryTrack,
  variant = 'modal',
}) => {
  const { t } = useTranslation();
  const currentTrack = useAudioStore((s) => s.currentTrack);
  const isPlaying = useAudioStore((s) => s.isPlaying);
  const currentTime = useAudioStore((s) => s.currentTime);
  const storeDuration = useAudioStore((s) => s.duration);
  const repeat = useAudioStore((s) => s.repeat);
  const shuffle = useAudioStore((s) => s.shuffle);
  const play = useAudioStore((s) => s.play);
  const pause = useAudioStore((s) => s.pause);
  const seek = useAudioStore((s) => s.seek);
  const setSeeking = useAudioStore((s) => s.setSeeking);
  const setQueue = useAudioStore((s) => s.setQueue);
  const next = useAudioStore((s) => s.next);
  const previous = useAudioStore((s) => s.previous);
  const toggleRepeat = useAudioStore((s) => s.toggleRepeat);
  const toggleShuffle = useAudioStore((s) => s.toggleShuffle);

  const tracks = useMemo(() => normalizeProfilePlaylist(music), [music]);
  const [selectedIndex, setSelectedIndex] = useState(0);
  const [playlistModalOpen, setPlaylistModalOpen] = useState(false);
  const [isAddingToProfile, setIsAddingToProfile] = useState(false);

  useEffect(() => {
    if (selectedIndex >= tracks.length) {
      setSelectedIndex(0);
    }
  }, [tracks.length, selectedIndex]);

  useEffect(() => {
    if (!playlistModalOpen) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setPlaylistModalOpen(false);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [playlistModalOpen]);

  const activeTrackIdx = useMemo(() => {
    if (tracks.length === 0) return -1;
    const playingIdx = tracks.findIndex(
      (tr, idx) => currentTrack?.id === toStoreTrack(tr, idx, chatId).id || currentTrack?.url === tr.url
    );
    return playingIdx >= 0 ? playingIdx : Math.min(selectedIndex, tracks.length - 1);
  }, [tracks, currentTrack?.id, currentTrack?.url, chatId, selectedIndex]);

  const activeTrack = activeTrackIdx >= 0 ? tracks[activeTrackIdx] : null;
  const [coverTheme, setCoverTheme] = useState<CoverThemePalette | null>(null);

  useEffect(() => {
    let cancelled = false;
    if (!activeTrack?.cover) {
      setCoverTheme(null);
      return;
    }
    extractCoverThemeColor(activeTrack.cover).then((res) => {
      if (!cancelled) setCoverTheme(res);
    });
    return () => {
      cancelled = true;
    };
  }, [activeTrack?.cover]);

  if (tracks.length === 0 && !canEdit) return null;

  const storeTracks = tracks.map((tr, idx) => toStoreTrack(tr, idx, chatId));

  const playTrackAtIndex = (idx: number, e?: React.MouseEvent) => {
    if (e) e.stopPropagation();
    if (hasActiveSelection()) return;
    const target = storeTracks[idx];
    if (!target || !target.url) return;
    setSelectedIndex(idx);
    const isTargetCurrent = currentTrack?.id === target.id;
    if (isTargetCurrent && isPlaying) {
      pause();
      return;
    }
    if (storeTracks.length > 0) {
      setQueue(storeTracks);
    }
    play(target);
  };

  const handleModalPrevNext = (direction: 'prev' | 'next') => {
    if (storeTracks.length === 0) return;
    const isPlayingThisPlaylist = Boolean(
      currentTrack && storeTracks.some((st) => st.id === currentTrack.id || st.url === currentTrack.url)
    );
    if (!isPlayingThisPlaylist) {
      const targetIdx = direction === 'next'
        ? (activeTrackIdx + 1) % storeTracks.length
        : (activeTrackIdx - 1 + storeTracks.length) % storeTracks.length;
      setQueue(storeTracks);
      setSelectedIndex(targetIdx);
      play(storeTracks[targetIdx]);
      return;
    }
    setQueue(storeTracks);
    if (direction === 'next') next();
    else previous();
  };

  const handleAddTrackToOwnProfile = async (tr: ProfileMusicTrack) => {
    if (!tr?.url || isAddingToProfile) return;
    setIsAddingToProfile(true);
    try {
      await addTrackToMyProfilePlaylist({
        ...tr,
        id: undefined,
      });
      useToastStore.getState().showToast(
        t('profile.added_to_playlist', 'Трек добавлен в плейлист профиля'),
        'text'
      );
    } finally {
      setIsAddingToProfile(false);
    }
  };

  const wrapperStyle: React.CSSProperties = {
    width: variant === 'panel' ? '100%' : 'calc(100% - 20px)',
    margin: variant === 'panel' ? '0' : '0 10px 10px 10px',
    boxSizing: 'border-box',
  };

  if (!activeTrack && canEdit) {
    return (
      <div style={wrapperStyle}>
        <button
          type="button"
          onClick={onPickMusic}
          disabled={isUploading}
          aria-label={t('profile.add_music', 'Добавить музыку в профиль')}
          className="relative overflow-hidden transition-transform active:scale-[0.99]"
          style={{
            width: '100%',
            minHeight: '56px',
            borderRadius: '18px',
            border: 'none',
            backgroundColor: 'var(--md-surface, var(--surface-container-soft, rgba(128, 128, 128, 0.12)))',
            color: 'var(--accent-text, var(--accent-color, #8774E1))',
            display: 'flex',
            alignItems: 'center',
            gap: '12px',
            padding: '8px 14px',
            cursor: isUploading ? 'wait' : 'pointer',
            textAlign: 'left',
          }}
        >
          <OrbitaWatermarkPattern color="var(--accent-color, #8774E1)" opacity={0.22} />
          <div
            className="relative z-[1] flex items-center justify-center shrink-0"
            style={{
              width: '40px',
              height: '40px',
              borderRadius: '12px',
              backgroundColor: 'color-mix(in srgb, var(--accent-color, #8774E1) 16%, transparent)',
              color: 'var(--accent-text, var(--accent-color, #8774E1))',
            }}
          >
            <Plus size={20} strokeWidth={2.2} />
          </div>
          <div className="relative z-[1] flex flex-col min-w-0 flex-1">
            <span className="truncate text-[14px] font-semibold">
              {isUploading
                ? t('profile.music_uploading', 'Загрузка трека...')
                : t('profile.add_music', 'Добавить музыку в профиль')}
            </span>
            <span className="truncate text-[12px]" style={{ color: 'var(--text-dim, #9e9ea6)' }}>
              {t('profile.add_music_hint', 'Соберите свой плейлист')}
            </span>
          </div>
        </button>
      </div>
    );
  }

  if (!activeTrack) return null;

  const activeStoreTrack = storeTracks[activeTrackIdx];
  const isCurrentPlaying = Boolean(activeStoreTrack && currentTrack?.id === activeStoreTrack.id && isPlaying);
  const isThisTrackLoaded = Boolean(
    activeStoreTrack && (currentTrack?.id === activeStoreTrack.id || currentTrack?.url === activeStoreTrack.url)
  );
  const modalTime = isThisTrackLoaded ? currentTime : 0;
  const modalDuration = (isThisTrackLoaded && storeDuration > 0 ? storeDuration : activeTrack.duration) || 0;
  const progressPercent = modalDuration > 0 ? Math.min(100, Math.max(0, (modalTime / modalDuration) * 100)) : 0;

  const hasCover = Boolean(activeTrack.cover);
  const cardBg = hasCover
    ? (coverTheme?.bg || 'rgb(58, 48, 56)')
    : 'var(--md-surface, var(--surface-container-soft, rgba(128, 128, 128, 0.14)))';
  const patternColor = hasCover
    ? (coverTheme?.patternColor || 'rgba(255, 255, 255, 0.16)')
    : 'var(--accent-color, #8774E1)';
  const patternOpacity = hasCover ? 0.95 : 0.22;
  const titleColor = hasCover ? '#ffffff' : 'var(--text-main, #ffffff)';
  const artistColor = hasCover ? 'rgba(255, 255, 255, 0.72)' : 'var(--text-dim, #9e9ea6)';
  const pillBg = hasCover
    ? (coverTheme?.pillBg || 'rgba(255, 255, 255, 0.16)')
    : 'color-mix(in srgb, var(--text-main, #ffffff) 9%, transparent)';
  const controlColor = hasCover ? '#ffffff' : 'var(--accent-text, var(--accent-color, #8774E1))';
  const artistText = activeTrack.artist?.trim() || t('profile.unknown_artist', 'Неизвестен');

  const modalTitle = canEdit
    ? t('profile.my_playlist', 'Мой плейлист')
    : ownerName
      ? t('profile.playlist_of', { name: ownerName, defaultValue: `Плейлист ${ownerName}` })
      : t('profile.playlist', 'Плейлист');

  const playlistModal = typeof document !== 'undefined' ? createPortal(
    <AnimatePresence>
      {playlistModalOpen && (
        <motion.div
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          transition={{ duration: 0.16 }}
          onClick={() => setPlaylistModalOpen(false)}
          style={{
            position: 'fixed',
            inset: 0,
            zIndex: 100020,
            backgroundColor: 'rgba(0, 0, 0, 0.56)',
            backdropFilter: 'blur(4px)',
            WebkitBackdropFilter: 'blur(4px)',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            padding: '16px',
            boxSizing: 'border-box',
          }}
        >
          <motion.div
            initial={{ opacity: 0, scale: 0.95, y: 8 }}
            animate={{ opacity: 1, scale: 1, y: 0 }}
            exit={{ opacity: 0, scale: 0.95, y: 8 }}
            transition={{ duration: 0.18, ease: [0.22, 1, 0.36, 1] }}
            onClick={(e) => e.stopPropagation()}
            role="dialog"
            aria-modal="true"
            aria-label={modalTitle}
            style={{
              width: '100%',
              maxWidth: '400px',
              maxHeight: 'min(640px, calc(100vh - 40px))',
              borderRadius: '20px',
              backgroundColor: 'var(--settings-bg, var(--bg-secondary, #212121))',
              boxShadow: '0 24px 64px rgba(0, 0, 0, 0.55)',
              display: 'flex',
              flexDirection: 'column',
              overflow: 'hidden',
              color: 'var(--text-main, #ffffff)',
            }}
          >
            <div
              style={{
                display: 'flex',
                alignItems: 'center',
                gap: '10px',
                padding: '12px 14px',
                flexShrink: 0,
              }}
            >
              <button
                type="button"
                onClick={() => setPlaylistModalOpen(false)}
                aria-label={t('common.close', 'Закрыть')}
                className="tg-btn-icon w-8 h-8 flex items-center justify-center rounded-full"
                style={{
                  background: 'transparent',
                  border: 'none',
                  color: 'var(--text-dim, #aaaaaa)',
                  cursor: 'pointer',
                }}
              >
                <X size={20} />
              </button>
              <div className="flex-1 min-w-0 text-center font-semibold text-[16px] truncate">
                {modalTitle}
              </div>
              <div style={{ width: '32px', display: 'flex', justifyContent: 'flex-end' }}>
                {canEdit && onPickMusic && (
                  <button
                    type="button"
                    onClick={onPickMusic}
                    disabled={isUploading}
                    aria-label={t('profile.add_track', 'Добавить трек')}
                    className="tg-btn-icon w-8 h-8 flex items-center justify-center rounded-full"
                    style={{
                      background: 'color-mix(in srgb, var(--accent-color, #8774E1) 14%, transparent)',
                      border: 'none',
                      color: 'var(--accent-text, var(--accent-color, #8774E1))',
                      cursor: isUploading ? 'wait' : 'pointer',
                    }}
                  >
                    <Plus size={18} />
                  </button>
                )}
              </div>
            </div>

            <div
              className="chat-list-scrollbar"
              style={{
                flex: '1 1 auto',
                minHeight: 0,
                overflowY: 'auto',
                padding: '4px 10px 8px',
                display: 'flex',
                flexDirection: 'column',
                gap: '2px',
              }}
            >
              {tracks.length === 0 ? (
                <div
                  className="py-10 text-center text-[13.5px]"
                  style={{ color: 'var(--text-dim, #949ba4)' }}
                >
                  {t('profile.empty_playlist', 'В плейлисте пока нет треков')}
                </div>
              ) : (
                tracks.map((tr, idx) => {
                  const stTrack = storeTracks[idx];
                  const isRowPlaying = Boolean(currentTrack?.id === stTrack.id && isPlaying);
                  const isRowActive = idx === activeTrackIdx;
                  const dur = tr.duration && tr.duration > 0 ? formatDuration(tr.duration) : '';
                  const subArtist = tr.artist?.trim() || t('profile.unknown_artist', 'Неизвестен');
                  const subMeta = dur ? `${dur} • ${subArtist}` : subArtist;
                  return (
                    <div
                      key={stTrack.id}
                      onClick={(e) => playTrackAtIndex(idx, e)}
                      role="button"
                      tabIndex={0}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter' || e.key === ' ') {
                          e.preventDefault();
                          playTrackAtIndex(idx);
                        }
                      }}
                      aria-label={`${tr.title} — ${subArtist}`}
                      className="flex items-center gap-3 px-2.5 py-2 rounded-[14px] transition-colors cursor-pointer"
                      style={{
                        backgroundColor: isRowActive
                          ? 'color-mix(in srgb, var(--accent-color, #8774E1) 14%, transparent)'
                          : 'transparent',
                      }}
                    >
                      <div
                        className="relative shrink-0 overflow-hidden flex items-center justify-center rounded-full"
                        style={{
                          width: '42px',
                          height: '42px',
                          backgroundColor: isRowActive
                            ? 'var(--accent-color, #8774E1)'
                            : 'color-mix(in srgb, var(--accent-color, #8774E1) 20%, transparent)',
                        }}
                      >
                        {tr.cover && (
                          <img
                            src={tr.cover}
                            alt=""
                            className="w-full h-full object-cover"
                            draggable={false}
                          />
                        )}
                        <div
                          className="absolute inset-0 flex items-center justify-center"
                          style={{
                            backgroundColor: tr.cover
                              ? (isRowPlaying || isRowActive ? 'rgba(0, 0, 0, 0.45)' : 'rgba(0, 0, 0, 0.28)')
                              : 'transparent',
                            color: '#ffffff',
                          }}
                        >
                          {isRowPlaying ? (
                            <Pause size={17} fill="currentColor" />
                          ) : (
                            <Play size={17} fill="currentColor" style={{ marginLeft: '2px' }} />
                          )}
                        </div>
                      </div>

                      <div className="flex flex-col min-w-0 flex-1">
                        <span
                          className="truncate text-[14px] font-semibold leading-tight"
                          style={{
                            color: isRowActive
                              ? 'var(--accent-text, var(--accent-color, #8774E1))'
                              : 'var(--text-main, #ffffff)',
                          }}
                        >
                          {tr.title}
                        </span>
                        <span
                          className="truncate text-[12.5px] leading-tight mt-0.5"
                          style={{ color: 'var(--text-dim, #9e9ea6)' }}
                        >
                          {subMeta}
                        </span>
                      </div>

                      {canEdit && (
                        <div
                          className="flex items-center gap-0.5 shrink-0"
                          onClick={(e) => e.stopPropagation()}
                        >
                          {idx > 0 && onSetPrimaryTrack && (
                            <button
                              type="button"
                              onClick={() => onSetPrimaryTrack(idx)}
                              aria-label={t('profile.pin_track', 'Закрепить первым')}
                              className="tg-btn-icon w-7 h-7 flex items-center justify-center rounded-full text-[var(--text-dim)] hover:text-[var(--accent-color)]"
                              style={{ background: 'transparent', border: 'none', padding: 0, cursor: 'pointer' }}
                            >
                              <Star size={14} />
                            </button>
                          )}
                          {onRemoveMusic && (
                            <button
                              type="button"
                              onClick={() => onRemoveMusic(idx)}
                              aria-label={t('profile.remove_music', 'Удалить музыку')}
                              className="tg-btn-icon w-7 h-7 flex items-center justify-center rounded-full text-[var(--text-dim)] hover:text-[#ef4444]"
                              style={{ background: 'transparent', border: 'none', padding: 0, cursor: 'pointer' }}
                            >
                              <Trash2 size={14} />
                            </button>
                          )}
                        </div>
                      )}
                    </div>
                  );
                })
              )}
            </div>

            <div
              style={{
                padding: '10px 12px 12px',
                display: 'flex',
                flexDirection: 'column',
                gap: '10px',
                flexShrink: 0,
              }}
            >
              <div
                style={{
                  borderRadius: '16px',
                  backgroundColor: 'var(--surface-container-soft, rgba(255, 255, 255, 0.05))',
                  padding: '12px',
                  display: 'flex',
                  flexDirection: 'column',
                  gap: '10px',
                }}
              >
                <div className="flex items-center gap-3 min-w-0">
                  <div
                    className="shrink-0 overflow-hidden flex items-center justify-center"
                    style={{
                      width: '44px',
                      height: '44px',
                      borderRadius: '12px',
                      backgroundColor: 'var(--accent-color, #8774E1)',
                      color: '#ffffff',
                    }}
                  >
                    {activeTrack.cover ? (
                      <img src={activeTrack.cover} alt="" className="w-full h-full object-cover" draggable={false} />
                    ) : (
                      <Music size={20} />
                    )}
                  </div>
                  <div className="flex flex-col min-w-0 flex-1">
                    <span className="truncate text-[14px] font-semibold text-[var(--text-main)]">
                      {activeTrack.title}
                    </span>
                    <span className="truncate text-[12px]" style={{ color: 'var(--text-dim, #9e9ea6)' }}>
                      {artistText}
                    </span>
                  </div>
                </div>

                <div className="flex flex-col gap-1">
                  <input
                    type="range"
                    min={0}
                    max={modalDuration || 1}
                    step={0.1}
                    value={Math.min(modalTime, modalDuration || 1)}
                    aria-label={t('audio.seek', 'Перемотка')}
                    onPointerDown={() => {
                      if (!isThisTrackLoaded) {
                        setQueue(storeTracks);
                        play(activeStoreTrack);
                      }
                      setSeeking(true);
                    }}
                    onPointerUp={() => setSeeking(false)}
                    onMouseUp={() => setSeeking(false)}
                    onTouchEnd={() => setSeeking(false)}
                    onChange={(e) => {
                      const val = Number(e.target.value);
                      if (!isThisTrackLoaded) {
                        setQueue(storeTracks);
                        play(activeStoreTrack);
                      }
                      seek(val);
                    }}
                    style={{
                      width: '100%',
                      height: '4px',
                      borderRadius: '9999px',
                      accentColor: 'var(--accent-color, #8774E1)',
                      cursor: 'pointer',
                      background: `linear-gradient(to right, var(--accent-color, #8774E1) ${progressPercent}%, rgba(255,255,255,0.16) ${progressPercent}%)`,
                    }}
                  />
                  <div
                    className="flex items-center justify-between text-[11px] tabular-nums"
                    style={{ color: 'var(--text-dim, #9e9ea6)' }}
                  >
                    <span>{formatDuration(modalTime)}</span>
                    <span>{formatDuration(modalDuration)}</span>
                  </div>
                </div>

                <div className="flex items-center justify-between px-2">
                  <button
                    type="button"
                    onClick={toggleShuffle}
                    aria-label={t('audio.shuffle', 'Перемешать')}
                    className="tg-btn-icon w-8 h-8 flex items-center justify-center rounded-full"
                    style={{
                      background: 'transparent',
                      border: 'none',
                      color: shuffle ? 'var(--accent-text, var(--accent-color, #8774E1))' : 'var(--text-dim, #9e9ea6)',
                      cursor: 'pointer',
                    }}
                  >
                    <Shuffle size={17} />
                  </button>

                  <div className="flex items-center gap-3">
                    <button
                      type="button"
                      onClick={() => handleModalPrevNext('prev')}
                      aria-label={t('audio.previous', 'Предыдущий трек')}
                      className="tg-btn-icon w-9 h-9 flex items-center justify-center rounded-full"
                      style={{
                        background: 'transparent',
                        border: 'none',
                        color: 'var(--text-main, #ffffff)',
                        cursor: 'pointer',
                      }}
                    >
                      <SkipBack size={20} fill="currentColor" />
                    </button>
                    <button
                      type="button"
                      onClick={(e) => playTrackAtIndex(activeTrackIdx, e)}
                      aria-label={isCurrentPlaying ? t('audio.pause', 'Пауза') : t('audio.play', 'Воспроизвести')}
                      className="w-10 h-10 flex items-center justify-center rounded-full transition-transform active:scale-95"
                      style={{
                        backgroundColor: 'color-mix(in srgb, var(--accent-color, #8774E1) 18%, transparent)',
                        border: 'none',
                        color: 'var(--accent-text, var(--accent-color, #8774E1))',
                        cursor: 'pointer',
                      }}
                    >
                      {isCurrentPlaying ? (
                        <Pause size={20} fill="currentColor" />
                      ) : (
                        <Play size={20} fill="currentColor" style={{ marginLeft: '2px' }} />
                      )}
                    </button>
                    <button
                      type="button"
                      onClick={() => handleModalPrevNext('next')}
                      aria-label={t('audio.next', 'Следующий трек')}
                      className="tg-btn-icon w-9 h-9 flex items-center justify-center rounded-full"
                      style={{
                        background: 'transparent',
                        border: 'none',
                        color: 'var(--text-main, #ffffff)',
                        cursor: 'pointer',
                      }}
                    >
                      <SkipForward size={20} fill="currentColor" />
                    </button>
                  </div>

                  <button
                    type="button"
                    onClick={toggleRepeat}
                    aria-label={t('audio.repeat', 'Повтор')}
                    className="tg-btn-icon w-8 h-8 flex items-center justify-center rounded-full"
                    style={{
                      background: 'transparent',
                      border: 'none',
                      color: repeat !== 'none' ? 'var(--accent-text, var(--accent-color, #8774E1))' : 'var(--text-dim, #9e9ea6)',
                      cursor: 'pointer',
                    }}
                  >
                    {repeat === 'one' ? <Repeat1 size={17} /> : <Repeat size={17} />}
                  </button>
                </div>
              </div>

              {canEdit && onPickMusic ? (
                <button
                  type="button"
                  onClick={onPickMusic}
                  disabled={isUploading}
                  aria-label={t('profile.add_track', 'Добавить трек')}
                  className="w-full py-2.5 px-4 rounded-[14px] flex items-center justify-center gap-2 font-semibold text-[14px] transition-transform active:scale-[0.99]"
                  style={{
                    border: 'none',
                    backgroundColor: 'var(--accent-color, #8774E1)',
                    color: '#ffffff',
                    cursor: isUploading ? 'wait' : 'pointer',
                  }}
                >
                  <Plus size={18} />
                  <span>
                    {isUploading
                      ? t('profile.music_uploading', 'Загрузка трека...')
                      : t('profile.add_track', 'Добавить трек')}
                  </span>
                </button>
              ) : (
                <button
                  type="button"
                  onClick={() => handleAddTrackToOwnProfile(activeTrack)}
                  disabled={isAddingToProfile}
                  aria-label={t('profile.add_to_profile', 'Добавить в профиль')}
                  className="w-full py-2.5 px-4 rounded-[14px] flex items-center justify-center gap-2 font-semibold text-[14px] transition-transform active:scale-[0.99]"
                  style={{
                    border: 'none',
                    backgroundColor: 'var(--accent-color, #8774E1)',
                    color: '#ffffff',
                    cursor: isAddingToProfile ? 'wait' : 'pointer',
                  }}
                >
                  <ListPlus size={18} />
                  <span>{t('profile.add_to_profile', 'Добавить в профиль')}</span>
                </button>
              )}
            </div>
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>,
    document.body
  ) : null;

  return (
    <div style={wrapperStyle}>
      <div
        onClick={() => {
          if (hasActiveSelection()) return;
          setPlaylistModalOpen(true);
        }}
        role="button"
        tabIndex={0}
        onKeyDown={(e) => {
          if (e.key === 'Enter' || e.key === ' ') {
            e.preventDefault();
            setPlaylistModalOpen(true);
          }
        }}
        aria-label={`${activeTrack.title} — ${artistText}`}
        className="group relative overflow-hidden transition-all"
        style={{
          width: '100%',
          minHeight: '68px',
          borderRadius: '18px',
          backgroundColor: cardBg,
          display: 'flex',
          alignItems: 'center',
          gap: '12px',
          padding: '10px 12px',
          cursor: 'pointer',
          boxSizing: 'border-box',
        }}
      >
        <OrbitaWatermarkPattern color={patternColor} opacity={patternOpacity} />

        <div
          onClick={(e) => playTrackAtIndex(activeTrackIdx, e)}
          role="button"
          tabIndex={0}
          onKeyDown={(e) => {
            if (e.key === 'Enter' || e.key === ' ') {
              e.stopPropagation();
              e.preventDefault();
              playTrackAtIndex(activeTrackIdx);
            }
          }}
          aria-label={isCurrentPlaying ? t('audio.pause', 'Пауза') : t('audio.play', 'Воспроизвести')}
          className="relative z-[1] shrink-0 overflow-hidden flex items-center justify-center"
          style={{
            width: '48px',
            height: '48px',
            borderRadius: '12px',
            backgroundColor: hasCover
              ? 'rgba(0, 0, 0, 0.35)'
              : 'color-mix(in srgb, var(--accent-color, #8774E1) 16%, transparent)',
          }}
        >
          {activeTrack.cover ? (
            <img
              src={activeTrack.cover}
              alt=""
              className="w-full h-full object-cover"
              draggable={false}
            />
          ) : (
            <Music size={22} style={{ color: 'var(--accent-text, var(--accent-color, #8774E1))' }} />
          )}
          <div
            className={`absolute inset-0 flex items-center justify-center transition-opacity ${isCurrentPlaying ? 'opacity-100' : 'opacity-0 group-hover:opacity-100'}`}
            style={{
              backgroundColor: 'rgba(0, 0, 0, 0.42)',
              color: '#ffffff',
            }}
          >
            {isCurrentPlaying ? (
              <Pause size={18} fill="currentColor" strokeWidth={2} />
            ) : (
              <Play size={18} fill="currentColor" strokeWidth={2} style={{ marginLeft: '2px' }} />
            )}
          </div>
        </div>

        <div className="relative z-[1] flex flex-col min-w-0 flex-1 justify-center">
          <span
            className="truncate font-semibold select-text cursor-text"
            onClick={(e) => {
              if (hasActiveSelection()) e.stopPropagation();
            }}
            style={{
              fontSize: '15px',
              lineHeight: '1.25',
              color: titleColor,
            }}
          >
            {activeTrack.title}
          </span>
          <span
            className="truncate select-text cursor-text"
            onClick={(e) => {
              if (hasActiveSelection()) e.stopPropagation();
            }}
            style={{
              fontSize: '13px',
              lineHeight: '1.3',
              marginTop: '2px',
              color: artistColor,
            }}
          >
            {artistText}
          </span>
        </div>

        <div
          className="relative z-[1] flex items-center gap-1.5 shrink-0"
          onClick={(e) => e.stopPropagation()}
        >
          {canEdit && onPickMusic && (
            <button
              type="button"
              onClick={onPickMusic}
              disabled={isUploading}
              aria-label={t('profile.add_track', 'Добавить трек')}
              className="flex items-center justify-center transition-transform active:scale-95"
              style={{
                width: '28px',
                height: '28px',
                borderRadius: '9999px',
                border: 'none',
                backgroundColor: pillBg,
                color: controlColor,
                cursor: isUploading ? 'wait' : 'pointer',
              }}
            >
              <Plus size={15} />
            </button>
          )}
          <button
            type="button"
            onClick={() => setPlaylistModalOpen(true)}
            aria-label={t('profile.playlist', 'Плейлист')}
            className="flex items-center gap-1 px-2 transition-transform active:scale-95"
            style={{
              height: '28px',
              borderRadius: '9999px',
              border: 'none',
              backgroundColor: pillBg,
              color: controlColor,
              fontSize: '12px',
              fontWeight: 600,
              cursor: 'pointer',
            }}
          >
            {tracks.length > 1 ? (
              <>
                <ListMusic size={14} />
                <span>{tracks.length}</span>
              </>
            ) : (
              <ChevronRight size={15} />
            )}
          </button>
        </div>
      </div>

      {playlistModal}
    </div>
  );
};
