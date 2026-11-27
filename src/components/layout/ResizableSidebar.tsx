import React, { useState, useRef, useEffect, useCallback } from 'react';
import { sqliteStorage } from '../../services/sqliteStorage';

interface ResizableSidebarProps {
  children: React.ReactNode;
  defaultWidth?: number;
  minWidth?: number;
  maxWidth?: number;
  className?: string;
  onWidthChange?: (width: number) => void;
  onResizeEdgeEnter?: () => void;
  resizable?: boolean;
  style?: React.CSSProperties;
}

const MOBILE_BREAKPOINT = 680;
const MIN_CHAT_WIDTH = 300;
const MAX_WIDTH_PERCENT = 0.75;
const DEFAULT_SIDEBAR_WIDTH = 420;

export const ResizableSidebar: React.FC<ResizableSidebarProps> = ({
  children,
  defaultWidth = DEFAULT_SIDEBAR_WIDTH,
  minWidth = DEFAULT_SIDEBAR_WIDTH,
  maxWidth: propMaxWidth,
  className = '',
  onWidthChange,
  onResizeEdgeEnter,
  resizable = false,
  style,
}) => {
  const [width, setWidth] = useState(defaultWidth);
  const [isResizing, setIsResizing] = useState(false);
  const [isMobile, setIsMobile] = useState(() => typeof window !== 'undefined' ? window.innerWidth < MOBILE_BREAKPOINT : false);

  const computeMaxWidth = useCallback(() => {
    if (propMaxWidth !== undefined) return propMaxWidth;
    const byChatReserve = window.innerWidth - MIN_CHAT_WIDTH;
    const byPercent = window.innerWidth * MAX_WIDTH_PERCENT;
    return Math.max(minWidth, Math.min(byChatReserve, byPercent));
  }, [propMaxWidth, minWidth]);

  const [maxWidth, setMaxWidth] = useState<number>(computeMaxWidth);
  const sidebarRef = useRef<HTMLDivElement>(null);
  const startXRef = useRef<number>(0);
  const startWidthRef = useRef<number>(0);
  const currentWidthRef = useRef<number>(defaultWidth);
  const rafIdRef = useRef<number | null>(null);
  const pendingWidthRef = useRef<number | null>(null);
  const isResizingRef = useRef<boolean>(false);

  currentWidthRef.current = width;

  useEffect(() => {
    if (!resizable) {
      setWidth(defaultWidth);
      sqliteStorage.remove('orbita-sidebar-width').catch(() => {});
      return;
    }

    sqliteStorage.get('orbita-sidebar-width').then((savedWidth) => {
      if (savedWidth) {
        const parsed = parseInt(savedWidth, 10);
        if (!isNaN(parsed) && parsed > 0) {
          const clamped = Math.max(minWidth, Math.min(maxWidth, parsed));
          setWidth(clamped);
          if (parsed < minWidth) {
            sqliteStorage.set('orbita-sidebar-width', String(clamped)).catch(() => {});
          }
        } else {
          setWidth(defaultWidth);
        }
      } else {
        setWidth(defaultWidth);
      }
    }).catch(() => {});
  }, [resizable, defaultWidth, minWidth, maxWidth]);

  useEffect(() => {
    const handleResize = () => {
      const mobile = window.innerWidth < MOBILE_BREAKPOINT;
      setIsMobile(mobile);
      if (!resizable) {
        setWidth(defaultWidth);
        return;
      }
      const newMax = computeMaxWidth();
      setMaxWidth(newMax);
      setWidth((current) => Math.max(minWidth, Math.min(current, newMax)));
    };

    window.addEventListener('resize', handleResize);
    handleResize();
    return () => window.removeEventListener('resize', handleResize);
  }, [defaultWidth, minWidth, resizable, computeMaxWidth]);

  const handleMouseDown = useCallback((e: React.MouseEvent<HTMLDivElement>) => {
    if (!resizable || isMobile) return;
    e.preventDefault();
    isResizingRef.current = true;
    setIsResizing(true);
    startXRef.current = e.clientX;
    startWidthRef.current = currentWidthRef.current;
    onResizeEdgeEnter?.();
    document.body.classList.add('tg-resizing-sidebar');
  }, [resizable, isMobile, onResizeEdgeEnter]);

  const applyWidthDom = useCallback((newWidth: number) => {
    currentWidthRef.current = newWidth;
    const el = sidebarRef.current;
    if (el) {
      const px = `${newWidth}px`;
      el.style.width = px;
      el.style.minWidth = px;
    }
  }, []);

  const handleMouseMove = useCallback((e: MouseEvent) => {
    if (!isResizingRef.current) return;
    const diff = e.clientX - startXRef.current;
    const newWidth = Math.min(maxWidth, Math.max(minWidth, Math.round(startWidthRef.current + diff)));
    pendingWidthRef.current = newWidth;
    if (rafIdRef.current === null) {
      rafIdRef.current = requestAnimationFrame(() => {
        rafIdRef.current = null;
        if (pendingWidthRef.current !== null && isResizingRef.current) {
          applyWidthDom(pendingWidthRef.current);
          onWidthChange?.(pendingWidthRef.current);
        }
      });
    }
  }, [minWidth, maxWidth, applyWidthDom, onWidthChange]);

  const handleMouseUp = useCallback(() => {
    if (!isResizingRef.current) return;
    isResizingRef.current = false;
    if (rafIdRef.current !== null) {
      cancelAnimationFrame(rafIdRef.current);
      rafIdRef.current = null;
    }
    const finalWidth = pendingWidthRef.current ?? currentWidthRef.current;
    pendingWidthRef.current = null;
    applyWidthDom(finalWidth);
    setWidth(finalWidth);
    setIsResizing(false);
    onWidthChange?.(finalWidth);
    document.body.classList.remove('tg-resizing-sidebar');
    window.dispatchEvent(new Event('orbita:sidebar-resize-end'));
    if (resizable && !isMobile && finalWidth >= minWidth) {
      sqliteStorage.set('orbita-sidebar-width', String(finalWidth)).catch(() => {});
    }
  }, [resizable, isMobile, minWidth, applyWidthDom, onWidthChange]);

  useEffect(() => {
    if (isResizing) {
      window.addEventListener('mousemove', handleMouseMove, { passive: true });
      window.addEventListener('mouseup', handleMouseUp);
      window.addEventListener('blur', handleMouseUp);
    }
    return () => {
      window.removeEventListener('mousemove', handleMouseMove);
      window.removeEventListener('mouseup', handleMouseUp);
      window.removeEventListener('blur', handleMouseUp);
      if (rafIdRef.current !== null) {
        cancelAnimationFrame(rafIdRef.current);
        rafIdRef.current = null;
      }
      document.body.classList.remove('tg-resizing-sidebar');
    };
  }, [isResizing, handleMouseMove, handleMouseUp]);

  const sidebarStyle: React.CSSProperties = {
    width: isMobile ? '100%' : `${width}px`,
    minWidth: isMobile ? '100%' : `${minWidth}px`,
    maxWidth: isMobile ? '100%' : (maxWidth ? `${maxWidth}px` : undefined),
    flexShrink: 0,
    flexGrow: 0,
    position: 'relative',
    transition: 'none',
    backgroundColor: 'transparent',
    overflow: 'visible',
    borderRight: 'none',
  };

  return (
    <div
      ref={sidebarRef}
      className={`flex flex-col h-full ${className}`}
      style={{ ...sidebarStyle, ...style }}
    >
      {children}
      {!isMobile && resizable && (
        <div
          className={`tg-sidebar-resize-handle ${isResizing ? 'is-active' : ''}`}
          onMouseEnter={onResizeEdgeEnter}
          onMouseDown={handleMouseDown}
        />
      )}
    </div>
  );
};
