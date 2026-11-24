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

let wasmExports: any = null;
let wasmPromise: Promise<any> | null = null;

async function getWasmExports(): Promise<any> {
  if (wasmExports) return wasmExports;
  if (!wasmPromise) {
    wasmPromise = (async () => {
      if (typeof window !== 'undefined' && (window as any).orbita?.loadWasm) {
        try {
          const buf = await (window as any).orbita.loadWasm();
          if (buf && buf.byteLength > 0) {
            const { instance } = await WebAssembly.instantiate(buf, {});
            wasmExports = instance.exports;
            return wasmExports;
          }
        } catch {}
      }

      const candidates = ['/tlottie.wasm', './tlottie.wasm', 'tlottie.wasm'];
      for (const cand of candidates) {
        try {
          const res = await fetch(cand);
          if (res.ok || res.status === 0) {
            const buf = await res.arrayBuffer();
            if (buf && buf.byteLength > 0) {
              const { instance } = await WebAssembly.instantiate(buf, {});
              wasmExports = instance.exports;
              return wasmExports;
            }
          }
        } catch {}
      }
      return null;
    })();
  }
  return wasmPromise;
}

const jsonCache = new Map<string, string>();
const handleCache = new Map<string, { handle: number; frameCount: number; frameRate: number }>();
const loadingUrls = new Set<string>();
const failedUrls = new Set<string>();

async function loadTgsJson(url: string, id: string): Promise<string | null> {
  if (jsonCache.has(url)) return jsonCache.get(url)!;

  if (typeof window !== 'undefined' && (window as any).orbita?.loadTgs) {
    try {
      const match = url.match(/([0-9a-zA-Z_-]+\.tgs)/i);
      const filename = match ? match[1] : `${id}.tgs`;
      const json = await (window as any).orbita.loadTgs(filename);
      if (json && typeof json === 'string') {
        jsonCache.set(url, json);
        return json;
      }
    } catch {}
  }

  try {
    const res = await fetch(url);
    if (res.ok || res.status === 0) {
      const buffer = await res.arrayBuffer();
      if (buffer && buffer.byteLength > 0) {
        if (typeof DecompressionStream !== 'undefined') {
          try {
            const ds = new DecompressionStream('gzip');
            const blob = new Blob([buffer]);
            const stream = blob.stream().pipeThrough(ds);
            const decompressed = await new Response(stream).arrayBuffer();
            const jsonStr = new TextDecoder().decode(decompressed);
            if (jsonStr) {
              jsonCache.set(url, jsonStr);
              return jsonStr;
            }
          } catch {}
        }
      }
    }
  } catch {}

  return null;
}

function createAnimationHandle(exports: any, jsonStr: string) {
  if (!exports) return null;
  const encoder = new TextEncoder();
  const bytes = encoder.encode(jsonStr);
  const ptr = exports.tlottie_alloc(bytes.length);
  if (!ptr) return null;
  new Uint8Array(exports.memory.buffer, ptr, bytes.length).set(bytes);
  const handle = exports.tlottie_new_with_options(ptr, bytes.length, 0, 0, 0);
  exports.tlottie_free(ptr, bytes.length);
  if (!handle) return null;
  const frameCount = exports.tlottie_frame_count(handle);
  const frameRate = exports.tlottie_frame_rate(handle) || 60;
  return { handle, frameCount, frameRate };
}

let scratchCanvas: HTMLCanvasElement | null = null;
let scratchCtx: CanvasRenderingContext2D | null = null;
let scratchSize = 0;

