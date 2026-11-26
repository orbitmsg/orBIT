import React, { useEffect, useRef, useState, useCallback, memo } from 'react';
import { VolumeX, Volume2, X, Play, Loader2 } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { useChatStore, type Message } from '../../store/useChatStore';
import { useUploadProgressStore } from '../../store/useUploadProgressStore';
import { useDecryptedMedia } from '../../lib/media-utils';
import { formatVoiceTime } from './VoiceMessagePlayer';
import { MessageReactions } from './ReactionBadge';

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

const CIRCLE_SIZE = 212;
const RING_STROKE = 3;
const RING_RADIUS = (CIRCLE_SIZE - RING_STROKE * 2 - 4) / 2;
const RING_CIRCUMFERENCE = 2 * Math.PI * RING_RADIUS;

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
  const [isPlayingSound, setIsPlayingSound] = useState(false);
  const [progress, setProgress] = useState(0);
  const [remainingSec, setRemainingSec] = useState<number>(msg?.duration || 0);
  const [isInView, setIsInView] = useState(true);

  useEffect(() => {
    setRemainingSec(msg?.duration || 0);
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
    if (!isInView || document.hidden) {
      if (isPlayingSound) {
        vid.pause();
        vid.muted = true;
        setIsPlayingSound(false);
      } else {
        vid.pause();
      }
      return;
    }
    if (!isPlayingSound) {
      vid.muted = true;
      vid.loop = true;
      vid.play().catch(() => {});
    }
  }, [isInView, blobUrl, isPlayingSound]);

  useEffect(() => {
    const handleVisibility = () => {
      const vid = videoRef.current;
      if (!vid) return;
      if (document.hidden) {
        vid.pause();
        if (isPlayingSound) {
          vid.muted = true;
          setIsPlayingSound(false);
        }
      } else if (isInView && !isPlayingSound && blobUrl) {
        vid.muted = true;
        vid.loop = true;
        vid.play().catch(() => {});
      }
    };
    document.addEventListener('visibilitychange', handleVisibility);
    return () => document.removeEventListener('visibilitychange', handleVisibility);
  }, [isInView, isPlayingSound, blobUrl]);

  const handleTimeUpdate = useCallback(() => {
    const vid = videoRef.current;
    if (!vid || !isPlayingSound) return;
    const dur = vid.duration && isFinite(vid.duration) ? vid.duration : (msg?.duration || 1);
    const cur = vid.currentTime || 0;
    const ratio = Math.max(0, Math.min(1, cur / Math.max(0.1, dur)));
    setProgress(ratio);
    setRemainingSec(Math.max(0, Math.ceil(dur - cur)));
  }, [isPlayingSound, msg?.duration]);

  const handleEnded = useCallback(() => {
    const vid = videoRef.current;
    setIsPlayingSound(false);
    setProgress(0);
    setRemainingSec(msg?.duration || (vid?.duration ? Math.round(vid.duration) : 0));
    if (vid) {
      vid.muted = true;
      vid.loop = true;
      vid.currentTime = 0;
      if (isInView && !document.hidden) {
        vid.play().catch(() => {});
      }
    }
  }, [isInView, msg?.duration]);

  const handleTogglePlay = useCallback((e: React.MouseEvent) => {
    e.stopPropagation();
    if (isUploading) return;
    if (!blobUrl) {
      load().catch(() => {});
      return;
    }
    const vid = videoRef.current;
    if (!vid) return;

    if (isPlayingSound) {
      vid.muted = true;
      vid.loop = true;
      setIsPlayingSound(false);
      setProgress(0);
      setRemainingSec(msg?.duration || (vid.duration ? Math.round(vid.duration) : 0));
    } else {
      vid.loop = false;
      vid.muted = false;
      vid.currentTime = 0;
      setProgress(0);
      setIsPlayingSound(true);
      vid.play().catch(() => {});
      if (chatId && messageId) {
        markVoiceListened(chatId, messageId);
      }
    }
  }, [isUploading, blobUrl, isPlayingSound, msg?.duration, chatId, messageId, markVoiceListened]);

  const strokeDashoffset = RING_CIRCUMFERENCE * (1 - progress);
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
          borderRadius: '50%',
          overflow: 'hidden',
          cursor: isUploading ? 'default' : 'pointer',
          backgroundColor: 'rgba(18, 18, 22, 0.72)',
          transform: isPlayingSound ? 'scale(1.04)' : 'scale(1)',
          transition: 'transform 0.22s cubic-bezier(0.22, 1, 0.36, 1)',
          boxShadow: '0 4px 18px rgba(0, 0, 0, 0.32)',
        }}
      >
        {posterSrc && !blobUrl && (
          <img
            src={posterSrc}
            alt=""
            style={{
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
            muted={!isPlayingSound}
            loop={!isPlayingSound}
            playsInline
            preload="metadata"
            onTimeUpdate={handleTimeUpdate}
            onEnded={handleEnded}
            style={{
              width: '100%',
              height: '100%',
              objectFit: 'cover',
              display: 'block',
            }}
          />
        )}

        {isPlayingSound && (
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
              cx={CIRCLE_SIZE / 2}
              cy={CIRCLE_SIZE / 2}
              r={RING_RADIUS}
              fill="none"
              stroke="rgba(255, 255, 255, 0.92)"
              strokeWidth={RING_STROKE}
              strokeLinecap="round"
              strokeDasharray={RING_CIRCUMFERENCE}
              strokeDashoffset={strokeDashoffset}
              style={{ transition: 'stroke-dashoffset 0.1s linear' }}
            />
          </svg>
        )}

        {(isLoading || isUploading) && (
          <div
            style={{
              position: 'absolute',
              inset: 0,
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              backgroundColor: 'rgba(0, 0, 0, 0.38)',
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
                  backgroundColor: 'rgba(0, 0, 0, 0.6)',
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
              <Loader2 size={32} className="animate-spin text-white" />
            )}
            {uploadPercent > 0 && uploadPercent < 100 && (
              <span
                style={{
                  position: 'absolute',
                  bottom: '18px',
                  fontSize: '11px',
                  fontWeight: 600,
                  color: '#ffffff',
                  backgroundColor: 'rgba(0, 0, 0, 0.6)',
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
              backgroundColor: 'rgba(0, 0, 0, 0.55)',
              color: '#ffffff',
              zIndex: 4,
            }}
          >
            <Play size={28} />
          </div>
        )}

        <div
          style={{
            position: 'absolute',
            left: '10px',
            bottom: '10px',
            display: 'inline-flex',
            alignItems: 'center',
            gap: '4px',
            padding: '2px 7px',
            borderRadius: '9999px',
            backgroundColor: 'rgba(0, 0, 0, 0.48)',
            color: '#ffffff',
            fontSize: '11px',
            fontWeight: 500,
            fontVariantNumeric: 'tabular-nums',
            pointerEvents: 'none',
            zIndex: 5,
          }}
        >
          {isPlayingSound ? <Volume2 size={12} /> : <VolumeX size={12} />}
          <span>{formatVoiceTime(remainingSec)}</span>
          {!isOwn && !isListened && !isPlayingSound && (
            <span
              style={{
                width: '5px',
                height: '5px',
                borderRadius: '50%',
                backgroundColor: 'var(--accent-color, #8774E1)',
                marginLeft: '1px',
              }}
            />
          )}
        </div>
      </div>

      <div className="flex items-center gap-1.5" style={{ justifyContent: isOwn ? 'flex-end' : 'flex-start' }}>
        {reactions && Object.keys(reactions).length > 0 && onToggleReaction && (
          <MessageReactions
            reactions={reactions}
            onToggleReaction={onToggleReaction}
            isOwn={isOwn}
            activeChatId={chatId}
          />
        )}
        {timeNode && (
          <div
            style={{
              padding: '2px 7px',
              borderRadius: '9999px',
              backgroundColor: 'rgba(0, 0, 0, 0.36)',
              display: 'inline-flex',
              alignItems: 'center',
            }}
          >
            {timeNode}
          </div>
        )}
      </div>
    </div>
  );
});
VideoNotePlayer.displayName = 'VideoNotePlayer';
