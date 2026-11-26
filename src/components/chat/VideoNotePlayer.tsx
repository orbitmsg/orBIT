import React, { useEffect, useRef, useState, useCallback, memo } from 'react';
import { X, Play } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { useChatStore, type Message } from '../../store/useChatStore';
import { useAudioStore } from '../../store/useAudioStore';
import { useUploadProgressStore } from '../../store/useUploadProgressStore';
import { useDecryptedMedia } from '../../lib/media-utils';
import { MessageReactions } from './ReactionBadge';
import { appVisibility } from '../../utils/appVisibility';
import { sendMediaListenedReceipt } from '../../services/receiptService';

interface VideoNotePlayerProps {
  url: string;
  fileName?: string;
  sharedSecret?: string;
  mime?: string;
  chatId?: string;
  messageId?: string;
  msg?: Message;
  timeNode?: React.ReactNode;
  isOwn?: boolean;
  reactions?: Record<string, string[]>;
  onToggleReaction?: (emoji: string) => void;
  onCancelUpload?: () => void;
  onContextMenu?: (e: React.MouseEvent) => void;
}

const CIRCLE_SIZE = 340;
const SEEK_NORMAL_LINE = 3;
const SEEK_ACTIVE_LINE = 5;
const SEEK_NORMAL_INSET = 1.5 * SEEK_NORMAL_LINE;
const SEEK_ACTIVE_INSET = 18;
const SEEK_TRACK_OPACITY = 0.2;
const SEEK_PROGRESS_OPACITY = 0.72;
const SEEK_SHADOW_INNER_STOP = 0.7;
const SEEK_SHADOW_OPACITY = 0.16;
const SEEK_DOT_SIZE_MIN = 6;
const SEEK_DOT_SIZE = 16;
const SEEK_DOT_SIZE_GRABBED = 22;
const SEEK_GRAB_BAND = 50;
const SEEK_SHOW_DURATION = 220;
const SEEK_HIDE_DURATION = 150;
const SEEK_GRAB_DURATION = 150;
const SEEK_GHOST_DURATION = 150;
const SEEK_GHOST_JUMP = 0.9;

const easeOutBack = (t: number): number => {
  const c1 = 1.70158;
  const c3 = c1 + 1;
  const x = t - 1;
  return 1 + c3 * x * x * x + c1 * x * x;
};

const formatRoundDuration = (seconds: number): string => {
  if (!seconds || !isFinite(seconds) || seconds < 0) return '00:00';
  const total = Math.max(0, Math.floor(seconds));
  const mins = Math.floor(total / 60);
  const secs = total % 60;
  return `${mins.toString().padStart(2, '0')}:${secs.toString().padStart(2, '0')}`;
};

