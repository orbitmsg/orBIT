import { useEffect, useRef, type MouseEvent as ReactMouseEvent, type RefObject } from 'react';

export function useHorizontalScroll(
  ref: RefObject<HTMLDivElement | null>,
  deps: readonly unknown[] = []
) {
  const dragRef = useRef({
    active: false,
    startX: 0,
    startScrollLeft: 0,
    moved: false,
  });

  useEffect(() => {
    const el = ref.current;
    if (!el) return;

    const onWheel = (e: WheelEvent) => {
      if (el.scrollWidth <= el.clientWidth) return;
      const delta = Math.abs(e.deltaY) >= Math.abs(e.deltaX) ? e.deltaY : e.deltaX;
      if (delta === 0) return;
      e.preventDefault();
      e.stopPropagation();
      el.scrollLeft += delta;
    };

    const onWindowMouseMove = (e: MouseEvent) => {
      const drag = dragRef.current;
      if (!drag.active) return;
      const dx = e.clientX - drag.startX;
      if (Math.abs(dx) > 4) {
        drag.moved = true;
      }
      if (drag.moved) {
        el.scrollLeft = drag.startScrollLeft - dx;
      }
    };

    const onWindowMouseUp = () => {
      if (!dragRef.current.active) return;
      dragRef.current.active = false;
      if (dragRef.current.moved) {
        setTimeout(() => {
          dragRef.current.moved = false;
        }, 0);
      }
    };

    el.addEventListener('wheel', onWheel, { passive: false });
    window.addEventListener('mousemove', onWindowMouseMove);
    window.addEventListener('mouseup', onWindowMouseUp);

    return () => {
      el.removeEventListener('wheel', onWheel);
      window.removeEventListener('mousemove', onWindowMouseMove);
      window.removeEventListener('mouseup', onWindowMouseUp);
    };
  }, deps);

  const onMouseDown = (e: ReactMouseEvent<HTMLDivElement>) => {
    if (e.button !== 0 || !ref.current) return;
    dragRef.current = {
      active: true,
      startX: e.clientX,
      startScrollLeft: ref.current.scrollLeft,
      moved: false,
    };
  };

  const onClickCapture = (e: ReactMouseEvent<HTMLDivElement>) => {
    if (dragRef.current.moved) {
      e.preventDefault();
      e.stopPropagation();
      dragRef.current.moved = false;
    }
  };

  return { onMouseDown, onClickCapture };
}
