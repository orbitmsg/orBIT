import React, { useEffect, useRef, useCallback } from 'react';
import {
  drawEmojiCell,
  pauseSpriteBakingDuringScroll,
  SPRITE_CELL_PX,
  subscribeSpriteTick,
} from '../../services/tgsSpriteCache';

export interface SpriteEmojiItem {
  id: string;
  char: string;
  tgsUrl: string;
  webpUrl: string;
  name?: string;
}

export type SpriteGridEntry =
  | { type: 'header'; id: string; catId?: string; title: string; height: number }
  | { type: 'row'; id: string; catId?: string; items: SpriteEmojiItem[]; height: number }
  | { type: 'spacer'; id: string; height: number };

interface LayoutEntry {
  entry: SpriteGridEntry;
  offset: number;
  height: number;
}

export interface EmojiSpriteCanvasGridProps {
  width?: number;
  height?: number;
  entries: SpriteGridEntry[];
  columns: number;
  iconSize: number;
  cellPx?: number;
  paddingX?: number;
  animate: boolean;
  animateOnHover?: boolean;
  onSelectItem: (item: SpriteEmojiItem, sourceRect: { left: number; top: number; width: number; height: number }) => void;
  scrollToCatId?: { catId: string; seq: number } | null;
  resetScrollKey?: string;
  className?: string;
  style?: React.CSSProperties;
}

