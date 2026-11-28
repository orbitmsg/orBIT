import React, { useState, useRef, useEffect, useCallback, memo } from 'react';
import { createPortal } from 'react-dom';
import { useTranslation } from 'react-i18next';
import { RotateCcw, FlipHorizontal2, Check, X } from 'lucide-react';
import { isAnimatedMedia } from '../../utils/staticImageValidation';
import './telegramMediaEditor.css';

interface AvatarCropperModalProps {
  isOpen: boolean;
  imageSrc: string | null;
  onClose: () => void;
  onSave: (dataUrl: string) => void;
}

const MIN_ROTATION = -90;
const MAX_ROTATION = 90;
const LABEL_INTERVAL = 15;
const PIXELS_PER_DEGREE = 5;
const MIN_CROP_SIZE = 72;

const clamp = (val: number, min: number, max: number) => Math.max(min, Math.min(max, val));

interface RotationSliderProps {
  value: number;
  onChange: (value: number) => void;
}

const RotationSlider: React.FC<RotationSliderProps> = memo(({ value, onChange }) => {
  const sliderRef = useRef<HTMLDivElement>(null);

  const handlePointerDown = useCallback((e: React.MouseEvent | React.TouchEvent) => {
    e.preventDefault();
    const startX = 'touches' in e ? e.touches[0].clientX : e.clientX;
    const startValue = value;

    const handleMove = (ev: MouseEvent | TouchEvent) => {
      ev.preventDefault();
      const clientX = 'touches' in ev ? ev.touches[0].clientX : ev.clientX;
      const deltaX = clientX - startX;
      const newValue = clamp(Math.round(startValue - deltaX / PIXELS_PER_DEGREE), MIN_ROTATION, MAX_ROTATION);
      onChange(newValue);
    };

    const handleUp = () => {
      document.removeEventListener('mousemove', handleMove);
      document.removeEventListener('touchmove', handleMove);
      document.removeEventListener('mouseup', handleUp);
      document.removeEventListener('touchend', handleUp);
      document.removeEventListener('touchcancel', handleUp);
    };

    document.addEventListener('mousemove', handleMove);
    document.addEventListener('touchmove', handleMove, { passive: false });
    document.addEventListener('mouseup', handleUp);
    document.addEventListener('touchend', handleUp);
    document.addEventListener('touchcancel', handleUp);
  }, [value, onChange]);

  const nearestLabel = Math.round(value / LABEL_INTERVAL) * LABEL_INTERVAL;
  const trackOffset = -value * PIXELS_PER_DEGREE;

  const labels: React.ReactNode[] = [];
  for (let deg = MIN_ROTATION; deg <= MAX_ROTATION; deg += LABEL_INTERVAL) {
    labels.push(
      <span
        key={deg}
        className={deg === nearestLabel ? 'tg-rotation-label-active' : 'tg-rotation-label'}
        style={{ left: `${deg * PIXELS_PER_DEGREE}px` }}
      >
        {deg}
      </span>
    );
  }

  return (
    <div className="tg-rotation-root">
      <div
        ref={sliderRef}
        className="tg-rotation-slider"
        onMouseDown={handlePointerDown}
        onTouchStart={handlePointerDown}
      >
        <div className="tg-rotation-track" style={{ transform: `translateX(${trackOffset}px)` }}>
          <div className="tg-rotation-labels">{labels}</div>
          <div className="tg-rotation-dots" />
        </div>
        <div className="tg-rotation-indicator" />
      </div>
    </div>
  );
});

