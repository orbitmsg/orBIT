import React, { memo, useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { AnimatePresence, motion } from 'framer-motion';
import {
  ArrowDownUp,
  ListMusic,
  MoreVertical,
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
  UserPlus,
  X,
} from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { useAudioStore, type Track } from '../../store/useAudioStore';
import { useAuthStore } from '../../store/useAuthStore';
import { useToastStore } from '../../store/useToastStore';
import type { ProfileMusicTrack } from '../../store/chat/types';
import {
  addTrackToMyProfilePlaylist,
  normalizeProfilePlaylist,
  removeTrackFromMyProfilePlaylist,
} from '../../utils/profileMusic';
import { PlaybackWaveRing } from '../audio/PlaybackWaveRing';
import './AudioPlaylistModal.css';

interface AudioPlaylistModalProps {
  isOpen: boolean;
  onClose: () => void;
  title: string;
  tracks: ProfileMusicTrack[];
  storeTracks: Track[];
  activeTrackIdx: number;
  canEdit: boolean;
  isUploading?: boolean;
  onSelectTrack: (idx: number, e?: React.MouseEvent) => void;
  onPickMusic?: () => void;
  onRemoveMusic?: (idx: number) => void;
  onSetPrimaryTrack?: (idx: number) => void;
}

const formatDuration = (sec?: number): string => {
  if (!sec || !Number.isFinite(sec) || sec <= 0) return '0:00';
  const total = Math.floor(sec);
  const mins = Math.floor(total / 60);
  const secs = total % 60;
  return `${mins}:${secs.toString().padStart(2, '0')}`;
};

export const AudioPlaylistModal: React.FC<AudioPlaylistModalProps> = memo(({
  isOpen,
  onClose,
  title,
  tracks,
  storeTracks,
  activeTrackIdx,
  canEdit,
  isUploading = false,
  onSelectTrack,
  onPickMusic,
  onRemoveMusic,
  onSetPrimaryTrack,
}) => {
  const { t } = useTranslation();
  const currentTrack = useAudioStore((s) => s.currentTrack);
  const isPlaying = useAudioStore((s) => s.isPlaying);
  const currentTime = useAudioStore((s) => s.currentTime);
  const storeDuration = useAudioStore((s) => s.duration);
  const repeat = useAudioStore((s) => s.repeat);
  const shuffle = useAudioStore((s) => s.shuffle);
  const isReverseOrder = useAudioStore((s) => s.isReverseOrder);
  const play = useAudioStore((s) => s.play);
  const seek = useAudioStore((s) => s.seek);
  const setSeeking = useAudioStore((s) => s.setSeeking);
  const setQueue = useAudioStore((s) => s.setQueue);
  const next = useAudioStore((s) => s.next);
  const previous = useAudioStore((s) => s.previous);
  const setRepeat = useAudioStore((s) => s.setRepeat);
  const toggleShuffle = useAudioStore((s) => s.toggleShuffle);
  const toggleReverseOrder = useAudioStore((s) => s.toggleReverseOrder);

  const myProfileMusic = useAuthStore((s) => s.profileMusic);
  const myPlaylist = normalizeProfilePlaylist(myProfileMusic);

  const listRef = useRef<HTMLDivElement>(null);
  const seekTrackRef = useRef<HTMLDivElement>(null);
  const latestDragTimeRef = useRef<number>(0);
  const [orderMenuOpen, setOrderMenuOpen] = useState(false);
  const [moreMenuOpen, setMoreMenuOpen] = useState(false);
  const [isTogglingProfile, setIsTogglingProfile] = useState(false);
  const [isDraggingSeek, setIsDraggingSeek] = useState(false);
  const [dragTime, setDragTime] = useState<number | null>(null);

  const activeTrack = activeTrackIdx >= 0 ? tracks[activeTrackIdx] : tracks[0];
  const activeStoreTrack = activeTrackIdx >= 0 ? storeTracks[activeTrackIdx] : storeTracks[0];
  const isCurrentPlaying = Boolean(activeStoreTrack && currentTrack?.id === activeStoreTrack.id && isPlaying);
  const isThisTrackLoaded = Boolean(
    activeStoreTrack && (currentTrack?.id === activeStoreTrack.id || currentTrack?.url === activeStoreTrack.url)
  );
  const modalTime = isThisTrackLoaded ? currentTime : 0;
  const modalDuration = (isThisTrackLoaded && storeDuration > 0 ? storeDuration : activeTrack?.duration) || 0;
  const displayedTime = dragTime !== null ? dragTime : modalTime;
  const progressPercent = modalDuration > 0 ? Math.min(100, Math.max(0, (displayedTime / modalDuration) * 100)) : 0;

  const calcSeekTimeFromClientX = (clientX: number): number => {
    const el = seekTrackRef.current;
    if (!el || modalDuration <= 0) return 0;
    const rect = el.getBoundingClientRect();
    if (rect.width <= 0) return 0;
    const ratio = Math.min(1, Math.max(0, (clientX - rect.left) / rect.width));
    return ratio * modalDuration;
  };

  useEffect(() => {
    if (!isDraggingSeek) return;
    const onPointerMove = (e: PointerEvent) => {
      const targetTime = calcSeekTimeFromClientX(e.clientX);
      latestDragTimeRef.current = targetTime;
      setDragTime(targetTime);
    };
    const finishSeek = () => {
      setIsDraggingSeek(false);
      setDragTime(null);
      setSeeking(false);
      seek(latestDragTimeRef.current);
    };
    window.addEventListener('pointermove', onPointerMove);
    window.addEventListener('pointerup', finishSeek);
    window.addEventListener('pointercancel', finishSeek);
    return () => {
      window.removeEventListener('pointermove', onPointerMove);
      window.removeEventListener('pointerup', finishSeek);
      window.removeEventListener('pointercancel', finishSeek);
    };
  }, [isDraggingSeek, modalDuration, seek, setSeeking]);

  useEffect(() => {
    if (!isOpen && isDraggingSeek) {
      setIsDraggingSeek(false);
      setDragTime(null);
      setSeeking(false);
    }
  }, [isOpen, isDraggingSeek, setSeeking]);

  const handleSeekPointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    if (e.button !== 0 && e.pointerType === 'mouse') return;
    e.preventDefault();
    if (!isThisTrackLoaded && activeStoreTrack) {
      setQueue(storeTracks);
      play(activeStoreTrack);
    }
    const targetTime = calcSeekTimeFromClientX(e.clientX);
    latestDragTimeRef.current = targetTime;
    setDragTime(targetTime);
    setSeeking(true);
    setIsDraggingSeek(true);
  };

  const savedMatchIndex = activeTrack
    ? myPlaylist.findIndex((tItem) => tItem.url === activeTrack.url && tItem.title === activeTrack.title)
    : -1;
  const isMusicSavedInProfile = savedMatchIndex !== -1;

  useEffect(() => {
    if (!isOpen) {
      setOrderMenuOpen(false);
      setMoreMenuOpen(false);
      return;
    }
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        onClose();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [isOpen, onClose]);

  useEffect(() => {
    if (!isOpen || !listRef.current || activeTrackIdx < 0) return;
    const targetKey = storeTracks[activeTrackIdx]?.id;
    if (!targetKey) return;
    const el = listRef.current.querySelector<HTMLElement>(`[data-track-id="${CSS.escape(targetKey)}"]`);
    if (el) {
      el.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
    }
  }, [isOpen, activeTrackIdx, storeTracks]);

  const handlePrevNext = (direction: 'prev' | 'next') => {
    if (storeTracks.length === 0) return;
    const isPlayingThisPlaylist = Boolean(
      currentTrack && storeTracks.some((st) => st.id === currentTrack.id || st.url === currentTrack.url)
    );
    if (!isPlayingThisPlaylist) {
      const targetIdx = direction === 'next'
        ? (activeTrackIdx + 1) % storeTracks.length
        : (activeTrackIdx - 1 + storeTracks.length) % storeTracks.length;
      setQueue(storeTracks);
      play(storeTracks[targetIdx]);
      onSelectTrack(targetIdx);
      return;
    }
    setQueue(storeTracks);
    if (direction === 'next') next();
    else previous();
  };

  const handleToggleMusicInProfile = async () => {
    if (!activeTrack?.url || isTogglingProfile) return;
    setIsTogglingProfile(true);
    try {
      if (isMusicSavedInProfile && savedMatchIndex >= 0) {
        await removeTrackFromMyProfilePlaylist(savedMatchIndex);
        useToastStore.getState().showToast(
          t('profile.removed_from_playlist', 'Трек удалён из профиля'),
          'text'
        );
      } else {
        await addTrackToMyProfilePlaylist({
          ...activeTrack,
          id: undefined,
        });
        useToastStore.getState().showToast(
          t('profile.added_to_playlist', 'Трек добавлен в плейлист профиля'),
          'text'
        );
      }
    } finally {
      setIsTogglingProfile(false);
    }
  };

  if (typeof document === 'undefined') return null;

  return createPortal(
    <AnimatePresence>
      {isOpen && (
        <motion.div
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          transition={{ duration: 0.16 }}
          onClick={onClose}
          className="tg-playlist-backdrop"
        >
          <motion.div
            initial={{ opacity: 0, scale: 0.95, y: 8 }}
            animate={{ opacity: 1, scale: 1, y: 0 }}
            exit={{ opacity: 0, scale: 0.95, y: 8 }}
            transition={{ duration: 0.18, ease: [0.22, 1, 0.36, 1] }}
            onClick={(e) => {
              e.stopPropagation();
              if (orderMenuOpen) setOrderMenuOpen(false);
              if (moreMenuOpen) setMoreMenuOpen(false);
            }}
            role="dialog"
            aria-modal="true"
            aria-label={title}
            className="tg-playlist-modal"
          >
            <div className="tg-playlist-header">
              <button
                type="button"
                onClick={onClose}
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
              <div className="tg-playlist-header-title">{title}</div>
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

            <div className="tg-playlist-layout">
              <div
                className="tg-playlist-list-container"
                style={{ '--playlist-track-count': tracks.length } as React.CSSProperties}
              >
                <div className="tg-playlist-queue">
                  <div className="tg-playlist-island tg-playlist-list-island">
                    <div ref={listRef} className="chat-list-scrollbar tg-playlist-list">
                      {tracks.length === 0 ? (
                        <div className="py-10 text-center text-[13.5px]" style={{ color: 'var(--text-dim, #949ba4)' }}>
                          {t('profile.empty_playlist', 'В плейлисте пока нет треков')}
                        </div>
                      ) : (
                        tracks.map((tr, idx) => {
                          const stTrack = storeTracks[idx];
                          const isRowActive = idx === activeTrackIdx;
                          const isRowPlaying = Boolean(currentTrack?.id === stTrack.id && isPlaying);
                          const dur = tr.duration && tr.duration > 0 ? formatDuration(tr.duration) : '0:00';
                          const subArtist = tr.artist?.trim() || t('profile.unknown_artist', 'Неизвестен');
                          return (
                            <div
                              key={stTrack.id}
                              data-track-id={stTrack.id}
                              onClick={(e) => onSelectTrack(idx, e)}
                              role="button"
                              tabIndex={0}
                              onKeyDown={(e) => {
                                if (e.key === 'Enter' || e.key === ' ') {
                                  e.preventDefault();
                                  onSelectTrack(idx);
                                }
                              }}
                              aria-label={`${tr.title} — ${subArtist}`}
                              className={`tg-playlist-track-row ${isRowActive ? 'tg-playlist-active-row' : ''}`}
                            >
                              <div className="tg-playlist-play-wrapper">
                                <PlaybackWaveRing isPlaying={isRowPlaying} size={42} />
                                <div
                                  className="tg-playlist-toggle-play"
                                  style={{
                                    backgroundColor: tr.cover ? '#181818' : 'var(--accent-color, #8774E1)',
                                  }}
                                >
                                  {tr.cover && (
                                    <img
                                      src={tr.cover}
                                      alt=""
                                      style={{ position: 'absolute', inset: 0, width: '100%', height: '100%', objectFit: 'cover', opacity: 0.72 }}
                                      draggable={false}
                                    />
                                  )}
                                  <span style={{ position: 'relative', zIndex: 1, display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
                                    {isRowPlaying ? (
                                      <Pause size={16} fill="currentColor" />
                                    ) : (
                                      <Play size={16} fill="currentColor" style={{ marginLeft: '2px' }} />
                                    )}
                                  </span>
                                </div>
                              </div>

                              <div className="tg-playlist-track-info">
                                <span className="tg-playlist-track-title">{tr.title}</span>
                                <span className="tg-playlist-track-meta">
                                  <span>{dur}</span>
                                  <span>&bull;</span>
                                  <span className="truncate">{subArtist}</span>
                                </span>
                              </div>

                              {canEdit && (
                                <div className="flex items-center gap-0.5 shrink-0" onClick={(e) => e.stopPropagation()}>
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
                  </div>
                </div>
              </div>

              {activeTrack && (
                <div className="tg-playlist-controls-container">
                  <div className="tg-playlist-island tg-playlist-controls">
                    <div className="tg-playlist-now-playing">
                      <div className="tg-playlist-now-playing-cover">
                        {activeTrack.cover ? (
                          <img src={activeTrack.cover} alt="" style={{ width: '100%', height: '100%', objectFit: 'cover' }} draggable={false} />
                        ) : (
                          <Music size={22} />
                        )}
                      </div>
                      <div className="tg-playlist-now-playing-info">
                        <div className="tg-playlist-now-playing-title">{activeTrack.title}</div>
                        <div className="tg-playlist-now-playing-subtitle">
                          {activeTrack.artist?.trim() || t('profile.unknown_artist', 'Неизвестен')}
                        </div>
                      </div>
                    </div>

                    <div
                      ref={seekTrackRef}
                      tabIndex={-1}
                      role="slider"
                      aria-label={t('audio.seek', 'Перемотка')}
                      aria-valuemin={0}
                      aria-valuemax={Math.round(modalDuration)}
                      aria-valuenow={Math.round(displayedTime)}
                      onPointerDown={handleSeekPointerDown}
                      className="tg-playlist-seek-wrapper"
                    >
                      <div className="tg-playlist-seek-track">
                        <div
                          className="tg-playlist-seek-fill"
                          style={{ width: `${progressPercent}%` }}
                        />
                      </div>
                    </div>

                    <div className="tg-playlist-times">
                      <span>{formatDuration(displayedTime)}</span>
                      <span>{formatDuration(modalDuration)}</span>
                    </div>

                    <div className="tg-playlist-buttons-row">
                      <div style={{ position: 'relative' }} onClick={(e) => e.stopPropagation()}>
                        <button
                          type="button"
                          onClick={() => {
                            setOrderMenuOpen((v) => !v);
                            setMoreMenuOpen(false);
                          }}
                          aria-label={t('audio.playback_order', 'Порядок воспроизведения')}
                          className={`tg-playlist-side-btn ${shuffle || repeat !== 'none' || isReverseOrder ? 'tg-playlist-side-btn-active' : ''}`}
                        >
                          {repeat === 'one' ? (
                            <Repeat1 size={20} />
                          ) : repeat === 'all' ? (
                            <Repeat size={20} />
                          ) : shuffle ? (
                            <Shuffle size={20} />
                          ) : (
                            <ArrowDownUp size={20} />
                          )}
                        </button>
                        {orderMenuOpen && (
                          <div className="tg-playlist-menu" style={{ left: 0 }}>
                            <button
                              type="button"
                              onClick={() => {
                                toggleShuffle();
                                setOrderMenuOpen(false);
                              }}
                              className={`tg-playlist-menu-item ${shuffle ? 'tg-playlist-menu-item-active' : ''}`}
                            >
                              <Shuffle size={16} />
                              <span>{t('audio.shuffle', 'Перемешать')}</span>
                            </button>
                            <button
                              type="button"
                              onClick={() => {
                                toggleReverseOrder();
                                setOrderMenuOpen(false);
                              }}
                              className={`tg-playlist-menu-item ${isReverseOrder ? 'tg-playlist-menu-item-active' : ''}`}
                            >
                              <ListMusic size={16} />
                              <span>{t('audio.reverse_order', 'Обратный порядок')}</span>
                            </button>
                            <button
                              type="button"
                              onClick={() => {
                                setRepeat(repeat === 'all' ? 'none' : 'all');
                                setOrderMenuOpen(false);
                              }}
                              className={`tg-playlist-menu-item ${repeat === 'all' ? 'tg-playlist-menu-item-active' : ''}`}
                            >
                              <Repeat size={16} />
                              <span>{t('audio.repeat_list', 'Повтор списка')}</span>
                            </button>
                            <button
                              type="button"
                              onClick={() => {
                                setRepeat(repeat === 'one' ? 'none' : 'one');
                                setOrderMenuOpen(false);
                              }}
                              className={`tg-playlist-menu-item ${repeat === 'one' ? 'tg-playlist-menu-item-active' : ''}`}
                            >
                              <Repeat1 size={16} />
                              <span>{t('audio.repeat_one', 'Повтор трека')}</span>
                            </button>
                          </div>
                        )}
                      </div>

                      <button
                        type="button"
                        disabled={storeTracks.length <= 1}
                        onClick={() => handlePrevNext('prev')}
                        aria-label={t('audio.previous', 'Предыдущий трек')}
                        className="tg-playlist-transport-btn"
                      >
                        <SkipBack size={24} fill="currentColor" />
                      </button>

                      <button
                        type="button"
                        onClick={(e) => onSelectTrack(Math.max(0, activeTrackIdx), e)}
                        aria-label={isCurrentPlaying ? t('audio.pause', 'Пауза') : t('audio.play', 'Воспроизвести')}
                        className="tg-playlist-transport-btn"
                      >
                        {isCurrentPlaying ? (
                          <Pause size={26} fill="currentColor" />
                        ) : (
                          <Play size={26} fill="currentColor" style={{ marginLeft: '2px' }} />
                        )}
                      </button>

                      <button
                        type="button"
                        disabled={storeTracks.length <= 1}
                        onClick={() => handlePrevNext('next')}
                        aria-label={t('audio.next', 'Следующий трек')}
                        className="tg-playlist-transport-btn"
                      >
                        <SkipForward size={24} fill="currentColor" />
                      </button>

                      <div style={{ position: 'relative' }} onClick={(e) => e.stopPropagation()}>
                        <button
                          type="button"
                          onClick={() => {
                            setMoreMenuOpen((v) => !v);
                            setOrderMenuOpen(false);
                          }}
                          aria-label={t('common.more', 'Ещё')}
                          className={`tg-playlist-side-btn ${moreMenuOpen ? 'tg-playlist-side-btn-active' : ''}`}
                        >
                          <MoreVertical size={20} />
                        </button>
                        {moreMenuOpen && (
                          <div className="tg-playlist-menu" style={{ right: 0 }}>
                            {canEdit && onPickMusic && (
                              <button
                                type="button"
                                onClick={() => {
                                  setMoreMenuOpen(false);
                                  onPickMusic();
                                }}
                                className="tg-playlist-menu-item"
                              >
                                <Plus size={16} />
                                <span>{t('profile.add_track', 'Добавить трек')}</span>
                              </button>
                            )}
                            {canEdit && activeTrackIdx > 0 && onSetPrimaryTrack && (
                              <button
                                type="button"
                                onClick={() => {
                                  setMoreMenuOpen(false);
                                  onSetPrimaryTrack(activeTrackIdx);
                                }}
                                className="tg-playlist-menu-item"
                              >
                                <Star size={16} />
                                <span>{t('profile.pin_track', 'Закрепить первым')}</span>
                              </button>
                            )}
                            {canEdit && onRemoveMusic && activeTrackIdx >= 0 && (
                              <button
                                type="button"
                                onClick={() => {
                                  setMoreMenuOpen(false);
                                  onRemoveMusic(activeTrackIdx);
                                }}
                                className="tg-playlist-menu-item"
                                style={{ color: '#ef4444' }}
                              >
                                <Trash2 size={16} />
                                <span>{t('profile.remove_music', 'Удалить музыку')}</span>
                              </button>
                            )}
                            {!canEdit && (
                              <button
                                type="button"
                                onClick={() => {
                                  setMoreMenuOpen(false);
                                  void handleToggleMusicInProfile();
                                }}
                                className="tg-playlist-menu-item"
                              >
                                <UserPlus size={16} />
                                <span>
                                  {isMusicSavedInProfile
                                    ? t('profile.remove_from_profile', 'Убрать из профиля')
                                    : t('profile.add_to_profile', 'Добавить в профиль')}
                                </span>
                              </button>
                            )}
                          </div>
                        )}
                      </div>
                    </div>
                  </div>

                  {canEdit && onPickMusic ? (
                    <button
                      type="button"
                      onClick={onPickMusic}
                      disabled={isUploading}
                      aria-label={t('profile.add_track', 'Добавить трек')}
                      className="tg-playlist-profile-btn"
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
                      onClick={handleToggleMusicInProfile}
                      disabled={isTogglingProfile}
                      aria-label={
                        isMusicSavedInProfile
                          ? t('profile.remove_from_profile', 'Убрать из профиля')
                          : t('profile.add_to_profile', 'Добавить в профиль')
                      }
                      className="tg-playlist-profile-btn"
                    >
                      {!isMusicSavedInProfile && <UserPlus size={18} />}
                      <span>
                        {isMusicSavedInProfile
                          ? t('profile.remove_from_profile', 'Убрать из профиля')
                          : t('profile.add_to_profile', 'Добавить в профиль')}
                      </span>
                    </button>
                  )}
                </div>
              )}
            </div>
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>,
    document.body
  );
});
AudioPlaylistModal.displayName = 'AudioPlaylistModal';
