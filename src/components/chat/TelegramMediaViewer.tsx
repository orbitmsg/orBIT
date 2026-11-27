import React, { useState, useEffect, useLayoutEffect, useRef, useCallback, useMemo } from 'react';
import { createPortal } from 'react-dom';
import { useTranslation } from 'react-i18next';
import {
  Download,
  RotateCw,
  MoreVertical,
  ChevronLeft,
  ChevronRight,
  X,
  ExternalLink,
} from 'lucide-react';
import { mediaManager } from '../../services/mediaManager';
import { arrayBufferToBase64 } from '../../utils/messageUtils';
import { useToastStore } from '../../store/useToastStore';
import { useChatStore, FONT_MAP, FontFamily } from '../../store/useChatStore';
import { useAuthStore } from '../../store/useAuthStore';
import {
  MediaOriginRect,
  MediaViewerItem,
  TelegramMediaViewerProps,
  buildMediaMvKey,
  captureOriginRect,
  formatTelegramDate,
  formatVideoTime,
  tryOpenInSeparateMediaWindow,
} from './media-viewer/types';
import { CarouselThumbnail } from './media-viewer/CarouselThumbnail';
import { MediaViewerOptionsMenu } from './media-viewer/MediaViewerOptionsMenu';
import { MediaViewerVideoControls } from './media-viewer/MediaViewerVideoControls';
import {
  ActiveResolvedMedia,
  MediaViewerSlide,
  resolveViewerItemFlags,
} from './media-viewer/MediaViewerSlide';

export type { MediaOriginRect, MediaViewerItem, TelegramMediaViewerProps };
export { formatTelegramDate, formatVideoTime };

const SLIDES_GAP = 36;
const SLIDE_DURATION_MS = 280;
const GHOST_OPEN_MS = 190;
const GHOST_CLOSE_MS = 160;

function computeFallbackTargetRect(
  viewerRect: DOMRect,
  hasCarousel: boolean,
  isAvatar: boolean,
  aspectRatio?: number
): { left: number; top: number; width: number; height: number } {
  const padTop = 54;
  const padBottom = hasCarousel ? 160 : 100;
  const padX = 60;
  const availW = Math.max(120, viewerRect.width - padX * 2);
  const availH = Math.max(120, viewerRect.height - padTop - padBottom);

  let w: number;
  let h: number;
  if (isAvatar) {
    const s = Math.min(640, viewerRect.width * 0.85, viewerRect.height * 0.85, availW, availH);
    w = s;
    h = s;
  } else {
    const ratio = aspectRatio && aspectRatio > 0 ? aspectRatio : 1;
    if (availW / availH > ratio) {
      h = availH;
      w = h * ratio;
    } else {
      w = availW;
      h = w / ratio;
    }
  }

  return {
    left: viewerRect.left + padX + (availW - w) / 2,
    top: viewerRect.top + padTop + (availH - h) / 2,
    width: w,
    height: h,
  };
}

function buildGhostKeyframeTransform(fromRect: MediaOriginRect, toRect: { left: number; top: number; width: number; height: number }) {
  const safeToW = Math.max(1, toRect.width);
  const safeToH = Math.max(1, toRect.height);
  const scaleX = fromRect.width / safeToW;
  const scaleY = fromRect.height / safeToH;
  const uniformScale = Math.max(0.05, Math.min(scaleX, scaleY));
  const dx = (fromRect.left + fromRect.width / 2) - (toRect.left + safeToW / 2);
  const dy = (fromRect.top + fromRect.height / 2) - (toRect.top + safeToH / 2);

  return {
    transform: `translate3d(${dx.toFixed(1)}px, ${dy.toFixed(1)}px, 0) scale(${uniformScale.toFixed(4)})`,
  };
}

