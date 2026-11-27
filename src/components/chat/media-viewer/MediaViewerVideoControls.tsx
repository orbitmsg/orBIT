import React, { RefObject, useState, useRef, useEffect, useCallback } from 'react';
import { useTranslation } from 'react-i18next';
import {
  Volume2,
  Volume1,
  VolumeX,
  RotateCcw,
  RotateCw,
  PictureInPicture2,
  Maximize2,
  Minimize2,
  Check,
  Gauge,
} from 'lucide-react';
import { formatVideoTime } from './types';

interface MediaViewerVideoControlsProps {
  carouselItemsLength: number;
  isPlaying: boolean;
  areControlsVisible: boolean;
  isVideoControlsHovered: boolean;
  isVideoProgressHovered: boolean;
  isMuted: boolean;
  volume?: number;
  playbackRate: number;
  currentTime: number;
  duration: number;
  bufferedFraction?: number;
  isFullscreen?: boolean;
  videoProgressRef: RefObject<HTMLDivElement | null>;
  videoProgressFillRef: RefObject<HTMLDivElement | null>;
  videoTimeDisplayRef: RefObject<HTMLSpanElement | null>;
  videoRemainingDisplayRef?: RefObject<HTMLSpanElement | null>;
  showRemaining: boolean;
  onToggleRemaining: () => void;
  onTogglePlay: () => void;
  onToggleMute: () => void;
  onSeekRelative?: (deltaSec: number) => void;
  onTogglePiP?: () => void;
  onToggleFullscreen?: () => void;
  onVolumeChange?: (newVolume: number) => void;
  onSelectSpeed?: (speed: number) => void;
  onProgressMouseDown: (e: React.MouseEvent<HTMLDivElement>) => void;
  onProgressTouchStart: (e: React.TouchEvent<HTMLDivElement>) => void;
  setIsVideoControlsHovered: (hovered: boolean) => void;
  setIsVideoProgressHovered: (hovered: boolean) => void;
}