export const VideoNotePlayer: React.FC<VideoNotePlayerProps> = memo(({
  url,
  fileName,
  sharedSecret,
  mime,
  chatId,
  messageId,
  msg,
  timeNode,
  isOwn = false,
  reactions,
  onToggleReaction,
  onCancelUpload,
  onContextMenu,
}) => {
  const { t } = useTranslation();
  const markVoiceListened = useChatStore((s) => s.markVoiceListened);
  const trackId = messageId || msg?.id || url;

  const currentTrackId = useAudioStore((s) => s.currentTrack?.id);
  const isGlobalPlaying = useAudioStore((s) => s.isPlaying);
  const globalDuration = useAudioStore((s) => s.duration);
  const playbackRate = useAudioStore((s) => s.playbackRate);
  const playTrack = useAudioStore((s) => s.play);
  const pauseTrack = useAudioStore((s) => s.pause);

  const isCurrentTrack = Boolean(trackId && currentTrackId === trackId);
  const isActivePlaying = isCurrentTrack && isGlobalPlaying;

  const liveProgress = useUploadProgressStore((s) => (messageId ? s.progressByKey[messageId] : undefined));
  const isUploading = Boolean(
    msg?.uploading ||
    msg?.status === 'sending' ||
    (liveProgress && liveProgress.totalBytes > 0 && liveProgress.uploadedBytes < liveProgress.totalBytes)
  );
  const uploadPercent = liveProgress && liveProgress.totalBytes > 0
    ? Math.round(liveProgress.fraction * 100)
    : 0;
  const isListened = Boolean(msg?.isListened);
  const effectiveSecret = msg?.mediaKey || sharedSecret;

  const { blobUrl, load, isLoading, isUnavailable } = useDecryptedMedia(
    url,
    effectiveSecret,
    fileName,
    mime || 'video/mp4',
    chatId,
    messageId,
    true
  );

  const videoRef = useRef<HTMLVideoElement | null>(null);
  const containerRef = useRef<HTMLDivElement | null>(null);
  const scrubCircleRef = useRef<HTMLDivElement | null>(null);
  const seekCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const shadowCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const durationLabelRef = useRef<HTMLSpanElement | null>(null);
  const lastResyncAtRef = useRef<number>(0);
  const wasPlayingRef = useRef<boolean>(false);
  const isScrubbingRef = useRef<boolean>(false);
  const suppressClickRef = useRef<boolean>(false);
  const scrubCleanupRef = useRef<(() => void) | null>(null);
  const seekAnimRef = useRef({
    shown: false,
    shownFrom: 0,
    shownTo: 0,
    shownStart: 0,
    shownDuration: SEEK_SHOW_DURATION,
    grabbed: false,
    grabFrom: 0,
    grabTo: 0,
    grabStart: 0,
    progress: 0,
    ghostProgress: 0,
    ghostStart: 0,
    ghostActive: false,
  });
  const [localDuration, setLocalDuration] = useState<number>(msg?.duration || 0);
  const [isInView, setIsInView] = useState(true);
  const [isVideoReady, setIsVideoReady] = useState(false);
  const [isScrubbingUI, setIsScrubbingUI] = useState(false);

  useEffect(() => {
    if (isActivePlaying && chatId && trackId && (!isOwn || chatId === 'notes') && !msg?.isListened) {
      markVoiceListened(chatId, trackId);
      if (!isOwn) {
        sendMediaListenedReceipt(chatId, trackId).catch(() => {});
      }
    }
  }, [isActivePlaying, chatId, trackId, isOwn, msg?.isListened, markVoiceListened]);

  useEffect(() => {
    return () => {
      scrubCleanupRef.current?.();
      scrubCleanupRef.current = null;
    };
  }, []);

  const effectiveDuration = (isCurrentTrack && globalDuration > 0)
    ? globalDuration
    : (localDuration || msg?.duration || 0);

  useEffect(() => {
    if (msg?.duration && msg.duration > 0) {
      setLocalDuration(msg.duration);
    }
  }, [msg?.duration]);

  useEffect(() => {
    const el = containerRef.current;
    if (!el || typeof IntersectionObserver === 'undefined') return;
    const observer = new IntersectionObserver(
      (entries) => {
        const entry = entries[0];
        setIsInView(Boolean(entry && entry.isIntersecting));
      },
      { threshold: 0.25 }
    );
    observer.observe(el);
    return () => observer.disconnect();
  }, []);

  useEffect(() => {
    const vid = videoRef.current;
    if (!vid || !blobUrl) return;
    vid.muted = true;

    if (isCurrentTrack) {
      vid.loop = false;
      vid.playbackRate = playbackRate;
      if (isActivePlaying) {
        if (!wasPlayingRef.current) {
          wasPlayingRef.current = true;
          const storeState = useAudioStore.getState();
          const targetTime = storeState.getLiveTime ? storeState.getLiveTime() : storeState.currentTime;
          vid.currentTime = Number.isFinite(targetTime) && targetTime > 0 ? targetTime : 0;
          lastResyncAtRef.current = performance.now();
        }
        vid.play().catch(() => {});
      } else {
        wasPlayingRef.current = false;
        vid.pause();
      }
      return;
    }

    wasPlayingRef.current = false;
    vid.loop = true;
    vid.playbackRate = 1;
    if (!isInView || document.hidden || !appVisibility.getIsVisible()) {
      vid.pause();
    } else {
      vid.play().catch(() => {});
    }
  }, [isCurrentTrack, isActivePlaying, playbackRate, isInView, blobUrl]);

  useEffect(() => {
    const handleVisibility = () => {
      const vid = videoRef.current;
      if (!vid || !blobUrl) return;
      if (document.hidden) {
        vid.pause();
      } else if (!isCurrentTrack && isInView) {
        vid.muted = true;
        vid.loop = true;
        vid.play().catch(() => {});
      } else if (isActivePlaying) {
        vid.play().catch(() => {});
      }
    };
    document.addEventListener('visibilitychange', handleVisibility);
    return () => document.removeEventListener('visibilitychange', handleVisibility);
  }, [isInView, isCurrentTrack, isActivePlaying, blobUrl]);

  const paintSeekRing = useCallback((now: number, playbackValue: number, wantShown: boolean, wantGrabbed: boolean): boolean => {
    const canvas = seekCanvasRef.current;
    if (!canvas) return false;

    const anim = seekAnimRef.current;
    if (anim.shown !== wantShown) {
      const curAmount = anim.shownStart > 0
        ? (() => {
            const t = Math.min(1, Math.max(0, (now - anim.shownStart) / anim.shownDuration));
            const eased = anim.shownTo > anim.shownFrom ? easeOutBack(t) : t;
            return anim.shownFrom + (anim.shownTo - anim.shownFrom) * eased;
          })()
        : (anim.shown ? 1 : 0);
      anim.shown = wantShown;
      anim.shownFrom = curAmount;
      anim.shownTo = wantShown ? 1 : 0;
      anim.shownStart = now;
      anim.shownDuration = wantShown ? SEEK_SHOW_DURATION : SEEK_HIDE_DURATION;
    }

    if (anim.grabbed !== wantGrabbed) {
      const curGrab = anim.grabStart > 0
        ? (() => {
            const t = Math.min(1, Math.max(0, (now - anim.grabStart) / SEEK_GRAB_DURATION));
            return anim.grabFrom + (anim.grabTo - anim.grabFrom) * t;
          })()
        : (anim.grabbed ? 1 : 0);
      anim.grabbed = wantGrabbed;
      anim.grabFrom = curGrab;
      anim.grabTo = wantGrabbed ? 1 : 0;
      anim.grabStart = now;
    }

    const shownT = anim.shownStart > 0
      ? Math.min(1, Math.max(0, (now - anim.shownStart) / anim.shownDuration))
      : 1;
    const shownAnimating = anim.shownStart > 0 && shownT < 1;
    const shownEased = anim.shownTo > anim.shownFrom ? easeOutBack(shownT) : shownT;
    const amount = shownAnimating
      ? anim.shownFrom + (anim.shownTo - anim.shownFrom) * shownEased
      : anim.shownTo;

    const grabT = anim.grabStart > 0
      ? Math.min(1, Math.max(0, (now - anim.grabStart) / SEEK_GRAB_DURATION))
      : 1;
    const grabAnimating = anim.grabStart > 0 && grabT < 1;
    const grabbed = grabAnimating
      ? anim.grabFrom + (anim.grabTo - anim.grabFrom) * grabT
      : anim.grabTo;

    let ghost = 0;
    if (anim.ghostActive) {
      const gt = Math.min(1, Math.max(0, (now - anim.ghostStart) / SEEK_GHOST_DURATION));
      ghost = 1 - gt;
      if (gt >= 1) {
        anim.ghostActive = false;
        ghost = 0;
      }
    }

    const rect = canvas.getBoundingClientRect();
    const cssSize = rect.width > 0 ? rect.width : CIRCLE_SIZE;
    const dpr = typeof window !== 'undefined' ? Math.min(window.devicePixelRatio || 1, 2) : 1;
    const pxSize = Math.round(cssSize * dpr);
    if (canvas.width !== pxSize || canvas.height !== pxSize) {
      canvas.width = pxSize;
      canvas.height = pxSize;
    }

    const ctx = canvas.getContext('2d');
    if (!ctx) return false;

    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, cssSize, cssSize);

    const value = Math.max(0, Math.min(1, playbackValue));
    if (value <= 0 && amount <= 0) {
      return shownAnimating || grabAnimating || anim.ghostActive;
    }

    const opacity = Math.max(0, Math.min(1, amount));
    const center = cssSize / 2;

    if (opacity > 0) {
      let shadowCanvas = shadowCanvasRef.current;
      if (!shadowCanvas || shadowCanvas.width !== pxSize || shadowCanvas.height !== pxSize) {
        shadowCanvas = document.createElement('canvas');
        shadowCanvas.width = pxSize;
        shadowCanvas.height = pxSize;
        const sCtx = shadowCanvas.getContext('2d');
        if (sCtx) {
          const half = pxSize / 2;
          const grad = sCtx.createRadialGradient(half, half, 0, half, half, half);
          grad.addColorStop(0, 'rgba(0, 0, 0, 0)');
          grad.addColorStop(SEEK_SHADOW_INNER_STOP, 'rgba(0, 0, 0, 0)');
          grad.addColorStop(1, `rgba(0, 0, 0, ${SEEK_SHADOW_OPACITY})`);
          sCtx.fillStyle = grad;
          sCtx.beginPath();
          sCtx.arc(half, half, half, 0, Math.PI * 2);
          sCtx.fill();
        }
        shadowCanvasRef.current = shadowCanvas;
      }
      ctx.save();
      ctx.globalAlpha = opacity;
      ctx.drawImage(shadowCanvas, 0, 0, cssSize, cssSize);
      ctx.restore();
    }

    const lineWidth = SEEK_NORMAL_LINE + (SEEK_ACTIVE_LINE - SEEK_NORMAL_LINE) * opacity;
    const stepInside = SEEK_NORMAL_INSET + (SEEK_ACTIVE_INSET - SEEK_NORMAL_INSET) * amount;
    const arcRadius = Math.max(8, center - stepInside);
    const startAngle = -Math.PI / 2;

    ctx.lineCap = 'round';
    ctx.lineWidth = lineWidth;

    if (opacity > 0) {
      ctx.save();
      ctx.globalAlpha = SEEK_TRACK_OPACITY * opacity;
      ctx.strokeStyle = '#ffffff';
      ctx.beginPath();
      ctx.arc(center, center, arcRadius, 0, Math.PI * 2);
      ctx.stroke();
      ctx.restore();
    }

    const paintArc = (prog: number, alpha: number) => {
      if (prog <= 0 || alpha <= 0) return;
      ctx.save();
      ctx.globalAlpha = SEEK_PROGRESS_OPACITY * alpha;
      ctx.strokeStyle = '#ffffff';
      ctx.beginPath();
      ctx.arc(center, center, arcRadius, startAngle, startAngle + prog * Math.PI * 2);
      ctx.stroke();
      ctx.restore();
    };

    if (ghost > 0) {
      paintArc(value, 1 - ghost);
      paintArc(anim.ghostProgress, ghost);
    } else {
      paintArc(value, 1);
    }

    if (opacity > 0) {
      const dotSize = SEEK_DOT_SIZE_MIN
        + (SEEK_DOT_SIZE - SEEK_DOT_SIZE_MIN) * amount
        + (SEEK_DOT_SIZE_GRABBED - SEEK_DOT_SIZE) * grabbed;
      const dotAngle = startAngle + value * Math.PI * 2;
      const dotX = center + arcRadius * Math.cos(dotAngle);
      const dotY = center + arcRadius * Math.sin(dotAngle);
      ctx.save();
      ctx.globalAlpha = opacity;
      ctx.fillStyle = '#ffffff';
      ctx.beginPath();
      ctx.arc(dotX, dotY, Math.max(0, dotSize / 2), 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    }

    return shownAnimating || grabAnimating || anim.ghostActive;
  }, []);

  useEffect(() => {
    const label = durationLabelRef.current;

    if (!isCurrentTrack) {
      seekAnimRef.current.shown = false;
      seekAnimRef.current.shownTo = 0;
      seekAnimRef.current.shownFrom = 0;
      seekAnimRef.current.shownStart = 0;
      seekAnimRef.current.grabbed = false;
      seekAnimRef.current.grabTo = 0;
      seekAnimRef.current.grabFrom = 0;
      seekAnimRef.current.grabStart = 0;
      seekAnimRef.current.progress = 0;
      if (seekCanvasRef.current) {
        const ctx = seekCanvasRef.current.getContext('2d');
        if (ctx) ctx.clearRect(0, 0, seekCanvasRef.current.width, seekCanvasRef.current.height);
      }
      if (label) {
        label.textContent = formatRoundDuration(effectiveDuration);
      }
      return;
    }

    let rafId: number | null = null;
    const renderProgress = () => {
      const now = performance.now();
      const state = useAudioStore.getState();
      const dur = (state.duration && state.duration > 0)
        ? state.duration
        : (videoRef.current?.duration && isFinite(videoRef.current.duration) ? videoRef.current.duration : effectiveDuration);
      const clampedDur = Math.max(0.1, dur || 1);

      let needsMoreFrames = false;
      if (!isScrubbingRef.current) {
        const liveTime = state.getLiveTime ? state.getLiveTime() : state.currentTime;
        const clampedTime = Math.max(0, Math.min(liveTime || 0, clampedDur));
        const ratio = clampedTime / clampedDur;
        seekAnimRef.current.progress = ratio;

        if (durationLabelRef.current) {
          const remaining = state.isPlaying ? Math.max(0, Math.ceil(clampedDur - clampedTime)) : Math.floor(clampedTime);
          durationLabelRef.current.textContent = formatRoundDuration(state.isPlaying ? remaining : (clampedDur - remaining > 0.2 ? clampedTime : clampedDur));
        }

        const wantShown = !state.isPlaying;
        needsMoreFrames = paintSeekRing(now, ratio, wantShown, false);

        const vid = videoRef.current;
        if (vid && state.isPlaying && !state.isSeeking) {
          if (vid.playbackRate !== state.playbackRate) {
            vid.playbackRate = state.playbackRate;
          }
          if (vid.paused && clampedTime > 0.05) {
            vid.play().catch(() => {});
          }
          const drift = Math.abs(vid.currentTime - clampedTime);
          if (clampedTime > 0.15 && drift > 0.7 && now - lastResyncAtRef.current > 1200 && clampedTime < (vid.duration || clampedDur) - 0.1) {
            lastResyncAtRef.current = now;
            vid.currentTime = clampedTime;
          }
        }
      } else {
        needsMoreFrames = paintSeekRing(now, seekAnimRef.current.progress, true, true);
      }

      if ((useAudioStore.getState().currentTrack?.id === trackId && useAudioStore.getState().isPlaying) || needsMoreFrames || isScrubbingRef.current) {
        rafId = requestAnimationFrame(renderProgress);
      } else {
        rafId = null;
      }
    };

    const scheduleFrame = () => {
      if (rafId === null) {
        rafId = requestAnimationFrame(renderProgress);
      }
    };

    renderProgress();

    const unsubSeek = useAudioStore.subscribe((state, prevState) => {
      if (state.currentTrack?.id !== trackId) return;
      if (state.isSeeking !== prevState.isSeeking && !state.isSeeking) {
        const vid = videoRef.current;
        if (vid) {
          lastResyncAtRef.current = performance.now();
          vid.currentTime = state.currentTime || 0;
        }
        scheduleFrame();
      } else if (!state.isPlaying && state.currentTime !== prevState.currentTime) {
        const vid = videoRef.current;
        if (vid && Math.abs(vid.currentTime - (state.currentTime || 0)) > 0.1) {
          vid.currentTime = state.currentTime || 0;
        }
        scheduleFrame();
      } else if (state.isPlaying !== prevState.isPlaying) {
        scheduleFrame();
      }
    });

    return () => {
      unsubSeek();
      if (rafId !== null) cancelAnimationFrame(rafId);
    };
  }, [isCurrentTrack, isActivePlaying, effectiveDuration, trackId, paintSeekRing]);

  const handleTogglePlay = useCallback((e: React.MouseEvent) => {
    e.stopPropagation();
    if (suppressClickRef.current) {
      suppressClickRef.current = false;
      return;
    }
    if (isUploading) return;
    if (!blobUrl) {
      load().catch(() => {});
      return;
    }

    if (isCurrentTrack) {
      if (isActivePlaying) {
        pauseTrack();
      } else {
        playTrack();
        if (chatId && trackId && (!isOwn || chatId === 'notes')) {
          markVoiceListened(chatId, trackId);
          if (!isOwn) {
            sendMediaListenedReceipt(chatId, trackId).catch(() => {});
          }
        }
      }
      return;
    }

    const vidDur = videoRef.current?.duration && isFinite(videoRef.current.duration)
      ? videoRef.current.duration
      : effectiveDuration;

    playTrack({
      id: trackId,
      chatId: chatId || msg?.id || '',
      title: t('chatWindow.video_note', 'Видеосообщение'),
      artist: msg?.sender || '',
      duration: vidDur || 0,
      cover: msg?.thumbnail || null,
      url,
      sharedSecret: effectiveSecret || '',
      mediaType: 'video_note',
      message: msg,
    });

    if (chatId && trackId && (!isOwn || chatId === 'notes')) {
      markVoiceListened(chatId, trackId);
      if (!isOwn) {
        sendMediaListenedReceipt(chatId, trackId).catch(() => {});
      }
    }
  }, [isUploading, blobUrl, load, isCurrentTrack, isActivePlaying, pauseTrack, playTrack, effectiveDuration, trackId, chatId, msg, t, url, effectiveSecret, markVoiceListened, isOwn]);

  const handleRingPointerDown = useCallback((e: React.PointerEvent<HTMLDivElement>) => {
    if (e.button !== 0 || isUploading || !blobUrl) return;
    const vidDur = videoRef.current?.duration && isFinite(videoRef.current.duration)
      ? videoRef.current.duration
      : effectiveDuration;
    if (!vidDur || vidDur <= 0) return;

    const circleEl = scrubCircleRef.current;
    if (!circleEl) return;

    const rect = circleEl.getBoundingClientRect();
    const radius = rect.width / 2;
    const cx = rect.left + radius;
    const cy = rect.top + radius;
    const dx0 = e.clientX - cx;
    const dy0 = e.clientY - cy;
    const distFromCenter = Math.hypot(dx0, dy0);
    const isInEdgeBand = distFromCenter >= Math.max(0, radius - SEEK_GRAB_BAND) && distFromCenter <= radius + 8;

    const startX = e.clientX;
    const startY = e.clientY;
    const activeAlready = useAudioStore.getState().currentTrack?.id === trackId;
    let didScrub = activeAlready && isInEdgeBand;
    let targetTime = 0;
    let lastPreviewSync = 0;
    let scrubRafId: number | null = null;

    const computeRatio = (clientX: number, clientY: number) => {
      const r = circleEl.getBoundingClientRect();
      const centerX = r.left + r.width / 2;
      const centerY = r.top + r.height / 2;
      let angle = Math.atan2(clientX - centerX, -(clientY - centerY));
      if (angle < 0) angle += Math.PI * 2;
      return Math.max(0, Math.min(1, angle / (Math.PI * 2)));
    };

    const applyRatio = (ratio: number) => {
      const anim = seekAnimRef.current;
      if (Math.abs(ratio - anim.progress) > SEEK_GHOST_JUMP) {
        anim.ghostProgress = anim.progress;
        anim.ghostStart = performance.now();
        anim.ghostActive = true;
      }
      anim.progress = ratio;
      targetTime = ratio * vidDur;

      if (durationLabelRef.current) {
        durationLabelRef.current.textContent = formatRoundDuration(targetTime);
      }
      const now = performance.now();
      if (videoRef.current && now - lastPreviewSync > 45) {
        lastPreviewSync = now;
        try {
          videoRef.current.currentTime = targetTime;
        } catch {}
      }
    };

    const startScrubLoop = () => {
      const tickScrub = () => {
        if (!isScrubbingRef.current) {
          scrubRafId = null;
          return;
        }
        paintSeekRing(performance.now(), seekAnimRef.current.progress, true, true);
        scrubRafId = requestAnimationFrame(tickScrub);
      };
      if (scrubRafId === null) {
        scrubRafId = requestAnimationFrame(tickScrub);
      }
    };

    if (didScrub) {
      isScrubbingRef.current = true;
      setIsScrubbingUI(true);
      suppressClickRef.current = true;
      if (useAudioStore.getState().currentTrack?.id === trackId) {
        useAudioStore.getState().setSeeking(true);
      }
      applyRatio(computeRatio(e.clientX, e.clientY));
      startScrubLoop();
    }

    const cleanup = () => {
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('pointerup', onUp);
      window.removeEventListener('pointercancel', onUp);
      if (scrubRafId !== null) {
        cancelAnimationFrame(scrubRafId);
        scrubRafId = null;
      }
      scrubCleanupRef.current = null;
    };

    const onMove = (moveEvent: PointerEvent) => {
      if (!didScrub) {
        if (Math.hypot(moveEvent.clientX - startX, moveEvent.clientY - startY) < 5) {
          return;
        }
        didScrub = true;
        isScrubbingRef.current = true;
        setIsScrubbingUI(true);
        suppressClickRef.current = true;
        if (useAudioStore.getState().currentTrack?.id === trackId) {
          useAudioStore.getState().setSeeking(true);
        }
        startScrubLoop();
      }

      applyRatio(computeRatio(moveEvent.clientX, moveEvent.clientY));
    };

    const onUp = () => {
      cleanup();
      if (!didScrub) return;

      isScrubbingRef.current = false;
      setIsScrubbingUI(false);
      setTimeout(() => {
        suppressClickRef.current = false;
      }, 80);

      if (chatId && trackId && (!isOwn || chatId === 'notes')) {
        markVoiceListened(chatId, trackId);
        if (!isOwn) {
          sendMediaListenedReceipt(chatId, trackId).catch(() => {});
        }
      }

      if (videoRef.current) {
        try {
          videoRef.current.currentTime = targetTime;
        } catch {}
      }

      const audioState = useAudioStore.getState();
      if (audioState.currentTrack?.id === trackId) {
        audioState.setSeeking(false);
        audioState.seek(targetTime);
      } else {
        playTrack({
          id: trackId,
          chatId: chatId || msg?.id || '',
          title: t('chatWindow.video_note', 'Видеосообщение'),
          artist: msg?.sender || '',
          duration: vidDur,
          cover: msg?.thumbnail || null,
          url,
          sharedSecret: effectiveSecret || '',
          mediaType: 'video_note',
          message: msg,
        });
        setTimeout(() => {
          useAudioStore.getState().seek(targetTime);
        }, 60);
      }
    };

    scrubCleanupRef.current?.();
    scrubCleanupRef.current = cleanup;
    window.addEventListener('pointermove', onMove);
    window.addEventListener('pointerup', onUp);
    window.addEventListener('pointercancel', onUp);
  }, [isUploading, blobUrl, effectiveDuration, trackId, chatId, isOwn, markVoiceListened, playTrack, msg, t, url, effectiveSecret, paintSeekRing]);

  const posterSrc = msg?.thumbnail || msg?.blurPreview || undefined;

  return (
    <div
      ref={containerRef}
      onContextMenu={onContextMenu}
      className="relative flex flex-col select-none"
      style={{
        alignItems: isOwn ? 'flex-end' : 'flex-start',
        gap: '4px',
      }}
    >
      <div
        ref={scrubCircleRef}
        onPointerDown={handleRingPointerDown}
        onClick={handleTogglePlay}
        role="button"
        tabIndex={0}
        onKeyDown={(e) => {
          if (e.key === 'Enter' || e.key === ' ') {
            e.preventDefault();
            handleTogglePlay(e as unknown as React.MouseEvent);
          }
        }}
        aria-label={fileName || t('chatWindow.video_note', 'Видеосообщение')}
        style={{
          position: 'relative',
          width: `min(${CIRCLE_SIZE}px, calc(100vw - 110px))`,
          aspectRatio: '1 / 1',
          cursor: isUploading ? 'default' : 'pointer',
          touchAction: 'none',
        }}
      >
        <div
          style={{
            position: 'relative',
            width: '100%',
            height: '100%',
            borderRadius: '50%',
            overflow: 'hidden',
            backgroundColor: '#000000',
            boxShadow: '0 2px 12px rgba(0, 0, 0, 0.28)',
          }}
        >
          {posterSrc && (!blobUrl || !isVideoReady) && (
            <img
              src={posterSrc}
              alt=""
              style={{
                position: 'absolute',
                inset: 0,
                width: '100%',
                height: '100%',
                objectFit: 'cover',
                filter: msg?.thumbnail ? 'none' : 'blur(14px)',
                transform: msg?.thumbnail ? 'none' : 'scale(1.08)',
              }}
            />
          )}

          {blobUrl && (
            <video
              ref={videoRef}
              src={blobUrl}
              poster={posterSrc}
              muted
              loop={!isCurrentTrack}
              playsInline
              preload="metadata"
              onLoadedMetadata={(e) => {
                const d = e.currentTarget.duration;
                if (isFinite(d) && d > 0) {
                  setLocalDuration(d);
                }
                setIsVideoReady(true);
              }}
              onCanPlay={() => setIsVideoReady(true)}
              style={{
                width: '100%',
                height: '100%',
                objectFit: 'cover',
                display: 'block',
              }}
            />
          )}

          {isCurrentTrack && (
            <canvas
              ref={seekCanvasRef}
              style={{
                position: 'absolute',
                inset: 0,
                width: '100%',
                height: '100%',
                pointerEvents: 'none',
                zIndex: 3,
              }}
            />
          )}

          {isCurrentTrack && !isActivePlaying && !isScrubbingUI && !isLoading && !isUploading && (
            <div
              style={{
                position: 'absolute',
                inset: 0,
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                pointerEvents: 'none',
                zIndex: 4,
              }}
            >
              <div
                style={{
                  width: '48px',
                  height: '48px',
                  borderRadius: '50%',
                  backgroundColor: 'rgba(0, 0, 0, 0.45)',
                  color: '#ffffff',
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                }}
              >
                <Play size={22} fill="currentColor" style={{ marginLeft: '2px' }} />
              </div>
            </div>
          )}

          {(isLoading || isUploading) && (
            <div
              style={{
                position: 'absolute',
                inset: 0,
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                backgroundColor: 'rgba(0, 0, 0, 0.34)',
                zIndex: 4,
              }}
            >
              {isUploading && onCancelUpload ? (
                <button
                  type="button"
                  onClick={(e) => {
                    e.stopPropagation();
                    onCancelUpload();
                  }}
                  aria-label={t('common.cancel', 'Отмена')}
                  style={{
                    width: '44px',
                    height: '44px',
                    borderRadius: '50%',
                    backgroundColor: 'rgba(0, 0, 0, 0.58)',
                    color: '#ffffff',
                    border: '2px solid rgba(255, 255, 255, 0.85)',
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                    cursor: 'pointer',
                  }}
                >
                  <X size={20} />
                </button>
              ) : (
                <svg
                  className="tg-updating-spinner"
                  viewBox="0 0 32 32"
                  width="36"
                  height="36"
                  fill="none"
                  aria-hidden="true"
                >
                  <circle
                    className="tg-updating-spinner-circle"
                    cx="16"
                    cy="16"
                    r="12"
                    stroke="#ffffff"
                    strokeWidth="2.6"
                  />
                </svg>
              )}
              {uploadPercent > 0 && uploadPercent < 100 && (
                <span
                  style={{
                    position: 'absolute',
                    bottom: '24px',
                    fontSize: '11px',
                    fontWeight: 600,
                    color: '#ffffff',
                    backgroundColor: 'rgba(0, 0, 0, 0.58)',
                    padding: '2px 8px',
                    borderRadius: '9999px',
                  }}
                >
                  {uploadPercent}%
                </span>
              )}
            </div>
          )}

          {isUnavailable && !blobUrl && (
            <div
              style={{
                position: 'absolute',
                inset: 0,
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                backgroundColor: 'rgba(0, 0, 0, 0.52)',
                color: '#ffffff',
                zIndex: 4,
              }}
            >
              <Play size={26} fill="currentColor" />
            </div>
          )}
        </div>

        <div
          style={{
            position: 'absolute',
            left: '0px',
            bottom: '0px',
            display: 'inline-flex',
            alignItems: 'center',
            gap: '5px',
            height: '20px',
            padding: '0 7px',
            borderRadius: '10px',
            backgroundColor: 'rgba(0, 0, 0, 0.42)',
            color: '#ffffff',
            fontSize: '12px',
            fontWeight: 500,
            lineHeight: '20px',
            fontVariantNumeric: 'tabular-nums',
            pointerEvents: 'none',
            zIndex: 5,
          }}
        >
          <span ref={durationLabelRef}>{formatRoundDuration(effectiveDuration)}</span>
          {!isListened && (
            <span
              style={{
                width: '5px',
                height: '5px',
                borderRadius: '50%',
                backgroundColor: '#ffffff',
                flexShrink: 0,
              }}
            />
          )}
        </div>

        {timeNode && (
          <div
            style={{
              position: 'absolute',
              right: '0px',
              bottom: '0px',
              height: '20px',
              padding: '0 7px',
              borderRadius: '10px',
              backgroundColor: 'rgba(0, 0, 0, 0.42)',
              color: '#ffffff',
              display: 'inline-flex',
              alignItems: 'center',
              pointerEvents: 'none',
              zIndex: 5,
            }}
          >
            {timeNode}
          </div>
        )}
      </div>

      {reactions && Object.keys(reactions).length > 0 && onToggleReaction && (
        <div style={{ marginTop: '2px' }}>
          <MessageReactions
            reactions={reactions}
            onToggleReaction={onToggleReaction}
            isOwn={isOwn}
            activeChatId={chatId}
          />
        </div>
      )}
    </div>
  );
});
VideoNotePlayer.displayName = 'VideoNotePlayer';
