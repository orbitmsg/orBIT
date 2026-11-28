import React, { useState, useRef, useEffect, useCallback } from 'react';
import { createPortal } from 'react-dom';
import { useTranslation } from 'react-i18next';
import { RotateCw, Crop, FlipHorizontal } from 'lucide-react';
import { isAnimatedMedia } from '../../utils/staticImageValidation';

interface AvatarCropperModalProps {
  isOpen: boolean;
  imageSrc: string | null;
  onClose: () => void;
  onSave: (dataUrl: string) => void;
}

const CROP_BOX_SIZE = 360;

const formatVideoTime = (sec: number): string => {
  if (!Number.isFinite(sec) || sec < 0) return '00:00.0';
  const mins = Math.floor(sec / 60);
  const secs = sec % 60;
  return `${String(mins).padStart(2, '0')}:${secs.toFixed(1).padStart(4, '0')}`;
};

export const AvatarCropperModal: React.FC<AvatarCropperModalProps> = ({
  isOpen,
  imageSrc,
  onClose,
  onSave,
}) => {
  const { t } = useTranslation();
  const [scale, setScale] = useState(1);
  const [position, setPosition] = useState({ x: 0, y: 0 });
  const [rotation, setRotation] = useState(0);
  const [isFlipped, setIsFlipped] = useState(false);
  const [isDragging, setIsDragging] = useState(false);
  const [isProcessing, setIsProcessing] = useState(false);
  const [imgNatural, setImgNatural] = useState({ width: 1, height: 1 });
  const [videoDuration, setVideoDuration] = useState(0);
  const [coverTime, setCoverTime] = useState(0);
  const [videoFrames, setVideoFrames] = useState<string[]>([]);
  const [estimatedKb, setEstimatedKb] = useState<number | null>(null);

  const dragStartRef = useRef({ x: 0, y: 0, posX: 0, posY: 0 });
  const imgRef = useRef<HTMLImageElement>(null);
  const videoRef = useRef<HTMLVideoElement>(null);
  const stripRef = useRef<HTMLDivElement>(null);

  const isVideoInput = Boolean(
    imageSrc &&
      (imageSrc.startsWith('data:video/') ||
        /\.(mp4|webm|mov|m4v)(\?.*)?$/i.test(imageSrc))
  );
  const isAnimInput = Boolean(imageSrc && (isVideoInput || isAnimatedMedia(imageSrc)));

  const isRotated90 = rotation % 180 !== 0;
  const effectiveNatW = isRotated90 ? imgNatural.height : imgNatural.width;
  const effectiveNatH = isRotated90 ? imgNatural.width : imgNatural.height;
  const coverScale = Math.max(CROP_BOX_SIZE / effectiveNatW, CROP_BOX_SIZE / effectiveNatH);
  const baseWidth = imgNatural.width * coverScale;
  const baseHeight = imgNatural.height * coverScale;

  const clampPos = useCallback(
    (x: number, y: number, s: number, rot: number) => {
      const isRot = rot % 180 !== 0;
      const effW = (isRot ? baseHeight : baseWidth) * s;
      const effH = (isRot ? baseWidth : baseHeight) * s;
      const maxX = Math.max(0, (effW - CROP_BOX_SIZE) / 2);
      const maxY = Math.max(0, (effH - CROP_BOX_SIZE) / 2);
      return {
        x: Math.max(-maxX, Math.min(maxX, x)),
        y: Math.max(-maxY, Math.min(maxY, y)),
      };
    },
    [baseWidth, baseHeight]
  );

  useEffect(() => {
    if (isOpen) {
      setScale(1);
      setPosition({ x: 0, y: 0 });
      setRotation(0);
      setIsFlipped(false);
      setVideoFrames([]);
      setVideoDuration(0);
      setCoverTime(0);
      if (imageSrc && imageSrc.startsWith('data:')) {
        const comma = imageSrc.indexOf(',');
        const b64 = comma !== -1 ? imageSrc.slice(comma + 1) : imageSrc;
        setEstimatedKb(Math.round((b64.length * 0.75) / 1024));
      } else {
        setEstimatedKb(null);
      }
    }
  }, [isOpen, imageSrc]);

  useEffect(() => {
    if (!isOpen || !isVideoInput || !imageSrc) return;
    let cancelled = false;
    const probeVideo = document.createElement('video');
    probeVideo.muted = true;
    probeVideo.playsInline = true;
    probeVideo.src = imageSrc;

    const extractFrames = async () => {
      await new Promise<void>((resolve) => {
        probeVideo.onloadedmetadata = () => resolve();
        probeVideo.onerror = () => resolve();
      });
      if (cancelled || !probeVideo.duration || !Number.isFinite(probeVideo.duration)) return;
      const dur = probeVideo.duration;
      setVideoDuration(dur);
      const count = 8;
      const frames: string[] = [];
      const canvas = document.createElement('canvas');
      canvas.width = 64;
      canvas.height = 64;
      const ctx = canvas.getContext('2d');
      if (!ctx) return;

      for (let i = 0; i < count; i++) {
        if (cancelled) return;
        const targetT = Math.min(dur - 0.05, (dur * (i + 0.5)) / count);
        probeVideo.currentTime = Math.max(0, targetT);
        await new Promise<void>((res) => {
          const onSeeked = () => {
            probeVideo.removeEventListener('seeked', onSeeked);
            res();
          };
          probeVideo.addEventListener('seeked', onSeeked);
          setTimeout(res, 250);
        });
        ctx.drawImage(probeVideo, 0, 0, 64, 64);
        frames.push(canvas.toDataURL('image/jpeg', 0.7));
      }
      if (!cancelled) setVideoFrames(frames);
    };

    void extractFrames();
    return () => {
      cancelled = true;
      probeVideo.src = '';
    };
  }, [isOpen, isVideoInput, imageSrc]);

  const handleImageLoad = (e: React.SyntheticEvent<HTMLImageElement>) => {
    const img = e.currentTarget;
    setImgNatural({
      width: img.naturalWidth || 1,
      height: img.naturalHeight || 1,
    });
    setPosition({ x: 0, y: 0 });
    setScale(1);
  };

  const handleVideoLoaded = (e: React.SyntheticEvent<HTMLVideoElement>) => {
    const vid = e.currentTarget;
    setImgNatural({
      width: vid.videoWidth || 384,
      height: vid.videoHeight || 384,
    });
    if (vid.duration && Number.isFinite(vid.duration)) {
      setVideoDuration(vid.duration);
    }
    setPosition({ x: 0, y: 0 });
    setScale(1);
  };

  const handleMouseDown = (e: React.MouseEvent) => {
    setIsDragging(true);
    dragStartRef.current = {
      x: e.clientX,
      y: e.clientY,
      posX: position.x,
      posY: position.y,
    };
  };

  const handleMouseMove = useCallback(
    (e: MouseEvent) => {
      if (!isDragging) return;
      const dx = e.clientX - dragStartRef.current.x;
      const dy = e.clientY - dragStartRef.current.y;
      setPosition(clampPos(dragStartRef.current.posX + dx, dragStartRef.current.posY + dy, scale, rotation));
    },
    [isDragging, clampPos, scale, rotation]
  );

  const handleMouseUp = useCallback(() => {
    setIsDragging(false);
  }, []);

  useEffect(() => {
    if (isDragging) {
      window.addEventListener('mousemove', handleMouseMove);
      window.addEventListener('mouseup', handleMouseUp);
    }
    return () => {
      window.removeEventListener('mousemove', handleMouseMove);
      window.removeEventListener('mouseup', handleMouseUp);
    };
  }, [isDragging, handleMouseMove, handleMouseUp]);

  const handleWheel = (e: React.WheelEvent) => {
    const delta = e.deltaY > 0 ? -0.1 : 0.1;
    const nextScale = Math.max(1, Math.min(3.5, scale + delta));
    setScale(nextScale);
    setPosition((prev) => clampPos(prev.x, prev.y, nextScale, rotation));
  };

  const handleRotate = () => {
    const nextRot = (rotation + 90) % 360;
    setRotation(nextRot);
    setPosition((prev) => clampPos(prev.x, prev.y, scale, nextRot));
  };

  const handleFlip = () => {
    setIsFlipped((prev) => !prev);
  };

  const handleReset = () => {
    setScale(1);
    setPosition({ x: 0, y: 0 });
    setRotation(0);
    setIsFlipped(false);
  };

  const seekCoverByClientX = (clientX: number) => {
    if (!stripRef.current || videoDuration <= 0) return;
    const rect = stripRef.current.getBoundingClientRect();
    const ratio = Math.max(0, Math.min(1, (clientX - rect.left) / Math.max(1, rect.width)));
    const nextT = ratio * videoDuration;
    setCoverTime(nextT);
    if (videoRef.current) {
      videoRef.current.currentTime = nextT;
    }
  };

  const handleSaveCrop = async () => {
    if (isProcessing) return;
    if (imageSrc && isAnimInput) {
      if (typeof window !== 'undefined' && (window as any).orbita?.convertAnimatedAvatar) {
        try {
          setIsProcessing(true);
          const clamped = clampPos(position.x, position.y, scale, rotation);
          const effDisplayW = (isRotated90 ? baseHeight : baseWidth) * scale;
          const effDisplayH = (isRotated90 ? baseWidth : baseHeight) * scale;
          const wRatio = Math.min(1, CROP_BOX_SIZE / Math.max(1, effDisplayW));
          const hRatio = Math.min(1, CROP_BOX_SIZE / Math.max(1, effDisplayH));
          const xRatio = Math.max(0, Math.min(1 - wRatio, (effDisplayW / 2 - clamped.x - CROP_BOX_SIZE / 2) / Math.max(1, effDisplayW)));
          const yRatio = Math.max(0, Math.min(1 - hRatio, (effDisplayH / 2 - clamped.y - CROP_BOX_SIZE / 2) / Math.max(1, effDisplayH)));
          const convRes = await (window as any).orbita.convertAnimatedAvatar({
            dataUrl: imageSrc,
            crop: { xRatio, yRatio, wRatio, hRatio, rotation, flipX: isFlipped },
          });
          setIsProcessing(false);
          if (convRes?.success && convRes.dataUrl) {
            onSave(convRes.dataUrl);
            onClose();
            return;
          }
        } catch {
          setIsProcessing(false);
        }
      }
      onSave(imageSrc);
      onClose();
      return;
    }

    if (!imgRef.current) return;
    const img = imgRef.current;
    const outputSize = 512;
    const canvas = document.createElement('canvas');
    canvas.width = outputSize;
    canvas.height = outputSize;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const ratio = outputSize / CROP_BOX_SIZE;
    const clamped = clampPos(position.x, position.y, scale, rotation);
    ctx.translate(outputSize / 2 + clamped.x * ratio, outputSize / 2 + clamped.y * ratio);
    ctx.rotate((rotation * Math.PI) / 180);
    ctx.scale(isFlipped ? -1 : 1, 1);

    const drawW = baseWidth * scale * ratio;
    const drawH = baseHeight * scale * ratio;
    ctx.drawImage(img, -drawW / 2, -drawH / 2, drawW, drawH);

    onSave(canvas.toDataURL('image/png', 0.95));
    onClose();
  };

  if (!isOpen || !imageSrc) return null;

  return createPortal(
    <div
      onWheel={handleWheel}
      onKeyDown={(e) => {
        if (e.key === 'Escape') onClose();
      }}
      style={{
        position: 'fixed',
        inset: 0,
        backgroundColor: 'rgba(18, 18, 22, 0.84)',
        backdropFilter: 'blur(18px)',
        WebkitBackdropFilter: 'blur(18px)',
        zIndex: 999999,
        display: 'flex',
        flexDirection: 'column',
        alignItems: 'center',
        justifyContent: 'center',
        userSelect: 'none',
      }}
    >
      <div
        onMouseDown={handleMouseDown}
        style={{
          position: 'relative',
          width: `${CROP_BOX_SIZE}px`,
          height: `${CROP_BOX_SIZE}px`,
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'center',
          cursor: isDragging ? 'grabbing' : 'grab',
          overflow: 'visible',
        }}
      >
        <div
          style={{
            position: 'absolute',
            width: `${baseWidth}px`,
            height: `${baseHeight}px`,
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            transform: `translate(${position.x}px, ${position.y}px) rotate(${rotation}deg) scaleX(${isFlipped ? -1 : 1}) scale(${scale})`,
            transformOrigin: 'center center',
            transition: isDragging ? 'none' : 'transform 0.05s ease-out',
            pointerEvents: 'none',
          }}
        >
          {isVideoInput ? (
            <video
              ref={videoRef}
              src={imageSrc}
              onLoadedMetadata={handleVideoLoaded}
              autoPlay
              loop
              muted
              playsInline
              style={{ width: '100%', height: '100%', objectFit: 'fill', display: 'block' }}
            />
          ) : (
            <img
              ref={imgRef}
              src={imageSrc}
              onLoad={handleImageLoad}
              alt=""
              draggable={false}
              style={{ width: '100%', height: '100%', objectFit: 'fill', display: 'block' }}
            />
          )}
        </div>

        <svg
          style={{
            position: 'absolute',
            top: '-2000px',
            left: '-2000px',
            width: 'calc(100% + 4000px)',
            height: 'calc(100% + 4000px)',
            pointerEvents: 'none',
            zIndex: 10,
          }}
          viewBox="-2000 -2000 4360 4360"
        >
          <defs>
            <mask id="avatar-crop-mask-cpp">
              <rect x="-2000" y="-2000" width="4360" height="4360" fill="#ffffff" />
              <circle cx="180" cy="180" r="180" fill="#000000" />
            </mask>
          </defs>
          <rect
            x="-2000"
            y="-2000"
            width="4360"
            height="4360"
            fill="rgba(0, 0, 0, 0.62)"
            mask="url(#avatar-crop-mask-cpp)"
          />
          <circle
            cx="180"
            cy="180"
            r="180"
            fill="none"
            stroke="rgba(255, 255, 255, 0.85)"
            strokeWidth="1.5"
            shapeRendering="geometricPrecision"
          />
        </svg>

        <div style={{ position: 'absolute', top: '-2px', left: '-2px', width: '24px', height: '24px', borderTop: '3.5px solid #ffffff', borderLeft: '3.5px solid #ffffff', pointerEvents: 'none', zIndex: 11 }} />
        <div style={{ position: 'absolute', top: '-2px', right: '-2px', width: '24px', height: '24px', borderTop: '3.5px solid #ffffff', borderRight: '3.5px solid #ffffff', pointerEvents: 'none', zIndex: 11 }} />
        <div style={{ position: 'absolute', bottom: '-2px', left: '-2px', width: '24px', height: '24px', borderBottom: '3.5px solid #ffffff', borderLeft: '3.5px solid #ffffff', pointerEvents: 'none', zIndex: 11 }} />
        <div style={{ position: 'absolute', bottom: '-2px', right: '-2px', width: '24px', height: '24px', borderBottom: '3.5px solid #ffffff', borderRight: '3.5px solid #ffffff', pointerEvents: 'none', zIndex: 11 }} />
      </div>

      {isVideoInput && videoDuration > 0 && (
        <div
          style={{
            marginTop: '14px',
            display: 'flex',
            flexDirection: 'column',
            alignItems: 'center',
            gap: '6px',
            zIndex: 12,
          }}
        >
          <div style={{ display: 'flex', alignItems: 'center', gap: '36px', fontSize: '12px', color: 'rgba(255,255,255,0.85)', fontVariantNumeric: 'tabular-nums' }}>
            <span>{formatVideoTime(videoDuration)}</span>
            {estimatedKb !== null && <span>~{estimatedKb} KB</span>}
          </div>
          {videoFrames.length > 0 && (
            <div
              ref={stripRef}
              onMouseDown={(e) => seekCoverByClientX(e.clientX)}
              onMouseMove={(e) => {
                if (e.buttons === 1) seekCoverByClientX(e.clientX);
              }}
              style={{
                position: 'relative',
                display: 'flex',
                width: '280px',
                height: '38px',
                borderRadius: '6px',
                overflow: 'hidden',
                border: '1.5px solid rgba(255,255,255,0.75)',
                cursor: 'ew-resize',
              }}
            >
              {videoFrames.map((src, idx) => (
                <img key={idx} src={src} alt="" draggable={false} style={{ flex: 1, height: '100%', objectFit: 'cover' }} />
              ))}
              <div
                style={{
                  position: 'absolute',
                  top: 0,
                  bottom: 0,
                  left: `${(coverTime / Math.max(0.01, videoDuration)) * 100}%`,
                  width: '2px',
                  backgroundColor: '#ffffff',
                  boxShadow: '0 0 6px rgba(0,0,0,0.8)',
                }}
              />
            </div>
          )}
          <span style={{ fontSize: '12.5px', fontWeight: 500, color: 'rgba(255,255,255,0.85)' }}>
            {t('cropper.choose_thumbnail_frame', 'Выберите кадр для миниатюры')}
          </span>
        </div>
      )}

      <div
        style={{
          marginTop: isVideoInput ? '14px' : '28px',
          backgroundColor: 'rgba(24, 20, 34, 0.95)',
          borderRadius: '10px',
          border: '1px solid rgba(255, 255, 255, 0.1)',
          padding: '8px 20px',
          display: 'flex',
          alignItems: 'center',
          gap: '20px',
          boxShadow: '0 10px 30px rgba(0, 0, 0, 0.6)',
          zIndex: 12,
        }}
      >
        <button
          type="button"
          onClick={onClose}
          aria-label={t('avatar.cancel', 'Отмена')}
          style={{
            background: 'none',
            border: 'none',
            color: '#fff',
            fontSize: '14px',
            fontWeight: 500,
            cursor: 'pointer',
            padding: '4px 8px',
          }}
        >
          {t('avatar.cancel', 'Отмена')}
        </button>

        <button
          type="button"
          onClick={handleReset}
          aria-label={t('avatar.reset_scale', 'Сбросить масштаб')}
          style={{
            background: 'none',
            border: 'none',
            color: 'rgba(255, 255, 255, 0.8)',
            cursor: 'pointer',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            padding: '4px',
          }}
        >
          <Crop size={18} />
        </button>

        <button
          type="button"
          onClick={handleRotate}
          aria-label={t('avatar.rotate_90', 'Повернуть на 90°')}
          style={{
            background: 'none',
            border: 'none',
            color: 'rgba(255, 255, 255, 0.8)',
            cursor: 'pointer',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            padding: '4px',
          }}
        >
          <RotateCw size={18} />
        </button>

        <button
          type="button"
          onClick={handleFlip}
          aria-label={t('avatar.flip_horizontal', 'Отразить')}
          style={{
            background: 'none',
            border: 'none',
            color: 'rgba(255, 255, 255, 0.8)',
            cursor: 'pointer',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            padding: '4px',
          }}
        >
          <FlipHorizontal size={18} />
        </button>

        <button
          type="button"
          onClick={handleSaveCrop}
          disabled={isProcessing}
          aria-label={t('avatar.set_photo', 'Добавить')}
          style={{
            background: 'none',
            border: 'none',
            color: 'var(--accent-color, #7084eb)',
            fontSize: '14px',
            fontWeight: 600,
            cursor: isProcessing ? 'wait' : 'pointer',
            padding: '4px 8px',
            opacity: isProcessing ? 0.65 : 1,
          }}
        >
          {isProcessing ? t('avatar.processing', 'Обработка...') : t('avatar.set_photo', 'Добавить')}
        </button>
      </div>
    </div>,
    document.body
  );
};
