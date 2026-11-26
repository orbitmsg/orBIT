import React, { useCallback, useEffect, useRef } from 'react';

const ALMOST_INDEX = 0.99;
const MIN_Y_SCALE = 0.2;
const FADE_WRAP_DURATION_MS = 160;
const WHEEL_STEP = 120;

interface VerticalDrumPickerProps {
  items: string[];
  valueIndex: number;
  onChange: (index: number) => void;
  itemHeight?: number;
  visibleCount?: number;
  looped?: boolean;
  ariaLabel?: string;
}

const easeOutCubic = (t: number): number => 1 - Math.pow(1 - t, 3);

export const VerticalDrumPicker: React.FC<VerticalDrumPickerProps> = ({
  items,
  valueIndex,
  onChange,
  itemHeight = 40,
  visibleCount = 5,
  looped = false,
  ariaLabel,
}) => {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const itemsRef = useRef<string[]>(items);
  const onChangeRef = useRef(onChange);
  itemsRef.current = items;
  onChangeRef.current = onChange;

  const height = itemHeight * visibleCount;
  const centerOffset = Math.floor(visibleCount / 2);

  const stateRef = useRef({
    index: valueIndex - centerOffset,
    shift: 0,
    minIndex: looped ? -Infinity : -centerOffset,
    maxIndex: looped ? Infinity : Math.max(0, items.length - 1) - centerOffset,
    animFrom: 0,
    animCurrent: 0,
    animTo: 0,
    animStart: 0,
    rafId: 0,
    pressed: false,
    lastY: 0,
    clickDisabled: false,
    wheelAccum: 0,
    lastEmittedValue: valueIndex,
  });

  const normalizeIdx = useCallback(
    (idx: number, count: number) => {
      if (!looped || count <= 0) return idx;
      let res = idx % count;
      if (res < 0) res += count;
      return res;
    },
    [looped]
  );

  const getCurrentValueIndex = useCallback(() => {
    const count = itemsRef.current.length;
    if (count <= 0) return 0;
    const raw = normalizeIdx(stateRef.current.index + centerOffset, count);
    return Math.max(0, Math.min(count - 1, raw));
  }, [centerOffset, normalizeIdx]);

  const drawFrame = useCallback(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const dpr = typeof window !== 'undefined' ? window.devicePixelRatio || 1 : 1;
    const cssWidth = canvas.clientWidth;
    const cssHeight = height;
    if (!cssWidth) return;

    const targetW = Math.round(cssWidth * dpr);
    const targetH = Math.round(cssHeight * dpr);
    if (canvas.width !== targetW || canvas.height !== targetH) {
      canvas.width = targetW;
      canvas.height = targetH;
    }

    ctx.save();
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, cssWidth, cssHeight);

    const computed = typeof window !== 'undefined' ? window.getComputedStyle(canvas) : null;
    const textColor = computed?.color || '#ffffff';
    const fontFamily = computed?.fontFamily || 'inherit';

    const curItems = itemsRef.current;
    const count = curItems.length;
    const st = stateRef.current;
    const centerY = cssHeight / 2;
    const shiftedY = itemHeight * st.shift;

    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';

    for (let i = -1; i < visibleCount + 1; i++) {
      const idx = normalizeIdx(i + st.index, count);
      if (idx < 0 || idx >= count) continue;

      const y = itemHeight * i + shiftedY;
      const distanceFromCenter = ((y + itemHeight / 2) - centerY) / centerY;
      const progress = Math.min(1, Math.abs(distanceFromCenter));
      const revProgress = Math.max(0, 1 - progress);
      const yScale = MIN_Y_SCALE + (1 - MIN_Y_SCALE) * easeOutCubic(revProgress);
      const isCenter = progress < 0.28;

      ctx.save();
      ctx.translate(cssWidth / 2, y + itemHeight / 2);
      ctx.scale(1, yScale);
      ctx.globalAlpha = revProgress;
      ctx.fillStyle = textColor;
      ctx.font = `${isCenter ? 600 : 500} 15px ${fontFamily}`;
      ctx.fillText(curItems[idx], 0, 0);
      ctx.restore();
    }

    ctx.restore();
  }, [height, itemHeight, normalizeIdx, visibleCount]);

  const emitIfChanged = useCallback(() => {
    const val = getCurrentValueIndex();
    if (val !== stateRef.current.lastEmittedValue) {
      stateRef.current.lastEmittedValue = val;
      onChangeRef.current(val);
    }
  }, [getCurrentValueIndex]);

  const increaseShift = useCallback(
    (by: number) => {
      const count = itemsRef.current.length;
      if (count <= 0) return;

      let step = by;
      if (step >= 1) step = ALMOST_INDEX;
      else if (step <= -1) step = -ALMOST_INDEX;

      const st = stateRef.current;
      let shift = st.shift + step;
      let index = st.index;

      if (shift >= 1) {
        shift -= 1;
        index -= 1;
        index = normalizeIdx(index, count);
      } else if (shift <= -1) {
        shift += 1;
        index += 1;
        index = normalizeIdx(index, count);
      }

      if (st.minIndex === st.maxIndex) {
        st.shift = 0;
        st.index = st.minIndex;
      } else if (!looped && index <= st.minIndex) {
        st.shift = Math.min(0, shift);
        st.index = st.minIndex;
        if (st.shift === 0 && step > 0) {
          st.animTo = st.animCurrent;
        }
      } else if (!looped && index >= st.maxIndex) {
        st.shift = Math.max(0, shift);
        st.index = st.maxIndex;
        if (st.shift === 0 && step < 0) {
          st.animTo = st.animCurrent;
        }
      } else {
        st.shift = shift;
        st.index = index;
      }

      emitIfChanged();
      drawFrame();
    },
    [drawFrame, emitIfChanged, looped, normalizeIdx]
  );

  const stopAnimation = useCallback(() => {
    if (stateRef.current.rafId) {
      cancelAnimationFrame(stateRef.current.rafId);
      stateRef.current.rafId = 0;
    }
  }, []);

  const jumpToOffset = useCallback(
    (offset: number) => {
      const st = stateRef.current;
      st.animFrom = st.animCurrent;
      st.animTo += offset;
      st.animStart = performance.now();
      stopAnimation();

      const tick = (now: number) => {
        const elapsed = now - st.animStart;
        const t = Math.min(1, elapsed / FADE_WRAP_DURATION_MS);
        const was = st.animCurrent;
        st.animCurrent = st.animFrom + (st.animTo - st.animFrom) * t;
        increaseShift(st.animCurrent - was);
        if (t < 1) {
          st.rafId = requestAnimationFrame(tick);
        } else {
          st.rafId = 0;
          st.animFrom = 0;
          st.animCurrent = 0;
          st.animTo = 0;
        }
      };

      st.rafId = requestAnimationFrame(tick);
    },
    [increaseShift, stopAnimation]
  );

  const animationDataFromIndex = useCallback(() => {
    const st = stateRef.current;
    st.animFrom = st.index;
    st.animCurrent = st.index + st.shift;
    st.animTo = Math.round(st.index + st.shift);
  }, []);

  useEffect(() => {
    const st = stateRef.current;
    const count = items.length;
    st.minIndex = looped ? -Infinity : -centerOffset;
    st.maxIndex = looped ? Infinity : Math.max(0, count - 1) - centerOffset;

    const clamped = Math.max(0, Math.min(Math.max(0, count - 1), valueIndex));
    if (!st.pressed && st.rafId === 0 && getCurrentValueIndex() !== clamped) {
      st.index = normalizeIdx(clamped - centerOffset, count);
      st.shift = 0;
      st.lastEmittedValue = clamped;
      st.animFrom = 0;
      st.animCurrent = 0;
      st.animTo = 0;
    }
    drawFrame();
  }, [items, valueIndex, centerOffset, looped, normalizeIdx, drawFrame, getCurrentValueIndex]);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ro = new ResizeObserver(() => drawFrame());
    ro.observe(canvas);
    return () => {
      ro.disconnect();
      stopAnimation();
    };
  }, [drawFrame, stopAnimation]);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const onWheel = (e: WheelEvent) => {
      e.preventDefault();
      e.stopPropagation();
      const st = stateRef.current;
      if (Math.abs(e.deltaY) >= 40) {
        jumpToOffset(e.deltaY > 0 ? -1 : 1);
        st.wheelAccum = 0;
      } else {
        st.wheelAccum += e.deltaY;
        while (Math.abs(st.wheelAccum) >= WHEEL_STEP / 2) {
          if (st.wheelAccum > 0) {
            st.wheelAccum -= WHEEL_STEP / 2;
            jumpToOffset(-1);
          } else {
            st.wheelAccum += WHEEL_STEP / 2;
            jumpToOffset(1);
          }
        }
      }
    };
    canvas.addEventListener('wheel', onWheel, { passive: false });
    return () => canvas.removeEventListener('wheel', onWheel);
  }, [jumpToOffset]);

  const handlePointerDown = (e: React.PointerEvent<HTMLCanvasElement>) => {
    e.currentTarget.setPointerCapture(e.pointerId);
    stopAnimation();
    const rect = e.currentTarget.getBoundingClientRect();
    const localY = e.clientY - rect.top;
    stateRef.current.pressed = true;
    stateRef.current.lastY = localY;
    stateRef.current.clickDisabled = false;
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const st = stateRef.current;
    if (!st.pressed) return;
    const rect = e.currentTarget.getBoundingClientRect();
    const localY = e.clientY - rect.top;
    const diff = localY - st.lastY;
    if (Math.abs(diff) > 1.5) {
      st.clickDisabled = true;
    }
    st.lastY = localY;
    increaseShift(diff / itemHeight);
  };

  const handlePointerUp = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const st = stateRef.current;
    if (!st.pressed) return;
    const rect = e.currentTarget.getBoundingClientRect();
    const localY = e.clientY - rect.top;
    if (st.clickDisabled) {
      animationDataFromIndex();
      jumpToOffset(0);
    } else {
      const toOffset = centerOffset - Math.floor(localY / itemHeight);
      if (toOffset !== 0) {
        jumpToOffset(toOffset);
      }
    }
    st.pressed = false;
    st.clickDisabled = false;
    try {
      e.currentTarget.releasePointerCapture(e.pointerId);
    } catch {}
  };

  const handleKeyDown = (e: React.KeyboardEvent<HTMLCanvasElement>) => {
    if (e.key === 'ArrowUp' || e.key === 'ArrowLeft') {
      e.preventDefault();
      jumpToOffset(1);
    } else if (e.key === 'ArrowDown' || e.key === 'ArrowRight') {
      e.preventDefault();
      jumpToOffset(-1);
    } else if (e.key === 'PageUp') {
      e.preventDefault();
      jumpToOffset(visibleCount);
    } else if (e.key === 'PageDown') {
      e.preventDefault();
      jumpToOffset(-visibleCount);
    }
  };

  return (
    <canvas
      ref={canvasRef}
      tabIndex={0}
      role="listbox"
      aria-label={ariaLabel}
      onPointerDown={handlePointerDown}
      onPointerMove={handlePointerMove}
      onPointerUp={handlePointerUp}
      onPointerCancel={handlePointerUp}
      onKeyDown={handleKeyDown}
      style={{
        width: '100%',
        height: `${height}px`,
        display: 'block',
        cursor: 'pointer',
        touchAction: 'none',
        outline: 'none',
        color: 'var(--text-main, #ffffff)',
        userSelect: 'none',
        WebkitUserSelect: 'none',
      }}
    />
  );
};
