import React, { useState, useEffect, useRef, useCallback } from 'react';
import { createPortal } from 'react-dom';
import { useTranslation } from 'react-i18next';
import {
  Pencil,
  Highlighter,
  MoveUpRight,
  Square,
  Circle,
  Grid,
  Eraser,
  Crop,
  Undo2,
  Redo2,
  RotateCcw,
  FlipHorizontal2,
  Shapes,
  Ratio,
  Check,
  Plus,
  Trash2,
} from 'lucide-react';
import { MD3CircularSpinner } from '../common/MD3CircularSpinner';
import { type AttachedFile } from './FileAttachmentModal';

type EditorMode = 'paint' | 'transform';
type PaintTool = 'pen' | 'marker' | 'arrow' | 'rect' | 'circle' | 'blur' | 'text' | 'eraser';
type TextStyleMode = 'pill' | 'outline' | 'plain';
type CropRatio = 'free' | 'original' | '1:1' | '3:2' | '16:9' | '3:4' | '9:16';

interface Point {
  x: number;
  y: number;
}

interface StrokeAction {
  kind: 'stroke';
  id: string;
  tool: Exclude<PaintTool, 'text'>;
  color: string;
  sizeRatio: number;
  points: Point[];
}

interface TextAnnotation {
  kind: 'text';
  id: string;
  x: number;
  y: number;
  text: string;
  color: string;
  fontSize: number;
  styleMode: TextStyleMode;
}

type AnnotationItem = StrokeAction | TextAnnotation;

interface CropRect {
  x: number;
  y: number;
  w: number;
  h: number;
}

interface EditorStateSnapshot {
  annotations: AnnotationItem[];
  rotation: number;
  flipH: boolean;
  crop: CropRect;
}

interface PhotoEditorModalProps {
  file: AttachedFile | null;
  isOpen: boolean;
  onClose: () => void;
  onSave: (updatedFile: AttachedFile) => void;
}

const SWATCH_COLORS = [
  '#ffffff',
  '#000000',
  '#ea2739',
  '#fc964d',
  '#fcde65',
  '#45c555',
  '#54b4f5',
  '#6080e4',
  '#af52de',
];

const DEFAULT_CROP: CropRect = { x: 0, y: 0, w: 1, h: 1 };

function clamp(v: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, v));
}

function getContrastTextColor(hex: string): string {
  const clean = hex.replace('#', '');
  if (clean.length !== 6) return '#ffffff';
  const r = parseInt(clean.slice(0, 2), 16);
  const g = parseInt(clean.slice(2, 4), 16);
  const b = parseInt(clean.slice(4, 6), 16);
  const luminance = (0.299 * r + 0.587 * g + 0.114 * b) / 255;
  return luminance > 0.62 ? '#111111' : '#ffffff';
}

function drawRoundedRectPath(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number
) {
  const radius = Math.min(r, w / 2, h / 2);
  ctx.beginPath();
  ctx.moveTo(x + radius, y);
  ctx.lineTo(x + w - radius, y);
  ctx.quadraticCurveTo(x + w, y, x + w, y + radius);
  ctx.lineTo(x + w, y + h - radius);
  ctx.quadraticCurveTo(x + w, y + h, x + w - radius, y + h);
  ctx.lineTo(x + radius, y + h);
  ctx.quadraticCurveTo(x, y + h, x, y + h - radius);
  ctx.lineTo(x, y + radius);
  ctx.quadraticCurveTo(x, y, x + radius, y);
  ctx.closePath();
}

function drawArrow(
  ctx: CanvasRenderingContext2D,
  from: Point,
  to: Point,
  lineWidth: number,
  color: string
) {
  const dx = to.x - from.x;
  const dy = to.y - from.y;
  const len = Math.hypot(dx, dy);
  if (len < 2) return;
  const angle = Math.atan2(dy, dx);
  const headLen = Math.max(lineWidth * 2.5, Math.min(len * 0.42, lineWidth * 4.5));
  const headAngle = (26 * Math.PI) / 180;

  ctx.save();
  ctx.strokeStyle = color;
  ctx.fillStyle = color;
  ctx.lineWidth = lineWidth;
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';

  const shaftEndX = to.x - Math.cos(angle) * (headLen * 0.55);
  const shaftEndY = to.y - Math.sin(angle) * (headLen * 0.55);

  ctx.beginPath();
  ctx.moveTo(from.x, from.y);
  ctx.lineTo(shaftEndX, shaftEndY);
  ctx.stroke();

  ctx.beginPath();
  ctx.moveTo(to.x, to.y);
  ctx.lineTo(
    to.x - headLen * Math.cos(angle - headAngle),
    to.y - headLen * Math.sin(angle - headAngle)
  );
  ctx.lineTo(
    to.x - headLen * Math.cos(angle + headAngle),
    to.y - headLen * Math.sin(angle + headAngle)
  );
  ctx.closePath();
  ctx.fill();
  ctx.restore();
}

function applyMosaicAlongStroke(
  targetCtx: CanvasRenderingContext2D,
  sourceCanvas: HTMLCanvasElement,
  points: Point[],
  radius: number,
  w: number,
  h: number
) {
  if (points.length === 0) return;
  const cellSize = Math.max(8, Math.round(Math.min(w, h) / 48));
  const smallCanvas = document.createElement('canvas');
  smallCanvas.width = Math.max(1, Math.round(w / cellSize));
  smallCanvas.height = Math.max(1, Math.round(h / cellSize));
  const sCtx = smallCanvas.getContext('2d');
  if (!sCtx) return;
  sCtx.imageSmoothingEnabled = false;
  sCtx.drawImage(sourceCanvas, 0, 0, smallCanvas.width, smallCanvas.height);

  const maskCanvas = document.createElement('canvas');
  maskCanvas.width = w;
  maskCanvas.height = h;
  const mCtx = maskCanvas.getContext('2d');
  if (!mCtx) return;
  mCtx.strokeStyle = '#ffffff';
  mCtx.fillStyle = '#ffffff';
  mCtx.lineCap = 'round';
  mCtx.lineJoin = 'round';
  mCtx.lineWidth = radius;
  if (points.length === 1) {
    mCtx.beginPath();
    mCtx.arc(points[0].x * w, points[0].y * h, radius / 2, 0, Math.PI * 2);
    mCtx.fill();
  } else {
    mCtx.beginPath();
    mCtx.moveTo(points[0].x * w, points[0].y * h);
    for (let i = 1; i < points.length; i++) {
      const prev = points[i - 1];
      const cur = points[i];
      const midX = ((prev.x + cur.x) * 0.5) * w;
      const midY = ((prev.y + cur.y) * 0.5) * h;
      mCtx.quadraticCurveTo(prev.x * w, prev.y * h, midX, midY);
    }
    const last = points[points.length - 1];
    mCtx.lineTo(last.x * w, last.y * h);
    mCtx.stroke();
  }

  mCtx.globalCompositeOperation = 'source-in';
  mCtx.imageSmoothingEnabled = false;
  mCtx.drawImage(smallCanvas, 0, 0, w, h);

  targetCtx.save();
  targetCtx.drawImage(maskCanvas, 0, 0, w, h);
  targetCtx.restore();
}

function renderCroppedBaseCanvas(
  img: HTMLImageElement,
  rotation: number,
  flipH: boolean,
  crop: CropRect,
  applyCrop: boolean
): HTMLCanvasElement {
  const natW = img.naturalWidth || img.width;
  const natH = img.naturalHeight || img.height;
  const rotatedSwap = rotation % 180 !== 0;
  const rotW = rotatedSwap ? natH : natW;
  const rotH = rotatedSwap ? natW : natH;

  const rotCanvas = document.createElement('canvas');
  rotCanvas.width = rotW;
  rotCanvas.height = rotH;
  const rCtx = rotCanvas.getContext('2d');
  if (rCtx) {
    rCtx.translate(rotW / 2, rotH / 2);
    rCtx.rotate((rotation * Math.PI) / 180);
    if (flipH) rCtx.scale(-1, 1);
    rCtx.drawImage(img, -natW / 2, -natH / 2, natW, natH);
  }

  if (!applyCrop || (crop.x <= 0.001 && crop.y <= 0.001 && crop.w >= 0.999 && crop.h >= 0.999)) {
    return rotCanvas;
  }

  const sx = Math.round(crop.x * rotW);
  const sy = Math.round(crop.y * rotH);
  const sw = Math.max(8, Math.round(crop.w * rotW));
  const sh = Math.max(8, Math.round(crop.h * rotH));
  const outCanvas = document.createElement('canvas');
  outCanvas.width = sw;
  outCanvas.height = sh;
  const oCtx = outCanvas.getContext('2d');
  if (oCtx) {
    oCtx.drawImage(rotCanvas, sx, sy, sw, sh, 0, 0, sw, sh);
  }
  return outCanvas;
}

