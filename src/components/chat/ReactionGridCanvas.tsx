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

const imageCache = new Map<string, HTMLImageElement>();
const imageQueue: string[] = [];
const imageQueueSet = new Set<string>();
const activeImageUrls = new Set<string>();
const pendingCallbacks = new Map<string, Set<() => void>>();
const silhouetteCache = new Map<string, HTMLCanvasElement>();
const MAX_CONCURRENT_IMAGES = 6;
const MAX_SILHOUETTE_CACHE = 320;
let activeImageLoads = 0;

function drainImageQueue(): void {
  while (activeImageLoads < MAX_CONCURRENT_IMAGES && imageQueue.length > 0) {
    const url = imageQueue.shift();
    if (!url) continue;
    imageQueueSet.delete(url);
    if (imageCache.has(url)) {
      const cbs = pendingCallbacks.get(url);
      pendingCallbacks.delete(url);
      if (cbs) cbs.forEach((cb) => cb());
      continue;
    }
    if (activeImageUrls.has(url)) continue;
    activeImageUrls.add(url);
    activeImageLoads++;
    const img = new Image();
    img.decoding = 'async';
    img.src = url;
    const finish = () => {
      activeImageUrls.delete(url);
      activeImageLoads--;
      drainImageQueue();
    };
    img.onload = () => {
      const dec = typeof img.decode === 'function' ? img.decode().catch(() => {}) : Promise.resolve();
      dec.finally(() => {
        imageCache.set(url, img);
        const cbs = pendingCallbacks.get(url);
        pendingCallbacks.delete(url);
        if (cbs) cbs.forEach((cb) => cb());
        finish();
      });
    };
    img.onerror = () => {
      pendingCallbacks.delete(url);
      finish();
    };
  }
}

export function preloadReactionImages(urls: string[]): void {
  for (let i = 0; i < urls.length; i++) {
    const url = urls[i];
    if (!url || imageCache.has(url) || imageQueueSet.has(url) || activeImageUrls.has(url)) continue;
    imageQueueSet.add(url);
    imageQueue.push(url);
  }
  drainImageQueue();
}

function getImage(url: string, onLoaded?: () => void): HTMLImageElement | null {
  if (!url) return null;
  const cached = imageCache.get(url);
  if (cached) return cached;
  if (onLoaded) {
    let cbs = pendingCallbacks.get(url);
    if (!cbs) {
      cbs = new Set();
      pendingCallbacks.set(url, cbs);
    }
    cbs.add(onLoaded);
  }
  if (activeImageUrls.has(url)) {
    return null;
  }
  if (imageQueueSet.has(url)) {
    const idx = imageQueue.indexOf(url);
    if (idx > 0) {
      imageQueue.splice(idx, 1);
      imageQueue.unshift(url);
    }
  } else {
    imageQueueSet.add(url);
    imageQueue.unshift(url);
    if (imageQueue.length > 96) {
      const dropped = imageQueue.pop();
      if (dropped) {
        imageQueueSet.delete(dropped);
        pendingCallbacks.delete(dropped);
      }
    }
    drainImageQueue();
  }
  return null;
}

