import React, { useState, useRef, useEffect, useCallback } from 'react';
import { sqliteStorage } from '../../services/sqliteStorage';

interface ResizableSidebarProps {
  children: React.ReactNode;
  defaultWidth?: number;
  minWidth?: number;
  maxWidth?: number;
  className?: string;
  onWidthChange?: (width: number) => void;
  resizable?: boolean;
  style?: React.CSSProperties;
}

const RESIZE_HANDLE_WIDTH = 6;
const MOBILE_BREAKPOINT = 680;
const MIN_CHAT_WIDTH = 300;
const MAX_WIDTH_PERCENT = 0.75;
const DEFAULT_SIDEBAR_WIDTH = 392;

export const ResizableSidebar: React.FC<ResizableSidebarProps> = ({
  children,
  defaultWidth = DEFAULT_SIDEBAR_WIDTH,
  minWidth = DEFAULT_SIDEBAR_WIDTH,
  maxWidth: propMaxWidth,
  className = '',
  onWidthChange,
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

  useEffect(() => {
    if (!resizable) {
      setWidth(defaultWidth);
      sqliteStorage.remove('orbita-sidebar-width').catch(() => {});
      return;
    }

    sqliteStorage.get('orbita-sidebar-width').then((savedWidth) => {
      if (savedWidth) {
        const parsed = parseInt(savedWidth, 10);
        if (!isNaN(parsed) && parsed >= minWidth) {
          const clamped = Math.max(minWidth, Math.min(maxWidth, parsed));
          setWidth(clamped);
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
    setIsResizing(true);
    startXRef.current = e.clientX;
    startWidthRef.current = width;
    document.body.style.userSelect = 'none';
    document.body.style.cursor = 'col-resize';
  }, [resizable, isMobile, width]);

  const handleMouseMove = useCallback((e: MouseEvent) => {
    if (!isResizing) return;
    const diff = e.clientX - startXRef.current;
    const newWidth = Math.min(maxWidth, Math.max(minWidth, startWidthRef.current + diff));
    setWidth(newWidth);
    onWidthChange?.(newWidth);
  }, [isResizing, minWidth, maxWidth, onWidthChange]);

  const handleMouseUp = useCallback(() => {
    if (isResizing) {
      setIsResizing(false);
      document.body.style.userSelect = '';
      document.body.style.cursor = '';
      if (resizable && !isMobile && width >= minWidth) {
        sqliteStorage.set('orbita-sidebar-width', String(width)).catch(() => {});
      }
    }
  }, [isResizing, resizable, isMobile, width, minWidth]);

  useEffect(() => {
    if (isResizing) {
      window.addEventListener('mousemove', handleMouseMove);
      window.addEventListener('mouseup', handleMouseUp);
    } else {
      window.removeEventListener('mousemove', handleMouseMove);
      window.removeEventListener('mouseup', handleMouseUp);
      document.body.style.cursor = '';
    }
    return () => {
      window.removeEventListener('mousemove', handleMouseMove);
      window.removeEventListener('mouseup', handleMouseUp);
      document.body.style.cursor = '';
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
          className="absolute top-0 right-0 h-full z-10 rounded-full"
          style={{
            width: RESIZE_HANDLE_WIDTH,
            transform: 'translateX(50%)',
            cursor: 'col-resize',
            background: isResizing ? 'rgba(255, 255, 255, 0.14)' : 'transparent',
            border: 'none',
            outline: 'none',
            borderRadius: '9999px',
          }}
          onMouseDown={handleMouseDown}
        />
      )}
    </div>
  );
};