export const TelegramMediaViewer: React.FC<TelegramMediaViewerProps> = ({
  isOpen,
  items,
  initialIndex = 0,
  sharedSecret,
  showCarouselAlways = false,
  isWindowMode = false,
  originRect = null,
  onClose,
  onGoToMessage,
  onForwardMessage,
  onDeleteMessage,
  onOpenAllMedia,
}) => {
  const { t, i18n } = useTranslation();
  const [currentIndex, setCurrentIndex] = useState(Math.max(0, Math.min(initialIndex, Math.max(0, items.length - 1))));
  const [rotation, setRotation] = useState(0);
  const [zoomScale, setZoomScale] = useState(1);
  const [panOffset, setPanOffset] = useState({ x: 0, y: 0 });
  const [isDragging, setIsDragging] = useState(false);
  const dragStartRef = useRef<{ startX: number; startY: number; initPanX: number; initPanY: number } | null>(null);

  const [areControlsVisible, setAreControlsVisible] = useState(true);
  const idleTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const [showOptionsMenu, setShowOptionsMenu] = useState(false);

  const videoRef = useRef<HTMLVideoElement | null>(null);
  const [isPlaying, setIsPlaying] = useState(true);
  const [currentTime, setCurrentTime] = useState(0);
  const [duration, setDuration] = useState(0);
  const [isMuted, setIsMuted] = useState(false);
  const [volume, setVolume] = useState(1);
  const [playbackRate, setPlaybackRate] = useState(1);
  const [isVideoControlsHovered, setIsVideoControlsHovered] = useState(false);
  const [showRemainingTime, setShowRemainingTime] = useState(true);
  const [isViewerFullscreen, setIsViewerFullscreen] = useState(false);
  const [bufferedFraction, setBufferedFraction] = useState(0);
  const videoProgressRef = useRef<HTMLDivElement>(null);
  const videoProgressFillRef = useRef<HTMLDivElement>(null);
  const videoTimeDisplayRef = useRef<HTMLSpanElement>(null);
  const videoRemainingDisplayRef = useRef<HTMLSpanElement>(null);
  const isVideoDraggingRef = useRef(false);
  const [isVideoProgressHovered, setIsVideoProgressHovered] = useState(false);
  const [videoFirstFrame, setVideoFirstFrame] = useState<string | null>(null);

  const viewerRootRef = useRef<HTMLDivElement>(null);
  const stageRef = useRef<HTMLDivElement>(null);
  const trackRef = useRef<HTMLDivElement>(null);
  const activeSlideWrapperRef = useRef<HTMLDivElement>(null);
  const activeMediaBoxRef = useRef<HTMLDivElement>(null);
  const chromeTopRef = useRef<HTMLDivElement>(null);
  const chromeBottomRef = useRef<HTMLDivElement>(null);
  const videoControlsWrapperRef = useRef<HTMLDivElement>(null);
  const [isClosingViewer, setIsClosingViewer] = useState(false);
  const [neighborsMounted, setNeighborsMounted] = useState(false);
  const carouselRef = useRef<HTMLDivElement>(null);
  const optionsMenuRef = useRef<HTMLDivElement>(null);

  const slideAnimRef = useRef<Animation | null>(null);
  const ghostAnimRef = useRef<Animation | null>(null);
  const backdropAnimRef = useRef<Animation | null>(null);
  const pendingSlideRef = useRef<{ dir: 1 | -1; fromDragX: number } | null>(null);
  const hasPlayedOpenGhostRef = useRef(false);
  const isClosingRef = useRef(false);
  const lastDragEndAtRef = useRef(0);

  const swipeRef = useRef<{
    active: boolean;
    pointerId: number;
    startX: number;
    startY: number;
    currentDx: number;
    lockedAxis: 'x' | 'y' | null;
    didSwipe: boolean;
  }>({
    active: false,
    pointerId: -1,
    startX: 0,
    startY: 0,
    currentDx: 0,
    lockedAxis: null,
    didSwipe: false,
  });

  const [resolvedActive, setResolvedActive] = useState<ActiveResolvedMedia>(() => {
    const first = items[Math.max(0, Math.min(initialIndex, Math.max(0, items.length - 1)))];
    const flags = resolveViewerItemFlags(first);
    return {
      displaySrc: first?.directUrl || null,
      blob: null,
      effectiveSecret: first?.key || first?.sharedSecret || sharedSecret,
      mediaDimensions: first?.width && first?.height ? { width: first.width, height: first.height } : null,
      ...flags,
    };
  });

  const [stageWidth, setStageWidth] = useState<number>(() => (typeof window !== 'undefined' ? window.innerWidth : 1200));

  useEffect(() => {
    const updateWidth = () => {
      if (stageRef.current) {
        setStageWidth(stageRef.current.clientWidth || window.innerWidth);
      } else {
        setStageWidth(window.innerWidth);
      }
    };
    updateWidth();
    window.addEventListener('resize', updateWidth);
    return () => window.removeEventListener('resize', updateWidth);
  }, [isOpen]);

  const currentItem: MediaViewerItem | undefined = items[currentIndex];
  const prevItem: MediaViewerItem | undefined = currentIndex > 0 ? items[currentIndex - 1] : undefined;
  const nextItem: MediaViewerItem | undefined = currentIndex < items.length - 1 ? items[currentIndex + 1] : undefined;

  const currentFlags = useMemo(() => resolveViewerItemFlags(currentItem), [currentItem]);
  const isGif = currentFlags.isGif;
  const isVideo = currentFlags.isVideo;
  const isPhoto = currentFlags.isPhoto;
  const displaySrc = resolvedActive.displaySrc;
  const blob = resolvedActive.blob;

  const isAlbumItem = Boolean(currentItem?.isAlbum && currentItem?.albumGroupId);
  const carouselItems = useMemo(() => {
    if (showCarouselAlways) return items;
    if (isAlbumItem && currentItem?.albumGroupId) {
      return items.filter((it) => it.albumGroupId === currentItem.albumGroupId);
    }
    return [];
  }, [showCarouselAlways, isAlbumItem, currentItem?.albumGroupId, items]);

  const finishClose = useCallback(() => {
    if (videoRef.current) {
      try {
        videoRef.current.pause();
      } catch {}
    }
    if (typeof navigator !== 'undefined' && 'mediaSession' in navigator) {
      try {
        navigator.mediaSession.playbackState = 'none';
        navigator.mediaSession.metadata = null;
      } catch {}
    }
    onClose();
  }, [onClose]);

  const handleAnimatedClose = useCallback(() => {
    if (isClosingRef.current) return;
    isClosingRef.current = true;
    setIsClosingViewer(true);

    if (videoRef.current) {
      try {
        videoRef.current.pause();
      } catch {}
    }

    if (isWindowMode || !viewerRootRef.current) {
      finishClose();
      return;
    }

    const rootEl = viewerRootRef.current;
    const mediaBoxEl = activeMediaBoxRef.current || activeSlideWrapperRef.current;

    const liveTargetRect = currentItem
      ? captureOriginRect(null, buildMediaMvKey(currentItem.messageId, currentItem.url)) ||
        captureOriginRect(null, currentItem.id) ||
        (currentIndex === initialIndex ? originRect : null)
      : null;

    const canMorphBack = Boolean(
      liveTargetRect &&
      mediaBoxEl &&
      zoomScale === 1 &&
      rotation === 0 &&
      liveTargetRect.top + liveTargetRect.height > 0 &&
      liveTargetRect.top < window.innerHeight &&
      liveTargetRect.left + liveTargetRect.width > 0 &&
      liveTargetRect.left < window.innerWidth
    );

    try {
      ghostAnimRef.current?.cancel();
      backdropAnimRef.current?.cancel();
    } catch {}

    const baseBg = 'rgba(18, 20, 24, 0.90)';
    backdropAnimRef.current = rootEl.animate(
      [{ backgroundColor: baseBg }, { backgroundColor: 'rgba(18, 20, 24, 0)' }],
      { duration: GHOST_CLOSE_MS, easing: 'cubic-bezier(0.2, 0.8, 0.2, 1)', fill: 'forwards' }
    );

    [chromeTopRef.current, chromeBottomRef.current, videoControlsWrapperRef.current].forEach((el) => {
      el?.animate([{ opacity: 1 }, { opacity: 0 }], { duration: 90, easing: 'ease-out', fill: 'forwards' });
    });

    if (canMorphBack && mediaBoxEl && liveTargetRect) {
      const boxRect = mediaBoxEl.getBoundingClientRect();
      if (boxRect.width > 0 && boxRect.height > 0) {
        const keyframeTarget = buildGhostKeyframeTransform(liveTargetRect, boxRect);
        const anim = mediaBoxEl.animate(
          [
            {
              transform: 'translate3d(0, 0, 0) scale(1)',
              opacity: 1,
            },
            {
              transform: keyframeTarget.transform,
              opacity: 0,
            },
          ],
          {
            duration: GHOST_CLOSE_MS,
            easing: 'cubic-bezier(0.2, 0.8, 0.2, 1)',
            fill: 'forwards',
          }
        );
        ghostAnimRef.current = anim;
        anim.onfinish = finishClose;
        anim.oncancel = finishClose;
        return;
      }
    }

    if (mediaBoxEl) {
      const fadeAnim = mediaBoxEl.animate(
        [
          { transform: 'scale(1)', opacity: 1 },
          { transform: 'scale(0.94)', opacity: 0 },
        ],
        { duration: 140, easing: 'ease-out', fill: 'forwards' }
      );
      fadeAnim.onfinish = finishClose;
      fadeAnim.oncancel = finishClose;
      return;
    }

    finishClose();
  }, [isWindowMode, currentItem, currentIndex, initialIndex, originRect, zoomScale, rotation, finishClose]);

  useLayoutEffect(() => {
    if (!isOpen || isWindowMode || hasPlayedOpenGhostRef.current) return;
    const rootEl = viewerRootRef.current;
    const mediaBoxEl = activeMediaBoxRef.current || activeSlideWrapperRef.current;
    if (!rootEl || !mediaBoxEl) return;

    hasPlayedOpenGhostRef.current = true;
    isClosingRef.current = false;
    setIsClosingViewer(false);

    const targetBg = 'rgba(18, 20, 24, 0.90)';
    backdropAnimRef.current = rootEl.animate(
      [{ backgroundColor: 'rgba(18, 20, 24, 0)' }, { backgroundColor: targetBg }],
      { duration: GHOST_OPEN_MS, easing: 'cubic-bezier(0.2, 0.8, 0.2, 1)', fill: 'forwards' }
    );

    if (originRect) {
      const renderedBox = mediaBoxEl.getBoundingClientRect();
      const targetRect =
        renderedBox.width > 16 && renderedBox.height > 16
          ? renderedBox
          : computeFallbackTargetRect(
              rootEl.getBoundingClientRect(),
              carouselItems.length > 1,
              currentFlags.isAvatar,
              originRect.aspectRatio || (currentItem?.width && currentItem?.height ? currentItem.width / currentItem.height : undefined)
            );

      const fromFrame = buildGhostKeyframeTransform(originRect, targetRect);
      ghostAnimRef.current = mediaBoxEl.animate(
        [
          {
            transform: fromFrame.transform,
            opacity: 0.25,
          },
          {
            transform: 'translate3d(0, 0, 0) scale(1)',
            opacity: 1,
          },
        ],
        {
          duration: GHOST_OPEN_MS,
          easing: 'cubic-bezier(0.2, 0.8, 0.2, 1)',
          fill: 'backwards',
        }
      );
      ghostAnimRef.current.onfinish = () => {
        try { ghostAnimRef.current?.cancel(); } catch {}
        ghostAnimRef.current = null;
      };
    } else {
      ghostAnimRef.current = mediaBoxEl.animate(
        [
          { transform: 'scale(0.94)', opacity: 0 },
          { transform: 'scale(1)', opacity: 1 },
        ],
        { duration: 170, easing: 'cubic-bezier(0.2, 0.8, 0.2, 1)', fill: 'backwards' }
      );
      ghostAnimRef.current.onfinish = () => {
        try { ghostAnimRef.current?.cancel(); } catch {}
        ghostAnimRef.current = null;
      };
    }
  }, [isOpen, isWindowMode, originRect, carouselItems.length, currentFlags.isAvatar, currentItem?.width, currentItem?.height]);

  useEffect(() => {
    if (!isOpen) {
      hasPlayedOpenGhostRef.current = false;
      isClosingRef.current = false;
      setIsClosingViewer(false);
      setNeighborsMounted(false);
      return;
    }
    const timer = window.setTimeout(() => setNeighborsMounted(true), 160);
    return () => window.clearTimeout(timer);
  }, [isOpen]);

  const navigateToIndex = useCallback((nextIdx: number, fromDragX = 0) => {
    const clamped = Math.max(0, Math.min(nextIdx, items.length - 1));
    setCurrentIndex((prev) => {
      if (clamped === prev) return prev;
      pendingSlideRef.current = {
        dir: clamped > prev ? 1 : -1,
        fromDragX,
      };
      return clamped;
    });
    setRotation(0);
    setZoomScale(1);
    setPanOffset({ x: 0, y: 0 });
    setVideoFirstFrame(null);
  }, [items.length]);

  useLayoutEffect(() => {
    const track = trackRef.current;
    if (!track) return;

    const pending = pendingSlideRef.current;
    if (pending) {
      pendingSlideRef.current = null;
      try { slideAnimRef.current?.cancel(); } catch {}
      const stepOffset = stageWidth + SLIDES_GAP;
      const startX = pending.fromDragX + pending.dir * stepOffset;
      track.style.transform = `translate3d(${startX}px, 0, 0)`;
      slideAnimRef.current = track.animate(
        [
          { transform: `translate3d(${startX}px, 0, 0)` },
          { transform: 'translate3d(0px, 0, 0)' },
        ],
        {
          duration: SLIDE_DURATION_MS,
          easing: 'cubic-bezier(0.33, 1, 0.68, 1)',
          fill: 'forwards',
        }
      );
      slideAnimRef.current.onfinish = () => {
        if (trackRef.current) {
          trackRef.current.style.transform = 'translate3d(0px, 0, 0)';
        }
        try { slideAnimRef.current?.cancel(); } catch {}
        slideAnimRef.current = null;
      };
    } else {
      track.style.transform = 'translate3d(0px, 0, 0)';
    }
  }, [currentIndex, stageWidth]);

  useEffect(() => {
    const container = carouselRef.current;
    if (!container) return;
    const selectedEl = container.querySelector('[data-selected="true"]') as HTMLElement | null;
    if (selectedEl) {
      const targetLeft = selectedEl.offsetLeft - container.clientWidth / 2 + selectedEl.clientWidth / 2;
      container.scrollTo({ left: Math.max(0, targetLeft), behavior: 'smooth' });
    }
  }, [currentIndex]);

  const resetIdleTimer = useCallback(() => {
    setAreControlsVisible(true);
    if (idleTimerRef.current) clearTimeout(idleTimerRef.current);
    idleTimerRef.current = setTimeout(() => {
      setAreControlsVisible(false);
    }, 2500);
  }, []);

  useEffect(() => {
    if (isOpen) {
      useChatStore.getState().setMediaViewerOpen(true);
      return () => {
        useChatStore.getState().setMediaViewerOpen(false);
      };
    } else {
      useChatStore.getState().setMediaViewerOpen(false);
    }
  }, [isOpen]);

  useEffect(() => {
    if (!isOpen) return;
    setAreControlsVisible(true);
    resetIdleTimer();
    const handleGlobalMouseMove = () => resetIdleTimer();
    window.addEventListener('mousemove', handleGlobalMouseMove);
    return () => {
      if (idleTimerRef.current) clearTimeout(idleTimerRef.current);
      window.removeEventListener('mousemove', handleGlobalMouseMove);
    };
  }, [isOpen, resetIdleTimer]);

  const [prevSessionSig, setPrevSessionSig] = useState<string>('');
  const sessionSig = `${isOpen}_${items[0]?.id || ''}_${initialIndex}`;
  if (isOpen && prevSessionSig !== sessionSig) {
    setPrevSessionSig(sessionSig);
    setCurrentIndex(Math.max(0, Math.min(initialIndex, Math.max(0, items.length - 1))));
    setRotation(0);
    setZoomScale(1);
    setPanOffset({ x: 0, y: 0 });
    setIsDragging(false);
    setShowOptionsMenu(false);
    hasPlayedOpenGhostRef.current = false;
    isClosingRef.current = false;
  } else if (!isOpen && prevSessionSig !== '') {
    setPrevSessionSig('');
  }

  useEffect(() => {
    if (!isOpen) return;
    const handleWheel = (e: WheelEvent) => {
      if (e.ctrlKey || e.metaKey) {
        e.preventDefault();
        resetIdleTimer();
        const delta = -e.deltaY * 0.0025;
        setZoomScale((prev) => {
          const next = Math.max(1, Math.min(15, prev + delta * prev));
          if (next <= 1) {
            setPanOffset({ x: 0, y: 0 });
            return 1;
          }
          return next;
        });
      }
    };
    window.addEventListener('wheel', handleWheel, { passive: false });
    return () => window.removeEventListener('wheel', handleWheel);
  }, [isOpen, resetIdleTimer]);

  const handleImageMouseDown = (e: React.MouseEvent) => {
    if (zoomScale > 1 && e.button === 0) {
      e.preventDefault();
      e.stopPropagation();
      setIsDragging(true);
      dragStartRef.current = {
        startX: e.clientX,
        startY: e.clientY,
        initPanX: panOffset.x,
        initPanY: panOffset.y,
      };
    }
  };

  const handleGlobalMouseUp = useCallback(() => {
    if (dragStartRef.current) {
      lastDragEndAtRef.current = performance.now();
    }
    setIsDragging(false);
    dragStartRef.current = null;
  }, []);

  const handleGlobalMouseMove = useCallback((e: MouseEvent) => {
    if (dragStartRef.current) {
      const dx = e.clientX - dragStartRef.current.startX;
      const dy = e.clientY - dragStartRef.current.startY;
      setPanOffset({
        x: dragStartRef.current.initPanX + dx,
        y: dragStartRef.current.initPanY + dy,
      });
    }
  }, []);

  useEffect(() => {
    if (isDragging) {
      window.addEventListener('mousemove', handleGlobalMouseMove);
      window.addEventListener('mouseup', handleGlobalMouseUp);
      return () => {
        window.removeEventListener('mousemove', handleGlobalMouseMove);
        window.removeEventListener('mouseup', handleGlobalMouseUp);
      };
    }
  }, [isDragging, handleGlobalMouseMove, handleGlobalMouseUp]);

  const handleImageDoubleClick = () => {
    if (zoomScale > 1) {
      setZoomScale(1);
      setPanOffset({ x: 0, y: 0 });
    } else {
      setZoomScale(2.5);
    }
  };

  const handleStagePointerDown = useCallback((e: React.PointerEvent<HTMLDivElement>) => {
    if (zoomScale > 1 || items.length <= 1 || e.button !== 0) return;
    if ((e.target as HTMLElement).closest('button, .video-controls-bar')) return;
    try { slideAnimRef.current?.cancel(); } catch {}
    swipeRef.current = {
      active: true,
      pointerId: e.pointerId,
      startX: e.clientX,
      startY: e.clientY,
      currentDx: 0,
      lockedAxis: null,
      didSwipe: false,
    };
  }, [zoomScale, items.length]);

  const handleStagePointerMove = useCallback((e: React.PointerEvent<HTMLDivElement>) => {
    const sw = swipeRef.current;
    if (!sw.active || sw.pointerId !== e.pointerId) return;
    const dx = e.clientX - sw.startX;
    const dy = e.clientY - sw.startY;

    if (!sw.lockedAxis) {
      if (Math.abs(dx) < 8 && Math.abs(dy) < 8) return;
      sw.lockedAxis = Math.abs(dx) >= Math.abs(dy) ? 'x' : 'y';
      if (sw.lockedAxis === 'y') {
        sw.active = false;
        return;
      }
      sw.didSwipe = true;
    }

    if (sw.lockedAxis === 'x') {
      let resistedDx = dx;
      if ((currentIndex === 0 && dx > 0) || (currentIndex === items.length - 1 && dx < 0)) {
        resistedDx = dx * 0.25;
      }
      sw.currentDx = resistedDx;
      if (trackRef.current) {
        trackRef.current.style.transform = `translate3d(${resistedDx}px, 0, 0)`;
      }
    }
  }, [currentIndex, items.length]);

  const finishStageSwipe = useCallback(() => {
    const sw = swipeRef.current;
    if (!sw.active) return;
    const dx = sw.currentDx;
    sw.active = false;
    sw.lockedAxis = null;

    if (!sw.didSwipe) return;

    const threshold = Math.min(90, stageWidth * 0.14);
    if (dx < -threshold && currentIndex < items.length - 1) {
      navigateToIndex(currentIndex + 1, dx);
    } else if (dx > threshold && currentIndex > 0) {
      navigateToIndex(currentIndex - 1, dx);
    } else if (trackRef.current) {
      try { slideAnimRef.current?.cancel(); } catch {}
      slideAnimRef.current = trackRef.current.animate(
        [
          { transform: `translate3d(${dx}px, 0, 0)` },
          { transform: 'translate3d(0px, 0, 0)' },
        ],
        { duration: 240, easing: 'cubic-bezier(0.33, 1, 0.68, 1)', fill: 'forwards' }
      );
      slideAnimRef.current.onfinish = () => {
        if (trackRef.current) trackRef.current.style.transform = 'translate3d(0px, 0, 0)';
        try { slideAnimRef.current?.cancel(); } catch {}
        slideAnimRef.current = null;
      };
    }

    setTimeout(() => {
      swipeRef.current.didSwipe = false;
    }, 60);
  }, [currentIndex, items.length, stageWidth, navigateToIndex]);

  useEffect(() => {
    if (!isOpen || items.length === 0) return;
    const timer = setTimeout(() => {
      const preloadIndices = [
        currentIndex + 1,
        currentIndex + 2,
        currentIndex - 1,
        currentIndex - 2,
      ].filter((idx) => idx >= 0 && idx < items.length);

      preloadIndices.forEach((idx) => {
        const item = items[idx];
        const itemSecret = item?.key || item?.sharedSecret || sharedSecret;
        if (item && item.url && !item.url.startsWith('blob:') && !item.url.startsWith('data:')) {
          mediaManager.getMedia(item.url, itemSecret || '', item.name, undefined, item.messageId).catch(() => {});
        }
      });
    }, 250);
    return () => clearTimeout(timer);
  }, [isOpen, currentIndex, items, sharedSecret]);

  useEffect(() => {
    if (!isOpen) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      resetIdleTimer();
      if (e.key === 'Escape') {
        e.preventDefault();
        handleAnimatedClose();
      } else if (e.key === 'ArrowLeft') {
        e.preventDefault();
        if (isVideo && videoRef.current && !e.shiftKey) {
          videoRef.current.currentTime = Math.max(0, videoRef.current.currentTime - 5);
          setCurrentTime(videoRef.current.currentTime);
        } else if (currentIndex > 0) {
          navigateToIndex(currentIndex - 1);
        }
      } else if (e.key === 'ArrowRight') {
        e.preventDefault();
        if (isVideo && videoRef.current && !e.shiftKey) {
          videoRef.current.currentTime = Math.min(duration || 10000, videoRef.current.currentTime + 5);
          setCurrentTime(videoRef.current.currentTime);
        } else if (currentIndex < items.length - 1) {
          navigateToIndex(currentIndex + 1);
        }
      } else if (e.key === ' ' && isVideo && videoRef.current) {
        e.preventDefault();
        if (videoRef.current.paused) {
          videoRef.current.play().catch(() => {});
          setIsPlaying(true);
        } else {
          videoRef.current.pause();
          setIsPlaying(false);
        }
      } else if ((e.key === 'm' || e.key === 'M' || e.key === 'ь' || e.key === 'Ь') && isVideo) {
        e.preventDefault();
        setIsMuted((prev) => {
          const next = !prev;
          if (videoRef.current) videoRef.current.muted = next;
          return next;
        });
      } else if ((e.key === 'f' || e.key === 'F' || e.key === 'а' || e.key === 'А') && isVideo) {
        e.preventDefault();
        if (document.fullscreenElement) {
          document.exitFullscreen().catch(() => {});
        } else {
          viewerRootRef.current?.requestFullscreen?.().catch(() => {});
        }
      } else if ((e.key === '=' || e.key === '+') && isPhoto) {
        e.preventDefault();
        setZoomScale((prev) => Math.min(8, Number((prev * 1.25).toFixed(2))));
      } else if ((e.key === '-' || e.key === '_') && isPhoto) {
        e.preventDefault();
        setZoomScale((prev) => {
          const next = Math.max(1, Number((prev / 1.25).toFixed(2)));
          if (next <= 1.05) {
            setPanOffset({ x: 0, y: 0 });
            return 1;
          }
          return next;
        });
      } else if (e.key === '0' && isPhoto) {
        e.preventDefault();
        setZoomScale(1);
        setPanOffset({ x: 0, y: 0 });
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [isOpen, currentIndex, items.length, isVideo, isPhoto, duration, handleAnimatedClose, resetIdleTimer, navigateToIndex]);

  useEffect(() => {
    if (!showOptionsMenu) return;
    const handleOutsideClick = (e: MouseEvent) => {
      if (optionsMenuRef.current && !optionsMenuRef.current.contains(e.target as Node)) {
        setShowOptionsMenu(false);
      }
    };
    window.addEventListener('mousedown', handleOutsideClick);
    return () => window.removeEventListener('mousedown', handleOutsideClick);
  }, [showOptionsMenu]);

  const captureVideoFrame = useCallback((force = false) => {
    if (!videoRef.current) return null;
    const v = videoRef.current;
    if (!v.videoWidth || !v.videoHeight || v.readyState < 2) return null;
    try {
      const canvas = document.createElement('canvas');
      canvas.width = Math.min(v.videoWidth, 640);
      canvas.height = Math.round(canvas.width * (v.videoHeight / v.videoWidth));
      const ctx = canvas.getContext('2d');
      if (ctx) {
        ctx.drawImage(v, 0, 0, canvas.width, canvas.height);
        const dataUrl = canvas.toDataURL('image/jpeg', 0.85);
        if (dataUrl && dataUrl.length > 256) {
          setVideoFirstFrame((prev) => {
            if (!prev || force || v.currentTime > 0.05) {
              return dataUrl;
            }
            return prev;
          });
          return dataUrl;
        }
      }
    } catch {}
    return null;
  }, []);

  const usersById = useChatStore((s) => s.usersById);
  const myUserId = useAuthStore((s) => s.userId);
  const myNickname = useAuthStore((s) => s.nickname);

  const dynamicSender = useMemo(() => {
    if (!currentItem) return '';
    const sid = currentItem.senderId;
    if (sid) {
      if (myUserId && sid === myUserId) {
        return myNickname || currentItem.sender || '';
      }
      const user = (usersById || {})[sid];
      if (user?.nickname) {
        return user.nickname;
      }
    }
    if (currentItem.isOwn && myNickname) {
      return myNickname;
    }
    return currentItem.sender || '';
  }, [currentItem, usersById, myUserId, myNickname]);

  const senderNick = dynamicSender || (currentItem?.chatId ? useChatStore.getState().chats.find((c) => c.id === currentItem.chatId)?.name : null) || 'Orbita';

  const itemsRef = useRef(items);
  itemsRef.current = items;
  const currentIndexRef = useRef(currentIndex);
  currentIndexRef.current = currentIndex;
  const handleCloseRef = useRef(handleAnimatedClose);
  handleCloseRef.current = handleAnimatedClose;

  useEffect(() => {
    if (!isOpen || !isVideo || typeof navigator === 'undefined' || !('mediaSession' in navigator)) {
      return;
    }
    navigator.mediaSession.setActionHandler('play', () => {
      if (videoRef.current) {
        videoRef.current.play().catch(() => {});
        setIsPlaying(true);
      }
    });
    navigator.mediaSession.setActionHandler('pause', () => {
      if (videoRef.current) {
        videoRef.current.pause();
        setIsPlaying(false);
      }
    });
    navigator.mediaSession.setActionHandler('previoustrack', () => {
      if (currentIndexRef.current > 0) navigateToIndex(currentIndexRef.current - 1);
    });
    navigator.mediaSession.setActionHandler('nexttrack', () => {
      if (currentIndexRef.current < itemsRef.current.length - 1) navigateToIndex(currentIndexRef.current + 1);
    });
    navigator.mediaSession.setActionHandler('seekto', (details) => {
      if (typeof details.seekTime === 'number' && videoRef.current) {
        videoRef.current.currentTime = details.seekTime;
        setCurrentTime(details.seekTime);
      }
    });
    navigator.mediaSession.setActionHandler('stop', () => {
      if (videoRef.current) {
        videoRef.current.pause();
        setIsPlaying(false);
      }
      handleCloseRef.current();
    });
    return () => {
      if ('mediaSession' in navigator) {
        try {
          navigator.mediaSession.playbackState = 'none';
          navigator.mediaSession.metadata = null;
          navigator.mediaSession.setActionHandler('play', null);
          navigator.mediaSession.setActionHandler('pause', null);
          navigator.mediaSession.setActionHandler('previoustrack', null);
          navigator.mediaSession.setActionHandler('nexttrack', null);
          navigator.mediaSession.setActionHandler('seekto', null);
          navigator.mediaSession.setActionHandler('stop', null);
        } catch {}
      }
    };
  }, [isOpen, isVideo, navigateToIndex]);

  useEffect(() => {
    if (!isOpen || !isVideo || typeof navigator === 'undefined' || !('mediaSession' in navigator)) {
      return;
    }
    const rawArtwork = videoFirstFrame || currentItem?.thumbnail || currentItem?.blurPreview || '/icons/512x512.png';
    const resolvedArtwork = rawArtwork.startsWith('/') ? new URL(rawArtwork, window.location.href).href : rawArtwork;
    const mime = (resolvedArtwork.startsWith('data:image/png') || resolvedArtwork.endsWith('.png')) ? 'image/png' : 'image/jpeg';
    try {
      navigator.mediaSession.metadata = new MediaMetadata({
        title: senderNick,
        artist: senderNick,
        album: 'Orbita',
        artwork: [
          { src: resolvedArtwork, sizes: '512x512', type: mime },
          { src: resolvedArtwork, sizes: '256x256', type: mime },
          { src: resolvedArtwork, sizes: '128x128', type: mime },
        ],
      });
    } catch {}
  }, [isOpen, isVideo, senderNick, videoFirstFrame, currentItem?.thumbnail, currentItem?.blurPreview]);

  useEffect(() => {
    if (typeof navigator === 'undefined' || !('mediaSession' in navigator) || !isVideo) return;
    try {
      navigator.mediaSession.playbackState = isPlaying ? 'playing' : 'paused';
    } catch {}
  }, [isPlaying, isVideo]);

  useEffect(() => {
    if (typeof navigator === 'undefined' || !('mediaSession' in navigator) || !isVideo) return;
    if ('setPositionState' in navigator.mediaSession && duration && isFinite(duration) && duration > 0) {
      try {
        navigator.mediaSession.setPositionState({
          duration: Math.max(0, duration),
          playbackRate: playbackRate || 1,
          position: Math.min(Math.max(0, currentTime), duration),
        });
      } catch {}
    }
  }, [currentTime, duration, playbackRate, isVideo]);

  const handleDownload = useCallback(async () => {
    if (!displaySrc || !currentItem) return;
    const isAnimation = isGif || Boolean(currentItem.name && (currentItem.name.endsWith('.mp4') || currentItem.name.includes('animation') || currentItem.name.endsWith('.gif')));
    const rawName = currentItem.name || (isVideo || isAnimation ? `video_${Date.now()}.mp4` : `photo_${Date.now()}.jpg`);
    const defaultName = isAnimation ? rawName.replace(/\.gif$/i, '.mp4') : rawName;

    const filters = (isVideo || isAnimation)
      ? [{ name: 'video/mp4 (*.mp4 *.mp4v *.mpg4)', extensions: ['mp4', 'mp4v', 'mpg4'] }, { name: 'All Files', extensions: ['*'] }]
      : [{ name: 'Image', extensions: ['jpg', 'jpeg', 'png', 'webp'] }, { name: 'All Files', extensions: ['*'] }];

    try {
      if (window.orbita && window.orbita.saveFileAs) {
        let arrayBuffer: ArrayBuffer | null = null;
        if (blob) {
          arrayBuffer = await blob.arrayBuffer();
        } else if (displaySrc.startsWith('blob:') || displaySrc.startsWith('data:')) {
          const response = await fetch(displaySrc);
          const fetchedBlob = await response.blob();
          arrayBuffer = await fetchedBlob.arrayBuffer();
        } else {
          const fileSecret = currentItem.key || currentItem.sharedSecret;
          if (fileSecret) {
            const item = await mediaManager.getMedia(displaySrc, fileSecret, defaultName);
            if (item && item.blobUrl) {
              const response = await fetch(item.blobUrl);
              const fetchedBlob = await response.blob();
              arrayBuffer = await fetchedBlob.arrayBuffer();
            }
          }
          if (!arrayBuffer) {
            const response = await fetch(displaySrc);
            const fetchedBlob = await response.blob();
            arrayBuffer = await fetchedBlob.arrayBuffer();
          }
        }
        if (arrayBuffer) {
          const uint8 = new Uint8Array(arrayBuffer);
          await window.orbita.saveFileAs(uint8, defaultName, filters);
          return;
        }
      }
    } catch (err) {
      console.error('Failed to save file:', err);
    }
    const a = document.createElement('a');
    a.href = displaySrc;
    a.download = defaultName;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
  }, [displaySrc, currentItem, isVideo, isGif, blob]);

  const handleCopyImage = useCallback(async () => {
    if (!displaySrc) return;
    try {
      let imageBlob = blob;
      if (!imageBlob) {
        const response = await fetch(displaySrc);
        imageBlob = await response.blob();
      }
      const arrayBuffer = await imageBlob.arrayBuffer();
      const base64 = arrayBufferToBase64(arrayBuffer);

      if (window.orbita && window.orbita.copyImage) {
        await window.orbita.copyImage(base64);
        useToastStore.getState().showToast(t('common.image_saved_to_clipboard'), 'image');
        return;
      }

      await navigator.clipboard.write([
        new ClipboardItem({ [imageBlob.type || 'image/png']: imageBlob }),
      ]);
      useToastStore.getState().showToast(t('common.image_saved_to_clipboard'), 'image');
    } catch (err) {
      console.error('Failed to copy image:', err);
    }
  }, [displaySrc, blob, t]);

  const handleRotate = () => {
    setRotation((r) => (r + 90) % 360);
  };

  const handleTogglePlay = () => {
    const video = videoRef.current;
    if (!video) return;
    if (video.paused) {
      video.muted = isMuted;
      video.play().then(() => setIsPlaying(true)).catch(() => {
        video.muted = true;
        setIsMuted(true);
        video.play().then(() => setIsPlaying(true)).catch(() => setIsPlaying(false));
      });
    } else {
      video.pause();
      setIsPlaying(false);
    }
  };

  const handleVolumeChange = useCallback((newVol: number) => {
    setVolume(newVol);
    if (videoRef.current) {
      videoRef.current.volume = newVol;
      if (newVol === 0) {
        videoRef.current.muted = true;
        setIsMuted(true);
      } else if (isMuted) {
        videoRef.current.muted = false;
        setIsMuted(false);
      }
    }
  }, [isMuted]);

  const handleToggleMute = useCallback(() => {
    setIsMuted((prev) => {
      const next = !prev;
      if (videoRef.current) {
        videoRef.current.muted = next;
        if (!next && volume === 0) {
          setVolume(1);
          videoRef.current.volume = 1;
        }
      }
      return next;
    });
  }, [volume]);

  const handleSelectSpeed = useCallback((speed: number) => {
    setPlaybackRate(speed);
    if (videoRef.current) {
      videoRef.current.playbackRate = speed;
    }
  }, []);

  const handleVideoMeta = useCallback((_vw: number, _vh: number, dur: number, cur: number) => {
    setDuration(dur);
    setCurrentTime(cur);
  }, []);

  const handleTogglePiP = useCallback(async () => {
    const v = videoRef.current;
    if (!v) return;
    try {
      if (v.hasAttribute('disablePictureInPicture')) {
        v.removeAttribute('disablePictureInPicture');
      }
      (v as any).disablePictureInPicture = false;
      if (document.pictureInPictureElement === v) {
        await document.exitPictureInPicture();
      } else if (typeof v.requestPictureInPicture === 'function') {
        if (v.readyState < 1) {
          v.play().catch(() => {});
        }
        await v.requestPictureInPicture();
      }
    } catch (err) {
      console.warn('[MediaViewer] PiP failed:', err);
    }
  }, []);

  const handleToggleFullscreen = useCallback(async () => {
    try {
      if (document.fullscreenElement) {
        await document.exitFullscreen();
      } else if (viewerRootRef.current?.requestFullscreen) {
        await viewerRootRef.current.requestFullscreen();
      } else if (videoRef.current?.requestFullscreen) {
        await videoRef.current.requestFullscreen();
      }
    } catch {}
  }, []);

  useEffect(() => {
    const handleFsChange = () => {
      setIsViewerFullscreen(Boolean(document.fullscreenElement));
    };
    document.addEventListener('fullscreenchange', handleFsChange);
    return () => document.removeEventListener('fullscreenchange', handleFsChange);
  }, []);

  const handleCopyFrame = useCallback(async () => {
    if (!videoRef.current) return;
    const v = videoRef.current;
    if (!v.videoWidth || !v.videoHeight) return;
    try {
      const canvas = document.createElement('canvas');
      canvas.width = v.videoWidth;
      canvas.height = v.videoHeight;
      const ctx = canvas.getContext('2d');
      if (ctx) {
        ctx.drawImage(v, 0, 0, canvas.width, canvas.height);
        const dataUrl = canvas.toDataURL('image/png');
        if (window.orbita?.copyImage) {
          const base64 = dataUrl.replace(/^data:image\/png;base64,/, '');
          await window.orbita.copyImage(base64);
        }
        canvas.toBlob(async (b) => {
          if (b && navigator.clipboard && (window as any).ClipboardItem) {
            try {
              await navigator.clipboard.write([new (window as any).ClipboardItem({ 'image/png': b })]);
            } catch {}
          }
        }, 'image/png');
        useToastStore.getState().showToast(t('mediaViewer.frameCopied', 'Кадр скопирован в буфер обмена'), 'image');
      }
    } catch {}
  }, [t]);

  const handleSendFromTime = useCallback((timeSec: number) => {
    const timeFormatted = formatVideoTime(timeSec);
    if (navigator.clipboard) {
      navigator.clipboard.writeText(timeFormatted).catch(() => {});
    }
    useToastStore.getState().showToast(t('mediaViewer.timestampCopied', 'Отметка времени скопирована'), 'text');
  }, [t]);

  const handlePopOutWindow = useCallback((e: React.MouseEvent) => {
    e.stopPropagation();
    const enrichedItems = items.map((it, idx) => {
      if (idx === currentIndex && displaySrc && !it.directUrl) {
        return { ...it, directUrl: displaySrc };
      }
      const sec = it.key || it.sharedSecret || sharedSecret || '';
      const cached = it.url ? mediaManager.getCachedMedia(it.url, sec) : null;
      if (cached?.blobUrl && !it.directUrl) {
        return { ...it, directUrl: cached.blobUrl };
      }
      return it;
    });
    const opened = tryOpenInSeparateMediaWindow({
      items: enrichedItems,
      initialIndex: currentIndex,
      sharedSecret,
      chatId: currentItem?.chatId,
      usersById,
      myUserId: myUserId || undefined,
      myNickname: myNickname || undefined,
    });
    if (opened) {
      finishClose();
    }
  }, [items, currentIndex, displaySrc, sharedSecret, currentItem?.chatId, usersById, myUserId, myNickname, finishClose]);

  const handleOpenAllMedia = useCallback(() => {
    if (onOpenAllMedia) {
      onOpenAllMedia();
      handleAnimatedClose();
      return;
    }
    if (currentItem?.chatId) {
      useChatStore.getState().setActiveProfileChatId(currentItem.chatId);
      handleAnimatedClose();
    }
  }, [onOpenAllMedia, currentItem?.chatId, handleAnimatedClose]);

  useEffect(() => {
    if (!isVideo) return;
    let animId: number;
    const syncTimeDom = (cur: number, dur: number, videoEl: HTMLVideoElement | null) => {
      const pct = dur > 0 ? (cur / dur) * 100 : 0;
      if (videoProgressFillRef.current) videoProgressFillRef.current.style.width = `${pct}%`;
      if (videoTimeDisplayRef.current) videoTimeDisplayRef.current.textContent = formatVideoTime(cur);
      if (videoRemainingDisplayRef.current) {
        videoRemainingDisplayRef.current.textContent = showRemainingTime
          ? `-${formatVideoTime(Math.max(0, dur - cur))}`
          : formatVideoTime(dur);
      }
      if (videoEl && dur > 0 && videoEl.buffered && videoEl.buffered.length > 0) {
        try {
          const end = videoEl.buffered.end(videoEl.buffered.length - 1);
          setBufferedFraction(Math.max(0, Math.min(1, end / dur)));
        } catch {}
      }
    };
    const tick = () => {
      const v = videoRef.current;
      if (v && !isVideoDraggingRef.current) {
        const cur = v.currentTime;
        const dur = (v.duration && isFinite(v.duration)) ? v.duration : (duration || 0);
        syncTimeDom(cur, dur, v);
      }
      if (videoRef.current && !videoRef.current.paused) {
        animId = requestAnimationFrame(tick);
      }
    };
    if (isPlaying) {
      animId = requestAnimationFrame(tick);
    } else {
      const v = videoRef.current;
      const cur = v ? v.currentTime : currentTime;
      const dur = (v && v.duration && isFinite(v.duration)) ? v.duration : (duration || 0);
      syncTimeDom(cur, dur, v);
    }
    return () => {
      if (animId) cancelAnimationFrame(animId);
    };
  }, [isVideo, isPlaying, duration, currentTime, showRemainingTime]);

  const updateVideoProgress = useCallback((clientX: number) => {
    const el = videoProgressRef.current;
    const video = videoRef.current;
    const dur = (video && video.duration && isFinite(video.duration)) ? video.duration : (duration || 0);
    if (!el || !video || !dur || dur <= 0) return 0;
    const rect = el.getBoundingClientRect();
    const rawPercent = (clientX - rect.left) / rect.width;
    const clampedPercent = Math.max(0, Math.min(rawPercent, 1));
    const newTime = clampedPercent * dur;
    if (videoProgressFillRef.current) videoProgressFillRef.current.style.width = `${clampedPercent * 100}%`;
    if (videoTimeDisplayRef.current) videoTimeDisplayRef.current.textContent = formatVideoTime(newTime);
    if (videoRemainingDisplayRef.current) {
      videoRemainingDisplayRef.current.textContent = showRemainingTime
        ? `-${formatVideoTime(Math.max(0, dur - newTime))}`
        : formatVideoTime(dur);
    }
    return newTime;
  }, [duration, showRemainingTime]);

  const handleProgressMouseDown = useCallback((e: React.MouseEvent<HTMLDivElement>) => {
    e.stopPropagation();
    isVideoDraggingRef.current = true;
    updateVideoProgress(e.clientX);
    const handleMouseMove = (moveEvent: MouseEvent) => {
      if (!isVideoDraggingRef.current) return;
      updateVideoProgress(moveEvent.clientX);
    };
    const handleMouseUp = (upEvent: MouseEvent) => {
      if (isVideoDraggingRef.current) {
        isVideoDraggingRef.current = false;
        const finalTime = updateVideoProgress(upEvent.clientX);
        if (videoRef.current && finalTime !== undefined) {
          videoRef.current.currentTime = finalTime;
          setCurrentTime(finalTime);
        }
      }
      window.removeEventListener('mousemove', handleMouseMove);
      window.removeEventListener('mouseup', handleMouseUp);
    };
    window.addEventListener('mousemove', handleMouseMove);
    window.addEventListener('mouseup', handleMouseUp);
  }, [updateVideoProgress]);

  const handleProgressTouchStart = useCallback((e: React.TouchEvent<HTMLDivElement>) => {
    if (!e.touches[0]) return;
    e.stopPropagation();
    isVideoDraggingRef.current = true;
    updateVideoProgress(e.touches[0].clientX);
    const handleTouchMove = (moveEvent: TouchEvent) => {
      if (!isVideoDraggingRef.current || !moveEvent.touches[0]) return;
      updateVideoProgress(moveEvent.touches[0].clientX);
    };
    const handleTouchEnd = (endEvent: TouchEvent) => {
      if (isVideoDraggingRef.current) {
        isVideoDraggingRef.current = false;
        const touch = endEvent.changedTouches[0];
        if (touch) {
          const finalTime = updateVideoProgress(touch.clientX);
          if (videoRef.current && finalTime !== undefined) {
            videoRef.current.currentTime = finalTime;
            setCurrentTime(finalTime);
          }
        }
      }
      window.removeEventListener('touchmove', handleTouchMove);
      window.removeEventListener('touchend', handleTouchEnd);
    };
    window.addEventListener('touchmove', handleTouchMove, { passive: true });
    window.addEventListener('touchend', handleTouchEnd);
  }, [updateVideoProgress]);

  useEffect(() => {
    if (!isOpen) return;
    document.body.setAttribute('data-media-viewer-open', 'true');
    const pausedVideos = new Set<HTMLVideoElement>();
    const viewerRoot = viewerRootRef.current;
    const allVideos = Array.from(document.querySelectorAll('#root video')) as HTMLVideoElement[];
    allVideos.forEach((v) => {
      if (viewerRoot && viewerRoot.contains(v)) return;
      if (!v.paused) {
        try {
          v.pause();
          pausedVideos.add(v);
        } catch {}
      }
    });
    return () => {
      document.body.removeAttribute('data-media-viewer-open');
      pausedVideos.forEach((v) => {
        try { v.play().catch(() => {}); } catch {}
      });
    };
  }, [isOpen]);

  if (!isOpen) return null;

  const typeLabel = isVideo ? t('mediaViewer.video', 'Видео') : isGif ? t('mediaViewer.gif', 'GIF') : t('mediaViewer.photo', 'Фотография');
  const dateStr = currentItem?.time ? formatTelegramDate(currentItem.time, i18n.language) : '';
  const senderStr = dynamicSender;

  const userFontFamily = useChatStore((s) => s.fontFamily);
  const activeFont = (userFontFamily && userFontFamily !== 'system' && FONT_MAP[userFontFamily as FontFamily])
    ? FONT_MAP[userFontFamily as FontFamily]
    : 'var(--main-font, system-ui, -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif)';

  const slidePaddingTop = 54;
  const slidePaddingBottom = carouselItems.length > 1 ? 160 : 100;

  const slideStepPx = stageWidth + SLIDES_GAP;

  const viewerContent = (
    <div
      ref={viewerRootRef}
      id="telegram-media-viewer-root"
      style={{
        position: isWindowMode ? 'relative' : 'fixed',
        top: isWindowMode ? 0 : 'var(--titlebar-height, 0px)',
        left: 0,
        right: 0,
        bottom: 0,
        width: '100%',
        height: isWindowMode ? '100%' : 'calc(100% - var(--titlebar-height, 0px))',
        zIndex: isWindowMode ? 1 : 999999,
        backgroundColor: isWindowMode ? 'transparent' : 'rgba(18, 20, 24, 0.90)',
        backdropFilter: 'none',
        WebkitBackdropFilter: 'none',
        display: 'flex',
        flexDirection: 'column',
        alignItems: 'center',
        justifyContent: 'center',
        userSelect: 'none',
        overflow: 'hidden',
        cursor: areControlsVisible ? (zoomScale > 1 ? (isDragging ? 'grabbing' : 'grab') : 'default') : 'none',
        fontFamily: activeFont,
      }}
      onClick={() => {
        if (swipeRef.current.didSwipe || performance.now() - lastDragEndAtRef.current < 120) return;
        handleAnimatedClose();
      }}
    >
      <style>{`
        #telegram-media-viewer-root,
        #telegram-media-viewer-root * {
          font-family: var(--main-font, inherit) !important;
        }
      `}</style>

      {!isWindowMode && (
        <div
          ref={chromeTopRef}
          style={{
            position: 'absolute',
            top: 14,
            right: 20,
            display: 'flex',
            alignItems: 'center',
            gap: 8,
            zIndex: 120,
            opacity: areControlsVisible ? 1 : 0,
            pointerEvents: areControlsVisible ? 'auto' : 'none',
            transition: 'opacity 0.15s ease',
          }}
        >
          {typeof window !== 'undefined' && Boolean((window as any).orbita?.openMediaWindow) && (
            <button
              type="button"
              onClick={handlePopOutWindow}
              aria-label={t('mediaViewer.openInSeparateWindow', 'Открыть в отдельном окне')}
              className="hover:bg-white/20 active:scale-95 transition-all"
              style={{
                width: 40,
                height: 40,
                borderRadius: '50%',
                border: 'none',
                backgroundColor: 'rgba(255, 255, 255, 0.10)',
                color: '#ffffff',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                cursor: 'pointer',
              }}
            >
              <ExternalLink size={18} />
            </button>
          )}

          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              handleAnimatedClose();
            }}
            aria-label={t('common.close', 'Закрыть')}
            className="hover:bg-white/20 active:scale-95 transition-all"
            style={{
              width: 40,
              height: 40,
              borderRadius: '50%',
              border: 'none',
              backgroundColor: 'rgba(255, 255, 255, 0.10)',
              color: '#ffffff',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              cursor: 'pointer',
            }}
          >
            <X size={20} />
          </button>
        </div>
      )}

      {items.length > 1 && (
        <button
          type="button"
          onClick={(e) => {
            e.stopPropagation();
            if (currentIndex > 0) navigateToIndex(currentIndex - 1);
          }}
          disabled={currentIndex === 0}
          style={{
            position: 'absolute',
            left: 20,
            top: '50%',
            transform: 'translateY(-50%)',
            width: 44,
            height: 44,
            borderRadius: '50%',
            border: 'none',
            cursor: currentIndex > 0 ? 'pointer' : 'default',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            opacity: currentIndex === 0 ? 0 : (isPhoto || areControlsVisible ? 1 : 0),
            pointerEvents: currentIndex > 0 && (isPhoto || areControlsVisible) ? 'auto' : 'none',
            transition: 'background-color 0.15s ease, color 0.15s ease, opacity 0.15s ease',
            zIndex: 100,
            backgroundColor: 'transparent',
            color: 'rgba(255, 255, 255, 0.72)',
          }}
          onMouseEnter={(e) => {
            if (currentIndex > 0) {
              e.currentTarget.style.backgroundColor = 'rgba(255, 255, 255, 0.14)';
              e.currentTarget.style.color = '#ffffff';
            }
          }}
          onMouseLeave={(e) => {
            e.currentTarget.style.backgroundColor = 'transparent';
            e.currentTarget.style.color = 'rgba(255, 255, 255, 0.72)';
          }}
          aria-label={t('mediaViewer.previousPhoto', 'Предыдущее')}
        >
          <ChevronLeft size={26} strokeWidth={2.2} />
        </button>
      )}

      {items.length > 1 && (
        <button
          type="button"
          onClick={(e) => {
            e.stopPropagation();
            if (currentIndex < items.length - 1) navigateToIndex(currentIndex + 1);
          }}
          disabled={currentIndex === items.length - 1}
          style={{
            position: 'absolute',
            right: 20,
            top: '50%',
            transform: 'translateY(-50%)',
            width: 44,
            height: 44,
            borderRadius: '50%',
            border: 'none',
            cursor: currentIndex < items.length - 1 ? 'pointer' : 'default',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            opacity: currentIndex === items.length - 1 ? 0 : (isPhoto || areControlsVisible ? 1 : 0),
            pointerEvents: currentIndex < items.length - 1 && (isPhoto || areControlsVisible) ? 'auto' : 'none',
            transition: 'background-color 0.15s ease, color 0.15s ease, opacity 0.15s ease',
            zIndex: 100,
            backgroundColor: 'transparent',
            color: 'rgba(255, 255, 255, 0.72)',
          }}
          onMouseEnter={(e) => {
            if (currentIndex < items.length - 1) {
              e.currentTarget.style.backgroundColor = 'rgba(255, 255, 255, 0.14)';
              e.currentTarget.style.color = '#ffffff';
            }
          }}
          onMouseLeave={(e) => {
            e.currentTarget.style.backgroundColor = 'transparent';
            e.currentTarget.style.color = 'rgba(255, 255, 255, 0.72)';
          }}
          aria-label={t('mediaViewer.nextPhoto', 'Следующее')}
        >
          <ChevronRight size={26} strokeWidth={2.2} />
        </button>
      )}

      <div
        ref={stageRef}
        onPointerDown={handleStagePointerDown}
        onPointerMove={handleStagePointerMove}
        onPointerUp={finishStageSwipe}
        onPointerCancel={finishStageSwipe}
        style={{
          position: 'relative',
          width: '100%',
          height: '100%',
          overflow: 'hidden',
          touchAction: 'none',
        }}
      >
        <div
          ref={trackRef}
          style={{
            position: 'absolute',
            inset: 0,
            willChange: 'transform',
          }}
        >
          {neighborsMounted && prevItem && zoomScale === 1 && (
            <div
              key={`prev_${prevItem.id || prevItem.url}_${currentIndex - 1}`}
              style={{
                position: 'absolute',
                inset: 0,
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                paddingTop: slidePaddingTop,
                paddingBottom: slidePaddingBottom,
                paddingLeft: 60,
                paddingRight: 60,
                boxSizing: 'border-box',
                transform: `translate3d(${-slideStepPx}px, 0, 0)`,
                pointerEvents: 'none',
              }}
            >
              <MediaViewerSlide
                item={prevItem}
                isActive={false}
                sharedSecret={sharedSecret}
                zoomScale={1}
                rotation={0}
                panOffset={{ x: 0, y: 0 }}
                isDragging={false}
                areControlsVisible={false}
                playbackRate={1}
                isMuted={true}
                isPlaying={false}
                videoFirstFrame={null}
              />
            </div>
          )}

          {currentItem && (
            <div
              ref={activeSlideWrapperRef}
              key={`active_${currentItem.id || currentItem.url}_${currentIndex}`}
              style={{
                position: 'absolute',
                inset: 0,
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                paddingTop: slidePaddingTop,
                paddingBottom: slidePaddingBottom,
                paddingLeft: 60,
                paddingRight: 60,
                boxSizing: 'border-box',
                zIndex: 2,
              }}
            >
              <MediaViewerSlide
                item={currentItem}
                isActive={true}
                sharedSecret={sharedSecret}
                zoomScale={zoomScale}
                rotation={rotation}
                panOffset={panOffset}
                isDragging={isDragging}
                areControlsVisible={areControlsVisible}
                playbackRate={playbackRate}
                isMuted={isMuted}
                isPlaying={isPlaying}
                videoFirstFrame={videoFirstFrame}
                videoRef={videoRef}
                activeMediaBoxRef={activeMediaBoxRef}
                onActiveMediaResolved={setResolvedActive}
                onMouseDownMedia={handleImageMouseDown}
                onDoubleClickMedia={handleImageDoubleClick}
                onTogglePlay={handleTogglePlay}
                onVideoHoverChange={setIsVideoControlsHovered}
                onVideoMeta={handleVideoMeta}
                onVideoPlayState={setIsPlaying}
                onCaptureVideoFrame={captureVideoFrame}
              />
            </div>
          )}

          {neighborsMounted && nextItem && zoomScale === 1 && (
            <div
              key={`next_${nextItem.id || nextItem.url}_${currentIndex + 1}`}
              style={{
                position: 'absolute',
                inset: 0,
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                paddingTop: slidePaddingTop,
                paddingBottom: slidePaddingBottom,
                paddingLeft: 60,
                paddingRight: 60,
                boxSizing: 'border-box',
                transform: `translate3d(${slideStepPx}px, 0, 0)`,
                pointerEvents: 'none',
              }}
            >
              <MediaViewerSlide
                item={nextItem}
                isActive={false}
                sharedSecret={sharedSecret}
                zoomScale={1}
                rotation={0}
                panOffset={{ x: 0, y: 0 }}
                isDragging={false}
                areControlsVisible={false}
                playbackRate={1}
                isMuted={true}
                isPlaying={false}
                videoFirstFrame={null}
              />
            </div>
          )}
        </div>
      </div>

      {isVideo && !isClosingViewer && (
        <div ref={videoControlsWrapperRef} className="video-controls-bar" onClick={(e) => e.stopPropagation()}>
          <MediaViewerVideoControls
            carouselItemsLength={carouselItems.length}
            isPlaying={isPlaying}
            areControlsVisible={areControlsVisible}
            isVideoControlsHovered={isVideoControlsHovered}
            isVideoProgressHovered={isVideoProgressHovered}
            isMuted={isMuted}
            volume={volume}
            playbackRate={playbackRate}
            currentTime={currentTime}
            duration={duration}
            bufferedFraction={bufferedFraction}
            isFullscreen={isViewerFullscreen}
            isClosing={isClosingViewer}
            videoProgressRef={videoProgressRef}
            videoProgressFillRef={videoProgressFillRef}
            videoTimeDisplayRef={videoTimeDisplayRef}
            videoRemainingDisplayRef={videoRemainingDisplayRef}
            showRemaining={showRemainingTime}
            onToggleRemaining={() => setShowRemainingTime((prev) => !prev)}
            onTogglePlay={handleTogglePlay}
            onToggleMute={handleToggleMute}
            onTogglePiP={handleTogglePiP}
            onToggleFullscreen={handleToggleFullscreen}
            onVolumeChange={handleVolumeChange}
            onSelectSpeed={handleSelectSpeed}
            onProgressMouseDown={handleProgressMouseDown}
            onProgressTouchStart={handleProgressTouchStart}
            setIsVideoControlsHovered={setIsVideoControlsHovered}
            setIsVideoProgressHovered={setIsVideoProgressHovered}
          />
        </div>
      )}

      {currentItem?.caption && currentItem.caption.trim().length > 0 && (
        <div
          onClick={(e) => e.stopPropagation()}
          style={{
            position: 'fixed',
            bottom: isVideo
              ? (carouselItems.length > 1 ? 164 : 102)
              : (carouselItems.length > 1 ? 82 : 70),
            left: '50%',
            transform: 'translateX(-50%)',
            maxWidth: 'min(560px, calc(100vw - 64px))',
            maxHeight: '108px',
            overflowY: 'auto',
            padding: '6px 14px',
            backgroundColor: 'rgba(33, 33, 33, 0.78)',
            borderRadius: '8px',
            color: '#ffffff',
            fontSize: '13.5px',
            lineHeight: 1.4,
            textAlign: 'center',
            opacity: areControlsVisible ? 1 : 0,
            pointerEvents: areControlsVisible ? 'auto' : 'none',
            transition: 'opacity 0.15s ease',
            zIndex: 115,
            userSelect: 'text',
            WebkitUserSelect: 'text',
            whiteSpace: 'pre-wrap',
            wordBreak: 'break-word',
          }}
          className="custom-scrollbar"
        >
          {currentItem.caption}
        </div>
      )}

      {currentItem && (
        <div
          ref={chromeBottomRef}
          onClick={(e) => e.stopPropagation()}
          style={{
            position: 'absolute',
            bottom: 0,
            left: 0,
            right: 0,
            height: 70,
            padding: '0 24px',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            background: 'transparent',
            opacity: areControlsVisible ? 1 : 0,
            pointerEvents: areControlsVisible ? 'auto' : 'none',
            transition: 'opacity 0.15s ease',
            zIndex: 100,
          }}
        >
          <div
            onClick={() => {
              if (currentItem.messageId && onGoToMessage) {
                onGoToMessage(currentItem.messageId);
                handleAnimatedClose();
              }
            }}
            style={{
              display: 'flex',
              flexDirection: 'column',
              gap: 2,
              minWidth: 180,
              maxWidth: '28vw',
              cursor: currentItem.messageId && onGoToMessage ? 'pointer' : 'default',
            }}
          >
            <span style={{ fontSize: '13px', fontWeight: 600, color: '#ffffff' }} className="truncate">
              {items.length > 1 ? t('mediaViewer.counter', { type: typeLabel, current: currentIndex + 1, total: items.length }) : typeLabel}
            </span>
            <span style={{ fontSize: '11.5px', color: 'rgba(255,255,255,0.82)' }} className="truncate">
              {senderStr ? `${senderStr} • ` : ''}{dateStr}
            </span>
          </div>

          {carouselItems.length > 1 && (
            <div
              ref={carouselRef}
              style={{
                display: 'flex',
                alignItems: 'center',
                gap: 5,
                maxWidth: 'min(500px, 50vw)',
                overflowX: 'auto',
                padding: '4px 0',
              }}
              className="no-scrollbar"
              onClick={(e) => e.stopPropagation()}
            >
              {carouselItems.map((item) => {
                const globalIdx = items.indexOf(item);
                return (
                  <CarouselThumbnail
                    key={item.id}
                    item={item}
                    sharedSecret={sharedSecret}
                    isSelected={globalIdx === currentIndex}
                    onClick={() => {
                      if (globalIdx !== -1) {
                        navigateToIndex(globalIdx);
                      }
                    }}
                  />
                );
              })}
            </div>
          )}

          <div style={{ display: 'flex', alignItems: 'center', gap: 14, minWidth: 180, justifyContent: 'flex-end', position: 'relative' }}>
            {isPhoto && (
              <button
                type="button"
                onClick={handleRotate}
                style={{ background: 'none', border: 'none', color: '#ffffff', cursor: 'pointer', padding: 6, borderRadius: '50%' }}
                className="hover:bg-white/15 transition-colors"
                aria-label={t('mediaViewer.rotate', 'Повернуть')}
              >
                <RotateCw size={19} />
              </button>
            )}

            <button
              type="button"
              onClick={handleDownload}
              style={{ background: 'none', border: 'none', color: '#ffffff', cursor: 'pointer', padding: 6, borderRadius: '50%' }}
              className="hover:bg-white/15 transition-colors"
              aria-label={t('mediaViewer.save', 'Сохранить')}
            >
              <Download size={20} />
            </button>

            <button
              type="button"
              onClick={() => setShowOptionsMenu(!showOptionsMenu)}
              style={{ background: 'none', border: 'none', color: '#ffffff', cursor: 'pointer', padding: 6, borderRadius: '50%' }}
              className="hover:bg-white/15 transition-colors"
              aria-label={t('mediaViewer.options', 'Опции')}
            >
              <MoreVertical size={20} />
            </button>

            {showOptionsMenu && (
              <MediaViewerOptionsMenu
                ref={optionsMenuRef}
                currentItem={currentItem}
                isPhoto={isPhoto}
                isVideo={isVideo}
                currentTime={currentTime}
                onGoToMessage={(msgId) => {
                  if (onGoToMessage) onGoToMessage(msgId);
                  handleAnimatedClose();
                }}
                onForwardMessage={(msgId) => {
                  if (onForwardMessage) onForwardMessage(msgId);
                }}
                onDeleteMessage={(msgId) => {
                  if (onDeleteMessage) onDeleteMessage(msgId);
                }}
                onOpenAllMedia={onOpenAllMedia || handleOpenAllMedia}
                onClose={() => setShowOptionsMenu(false)}
                onCopyImage={handleCopyImage}
                onCopyFrame={handleCopyFrame}
                onSendFromTime={handleSendFromTime}
                onDownload={handleDownload}
              />
            )}
          </div>
        </div>
      )}
    </div>
  );

  return isWindowMode
    ? viewerContent
    : (typeof document !== 'undefined' ? createPortal(viewerContent, document.body) : null);
};