function getScratch(size: number) {
  if (!scratchCanvas || scratchSize < size) {
    scratchSize = Math.max(size, 128);
    scratchCanvas = document.createElement('canvas');
    scratchCanvas.width = scratchSize;
    scratchCanvas.height = scratchSize;
    scratchCtx = scratchCanvas.getContext('2d', { willReadFrequently: true });
  }
  return { scratchCanvas, scratchCtx };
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
  className = '',
  style,
}) => {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const itemsRef = useRef(items);
  itemsRef.current = items;
  const scrollTopRef = useRef(scrollTop);
  scrollTopRef.current = scrollTop;
  const hoveredIdRef = useRef(hoveredId);
  hoveredIdRef.current = hoveredId;
  const isExpandedRef = useRef(isExpanded);
  isExpandedRef.current = isExpanded;
  const widthRef = useRef(width);
  widthRef.current = width;
  const heightRef = useRef(height);
  heightRef.current = height;

  useEffect(() => {
    getWasmExports().catch(() => {});
  }, []);

  useEffect(() => {
    if (!isAnimationsEnabled) return;
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    let animId: number | null = null;
    let running = true;

    const tick = (now: number) => {
      if (!running) return;

      const dpr = window.devicePixelRatio || 1;
      const w = widthRef.current;
      const h = heightRef.current;
      const currentScroll = scrollTopRef.current;
      const hovered = hoveredIdRef.current;
      const expanded = isExpandedRef.current;
      const currentItems = itemsRef.current;

      const expectedW = Math.round(w * dpr);
      const expectedH = Math.round(h * dpr);
      if (canvas.width !== expectedW || canvas.height !== expectedH) {
        canvas.width = expectedW;
        canvas.height = expectedH;
      }

      ctx.clearRect(0, 0, canvas.width, canvas.height);

      if (expanded) {
        ctx.save();
        ctx.beginPath();
        ctx.rect(0, 44 * dpr, canvas.width, (h - 44) * dpr);
        ctx.clip();
      }

      const minY = expanded ? 40 : -10;
      const maxY = h + 10;

      for (let i = 0; i < currentItems.length; i++) {
        const item = currentItems[i];
        const screenY = item.y - currentScroll;
        const screenX = item.x;
        const size = item.size;

        if (screenY + size < minY || screenY > maxY) {
          continue;
        }

        const isHovered = hovered === item.id;
        const scale = isHovered ? 1.2 : 1;
        const drawSize = size * scale;
        const drawX = screenX - (drawSize - size) / 2;
        const drawY = screenY - (drawSize - size) / 2;

        let rendered = false;

        if (item.tgsUrl && wasmExports) {
          let handleObj = handleCache.get(item.tgsUrl);
          if (!handleObj && !loadingUrls.has(item.tgsUrl) && !failedUrls.has(item.tgsUrl)) {
            loadingUrls.add(item.tgsUrl);
            loadTgsJson(item.tgsUrl, item.id)
              .then((jsonStr) => {
                loadingUrls.delete(item.tgsUrl);
                if (jsonStr && wasmExports) {
                  const res = createAnimationHandle(wasmExports, jsonStr);
                  if (res) {
                    handleCache.set(item.tgsUrl, res);
                  } else {
                    failedUrls.add(item.tgsUrl);
                  }
                } else {
                  failedUrls.add(item.tgsUrl);
                }
              })
              .catch(() => {
                loadingUrls.delete(item.tgsUrl);
                failedUrls.add(item.tgsUrl);
              });
          }

          if (handleObj) {
            const totalFrames = handleObj.frameCount || 60;
            const fps = handleObj.frameRate || 60;
            const frameNo = Math.floor((now / 1000) * fps) % totalFrames;
            const renderPx = Math.round(drawSize * dpr);

            const ptr = wasmExports.tlottie_render(handleObj.handle, frameNo, renderPx, renderPx, 1);
            if (ptr) {
              const pixels = new Uint8ClampedArray(
                wasmExports.memory.buffer,
                ptr,
                renderPx * renderPx * 4
              );
              const imgData = new ImageData(pixels, renderPx, renderPx);
              const { scratchCanvas: sCanvas, scratchCtx: sCtx } = getScratch(renderPx);
              if (sCanvas && sCtx) {
                sCtx.putImageData(imgData, 0, 0);
                ctx.drawImage(
                  sCanvas,
                  0,
                  0,
                  renderPx,
                  renderPx,
                  Math.round(drawX * dpr),
                  Math.round(drawY * dpr),
                  renderPx,
                  renderPx
                );
                rendered = true;
              }
            }
          }
        }

        if (!rendered && item.char) {
          ctx.fillStyle = '#ffffff';
          const fontSize = Math.round(drawSize * dpr * 0.82);
          ctx.font = `${fontSize}px "Apple Color Emoji", "Segoe UI Emoji", "Noto Color Emoji", "Twemoji Mozilla", sans-serif`;
          ctx.textAlign = 'center';
          ctx.textBaseline = 'middle';
          ctx.fillText(
            item.char,
            Math.round((drawX + drawSize / 2) * dpr),
            Math.round((drawY + drawSize / 2) * dpr)
          );
        }
      }

      if (expanded) {
        ctx.restore();
      }

      animId = requestAnimationFrame(tick);
    };

    animId = requestAnimationFrame(tick);

    return () => {
      running = false;
      if (animId !== null) {
        cancelAnimationFrame(animId);
      }
    };
  }, [isAnimationsEnabled]);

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
