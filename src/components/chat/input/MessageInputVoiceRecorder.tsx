import React, { useRef, useEffect } from 'react';
import { useTranslation } from 'react-i18next';
import { useChatStore } from '../../../store/useChatStore';
import { SendIcon, MicIcon } from './MessageInputIcons';
import { TDesktopBlobs } from '../../../utils/tdesktopBlobs';

interface MessageInputVoiceRecorderProps {
  recordingTime: number;
  recordingAmplitude?: number;
  isLocked: boolean;
  lockProgress: number;
  onCancel?: () => void;
  onStop: () => void;
}

const formatDurationWithTenths = (totalSeconds: number) => {
  const totalTenths = Math.floor(Math.max(0, totalSeconds) * 10);
  const m = Math.floor(totalTenths / 600);
  const s = Math.floor((totalTenths % 600) / 10);
  const tenths = totalTenths % 10;
  return `${m.toString().padStart(2, '0')}:${s.toString().padStart(2, '0')},${tenths}`;
};

const RECORD_BLOB_MAX_LEVEL = 65;
const RECORD_BLOB_ALPHA = 76 / 255;
const RECORD_BLOB_MAX_SPEED = 5.0;
const RECORD_BLOB_LEVEL_DURATION = 100 + 500 * 0.33;
const RECORD_BLOBS_SCALE_ENTER_DURATION = 250;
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

const resolveRecordBlobColor = (): string => {
  if (typeof document === 'undefined') return '#7C3AED';
  const val = getComputedStyle(document.documentElement).getPropertyValue('--accent-color').trim();
  return val || '#7C3AED';
};

export const MessageInputVoiceRecorder: React.FC<MessageInputVoiceRecorderProps> = ({
  recordingTime,
  recordingAmplitude = 0,
  isLocked,
  lockProgress,
  onCancel,
  onStop,
}) => {
  const { t } = useTranslation();
  const chatElementAnimations = useChatStore((state) => state.chatElementAnimations);
  const waveCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const recordBlobsRef = useRef<TDesktopBlobs | null>(null);
  const blobsLastUpdateRef = useRef<number>(0);
  const startedAtRef = useRef<number>(0);
  const ampRef = useRef(recordingAmplitude);

  useEffect(() => {
    ampRef.current = recordingAmplitude;
    recordBlobsRef.current?.setLevel(recordingAmplitude || 0);
  }, [recordingAmplitude]);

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
          ctx.fillStyle = resolveRecordBlobColor();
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

    let animId: number | null = null;

    const render = (now: number) => {
      const targetCanvas = waveCanvasRef.current;
      if (!targetCanvas) return;

      const dt = blobsLastUpdateRef.current > 0 ? (now - blobsLastUpdateRef.current) : 16;
      blobsLastUpdateRef.current = now;
      blobs.updateLevel(dt);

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
        const fillColor = resolveRecordBlobColor();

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
      style={{
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'space-between',
        width: '100%',
        height: '48px',
        minHeight: '48px',
        backgroundColor: '#212121',
        borderRadius: '9999px',
        padding: '4px 5px 4px 16px',
        boxSizing: 'border-box',
        position: 'relative',
        overflow: 'visible',
        boxShadow: '0 2px 10px rgba(0, 0, 0, 0.2)',
      }}
    >
      <div style={{ display: 'flex', alignItems: 'center', gap: '8px', flexShrink: 0 }}>
        <span
          style={{
            width: '8px',
            height: '8px',
            borderRadius: '50%',
            backgroundColor: '#ef4444',
            display: 'inline-block',
            animation: 'pulse 1s infinite',
          }}
        />
        <span
          style={{
            color: 'var(--text-main)',
            fontSize: '14.5px',
            fontWeight: 600,
            fontVariantNumeric: 'tabular-nums',
          }}
        >
          {formatDurationWithTenths(recordingTime)}
        </span>
      </div>

      {!isLocked ? (
        <div
          style={{
            position: 'absolute',
            left: '50%',
            transform: 'translateX(-50%)',
            color: 'var(--text-dim, #8e9aa8)',
            fontSize: '13px',
            whiteSpace: 'nowrap',
            pointerEvents: 'none',
            userSelect: 'none',
            lineHeight: '40px',
          }}
        >
          {t('chatWindow.release_outside_to_cancel', 'Для отмены отпустите курсор вне поля')}
        </div>
      ) : (
        <button
          type="button"
          tabIndex={-1}
          onClick={onCancel}
          aria-label={t('chatWindow.cancel_recording', 'Отмена')}
          style={{
            position: 'absolute',
            left: '50%',
            transform: 'translateX(-50%)',
            background: 'none',
            border: 'none',
            outline: 'none',
            boxShadow: 'none',
            color: 'var(--accent-color, #7C3AED)',
            fontSize: '13.5px',
            fontWeight: 600,
            cursor: 'pointer',
            padding: '4px 12px',
            borderRadius: '6px',
            transition: 'background-color 0.15s ease',
            height: '28px',
            display: 'flex',
            alignItems: 'center',
          }}
          onMouseEnter={(e) => {
            e.currentTarget.style.backgroundColor = 'color-mix(in srgb, var(--accent-color, #7C3AED) 12%, transparent)';
          }}
          onMouseLeave={(e) => {
            e.currentTarget.style.backgroundColor = 'transparent';
          }}
        >
          {t('chatWindow.cancel_recording', 'Отмена')}
        </button>
      )}

      <div style={{ position: 'relative', display: 'flex', alignItems: 'center', justifyContent: 'center', overflow: 'visible', width: '38px', height: '38px', flexShrink: 0 }}>
        {!isLocked && (
          <div
            style={{
              position: 'absolute',
              bottom: '52px',
              right: '-2px',
              width: '42px',
              height: '84px',
              borderRadius: '9999px',
              backgroundColor: 'var(--surface-container-high, #27303c)',
              border: 'none',
              boxShadow: 'none',
              display: 'flex',
              flexDirection: 'column',
              alignItems: 'center',
              justifyContent: 'space-between',
              padding: '12px 0 8px 0',
              boxSizing: 'border-box',
              pointerEvents: 'none',
              zIndex: 50,
            }}
          >
            <svg
              width="20"
              height="24"
              viewBox="0 0 22 26"
              fill="none"
              style={{ overflow: 'visible' }}
            >
              <rect x="2.5" y="11" width="17" height="12" rx="3.5" fill="#8e9aa8" />
              <path
                d={`M6 11V6a5 5 0 0 1 10 0V${Math.max(5, 11 - lockProgress * 6.5)}`}
                stroke="#8e9aa8"
                strokeWidth="2.4"
                strokeLinecap="round"
                strokeLinejoin="round"
                style={{
                  transformOrigin: '6px 11px',
                  transform: `translateY(-${lockProgress * 4}px) rotate(${lockProgress * -8}deg)`,
                  transition: 'all 0.05s ease-out',
                }}
              />
            </svg>
            <svg
              width="14"
              height="8"
              viewBox="0 0 14 8"
              fill="none"
              style={{ animation: 'orbitaChevronFloat 1.2s infinite ease-in-out' }}
            >
              <path
                d="M2 6.5L7 1.5L12 6.5"
                stroke="#606d7d"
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
            {isLocked ? (
              <span style={{ display: 'inline-flex', transform: 'translate(1px, 1px) scale(0.85)' }}>
                <SendIcon />
              </span>
            ) : (
              <span style={{ display: 'inline-flex', transform: 'scale(0.85)' }}>
                <MicIcon />
              </span>
            )}
          </button>
        </div>
      </div>
    </div>
  );
};
