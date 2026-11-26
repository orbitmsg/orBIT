import React, { useRef, useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { useChatStore } from '../../../store/useChatStore';
import { SendIcon, MicIcon } from './MessageInputIcons';
import { TDesktopBlobs } from '../../../utils/tdesktopBlobs';

interface MessageInputVoiceRecorderProps {
  recordingTime: number;
  recordingAmplitude?: number;
  isLocked: boolean;
  isCancelIntent?: boolean;
  lockProgress: number;
  onCancel?: () => void;
  onStop: () => void;
}

const formatDurationWithCentiseconds = (totalSeconds: number) => {
  const totalCs = Math.floor(Math.max(0, totalSeconds) * 100);
  const m = Math.floor(totalCs / 6000);
  const s = Math.floor((totalCs % 6000) / 100);
  const cs = totalCs % 100;
  return `${m.toString().padStart(2, '0')}:${s.toString().padStart(2, '0')},${cs.toString().padStart(2, '0')}`;
};

const RECORD_BLOB_MAX_LEVEL = 65;
const RECORD_BLOB_ALPHA = 76 / 255;
const RECORD_BLOB_MAX_SPEED = 5.0;
const RECORD_BLOB_LEVEL_DURATION = 100 + 500 * 0.33;
const RECORD_BLOBS_SCALE_ENTER_DURATION = 250;
const RECORD_COLOR_TRANSITION_DURATION = 200;
const RECORD_STATE_MORPH_DURATION = 200;
const RECORD_MAIN_BLOB_MIN_RADIUS = 19;
const RECORD_MAIN_BLOB_MAX_RADIUS = 29;
const RECORD_CANVAS_SIZE = 120;

const createRecordBlobs = () =>
  new TDesktopBlobs(
    [
      {
        segmentsCount: 9,
        minScale: 0.605229,
        minRadius: 34,
        maxRadius: 42,
        speedScale: 1,
        alpha: RECORD_BLOB_ALPHA,
        maxSpeed: RECORD_BLOB_MAX_SPEED,
      },
      {
        segmentsCount: 12,
        minScale: 0.553943,
        minRadius: 37,
        maxRadius: 46,
        speedScale: 1,
        alpha: RECORD_BLOB_ALPHA,
        maxSpeed: RECORD_BLOB_MAX_SPEED,
      },
    ],
    RECORD_BLOB_LEVEL_DURATION,
    RECORD_BLOB_MAX_LEVEL
  );

const parseColorToRgb = (color: string): [number, number, number] => {
  const c = color.trim();
  if (c.startsWith('#')) {
    const hex = c.slice(1);
    if (hex.length === 6) {
      const n = parseInt(hex, 16);
      return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
    }
    if (hex.length === 3) {
      return [
        parseInt(hex[0] + hex[0], 16),
        parseInt(hex[1] + hex[1], 16),
        parseInt(hex[2] + hex[2], 16),
      ];
    }
  }
  const match = c.match(/rgba?\((\d+)[,\s]+(\d+)[,\s]+(\d+)/i);
  if (match) {
    return [Number(match[1]), Number(match[2]), Number(match[3])];
  }
  return [124, 58, 237];
};

const lerpColorRgb = (a: [number, number, number], b: [number, number, number], t: number): string => {
  const k = Math.max(0, Math.min(1, t));
  const r = Math.round(a[0] + (b[0] - a[0]) * k);
  const g = Math.round(a[1] + (b[1] - a[1]) * k);
  const bl = Math.round(a[2] + (b[2] - a[2]) * k);
  return `rgb(${r}, ${g}, ${bl})`;
};

const resolveRecordBlobColor = (): string => {
  if (typeof document === 'undefined') return '#7C3AED';
  const val = getComputedStyle(document.documentElement).getPropertyValue('--accent-color').trim();
  return val || '#7C3AED';
};

export const MessageInputVoiceRecorder: React.FC<MessageInputVoiceRecorderProps> = ({
  recordingTime,
  recordingAmplitude = 0,
  isLocked,
  isCancelIntent = false,
  lockProgress,
  onCancel,
  onStop,
}) => {
  const { t } = useTranslation();
  const chatElementAnimations = useChatStore((state) => state.chatElementAnimations);
  const waveCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const redDotRef = useRef<HTMLSpanElement | null>(null);
  const iconWrapRef = useRef<HTMLSpanElement | null>(null);
  const lockCapsuleRef = useRef<HTMLDivElement | null>(null);
  const lockArcRef = useRef<SVGPathElement | null>(null);
  const lockArrowRef = useRef<SVGSVGElement | null>(null);
  const recordBlobsRef = useRef<TDesktopBlobs | null>(null);
  const blobsLastUpdateRef = useRef<number>(0);
  const startedAtRef = useRef<number>(0);
  const ampRef = useRef(recordingAmplitude);
  const cancelIntentRef = useRef(isCancelIntent);
  const lockTargetProgressRef = useRef(lockProgress);
  const lockAnimProgressRef = useRef(lockProgress);
  const lockedRef = useRef(isLocked);
  const colorProgressRef = useRef(isCancelIntent ? 0 : 1);
  const lastColorTickRef = useRef<number>(0);
  const [displayedLocked, setDisplayedLocked] = useState(isLocked);
  const iconMorphStartRef = useRef<number | null>(null);
  const targetLockedRef = useRef(isLocked);
  const displayedLockedRef = useRef(isLocked);

  useEffect(() => {
    ampRef.current = recordingAmplitude;
    recordBlobsRef.current?.setLevel(recordingAmplitude || 0);
  }, [recordingAmplitude]);

  useEffect(() => {
    cancelIntentRef.current = isCancelIntent;
  }, [isCancelIntent]);

  useEffect(() => {
    lockTargetProgressRef.current = Math.max(0, Math.min(1, lockProgress || 0));
  }, [lockProgress]);

  useEffect(() => {
    lockedRef.current = isLocked;
  }, [isLocked]);

  useEffect(() => {
    if (isLocked === targetLockedRef.current) return;
    targetLockedRef.current = isLocked;
    if (chatElementAnimations === false) {
      displayedLockedRef.current = isLocked;
      setDisplayedLocked(isLocked);
      if (iconWrapRef.current) {
        iconWrapRef.current.style.transform = isLocked ? 'translate(2px, 0px) scale(1)' : 'scale(1)';
      }
      return;
    }
    iconMorphStartRef.current = performance.now();
  }, [isLocked, chatElementAnimations]);

  useEffect(() => {
    const canvas = waveCanvasRef.current;
    if (chatElementAnimations === false) {
      if (canvas) {
        const ctx = canvas.getContext('2d');
        if (ctx) {
          const dpr = typeof window !== 'undefined' ? Math.min(window.devicePixelRatio || 1, 2) : 1;
          const targetSize = Math.round(RECORD_CANVAS_SIZE * dpr);
          if (canvas.width !== targetSize || canvas.height !== targetSize) {
            canvas.width = targetSize;
            canvas.height = targetSize;
          }
          ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
          ctx.clearRect(0, 0, RECORD_CANVAS_SIZE, RECORD_CANVAS_SIZE);
          ctx.fillStyle = isCancelIntent ? '#ef4444' : resolveRecordBlobColor();
          ctx.beginPath();
          ctx.arc(RECORD_CANVAS_SIZE / 2, RECORD_CANVAS_SIZE / 2, RECORD_MAIN_BLOB_MIN_RADIUS, 0, Math.PI * 2);
          ctx.fill();
        }
      }
      return;
    }

    if (!recordBlobsRef.current) {
      recordBlobsRef.current = createRecordBlobs();
    }
    const blobs = recordBlobsRef.current;
    blobs.resetLevel();
    blobs.setLevel(ampRef.current || 0);
    startedAtRef.current = performance.now();
    blobsLastUpdateRef.current = startedAtRef.current;
    lastColorTickRef.current = startedAtRef.current;

    let animId: number | null = null;

    const render = (now: number) => {
      const targetCanvas = waveCanvasRef.current;
      if (!targetCanvas) return;

      const dt = blobsLastUpdateRef.current > 0 ? (now - blobsLastUpdateRef.current) : 16;
      blobsLastUpdateRef.current = now;
      blobs.updateLevel(dt);

      const colorTarget = cancelIntentRef.current ? 0 : 1;
      const colorStep = (now - lastColorTickRef.current) / RECORD_COLOR_TRANSITION_DURATION;
      lastColorTickRef.current = now;
      if (colorProgressRef.current < colorTarget) {
        colorProgressRef.current = Math.min(1, colorProgressRef.current + colorStep);
      } else if (colorProgressRef.current > colorTarget) {
        colorProgressRef.current = Math.max(0, colorProgressRef.current - colorStep);
      }

      if (redDotRef.current) {
        const dotPulse = Math.abs(Math.sin((now - startedAtRef.current) / 400));
        redDotRef.current.style.opacity = String(Math.max(0.15, 1 - dotPulse));
      }

      if (!lockedRef.current && lockCapsuleRef.current) {
        const showRaw = Math.min(1, Math.max(0, (now - startedAtRef.current) / 180));
        const showEase = 1 - Math.pow(1 - showRaw, 3);
        const targetLock = lockTargetProgressRef.current;
        const step = Math.min(1, Math.max(0.08, dt * 0.022));
        lockAnimProgressRef.current += (targetLock - lockAnimProgressRef.current) * step;
        if (Math.abs(targetLock - lockAnimProgressRef.current) < 0.002) {
          lockAnimProgressRef.current = targetLock;
        }
        const p = Math.max(0, Math.min(1, lockAnimProgressRef.current));
        const capHeight = 40 + (1 - p) * 44;
        const slideUpY = (1 - showEase) * 24 - p * 8;
        const appearScale = 0.84 + 0.16 * showEase;
        lockCapsuleRef.current.style.height = `${capHeight.toFixed(1)}px`;
        lockCapsuleRef.current.style.opacity = String(showEase);
        lockCapsuleRef.current.style.transform = `translateY(${slideUpY.toFixed(2)}px) scale(${appearScale.toFixed(3)})`;
        if (lockArrowRef.current) {
          lockArrowRef.current.style.opacity = String(Math.max(0, 1 - p));
        }
        if (lockArcRef.current) {
          const arcDeg = p > 0 && p < 1 ? 15 * p : 0;
          lockArcRef.current.style.transform = `rotate(${arcDeg.toFixed(2)}deg)`;
        }
      }

      if (iconMorphStartRef.current !== null) {
        const p = Math.min(1, (now - iconMorphStartRef.current) / RECORD_STATE_MORPH_DURATION);
        if (p >= 0.5 && displayedLockedRef.current !== targetLockedRef.current) {
          displayedLockedRef.current = targetLockedRef.current;
          setDisplayedLocked(targetLockedRef.current);
        }
        const scale = (Math.cos(Math.PI * 2 * p) + 1) * 0.5;
        if (iconWrapRef.current) {
          const offset = displayedLockedRef.current ? 'translate(2px, 0px) ' : '';
          iconWrapRef.current.style.transform = `${offset}scale(${scale})`;
        }
        if (p >= 1) {
          iconMorphStartRef.current = null;
          if (iconWrapRef.current) {
            const offset = displayedLockedRef.current ? 'translate(2px, 0px) ' : '';
            iconWrapRef.current.style.transform = `${offset}scale(1)`;
          }
        }
      }

      const showProgress = Math.min(1, Math.max(0, (now - startedAtRef.current) / RECORD_BLOBS_SCALE_ENTER_DURATION));
      const dpr = typeof window !== 'undefined' ? Math.min(window.devicePixelRatio || 1, 2) : 1;
      const targetSize = Math.round(RECORD_CANVAS_SIZE * dpr);
      if (targetCanvas.width !== targetSize || targetCanvas.height !== targetSize) {
        targetCanvas.width = targetSize;
        targetCanvas.height = targetSize;
      }

      const ctx = targetCanvas.getContext('2d');
      if (ctx) {
        const center = RECORD_CANVAS_SIZE / 2;
        const activeRgb = parseColorToRgb(resolveRecordBlobColor());
        const cancelRgb: [number, number, number] = [239, 68, 68];
        const fillColor = lerpColorRgb(cancelRgb, activeRgb, colorProgressRef.current);

        ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
        ctx.clearRect(0, 0, RECORD_CANVAS_SIZE, RECORD_CANVAS_SIZE);

        blobs.paint(ctx, center, center, fillColor, showProgress);

        const mainRadius = (
          RECORD_MAIN_BLOB_MIN_RADIUS +
          (RECORD_MAIN_BLOB_MAX_RADIUS - RECORD_MAIN_BLOB_MIN_RADIUS) * blobs.currentLevel()
        ) * showProgress;

        ctx.save();
        ctx.fillStyle = fillColor;
        ctx.beginPath();
        ctx.arc(center, center, Math.max(0, mainRadius), 0, Math.PI * 2);
        ctx.fill();
        ctx.restore();
      }

      animId = requestAnimationFrame(render);
    };

    animId = requestAnimationFrame(render);

    return () => {
      if (animId !== null) cancelAnimationFrame(animId);
      blobs.resetLevel();
      if (waveCanvasRef.current) {
        const ctx = waveCanvasRef.current.getContext('2d');
        if (ctx) ctx.clearRect(0, 0, waveCanvasRef.current.width, waveCanvasRef.current.height);
      }
    };
  }, [chatElementAnimations]);

  return (
    <div
      className="td-record-bar-enter"
      style={{
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'space-between',
        width: '100%',
        height: '48px',
        minHeight: '48px',
        backgroundColor: 'var(--tg-menu-bg, rgba(33, 33, 33, 0.78))',
        backdropFilter: 'var(--tg-menu-backdrop-filter, blur(50px)) saturate(1.4)',
        WebkitBackdropFilter: 'var(--tg-menu-backdrop-filter, blur(50px)) saturate(1.4)',
        borderRadius: '9999px',
        padding: '4px 5px 4px 16px',
        boxSizing: 'border-box',
        position: 'relative',
        overflow: 'visible',
        boxShadow: 'var(--tg-menu-shadow, 0 2px 10px rgba(0, 0, 0, 0.2))',
      }}
    >
      <div style={{ display: 'flex', alignItems: 'center', gap: '12px', flexShrink: 0 }}>
        <span
          ref={redDotRef}
          style={{
            width: '10px',
            height: '10px',
            borderRadius: '50%',
            backgroundColor: '#ef4444',
            display: 'inline-block',
            willChange: 'opacity',
          }}
        />
        <span
          style={{
            color: 'var(--text-main)',
            fontSize: '13.5px',
            fontWeight: 600,
            fontVariantNumeric: 'tabular-nums',
            letterSpacing: '0.01em',
          }}
        >
          {formatDurationWithCentiseconds(recordingTime)}
        </span>
      </div>

      <div
        style={{
          position: 'absolute',
          left: '50%',
          transform: 'translateX(-50%)',
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'center',
          pointerEvents: isLocked ? 'auto' : 'none',
        }}
      >
        <div
          style={{
            color: isCancelIntent ? '#ef4444' : 'var(--text-dim, #8e9aa8)',
            fontSize: '13px',
            whiteSpace: 'nowrap',
            userSelect: 'none',
            lineHeight: '40px',
            opacity: isLocked ? 0 : 1,
            transform: isLocked ? 'scale(0.92)' : 'scale(1)',
            transition: 'color 180ms ease, opacity 150ms ease, transform 150ms ease',
            pointerEvents: 'none',
          }}
        >
          {t('chatWindow.release_outside_to_cancel', 'Для отмены отпустите курсор вне поля')}
        </div>

        <button
          type="button"
          tabIndex={isLocked ? 0 : -1}
          onClick={isLocked ? onCancel : undefined}
          aria-label={t('chatWindow.cancel_recording', 'Отмена')}
          style={{
            position: 'absolute',
            minWidth: '100px',
            background: 'none',
            border: 'none',
            outline: 'none',
            boxShadow: 'none',
            color: 'var(--accent-text, var(--accent-color, #5288c1))',
            fontSize: '13.5px',
            fontWeight: 600,
            cursor: isLocked ? 'pointer' : 'default',
            padding: '4px 16px',
            borderRadius: '9999px',
            transition: 'background-color 150ms ease, opacity 160ms ease, transform 160ms cubic-bezier(0.2, 0, 0, 1)',
            height: '32px',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            opacity: isLocked ? 1 : 0,
            transform: isLocked ? 'scale(1)' : 'scale(0.88)',
            pointerEvents: isLocked ? 'auto' : 'none',
          }}
          onMouseEnter={(e) => {
            if (isLocked) {
              e.currentTarget.style.backgroundColor = 'color-mix(in srgb, var(--accent-color, #5288c1) 12%, transparent)';
            }
          }}
          onMouseLeave={(e) => {
            e.currentTarget.style.backgroundColor = 'transparent';
          }}
        >
          {t('chatWindow.cancel_recording', 'Отмена')}
        </button>
      </div>

      <div style={{ position: 'relative', display: 'flex', alignItems: 'center', justifyContent: 'center', overflow: 'visible', width: '38px', height: '38px', flexShrink: 0 }}>
        {!isLocked && (
          <div
            ref={lockCapsuleRef}
            style={{
              position: 'absolute',
              bottom: '52px',
              right: '-1px',
              width: '40px',
              height: '84px',
              borderRadius: '9999px',
              backgroundColor: 'var(--tg-menu-bg, rgba(33, 33, 33, 0.78))',
              backdropFilter: 'var(--tg-menu-backdrop-filter, blur(50px)) saturate(1.4)',
              WebkitBackdropFilter: 'var(--tg-menu-backdrop-filter, blur(50px)) saturate(1.4)',
              border: 'none',
              boxShadow: 'var(--tg-menu-shadow, 0 2px 10px rgba(0, 0, 0, 0.2))',
              display: 'flex',
              flexDirection: 'column',
              alignItems: 'center',
              justifyContent: 'space-between',
              padding: '10px 0 8px 0',
              boxSizing: 'border-box',
              pointerEvents: 'none',
              overflow: 'hidden',
              transformOrigin: 'center bottom',
              willChange: 'transform, height, opacity',
              zIndex: 50,
            }}
          >
            <svg
              width="20"
              height="20"
              viewBox="0 0 22 24"
              fill="none"
              style={{ overflow: 'visible', flexShrink: 0 }}
            >
              <rect x="4" y="11" width="14" height="9" rx="2.5" fill="var(--text-dim, #8e9aa8)" />
              <path
                ref={lockArcRef}
                d="M15 11V8a4 4 0 0 0-8 0v2"
                stroke="var(--text-dim, #8e9aa8)"
                strokeWidth="2"
                strokeLinecap="round"
                strokeLinejoin="round"
                style={{
                  transformOrigin: '15px 11px',
                }}
              />
            </svg>
            <svg
              ref={lockArrowRef}
              width="14"
              height="8"
              viewBox="0 0 14 8"
              fill="none"
              style={{ animation: 'orbitaChevronFloat 1.2s infinite ease-in-out', flexShrink: 0 }}
            >
              <path
                d="M2 6.5L7 1.5L12 6.5"
                stroke="var(--text-dim, #8e9aa8)"
                strokeWidth="2"
                strokeLinecap="round"
                strokeLinejoin="round"
              />
            </svg>
          </div>
        )}

        <div
          className="orbita-voice-btn-wrap"
          style={{
            position: 'relative',
            transform: `translateY(${!isLocked ? -Math.min(lockProgress * 14, 10) : 0}px)`,
            transition: 'transform 0.05s ease-out',
            overflow: 'visible',
            width: '38px',
            height: '38px',
          }}
        >
          <canvas
            ref={waveCanvasRef}
            style={{
              position: 'absolute',
              top: '-41px',
              left: '-41px',
              width: '120px',
              height: '120px',
              pointerEvents: 'none',
              zIndex: 1,
            }}
          />

          <button
            type="button"
            tabIndex={-1}
            onClick={isLocked ? onStop : undefined}
            aria-label={
              isLocked
                ? t('chatWindow.send_voice_message', 'Отправить голосовое сообщение')
                : t('chatWindow.voice_message', 'Голосовое сообщение')
            }
            style={{
              position: 'relative',
              zIndex: 2,
              width: '38px',
              height: '38px',
              borderRadius: '50%',
              backgroundColor: 'transparent',
              color: '#ffffff',
              border: 'none',
              outline: 'none',
              boxShadow: 'none',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              cursor: isLocked ? 'pointer' : 'default',
              padding: 0,
              flexShrink: 0,
            }}
          >
            {displayedLocked ? (
              <span ref={iconWrapRef} style={{ display: 'inline-flex', transform: 'translate(2px, 0px) scale(1)', willChange: 'transform' }}>
                <SendIcon />
              </span>
            ) : (
              <span ref={iconWrapRef} style={{ display: 'inline-flex', transform: 'scale(1)', willChange: 'transform' }}>
                <MicIcon />
              </span>
            )}
          </button>
        </div>
      </div>
    </div>
  );
};
