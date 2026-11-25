import React, { memo, useEffect, useMemo, useRef, useState } from 'react';
import { useDecryptedMedia } from '../../../lib/media-utils';
import { mediaManager } from '../../../services/mediaManager';
import { MediaViewerItem } from './types';

const decodedSrcCache = new Set<string>();
const knownDimensionsCache = new Map<string, { width: number; height: number }>();

export function resolveViewerItemFlags(item?: MediaViewerItem) {
  const isGif = Boolean(
    item?.type === 'gif' ||
    item?.mime === 'image/gif' ||
    (item?.name && /\.gif(\?.*)?$/i.test(item.name)) ||
    (item?.url && (/\.gif(\?.*)?$/i.test(item.url) || item.url.includes('tenor.com') || item.url.includes('giphy.com'))) ||
    (item?.caption && /^\[GIF\]/i.test(item.caption.trim()))
  );
  const isVideo = !isGif && Boolean(
    item?.type === 'video' ||
    item?.type === 'videos' ||
    (item?.mime && item.mime.startsWith('video/')) ||
    (item?.name && /\.(mp4|mov|avi|webm|mkv|m4v)$/i.test(item.name)) ||
    (item?.url && /\.(mp4|mov|avi|webm|mkv|m4v)(\?.*)?$/i.test(item.url))
  );
  const isPhoto = !isVideo && !isGif;
  const isAvatar = Boolean(
    item?.isAvatar ||
    item?.id?.startsWith('avatar') ||
    item?.id?.startsWith('my_avatar') ||
    item?.name?.toLowerCase().includes('avatar')
  );
  return { isGif, isVideo, isPhoto, isAvatar };
}

export interface ActiveResolvedMedia {
  displaySrc: string | null | undefined;
  blob: Blob | null;
  effectiveSecret: string | undefined;
  mediaDimensions: { width: number; height: number } | null;
  isGif: boolean;
  isVideo: boolean;
  isPhoto: boolean;
  isAvatar: boolean;
}

interface MediaViewerSlideProps {
  item: MediaViewerItem;
  isActive: boolean;
  sharedSecret?: string;
  zoomScale: number;
  rotation: number;
  panOffset: { x: number; y: number };
  isDragging: boolean;
  areControlsVisible: boolean;
  playbackRate: number;
  isMuted: boolean;
  isPlaying: boolean;
  videoFirstFrame: string | null;
  videoRef?: React.RefObject<HTMLVideoElement | null>;
  activeMediaBoxRef?: React.RefObject<HTMLDivElement | null>;
  onActiveMediaResolved?: (info: ActiveResolvedMedia) => void;
  onMouseDownMedia?: (e: React.MouseEvent) => void;
  onDoubleClickMedia?: () => void;
  onTogglePlay?: () => void;
  onVideoHoverChange?: (hovered: boolean) => void;
  onVideoMeta?: (vw: number, vh: number, duration: number, currentTime: number) => void;
  onVideoPlayState?: (playing: boolean) => void;
  onVideoTime?: (time: number) => void;
  onCaptureVideoFrame?: (force?: boolean) => void;
  onMediaLoadComplete?: () => void;
}