export const EmojiSpriteCanvasGrid: React.FC<EmojiSpriteCanvasGridProps> = React.memo(({
  width,
  height,
  entries,
  columns,
  iconSize,
  cellPx = SPRITE_CELL_PX,
  paddingX = 8,
  animate,
  animateOnHover = false,
  onSelectItem,
  scrollToCatId,
  resetScrollKey,
  className = '',
  style,
}) => {
  const hostRef = useRef<HTMLDivElement | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const [measuredSize, setMeasuredSize] = React.useState<{ w: number; h: number }>({
    w: width || 300,
    h: height || 300,
  });

  useEffect(() => {
    if (width !== undefined && height !== undefined) {
      setMeasuredSize({ w: width, h: height });
      return;
    }
    const el = hostRef.current;
    if (!el) return;
    const updateSize = () => {
      const rect = el.getBoundingClientRect();
      const nextW = width !== undefined ? width : Math.max(1, Math.floor(rect.width));
      const nextH = height !== undefined ? height : Math.max(1, Math.floor(rect.height));
      setMeasuredSize((prev) => (prev.w === nextW && prev.h === nextH ? prev : { w: nextW, h: nextH }));
    };
    updateSize();
    if (typeof ResizeObserver === 'undefined') return;
    const ro = new ResizeObserver(updateSize);
    ro.observe(el);
    return () => ro.disconnect();
  }, [width, height]);

  const effectiveWidth = width !== undefined ? width : measuredSize.w;
  const effectiveHeight = height !== undefined ? height : measuredSize.h;

  const widthRef = useRef(effectiveWidth);
  widthRef.current = effectiveWidth;
  const heightRef = useRef(effectiveHeight);
  heightRef.current = effectiveHeight;
  const columnsRef = useRef(columns);
  columnsRef.current = columns;
  const iconSizeRef = useRef(iconSize);
  iconSizeRef.current = iconSize;
  const cellPxRef = useRef(cellPx);
  cellPxRef.current = cellPx;
  const paddingXRef = useRef(paddingX);
  paddingXRef.current = paddingX;
  const animateRef = useRef(animate);
  animateRef.current = animate;
  const animateOnHoverRef = useRef(animateOnHover);
  animateOnHoverRef.current = animateOnHover;
  const onSelectItemRef = useRef(onSelectItem);
  onSelectItemRef.current = onSelectItem;

  const layoutRef = useRef<{ items: LayoutEntry[]; totalHeight: number }>({ items: [], totalHeight: 0 });
  const scrollTopRef = useRef(0);
  const hoveredCellRef = useRef<{ entryIdx: number; col: number } | null>(null);
  const isDraggingScrollbarRef = useRef(false);
  const dragStartYRef = useRef(0);
  const dragStartScrollTopRef = useRef(0);
  const scheduleRenderRef = useRef<(() => void) | null>(null);

  const layoutData = React.useMemo(() => {
    const items: LayoutEntry[] = [];
    let offset = 0;
    for (let i = 0; i < entries.length; i++) {
      const e = entries[i];
      items.push({ entry: e, offset, height: e.height });
      offset += e.height;
    }
    return { items, totalHeight: offset };
  }, [entries]);

  layoutRef.current = layoutData;

  useEffect(() => {
    scrollTopRef.current = 0;
    hoveredCellRef.current = null;
    scheduleRenderRef.current?.();
  }, [resetScrollKey]);

  useEffect(() => {
    if (!scrollToCatId) return;
    const found = layoutRef.current.items.find(
      (it) => it.entry.type === 'header' && (it.entry.catId === scrollToCatId.catId || it.entry.id === scrollToCatId.catId)
    );
    if (found) {
      const maxScroll = Math.max(0, layoutRef.current.totalHeight - heightRef.current);
      scrollTopRef.current = Math.min(maxScroll, found.offset);
      scheduleRenderRef.current?.();
    }
  }, [scrollToCatId]);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    let running = true;
    let rafId: number | null = null;
    let lastNowMs = performance.now();

    const readPalette = () => {
      const cs = getComputedStyle(canvas);
      const shadowColor = cs.getPropertyValue('--emoji-shadow-color').trim() || 'rgba(255, 255, 255, 0.16)';
      const hoverBg = cs.getPropertyValue('--surface-hover').trim() || 'rgba(255, 255, 255, 0.12)';
      const headerColor = cs.getPropertyValue('--text-dim').trim() || '#8a8a8a';
      const isLightShadow = shadowColor.startsWith('rgba(0');
      return {
        shadowColor,
        hoverBg,
        headerColor,
        thumbColor: isLightShadow ? 'rgba(0, 0, 0, 0.22)' : 'rgba(255, 255, 255, 0.22)',
        thumbActiveColor: isLightShadow ? 'rgba(0, 0, 0, 0.42)' : 'rgba(255, 255, 255, 0.45)',
      };
    };

    let palette = readPalette();
    const themeObserver = typeof MutationObserver !== 'undefined'
      ? new MutationObserver(() => {
          palette = readPalette();
          if (running) scheduleRender();
        })
      : null;
    themeObserver?.observe(document.documentElement, {
      attributes: true,
      attributeFilter: ['style', 'class', 'data-theme'],
    });

    const renderFrame = (nowMs: number) => {
      if (!running) return;
      lastNowMs = nowMs;

      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      const w = Math.max(1, widthRef.current);
      const h = Math.max(1, heightRef.current);
      const cols = columnsRef.current;
      const baseIconSize = iconSizeRef.current;
      const spriteCellPx = cellPxRef.current;
      const padX = paddingXRef.current;
      const shouldAnimateAll = animateRef.current;
      const allowHoverAnim = animateOnHoverRef.current;
      const { items, totalHeight } = layoutRef.current;

      const expectedW = Math.round(w * dpr);
      const expectedH = Math.round(h * dpr);
      if (canvas.width !== expectedW || canvas.height !== expectedH) {
        canvas.width = expectedW;
        canvas.height = expectedH;
      }

      ctx.clearRect(0, 0, canvas.width, canvas.height);
      ctx.imageSmoothingEnabled = true;
      ctx.imageSmoothingQuality = 'high';
      ctx.imageSmoothingEnabled = true;
      ctx.imageSmoothingQuality = 'high';

      const maxScroll = Math.max(0, totalHeight - h);
      if (scrollTopRef.current > maxScroll) {
        scrollTopRef.current = maxScroll;
      }
      const currentScroll = scrollTopRef.current;

      const usableWidth = Math.max(cols * baseIconSize, w - padX * 2 - 4);
      const cellWidth = usableWidth / cols;
      const hovered = hoveredCellRef.current;

      let lo = 0;
      let hi = items.length - 1;
      let firstVisibleIdx = items.length;
      while (lo <= hi) {
        const mid = (lo + hi) >> 1;
        if (items[mid].offset + items[mid].height >= currentScroll) {
          firstVisibleIdx = mid;
          hi = mid - 1;
        } else {
          lo = mid + 1;
        }
      }

      const startIdx = Math.max(0, firstVisibleIdx - 1);
      for (let i = startIdx; i < items.length; i++) {
        const layoutItem = items[i];
        const topY = layoutItem.offset - currentScroll;
        if (topY > h + 40) break;

        const { entry, height: rowH } = layoutItem;

        if (entry.type === 'header') {
          ctx.fillStyle = palette.headerColor;
          ctx.font = `500 ${Math.round(13.5 * dpr)}px -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif`;
          ctx.textAlign = 'left';
          ctx.textBaseline = 'middle';
          ctx.fillText(
            entry.title,
            Math.round((padX + 4) * dpr),
            Math.round((topY + rowH / 2) * dpr)
          );
          continue;
        }

        if (entry.type !== 'row') continue;

        for (let col = 0; col < entry.items.length; col++) {
          const cellItem = entry.items[col];
          const cellX = padX + col * cellWidth;
          const isHovered = hovered?.entryIdx === i && hovered?.col === col;

          if (isHovered) {
            const boxSize = Math.min(cellWidth - 2, rowH - 2);
            const bx = cellX + (cellWidth - boxSize) / 2;
            const by = topY + (rowH - boxSize) / 2;
            ctx.fillStyle = palette.hoverBg;
            ctx.beginPath();
            ctx.roundRect(
              Math.round(bx * dpr),
              Math.round(by * dpr),
              Math.round(boxSize * dpr),
              Math.round(boxSize * dpr),
              Math.round(10 * dpr)
            );
            ctx.fill();
          }

          const scale = isHovered ? 1.12 : 1;
          const drawSize = baseIconSize * scale;
          const drawX = cellX + (cellWidth - drawSize) / 2;
          const drawY = topY + (rowH - drawSize) / 2;

          drawEmojiCell(
            ctx,
            cellItem,
            Math.round(drawX * dpr),
            Math.round(drawY * dpr),
            Math.round(drawSize * dpr),
            nowMs,
            shouldAnimateAll || (allowHoverAnim && isHovered),
            palette.shadowColor,
            scheduleRender,
            spriteCellPx
          );
        }
      }

      if (maxScroll > 0) {
        const trackH = h - 12;
        const thumbH = Math.max(24, (h / totalHeight) * trackH);
        const thumbY = 6 + (currentScroll / maxScroll) * (trackH - thumbH);
        const thumbX = w - 6;

        ctx.fillStyle = isDraggingScrollbarRef.current ? palette.thumbActiveColor : palette.thumbColor;
        ctx.beginPath();
        ctx.roundRect(
          Math.round(thumbX * dpr),
          Math.round(thumbY * dpr),
          Math.round(4 * dpr),
          Math.round(thumbH * dpr),
          Math.round(2 * dpr)
        );
        ctx.fill();
      }
    };

    const scheduleRender = () => {
      if (!running || rafId !== null) return;
      rafId = requestAnimationFrame((now) => {
        rafId = null;
        renderFrame(now);
      });
    };

    scheduleRenderRef.current = scheduleRender;
    scheduleRender();

    let unsubscribeTick: (() => void) | null = null;
    if (animate || animateOnHover) {
      unsubscribeTick = subscribeSpriteTick((nowMs) => {
        if (!running) return;
        if (!animateRef.current && (!animateOnHoverRef.current || hoveredCellRef.current === null)) return;
        if (rafId !== null) {
          cancelAnimationFrame(rafId);
          rafId = null;
        }
        renderFrame(nowMs);
      });
    }

    return () => {
      running = false;
      scheduleRenderRef.current = null;
      unsubscribeTick?.();
      themeObserver?.disconnect();
      if (rafId !== null) {
        cancelAnimationFrame(rafId);
        rafId = null;
      }
      void lastNowMs;
    };
  }, [animate, animateOnHover, entries, effectiveWidth, effectiveHeight]);

  const handleWheel = useCallback((e: React.WheelEvent<HTMLCanvasElement>) => {
    e.preventDefault();
    e.stopPropagation();
    const maxScroll = Math.max(0, layoutRef.current.totalHeight - heightRef.current);
    scrollTopRef.current = Math.max(0, Math.min(maxScroll, scrollTopRef.current + e.deltaY));
    pauseSpriteBakingDuringScroll(85);
    scheduleRenderRef.current?.();
  }, []);

  const hitTestCell = useCallback((mouseX: number, mouseY: number) => {
    const w = widthRef.current;
    if (mouseX >= w - 12) return null;
    const cols = columnsRef.current;
    const baseIconSize = iconSizeRef.current;
    const padX = paddingXRef.current;
    const usableWidth = Math.max(cols * baseIconSize, w - padX * 2 - 4);
    const cellWidth = usableWidth / cols;
    const relX = mouseX - padX;
    if (relX < 0 || relX >= cols * cellWidth) return null;
    const col = Math.floor(relX / cellWidth);
    const docY = mouseY + scrollTopRef.current;

    const { items } = layoutRef.current;
    let lo = 0;
    let hi = items.length - 1;
    while (lo <= hi) {
      const mid = (lo + hi) >> 1;
      const it = items[mid];
      if (docY < it.offset) {
        hi = mid - 1;
      } else if (docY >= it.offset + it.height) {
        lo = mid + 1;
      } else {
        if (it.entry.type === 'row' && col < it.entry.items.length) {
          return {
            entryIdx: mid,
            col,
            item: it.entry.items[col],
            cellX: padX + col * cellWidth,
            cellY: it.offset - scrollTopRef.current,
            cellWidth,
            cellHeight: it.height,
          };
        }
        return null;
      }
    }
    return null;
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
      pauseSpriteBakingDuringScroll(120);
      scheduleRenderRef.current?.();
      return;
    }

    const hit = hitTestCell(mouseX, mouseY);
    if (hit) {
      const sourceRect = {
        left: rect.left + hit.cellX + (hit.cellWidth - iconSizeRef.current) / 2,
        top: rect.top + hit.cellY + (hit.cellHeight - iconSizeRef.current) / 2,
        width: iconSizeRef.current,
        height: iconSizeRef.current,
      };
      onSelectItemRef.current(hit.item, sourceRect);
    }
  }, [hitTestCell]);

  const handlePointerMove = useCallback((e: React.PointerEvent<HTMLCanvasElement>) => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const rect = canvas.getBoundingClientRect();
    const mouseX = e.clientX - rect.left;
    const mouseY = e.clientY - rect.top;

    if (isDraggingScrollbarRef.current) {
      const h = heightRef.current;
      const totalH = layoutRef.current.totalHeight;
      const maxScroll = Math.max(0, totalH - h);
      if (maxScroll > 0) {
        const trackH = h - 12;
        const thumbH = Math.max(24, (h / totalH) * trackH);
        const scrollableTrack = Math.max(1, trackH - thumbH);
        const deltaY = mouseY - dragStartYRef.current;
        const scrollDelta = (deltaY / scrollableTrack) * maxScroll;
        scrollTopRef.current = Math.max(0, Math.min(maxScroll, dragStartScrollTopRef.current + scrollDelta));
        pauseSpriteBakingDuringScroll(100);
        scheduleRenderRef.current?.();
      }
      return;
    }

    const hit = hitTestCell(mouseX, mouseY);
    const nextHover = hit ? { entryIdx: hit.entryIdx, col: hit.col } : null;
    const prevHover = hoveredCellRef.current;
    if (nextHover?.entryIdx !== prevHover?.entryIdx || nextHover?.col !== prevHover?.col) {
      hoveredCellRef.current = nextHover;
      canvas.style.cursor = nextHover ? 'pointer' : 'default';
      scheduleRenderRef.current?.();
    }
  }, [hitTestCell]);

  const handlePointerUp = useCallback((e: React.PointerEvent<HTMLCanvasElement>) => {
    if (isDraggingScrollbarRef.current) {
      isDraggingScrollbarRef.current = false;
      try {
        canvasRef.current?.releasePointerCapture(e.pointerId);
      } catch {}
      scheduleRenderRef.current?.();
    }
  }, []);

  const handlePointerLeave = useCallback(() => {
    if (!isDraggingScrollbarRef.current && hoveredCellRef.current !== null) {
      hoveredCellRef.current = null;
      if (canvasRef.current) canvasRef.current.style.cursor = 'default';
      scheduleRenderRef.current?.();
    }
  }, []);

  return (
    <div
      ref={hostRef}
      className={className}
      style={{
        width: width !== undefined ? `${width}px` : '100%',
        height: height !== undefined ? `${height}px` : '100%',
        position: 'relative',
        overflow: 'hidden',
        ...style,
      }}
    >
      <canvas
        ref={canvasRef}
        onWheel={handleWheel}
        onPointerDown={handlePointerDown}
        onPointerMove={handlePointerMove}
        onPointerUp={handlePointerUp}
        onPointerLeave={handlePointerLeave}
        style={{
          width: `${effectiveWidth}px`,
          height: `${effectiveHeight}px`,
          display: 'block',
          touchAction: 'none',
        }}
      />
    </div>
  );
});
EmojiSpriteCanvasGrid.displayName = 'EmojiSpriteCanvasGrid';

