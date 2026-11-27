import React, { RefObject, useState, useRef, useEffect, useCallback } from 'react';
import { useTranslation } from 'react-i18next';
import {
  Volume2,
  Volume1,
  VolumeX,
  Settings,
  Check,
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
  isClosing?: boolean;
  videoProgressRef: RefObject<HTMLDivElement | null>;
  videoProgressFillRef: RefObject<HTMLDivElement | null>;
  videoTimeDisplayRef: RefObject<HTMLSpanElement | null>;
  videoRemainingDisplayRef?: RefObject<HTMLSpanElement | null>;
  showRemaining: boolean;
  onToggleRemaining: () => void;
  onTogglePlay: () => void;
  onToggleMute: () => void;
  onVolumeChange?: (newVolume: number) => void;
  onSelectSpeed?: (speed: number) => void;
  onProgressMouseDown: (e: React.MouseEvent<HTMLDivElement>) => void;
  onProgressTouchStart: (e: React.TouchEvent<HTMLDivElement>) => void;
  setIsVideoControlsHovered: (hovered: boolean) => void;
  setIsVideoProgressHovered: (hovered: boolean) => void;
}

const SPEED_MIN = 0.5;
const SPEED_MAX = 2.5;
const SPEED_SNAP_VALUES = [0.8, 1.0, 1.2, 1.5, 1.7, 2.0, 2.2];

