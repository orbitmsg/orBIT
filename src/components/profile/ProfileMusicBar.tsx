import React from 'react';
import { Play, Pause, Music, Plus, Trash2 } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { useAudioStore, type Track } from '../../store/useAudioStore';
import type { ProfileMusic } from '../../store/chat/types';
import { hasActiveSelection } from '../../utils/clipboardToast';

interface ProfileMusicBarProps {
  music?: ProfileMusic | null;
  chatId: string;
  ownerName?: string;
  canEdit?: boolean;
  isUploading?: boolean;
  onPickMusic?: () => void;
  onRemoveMusic?: () => void;
  variant?: 'modal' | 'panel' | 'screen';
}

const formatDuration = (sec?: number): string => {
  if (!sec || !Number.isFinite(sec) || sec <= 0) return '';
  const total = Math.floor(sec);
  const mins = Math.floor(total / 60);
  const secs = total % 60;
  return `${mins}:${secs.toString().padStart(2, '0')}`;
};

export const ProfileMusicBar: React.FC<ProfileMusicBarProps> = ({
  music,
  chatId,
  ownerName,
  canEdit = false,
  isUploading = false,
  onPickMusic,
  onRemoveMusic,
  variant = 'modal',
}) => {
  const { t } = useTranslation();
  const currentTrack = useAudioStore((s) => s.currentTrack);
  const isPlaying = useAudioStore((s) => s.isPlaying);
  const play = useAudioStore((s) => s.play);
  const pause = useAudioStore((s) => s.pause);

  if (!music && !canEdit) return null;

  const trackId = music ? `profile_music_${chatId}_${music.url}` : '';
  const isCurrent = Boolean(music && currentTrack?.id === trackId);
  const isThisPlaying = isCurrent && isPlaying;

  const handleTogglePlay = (e: React.MouseEvent) => {
    e.stopPropagation();
    if (hasActiveSelection()) return;
    if (!music?.url) return;
    if (isThisPlaying) {
      pause();
      return;
    }
    const track: Track = {
      id: trackId,
      chatId,
      title: music.title || 'Music',
      artist: music.artist || ownerName || '',
      duration: music.duration || 0,
      cover: music.cover || null,
      url: music.url,
      sharedSecret: '',
      mediaType: 'audio',
    };
    play(track);
  };

  if (!music && canEdit) {
    return (
      <div
        style={{
          width: variant === 'panel' ? '100%' : 'calc(100% - 20px)',
          margin: variant === 'panel' ? '0' : '6px 10px 0',
          boxSizing: 'border-box',
        }}
      >
        <button
          type="button"
          onClick={onPickMusic}
          disabled={isUploading}
          aria-label={t('profile.add_music', 'Добавить музыку в профиль')}
          className="tg-btn-menu-item"
          style={{
            width: '100%',
            height: '38px',
            borderRadius: '14px',
            border: 'none',
            backgroundColor: 'var(--surface-container-soft, rgba(128, 128, 128, 0.12))',
            color: 'var(--accent-text, var(--accent-color, #8774E1))',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            gap: '8px',
            fontSize: '13px',
            fontWeight: 600,
            cursor: isUploading ? 'wait' : 'pointer',
            padding: '0 14px',
          }}
        >
          <Plus size={16} className="shrink-0" />
          <span className="truncate">
            {isUploading
              ? t('profile.music_uploading', 'Загрузка трека...')
              : t('profile.add_music', 'Добавить музыку в профиль')}
          </span>
        </button>
      </div>
    );
  }

  if (!music) return null;

  const displayTitle = music.artist ? `${music.artist} — ${music.title}` : music.title;
  const durStr = formatDuration(music.duration);

  return (
    <div
      style={{
        width: variant === 'panel' ? '100%' : 'calc(100% - 20px)',
        margin: variant === 'panel' ? '0' : '6px 10px 0',
        boxSizing: 'border-box',
      }}
    >
      <div
        onClick={handleTogglePlay}
        role="button"
        tabIndex={0}
        onKeyDown={(e) => {
          if (e.key === 'Enter' || e.key === ' ') {
            e.preventDefault();
            handleTogglePlay(e as unknown as React.MouseEvent);
          }
        }}
        aria-label={displayTitle}
        className="group transition-colors"
        style={{
          width: '100%',
          height: '38px',
          borderRadius: '19px',
          backgroundColor: 'var(--surface-container-soft, rgba(255, 255, 255, 0.08))',
          display: 'flex',
          alignItems: 'center',
          gap: '8px',
          padding: '4px 10px 4px 6px',
          cursor: 'pointer',
          boxSizing: 'border-box',
        }}
      >
        <div
          style={{
            width: '26px',
            height: '26px',
            borderRadius: '50%',
            backgroundColor: 'var(--accent-color, #8774E1)',
            color: 'var(--accent-on-color, #ffffff)',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            flexShrink: 0,
            userSelect: 'none',
          }}
        >
          {isThisPlaying ? (
            <Pause size={13} fill="currentColor" strokeWidth={2} />
          ) : (
            <Play size={13} fill="currentColor" strokeWidth={2} style={{ marginLeft: '1.5px' }} />
          )}
        </div>

        <div className="flex items-center gap-1.5 min-w-0 flex-1">
          <Music size={13} className="shrink-0 opacity-70 select-none" style={{ color: 'var(--accent-text, var(--accent-color))' }} />
          <span
            className="truncate text-[13px] font-medium select-text cursor-text"
            onClick={(e) => {
              if (hasActiveSelection()) {
                e.stopPropagation();
              }
            }}
            style={{ color: 'var(--text-main, #ffffff)' }}
          >
            {displayTitle}
          </span>
        </div>

        {durStr && (
          <span
            className="text-[11.5px] tabular-nums shrink-0 select-none"
            style={{ color: 'var(--text-dim, #8e8e93)' }}
          >
            {durStr}
          </span>
        )}

        {canEdit && (
          <div className="flex items-center gap-1 shrink-0" onClick={(e) => e.stopPropagation()}>
            {onPickMusic && (
              <button
                type="button"
                onClick={onPickMusic}
                disabled={isUploading}
                aria-label={t('profile.change_music', 'Заменить музыку')}
                className="tg-btn-icon w-6 h-6 text-[var(--text-dim)] hover:text-[var(--text-main)]"
                style={{ background: 'transparent', border: 'none', padding: 0 }}
              >
                <Music size={13} />
              </button>
            )}
            {onRemoveMusic && (
              <button
                type="button"
                onClick={onRemoveMusic}
                aria-label={t('profile.remove_music', 'Удалить музыку')}
                className="tg-btn-icon w-6 h-6 text-[var(--text-dim)] hover:text-[#ef4444]"
                style={{ background: 'transparent', border: 'none', padding: 0 }}
              >
                <Trash2 size={13} />
              </button>
            )}
          </div>
        )}
      </div>
    </div>
  );
};