export const SpriteEmojiCanvasIcon: React.FC<{
  tgsUrl: string;
  webpUrl: string;
  char: string;
  size?: number;
  animate: boolean;
}> = React.memo(({ tgsUrl, webpUrl, char, size = 28, animate }) => {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const propsRef = useRef({ tgsUrl, webpUrl, char, size, animate });
  propsRef.current = { tgsUrl, webpUrl, char, size, animate };

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    let running = true;
    let rafId: number | null = null;
    const shadowColor = getComputedStyle(canvas).getPropertyValue('--emoji-shadow-color').trim() || 'rgba(255, 255, 255, 0.16)';

    const renderFrame = (nowMs: number) => {
      if (!running) return;
      const { tgsUrl: tUrl, webpUrl: wUrl, char: c, size: s, animate: anim } = propsRef.current;
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      const expected = Math.round(s * dpr);
      if (canvas.width !== expected || canvas.height !== expected) {
        canvas.width = expected;
        canvas.height = expected;
      }
      ctx.clearRect(0, 0, canvas.width, canvas.height);
      ctx.imageSmoothingEnabled = true;
      ctx.imageSmoothingQuality = 'high';
      drawEmojiCell(
        ctx,
        { tgsUrl: tUrl, webpUrl: wUrl, char: c },
        0,
        0,
        expected,
        nowMs,
        anim,
        shadowColor,
        scheduleRender
      );
    };

    const scheduleRender = () => {
      if (!running || rafId !== null) return;
      rafId = requestAnimationFrame((now) => {
        rafId = null;
        renderFrame(now);
      });
    };

    scheduleRender();

    let unsubscribeTick: (() => void) | null = null;
    if (animate) {
      unsubscribeTick = subscribeSpriteTick((nowMs) => {
        if (!running) return;
        if (rafId !== null) {
          cancelAnimationFrame(rafId);
          rafId = null;
        }
        renderFrame(nowMs);
      });
    }

    return () => {
      running = false;
      unsubscribeTick?.();
      if (rafId !== null) {
        cancelAnimationFrame(rafId);
        rafId = null;
      }
    };
  }, [tgsUrl, webpUrl, char, size, animate]);

  return (
    <canvas
      ref={canvasRef}
      style={{
        width: `${size}px`,
        height: `${size}px`,
        display: 'block',
        pointerEvents: 'none',
      }}
    />
  );
});
SpriteEmojiCanvasIcon.displayName = 'SpriteEmojiCanvasIcon';