function getGlyphSilhouette(char: string, sizePx: number, shadowColor: string): HTMLCanvasElement | null {
  if (!char || sizePx <= 0 || typeof document === 'undefined') return null;
  const key = `${char}|${sizePx}|${shadowColor}`;
  const cached = silhouetteCache.get(key);
  if (cached) {
    silhouetteCache.delete(key);
    silhouetteCache.set(key, cached);
    return cached;
  }
  const offscreen = document.createElement('canvas');
  offscreen.width = sizePx;
  offscreen.height = sizePx;
  const oCtx = offscreen.getContext('2d');
  if (!oCtx) return null;
  const fontSize = Math.round(sizePx * 0.82);
  oCtx.font = `${fontSize}px "Apple Color Emoji", "Segoe UI Emoji", "Noto Color Emoji", "Twemoji Mozilla", sans-serif`;
  oCtx.textAlign = 'center';
  oCtx.textBaseline = 'middle';
  oCtx.fillText(char, Math.round(sizePx / 2), Math.round(sizePx / 2));
  oCtx.globalCompositeOperation = 'source-in';
  oCtx.fillStyle = shadowColor;
  oCtx.fillRect(0, 0, sizePx, sizePx);
  if (silhouetteCache.size >= MAX_SILHOUETTE_CACHE) {
    const oldestKey = silhouetteCache.keys().next().value;
    if (oldestKey !== undefined) {
      silhouetteCache.delete(oldestKey);
    }
  }
  silhouetteCache.set(key, offscreen);
  return offscreen;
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
  onSelectItem,
  className = '',
  style,
}) => {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const itemsRef = useRef(items);
  itemsRef.current = items;
  const onSelectItemRef = useRef(onSelectItem);
  onSelectItemRef.current = onSelectItem;

  const widthRef = useRef(width);
  widthRef.current = width;
  const heightRef = useRef(height);
  heightRef.current = height;

  const scrollTopRef = useRef(0);
  const hoveredIndexRef = useRef<number>(-1);
  const isDraggingScrollbarRef = useRef(false);
  const dragStartYRef = useRef(0);
  const dragStartScrollTopRef = useRef(0);

  const requestRenderRef = useRef<(() => void) | null>(null);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    let animId: number | null = null;
    let running = true;

    const readThemePalette = () => {
      const cs = getComputedStyle(canvas);
      const shadowColor = cs.getPropertyValue('--emoji-shadow-color').trim() || 'rgba(255, 255, 255, 0.16)';
      const hoverBg = cs.getPropertyValue('--surface-hover').trim() || 'rgba(255, 255, 255, 0.12)';
      const isLightShadow = shadowColor.startsWith('rgba(0');
      return {
        shadowColor,
        hoverBg,
        thumbColor: isLightShadow ? 'rgba(0, 0, 0, 0.22)' : 'rgba(255, 255, 255, 0.22)',
        thumbActiveColor: isLightShadow ? 'rgba(0, 0, 0, 0.42)' : 'rgba(255, 255, 255, 0.45)',
      };
    };

    let palette = readThemePalette();
    const themeObserver = typeof MutationObserver !== 'undefined'
      ? new MutationObserver(() => {
          palette = readThemePalette();
          if (running) scheduleRender();
        })
      : null;
    themeObserver?.observe(document.documentElement, {
      attributes: true,
      attributeFilter: ['style', 'class', 'data-theme'],
    });

    const render = () => {
      if (!running) return;

      const dpr = window.devicePixelRatio || 1;
      const w = widthRef.current;
      const h = heightRef.current;
      const currentItems = itemsRef.current;
      const currentScroll = scrollTopRef.current;
      const hoveredIdx = hoveredIndexRef.current;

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
          ctx.fillStyle = palette.hoverBg;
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

        if (item.webpUrl) {
          const img = getImage(item.webpUrl, () => {
            if (running) scheduleRender();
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
          const silSize = Math.max(8, Math.round(drawSize * dpr));
          const sil = getGlyphSilhouette(item.char, silSize, palette.shadowColor);
          if (sil) {
            ctx.drawImage(sil, Math.round(drawX * dpr), Math.round(drawY * dpr));
          } else {
            ctx.fillStyle = palette.shadowColor;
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
      }

      if (maxScroll > 0) {
        const scrollbarTrackHeight = h - 16;
        const scrollbarThumbHeight = Math.max(24, (h / contentHeight) * scrollbarTrackHeight);
        const scrollbarY = 8 + (scrollTopRef.current / maxScroll) * (scrollbarTrackHeight - scrollbarThumbHeight);
        const scrollbarX = w - 6;

        ctx.fillStyle = isDraggingScrollbarRef.current ? palette.thumbActiveColor : palette.thumbColor;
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
    };

    const scheduleRender = () => {
      if (!running || animId !== null) return;
      animId = requestAnimationFrame(() => {
        animId = null;
        render();
      });
    };

    requestRenderRef.current = scheduleRender;
    scheduleRender();

    return () => {
      running = false;
      themeObserver?.disconnect();
      if (animId !== null) {
        cancelAnimationFrame(animId);
        animId = null;
      }
    };
  }, []);

  useEffect(() => {
    requestRenderRef.current?.();
  }, [items, width, height]);

  const handleWheel = useCallback((e: React.WheelEvent<HTMLCanvasElement>) => {
    e.preventDefault();
    const CELL_SIZE = 40;
    const COLS = 7;
    const totalRows = Math.ceil(itemsRef.current.length / COLS);
    const contentHeight = totalRows * CELL_SIZE + 16;
    const maxScroll = Math.max(0, contentHeight - heightRef.current);

    scrollTopRef.current = Math.max(0, Math.min(maxScroll, scrollTopRef.current + e.deltaY));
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
