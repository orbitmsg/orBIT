import React, { useEffect, useRef } from 'react';

export interface ReactionCanvasItem {
  id: string;
  tgsUrl: string;
  x: number;
  y: number;
  size: number;
}

interface ReactionGridCanvasProps {
  width: number;
  height: number;
  scrollTop?: number;
  items: ReactionCanvasItem[];
  hoveredId?: string | null;
  isAnimationsEnabled?: boolean;
  className?: string;
  style?: React.CSSProperties;
}

export const ReactionGridCanvas: React.FC<ReactionGridCanvasProps> = ({
  width,
  height,
  scrollTop = 0,
  items,
  hoveredId = null,
  isAnimationsEnabled = true,
  className = '',
  style,
}) => {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const workerRef = useRef<Worker | null>(null);
  const transferredRef = useRef(false);

  useEffect(() => {
    if (!isAnimationsEnabled) return;
    const canvas = canvasRef.current;
    if (!canvas || transferredRef.current) return;

    try {
      const offscreen = canvas.transferControlToOffscreen();
      transferredRef.current = true;

      const worker = new Worker(
        new URL('../../workers/reactionGridCompositor.worker.ts', import.meta.url),
        { type: 'module' }
      );
      workerRef.current = worker;

      worker.postMessage(
        {
          type: 'init',
          payload: {
            canvas: offscreen,
            width,
            height,
            dpr: window.devicePixelRatio || 1,
            wasmUrl: '/tlottie.wasm',
          },
        },
        [offscreen]
      );
    } catch (e) {
      console.error('[ReactionGridCanvas] failed to transfer offscreen:', e);
    }

    return () => {
      if (workerRef.current) {
        try {
          workerRef.current.postMessage({ type: 'destroy' });
          workerRef.current.terminate();
        } catch {}
        workerRef.current = null;
      }
    };
  }, [isAnimationsEnabled]);

  useEffect(() => {
    if (!workerRef.current) return;
    workerRef.current.postMessage({
      type: 'setItems',
      payload: { items },
    });
  }, [items]);

  useEffect(() => {
    if (!workerRef.current) return;
    workerRef.current.postMessage({
      type: 'setScroll',
      payload: { scrollTop },
    });
  }, [scrollTop]);

  useEffect(() => {
    if (!workerRef.current) return;
    workerRef.current.postMessage({
      type: 'setHovered',
      payload: { hoveredId },
    });
  }, [hoveredId]);

  useEffect(() => {
    if (!workerRef.current) return;
    workerRef.current.postMessage({
      type: 'resize',
      payload: { width, height },
    });
  }, [width, height]);

  if (!isAnimationsEnabled) return null;

  return (
    <canvas
      ref={canvasRef}
      className={`absolute inset-0 pointer-events-none select-none z-[1] ${className}`}
      style={{
        width: `${width}px`,
        height: `${height}px`,
        ...style,
      }}
    />
  );
};