function clampSpeedFromRatio(ratio: number): number {
  const raw = ratio * (SPEED_MAX - SPEED_MIN) + SPEED_MIN;
  let rounded = Math.round(raw * 10) / 10;
  for (const snap of SPEED_SNAP_VALUES) {
    if (Math.abs(rounded - snap) <= 0.05) {
      rounded = snap;
      break;
    }
  }
  return Math.max(SPEED_MIN, Math.min(SPEED_MAX, rounded));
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
  isClosing = false,
  videoProgressRef,
  videoProgressFillRef,
  videoTimeDisplayRef,
  videoRemainingDisplayRef,
  showRemaining,
  onToggleRemaining,
  onTogglePlay,
  onToggleMute,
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
  const [isSettingsHovered, setIsSettingsHovered] = useState(false);
  const [hoverSeek, setHoverSeek] = useState<{ ratio: number; time: number } | null>(null);
  const volumeTrackRef = useRef<HTMLDivElement>(null);
  const speedSliderTrackRef = useRef<HTMLDivElement>(null);
  const speedMenuRef = useRef<HTMLDivElement>(null);

  const speedPresets = [
    { speed: 0.5, shortLabel: '0.5x', label: t('mediaViewer.speedSlow', 'Медленно') },
    { speed: 1.0, shortLabel: '1x', label: t('mediaViewer.speedNormal', 'По умолчанию') },
    { speed: 1.2, shortLabel: '1.2x', label: t('mediaViewer.speedFast', 'Ускоренно') },
    { speed: 1.5, shortLabel: '1.5x', label: t('mediaViewer.speedFaster', 'Быстро') },
    { speed: 1.7, shortLabel: '1.7x', label: t('mediaViewer.speedVeryFast', 'Очень быстро') },
    { speed: 2.0, shortLabel: '2x', label: t('mediaViewer.speedSuperFast', 'Сверхбыстро') },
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

  const updateSpeedFromEvent = useCallback((clientX: number) => {
    if (!speedSliderTrackRef.current || !onSelectSpeed) return;
    const rect = speedSliderTrackRef.current.getBoundingClientRect();
    const ratio = Math.max(0, Math.min(1, (clientX - rect.left) / Math.max(1, rect.width)));
    onSelectSpeed(clampSpeedFromRatio(ratio));
  }, [onSelectSpeed]);

  const handleSpeedMouseDown = (e: React.MouseEvent<HTMLDivElement>) => {
    e.stopPropagation();
    updateSpeedFromEvent(e.clientX);
    const onMouseMove = (ev: MouseEvent) => updateSpeedFromEvent(ev.clientX);
    const onMouseUp = () => {
      window.removeEventListener('mousemove', onMouseMove);
      window.removeEventListener('mouseup', onMouseUp);
    };
    window.addEventListener('mousemove', onMouseMove);
    window.addEventListener('mouseup', onMouseUp);
  };

  const handleSpeedTouchStart = (e: React.TouchEvent<HTMLDivElement>) => {
    e.stopPropagation();
    if (e.touches[0]) updateSpeedFromEvent(e.touches[0].clientX);
    const onTouchMove = (ev: TouchEvent) => {
      if (ev.touches[0]) updateSpeedFromEvent(ev.touches[0].clientX);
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
  const visible = !isClosing && (!isPlaying || areControlsVisible || isVideoControlsHovered || isSpeedMenuOpen);
  const speedPercent = Math.max(0, Math.min(100, ((playbackRate - SPEED_MIN) / (SPEED_MAX - SPEED_MIN)) * 100));

  return (
    <div
      style={{
        position: 'fixed',
        bottom: carouselItemsLength > 1 ? 82 : 12,
        left: '50%',
        transform: 'translateX(-50%)',
        width: 'min(480px, calc(100% - 32px))',
        height: '72px',
        padding: '0',
        backgroundColor: 'rgba(33, 33, 33, 0.68)',
        backdropFilter: 'var(--tg-menu-backdrop-filter, blur(50px)) saturate(1.4)',
        WebkitBackdropFilter: 'var(--tg-menu-backdrop-filter, blur(50px)) saturate(1.4)',
        borderRadius: '12px',
        border: '1px solid rgba(255, 255, 255, 0.08)',
        outline: 'none',
        boxShadow: 'none',
        color: '#ffffff',
        opacity: visible ? 1 : 0,
        pointerEvents: visible ? 'auto' : 'none',
        transition: 'opacity 0.15s ease',
        zIndex: 120,
        boxSizing: 'border-box',
      }}
      onMouseEnter={() => setIsVideoControlsHovered(true)}
      onMouseLeave={() => setIsVideoControlsHovered(false)}
      onClick={(e) => e.stopPropagation()}
    >
      <div
        style={{
          position: 'absolute',
          left: '6px',
          top: '6px',
          display: 'flex',
          alignItems: 'center',
          gap: '3px',
          height: '32px',
        }}
      >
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
            width: '32px',
            height: '32px',
            borderRadius: '50%',
            opacity: isMuted ? 0.68 : 0.9,
            transition: 'opacity 0.15s, background-color 0.15s',
            padding: 0,
          }}
          className="hover:bg-white/10 hover:opacity-100"
        >
          {isMuted || currentVol === 0 ? <VolumeX size={18} /> : currentVol < 0.5 ? <Volume1 size={18} /> : <Volume2 size={18} />}
        </button>

        <div
          ref={volumeTrackRef}
          onMouseDown={handleVolumeMouseDown}
          onTouchStart={handleVolumeTouchStart}
          onMouseEnter={() => setIsVolumeHovered(true)}
          onMouseLeave={() => setIsVolumeHovered(false)}
          style={{
            position: 'relative',
            width: '75px',
            height: '14px',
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
              height: '3px',
              backgroundColor: 'rgba(255, 255, 255, 0.28)',
              borderRadius: '999px',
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
                  right: '-6px',
                  top: '50%',
                  width: '12px',
                  height: '12px',
                  borderRadius: '50%',
                  backgroundColor: '#ffffff',
                  opacity: isVolumeHovered ? 1 : 0.9,
                  transform: isVolumeHovered ? 'translateY(-50%) scale(1)' : 'translateY(-50%) scale(0.75)',
                  transition: 'opacity 0.12s ease, transform 0.12s ease',
                  pointerEvents: 'none',
                }}
              />
            </div>
          </div>
        </div>
      </div>

      <button
        type="button"
        onClick={onTogglePlay}
        aria-label={isPlaying ? t('mediaViewer.pause', 'Пауза') : t('mediaViewer.play', 'Воспроизведение')}
        style={{
          position: 'absolute',
          left: '50%',
          top: '2px',
          transform: 'translateX(-50%)',
          background: 'none',
          border: 'none',
          outline: 'none',
          color: '#ffffff',
          cursor: 'pointer',
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'center',
          width: '40px',
          height: '40px',
          borderRadius: '50%',
          padding: 0,
          opacity: 0.92,
          transition: 'opacity 0.15s ease, background-color 0.15s ease',
        }}
        className="hover:bg-white/10 hover:opacity-100"
      >
        <svg
          xmlns="http://www.w3.org/2000/svg"
          viewBox="0 0 512 512"
          style={{
            width: '22px',
            height: '22px',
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
              transition: 'transform 0.2s cubic-bezier(0.4, 0, 0.2, 1), opacity 0.18s ease',
            }}
          />
          <g
            fill="#ffffff"
            style={{
              transformOrigin: '256px 256px',
              transform: isPlaying ? 'scale(1) rotate(0deg)' : 'scale(0.5) rotate(-90deg)',
              opacity: isPlaying ? 1 : 0,
              transition: 'transform 0.2s cubic-bezier(0.4, 0, 0.2, 1), opacity 0.18s ease',
            }}
          >
            <rect x="120" y="72" width="96" height="368" rx="36" ry="36" />
            <rect x="296" y="72" width="96" height="368" rx="36" ry="36" />
          </g>
        </svg>
      </button>

      <div
        ref={speedMenuRef}
        style={{
          position: 'absolute',
          right: '8px',
          top: '6px',
          display: 'flex',
          alignItems: 'center',
          height: '32px',
        }}
      >
        <button
          type="button"
          onClick={() => setIsSpeedMenuOpen((prev) => !prev)}
          onMouseEnter={() => setIsSettingsHovered(true)}
          onMouseLeave={() => setIsSettingsHovered(false)}
          aria-label={t('mediaViewer.playbackSpeed', 'Скорость воспроизведения')}
          style={{
            background: isSpeedMenuOpen ? 'rgba(255, 255, 255, 0.16)' : 'none',
            border: 'none',
            outline: 'none',
            color: playbackRate !== 1 ? 'var(--accent-color, #9b7dd4)' : '#ffffff',
            cursor: 'pointer',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            width: '32px',
            height: '32px',
            borderRadius: '50%',
            opacity: isSpeedMenuOpen || playbackRate !== 1 ? 1 : 0.9,
            padding: 0,
            transition: 'opacity 0.15s, background-color 0.15s',
          }}
          className="hover:bg-white/10 hover:opacity-100"
        >
          <Settings
            size={17}
            style={{
              transform: isSettingsHovered || isSpeedMenuOpen ? 'rotate(90deg)' : 'rotate(0deg)',
              transition: 'transform 0.35s cubic-bezier(0.22, 1, 0.36, 1)',
            }}
          />
        </button>

        {isSpeedMenuOpen && (
          <div
            style={{
              position: 'absolute',
              bottom: 'calc(100% + 10px)',
              right: 0,
              width: '220px',
              padding: '4px 0 6px 0',
              backgroundColor: 'rgba(33, 33, 33, 0.72)',
              backdropFilter: 'var(--tg-menu-backdrop-filter, blur(50px)) saturate(1.4)',
              WebkitBackdropFilter: 'var(--tg-menu-backdrop-filter, blur(50px)) saturate(1.4)',
              borderRadius: '14px',
              border: '1px solid rgba(255, 255, 255, 0.08)',
              outline: 'none',
              boxShadow: '0 8px 32px rgba(0, 0, 0, 0.42)',
              zIndex: 1000,
              display: 'flex',
              flexDirection: 'column',
            }}
            onClick={(e) => e.stopPropagation()}
          >
            <div
              style={{
                display: 'flex',
                alignItems: 'center',
                gap: '10px',
                padding: '9px 14px 9px 12px',
              }}
            >
              <span
                style={{
                  fontSize: '12px',
                  fontWeight: 600,
                  color: '#ffffff',
                  minWidth: '34px',
                  textAlign: 'center',
                  fontVariantNumeric: 'tabular-nums',
                }}
              >
                {playbackRate.toFixed(1)}x
              </span>

              <div
                ref={speedSliderTrackRef}
                onMouseDown={handleSpeedMouseDown}
                onTouchStart={handleSpeedTouchStart}
                aria-label={t('mediaViewer.playbackSpeed', 'Скорость воспроизведения')}
                style={{
                  position: 'relative',
                  flex: 1,
                  height: '18px',
                  display: 'flex',
                  alignItems: 'center',
                  cursor: 'pointer',
                  userSelect: 'none',
                }}
              >
                <div
                  style={{
                    position: 'relative',
                    width: '100%',
                    height: '6px',
                    backgroundColor: 'rgba(255, 255, 255, 0.14)',
                    borderRadius: '999px',
                    overflow: 'hidden',
                  }}
                >
                  <div
                    style={{
                      position: 'absolute',
                      top: 0,
                      left: 0,
                      height: '100%',
                      width: `${speedPercent}%`,
                      backgroundColor: 'var(--accent-color, #9b7dd4)',
                      borderRadius: '999px',
                    }}
                  />
                </div>
              </div>
            </div>

            <div
              style={{
                height: '1px',
                backgroundColor: 'rgba(255, 255, 255, 0.08)',
                margin: '2px 0 4px 0',
              }}
            />

            <div style={{ display: 'flex', flexDirection: 'column' }}>
              {speedPresets.map((preset) => {
                const isSelected = Math.abs(playbackRate - preset.speed) < 0.05;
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
                      padding: '7px 14px',
                      background: 'none',
                      border: 'none',
                      outline: 'none',
                      color: isSelected ? '#ffffff' : 'rgba(255, 255, 255, 0.88)',
                      fontSize: '13px',
                      fontWeight: 400,
                      cursor: 'pointer',
                      textAlign: 'left',
                      width: '100%',
                      transition: 'background-color 0.12s',
                    }}
                    className="hover:bg-white/10"
                  >
                    <div style={{ display: 'flex', alignItems: 'center', gap: '12px' }}>
                      <span
                        style={{
                          display: 'inline-flex',
                          alignItems: 'center',
                          justifyContent: 'center',
                          minWidth: '30px',
                          fontSize: '11.5px',
                          fontWeight: 600,
                          color: isSelected ? 'var(--accent-color, #9b7dd4)' : 'rgba(255, 255, 255, 0.60)',
                          fontVariantNumeric: 'tabular-nums',
                        }}
                      >
                        {preset.shortLabel}
                      </span>
                      <span>{preset.label}</span>
                    </div>
                    {isSelected && <Check size={16} color="var(--accent-color, #9b7dd4)" strokeWidth={2.4} />}
                  </button>
                );
              })}
            </div>
          </div>
        )}
      </div>

      <div
        style={{
          position: 'absolute',
          left: '14px',
          right: '14px',
          top: '44px',
          height: '18px',
          display: 'flex',
          alignItems: 'center',
          gap: '10px',
        }}
      >
        <span
          ref={videoTimeDisplayRef}
          style={{
            fontSize: '12px',
            fontWeight: 600,
            color: 'rgba(255, 255, 255, 0.85)',
            fontVariantNumeric: 'tabular-nums',
            minWidth: '34px',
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
            height: '14px',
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
                bottom: '20px',
                left: `${hoverSeek.ratio * 100}%`,
                transform: 'translateX(-50%)',
                padding: '2px 7px',
                borderRadius: '6px',
                backgroundColor: 'rgba(33, 33, 33, 0.72)',
                backdropFilter: 'var(--tg-menu-backdrop-filter, blur(50px)) saturate(1.4)',
                WebkitBackdropFilter: 'var(--tg-menu-backdrop-filter, blur(50px)) saturate(1.4)',
                border: '1px solid rgba(255, 255, 255, 0.08)',
                color: '#ffffff',
                fontSize: '11px',
                fontWeight: 600,
                fontVariantNumeric: 'tabular-nums',
                whiteSpace: 'nowrap',
                pointerEvents: 'none',
              }}
            >
              {formatVideoTime(hoverSeek.time)}
            </div>
          )}

          <div
            style={{
              position: 'relative',
              width: '100%',
              height: '3px',
              backgroundColor: 'rgba(255, 255, 255, 0.28)',
              borderRadius: '999px',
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
                  backgroundColor: 'rgba(255, 255, 255, 0.35)',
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
                  right: '-6px',
                  top: '50%',
                  width: '12px',
                  height: '12px',
                  borderRadius: '50%',
                  backgroundColor: '#ffffff',
                  opacity: 1,
                  transform: isVideoProgressHovered ? 'translateY(-50%) scale(1)' : 'translateY(-50%) scale(0.84)',
                  transition: 'transform 0.12s ease',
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
            fontSize: '12px',
            fontWeight: 600,
            color: 'rgba(255, 255, 255, 0.85)',
            fontVariantNumeric: 'tabular-nums',
            minWidth: '40px',
            textAlign: 'right',
            cursor: 'pointer',
            userSelect: 'none',
          }}
        >
          {showRemaining ? `\u2212${formatVideoTime(Math.max(0, duration - currentTime))}` : formatVideoTime(duration || 0)}
        </span>
      </div>
    </div>
  );
};
