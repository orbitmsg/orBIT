import React, { useEffect, useRef, useCallback } from 'react';

export interface ReactionCanvasItem {
  id: string;
  char: string;
  webpUrl?: string;
  tgsUrl?: string;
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
const loadingTgs = new Set<string>();
const failedTgs = new Set<string>();

const MAX_WASM_HANDLES = 8;
const wasmHandleLru: string[] = [];
const wasmHandleMap = new Map<string, { handle: number; frameCount: number; frameRate: number }>();

function freeWasmHandle(url: string) {
  const item = wasmHandleMap.get(url);
  if (item && wasmExports && typeof wasmExports.tlottie_drop === 'function') {
    try {
      wasmExports.tlottie_drop(item.handle);
    } catch {}
  }
  wasmHandleMap.delete(url);
  const idx = wasmHandleLru.indexOf(url);
  if (idx !== -1) wasmHandleLru.splice(idx, 1);
}

function storeWasmHandle(url: string, res: { handle: number; frameCount: number; frameRate: number }) {
  if (wasmHandleMap.has(url)) {
    const idx = wasmHandleLru.indexOf(url);
    if (idx !== -1) wasmHandleLru.splice(idx, 1);
  } else if (wasmHandleLru.length >= MAX_WASM_HANDLES) {
    const oldest = wasmHandleLru.shift();
    if (oldest) freeWasmHandle(oldest);
  }
  wasmHandleMap.set(url, res);
  wasmHandleLru.push(url);
}

async function loadTgsJson(url: string): Promise<string | null> {
  if (jsonCache.has(url)) return jsonCache.get(url)!;

  if (typeof window !== 'undefined' && (window as any).orbita?.loadTgs) {
    try {
      const match = url.match(/([0-9a-zA-Z_-]+\.tgs)/i);
      const filename = match ? match[1] : url;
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

const imageCache = new Map<string, HTMLImageElement>();
const loadingImages = new Set<string>();

function getImage(url: string, onLoaded?: () => void): HTMLImageElement | null {
  if (!url) return null;
  const cached = imageCache.get(url);
  if (cached) return cached;
  if (!loadingImages.has(url)) {
    loadingImages.add(url);
    const img = new Image();
    img.src = url;
    img.onload = () => {
      loadingImages.delete(url);
      imageCache.set(url, img);
      onLoaded?.();
    };
    img.onerror = () => {
      loadingImages.delete(url);
    };
  }
  return null;
}

let scratchCanvas: HTMLCanvasElement | null = null;
let scratchCtx: CanvasRenderingContext2D | null = null;
let scratchSize = 0;
let scratchImgData: ImageData | null = null;

function getScratch(size: number) {
  if (!scratchCanvas || scratchSize < size) {
    scratchSize = Math.max(size, 64);
    scratchCanvas = document.createElement('canvas');
    scratchCanvas.width = scratchSize;
    scratchCanvas.height = scratchSize;
    scratchCtx = scratchCanvas.getContext('2d', { willReadFrequently: true });
    scratchImgData = scratchCtx ? scratchCtx.createImageData(scratchSize, scratchSize) : null;
  }
  return { scratchCanvas, scratchCtx, scratchImgData };
}

export interface ReactionGridCanvasProps {
  width: number;
  height: number;
  items: ReactionCanvasItem[];
  isAnimationsEnabled?: boolean;
  onSelectItem: (char: string, sourceRect: { left: number; top: number; width: number; height: number }) => void;
  className?: string;
  style?: React.CSSProperties;
}

export const ReactionGridCanvas: React.FC<ReactionGridCanvasProps> = ({
  width,
  height,
  items,
  isAnimationsEnabled = true,
  onSelectItem,
  className = '',
  style,
}) => {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const itemsRef = useRef(items);
  itemsRef.current = items;
  const isAnimationsEnabledRef = useRef(isAnimationsEnabled);
  isAnimationsEnabledRef.current = isAnimationsEnabled;
  const onSelectItemRef = useRef(onSelectItem);
  onSelectItemRef.current = onSelectItem;

  const widthRef = useRef(width);
  widthRef.current = width;
  const heightRef = useRef(height);
  heightRef.current = height;

  const scrollTopRef = useRef(0);
  const hoveredIndexRef = useRef<number>(-1);
  const isScrollingRef = useRef(false);
  const scrollStopTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const isDraggingScrollbarRef = useRef(false);
  const dragStartYRef = useRef(0);
  const dragStartScrollTopRef = useRef(0);

  const requestRenderRef = useRef<(() => void) | null>(null);

  useEffect(() => {
    getWasmExports().catch(() => {});
  }, []);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    let animId: number | null = null;
    let running = true;

    const render = (now: number) => {
      if (!running) return;

      const dpr = window.devicePixelRatio || 1;
      const w = widthRef.current;
      const h = heightRef.current;
      const currentItems = itemsRef.current;
      const currentScroll = scrollTopRef.current;
      const hoveredIdx = hoveredIndexRef.current;
      const isAnimations = isAnimationsEnabledRef.current;
      const isScrolling = isScrollingRef.current;

      const expectedW = Math.round(w * dpr);
      const expectedH = Math.round(h * dpr);
      if (canvas.width !== expectedW || canvas.height !== expectedH) {
        canvas.width = expectedW;
        canvas.height = expectedH;
      }

      ctx.clearRect(0, 0, canvas.width, canvas.height);

      const PADDING_X = 8;
      const CELL_SIZE = 40;
      const COLS = 7;
      const ICON_SIZE = 28;

      const totalRows = Math.ceil(currentItems.length / COLS);
      const contentHeight = totalRows * CELL_SIZE + 16;
      const maxScroll = Math.max(0, contentHeight - h);
      if (scrollTopRef.current > maxScroll) {
        scrollTopRef.current = maxScroll;
      }

      const startRow = Math.max(0, Math.floor((currentScroll - CELL_SIZE) / CELL_SIZE));
      const endRow = Math.min(totalRows - 1, Math.ceil((currentScroll + h + CELL_SIZE) / CELL_SIZE));

      const startIndex = startRow * COLS;
      const endIndex = Math.min(currentItems.length - 1, (endRow + 1) * COLS - 1);

      for (let i = startIndex; i <= endIndex; i++) {
        const item = currentItems[i];
        if (!item) continue;

        const col = i % COLS;
        const row = Math.floor(i / COLS);

        const cellX = PADDING_X + col * CELL_SIZE;
        const cellY = 8 + row * CELL_SIZE - currentScroll;

        if (cellY + CELL_SIZE < 0 || cellY > h) continue;

        const isHovered = hoveredIdx === i;
        if (isHovered) {
          ctx.fillStyle = 'rgba(255, 255, 255, 0.12)';
          ctx.beginPath();
          ctx.roundRect(
            Math.round((cellX + 2) * dpr),
            Math.round((cellY + 2) * dpr),
            Math.round(36 * dpr),
            Math.round(36 * dpr),
            Math.round(10 * dpr)
          );
          ctx.fill();
        }

        const scale = isHovered ? 1.18 : 1.0;
        const drawSize = ICON_SIZE * scale;
        const drawX = cellX + (CELL_SIZE - drawSize) / 2;
        const drawY = cellY + (CELL_SIZE - drawSize) / 2;

        let rendered = false;

        const shouldAnimate = isAnimations && !isScrolling && (isHovered || (i < startIndex + 6 && wasmExports));
        if (shouldAnimate && item.tgsUrl && wasmExports) {
          let handleObj = wasmHandleMap.get(item.tgsUrl);
          if (!handleObj && !loadingTgs.has(item.tgsUrl) && !failedTgs.has(item.tgsUrl)) {
            loadingTgs.add(item.tgsUrl);
            loadTgsJson(item.tgsUrl)
              .then((jsonStr) => {
                loadingTgs.delete(item.tgsUrl!);
                if (jsonStr && wasmExports) {
                  const res = createAnimationHandle(wasmExports, jsonStr);
                  if (res) {
                    storeWasmHandle(item.tgsUrl!, res);
                  } else {
                    failedTgs.add(item.tgsUrl!);
                  }
                } else {
                  failedTgs.add(item.tgsUrl!);
                }
              })
              .catch(() => {
                loadingTgs.delete(item.tgsUrl!);
                failedTgs.add(item.tgsUrl!);
              });
          }

          if (handleObj) {
            const totalFrames = handleObj.frameCount || 60;
            const fps = handleObj.frameRate || 60;
            const frameNo = Math.floor((now / 1000) * fps) % totalFrames;
            const renderPx = Math.round(drawSize * dpr);

            const ptr = wasmExports.tlottie_render(handleObj.handle, frameNo, renderPx, renderPx, 1);
            if (ptr) {
              const { scratchCanvas: sCanvas, scratchCtx: sCtx, scratchImgData: sImgData } = getScratch(renderPx);
              if (sCanvas && sCtx && sImgData) {
                const pixels = new Uint8ClampedArray(wasmExports.memory.buffer, ptr, renderPx * renderPx * 4);
                sImgData.data.set(pixels);
                sCtx.putImageData(sImgData, 0, 0, 0, 0, renderPx, renderPx);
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

        if (!rendered && item.webpUrl) {
          const img = getImage(item.webpUrl, () => {
            if (running) animId = requestAnimationFrame(render);
          });
          if (img && img.complete && img.naturalWidth > 0) {
            ctx.drawImage(
              img,
              Math.round(drawX * dpr),
              Math.round(drawY * dpr),
              Math.round(drawSize * dpr),
              Math.round(drawSize * dpr)
            );
            rendered = true;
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

      if (maxScroll > 0) {
        const scrollbarTrackHeight = h - 16;
        const scrollbarThumbHeight = Math.max(24, (h / contentHeight) * scrollbarTrackHeight);
        const scrollbarY = 8 + (scrollTopRef.current / maxScroll) * (scrollbarTrackHeight - scrollbarThumbHeight);
        const scrollbarX = w - 6;

        ctx.fillStyle = isDraggingScrollbarRef.current ? 'rgba(255, 255, 255, 0.45)' : 'rgba(255, 255, 255, 0.22)';
        ctx.beginPath();
        ctx.roundRect(
          Math.round(scrollbarX * dpr),
          Math.round(scrollbarY * dpr),
          Math.round(4 * dpr),
          Math.round(scrollbarThumbHeight * dpr),
          Math.round(2 * dpr)
        );
        ctx.fill();
      }

      animId = requestAnimationFrame(render);
    };

    requestRenderRef.current = () => {
      if (running) {
        if (animId !== null) cancelAnimationFrame(animId);
        animId = requestAnimationFrame(render);
      }
    };

    animId = requestAnimationFrame(render);

    return () => {
      running = false;
      if (animId !== null) cancelAnimationFrame(animId);
      if (scrollStopTimerRef.current !== null) {
        clearTimeout(scrollStopTimerRef.current);
      }
    };
  }, []);

  const handleWheel = useCallback((e: React.WheelEvent<HTMLCanvasElement>) => {
    e.preventDefault();
    const CELL_SIZE = 40;
    const COLS = 7;
    const totalRows = Math.ceil(itemsRef.current.length / COLS);
    const contentHeight = totalRows * CELL_SIZE + 16;
    const maxScroll = Math.max(0, contentHeight - heightRef.current);

    scrollTopRef.current = Math.max(0, Math.min(maxScroll, scrollTopRef.current + e.deltaY));
    isScrollingRef.current = true;

    if (scrollStopTimerRef.current !== null) {
      clearTimeout(scrollStopTimerRef.current);
    }
    scrollStopTimerRef.current = setTimeout(() => {
      scrollStopTimerRef.current = null;
      isScrollingRef.current = false;
    }, 60);

    requestRenderRef.current?.();
  }, []);

  const handlePointerDown = useCallback((e: React.PointerEvent<HTMLCanvasElement>) => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const rect = canvas.getBoundingClientRect();
    const mouseX = e.clientX - rect.left;
    const mouseY = e.clientY - rect.top;

    if (mouseX >= widthRef.current - 12) {
      isDraggingScrollbarRef.current = true;
      dragStartYRef.current = mouseY;
      dragStartScrollTopRef.current = scrollTopRef.current;
      canvas.setPointerCapture(e.pointerId);
    }
  }, []);

  const handlePointerMove = useCallback((e: React.PointerEvent<HTMLCanvasElement>) => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const rect = canvas.getBoundingClientRect();
    const mouseX = e.clientX - rect.left;
    const mouseY = e.clientY - rect.top;

    if (isDraggingScrollbarRef.current) {
      const deltaY = mouseY - dragStartYRef.current;
      const CELL_SIZE = 40;
      const COLS = 7;
      const totalRows = Math.ceil(itemsRef.current.length / COLS);
      const contentHeight = totalRows * CELL_SIZE + 16;
      const maxScroll = Math.max(0, contentHeight - heightRef.current);
      const trackHeight = heightRef.current - 16;
      const thumbHeight = Math.max(24, (heightRef.current / contentHeight) * trackHeight);
      const scrollRatio = maxScroll / Math.max(1, trackHeight - thumbHeight);

      scrollTopRef.current = Math.max(0, Math.min(maxScroll, dragStartScrollTopRef.current + deltaY * scrollRatio));
      requestRenderRef.current?.();
      return;
    }

    const PADDING_X = 8;
    const CELL_SIZE = 40;
    const COLS = 7;
    const contentX = mouseX - PADDING_X;
    const contentY = mouseY - 8 + scrollTopRef.current;

    if (contentX >= 0 && contentX < COLS * CELL_SIZE && contentY >= 0) {
      const col = Math.floor(contentX / CELL_SIZE);
      const row = Math.floor(contentY / CELL_SIZE);
      const idx = row * COLS + col;
      if (col < COLS && idx < itemsRef.current.length) {
        if (hoveredIndexRef.current !== idx) {
          hoveredIndexRef.current = idx;
          canvas.style.cursor = 'pointer';
          requestRenderRef.current?.();
        }
        return;
      }
    }

    if (hoveredIndexRef.current !== -1) {
      hoveredIndexRef.current = -1;
      canvas.style.cursor = 'default';
      requestRenderRef.current?.();
    }
  }, []);

  const handlePointerUp = useCallback((e: React.PointerEvent<HTMLCanvasElement>) => {
    const canvas = canvasRef.current;
    if (isDraggingScrollbarRef.current) {
      isDraggingScrollbarRef.current = false;
      try {
        canvas?.releasePointerCapture(e.pointerId);
      } catch {}
      requestRenderRef.current?.();
      return;
    }

    if (!canvas) return;
    const rect = canvas.getBoundingClientRect();
    const mouseX = e.clientX - rect.left;
    const mouseY = e.clientY - rect.top;

    const PADDING_X = 8;
    const CELL_SIZE = 40;
    const COLS = 7;
    const contentX = mouseX - PADDING_X;
    const contentY = mouseY - 8 + scrollTopRef.current;

    if (contentX >= 0 && contentX < COLS * CELL_SIZE && contentY >= 0) {
      const col = Math.floor(contentX / CELL_SIZE);
      const row = Math.floor(contentY / CELL_SIZE);
      const idx = row * COLS + col;
      if (col < COLS && idx < itemsRef.current.length) {
        const item = itemsRef.current[idx];
        const screenX = rect.left + PADDING_X + col * CELL_SIZE;
        const screenY = rect.top + 8 + row * CELL_SIZE - scrollTopRef.current;
        const sourceRect = {
          left: screenX,
          top: screenY,
          width: CELL_SIZE,
          height: CELL_SIZE,
        };
        onSelectItemRef.current(item.char, sourceRect);
      }
    }
  }, []);

  const handlePointerLeave = useCallback(() => {
    if (hoveredIndexRef.current !== -1) {
      hoveredIndexRef.current = -1;
      if (canvasRef.current) canvasRef.current.style.cursor = 'default';
      requestRenderRef.current?.();
    }
  }, []);

  return (
    <canvas
      ref={canvasRef}
      onWheel={handleWheel}
      onPointerDown={handlePointerDown}
      onPointerMove={handlePointerMove}
      onPointerUp={handlePointerUp}
      onPointerLeave={handlePointerLeave}
      className={`block select-none ${className}`}
      style={{
        width: `${width}px`,
        height: `${height}px`,
        touchAction: 'none',
        ...style,
      }}
    />
  );
};