export const MediaViewerSlide: React.FC<MediaViewerSlideProps> = memo(({
  item,
  isActive,
  sharedSecret,
  zoomScale,
  rotation,
  panOffset,
  isDragging,
  areControlsVisible,
  playbackRate,
  isMuted,
  isPlaying,
  videoFirstFrame,
  videoRef,
  activeMediaBoxRef,
  onActiveMediaResolved,
  onMouseDownMedia,
  onDoubleClickMedia,
  onTogglePlay,
  onVideoHoverChange,
  onVideoMeta,
  onVideoPlayState,
  onVideoTime,
  onCaptureVideoFrame,
  onMediaLoadComplete,
}) => {
  const { isGif, isVideo, isPhoto, isAvatar } = useMemo(() => resolveViewerItemFlags(item), [item]);
  const effectiveSecret = item.key || item.sharedSecret || sharedSecret;

  const cachedDecrypted = useMemo(() => {
    if (!item.url) return null;
    return (
      mediaManager.getCachedMedia(item.url, effectiveSecret || '') ||
      (item.key ? mediaManager.getCachedMedia(item.url, item.key) : null) ||
      (sharedSecret ? mediaManager.getCachedMedia(item.url, sharedSecret) : null)
    );
  }, [item.url, effectiveSecret, item.key, sharedSecret]);

  const validDirectUrl = item.directUrl || null;
  const hasDirectReady = Boolean(
    validDirectUrl &&
    (validDirectUrl.startsWith('blob:') || validDirectUrl.startsWith('data:') || validDirectUrl.startsWith('http'))
  );

  const { blobUrl, blob } = useDecryptedMedia(
    item.url || null,
    effectiveSecret,
    item.name,
    item.mime,
    item.chatId,
    item.messageId,
    !hasDirectReady
  );

  const [fallbackBlobUrl, setFallbackBlobUrl] = useState<string | null>(null);
  const isRepairingRef = useRef(false);

  const isPlaintextUrl = Boolean(
    item.url &&
    (item.url.startsWith('blob:') ||
      item.url.startsWith('data:') ||
      item.url.includes('tenor.com') ||
      item.url.includes('giphy.com'))
  );

  const displaySrc =
    (hasDirectReady ? validDirectUrl : null) ||
    cachedDecrypted?.blobUrl ||
    fallbackBlobUrl ||
    blobUrl ||
    (isPlaintextUrl ? item.url : null) ||
    validDirectUrl;

  const previewSrc = item.thumbnail || item.blurPreview || (item as any).preview || (isActive ? videoFirstFrame : null);
  const placeholderSrc = previewSrc || (isPhoto ? (hasDirectReady ? validDirectUrl : (isPlaintextUrl ? item.url : null)) : undefined);

  const [mediaDimensions, setMediaDimensions] = useState<{ width: number; height: number } | null>(() => {
    if (item.width && item.height) return { width: item.width, height: item.height };
    if (displaySrc && knownDimensionsCache.has(displaySrc)) return knownDimensionsCache.get(displaySrc)!;
    if (isAvatar) return { width: 640, height: 640 };
    return null;
  });

  useEffect(() => {
    if (item.width && item.height) {
      setMediaDimensions({ width: item.width, height: item.height });
    } else if (displaySrc && knownDimensionsCache.has(displaySrc)) {
      setMediaDimensions(knownDimensionsCache.get(displaySrc)!);
    } else if (isAvatar) {
      setMediaDimensions({ width: 640, height: 640 });
    } else {
      setMediaDimensions(null);
    }
    setFallbackBlobUrl(null);
  }, [item.id, item.url, item.width, item.height, isAvatar, displaySrc]);

  const isInstantSrc = Boolean(
    displaySrc &&
    (displaySrc.startsWith('blob:') || displaySrc.startsWith('data:') || decodedSrcCache.has(displaySrc))
  );
  const [loadedSrc, setLoadedSrc] = useState<string | null>(() => (isInstantSrc && displaySrc ? displaySrc : null));
  const isReady = Boolean(displaySrc && (isInstantSrc || loadedSrc === displaySrc));

  useEffect(() => {
    if (!isActive || !onActiveMediaResolved) return;
    onActiveMediaResolved({
      displaySrc,
      blob: blob || cachedDecrypted?.blob || null,
      effectiveSecret,
      mediaDimensions,
      isGif,
      isVideo,
      isPhoto,
      isAvatar,
    });
  }, [
    isActive,
    onActiveMediaResolved,
    displaySrc,
    blob,
    cachedDecrypted,
    effectiveSecret,
    mediaDimensions,
    isGif,
    isVideo,
    isPhoto,
    isAvatar,
  ]);

  useEffect(() => {
    if (!isActive || !isVideo || !displaySrc || !videoRef?.current) return;
    const video = videoRef.current;
    video.playbackRate = playbackRate;
    video.muted = isMuted;
    const p = video.play();
    if (p !== undefined) {
      p.then(() => onVideoPlayState?.(true)).catch(() => {
        video.muted = true;
        video.play().then(() => onVideoPlayState?.(true)).catch(() => onVideoPlayState?.(false));
      });
    }
  }, [isActive, isVideo, displaySrc, playbackRate, isMuted, videoRef, onVideoPlayState]);

  const activeTransform =
    isActive && (rotation !== 0 || zoomScale > 1 || panOffset.x !== 0 || panOffset.y !== 0)
      ? `translate3d(${panOffset.x}px, ${panOffset.y}px, 0) rotate(${rotation}deg) scale(${zoomScale})`
      : 'none';

  const isVideoGif = Boolean(
    isGif &&
    displaySrc &&
    (displaySrc.toLowerCase().includes('.mp4') ||
      displaySrc.toLowerCase().includes('.webm') ||
      displaySrc.startsWith('data:video/') ||
      (item.name && /\.(mp4|webm)$/i.test(item.name)) ||
      (item.mime && item.mime.startsWith('video/')) ||
      (item.url && (item.url.includes('tenor.com') || item.url.includes('giphy.com'))))
  );

  if (!displaySrc) {
    return (
      <div
        ref={isActive ? activeMediaBoxRef : undefined}
        style={{
          position: 'relative',
          width: '100%',
          height: '100%',
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'center',
          pointerEvents: isActive ? 'auto' : 'none',
        }}
      >
        {placeholderSrc ? (
          <div
            style={{
              position: 'relative',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              aspectRatio: isAvatar ? '1 / 1' : (mediaDimensions ? `${mediaDimensions.width} / ${mediaDimensions.height}` : undefined),
              maxWidth: isAvatar ? 'min(640px, 85vw, 85vh)' : '100%',
              maxHeight: isAvatar ? 'min(640px, 85vw, 85vh)' : '100%',
              width: isAvatar ? 'min(640px, 85vw, 85vh)' : (mediaDimensions ? (mediaDimensions.width >= mediaDimensions.height ? 'min(100%, 100vw)' : 'auto') : 'auto'),
              height: isAvatar ? 'min(640px, 85vw, 85vh)' : (mediaDimensions ? (mediaDimensions.height > mediaDimensions.width ? 'min(100%, 100vh)' : 'auto') : 'auto'),
              overflow: 'hidden',
              clipPath: 'inset(0)',
              pointerEvents: 'none',
            }}
          >
            <img
              src={placeholderSrc}
              alt=""
              onLoad={(e) => {
                const img = e.currentTarget;
                if (img.naturalWidth && img.naturalHeight) {
                  setMediaDimensions((prev) => prev || { width: img.naturalWidth, height: img.naturalHeight });
                }
              }}
              style={{
                position: 'absolute',
                inset: '-20px',
                width: 'calc(100% + 40px)',
                height: 'calc(100% + 40px)',
                objectFit: 'cover',
                filter: 'blur(20px)',
                transform: 'scale(1.15)',
                pointerEvents: 'none',
                userSelect: 'none',
              }}
              draggable={false}
            />
          </div>
        ) : null}
      </div>
    );
  }

  if (isVideo) {
    return (
      <div
        ref={isActive ? activeMediaBoxRef : undefined}
        style={{
          position: 'relative',
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'center',
          pointerEvents: isActive ? 'auto' : 'none',
          aspectRatio: mediaDimensions ? `${mediaDimensions.width} / ${mediaDimensions.height}` : undefined,
          maxWidth: mediaDimensions ? `${mediaDimensions.width}px` : '100%',
          maxHeight: mediaDimensions ? `${mediaDimensions.height}px` : '100%',
          width: '100%',
          height: '100%',
          overflow: 'hidden',
          clipPath: 'inset(0)',
        }}
        onMouseEnter={() => isActive && onVideoHoverChange?.(true)}
        onMouseLeave={() => isActive && onVideoHoverChange?.(false)}
      >
        {placeholderSrc && !isReady && (
          <div
            style={{
              position: 'absolute',
              inset: 0,
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              overflow: 'hidden',
              clipPath: 'inset(0)',
              pointerEvents: 'none',
              zIndex: 1,
            }}
          >
            <img
              src={placeholderSrc}
              alt=""
              draggable={false}
              style={{
                position: 'absolute',
                inset: '-20px',
                width: 'calc(100% + 40px)',
                height: 'calc(100% + 40px)',
                objectFit: 'cover',
                filter: 'blur(20px)',
                transform: 'scale(1.15)',
                pointerEvents: 'none',
                userSelect: 'none',
              }}
            />
          </div>
        )}
        <video
          key={displaySrc || item.id}
          ref={isActive ? videoRef : undefined}
          src={displaySrc}
          crossOrigin="anonymous"
          poster={item.thumbnail && (!item.thumbnail.startsWith('data:') || item.thumbnail.length > 2048) ? item.thumbnail : undefined}
          playsInline
          preload={isActive ? 'auto' : 'metadata'}
          disableRemotePlayback
          disablePictureInPicture
          controlsList="nodownload nofullscreen noremoteplayback"
          onClick={isActive ? (e) => { e.stopPropagation(); onTogglePlay?.(); } : undefined}
          onLoadedMetadata={(e) => {
            const v = e.currentTarget;
            if (v.videoWidth && v.videoHeight) {
              setMediaDimensions({ width: v.videoWidth, height: v.videoHeight });
            }
            if (isActive && v.duration && isFinite(v.duration)) {
              v.playbackRate = playbackRate;
              onVideoMeta?.(v.videoWidth, v.videoHeight, v.duration, v.currentTime);
            }
          }}
          onLoadedData={() => {
            if (displaySrc) {
              decodedSrcCache.add(displaySrc);
              setLoadedSrc(displaySrc);
            }
            if (isActive) {
              onCaptureVideoFrame?.();
              onMediaLoadComplete?.();
            }
          }}
          onCanPlay={(e) => {
            if (displaySrc) {
              decodedSrcCache.add(displaySrc);
              setLoadedSrc(displaySrc);
            }
            if (isActive) {
              onCaptureVideoFrame?.();
              onMediaLoadComplete?.();
              const v = e.currentTarget;
              if (isPlaying && v.paused) {
                v.play().catch(() => {});
              }
            }
          }}
          onSeeked={() => isActive && onCaptureVideoFrame?.(true)}
          onTimeUpdate={(e) => {
            if (!isActive) return;
            const t = e.currentTarget.currentTime;
            onVideoTime?.(t);
            if (!videoFirstFrame && t > 0.05) {
              onCaptureVideoFrame?.();
            }
          }}
          onPlay={() => {
            if (!isActive) return;
            onVideoPlayState?.(true);
            if (!videoFirstFrame) onCaptureVideoFrame?.();
          }}
          onPlaying={() => {
            if (!isActive) return;
            onVideoPlayState?.(true);
            if (!videoFirstFrame) onCaptureVideoFrame?.();
          }}
          onPause={() => isActive && onVideoPlayState?.(false)}
          onEnded={() => isActive && onVideoPlayState?.(false)}
          onError={async () => {
            if (item.url && !isRepairingRef.current) {
              isRepairingRef.current = true;
              try {
                if (window.orbita?.repairVideoMedia) {
                  const res = await window.orbita.repairVideoMedia(item.url);
                  if (res?.data) {
                    const repairedBlob = new Blob([res.data], { type: 'video/mp4' });
                    const repairedBlobUrl = URL.createObjectURL(repairedBlob);
                    mediaManager.addToMemoryCache(
                      `${item.url}::${effectiveSecret || 'public'}`,
                      {
                        id: item.url,
                        blobUrl: repairedBlobUrl,
                        blob: repairedBlob,
                        imageBitmap: null,
                        mimeType: 'video/mp4',
                        size: repairedBlob.size,
                        lastAccessed: Date.now(),
                      }
                    );
                    setFallbackBlobUrl(repairedBlobUrl);
                    return;
                  }
                }
                if (!fallbackBlobUrl) {
                  const media = await mediaManager.getMedia(
                    item.url,
                    effectiveSecret || '',
                    item.name,
                    item.chatId,
                    item.messageId,
                    item.mime || 'video/mp4'
                  );
                  if (media?.blobUrl) {
                    setFallbackBlobUrl(media.blobUrl);
                  }
                }
              } catch {} finally {
                isRepairingRef.current = false;
              }
            }
          }}
          style={{
            width: '100%',
            height: '100%',
            maxWidth: '100%',
            maxHeight: '100%',
            objectFit: 'contain',
            borderRadius: 0,
            backgroundColor: 'transparent',
            cursor: isActive ? 'pointer' : 'default',
            display: 'block',
            transform: activeTransform,
            position: 'relative',
            zIndex: 2,
          }}
        />
      </div>
    );
  }

  if (isGif) {
    return (
      <div
        ref={isActive ? activeMediaBoxRef : undefined}
        style={{
          position: 'relative',
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'center',
          maxWidth: '100%',
          maxHeight: '100%',
          aspectRatio: mediaDimensions ? `${mediaDimensions.width} / ${mediaDimensions.height}` : undefined,
        }}
      >
        {isVideoGif ? (
          <video
            src={displaySrc}
            autoPlay={isActive}
            loop
            muted
            playsInline
            disableRemotePlayback
            disablePictureInPicture
            controlsList="nodownload nofullscreen noremoteplayback"
            onClick={isActive ? (e) => e.stopPropagation() : undefined}
            onLoadedMetadata={(e) => {
              const v = e.currentTarget;
              if (v.videoWidth && v.videoHeight) {
                setMediaDimensions({ width: v.videoWidth, height: v.videoHeight });
              }
            }}
            style={{
              aspectRatio: mediaDimensions ? `${mediaDimensions.width} / ${mediaDimensions.height}` : undefined,
              maxWidth: mediaDimensions ? `${mediaDimensions.width}px` : '100%',
              maxHeight: mediaDimensions ? `${mediaDimensions.height}px` : '100%',
              width: '100%',
              height: '100%',
              objectFit: 'contain',
              borderRadius: 0,
              pointerEvents: isActive ? 'auto' : 'none',
              display: 'block',
            }}
          />
        ) : (
          <img
            src={displaySrc}
            alt=""
            onClick={isActive ? (e) => e.stopPropagation() : undefined}
            onLoad={(e) => {
              const img = e.currentTarget;
              if (img.naturalWidth && img.naturalHeight) {
                setMediaDimensions({ width: img.naturalWidth, height: img.naturalHeight });
              }
            }}
            style={{
              aspectRatio: mediaDimensions ? `${mediaDimensions.width} / ${mediaDimensions.height}` : undefined,
              maxWidth: mediaDimensions ? `${mediaDimensions.width}px` : '100%',
              maxHeight: mediaDimensions ? `${mediaDimensions.height}px` : '100%',
              width: '100%',
              height: '100%',
              objectFit: 'contain',
              borderRadius: 0,
              pointerEvents: isActive ? 'auto' : 'none',
              display: 'block',
            }}
            draggable={false}
          />
        )}
      </div>
    );
  }

  return (
    <div
      ref={isActive ? activeMediaBoxRef : undefined}
      style={{
        position: 'relative',
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
        maxWidth: isActive && zoomScale > 1 ? 'none' : (isAvatar ? 'min(640px, 85vw, 85vh)' : '100%'),
        maxHeight: isActive && zoomScale > 1 ? 'none' : (isAvatar ? 'min(640px, 85vw, 85vh)' : '100%'),
        width: isActive && zoomScale > 1
          ? 'auto'
          : isAvatar
          ? 'min(640px, 85vw, 85vh)'
          : mediaDimensions
          ? (mediaDimensions.width >= mediaDimensions.height ? 'min(100%, 100vw)' : 'auto')
          : 'auto',
        height: isActive && zoomScale > 1
          ? 'auto'
          : isAvatar
          ? 'min(640px, 85vw, 85vh)'
          : mediaDimensions
          ? (mediaDimensions.height > mediaDimensions.width ? 'min(100%, 100vh)' : 'auto')
          : 'auto',
        aspectRatio: isAvatar ? '1 / 1' : (mediaDimensions ? `${mediaDimensions.width} / ${mediaDimensions.height}` : undefined),
        overflow: isActive && zoomScale > 1 ? 'visible' : 'hidden',
        clipPath: isActive && zoomScale > 1 ? 'none' : 'inset(0)',
      }}
    >
      {placeholderSrc && !isReady && (
        <div
          style={{
            position: 'absolute',
            inset: 0,
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            overflow: 'hidden',
            clipPath: 'inset(0)',
            pointerEvents: 'none',
            zIndex: 1,
          }}
        >
          <img
            src={placeholderSrc}
            alt=""
            draggable={false}
            onLoad={(e) => {
              const img = e.currentTarget;
              if (img.naturalWidth && img.naturalHeight) {
                setMediaDimensions((prev) => prev || { width: img.naturalWidth, height: img.naturalHeight });
              }
            }}
            style={{
              position: 'absolute',
              inset: '-20px',
              width: 'calc(100% + 40px)',
              height: 'calc(100% + 40px)',
              objectFit: 'cover',
              filter: 'blur(20px)',
              transform: 'scale(1.15)',
              pointerEvents: 'none',
              userSelect: 'none',
            }}
          />
        </div>
      )}
      <img
        ref={(el) => {
          if (el && el.complete && el.naturalWidth > 0 && displaySrc) {
            decodedSrcCache.add(displaySrc);
            if (loadedSrc !== displaySrc) {
              setLoadedSrc(displaySrc);
            }
          }
        }}
        src={displaySrc}
        alt=""
        decoding="async"
        loading="eager"
        onLoad={(e) => {
          if (displaySrc) {
            decodedSrcCache.add(displaySrc);
            setLoadedSrc(displaySrc);
          }
          const img = e.currentTarget;
          if (img.naturalWidth && img.naturalHeight) {
            const dims = { width: img.naturalWidth, height: img.naturalHeight };
            if (displaySrc) knownDimensionsCache.set(displaySrc, dims);
            setMediaDimensions(dims);
          }
          if (isActive) onMediaLoadComplete?.();
        }}
        style={{
          maxWidth: isActive && zoomScale > 1 ? 'none' : (isAvatar ? 'min(640px, 85vw, 85vh)' : '100%'),
          maxHeight: isActive && zoomScale > 1 ? 'none' : (isAvatar ? 'min(640px, 85vw, 85vh)' : '100%'),
          width: '100%',
          height: '100%',
          objectFit: 'contain',
          borderRadius: 0,
          transform: activeTransform,
          opacity: isReady ? 1 : 0,
          cursor: isActive ? (areControlsVisible ? (zoomScale > 1 ? (isDragging ? 'grabbing' : 'grab') : 'default') : 'none') : 'default',
          pointerEvents: isActive ? 'auto' : 'none',
          display: 'block',
          userSelect: 'none',
          position: 'relative',
          zIndex: 2,
        }}
        onClick={isActive ? (e) => e.stopPropagation() : undefined}
        onMouseDown={isActive ? onMouseDownMedia : undefined}
        onDoubleClick={isActive ? onDoubleClickMedia : undefined}
        draggable={false}
      />
    </div>
  );
});
