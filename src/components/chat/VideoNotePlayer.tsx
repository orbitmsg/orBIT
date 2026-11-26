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

const CIRCLE_SIZE = 240;
const RING_STROKE = 3.5;
const RING_RADIUS = (CIRCLE_SIZE - RING_STROKE * 2 - 4) / 2;
const RING_CIRCUMFERENCE = 2 * Math.PI * RING_RADIUS;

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
  const progressCircleRef = useRef<SVGCircleElement | null>(null);
  const durationLabelRef = useRef<HTMLSpanElement | null>(null);
  const lastResyncAtRef = useRef<number>(0);
  const wasPlayingRef = useRef<boolean>(false);
  const isScrubbingRef = useRef<boolean>(false);
  const suppressClickRef = useRef<boolean>(false);
  const scrubCleanupRef = useRef<(() => void) | null>(null);
  const [localDuration, setLocalDuration] = useState<number>(msg?.duration || 0);
  const [isInView, setIsInView] = useState(true);
  const [isVideoReady, setIsVideoReady] = useState(false);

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

  useEffect(() => {
    const circle = progressCircleRef.current;
    const label = durationLabelRef.current;

    if (!isCurrentTrack) {
      if (circle) {
        circle.style.strokeDashoffset = String(RING_CIRCUMFERENCE);
      }
      if (label) {
        label.textContent = formatRoundDuration(effectiveDuration);
      }
      return;
    }

    let rafId: number | null = null;
    const renderProgress = () => {
      if (!isScrubbingRef.current) {
        const state = useAudioStore.getState();
        const dur = (state.duration && state.duration > 0)
          ? state.duration
          : (videoRef.current?.duration && isFinite(videoRef.current.duration) ? videoRef.current.duration : effectiveDuration);
        const liveTime = state.getLiveTime ? state.getLiveTime() : state.currentTime;
        const clampedDur = Math.max(0.1, dur || 1);
        const clampedTime = Math.max(0, Math.min(liveTime || 0, clampedDur));
        const ratio = clampedTime / clampedDur;

        if (progressCircleRef.current) {
          progressCircleRef.current.style.strokeDashoffset = String(RING_CIRCUMFERENCE * (1 - ratio));
        }
        if (durationLabelRef.current) {
          const remaining = state.isPlaying ? Math.max(0, Math.ceil(clampedDur - clampedTime)) : Math.floor(clampedTime);
          durationLabelRef.current.textContent = formatRoundDuration(state.isPlaying ? remaining : (clampedDur - remaining > 0.2 ? clampedTime : clampedDur));
        }

        const vid = videoRef.current;
        if (vid && state.isPlaying && !state.isSeeking) {
          if (vid.playbackRate !== state.playbackRate) {
            vid.playbackRate = state.playbackRate;
          }
          if (vid.paused && clampedTime > 0.05) {
            vid.play().catch(() => {});
          }
          const now = performance.now();
          const drift = Math.abs(vid.currentTime - clampedTime);
          if (clampedTime > 0.15 && drift > 0.7 && now - lastResyncAtRef.current > 1200 && clampedTime < (vid.duration || clampedDur) - 0.1) {
            lastResyncAtRef.current = now;
            vid.currentTime = clampedTime;
          }
        }
      }

      if (useAudioStore.getState().currentTrack?.id === trackId && useAudioStore.getState().isPlaying) {
        rafId = requestAnimationFrame(renderProgress);
      } else {
        rafId = null;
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
        renderProgress();
      } else if (!state.isPlaying && state.currentTime !== prevState.currentTime) {
        const vid = videoRef.current;
        if (vid && Math.abs(vid.currentTime - (state.currentTime || 0)) > 0.1) {
          vid.currentTime = state.currentTime || 0;
        }
        renderProgress();
      }
    });

    return () => {
      unsubSeek();
      if (rafId !== null) cancelAnimationFrame(rafId);
    };
  }, [isCurrentTrack, isActivePlaying, effectiveDuration, trackId]);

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

    const startX = e.clientX;
    const startY = e.clientY;
    let didScrub = false;
    let targetTime = 0;
    let lastPreviewSync = 0;

    const computeRatio = (clientX: number, clientY: number) => {
      const rect = circleEl.getBoundingClientRect();
      const cx = rect.left + rect.width / 2;
      const cy = rect.top + rect.height / 2;
      let angle = Math.atan2(clientX - cx, -(clientY - cy));
      if (angle < 0) angle += Math.PI * 2;
      return Math.max(0, Math.min(1, angle / (Math.PI * 2)));
    };

    const cleanup = () => {
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('pointerup', onUp);
      window.removeEventListener('pointercancel', onUp);
      scrubCleanupRef.current = null;
    };

    const onMove = (moveEvent: PointerEvent) => {
      if (!didScrub) {
        if (Math.hypot(moveEvent.clientX - startX, moveEvent.clientY - startY) < 6) {
          return;
        }
        didScrub = true;
        isScrubbingRef.current = true;
        suppressClickRef.current = true;
        if (useAudioStore.getState().currentTrack?.id === trackId) {
          useAudioStore.getState().setSeeking(true);
        }
      }

      const ratio = computeRatio(moveEvent.clientX, moveEvent.clientY);
      targetTime = ratio * vidDur;

      if (progressCircleRef.current) {
        progressCircleRef.current.style.strokeDashoffset = String(RING_CIRCUMFERENCE * (1 - ratio));
      }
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

    const onUp = () => {
      cleanup();
      if (!didScrub) return;

      isScrubbingRef.current = false;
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
  }, [isUploading, blobUrl, effectiveDuration, trackId, chatId, isOwn, markVoiceListened, playTrack, msg, t, url, effectiveSecret]);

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
          width: `${CIRCLE_SIZE}px`,
          height: `${CIRCLE_SIZE}px`,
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
            <svg
              width={CIRCLE_SIZE}
              height={CIRCLE_SIZE}
              viewBox={`0 0 ${CIRCLE_SIZE} ${CIRCLE_SIZE}`}
              style={{
                position: 'absolute',
                inset: 0,
                pointerEvents: 'none',
                transform: 'rotate(-90deg)',
                zIndex: 3,
              }}
            >
              <circle
                ref={progressCircleRef}
                cx={CIRCLE_SIZE / 2}
                cy={CIRCLE_SIZE / 2}
                r={RING_RADIUS}
                fill="none"
                stroke="rgba(255, 255, 255, 0.94)"
                strokeWidth={RING_STROKE}
                strokeLinecap="round"
                strokeDasharray={RING_CIRCUMFERENCE}
                strokeDashoffset={RING_CIRCUMFERENCE}
              />
            </svg>
          )}

          {isCurrentTrack && !isActivePlaying && !isLoading && !isUploading && (
            <div
              style={{
                position: 'absolute',
                inset: 0,
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                backgroundColor: 'rgba(0, 0, 0, 0.22)',
                zIndex: 4,
              }}
            >
              <div
                style={{
                  width: '48px',
                  height: '48px',
                  borderRadius: '50%',
                  backgroundColor: 'rgba(0, 0, 0, 0.55)',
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
