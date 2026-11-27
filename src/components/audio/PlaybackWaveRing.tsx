import React, { useEffect, useRef } from 'react';
import { TDesktopBlobs } from '../../utils/tdesktopBlobs';
import { useChatStore } from '../../store/useChatStore';
import { appVisibility } from '../../utils/appVisibility';

interface PlaybackWaveRingProps {
  isPlaying: boolean;
  size: number;
  isOwn?: boolean;
  color?: string;
}

const BLOB_ALPHA = 0.28;
const BLOB_MAX_SPEED = 2.5;
const BLOB_LEVEL_DURATION = 100 + 500 * 0.33;
const BLOB_IDLE_LEVEL = 0.48;

const createPlaybackBlobs = (baseRadius: number) =>
  new TDesktopBlobs(
    [
      {
        segmentsCount: 6,
        minScale: 0.88,
        minRadius: baseRadius + 1,
        maxRadius: baseRadius + 7,
        speedScale: 1,
        alpha: BLOB_ALPHA,
        maxSpeed: BLOB_MAX_SPEED,
      },
      {
        segmentsCount: 8,
        minScale: 0.85,
        minRadius: baseRadius + 3,
        maxRadius: baseRadius + 10,
        speedScale: 1,
        alpha: BLOB_ALPHA,
        maxSpeed: BLOB_MAX_SPEED,
      },
    ],
    BLOB_LEVEL_DURATION,
    1
  );

const resolveWaveColor = (isOwn?: boolean, overrideColor?: string): string => {
  if (overrideColor) return overrideColor;
  if (typeof document === 'undefined') return '#8774E1';
  const styles = getComputedStyle(document.documentElement);
  const ownText = styles.getPropertyValue('--bubble-own-text').trim().toLowerCase();
  const isOwnDarkText = ownText === '#111318';
  if (!isOwn || isOwnDarkText) {
    return styles.getPropertyValue('--accent-color').trim() || '#8774E1';
  }
  return styles.getPropertyValue('--bubble-own-text').trim() || '#ffffff';
};

export const PlaybackWaveRing: React.FC<PlaybackWaveRingProps> = ({
  isPlaying,
  size,
  isOwn = false,
  color,
}) => {
  const chatElementAnimations = useChatStore((s) => s.chatElementAnimations);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const blobsRef = useRef<TDesktopBlobs | null>(null);
  const lastTimeRef = useRef<number>(0);

  const canvasSize = Math.round(size + 34);
  const baseRadius = Math.round(size / 2);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    let animId: number | null = null;
    const clear = () => {
      const ctx = canvas.getContext('2d');
      if (ctx) ctx.clearRect(0, 0, canvas.width, canvas.height);
    };

    const stopAndClear = () => {
      if (animId !== null) {
        cancelAnimationFrame(animId);
        animId = null;
      }
      lastTimeRef.current = 0;
      blobsRef.current?.resetLevel();
      clear();
    };

    if (!isPlaying || chatElementAnimations === false) {
      stopAndClear();
      return;
    }

    const tick = () => {
      const now = performance.now();
      if (!blobsRef.current) {
        blobsRef.current = createPlaybackBlobs(baseRadius);
        lastTimeRef.current = now;
      }
      const blobs = blobsRef.current;
      const pulse = 0.5 + 0.5 * Math.sin(now * 0.0085) * Math.cos(now * 0.0037);
      const level = BLOB_IDLE_LEVEL + (1 - BLOB_IDLE_LEVEL) * pulse;
      blobs.setLevel(level);
      const dt = lastTimeRef.current > 0 ? Math.min(48, Math.max(1, now - lastTimeRef.current)) : 16;
      lastTimeRef.current = now;
      blobs.updateLevel(dt);

      const ctx = canvas.getContext('2d');
      if (ctx) {
        const dpr = typeof window !== 'undefined' ? Math.min(window.devicePixelRatio || 1, 2) : 1;
        const targetSize = Math.round(canvasSize * dpr);
        if (canvas.width !== targetSize || canvas.height !== targetSize) {
          canvas.width = targetSize;
          canvas.height = targetSize;
        }
        ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
        ctx.clearRect(0, 0, canvasSize, canvasSize);
        blobs.paint(ctx, canvasSize / 2, canvasSize / 2, resolveWaveColor(isOwn, color), 1);
      }

      if (appVisibility.getIsVisible()) {
        animId = requestAnimationFrame(tick);
      }
    };

    if (appVisibility.getIsVisible()) {
      animId = requestAnimationFrame(tick);
    }

    const unsubVis = appVisibility.subscribe((visible) => {
      if (animId !== null) {
        cancelAnimationFrame(animId);
        animId = null;
      }
      if (visible && isPlaying) {
        lastTimeRef.current = performance.now();
        animId = requestAnimationFrame(tick);
      }
    });

    return () => {
      unsubVis();
      stopAndClear();
    };
  }, [isPlaying, chatElementAnimations, canvasSize, baseRadius, isOwn, color]);

  return (
    <canvas
      ref={canvasRef}
      aria-hidden="true"
      style={{
        position: 'absolute',
        width: `${canvasSize}px`,
        height: `${canvasSize}px`,
        top: `${(size - canvasSize) / 2}px`,
        left: `${(size - canvasSize) / 2}px`,
        pointerEvents: 'none',
        zIndex: 0,
      }}
    />
  );
};