function renderAnnotationsOnCanvas(
  targetCtx: CanvasRenderingContext2D,
  baseCanvas: HTMLCanvasElement,
  annotations: AnnotationItem[],
  w: number,
  h: number
) {
  const scaleFactor = Math.max(w, h) / 1000;
  const calcPx = (ratio: number) => Math.max(2, (3 + ratio * 30) * scaleFactor);

  const blurStrokes = annotations.filter((a): a is StrokeAction => a.kind === 'stroke' && a.tool === 'blur');
  for (const bStroke of blurStrokes) {
    applyMosaicAlongStroke(targetCtx, baseCanvas, bStroke.points, calcPx(bStroke.sizeRatio) * 3.0, w, h);
  }

  const drawLayer = document.createElement('canvas');
  drawLayer.width = w;
  drawLayer.height = h;
  const dCtx = drawLayer.getContext('2d');
  if (dCtx) {
    for (const item of annotations) {
      if (item.kind !== 'stroke' || item.tool === 'blur') continue;
      const pts = item.points;
      if (pts.length === 0) continue;
      const strokeW = calcPx(item.sizeRatio);

      dCtx.save();
      if (item.tool === 'eraser') {
        dCtx.globalCompositeOperation = 'destination-out';
        dCtx.strokeStyle = '#000000';
        dCtx.fillStyle = '#000000';
        dCtx.lineWidth = strokeW * 1.6;
      } else if (item.tool === 'marker') {
        dCtx.globalAlpha = 0.35;
        dCtx.strokeStyle = item.color;
        dCtx.fillStyle = item.color;
        dCtx.lineWidth = strokeW * 2.5;
      } else {
        dCtx.strokeStyle = item.color;
        dCtx.fillStyle = item.color;
        dCtx.lineWidth = strokeW;
      }
      dCtx.lineCap = 'round';
      dCtx.lineJoin = 'round';

      if (item.tool === 'pen' || item.tool === 'marker' || item.tool === 'eraser') {
        if (pts.length === 1) {
          dCtx.beginPath();
          dCtx.arc(pts[0].x * w, pts[0].y * h, dCtx.lineWidth / 2, 0, Math.PI * 2);
          dCtx.fill();
        } else {
          dCtx.beginPath();
          dCtx.moveTo(pts[0].x * w, pts[0].y * h);
          for (let i = 1; i < pts.length; i++) {
            const p0 = pts[i - 1];
            const p1 = pts[i];
            const mx = ((p0.x + p1.x) * 0.5) * w;
            const my = ((p0.y + p1.y) * 0.5) * h;
            dCtx.quadraticCurveTo(p0.x * w, p0.y * h, mx, my);
          }
          const last = pts[pts.length - 1];
          dCtx.lineTo(last.x * w, last.y * h);
          dCtx.stroke();
        }
      } else if (item.tool === 'arrow' && pts.length >= 2) {
        const start = { x: pts[0].x * w, y: pts[0].y * h };
        const end = { x: pts[pts.length - 1].x * w, y: pts[pts.length - 1].y * h };
        drawArrow(dCtx, start, end, strokeW, item.color);
      } else if (item.tool === 'rect' && pts.length >= 2) {
        const p0 = pts[0];
        const p1 = pts[pts.length - 1];
        const rx = Math.min(p0.x, p1.x) * w;
        const ry = Math.min(p0.y, p1.y) * h;
        const rw = Math.abs(p1.x - p0.x) * w;
        const rh = Math.abs(p1.y - p0.y) * h;
        dCtx.strokeRect(rx, ry, rw, rh);
      } else if (item.tool === 'circle' && pts.length >= 2) {
        const p0 = pts[0];
        const p1 = pts[pts.length - 1];
        const cx = ((p0.x + p1.x) * 0.5) * w;
        const cy = ((p0.y + p1.y) * 0.5) * h;
        const rx = Math.abs(p1.x - p0.x) * w * 0.5;
        const ry = Math.abs(p1.y - p0.y) * h * 0.5;
        dCtx.beginPath();
        dCtx.ellipse(cx, cy, Math.max(1, rx), Math.max(1, ry), 0, 0, Math.PI * 2);
        dCtx.stroke();
      }
      dCtx.restore();
    }
    targetCtx.drawImage(drawLayer, 0, 0, w, h);
  }

  for (const item of annotations) {
    if (item.kind !== 'text' || !item.text.trim()) continue;
    const pxFontSize = Math.max(14, (item.fontSize / 1000) * Math.max(w, h));
    targetCtx.save();
    targetCtx.font = `700 ${pxFontSize}px system-ui, -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif`;
    targetCtx.textAlign = 'center';
    targetCtx.textBaseline = 'middle';

    const lines = item.text.split('\n');
    const lineHeight = pxFontSize * 1.22;
    const maxLineW = Math.max(...lines.map((l) => targetCtx.measureText(l).width), pxFontSize * 0.6);
    const totalH = lines.length * lineHeight;
    const cx = item.x * w;
    const cy = item.y * h;

    if (item.styleMode === 'pill') {
      const padX = pxFontSize * 0.44;
      const padY = pxFontSize * 0.24;
      targetCtx.fillStyle = item.color;
      drawRoundedRectPath(
        targetCtx,
        cx - maxLineW / 2 - padX,
        cy - totalH / 2 - padY,
        maxLineW + padX * 2,
        totalH + padY * 2,
        pxFontSize * 0.34
      );
      targetCtx.fill();
      targetCtx.fillStyle = getContrastTextColor(item.color);
      lines.forEach((line, idx) => {
        const ly = cy - totalH / 2 + lineHeight * (idx + 0.5);
        targetCtx.fillText(line, cx, ly);
      });
    } else if (item.styleMode === 'outline') {
      targetCtx.lineJoin = 'round';
      targetCtx.lineWidth = Math.max(3, pxFontSize * 0.16);
      targetCtx.strokeStyle = item.color === '#000000' ? '#ffffff' : '#000000';
      targetCtx.fillStyle = item.color;
      lines.forEach((line, idx) => {
        const ly = cy - totalH / 2 + lineHeight * (idx + 0.5);
        targetCtx.strokeText(line, cx, ly);
        targetCtx.fillText(line, cx, ly);
      });
    } else {
      targetCtx.shadowColor = 'rgba(0, 0, 0, 0.72)';
      targetCtx.shadowBlur = Math.max(4, pxFontSize * 0.22);
      targetCtx.shadowOffsetY = Math.max(1, pxFontSize * 0.06);
      targetCtx.fillStyle = item.color;
      lines.forEach((line, idx) => {
        const ly = cy - totalH / 2 + lineHeight * (idx + 0.5);
        targetCtx.fillText(line, cx, ly);
      });
    }
    targetCtx.restore();
  }
}