export const MediaViewerVideoControls: React.FC<MediaViewerVideoControlsProps> = ({
  carouselItemsLength,
  isPlaying,
  areControlsVisible,
  isVideoControlsHovered,
  isVideoProgressHovered,
  isMuted,
  volume = 1,
  playbackRate,
  currentTime,
  duration,
  bufferedFraction = 0,
  isFullscreen = false,
  videoProgressRef,
  videoProgressFillRef,
  videoTimeDisplayRef,
  videoRemainingDisplayRef,
  showRemaining,
  onToggleRemaining,
  onTogglePlay,
  onToggleMute,
  onSeekRelative,
  onTogglePiP,
  onToggleFullscreen,
  onVolumeChange,
  onSelectSpeed,
  onProgressMouseDown,
  onProgressTouchStart,
  setIsVideoControlsHovered,
  setIsVideoProgressHovered,
}) => {
  const { t } = useTranslation();
  const [isVolumeHovered, setIsVolumeHovered] = useState(false);
  const [isSpeedMenuOpen, setIsSpeedMenuOpen] = useState(false);
  const [hoverSeek, setHoverSeek] = useState<{ ratio: number; time: number } | null>(null);
  const volumeTrackRef = useRef<HTMLDivElement>(null);
  const speedMenuRef = useRef<HTMLDivElement>(null);

  const speedPresets = [
    { speed: 0.5, label: t('mediaViewer.speedSlow', 'Медленно') },
    { speed: 1.0, label: t('mediaViewer.speedNormal', 'По умолчанию') },
    { speed: 1.25, label: t('mediaViewer.speedFast', 'Ускоренно') },
    { speed: 1.5, label: t('mediaViewer.speedFaster', 'Быстро') },
    { speed: 1.75, label: t('mediaViewer.speedVeryFast', 'Очень быстро') },
    { speed: 2.0, label: t('mediaViewer.speedSuperFast', 'Сверхбыстро') },
  ];

  useEffect(() => {
    if (!isSpeedMenuOpen) return;
    const handleClickOutside = (e: MouseEvent) => {
      if (speedMenuRef.current && !speedMenuRef.current.contains(e.target as Node)) {
        setIsSpeedMenuOpen(false);
      }
    };
    window.addEventListener('mousedown', handleClickOutside);
    return () => window.removeEventListener('mousedown', handleClickOutside);
  }, [isSpeedMenuOpen]);

  const updateVolumeFromEvent = useCallback((clientX: number) => {
    if (!volumeTrackRef.current || !onVolumeChange) return;
    const rect = volumeTrackRef.current.getBoundingClientRect();
    const clampedX = Math.max(0, Math.min(rect.width, clientX - rect.left));
    const newVol = rect.width > 0 ? clampedX / rect.width : 0;
    onVolumeChange(Math.max(0, Math.min(1, newVol)));
  }, [onVolumeChange]);

  const handleVolumeMouseDown = (e: React.MouseEvent<HTMLDivElement>) => {
    e.stopPropagation();
    updateVolumeFromEvent(e.clientX);
    const onMouseMove = (ev: MouseEvent) => updateVolumeFromEvent(ev.clientX);
    const onMouseUp = () => {
      window.removeEventListener('mousemove', onMouseMove);
      window.removeEventListener('mouseup', onMouseUp);
    };
    window.addEventListener('mousemove', onMouseMove);
    window.addEventListener('mouseup', onMouseUp);
  };

  const handleVolumeTouchStart = (e: React.TouchEvent<HTMLDivElement>) => {
    e.stopPropagation();
    if (e.touches[0]) updateVolumeFromEvent(e.touches[0].clientX);
    const onTouchMove = (ev: TouchEvent) => {
      if (ev.touches[0]) updateVolumeFromEvent(ev.touches[0].clientX);
    };
    const onTouchEnd = () => {
      window.removeEventListener('touchmove', onTouchMove);
      window.removeEventListener('touchend', onTouchEnd);
    };
    window.addEventListener('touchmove', onTouchMove);
    window.addEventListener('touchend', onTouchEnd);
  };

  const handleProgressHoverMove = useCallback((e: React.MouseEvent<HTMLDivElement>) => {
    const el = videoProgressRef.current;
    if (!el || !duration || duration <= 0) {
      setHoverSeek(null);
      return;
    }
    const rect = el.getBoundingClientRect();
    const ratio = Math.max(0, Math.min(1, (e.clientX - rect.left) / rect.width));
    setHoverSeek({ ratio, time: ratio * duration });
  }, [duration, videoProgressRef]);

  const currentVol = isMuted ? 0 : volume;
  const visible = !isPlaying || areControlsVisible || isVideoControlsHovered || isSpeedMenuOpen;

  return (
    <div
      style={{
        position: 'fixed',
        bottom: carouselItemsLength > 1 ? 82 : 16,
        left: '50%',
        transform: 'translateX(-50%)',
        width: 'min(472px, calc(100% - 32px))',
        padding: '10px 16px 8px 16px',
        backgroundColor: 'rgba(20, 22, 26, 0.78)',
        backdropFilter: 'blur(28px) saturate(1.3)',
        WebkitBackdropFilter: 'blur(28px) saturate(1.3)',
        borderRadius: '14px',
        border: '1px solid rgba(255, 255, 255, 0.08)',
        outline: 'none',
        display: 'flex',
        flexDirection: 'column',
        gap: 6,
        color: '#ffffff',
        opacity: visible ? 1 : 0,
        pointerEvents: visible ? 'auto' : 'none',
        transition: 'opacity 0.16s ease',
        boxShadow: '0 10px 32px rgba(0, 0, 0, 0.45)',
        zIndex: 120,
        boxSizing: 'border-box',
      }}
      onMouseEnter={() => setIsVideoControlsHovered(true)}
      onMouseLeave={() => setIsVideoControlsHovered(false)}
      onClick={(e) => e.stopPropagation()}
    >
      <div style={{ display: 'flex', alignItems: 'center', width: '100%', gap: 10 }}>
        <span
          ref={videoTimeDisplayRef}
          style={{
            fontSize: '11.5px',
            fontWeight: 500,
            color: 'rgba(255, 255, 255, 0.88)',
            fontVariantNumeric: 'tabular-nums',
            minWidth: 38,
            userSelect: 'none',
          }}
        >
          {formatVideoTime(currentTime)}
        </span>

        <div
          ref={videoProgressRef}
          onMouseDown={onProgressMouseDown}
          onTouchStart={onProgressTouchStart}
          onMouseEnter={() => setIsVideoProgressHovered(true)}
          onMouseMove={handleProgressHoverMove}
          onMouseLeave={() => {
            setIsVideoProgressHovered(false);
            setHoverSeek(null);
          }}
          style={{
            position: 'relative',
            flex: 1,
            height: '16px',
            display: 'flex',
            alignItems: 'center',
            cursor: 'pointer',
            userSelect: 'none',
          }}
        >
          {isVideoProgressHovered && hoverSeek && (
            <div
              style={{
                position: 'absolute',
                bottom: '22px',
                left: `${hoverSeek.ratio * 100}%`,
                transform: 'translateX(-50%)',
                padding: '3px 7px',
                borderRadius: '6px',
                backgroundColor: 'rgba(15, 16, 20, 0.92)',
                border: '1px solid rgba(255, 255, 255, 0.1)',
                color: '#ffffff',
                fontSize: '11px',
                fontWeight: 600,
                fontVariantNumeric: 'tabular-nums',
                whiteSpace: 'nowrap',
                pointerEvents: 'none',
                boxShadow: '0 4px 12px rgba(0,0,0,0.4)',
              }}
            >
              {formatVideoTime(hoverSeek.time)}
            </div>
          )}

          <div
            style={{
              position: 'relative',
              width: '100%',
              height: isVideoProgressHovered ? '5px' : '3px',
              backgroundColor: 'rgba(255, 255, 255, 0.20)',
              borderRadius: '999px',
              transition: 'height 0.12s ease',
              overflow: 'visible',
            }}
          >
            {bufferedFraction > 0 && (
              <div
                style={{
                  position: 'absolute',
                  top: 0,
                  left: 0,
                  height: '100%',
                  width: `${Math.min(100, bufferedFraction * 100)}%`,
                  backgroundColor: 'rgba(255, 255, 255, 0.22)',
                  borderRadius: '999px',
                  pointerEvents: 'none',
                }}
              />
            )}

            <div
              ref={videoProgressFillRef}
              style={{
                position: 'absolute',
                top: 0,
                left: 0,
                height: '100%',
                width: `${duration > 0 ? (currentTime / duration) * 100 : 0}%`,
                backgroundColor: '#ffffff',
                borderRadius: '999px',
                willChange: 'width',
              }}
            >
              <div
                style={{
                  position: 'absolute',
                  right: '-5.5px',
                  top: '50%',
                  width: '11px',
                  height: '11px',
                  borderRadius: '50%',
                  backgroundColor: '#ffffff',
                  boxShadow: '0 1px 4px rgba(0, 0, 0, 0.55)',
                  opacity: isVideoProgressHovered ? 1 : 0,
                  transform: isVideoProgressHovered ? 'translateY(-50%) scale(1)' : 'translateY(-50%) scale(0)',
                  transition: 'opacity 0.12s ease, transform 0.12s ease',
                  pointerEvents: 'none',
                }}
              />
            </div>
          </div>
        </div>

        <span
          ref={videoRemainingDisplayRef}
          onClick={onToggleRemaining}
          style={{
            fontSize: '11.5px',
            fontWeight: 500,
            color: 'rgba(255, 255, 255, 0.72)',
            fontVariantNumeric: 'tabular-nums',
            minWidth: 42,
            textAlign: 'right',
            cursor: 'pointer',
            userSelect: 'none',
          }}
        >
          {showRemaining ? `-${formatVideoTime(Math.max(0, duration - currentTime))}` : formatVideoTime(duration || 0)}
        </span>
      </div>

      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', width: '100%', height: '32px' }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 6, minWidth: 108 }}>
          <button
            type="button"
            onClick={onToggleMute}
            aria-label={isMuted ? t('mediaViewer.unmute', 'Включить звук') : t('mediaViewer.mute', 'Выключить звук')}
            style={{
              background: 'none',
              border: 'none',
              outline: 'none',
              color: '#ffffff',
              cursor: 'pointer',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              width: '28px',
              height: '28px',
              borderRadius: '50%',
              opacity: isMuted ? 0.6 : 0.92,
              transition: 'opacity 0.15s, background-color 0.15s',
              padding: 0,
            }}
            className="hover:bg-white/10 hover:opacity-100"
          >
            {isMuted || currentVol === 0 ? <VolumeX size={17} /> : currentVol < 0.5 ? <Volume1 size={17} /> : <Volume2 size={17} />}
          </button>

          <div
            ref={volumeTrackRef}
            onMouseDown={handleVolumeMouseDown}
            onTouchStart={handleVolumeTouchStart}
            onMouseEnter={() => setIsVolumeHovered(true)}
            onMouseLeave={() => setIsVolumeHovered(false)}
            style={{
              position: 'relative',
              width: '62px',
              height: '16px',
              display: 'flex',
              alignItems: 'center',
              cursor: 'pointer',
              userSelect: 'none',
            }}
            aria-label={t('mediaViewer.mute', 'Громкость')}
          >
            <div
              style={{
                position: 'relative',
                width: '100%',
                height: isVolumeHovered ? '4px' : '3px',
                backgroundColor: 'rgba(255, 255, 255, 0.24)',
                borderRadius: '999px',
                transition: 'height 0.12s ease',
                overflow: 'visible',
              }}
            >
              <div
                style={{
                  position: 'absolute',
                  top: 0,
                  left: 0,
                  height: '100%',
                  width: `${currentVol * 100}%`,
                  backgroundColor: '#ffffff',
                  borderRadius: '999px',
                }}
              >
                <div
                  style={{
                    position: 'absolute',
                    right: '-4.5px',
                    top: '50%',
                    width: '9px',
                    height: '9px',
                    borderRadius: '50%',
                    backgroundColor: '#ffffff',
                    boxShadow: '0 1px 3px rgba(0, 0, 0, 0.5)',
                    opacity: isVolumeHovered ? 1 : 0,
                    transform: isVolumeHovered ? 'translateY(-50%) scale(1)' : 'translateY(-50%) scale(0)',
                    transition: 'opacity 0.12s ease, transform 0.12s ease',
                    pointerEvents: 'none',
                  }}
                />
              </div>
            </div>
          </div>
        </div>

        <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
          {onSeekRelative && (
            <button
              type="button"
              onClick={() => onSeekRelative(-5)}
              aria-label={t('mediaViewer.rewind5', 'Назад на 5 сек')}
              style={{
                background: 'none',
                border: 'none',
                outline: 'none',
                color: 'rgba(255, 255, 255, 0.84)',
                cursor: 'pointer',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                width: '30px',
                height: '30px',
                borderRadius: '50%',
                padding: 0,
              }}
              className="hover:bg-white/10 hover:text-white active:scale-90 transition-all"
            >
              <RotateCcw size={16} />
            </button>
          )}

          <button
            type="button"
            onClick={onTogglePlay}
            aria-label={isPlaying ? t('mediaViewer.pause', 'Пауза') : t('mediaViewer.play', 'Воспроизведение')}
            style={{
              background: 'rgba(255, 255, 255, 0.10)',
              border: 'none',
              outline: 'none',
              color: '#ffffff',
              cursor: 'pointer',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              width: '34px',
              height: '34px',
              borderRadius: '50%',
              padding: 0,
              transition: 'background-color 0.15s ease, transform 0.1s ease',
            }}
            className="hover:bg-white/20 active:scale-90"
          >
            <svg
              xmlns="http://www.w3.org/2000/svg"
              viewBox="0 0 512 512"
              style={{
                width: '19px',
                height: '19px',
                overflow: 'visible',
                display: 'block',
              }}
            >
              <path
                fill="#ffffff"
                d="M133 440a35.37 35.37 0 0 1-17.5-4.67c-12-6.8-19.46-20-19.46-34.33V111c0-14.37 7.46-27.53 19.46-34.33a35.13 35.13 0 0 1 35.77.45l247.85 148.36a36 36 0 0 1 0 61l-247.89 148.4A35.5 35.5 0 0 1 133 440"
                style={{
                  transformOrigin: '256px 256px',
                  transform: isPlaying ? 'scale(0.5) rotate(90deg)' : 'scale(1) rotate(0deg)',
                  opacity: isPlaying ? 0 : 1,
                  transition: 'transform 0.24s cubic-bezier(0.4, 0, 0.2, 1), opacity 0.2s ease',
                }}
              />
              <g
                fill="#ffffff"
                style={{
                  transformOrigin: '256px 256px',
                  transform: isPlaying ? 'scale(1) rotate(0deg)' : 'scale(0.5) rotate(-90deg)',
                  opacity: isPlaying ? 1 : 0,
                  transition: 'transform 0.24s cubic-bezier(0.4, 0, 0.2, 1), opacity 0.2s ease',
                }}
              >
                <rect x="120" y="72" width="96" height="368" rx="36" ry="36" />
                <rect x="296" y="72" width="96" height="368" rx="36" ry="36" />
              </g>
            </svg>
          </button>

          {onSeekRelative && (
            <button
              type="button"
              onClick={() => onSeekRelative(5)}
              aria-label={t('mediaViewer.forward5', 'Вперёд на 5 сек')}
              style={{
                background: 'none',
                border: 'none',
                outline: 'none',
                color: 'rgba(255, 255, 255, 0.84)',
                cursor: 'pointer',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                width: '30px',
                height: '30px',
                borderRadius: '50%',
                padding: 0,
              }}
              className="hover:bg-white/10 hover:text-white active:scale-90 transition-all"
            >
              <RotateCw size={16} />
            </button>
          )}
        </div>

        <div style={{ display: 'flex', alignItems: 'center', gap: 4, minWidth: 108, justifyContent: 'flex-end', position: 'relative' }}>
          <button
            type="button"
            onClick={() => setIsSpeedMenuOpen((prev) => !prev)}
            aria-label={t('mediaViewer.playbackSpeed', 'Скорость воспроизведения')}
            style={{
              background: isSpeedMenuOpen ? 'rgba(255, 255, 255, 0.18)' : 'none',
              border: 'none',
              outline: 'none',
              color: '#ffffff',
              cursor: 'pointer',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              gap: 3,
              height: '28px',
              padding: playbackRate !== 1 ? '0 7px' : '0 6px',
              borderRadius: '999px',
              opacity: isSpeedMenuOpen ? 1 : 0.88,
              fontSize: '11.5px',
              fontWeight: 600,
              transition: 'opacity 0.15s, background-color 0.15s',
            }}
            className="hover:bg-white/10 hover:opacity-100"
          >
            {playbackRate !== 1 ? <span>{playbackRate}x</span> : <Gauge size={16} />}
          </button>

          {onTogglePiP && typeof document !== 'undefined' && 'pictureInPictureEnabled' in document && (
            <button
              type="button"
              onClick={onTogglePiP}
              aria-label={t('mediaViewer.pip', 'Картинка в картинке')}
              style={{
                background: 'none',
                border: 'none',
                outline: 'none',
                color: '#ffffff',
                cursor: 'pointer',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                width: '28px',
                height: '28px',
                borderRadius: '50%',
                opacity: 0.88,
                padding: 0,
              }}
              className="hover:bg-white/10 hover:opacity-100"
            >
              <PictureInPicture2 size={16} />
            </button>
          )}

          {onToggleFullscreen && (
            <button
              type="button"
              onClick={onToggleFullscreen}
              aria-label={isFullscreen ? t('mediaViewer.exitFullscreen', 'Выйти из полноэкранного режима') : t('mediaViewer.fullscreen', 'Во весь экран')}
              style={{
                background: 'none',
                border: 'none',
                outline: 'none',
                color: '#ffffff',
                cursor: 'pointer',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                width: '28px',
                height: '28px',
                borderRadius: '50%',
                opacity: 0.88,
                padding: 0,
              }}
              className="hover:bg-white/10 hover:opacity-100"
            >
              {isFullscreen ? <Minimize2 size={15} /> : <Maximize2 size={15} />}
            </button>
          )}

          {isSpeedMenuOpen && (
            <div
              ref={speedMenuRef}
              style={{
                position: 'absolute',
                bottom: 'calc(100% + 14px)',
                right: 0,
                width: '214px',
                padding: '12px 14px',
                backgroundColor: 'rgba(24, 26, 32, 0.94)',
                backdropFilter: 'blur(24px)',
                WebkitBackdropFilter: 'blur(24px)',
                borderRadius: '14px',
                border: '1px solid rgba(255, 255, 255, 0.08)',
                outline: 'none',
                boxShadow: '0 12px 36px rgba(0, 0, 0, 0.7)',
                zIndex: 1000,
                display: 'flex',
                flexDirection: 'column',
              }}
              onClick={(e) => e.stopPropagation()}
            >
              <div style={{ display: 'flex', alignItems: 'center', gap: 10, width: '100%', marginBottom: 10 }}>
                <span style={{ fontSize: '13px', fontWeight: 700, color: '#ffffff', minWidth: '36px' }}>
                  {playbackRate}x
                </span>
                <input
                  type="range"
                  min="0.5"
                  max="2.0"
                  step="0.05"
                  value={playbackRate}
                  onChange={(e) => onSelectSpeed?.(parseFloat(e.target.value))}
                  style={{
                    flex: 1,
                    accentColor: '#ffffff',
                    cursor: 'pointer',
                    height: '4px',
                  }}
                  aria-label={t('mediaViewer.playbackSpeed', 'Скорость воспроизведения')}
                />
              </div>

              <div style={{ height: '1px', backgroundColor: 'rgba(255, 255, 255, 0.08)', marginBottom: 6 }} />

              <div style={{ display: 'flex', flexDirection: 'column', gap: 2 }}>
                {speedPresets.map((preset) => {
                  const isSelected = Math.abs(playbackRate - preset.speed) < 0.04;
                  return (
                    <button
                      key={preset.speed}
                      type="button"
                      onClick={() => {
                        onSelectSpeed?.(preset.speed);
                        setIsSpeedMenuOpen(false);
                      }}
                      style={{
                        display: 'flex',
                        alignItems: 'center',
                        justifyContent: 'space-between',
                        padding: '6px 8px',
                        background: 'none',
                        border: 'none',
                        outline: 'none',
                        color: isSelected ? '#ffffff' : 'rgba(255, 255, 255, 0.86)',
                        fontSize: '12.5px',
                        fontWeight: isSelected ? 600 : 500,
                        borderRadius: '6px',
                        cursor: 'pointer',
                        textAlign: 'left',
                        width: '100%',
                        transition: 'background-color 0.12s',
                      }}
                      className="hover:bg-white/10"
                    >
                      <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
                        <span style={{ opacity: isSelected ? 1 : 0.65, width: 34 }}>{preset.speed}x</span>
                        <span>{preset.label}</span>
                      </div>
                      {isSelected && <Check size={15} color="#ffffff" />}
                    </button>
                  );
                })}
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
