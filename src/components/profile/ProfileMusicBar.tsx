import React, { useEffect, useId, useMemo, useState } from 'react';
import { ChevronRight, ListMusic, Music, Pause, Play, Plus } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { useAudioStore, type Track } from '../../store/useAudioStore';
import { useChatStore } from '../../store/useChatStore';
import { resolveThemeMode } from '../../theme';
import type { ProfileMusic, ProfileMusicTrack } from '../../store/chat/types';
import { hasActiveSelection } from '../../utils/clipboardToast';
import {
  extractCoverThemeColor,
  normalizeProfilePlaylist,
  type CoverThemePalette,
} from '../../utils/profileMusic';
import { AudioPlaylistModal } from './AudioPlaylistModal';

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
  const play = useAudioStore((s) => s.play);
  const pause = useAudioStore((s) => s.pause);
  const setQueue = useAudioStore((s) => s.setQueue);

  const tracks = useMemo(() => normalizeProfilePlaylist(music), [music]);
  const [selectedIndex, setSelectedIndex] = useState(0);
  const [playlistModalOpen, setPlaylistModalOpen] = useState(false);

  useEffect(() => {
    if (selectedIndex >= tracks.length) {
      setSelectedIndex(0);
    }
  }, [tracks.length, selectedIndex]);

  const activeTrackIdx = useMemo(() => {
    if (tracks.length === 0) return -1;
    const playingIdx = tracks.findIndex(
      (tr, idx) => currentTrack?.id === toStoreTrack(tr, idx, chatId).id || currentTrack?.url === tr.url
    );
    return playingIdx >= 0 ? playingIdx : Math.min(selectedIndex, tracks.length - 1);
  }, [tracks, currentTrack?.id, currentTrack?.url, chatId, selectedIndex]);

  const currentTheme = useChatStore((s) => s.currentTheme);
  const isLightTheme = resolveThemeMode(currentTheme) === 'light';
  const activeTrack = activeTrackIdx >= 0 ? tracks[activeTrackIdx] : null;
  const [coverTheme, setCoverTheme] = useState<CoverThemePalette | null>(null);

  useEffect(() => {
    let cancelled = false;
    if (!activeTrack?.cover) {
      setCoverTheme(null);
      return;
    }
    extractCoverThemeColor(activeTrack.cover, isLightTheme).then((res) => {
      if (!cancelled) setCoverTheme(res);
    });
    return () => {
      cancelled = true;
    };
  }, [activeTrack?.cover, isLightTheme]);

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
  const hasCover = Boolean(activeTrack.cover);
  const cardBg = hasCover
    ? (coverTheme?.bg || (isLightTheme ? 'rgb(236, 238, 242)' : 'rgb(58, 48, 56)'))
    : 'var(--md-surface, var(--surface-container-soft, rgba(128, 128, 128, 0.14)))';
  const patternColor = hasCover
    ? (coverTheme?.patternColor || (isLightTheme ? 'rgba(0, 0, 0, 0.08)' : 'rgba(255, 255, 255, 0.16)'))
    : 'var(--accent-color, #8774E1)';
  const patternOpacity = hasCover ? 0.95 : 0.22;
  const titleColor = hasCover
    ? (coverTheme?.titleColor || (isLightTheme ? '#111827' : '#ffffff'))
    : 'var(--text-main, #ffffff)';
  const artistColor = hasCover
    ? (coverTheme?.subColor || (isLightTheme ? 'rgba(17, 24, 39, 0.65)' : 'rgba(255, 255, 255, 0.72)'))
    : 'var(--text-dim, #9e9ea6)';
  const pillBg = hasCover
    ? (coverTheme?.pillBg || (isLightTheme ? 'rgba(0, 0, 0, 0.08)' : 'rgba(255, 255, 255, 0.16)'))
    : 'color-mix(in srgb, var(--text-main, #ffffff) 9%, transparent)';
  const controlColor = hasCover
    ? (coverTheme?.titleColor || (isLightTheme ? '#111827' : '#ffffff'))
    : 'var(--accent-text, var(--accent-color, #8774E1))';
  const artistText = activeTrack.artist?.trim() || t('profile.unknown_artist', 'Неизвестен');

  const modalTitle = canEdit
    ? t('profile.my_playlist', 'Мой плейлист')
    : ownerName
      ? t('profile.playlist_of', { name: ownerName, defaultValue: `Плейлист ${ownerName}` })
      : t('profile.playlist', 'Плейлист');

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

      <AudioPlaylistModal
        isOpen={playlistModalOpen}
        onClose={() => setPlaylistModalOpen(false)}
        title={modalTitle}
        tracks={tracks}
        storeTracks={storeTracks}
        activeTrackIdx={activeTrackIdx}
        canEdit={canEdit}
        isUploading={isUploading}
        onSelectTrack={playTrackAtIndex}
        onPickMusic={onPickMusic}
        onRemoveMusic={onRemoveMusic}
        onSetPrimaryTrack={onSetPrimaryTrack}
      />
    </div>
  );
};