export const PhotoEditorModal: React.FC<PhotoEditorModalProps> = ({
  file,
  isOpen,
  onClose,
  onSave,
}) => {
  const { t } = useTranslation();
  const [imageEl, setImageEl] = useState<HTMLImageElement | null>(null);
  const [isLoadingImg, setIsLoadingImg] = useState(true);
  const [isSaving, setIsSaving] = useState(false);

  const [mode, setMode] = useState<EditorMode>('paint');
  const [tool, setTool] = useState<PaintTool>('pen');
  const [color, setColor] = useState('#ea2739');
  const [sizeRatio, setSizeRatio] = useState(0.1);
  const [textFontSize, setTextFontSize] = useState(52);
  const [textStyleMode, setTextStyleMode] = useState<TextStyleMode>('pill');
  const [paletteOpen, setPaletteOpen] = useState(false);
  const [shapesMenuOpen, setShapesMenuOpen] = useState(false);
  const [ratioMenuOpen, setRatioMenuOpen] = useState(false);

  const [annotations, setAnnotations] = useState<AnnotationItem[]>([]);
  const [activeStroke, setActiveStroke] = useState<StrokeAction | null>(null);
  const [rotation, setRotation] = useState(0);
  const [flipH, setFlipH] = useState(false);
  const [crop, setCrop] = useState<CropRect>(DEFAULT_CROP);
  const [cropRatio, setCropRatio] = useState<CropRatio>('free');

  const [undoStack, setUndoStack] = useState<EditorStateSnapshot[]>([]);
  const [redoStack, setRedoStack] = useState<EditorStateSnapshot[]>([]);

  const [selectedTextId, setSelectedTextId] = useState<string | null>(null);
  const [editingTextId, setEditingTextId] = useState<string | null>(null);
  const [editingDraftValue, setEditingDraftValue] = useState('');

  const [sizeSliderHovered, setSizeSliderHovered] = useState(false);
  const [isDraggingSize, setIsDraggingSize] = useState(false);

  const stageRef = useRef<HTMLDivElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const textInputRef = useRef<HTMLTextAreaElement>(null);
  const sizeBarRef = useRef<HTMLDivElement>(null);
  const colorInputRef = useRef<HTMLInputElement>(null);
  const shapesMenuRef = useRef<HTMLDivElement>(null);
  const ratioMenuRef = useRef<HTMLDivElement>(null);

  const dragStateRef = useRef<
    | { mode: 'draw'; pointerId: number }
    | { mode: 'moveText'; pointerId: number; textId: string; offsetX: number; offsetY: number; snapshotTaken: boolean }
    | { mode: 'cropMove' | 'cropTL' | 'cropTR' | 'cropBL' | 'cropBR'; pointerId: number; startX: number; startY: number; initCrop: CropRect }
    | null
  >(null);

  const [displaySize, setDisplaySize] = useState<{ w: number; h: number }>({ w: 600, h: 400 });

  useEffect(() => {
    if (!isOpen || !file) return;
    setMode('paint');
    setTool('pen');
    setSizeRatio(0.1);
    setSizeSliderHovered(false);
    setIsDraggingSize(false);
    setPaletteOpen(false);
    setShapesMenuOpen(false);
    setRatioMenuOpen(false);
    setAnnotations([]);
    setActiveStroke(null);
    setRotation(0);
    setFlipH(false);
    setCrop(DEFAULT_CROP);
    setCropRatio('free');
    setUndoStack([]);
    setRedoStack([]);
    setSelectedTextId(null);
    setEditingTextId(null);
    setEditingDraftValue('');
    setIsLoadingImg(true);

    let cancelled = false;
    const loadSource = async () => {
      let src = file.preview || '';
      if (!src && file.filePath) {
        if (file.filePath.startsWith('data:') || file.filePath.startsWith('blob:')) {
          src = file.filePath;
        } else if (window.orbita?.readFileAsDataURL) {
          try {
            src = (await window.orbita.readFileAsDataURL(file.filePath)) || '';
          } catch {}
        }
      }
      if (!src) {
        if (!cancelled) setIsLoadingImg(false);
        return;
      }
      const img = new Image();
      img.onload = () => {
        if (!cancelled) {
          setImageEl(img);
          setIsLoadingImg(false);
        }
      };
      img.onerror = () => {
        if (!cancelled) setIsLoadingImg(false);
      };
      img.src = src;
    };
    loadSource();
    return () => {
      cancelled = true;
    };
  }, [isOpen, file]);

  const pushSnapshot = useCallback((customState?: Partial<EditorStateSnapshot>) => {
    setUndoStack((prev) => [
      ...prev.slice(-39),
      {
        annotations: customState?.annotations ?? annotations,
        rotation: customState?.rotation ?? rotation,
        flipH: customState?.flipH ?? flipH,
        crop: customState?.crop ?? crop,
      },
    ]);
    setRedoStack([]);
  }, [annotations, rotation, flipH, crop]);

  const handleUndo = useCallback(() => {
    setUndoStack((prev) => {
      if (prev.length === 0) return prev;
      const last = prev[prev.length - 1];
      setRedoStack((r) => [
        ...r,
        { annotations, rotation, flipH, crop },
      ]);
      setAnnotations(last.annotations);
      setRotation(last.rotation);
      setFlipH(last.flipH);
      setCrop(last.crop);
      setSelectedTextId(null);
      setEditingTextId(null);
      return prev.slice(0, -1);
    });
  }, [annotations, rotation, flipH, crop]);

  const handleRedo = useCallback(() => {
    setRedoStack((prev) => {
      if (prev.length === 0) return prev;
      const next = prev[prev.length - 1];
      setUndoStack((u) => [
        ...u,
        { annotations, rotation, flipH, crop },
      ]);
      setAnnotations(next.annotations);
      setRotation(next.rotation);
      setFlipH(next.flipH);
      setCrop(next.crop);
      setSelectedTextId(null);
      setEditingTextId(null);
      return prev.slice(0, -1);
    });
  }, [annotations, rotation, flipH, crop]);

  useEffect(() => {
    if (!shapesMenuOpen && !ratioMenuOpen) return;
    const handleOutside = (e: MouseEvent) => {
      const target = e.target as Node | null;
      if (shapesMenuRef.current && target && shapesMenuRef.current.contains(target)) return;
      if (ratioMenuRef.current && target && ratioMenuRef.current.contains(target)) return;
      setShapesMenuOpen(false);
      setRatioMenuOpen(false);
    };
    window.addEventListener('mousedown', handleOutside);
    return () => window.removeEventListener('mousedown', handleOutside);
  }, [shapesMenuOpen, ratioMenuOpen]);

  useEffect(() => {
    if (!isOpen) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (editingTextId) {
        if (e.key === 'Escape') {
          e.preventDefault();
          e.stopPropagation();
          setEditingTextId(null);
        }
        return;
      }
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'z') {
        e.preventDefault();
        if (e.shiftKey) handleRedo();
        else handleUndo();
      } else if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'y') {
        e.preventDefault();
        handleRedo();
      } else if ((e.key === 'Delete' || e.key === 'Backspace') && selectedTextId) {
        e.preventDefault();
        pushSnapshot();
        setAnnotations((prev) => prev.filter((a) => a.id !== selectedTextId));
        setSelectedTextId(null);
      } else if (e.key === 'Escape') {
        e.preventDefault();
        e.stopPropagation();
        onClose();
      }
    };
    window.addEventListener('keydown', handleKeyDown, true);
    return () => window.removeEventListener('keydown', handleKeyDown, true);
  }, [isOpen, editingTextId, selectedTextId, handleUndo, handleRedo, pushSnapshot, onClose]);

  useEffect(() => {
    if (!imageEl || !stageRef.current) return;
    const computeLayout = () => {
      const stage = stageRef.current;
      if (!stage) return;
      const rect = stage.getBoundingClientRect();
      const maxW = Math.max(240, rect.width - 72);
      const maxH = Math.max(200, rect.height - 24);

      const natW = imageEl.naturalWidth || imageEl.width || 1;
      const natH = imageEl.naturalHeight || imageEl.height || 1;
      const swap = rotation % 180 !== 0;
      const rotW = swap ? natH : natW;
      const rotH = swap ? natW : natH;

      const effW = mode === 'transform' ? rotW : Math.max(1, rotW * crop.w);
      const effH = mode === 'transform' ? rotH : Math.max(1, rotH * crop.h);
      const scale = Math.min(maxW / effW, maxH / effH);
      setDisplaySize({
        w: Math.max(120, Math.round(effW * scale)),
        h: Math.max(120, Math.round(effH * scale)),
      });
    };
    computeLayout();
    window.addEventListener('resize', computeLayout);
    return () => window.removeEventListener('resize', computeLayout);
  }, [imageEl, rotation, crop, mode, isOpen]);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas || !imageEl || displaySize.w <= 0 || displaySize.h <= 0) return;
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    const cw = Math.round(displaySize.w * dpr);
    const ch = Math.round(displaySize.h * dpr);
    if (canvas.width !== cw || canvas.height !== ch) {
      canvas.width = cw;
      canvas.height = ch;
    }
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    ctx.clearRect(0, 0, cw, ch);

    const baseCanvas = renderCroppedBaseCanvas(imageEl, rotation, flipH, crop, mode === 'paint');
    ctx.drawImage(baseCanvas, 0, 0, cw, ch);

    if (mode === 'paint') {
      const toRender = activeStroke ? [...annotations, activeStroke] : annotations;
      renderAnnotationsOnCanvas(ctx, baseCanvas, toRender, cw, ch);
    }
  }, [imageEl, displaySize, rotation, flipH, crop, mode, annotations, activeStroke]);

  useEffect(() => {
    if (editingTextId && textInputRef.current) {
      textInputRef.current.focus();
      textInputRef.current.select();
    }
  }, [editingTextId]);

  const getNormalizedPoint = (clientX: number, clientY: number): Point => {
    const canvas = canvasRef.current;
    if (!canvas) return { x: 0.5, y: 0.5 };
    const rect = canvas.getBoundingClientRect();
    return {
      x: clamp((clientX - rect.left) / Math.max(1, rect.width), 0, 1),
      y: clamp((clientY - rect.top) / Math.max(1, rect.height), 0, 1),
    };
  };

  const commitActiveTextEdit = useCallback(() => {
    if (!editingTextId) return;
    const trimmed = editingDraftValue.trim();
    if (!trimmed) {
      setAnnotations((prev) => prev.filter((a) => a.id !== editingTextId));
      setSelectedTextId(null);
    } else {
      setAnnotations((prev) =>
        prev.map((a) => (a.id === editingTextId && a.kind === 'text' ? { ...a, text: editingDraftValue } : a))
      );
    }
    setEditingTextId(null);
  }, [editingTextId, editingDraftValue]);

  const hitTestTextAnnotation = useCallback((pt: Point): TextAnnotation | null => {
    const { w, h } = displaySize;
    for (let i = annotations.length - 1; i >= 0; i--) {
      const item = annotations[i];
      if (item.kind !== 'text') continue;
      const approxFs = Math.max(14, (item.fontSize / 1000) * Math.max(w, h));
      const lines = (item.text || 'Text').split('\n');
      const maxChars = Math.max(...lines.map((l) => l.length), 3);
      const boxW = Math.min(0.8, (maxChars * approxFs * 0.62 + approxFs) / Math.max(1, w));
      const boxH = Math.min(0.6, (lines.length * approxFs * 1.35 + approxFs * 0.6) / Math.max(1, h));
      if (Math.abs(pt.x - item.x) <= boxW * 0.55 && Math.abs(pt.y - item.y) <= boxH * 0.6) {
        return item;
      }
    }
    return null;
  }, [annotations, displaySize]);

  const spawnTextAtCenter = useCallback(() => {
    pushSnapshot();
    const newId = `txt_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`;
    const newItem: TextAnnotation = {
      kind: 'text',
      id: newId,
      x: 0.5,
      y: 0.5,
      text: t('photoEditor.text', 'Текст'),
      color,
      fontSize: textFontSize,
      styleMode: textStyleMode,
    };
    setAnnotations((prev) => [...prev, newItem]);
    setSelectedTextId(newId);
    setEditingTextId(newId);
    setEditingDraftValue('');
  }, [color, textFontSize, textStyleMode, pushSnapshot, t]);

  const handleCanvasPointerDown = (e: React.PointerEvent<HTMLCanvasElement>) => {
    if (e.button !== 0 || mode !== 'paint') return;
    e.stopPropagation();
    if (editingTextId) {
      commitActiveTextEdit();
      return;
    }

    const pt = getNormalizedPoint(e.clientX, e.clientY);
    const hitText = hitTestTextAnnotation(pt);
    if (hitText) {
      setSelectedTextId(hitText.id);
      setColor(hitText.color);
      setTextFontSize(hitText.fontSize);
      setTextStyleMode(hitText.styleMode);
      e.currentTarget.setPointerCapture(e.pointerId);
      dragStateRef.current = {
        mode: 'moveText',
        pointerId: e.pointerId,
        textId: hitText.id,
        offsetX: pt.x - hitText.x,
        offsetY: pt.y - hitText.y,
        snapshotTaken: false,
      };
      return;
    }

    if (tool === 'text') {
      pushSnapshot();
      const newId = `txt_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`;
      const newItem: TextAnnotation = {
        kind: 'text',
        id: newId,
        x: clamp(pt.x, 0.08, 0.92),
        y: clamp(pt.y, 0.08, 0.92),
        text: t('photoEditor.text', 'Текст'),
        color,
        fontSize: textFontSize,
        styleMode: textStyleMode,
      };
      setAnnotations((prev) => [...prev, newItem]);
      setSelectedTextId(newId);
      setEditingTextId(newId);
      setEditingDraftValue('');
      return;
    }

    setSelectedTextId(null);
    e.currentTarget.setPointerCapture(e.pointerId);
    dragStateRef.current = { mode: 'draw', pointerId: e.pointerId };
    setActiveStroke({
      kind: 'stroke',
      id: `stk_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
      tool,
      color,
      sizeRatio,
      points: [pt],
    });
  };

  const handleCanvasPointerMove = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const drag = dragStateRef.current;
    if (!drag || drag.pointerId !== e.pointerId) return;
    const pt = getNormalizedPoint(e.clientX, e.clientY);

    if (drag.mode === 'moveText') {
      if (!drag.snapshotTaken) {
        pushSnapshot();
        drag.snapshotTaken = true;
      }
      setAnnotations((prev) =>
        prev.map((a) =>
          a.id === drag.textId && a.kind === 'text'
            ? { ...a, x: clamp(pt.x - drag.offsetX, 0.03, 0.97), y: clamp(pt.y - drag.offsetY, 0.03, 0.97) }
            : a
        )
      );
      return;
    }

    if (drag.mode === 'draw') {
      setActiveStroke((prev) => {
        if (!prev) return prev;
        if (prev.tool === 'arrow' || prev.tool === 'rect' || prev.tool === 'circle') {
          return { ...prev, points: [prev.points[0], pt] };
        }
        const last = prev.points[prev.points.length - 1];
        if (Math.hypot(pt.x - last.x, pt.y - last.y) < 0.002) return prev;
        return { ...prev, points: [...prev.points, pt] };
      });
    }
  };

  const handleCanvasPointerUp = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const drag = dragStateRef.current;
    if (!drag || drag.pointerId !== e.pointerId) return;
    try { e.currentTarget.releasePointerCapture(e.pointerId); } catch {}
    dragStateRef.current = null;

    if (drag.mode === 'draw' && activeStroke) {
      pushSnapshot();
      setAnnotations((prev) => [...prev, activeStroke]);
      setActiveStroke(null);
    }
  };

  const handleCanvasDoubleClick = (e: React.MouseEvent<HTMLCanvasElement>) => {
    if (mode !== 'paint') return;
    const pt = getNormalizedPoint(e.clientX, e.clientY);
    const hit = hitTestTextAnnotation(pt);
    if (hit) {
      pushSnapshot();
      setSelectedTextId(hit.id);
      setEditingTextId(hit.id);
      setEditingDraftValue(hit.text);
    }
  };

  const applyAspectRatioCrop = (ratio: CropRatio) => {
    pushSnapshot();
    setCropRatio(ratio);
    setRatioMenuOpen(false);
    if (ratio === 'free' || ratio === 'original' || !imageEl) {
      setCrop(DEFAULT_CROP);
      return;
    }
    const [rw, rh] = ratio.split(':').map(Number);
    const targetRatio = rw / rh;
    const natW = imageEl.naturalWidth || 1;
    const natH = imageEl.naturalHeight || 1;
    const rotW = rotation % 180 !== 0 ? natH : natW;
    const rotH = rotation % 180 !== 0 ? natW : natH;
    const imgRatio = rotW / rotH;

    let cw = 1;
    let ch = 1;
    if (imgRatio > targetRatio) {
      cw = clamp(targetRatio / imgRatio, 0.1, 1);
      ch = 1;
    } else {
      cw = 1;
      ch = clamp(imgRatio / targetRatio, 0.1, 1);
    }
    setCrop({
      x: (1 - cw) / 2,
      y: (1 - ch) / 2,
      w: cw,
      h: ch,
    });
  };

  const handleCropPointerDown = (
    cMode: 'cropMove' | 'cropTL' | 'cropTR' | 'cropBL' | 'cropBR',
    e: React.PointerEvent
  ) => {
    e.stopPropagation();
    e.preventDefault();
    pushSnapshot();
    (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
    dragStateRef.current = {
      mode: cMode,
      pointerId: e.pointerId,
      startX: e.clientX,
      startY: e.clientY,
      initCrop: { ...crop },
    };
  };

  const handleCropPointerMove = (e: React.PointerEvent) => {
    const drag = dragStateRef.current;
    if (!drag || !drag.mode.startsWith('crop') || drag.pointerId !== e.pointerId) return;
    const d = drag as { mode: 'cropMove' | 'cropTL' | 'cropTR' | 'cropBL' | 'cropBR'; startX: number; startY: number; initCrop: CropRect };
    const dx = (e.clientX - d.startX) / Math.max(1, displaySize.w);
    const dy = (e.clientY - d.startY) / Math.max(1, displaySize.h);
    const minSize = 0.12;
    const ic = d.initCrop;

    if (d.mode === 'cropMove') {
      setCrop({
        ...ic,
        x: clamp(ic.x + dx, 0, 1 - ic.w),
        y: clamp(ic.y + dy, 0, 1 - ic.h),
      });
      return;
    }

    let nextX = ic.x;
    let nextY = ic.y;
    let nextR = ic.x + ic.w;
    let nextB = ic.y + ic.h;

    if (d.mode === 'cropTL' || d.mode === 'cropBL') {
      nextX = clamp(ic.x + dx, 0, nextR - minSize);
    }
    if (d.mode === 'cropTR' || d.mode === 'cropBR') {
      nextR = clamp(ic.x + ic.w + dx, nextX + minSize, 1);
    }
    if (d.mode === 'cropTL' || d.mode === 'cropTR') {
      nextY = clamp(ic.y + dy, 0, nextB - minSize);
    }
    if (d.mode === 'cropBL' || d.mode === 'cropBR') {
      nextB = clamp(ic.y + ic.h + dy, nextY + minSize, 1);
    }

    setCrop({
      x: nextX,
      y: nextY,
      w: nextR - nextX,
      h: nextB - nextY,
    });
  };

  const handleCropPointerUp = (e: React.PointerEvent) => {
    const drag = dragStateRef.current;
    if (!drag || !drag.mode.startsWith('crop') || drag.pointerId !== e.pointerId) return;
    try { (e.currentTarget as HTMLElement).releasePointerCapture(e.pointerId); } catch {}
    dragStateRef.current = null;
  };

  const updateSelectedText = (patch: Partial<TextAnnotation>) => {
    if (!selectedTextId) return;
    setAnnotations((prev) =>
      prev.map((a) => (a.id === selectedTextId && a.kind === 'text' ? { ...a, ...patch } : a))
    );
  };

  const handleColorPick = (newColor: string) => {
    setColor(newColor);
    if (selectedTextId) {
      pushSnapshot();
      updateSelectedText({ color: newColor });
    }
  };

  const updateSizeFromClientY = useCallback((clientY: number) => {
    const bar = sizeBarRef.current;
    if (!bar) return;
    const rect = bar.getBoundingClientRect();
    const topPad = 12;
    const bottomPad = 4;
    const usableH = Math.max(1, rect.height - topPad - bottomPad);
    const normalized = clamp(1 - (clientY - rect.top - topPad) / usableH, 0, 1);
    const ratio = 0.1 + normalized * 0.9;
    if (selectedTextId) {
      const fz = Math.round(20 + normalized * 76);
      setTextFontSize(fz);
      setAnnotations((prev) =>
        prev.map((a) => (a.id === selectedTextId && a.kind === 'text' ? { ...a, fontSize: fz } : a))
      );
    } else {
      setSizeRatio(ratio);
    }
  }, [selectedTextId]);

  const handleSizePointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    e.stopPropagation();
    setIsDraggingSize(true);
    updateSizeFromClientY(e.clientY);
    const onMove = (ev: PointerEvent) => updateSizeFromClientY(ev.clientY);
    const onUp = () => {
      setIsDraggingSize(false);
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('pointerup', onUp);
    };
    window.addEventListener('pointermove', onMove);
    window.addEventListener('pointerup', onUp);
  };

  const handleSave = async () => {
    if (!imageEl || !file || isSaving) return;
    if (editingTextId) commitActiveTextEdit();

    const hasEdits =
      annotations.length > 0 ||
      rotation !== 0 ||
      flipH ||
      crop.x > 0.001 ||
      crop.y > 0.001 ||
      crop.w < 0.999 ||
      crop.h < 0.999;

    if (!hasEdits) {
      onClose();
      return;
    }

    setIsSaving(true);
    try {
      const baseCanvas = renderCroppedBaseCanvas(imageEl, rotation, flipH, crop, true);
      const outW = baseCanvas.width;
      const outH = baseCanvas.height;

      const exportCanvas = document.createElement('canvas');
      exportCanvas.width = outW;
      exportCanvas.height = outH;
      const eCtx = exportCanvas.getContext('2d');
      if (!eCtx) {
        setIsSaving(false);
        return;
      }
      eCtx.drawImage(baseCanvas, 0, 0, outW, outH);
      renderAnnotationsOnCanvas(eCtx, baseCanvas, annotations, outW, outH);

      const isPng = file.name.toLowerCase().endsWith('.png');
      const mime = isPng ? 'image/png' : 'image/jpeg';
      const ext = isPng ? 'png' : 'jpg';
      const dataUrl = exportCanvas.toDataURL(mime, isPng ? undefined : 0.92);
      const base64 = dataUrl.includes(',') ? dataUrl.split(',')[1] : dataUrl;
      const approxBytes = Math.floor((base64.length * 3) / 4);
      const sizeMb = approxBytes / (1024 * 1024);

      let nextFilePath = dataUrl;
      if (window.orbita?.writeTempFile) {
        const tempPath = await window.orbita.writeTempFile(base64, ext);
        if (tempPath) {
          nextFilePath = tempPath;
        }
      }

      const nextName = file.name.includes('.')
        ? file.name
        : `${file.name || 'edited'}.${ext}`;

      onSave({
        ...file,
        filePath: nextFilePath,
        preview: dataUrl,
        blurPreview: undefined,
        name: nextName,
        width: outW,
        height: outH,
        sizeMb,
      });
      onClose();
    } catch (err) {
      console.error('[PhotoEditor] Save error:', err);
    } finally {
      setIsSaving(false);
    }
  };

  if (!isOpen || !file) return null;

  const editingTextItem = editingTextId
    ? annotations.find((a): a is TextAnnotation => a.id === editingTextId && a.kind === 'text')
    : null;

  const selectedTextItem = selectedTextId
    ? annotations.find((a): a is TextAnnotation => a.id === selectedTextId && a.kind === 'text')
    : null;

  const activeSizeNormalized = selectedTextItem
    ? clamp((selectedTextItem.fontSize - 20) / 76, 0, 1)
    : clamp((sizeRatio - 0.1) / 0.9, 0, 1);

  const handleSizePx = clamp(5 + activeSizeNormalized * 19, 5, 24);
  const isSizeExpanded = sizeSliderHovered || isDraggingSize;

  const brushButtons: Array<{ id: PaintTool; icon: React.ReactNode; label: string }> = [
    { id: 'pen', icon: <Pencil size={17} />, label: t('photoEditor.pen', 'Карандаш') },
    { id: 'arrow', icon: <MoveUpRight size={17} />, label: t('photoEditor.arrow', 'Стрелка') },
    { id: 'marker', icon: <Highlighter size={17} />, label: t('photoEditor.marker', 'Маркер') },
    { id: 'blur', icon: <Grid size={17} />, label: t('photoEditor.blur', 'Размытие') },
    { id: 'eraser', icon: <Eraser size={17} />, label: t('photoEditor.eraser', 'Ластик') },
  ];

  const isShapeActive = tool === 'rect' || tool === 'circle' || tool === 'arrow';

  const editorModal = (
    <div
      onClick={(e) => e.stopPropagation()}
      style={{
        position: 'fixed',
        top: 'var(--titlebar-height, 0px)',
        left: 0,
        right: 0,
        bottom: 0,
        height: 'calc(100% - var(--titlebar-height, 0px))',
        zIndex: 1300,
        backgroundColor: 'rgba(0, 0, 0, 0.88)',
        display: 'flex',
        flexDirection: 'column',
        alignItems: 'center',
        color: '#ffffff',
        userSelect: 'none',
        WebkitUserSelect: 'none',
      }}
    >
      <div
        ref={stageRef}
        style={{
          flex: 1,
          width: '100%',
          minHeight: 0,
          padding: '20px 20px 10px',
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'center',
          position: 'relative',
          overflow: 'hidden',
        }}
      >
        {mode === 'paint' && !isLoadingImg && imageEl && (
          <div
            ref={sizeBarRef}
            onPointerDown={handleSizePointerDown}
            onPointerEnter={() => setSizeSliderHovered(true)}
            onPointerLeave={() => setSizeSliderHovered(false)}
            aria-label={t('photoEditor.size', 'Размер')}
            style={{
              position: 'absolute',
              left: '0px',
              top: '50%',
              transform: 'translateY(-50%)',
              width: '56px',
              height: 'min(264px, 56%)',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'flex-start',
              paddingLeft: '8px',
              cursor: 'ns-resize',
              zIndex: 30,
              touchAction: 'none',
            }}
          >
            <div
              style={{
                position: 'relative',
                width: '28px',
                height: '100%',
                transform: isSizeExpanded ? 'translateX(10px)' : 'translateX(0px)',
                transition: 'transform 0.2s cubic-bezier(0.22, 1, 0.36, 1)',
                pointerEvents: 'none',
              }}
            >
              <div
                style={{
                  position: 'absolute',
                  left: '50%',
                  top: 0,
                  bottom: 0,
                  width: '6px',
                  transform: 'translateX(-50%)',
                  borderRadius: '999px',
                  backgroundColor: 'rgba(255, 255, 255, 0.38)',
                  opacity: isSizeExpanded ? 0 : 1,
                  transition: 'opacity 0.16s ease',
                }}
              />

              <svg
                viewBox="0 0 28 264"
                preserveAspectRatio="none"
                style={{
                  position: 'absolute',
                  inset: 0,
                  width: '100%',
                  height: '100%',
                  opacity: isSizeExpanded ? 1 : 0,
                  transition: 'opacity 0.16s ease',
                }}
              >
                <path
                  d="M 2 13 A 12 12 0 0 1 26 13 L 16 261 A 2 2 0 0 1 12 261 Z"
                  fill="rgba(255, 255, 255, 0.62)"
                />
              </svg>

              <div
                style={{
                  position: 'absolute',
                  left: '50%',
                  top: `calc(12px + (100% - 16px) * ${1 - activeSizeNormalized})`,
                  transform: 'translate(-50%, -50%)',
                  width: `${handleSizePx}px`,
                  height: `${handleSizePx}px`,
                  borderRadius: '50%',
                  backgroundColor: 'rgba(255, 255, 255, 0.96)',
                  border: 'none',
                  boxShadow: '0 1px 4px rgba(0, 0, 0, 0.28)',
                  pointerEvents: 'none',
                  transition: 'width 0.08s ease, height 0.08s ease',
                }}
              />
            </div>
          </div>
        )}

        {isLoadingImg ? (
          <MD3CircularSpinner size="large" color="#ffffff" />
        ) : imageEl ? (
          <div
            style={{
              position: 'relative',
              width: displaySize.w,
              height: displaySize.h,
              overflow: 'hidden',
            }}
          >
            <canvas
              ref={canvasRef}
              onPointerDown={handleCanvasPointerDown}
              onPointerMove={handleCanvasPointerMove}
              onPointerUp={handleCanvasPointerUp}
              onDoubleClick={handleCanvasDoubleClick}
              style={{
                width: displaySize.w,
                height: displaySize.h,
                display: 'block',
                cursor: mode === 'paint' ? (tool === 'text' ? 'text' : 'crosshair') : 'default',
                touchAction: 'none',
              }}
            />

            {mode === 'paint' && selectedTextItem && !editingTextId && (
              <div
                style={{
                  position: 'absolute',
                  left: `${selectedTextItem.x * 100}%`,
                  top: `${selectedTextItem.y * 100}%`,
                  transform: 'translate(-50%, -50%)',
                  pointerEvents: 'none',
                  border: '1.5px dashed rgba(255, 255, 255, 0.85)',
                  borderRadius: '6px',
                  padding: '6px 10px',
                  minWidth: 48,
                  minHeight: 28,
                }}
              />
            )}

            {mode === 'paint' && editingTextItem && (
              <div
                style={{
                  position: 'absolute',
                  left: `${editingTextItem.x * 100}%`,
                  top: `${editingTextItem.y * 100}%`,
                  transform: 'translate(-50%, -50%)',
                  zIndex: 20,
                  minWidth: '140px',
                  maxWidth: '90%',
                }}
                onClick={(e) => e.stopPropagation()}
              >
                <textarea
                  ref={textInputRef}
                  value={editingDraftValue}
                  onChange={(e) => setEditingDraftValue(e.target.value)}
                  onBlur={commitActiveTextEdit}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter' && !e.shiftKey) {
                      e.preventDefault();
                      commitActiveTextEdit();
                    }
                  }}
                  placeholder={t('photoEditor.textPlaceholder', 'Введите текст...')}
                  rows={1}
                  style={{
                    width: '100%',
                    minWidth: '160px',
                    padding: '6px 12px',
                    borderRadius: '10px',
                    backgroundColor: editingTextItem.styleMode === 'pill'
                      ? editingTextItem.color
                      : 'rgba(18, 20, 24, 0.84)',
                    border: editingTextItem.styleMode === 'pill'
                      ? '2px solid rgba(255,255,255,0.65)'
                      : `2px solid ${editingTextItem.color}`,
                    color: editingTextItem.styleMode === 'pill'
                      ? getContrastTextColor(editingTextItem.color)
                      : '#ffffff',
                    fontSize: '15px',
                    fontWeight: 700,
                    textAlign: 'center',
                    outline: 'none',
                    resize: 'none',
                  }}
                />
              </div>
            )}

            {mode === 'transform' && (
              <div style={{ position: 'absolute', inset: 0, pointerEvents: 'none' }}>
                <div
                  onPointerDown={(e) => handleCropPointerDown('cropMove', e)}
                  onPointerMove={handleCropPointerMove}
                  onPointerUp={handleCropPointerUp}
                  style={{
                    position: 'absolute',
                    left: `${crop.x * 100}%`,
                    top: `${crop.y * 100}%`,
                    width: `${crop.w * 100}%`,
                    height: `${crop.h * 100}%`,
                    boxShadow: '0 0 0 9999px rgba(0, 0, 0, 0.60)',
                    border: '2px solid #ffffff',
                    cursor: 'move',
                    pointerEvents: 'auto',
                    boxSizing: 'border-box',
                  }}
                >
                  <div style={{ position: 'absolute', inset: 0, display: 'grid', gridTemplateColumns: '1fr 1fr 1fr', gridTemplateRows: '1fr 1fr 1fr', pointerEvents: 'none' }}>
                    {Array.from({ length: 9 }).map((_, idx) => (
                      <div key={idx} style={{ border: '1px solid rgba(255, 255, 255, 0.22)' }} />
                    ))}
                  </div>

                  {(['cropTL', 'cropTR', 'cropBL', 'cropBR'] as const).map((corner) => {
                    const isTop = corner.includes('T');
                    const isLeft = corner.includes('L');
                    return (
                      <div
                        key={corner}
                        onPointerDown={(e) => handleCropPointerDown(corner, e)}
                        onPointerMove={handleCropPointerMove}
                        onPointerUp={handleCropPointerUp}
                        style={{
                          position: 'absolute',
                          width: 10,
                          height: 10,
                          top: isTop ? -5 : undefined,
                          bottom: !isTop ? -5 : undefined,
                          left: isLeft ? -5 : undefined,
                          right: !isLeft ? -5 : undefined,
                          backgroundColor: '#ffffff',
                          borderRadius: '50%',
                          cursor: (corner === 'cropTL' || corner === 'cropBR') ? 'nwse-resize' : 'nesw-resize',
                        }}
                      />
                    );
                  })}
                </div>
              </div>
            )}
          </div>
        ) : null}
      </div>

      <div
        style={{
          paddingBottom: '20px',
          display: 'flex',
          flexDirection: 'column',
          alignItems: 'center',
          gap: '6px',
          flexShrink: 0,
        }}
      >
        {mode === 'paint' ? (
          <>
            <div
              style={{
                width: 'min(422px, calc(100vw - 24px))',
                height: '48px',
                padding: '0 8px',
                backgroundColor: 'rgba(34, 34, 34, 0.90)',
                borderRadius: '24px',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'space-between',
                boxSizing: 'border-box',
              }}
            >
              {paletteOpen ? (
                <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', width: '100%', padding: '0 6px' }}>
                  <div style={{ display: 'flex', alignItems: 'center', gap: '6px' }}>
                    {SWATCH_COLORS.map((swatch) => {
                      const active = color.toLowerCase() === swatch.toLowerCase();
                      return (
                        <button
                          key={swatch}
                          type="button"
                          onClick={() => {
                            handleColorPick(swatch);
                            setPaletteOpen(false);
                          }}
                          aria-label={swatch}
                          style={{
                            width: 20,
                            height: 20,
                            borderRadius: '50%',
                            backgroundColor: swatch,
                            border: active ? '2px solid #ffffff' : '1px solid rgba(255,255,255,0.22)',
                            cursor: 'pointer',
                            transform: active ? 'scale(1.15)' : 'scale(1)',
                          }}
                        />
                      );
                    })}
                    <button
                      type="button"
                      onClick={() => colorInputRef.current?.click()}
                      aria-label="Custom color"
                      style={{
                        width: 20,
                        height: 20,
                        borderRadius: '50%',
                        border: '1px solid rgba(255,255,255,0.5)',
                        background: 'transparent',
                        color: '#ffffff',
                        display: 'flex',
                        alignItems: 'center',
                        justifyContent: 'center',
                        cursor: 'pointer',
                        padding: 0,
                      }}
                    >
                      <Plus size={12} />
                    </button>
                    <input
                      ref={colorInputRef}
                      type="color"
                      value={color}
                      onChange={(e) => handleColorPick(e.target.value)}
                      style={{ position: 'absolute', opacity: 0, pointerEvents: 'none', width: 0, height: 0 }}
                    />
                  </div>

                  <button
                    type="button"
                    onClick={() => setPaletteOpen(false)}
                    aria-label={t('photoEditor.done', 'Готово')}
                    style={{
                      background: 'none',
                      border: 'none',
                      color: 'var(--accent-color, #9b7dd4)',
                      fontSize: '13px',
                      fontWeight: 600,
                      cursor: 'pointer',
                      padding: '4px 8px',
                    }}
                  >
                    <Check size={17} />
                  </button>
                </div>
              ) : selectedTextItem ? (
                <>
                  <button
                    type="button"
                    onClick={handleUndo}
                    disabled={undoStack.length === 0}
                    aria-label={t('photoEditor.undo', 'Отменить')}
                    style={{
                      width: 40,
                      height: 40,
                      borderRadius: '50%',
                      border: 'none',
                      background: 'transparent',
                      color: '#ffffff',
                      opacity: undoStack.length === 0 ? 0.35 : 0.9,
                      cursor: undoStack.length === 0 ? 'default' : 'pointer',
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'center',
                    }}
                  >
                    <Undo2 size={18} />
                  </button>

                  <div style={{ display: 'flex', alignItems: 'center', gap: 4 }}>
                    {([
                      { id: 'pill', label: t('photoEditor.textStylePill', 'Фон') },
                      { id: 'outline', label: t('photoEditor.textStyleOutline', 'Контур') },
                      { id: 'plain', label: t('photoEditor.textStylePlain', 'Обычный') },
                    ] as const).map((st) => (
                      <button
                        key={st.id}
                        type="button"
                        onClick={() => {
                          setTextStyleMode(st.id);
                          pushSnapshot();
                          updateSelectedText({ styleMode: st.id });
                        }}
                        style={{
                          padding: '4px 10px',
                          borderRadius: '14px',
                          border: 'none',
                          backgroundColor: selectedTextItem.styleMode === st.id ? 'rgba(255,255,255,0.16)' : 'transparent',
                          color: selectedTextItem.styleMode === st.id ? 'var(--accent-color, #9b7dd4)' : '#ffffff',
                          fontSize: '12.5px',
                          fontWeight: 600,
                          cursor: 'pointer',
                        }}
                      >
                        {st.label}
                      </button>
                    ))}

                    <button
                      type="button"
                      onClick={() => setPaletteOpen(true)}
                      aria-label={t('photoEditor.paint', 'Цвет')}
                      style={{
                        width: 24,
                        height: 24,
                        marginLeft: 6,
                        borderRadius: '50%',
                        padding: 2,
                        border: 'none',
                        background: 'conic-gradient(#eb4b4b, #ffa500, #ffff00, #8fce00, #00ffff, #6080e4, #ee82ee, #eb4b4b)',
                        cursor: 'pointer',
                        display: 'flex',
                        alignItems: 'center',
                        justifyContent: 'center',
                      }}
                    >
                      <span
                        style={{
                          width: '100%',
                          height: '100%',
                          borderRadius: '50%',
                          backgroundColor: selectedTextItem.color,
                          border: '1.5px solid #222222',
                          display: 'block',
                        }}
                      />
                    </button>

                    <button
                      type="button"
                      onClick={() => {
                        pushSnapshot();
                        setAnnotations((prev) => prev.filter((a) => a.id !== selectedTextItem.id));
                        setSelectedTextId(null);
                      }}
                      aria-label={t('common.delete', 'Удалить')}
                      style={{
                        width: 32,
                        height: 32,
                        borderRadius: '50%',
                        border: 'none',
                        background: 'transparent',
                        color: '#ff595a',
                        cursor: 'pointer',
                        display: 'flex',
                        alignItems: 'center',
                        justifyContent: 'center',
                      }}
                    >
                      <Trash2 size={16} />
                    </button>
                  </div>

                  <button
                    type="button"
                    onClick={handleRedo}
                    disabled={redoStack.length === 0}
                    aria-label={t('photoEditor.redo', 'Повторить')}
                    style={{
                      width: 40,
                      height: 40,
                      borderRadius: '50%',
                      border: 'none',
                      background: 'transparent',
                      color: '#ffffff',
                      opacity: redoStack.length === 0 ? 0.35 : 0.9,
                      cursor: redoStack.length === 0 ? 'default' : 'pointer',
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'center',
                    }}
                  >
                    <Redo2 size={18} />
                  </button>
                </>
              ) : (
                <>
                  <button
                    type="button"
                    onClick={handleUndo}
                    disabled={undoStack.length === 0}
                    aria-label={t('photoEditor.undo', 'Отменить')}
                    style={{
                      width: 40,
                      height: 40,
                      borderRadius: '50%',
                      border: 'none',
                      background: 'transparent',
                      color: '#ffffff',
                      opacity: undoStack.length === 0 ? 0.35 : 0.9,
                      cursor: undoStack.length === 0 ? 'default' : 'pointer',
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'center',
                    }}
                    className={undoStack.length > 0 ? 'hover:bg-white/10' : ''}
                  >
                    <Undo2 size={18} />
                  </button>

                  <div style={{ display: 'flex', alignItems: 'center', gap: '10px' }}>
                    {brushButtons.map((b) => {
                      const active = tool === b.id;
                      return (
                        <button
                          key={b.id}
                          type="button"
                          onClick={() => {
                            setTool(b.id);
                            setSelectedTextId(null);
                          }}
                          aria-label={b.label}
                          style={{
                            width: 30,
                            height: 30,
                            borderRadius: '50%',
                            border: 'none',
                            background: 'transparent',
                            color: active ? 'var(--accent-color, #9b7dd4)' : 'rgba(255,255,255,0.78)',
                            cursor: 'pointer',
                            display: 'flex',
                            alignItems: 'center',
                            justifyContent: 'center',
                            boxShadow: active ? '0 0 0 2px rgba(255,255,255,0.35)' : 'none',
                          }}
                        >
                          {b.icon}
                        </button>
                      );
                    })}

                    <button
                      type="button"
                      onClick={() => setPaletteOpen(true)}
                      aria-label={t('photoEditor.paint', 'Цвет')}
                      style={{
                        width: 24,
                        height: 24,
                        borderRadius: '50%',
                        padding: 2,
                        border: 'none',
                        background: 'conic-gradient(#eb4b4b, #ffa500, #ffff00, #8fce00, #00ffff, #6080e4, #ee82ee, #eb4b4b)',
                        cursor: 'pointer',
                        display: 'flex',
                        alignItems: 'center',
                        justifyContent: 'center',
                      }}
                    >
                      <span
                        style={{
                          width: '100%',
                          height: '100%',
                          borderRadius: '50%',
                          backgroundColor: color,
                          border: '1.5px solid #222222',
                          display: 'block',
                        }}
                      />
                    </button>
                  </div>

                  <button
                    type="button"
                    onClick={handleRedo}
                    disabled={redoStack.length === 0}
                    aria-label={t('photoEditor.redo', 'Повторить')}
                    style={{
                      width: 40,
                      height: 40,
                      borderRadius: '50%',
                      border: 'none',
                      background: 'transparent',
                      color: '#ffffff',
                      opacity: redoStack.length === 0 ? 0.35 : 0.9,
                      cursor: redoStack.length === 0 ? 'default' : 'pointer',
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'center',
                    }}
                    className={redoStack.length > 0 ? 'hover:bg-white/10' : ''}
                  >
                    <Redo2 size={18} />
                  </button>
                </>
              )}
            </div>

            <div
              style={{
                width: 'min(422px, calc(100vw - 24px))',
                height: '48px',
                padding: '4px',
                backgroundColor: 'rgba(34, 34, 34, 0.90)',
                borderRadius: '24px',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'space-between',
                boxSizing: 'border-box',
                position: 'relative',
              }}
            >
              <button
                type="button"
                onClick={onClose}
                style={{
                  height: '40px',
                  padding: '0 18px',
                  borderRadius: '20px',
                  border: 'none',
                  backgroundColor: 'transparent',
                  color: '#ffffff',
                  fontSize: '14px',
                  fontWeight: 600,
                  cursor: 'pointer',
                }}
                className="hover:bg-black/30 transition-colors"
              >
                {t('common.cancel', 'Отмена')}
              </button>

              <button
                type="button"
                onClick={() => {
                  if (editingTextId) commitActiveTextEdit();
                  setMode('transform');
                }}
                aria-label={t('photoEditor.crop', 'Обрезка')}
                style={{
                  width: 42,
                  height: 40,
                  borderRadius: '50%',
                  border: 'none',
                  background: 'transparent',
                  color: 'rgba(255,255,255,0.8)',
                  cursor: 'pointer',
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                }}
                className="hover:bg-white/10 hover:text-white"
              >
                <Crop size={19} />
              </button>

              <button
                type="button"
                onClick={() => {
                  setTool('pen');
                  setSelectedTextId(null);
                }}
                aria-label={t('photoEditor.paint', 'Рисование')}
                style={{
                  width: 42,
                  height: 40,
                  borderRadius: '50%',
                  border: 'none',
                  background: 'transparent',
                  color: tool !== 'text' && !isShapeActive ? 'var(--accent-color, #9b7dd4)' : 'rgba(255,255,255,0.8)',
                  cursor: 'pointer',
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                }}
                className="hover:bg-white/10 hover:text-white"
              >
                <Pencil size={19} />
              </button>

              <button
                type="button"
                onClick={() => {
                  setTool('text');
                  spawnTextAtCenter();
                }}
                aria-label={t('photoEditor.text', 'Текст')}
                style={{
                  width: 42,
                  height: 40,
                  borderRadius: '50%',
                  border: 'none',
                  background: 'transparent',
                  color: tool === 'text' ? 'var(--accent-color, #9b7dd4)' : 'rgba(255,255,255,0.8)',
                  fontSize: '20px',
                  fontWeight: 600,
                  lineHeight: 1,
                  cursor: 'pointer',
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                }}
                className="hover:bg-white/10 hover:text-white"
              >
                A
              </button>

              <div ref={shapesMenuRef} style={{ position: 'relative' }}>
                <button
                  type="button"
                  onClick={() => setShapesMenuOpen((v) => !v)}
                  aria-label={t('photoEditor.shapes', 'Фигуры')}
                  style={{
                    width: 42,
                    height: 40,
                    borderRadius: '50%',
                    border: 'none',
                    background: 'transparent',
                    color: isShapeActive || shapesMenuOpen ? 'var(--accent-color, #9b7dd4)' : 'rgba(255,255,255,0.8)',
                    cursor: 'pointer',
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                  }}
                  className="hover:bg-white/10 hover:text-white"
                >
                  <Shapes size={19} />
                </button>

                {shapesMenuOpen && (
                  <div
                    style={{
                      position: 'absolute',
                      bottom: 'calc(100% + 10px)',
                      left: '50%',
                      transform: 'translateX(-50%)',
                      minWidth: '170px',
                      backgroundColor: 'rgba(23, 33, 43, 0.96)',
                      borderRadius: '8px',
                      padding: '4px',
                      boxShadow: '0 8px 24px rgba(0,0,0,0.5)',
                      zIndex: 60,
                      display: 'flex',
                      flexDirection: 'column',
                    }}
                  >
                    {([
                      { id: 'circle', icon: <Circle size={16} />, label: t('photoEditor.circle', 'Круг') },
                      { id: 'rect', icon: <Square size={16} />, label: t('photoEditor.rect', 'Прямоугольник') },
                      { id: 'arrow', icon: <MoveUpRight size={16} />, label: t('photoEditor.arrow', 'Стрелка') },
                    ] as const).map((shape) => (
                      <button
                        key={shape.id}
                        type="button"
                        onClick={() => {
                          setTool(shape.id);
                          setSelectedTextId(null);
                          setShapesMenuOpen(false);
                        }}
                        style={{
                          display: 'flex',
                          alignItems: 'center',
                          gap: 10,
                          padding: '8px 12px',
                          background: 'transparent',
                          border: 'none',
                          borderRadius: '6px',
                          color: tool === shape.id ? 'var(--accent-color, #9b7dd4)' : '#ffffff',
                          fontSize: '13px',
                          fontWeight: 500,
                          cursor: 'pointer',
                          textAlign: 'left',
                        }}
                        className="hover:bg-white/10"
                      >
                        {shape.icon}
                        <span>{shape.label}</span>
                      </button>
                    ))}
                  </div>
                )}
              </div>

              <button
                type="button"
                onClick={handleSave}
                disabled={isSaving || isLoadingImg || !imageEl}
                style={{
                  height: '40px',
                  padding: '0 18px',
                  borderRadius: '20px',
                  border: 'none',
                  backgroundColor: 'transparent',
                  color: 'var(--accent-color, #9b7dd4)',
                  fontSize: '14px',
                  fontWeight: 600,
                  cursor: isSaving ? 'wait' : 'pointer',
                  display: 'inline-flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                }}
                className="hover:bg-black/30 transition-colors"
              >
                {isSaving ? <MD3CircularSpinner size="small" color="var(--accent-color, #9b7dd4)" /> : t('photoEditor.done', 'Готово')}
              </button>
            </div>
          </>
        ) : (
          <div
            style={{
              width: 'min(422px, calc(100vw - 24px))',
              height: '48px',
              padding: '4px',
              backgroundColor: 'rgba(34, 34, 34, 0.90)',
              borderRadius: '24px',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'space-between',
              boxSizing: 'border-box',
              position: 'relative',
            }}
          >
            <button
              type="button"
              onClick={onClose}
              style={{
                height: '40px',
                padding: '0 18px',
                borderRadius: '20px',
                border: 'none',
                backgroundColor: 'transparent',
                color: '#ffffff',
                fontSize: '14px',
                fontWeight: 600,
                cursor: 'pointer',
              }}
              className="hover:bg-black/30 transition-colors"
            >
              {t('common.cancel', 'Отмена')}
            </button>

            <button
              type="button"
              onClick={() => {
                pushSnapshot();
                setFlipH((f) => !f);
              }}
              aria-label={t('photoEditor.flipHorizontal', 'Отразить')}
              style={{
                width: 44,
                height: 40,
                borderRadius: '50%',
                border: 'none',
                background: 'transparent',
                color: flipH ? 'var(--accent-color, #9b7dd4)' : 'rgba(255,255,255,0.85)',
                cursor: 'pointer',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
              }}
              className="hover:bg-white/10"
            >
              <FlipHorizontal2 size={19} />
            </button>

            <button
              type="button"
              onClick={() => {
                pushSnapshot();
                setRotation((r) => (r + 270) % 360);
              }}
              aria-label={t('photoEditor.rotateLeft', 'Повернуть')}
              style={{
                width: 44,
                height: 40,
                borderRadius: '50%',
                border: 'none',
                background: 'transparent',
                color: 'rgba(255,255,255,0.85)',
                cursor: 'pointer',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
              }}
              className="hover:bg-white/10"
            >
              <RotateCcw size={19} />
            </button>

            <button
              type="button"
              onClick={() => setMode('paint')}
              aria-label={t('photoEditor.paint', 'Рисование')}
              style={{
                width: 44,
                height: 40,
                borderRadius: '50%',
                border: 'none',
                background: 'transparent',
                color: 'rgba(255,255,255,0.85)',
                cursor: 'pointer',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
              }}
              className="hover:bg-white/10"
            >
              <Pencil size={19} />
            </button>

            <div ref={ratioMenuRef} style={{ position: 'relative' }}>
              <button
                type="button"
                onClick={() => setRatioMenuOpen((v) => !v)}
                aria-label={t('photoEditor.crop', 'Пропорции')}
                style={{
                  width: 44,
                  height: 40,
                  borderRadius: '50%',
                  border: 'none',
                  background: 'transparent',
                  color: cropRatio !== 'free' || ratioMenuOpen ? 'var(--accent-color, #9b7dd4)' : 'rgba(255,255,255,0.85)',
                  cursor: 'pointer',
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                }}
                className="hover:bg-white/10"
              >
                <Ratio size={19} />
              </button>

              {ratioMenuOpen && (
                <div
                  style={{
                    position: 'absolute',
                    bottom: 'calc(100% + 10px)',
                    right: 0,
                    minWidth: '132px',
                    backgroundColor: 'rgba(23, 33, 43, 0.96)',
                    borderRadius: '8px',
                    padding: '4px',
                    boxShadow: '0 8px 24px rgba(0,0,0,0.5)',
                    zIndex: 60,
                    display: 'flex',
                    flexDirection: 'column',
                  }}
                >
                  {([
                    { id: 'original', label: t('photoEditor.original', 'Оригинал') },
                    { id: '1:1', label: '1:1' },
                    { id: '3:2', label: '3:2' },
                    { id: '16:9', label: '16:9' },
                    { id: '3:4', label: '3:4' },
                    { id: '9:16', label: '9:16' },
                    { id: 'free', label: t('photoEditor.ratioFree', 'Свободно') },
                  ] as const).map((opt) => (
                    <button
                      key={opt.id}
                      type="button"
                      onClick={() => applyAspectRatioCrop(opt.id)}
                      style={{
                        display: 'flex',
                        alignItems: 'center',
                        justifyContent: 'space-between',
                        padding: '7px 10px',
                        background: 'transparent',
                        border: 'none',
                        borderRadius: '6px',
                        color: cropRatio === opt.id ? 'var(--accent-color, #9b7dd4)' : '#ffffff',
                        fontSize: '13px',
                        fontWeight: 500,
                        cursor: 'pointer',
                        textAlign: 'left',
                      }}
                      className="hover:bg-white/10"
                    >
                      <span>{opt.label}</span>
                      {cropRatio === opt.id && <Check size={14} color="var(--accent-color, #9b7dd4)" />}
                    </button>
                  ))}
                </div>
              )}
            </div>

            <button
              type="button"
              onClick={handleSave}
              disabled={isSaving || isLoadingImg || !imageEl}
              style={{
                height: '40px',
                padding: '0 18px',
                borderRadius: '20px',
                border: 'none',
                backgroundColor: 'transparent',
                color: 'var(--accent-color, #9b7dd4)',
                fontSize: '14px',
                fontWeight: 600,
                cursor: isSaving ? 'wait' : 'pointer',
                display: 'inline-flex',
                alignItems: 'center',
                justifyContent: 'center',
              }}
              className="hover:bg-black/30 transition-colors"
            >
              {isSaving ? <MD3CircularSpinner size="small" color="var(--accent-color, #9b7dd4)" /> : t('photoEditor.done', 'Готово')}
            </button>
          </div>
        )}
      </div>
    </div>
  );

  return typeof document !== 'undefined' ? createPortal(editorModal, document.body) : null;
};
