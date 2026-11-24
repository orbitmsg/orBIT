import React, { useEffect, useRef } from 'react';

export interface ReactionCanvasItem {
  id: string;
  tgsUrl: string;
  char: string;
  x: number;
  y: number;
  size: number;
}

export const toAbsoluteUrl = (path: string): string => {
  if (!path) return '';
  if (
    path.startsWith('http://') ||
    path.startsWith('https://') ||
    path.startsWith('data:') ||
    path.startsWith('blob:') ||
    path.startsWith('file://')
  ) {
    return path;
  }
  const cleanPath = path.startsWith('/') ? '.' + path : (path.startsWith('./') ? path : './' + path);
  try {
    return new URL(cleanPath, window.location.href).href;
  } catch {
    return path;
  }
};

let cachedWasmBufferPromise: Promise<ArrayBuffer> | null = null;

function loadWasmBuffer(): Promise<ArrayBuffer> {
  if (!cachedWasmBufferPromise) {
    cachedWasmBufferPromise = (async () => {
      const candidateUrls = [
        toAbsoluteUrl('tlottie.wasm'),
        toAbsoluteUrl('./tlottie.wasm'),
        toAbsoluteUrl('/tlottie.wasm'),
      ];

      for (const url of candidateUrls) {
        try {
          const res = await fetch(url);
          if (res.ok || res.status === 0) {
            const buf = await res.arrayBuffer();
            if (buf && buf.byteLength > 0) return buf;
          }
        } catch {}

        try {
          const buf = await new Promise<ArrayBuffer>((resolve, reject) => {
            const xhr = new XMLHttpRequest();
            xhr.open('GET', url, true);
            xhr.responseType = 'arraybuffer';
            xhr.onload = () => {
              if (
                (xhr.status === 200 || xhr.status === 0) &&
                xhr.response &&
                (xhr.response as ArrayBuffer).byteLength > 0
              ) {
                resolve(xhr.response as ArrayBuffer);
              } else {
                reject(new Error(String(xhr.status)));
              }
            };
            xhr.onerror = () => reject(new Error('XHR error'));
            xhr.send();
          });
          if (buf && buf.byteLength > 0) return buf;
        } catch {}
      }

      if (typeof window !== 'undefined' && (window as any).require) {
        try {
          const fs = (window as any).require('fs');
          const path = (window as any).require('path');
          const candidates = [
            'public/tlottie.wasm',
            'tlottie.wasm',
            path.join(process.cwd(), 'public/tlottie.wasm'),
            path.join(process.cwd(), 'tlottie.wasm'),
          ];
          for (const cand of candidates) {
            if (fs.existsSync(cand)) {
              const fileBuf = fs.readFileSync(cand);
              return fileBuf.buffer.slice(fileBuf.byteOffset, fileBuf.byteOffset + fileBuf.byteLength);
            }
          }
        } catch {}
      }

      throw new Error('Failed to load tlottie.wasm');
    })();
  }
  return cachedWasmBufferPromise;
}

const tgsBufferCache = new Map<string, ArrayBuffer>();

async function getTgsBuffer(url: string): Promise<ArrayBuffer | null> {
  if (tgsBufferCache.has(url)) {
    return tgsBufferCache.get(url)!;
  }
  try {
    const res = await fetch(url);
    if (res.ok || res.status === 0) {
      const buf = await res.arrayBuffer();
      if (buf && buf.byteLength > 0) {
        tgsBufferCache.set(url, buf);
        return buf;
      }
    }
  } catch {}

  if (typeof window !== 'undefined' && (window as any).require) {
    try {
      const fs = (window as any).require('fs');
      const pathMod = (window as any).require('path');
      const match = url.match(/([0-9a-zA-Z_-]+\.tgs)/i);
      const filename = match ? match[1] : '';
      if (filename) {
        const candidates = [
          pathMod.join(process.cwd(), 'public', 'stickers', 'RestrictedEmoji_tgs', filename),
          pathMod.join(process.cwd(), 'dist', 'stickers', 'RestrictedEmoji_tgs', filename),
          url.replace(/^file:\/\/\/?/, '').replace(/^https?:\/\/[^/]+\//, ''),
        ];
        for (const cand of candidates) {
          if (cand && fs.existsSync(cand)) {
            const fileBuf = fs.readFileSync(cand);
            const ab = fileBuf.buffer.slice(fileBuf.byteOffset, fileBuf.byteOffset + fileBuf.byteLength);
            tgsBufferCache.set(url, ab);
            return ab;
          }
        }
      }
    } catch {}
  }
  return null;
}

interface ReactionGridCanvasProps {
  width: number;
  height: number;
  scrollTop?: number;
  items: ReactionCanvasItem[];
  hoveredId?: string | null;
  isExpanded?: boolean;
  isAnimationsEnabled?: boolean;
  onItemReady?: (id: string) => void;
  className?: string;
  style?: React.CSSProperties;
}

export const ReactionGridCanvas: React.FC<ReactionGridCanvasProps> = ({
  width,
  height,
  scrollTop = 0,
  items,
  hoveredId = null,
  isExpanded = false,
  isAnimationsEnabled = true,
  onItemReady,
  className = '',
  style,
}) => {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const workerRef = useRef<Worker | null>(null);
  const transferredRef = useRef(false);
  const onItemReadyRef = useRef(onItemReady);
  onItemReadyRef.current = onItemReady;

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

      worker.onmessage = async (e) => {
        const { type, payload } = e.data;
        if (type === 'itemReady' && payload?.id) {
          onItemReadyRef.current?.(payload.id);
        } else if (type === 'requestTgs' && payload?.url) {
          const buf = await getTgsBuffer(payload.url);
          if (buf && workerRef.current) {
            workerRef.current.postMessage(
              {
                type: 'supplyTgs',
                payload: { url: payload.url, buffer: buf.slice(0) },
              },
              [buf.slice(0)]
            );
          } else if (workerRef.current) {
            workerRef.current.postMessage({
              type: 'failTgs',
              payload: { url: payload.url },
            });
          }
        }
      };

      loadWasmBuffer()
        .then((buf) => {
          if (!workerRef.current) return;
          workerRef.current.postMessage(
            {
              type: 'init',
              payload: {
                canvas: offscreen,
                width,
                height,
                dpr: window.devicePixelRatio || 1,
                isExpanded,
                wasmBuffer: buf.slice(0),
              },
            },
            [offscreen]
          );
        })
        .catch(() => {
          if (!workerRef.current) return;
          workerRef.current.postMessage(
            {
              type: 'init',
              payload: {
                canvas: offscreen,
                width,
                height,
                dpr: window.devicePixelRatio || 1,
                isExpanded,
                wasmUrl: toAbsoluteUrl('tlottie.wasm'),
              },
            },
            [offscreen]
          );
        });
    } catch {}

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
      type: 'setExpanded',
      payload: { isExpanded },
    });
  }, [isExpanded]);

  useEffect(() => {
    if (!workerRef.current) return;
    workerRef.current.postMessage({
      type: 'resize',
      payload: { width, height, isExpanded },
    });
  }, [width, height, isExpanded]);

  if (!isAnimationsEnabled) return null;

  return (
    <canvas
      ref={canvasRef}
      className={`absolute inset-0 pointer-events-none select-none z-[10] ${className}`}
      style={{
        width: `${width}px`,
        height: `${height}px`,
        ...style,
      }}
    />
  );
};