export const AvatarCropperModal: React.FC<AvatarCropperModalProps> = ({
  isOpen,
  imageSrc,
  onClose,
  onSave,
}) => {
  const { t } = useTranslation();
  const stageRef = useRef<HTMLDivElement>(null);
  const imgRef = useRef<HTMLImageElement>(null);
  const videoRef = useRef<HTMLVideoElement>(null);

  const [imgNatural, setImgNatural] = useState({ width: 1, height: 1 });
  const [stageSize, setStageSize] = useState({ width: 520, height: 520 });
  const [quarterTurns, setQuarterTurns] = useState(0);
  const [rotation, setRotation] = useState(0);
  const [flipH, setFlipH] = useState(false);
  const [cropRect, setCropRect] = useState({ x: 0, y: 0, size: 280 });
  const [isProcessing, setIsProcessing] = useState(false);

  const isVideoInput = Boolean(
    imageSrc &&
      (imageSrc.startsWith('data:video/') ||
        /\.(mp4|webm|mov|m4v)(\?.*)?$/i.test(imageSrc))
  );
  const isAnimInput = Boolean(imageSrc && (isVideoInput || isAnimatedMedia(imageSrc)));

  const effW = quarterTurns % 2 === 1 ? imgNatural.height : imgNatural.width;
  const effH = quarterTurns % 2 === 1 ? imgNatural.width : imgNatural.height;
  const fitScale = Math.min(
    Math.max(220, stageSize.width - 24) / Math.max(1, effW),
    Math.max(220, stageSize.height - 24) / Math.max(1, effH)
  );
  const displayW = Math.max(1, Math.round(effW * fitScale));
  const displayH = Math.max(1, Math.round(effH * fitScale));

  const initCenteredCrop = useCallback((w: number, h: number) => {
    const size = Math.max(MIN_CROP_SIZE, Math.min(w, h));
    setCropRect({
      x: (w - size) / 2,
      y: (h - size) / 2,
      size,
    });
  }, []);

  useEffect(() => {
    if (!isOpen) return;
    setQuarterTurns(0);
    setRotation(0);
    setFlipH(false);
    setIsProcessing(false);
  }, [isOpen, imageSrc]);

  useEffect(() => {
    if (!isOpen) return;
    const updateMeasure = () => {
      if (!stageRef.current) return;
      const rect = stageRef.current.getBoundingClientRect();
      if (rect.width > 0 && rect.height > 0) {
        setStageSize({ width: rect.width, height: rect.height });
      }
    };
    updateMeasure();
    const ro = typeof ResizeObserver !== 'undefined' && stageRef.current ? new ResizeObserver(updateMeasure) : null;
    if (ro && stageRef.current) ro.observe(stageRef.current);
    return () => ro?.disconnect();
  }, [isOpen]);

  useEffect(() => {
    if (displayW > 1 && displayH > 1) {
      initCenteredCrop(displayW, displayH);
    }
  }, [displayW, displayH, quarterTurns, initCenteredCrop]);

  const computeRotationZoom = (w: number, h: number, deg: number) => {
    const rad = Math.abs((deg * Math.PI) / 180);
    const sin = Math.sin(rad);
    const cos = Math.cos(rad);
    if (w <= 0 || h <= 0) return 1;
    return Math.max((w * cos + h * sin) / w, (w * sin + h * cos) / h);
  };

  const fineZoom = computeRotationZoom(displayW, displayH, rotation);
  const totalRotationDeg = rotation - quarterTurns * 90;

  const handleCropDragStart = useCallback((e: React.MouseEvent | React.TouchEvent) => {
    e.preventDefault();
    e.stopPropagation();
    const startX = 'touches' in e ? e.touches[0].clientX : e.clientX;
    const startY = 'touches' in e ? e.touches[0].clientY : e.clientY;
    const startRect = { ...cropRect };

    const handleMove = (ev: MouseEvent | TouchEvent) => {
      const cx = 'touches' in ev ? ev.touches[0].clientX : ev.clientX;
      const cy = 'touches' in ev ? ev.touches[0].clientY : ev.clientY;
      setCropRect({
        ...startRect,
        x: clamp(startRect.x + (cx - startX), 0, Math.max(0, displayW - startRect.size)),
        y: clamp(startRect.y + (cy - startY), 0, Math.max(0, displayH - startRect.size)),
      });
    };

    const handleUp = () => {
      document.removeEventListener('mousemove', handleMove);
      document.removeEventListener('touchmove', handleMove);
      document.removeEventListener('mouseup', handleUp);
      document.removeEventListener('touchend', handleUp);
    };

    document.addEventListener('mousemove', handleMove);
    document.addEventListener('touchmove', handleMove, { passive: false });
    document.addEventListener('mouseup', handleUp);
    document.addEventListener('touchend', handleUp);
  }, [cropRect, displayW, displayH]);

  const handleCornerResizeStart = useCallback((
    e: React.MouseEvent | React.TouchEvent,
    corner: 'topLeft' | 'topRight' | 'bottomLeft' | 'bottomRight'
  ) => {
    e.preventDefault();
    e.stopPropagation();
    const startX = 'touches' in e ? e.touches[0].clientX : e.clientX;
    const startY = 'touches' in e ? e.touches[0].clientY : e.clientY;
    const s = { ...cropRect };
    const isLeft = corner === 'topLeft' || corner === 'bottomLeft';
    const isTop = corner === 'topLeft' || corner === 'topRight';
    const anchorX = isLeft ? s.x + s.size : s.x;
    const anchorY = isTop ? s.y + s.size : s.y;
    const maxW = isLeft ? anchorX : displayW - anchorX;
    const maxH = isTop ? anchorY : displayH - anchorY;
    const maxSize = Math.max(MIN_CROP_SIZE, Math.min(maxW, maxH));

    const handleMove = (ev: MouseEvent | TouchEvent) => {
      const cx = 'touches' in ev ? ev.touches[0].clientX : ev.clientX;
      const cy = 'touches' in ev ? ev.touches[0].clientY : ev.clientY;
      const dx = isLeft ? -(cx - startX) : (cx - startX);
      const dy = isTop ? -(cy - startY) : (cy - startY);
      const nextSize = clamp(Math.max(s.size + dx, s.size + dy), MIN_CROP_SIZE, maxSize);
      setCropRect({
        x: isLeft ? anchorX - nextSize : anchorX,
        y: isTop ? anchorY - nextSize : anchorY,
        size: nextSize,
      });
    };

    const handleUp = () => {
      document.removeEventListener('mousemove', handleMove);
      document.removeEventListener('touchmove', handleMove);
      document.removeEventListener('mouseup', handleUp);
      document.removeEventListener('touchend', handleUp);
    };

    document.addEventListener('mousemove', handleMove);
    document.addEventListener('touchmove', handleMove, { passive: false });
    document.addEventListener('mouseup', handleUp);
    document.addEventListener('touchend', handleUp);
  }, [cropRect, displayW, displayH]);

  const handleWheelZoom = useCallback((e: React.WheelEvent) => {
    const delta = e.deltaY > 0 ? 18 : -18;
    const minS = MIN_CROP_SIZE;
    const maxS = Math.max(minS, Math.min(displayW, displayH));
    const nextSize = clamp(cropRect.size + delta, minS, maxS);
    const centerX = cropRect.x + cropRect.size / 2;
    const centerY = cropRect.y + cropRect.size / 2;
    setCropRect({
      x: clamp(centerX - nextSize / 2, 0, Math.max(0, displayW - nextSize)),
      y: clamp(centerY - nextSize / 2, 0, Math.max(0, displayH - nextSize)),
      size: nextSize,
    });
  }, [cropRect, displayW, displayH]);

  const handleQuarterRotate = useCallback(() => {
    setQuarterTurns((prev) => (prev + 1) % 4);
    setRotation(0);
  }, []);

  const handleFlip = useCallback(() => {
    setFlipH((prev) => !prev);
    setRotation((prev) => -prev);
    setQuarterTurns((prev) => (4 - prev) % 4);
  }, []);

  const handleReset = useCallback(() => {
    setQuarterTurns(0);
    setRotation(0);
    setFlipH(false);
    initCenteredCrop(displayW, displayH);
  }, [displayW, displayH, initCenteredCrop]);

  const handleSave = async () => {
    if (isProcessing || !imageSrc) return;

    const wRatio = clamp(cropRect.size / Math.max(1, displayW), 0.05, 1);
    const hRatio = clamp(cropRect.size / Math.max(1, displayH), 0.05, 1);
    const xRatio = clamp(cropRect.x / Math.max(1, displayW), 0, 1 - wRatio);
    const yRatio = clamp(cropRect.y / Math.max(1, displayH), 0, 1 - hRatio);

    if (isAnimInput) {
      if (typeof window !== 'undefined' && (window as any).orbita?.convertAnimatedAvatar) {
        try {
          setIsProcessing(true);
          const convRes = await (window as any).orbita.convertAnimatedAvatar({
            dataUrl: imageSrc,
            crop: { xRatio, yRatio, wRatio, hRatio, rotation: totalRotationDeg, flipX: flipH },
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

    const img = imgRef.current;
    if (!img) return;
    const outputSize = 600;
    const canvas = document.createElement('canvas');
    canvas.width = outputSize;
    canvas.height = outputSize;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const ratio = outputSize / Math.max(1, cropRect.size);
    const cropCenterX = cropRect.x + cropRect.size / 2;
    const cropCenterY = cropRect.y + cropRect.size / 2;
    const dx = (displayW / 2 - cropCenterX) * ratio;
    const dy = (displayH / 2 - cropCenterY) * ratio;
    const scaleFactor = fitScale * fineZoom * ratio;

    ctx.save();
    ctx.translate(outputSize / 2 + dx, outputSize / 2 + dy);
    ctx.rotate((totalRotationDeg * Math.PI) / 180);
    ctx.scale(flipH ? -scaleFactor : scaleFactor, scaleFactor);
    ctx.drawImage(img, -imgNatural.width / 2, -imgNatural.height / 2, imgNatural.width, imgNatural.height);
    ctx.restore();

    const dataUrl = canvas.toDataURL('image/png', 0.94);
    onSave(dataUrl);
    onClose();
  };

  if (!isOpen || !imageSrc) return null;

  const corners: Array<'topLeft' | 'topRight' | 'bottomLeft' | 'bottomRight'> = [
    'topLeft',
    'topRight',
    'bottomLeft',
    'bottomRight',
  ];

  const renderW = Math.max(1, Math.round(imgNatural.width * fitScale));
  const renderH = Math.max(1, Math.round(imgNatural.height * fitScale));

  return createPortal(
    <div className="tg-media-editor-root" onKeyDown={(e) => { if (e.key === 'Escape') onClose(); }}>
      <div className="tg-media-editor-canvas-area" onWheel={handleWheelZoom}>
        <div ref={stageRef} className="tg-media-editor-stage">
          <div
            className="tg-media-editor-frame-wrap"
            style={{ width: `${displayW}px`, height: `${displayH}px` }}
          >
            <div style={{ position: 'relative', width: `${displayW}px`, height: `${displayH}px`, overflow: 'hidden', borderRadius: '4px' }}>
              <div
                style={{
                  position: 'absolute',
                  left: '50%',
                  top: '50%',
                  width: `${renderW}px`,
                  height: `${renderH}px`,
                  transform: `translate(-50%, -50%) rotate(${totalRotationDeg}deg) scale(${flipH ? -fineZoom : fineZoom}, ${fineZoom})`,
                  transformOrigin: 'center center',
                }}
              >
                {isVideoInput ? (
                  <video
                    ref={videoRef}
                    src={imageSrc}
                    onLoadedMetadata={(e) => {
                      const v = e.currentTarget;
                      setImgNatural({ width: v.videoWidth || 384, height: v.videoHeight || 384 });
                    }}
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
                    alt=""
                    draggable={false}
                    onLoad={(e) => {
                      const im = e.currentTarget;
                      setImgNatural({ width: im.naturalWidth || 1, height: im.naturalHeight || 1 });
                    }}
                    style={{ width: '100%', height: '100%', objectFit: 'fill', display: 'block' }}
                  />
                )}
              </div>
            </div>

            <div
              className="tg-crop-frame"
              style={{
                left: `${cropRect.x}px`,
                top: `${cropRect.y}px`,
                width: `${cropRect.size}px`,
                height: `${cropRect.size}px`,
              }}
              onMouseDown={handleCropDragStart}
              onTouchStart={handleCropDragStart}
            >
              <div className="tg-crop-avatar-mask" />
              <div className="tg-crop-grid" />
              {corners.map((corner) => (
                <div
                  key={corner}
                  className={`tg-crop-corner ${corner}`}
                  onMouseDown={(e) => handleCornerResizeStart(e, corner)}
                  onTouchStart={(e) => handleCornerResizeStart(e, corner)}
                />
              ))}
            </div>
          </div>
        </div>

        <div className="tg-canvas-controls">
          <button
            type="button"
            onClick={handleQuarterRotate}
            aria-label={t('cropper.rotate', 'Повернуть на 90°')}
            className="w-10 h-10 rounded-full border-none bg-transparent hover:bg-white/10 text-white flex items-center justify-center cursor-pointer shrink-0 transition-colors"
          >
            <RotateCcw size={20} />
          </button>

          <RotationSlider value={rotation} onChange={setRotation} />

          <button
            type="button"
            onClick={handleFlip}
            aria-label={t('cropper.flip', 'Отразить')}
            className="w-10 h-10 rounded-full border-none bg-transparent hover:bg-white/10 text-white flex items-center justify-center cursor-pointer shrink-0 transition-colors"
          >
            <FlipHorizontal2 size={20} />
          </button>
        </div>
      </div>

      <div className="tg-edit-panel">
        <div className="tg-panel-header">
          <button
            type="button"
            onClick={onClose}
            aria-label={t('common.close', 'Закрыть')}
            className="w-10 h-10 rounded-full border-none bg-transparent hover:bg-white/10 text-white flex items-center justify-center cursor-pointer transition-colors"
          >
            <X size={22} />
          </button>
          <span className="tg-panel-title">
            {t('cropper.edit_photo_title', 'Изменить фото')}
          </span>
          {(rotation !== 0 || quarterTurns !== 0 || flipH) && (
            <button
              type="button"
              onClick={handleReset}
              aria-label={t('cropper.reset', 'Сбросить')}
              className="px-3 py-1.5 rounded-full border-none bg-transparent hover:bg-white/10 text-[13px] font-medium text-[#8ab4f8] cursor-pointer transition-colors"
            >
              {t('cropper.reset', 'Сбросить')}
            </button>
          )}
        </div>

        <div className="tg-panel-note">
          {isAnimInput
            ? t('cropper.video_hint', 'Выделите область и дождитесь обработки видеоаватарки')
            : t('cropper.subtitle', 'Перетаскивайте область и потяните за уголки, чтобы обрезать фото профиля')}
        </div>

        <button
          type="button"
          onClick={handleSave}
          disabled={isProcessing}
          aria-label={t('common.save', 'Готово')}
          className="tg-editor-fab"
        >
          {isProcessing ? (
            <span className="w-5 h-5 rounded-full border-2 border-white/30 border-t-white animate-spin" />
          ) : (
            <Check size={24} strokeWidth={2.5} />
          )}
        </button>
      </div>
    </div>,
    document.body
  );
};
