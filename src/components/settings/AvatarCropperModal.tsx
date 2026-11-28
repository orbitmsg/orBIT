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

const PADDING_X = 20;
const PADDING_TOP = 20;
const CONTROLS_HEIGHT = 146;
const BRACKET = 20;
const BRACKET_THICKNESS = 4;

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
  const [vpSize, setVpSize] = useState({ w: window.innerWidth, h: window.innerHeight });

  const dragStartRef = useRef({ x: 0, y: 0, posX: 0, posY: 0 });
  const imgRef = useRef<HTMLImageElement>(null);
  const videoRef = useRef<HTMLVideoElement>(null);
  const stripRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const onResize = () => setVpSize({ w: window.innerWidth, h: window.innerHeight });
    window.addEventListener('resize', onResize);
    return () => window.removeEventListener('resize', onResize);
  }, []);

  const availW = Math.max(200, vpSize.w - PADDING_X * 2);
  const availH = Math.max(200, vpSize.h - PADDING_TOP - CONTROLS_HEIGHT);
  const circleSize = Math.min(availW, availH);
  const circleR = circleSize / 2;

  const isVideoInput = Boolean(
    imageSrc &&
      (imageSrc.startsWith('data:video/') ||
        /\.(mp4|webm|mov|m4v)(\?.*)?$/i.test(imageSrc))
  );
  const isAnimInput = Boolean(imageSrc && (isVideoInput || isAnimatedMedia(imageSrc)));

  const isRotated90 = rotation % 180 !== 0;
  const natW = imgNatural.width;
  const natH = imgNatural.height;

  const coverScale = useCallback(
    (s: number, rot: number) => {
      const rr = rot % 180 !== 0;
      const effNatW = rr ? natH : natW;
      const effNatH = rr ? natW : natH;
      const baseS = Math.max(circleSize / effNatW, circleSize / effNatH);
      return baseS * s;
    },
    [natW, natH, circleSize]
  );

  const displayW = useCallback(
    (s: number, rot: number) => {
      const rr = rot % 180 !== 0;
      const sc = coverScale(s, rot);
      return (rr ? natH : natW) * sc;
    },
    [natW, natH, coverScale]
  );

  const displayH = useCallback(
    (s: number, rot: number) => {
      const rr = rot % 180 !== 0;
      const sc = coverScale(s, rot);
      return (rr ? natW : natH) * sc;
    },
    [natW, natH, coverScale]
  );

  const clampPos = useCallback(
    (x: number, y: number, s: number, rot: number) => {
      const dw = displayW(s, rot);
      const dh = displayH(s, rot);
      const maxX = Math.max(0, (dw - circleSize) / 2);
      const maxY = Math.max(0, (dh - circleSize) / 2);
      return {
        x: Math.max(-maxX, Math.min(maxX, x)),
        y: Math.max(-maxY, Math.min(maxY, y)),
      };
    },
    [displayW, displayH, circleSize]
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
    const delta = e.deltaY > 0 ? -0.08 : 0.08;
    const nextScale = Math.max(1, Math.min(5, scale + delta));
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
          const sc = coverScale(scale, rotation);
          const rr = rotation % 180 !== 0;
          const dw = (rr ? natH : natW) * sc;
          const dh = (rr ? natW : natH) * sc;
          const wRatio = Math.min(1, circleSize / Math.max(1, dw));
          const hRatio = Math.min(1, circleSize / Math.max(1, dh));
          const xRatio = Math.max(0, Math.min(1 - wRatio, (dw / 2 - clamped.x - circleSize / 2) / Math.max(1, dw)));
          const yRatio = Math.max(0, Math.min(1 - hRatio, (dh / 2 - clamped.y - circleSize / 2) / Math.max(1, dh)));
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

    const sc = coverScale(scale, rotation);
    const rr = rotation % 180 !== 0;
    const dw = (rr ? natH : natW) * sc;
    const dh = (rr ? natW : natH) * sc;
    const clamped = clampPos(position.x, position.y, scale, rotation);

    const ratio = outputSize / circleSize;
    ctx.translate(outputSize / 2 + clamped.x * ratio, outputSize / 2 + clamped.y * ratio);
    ctx.rotate((rotation * Math.PI) / 180);
    ctx.scale(isFlipped ? -1 : 1, 1);

    const drawW = dw * ratio;
    const drawH = dh * ratio;
    ctx.drawImage(img, -drawW / 2, -drawH / 2, drawW, drawH);

    onSave(canvas.toDataURL('image/png', 0.95));
    onClose();
  };

  if (!isOpen || !imageSrc) return null;

  const sc = coverScale(scale, rotation);
  const rr = isRotated90;
  const imgDisplayW = (rr ? natH : natW) * sc;
  const imgDisplayH = (rr ? natW : natH) * sc;

  const cx = vpSize.w / 2;
  const cy = PADDING_TOP + availH / 2;

  const svgW = vpSize.w;
  const svgH = vpSize.h;

  const bx = cx - circleR;
  const by = cy - circleR;

  return createPortal(
    <div
      onWheel={handleWheel}
      onKeyDown={(e) => {
        if (e.key === 'Escape') onClose();
      }}
      tabIndex={-1}
      style={{
        position: 'fixed',
        inset: 0,
        backgroundColor: '#000',
        zIndex: 999999,
        display: 'flex',
        flexDirection: 'column',
        alignItems: 'center',
        justifyContent: 'center',
        userSelect: 'none',
        outline: 'none',
      }}
    >
      <div
        onMouseDown={handleMouseDown}
        style={{
          position: 'absolute',
          inset: 0,
          cursor: isDragging ? 'grabbing' : 'grab',
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'center',
          overflow: 'hidden',
        }}
      >
        <div
          style={{
            position: 'absolute',
            width: `${imgDisplayW}px`,
            height: `${imgDisplayH}px`,
            left: `calc(50% - ${imgDisplayW / 2}px + ${position.x}px)`,
            top: `${cy - imgDisplayH / 2 + position.y}px`,
            transform: `rotate(${rotation}deg) scaleX(${isFlipped ? -1 : 1})`,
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
            inset: 0,
            width: '100%',
            height: '100%',
            pointerEvents: 'none',
            zIndex: 10,
          }}
          viewBox={`0 0 ${svgW} ${svgH}`}
          preserveAspectRatio="none"
        >
          <defs>
            <mask id="avatar-fs-mask">
              <rect x="0" y="0" width={svgW} height={svgH} fill="#fff" />
              <circle cx={cx} cy={cy} r={circleR} fill="#000" />
            </mask>
          </defs>
          <rect
            x="0"
            y="0"
            width={svgW}
            height={svgH}
            fill="rgba(0,0,0,0.65)"
            mask="url(#avatar-fs-mask)"
          />
          <circle
            cx={cx}
            cy={cy}
            r={circleR}
            fill="none"
            stroke="rgba(255,255,255,0.8)"
            strokeWidth="1.5"
          />
        </svg>

        {[
          { top: by - 2, left: bx - 2, borderTop: `${BRACKET_THICKNESS}px solid #fff`, borderLeft: `${BRACKET_THICKNESS}px solid #fff` },
          { top: by - 2, left: bx + circleSize - BRACKET + 2, borderTop: `${BRACKET_THICKNESS}px solid #fff`, borderRight: `${BRACKET_THICKNESS}px solid #fff` },
          { top: by + circleSize - BRACKET + 2, left: bx - 2, borderBottom: `${BRACKET_THICKNESS}px solid #fff`, borderLeft: `${BRACKET_THICKNESS}px solid #fff` },
          { top: by + circleSize - BRACKET + 2, left: bx + circleSize - BRACKET + 2, borderBottom: `${BRACKET_THICKNESS}px solid #fff`, borderRight: `${BRACKET_THICKNESS}px solid #fff` },
        ].map((s, i) => (
          <div
            key={i}
            style={{
              position: 'absolute',
              top: s.top,
              left: s.left,
              width: `${BRACKET}px`,
              height: `${BRACKET}px`,
              borderTop: s.borderTop,
              borderLeft: s.borderLeft,
              borderRight: s.borderRight,
              borderBottom: s.borderBottom,
              pointerEvents: 'none',
              zIndex: 11,
            }}
          />
        ))}
      </div>

      <div
        style={{
          position: 'absolute',
          bottom: 0,
          left: 0,
          right: 0,
          display: 'flex',
          flexDirection: 'column',
          alignItems: 'center',
          paddingBottom: '28px',
          gap: '10px',
          zIndex: 20,
          pointerEvents: 'none',
        }}
      >
        {isVideoInput && videoDuration > 0 && (
          <div
            style={{
              display: 'flex',
              flexDirection: 'column',
              alignItems: 'center',
              gap: '6px',
              pointerEvents: 'all',
            }}
          >
            <div style={{ display: 'flex', alignItems: 'center', gap: '36px', fontSize: '12px', color: 'rgba(255,255,255,0.85)', fontVariantNumeric: 'tabular-nums' }}>
              <span>{formatVideoTime(coverTime)}</span>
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
            backgroundColor: 'rgba(24, 20, 34, 0.95)',
            borderRadius: '12px',
            border: '1px solid rgba(255,255,255,0.1)',
            height: '48px',
            minWidth: '422px',
            padding: '0 2px',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            boxShadow: '0 10px 30px rgba(0,0,0,0.6)',
            pointerEvents: 'all',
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
              fontWeight: 600,
              cursor: 'pointer',
              height: '48px',
              padding: '0 22px',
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
              color: 'rgba(255,255,255,0.8)',
              cursor: 'pointer',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              width: '48px',
              height: '48px',
            }}
          >
            <Crop size={20} />
          </button>

          <button
            type="button"
            onClick={handleRotate}
            aria-label={t('avatar.rotate_90', 'Повернуть на 90°')}
            style={{
              background: 'none',
              border: 'none',
              color: 'rgba(255,255,255,0.8)',
              cursor: 'pointer',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              width: '48px',
              height: '48px',
            }}
          >
            <RotateCw size={20} />
          </button>

          <button
            type="button"
            onClick={handleFlip}
            aria-label={t('avatar.flip_horizontal', 'Отразить')}
            style={{
              background: 'none',
              border: 'none',
              color: 'rgba(255,255,255,0.8)',
              cursor: 'pointer',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              width: '48px',
              height: '48px',
            }}
          >
            <FlipHorizontal size={20} />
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
              height: '48px',
              padding: '0 22px',
              opacity: isProcessing ? 0.65 : 1,
            }}
          >
            {isProcessing ? t('avatar.processing', 'Обработка...') : t('avatar.set_photo', 'Добавить')}
          </button>
        </div>
      </div>
    </div>,
    document.body
  );
};
