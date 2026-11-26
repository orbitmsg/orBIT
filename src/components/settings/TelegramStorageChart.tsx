import React, { useEffect, useRef, useState } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import lottie, { type AnimationItem } from 'lottie-web';
import { loadAnimatedEmoji } from '../../services/animatedEmojiManager';

export interface StorageChartPart {
  id: string;
  color: string;
  size: number;
  count: number;
  iconUrl: string;
}

interface TelegramStorageChartProps {
  parts: StorageChartPart[];
  totalSize: number;
  isLoaded: boolean;
  isClearing?: boolean;
  centerValue: string;
  centerUnit: string;
  emptyLabel: string;
  activePartId: string | null;
  onSelectPart: (id: string | null) => void;
  getCountLabel: (id: string, count: number) => string;
  formatBytes: (bytes: number) => string;
}

const CLEANING_DUCK_TGS_URL = './assets/local_storage/cleaning_cache.tgs';

function cloneDuckJson(data: any): any {
  if (!data || typeof data !== 'object') return data;
  try {
    return typeof structuredClone === 'function' ? structuredClone(data) : JSON.parse(JSON.stringify(data));
  } catch {
    return data;
  }
}

const CHART_BOX_SIZE = 212;
const CHART_DIAMETER = 172;
const CHART_OUTER = CHART_DIAMETER / 2;
const CHART_THICKNESS = 38;
const CHART_THIN = 12;
const CHART_SELECT_GROW = 9;
const CHART_SEPARATOR_PX = 2;
const CHART_MIN_FRACTION = 0.02;
const MORPH_DURATION_MS = 650;
const APPEAR_DURATION_MS = 720;
const COMPLETE_DURATION_MS = 650;
const SELECT_DURATION_MS = 200;

interface SliceGeometry {
  centerDeg: number;
  halfDeg: number;
}

interface ComputedTarget {
  geometries: SliceGeometry[];
  percents: number[];
  showPercents: boolean[];
}

interface CompleteStar {
  angle: number;
  baseRadius: number;
  speed: number;
  phase: number;
  size: number;
  points: 4 | 5;
}

function easeOutQuint(t: number): number {
  const x = Math.max(0, Math.min(1, t));
  return 1 - Math.pow(1 - x, 5);
}

function easeOutCubic(t: number): number {
  const x = Math.max(0, Math.min(1, t));
  return 1 - Math.pow(1 - x, 3);
}

function mixWithWhite(hex: string, factor: number): string {
  const clean = hex.replace('#', '');
  const r = parseInt(clean.slice(0, 2), 16) || 128;
  const g = parseInt(clean.slice(2, 4), 16) || 128;
  const b = parseInt(clean.slice(4, 6), 16) || 128;
  const mr = Math.round(r + (255 - r) * factor);
  const mg = Math.round(g + (255 - g) * factor);
  const mb = Math.round(b + (255 - b) * factor);
  return `rgb(${mr}, ${mg}, ${mb})`;
}

function radialPoint(cx: number, cy: number, radius: number, angleDeg: number): { x: number; y: number } {
  const rad = ((angleDeg - 90) * Math.PI) / 180;
  return {
    x: cx + radius * Math.cos(rad),
    y: cy + radius * Math.sin(rad),
  };
}

function computeTargetGeometries(parts: StorageChartPart[]): ComputedTarget {
  const count = parts.filter((p) => p.size > 0).length;
  const sum = parts.reduce((acc, p) => acc + Math.max(0, p.size), 0);
  const geometries: SliceGeometry[] = parts.map(() => ({ centerDeg: 0, halfDeg: 0 }));
  const percents: number[] = parts.map(() => 0);
  const showPercents: boolean[] = parts.map(() => false);

  if (sum <= 0 || count === 0) {
    return { geometries, percents, showPercents };
  }

  let under = 0;
  let minus = 0;
  const rawFractions = parts.map((p) => (p.size > 0 ? p.size / sum : 0));

  for (let i = 0; i < parts.length; i++) {
    if (parts[i].size > 0 && rawFractions[i] < CHART_MIN_FRACTION) {
      under++;
      minus += CHART_MIN_FRACTION - rawFractions[i];
    }
  }

  const normalized = rawFractions.map((f, i) => {
    if (parts[i].size <= 0) return 0;
    if (f < CHART_MIN_FRACTION) return CHART_MIN_FRACTION;
    const share = (f - minus / Math.max(1, count - under));
    return Math.max(CHART_MIN_FRACTION, share);
  });

  const normTotal = normalized.reduce((a, b) => a + b, 0) || 1;
  const midRadius = CHART_OUTER - CHART_THICKNESS / 2;
  const sepAngleDeg = count > 1 ? ((CHART_SEPARATOR_PX / midRadius) * 180) / Math.PI : 0;

  let cursor = 0;
  let maxPercent = 0;
  let maxIdx = 0;
  let totalPercent = 0;

  for (let i = 0; i < parts.length; i++) {
    if (parts[i].size <= 0) {
      geometries[i] = { centerDeg: cursor, halfDeg: 0 };
      continue;
    }
    const exactPct = (parts[i].size / sum) * 100;
    const roundedPct = Math.round(exactPct);
    percents[i] = roundedPct;
    totalPercent += roundedPct;
    if (roundedPct > maxPercent) {
      maxPercent = roundedPct;
      maxIdx = i;
    }

    const span = (normalized[i] / normTotal) * 360;
    const usableSpan = count > 1 ? Math.max(2, span - sepAngleDeg) : span;
    const half = usableSpan / 2;
    geometries[i] = {
      centerDeg: cursor + span / 2,
      halfDeg: half,
    };
    showPercents[i] = count > 1 && roundedPct >= 7;
    cursor += span;
  }

  if (count > 0 && totalPercent !== 100) {
    percents[maxIdx] = Math.max(0, percents[maxIdx] + (100 - totalPercent));
  }

  return { geometries, percents, showPercents };
}

function drawStarPath(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  rOuter: number,
  points: 4 | 5
) {
  const rInner = rOuter * 0.42;
  ctx.beginPath();
  for (let i = 0; i < points * 2; i++) {
    const r = i % 2 === 0 ? rOuter : rInner;
    const a = (i * Math.PI) / points - Math.PI / 2;
    const px = x + Math.cos(a) * r;
    const py = y + Math.sin(a) * r;
    if (i === 0) ctx.moveTo(px, py);
    else ctx.lineTo(px, py);
  }
  ctx.closePath();
}

export const TelegramStorageChart: React.FC<TelegramStorageChartProps> = ({
  parts,
  totalSize,
  isLoaded,
  isClearing = false,
  centerValue,
  centerUnit,
  emptyLabel,
  activePartId,
  onSelectPart,
  getCountLabel,
  formatBytes,
}) => {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const duckRef = useRef<HTMLDivElement>(null);
  const duckAnimRef = useRef<AnimationItem | null>(null);
  const hoveredIdxRef = useRef<number>(-1);
  const activeIdxRef = useRef<number>(-1);
  const [hoveredIdx, setHoveredIdx] = useState<number>(-1);
  const iconImagesRef = useRef<Record<string, HTMLImageElement>>({});

  const partsRef = useRef(parts);
  partsRef.current = parts;

  const stateRef = useRef<{
    fromGeo: SliceGeometry[];
    toGeo: SliceGeometry[];
    percents: number[];
    showPercents: boolean[];
    percentAlphas: number[];
    percentStarts: number[];
    morphStart: number;
    appeared: boolean;
    appearStart: number;
    isComplete: boolean;
    completeFrom: number;
    completeTo: number;
    completeStart: number;
    selectVals: number[];
    selectTargets: number[];
    selectStarts: number[];
    particlesStart: number;
    completeStars: CompleteStar[];
    lastSummarySig: string;
  }>({
    fromGeo: parts.map(() => ({ centerDeg: 0, halfDeg: 0 })),
    toGeo: parts.map(() => ({ centerDeg: 0, halfDeg: 0 })),
    percents: parts.map(() => 0),
    showPercents: parts.map(() => false),
    percentAlphas: parts.map(() => 0),
    percentStarts: parts.map(() => 0),
    morphStart: 0,
    appeared: false,
    appearStart: 0,
    isComplete: false,
    completeFrom: 0,
    completeTo: 0,
    completeStart: 0,
    selectVals: parts.map(() => 0),
    selectTargets: parts.map(() => 0),
    selectStarts: parts.map(() => 0),
    particlesStart: performance.now(),
    completeStars: Array.from({ length: 18 }).map((_, idx) => ({
      angle: (idx * 360) / 18 + (idx % 3) * 7,
      baseRadius: CHART_OUTER + 6 + (idx % 4) * 5,
      speed: 0.28 + (idx % 5) * 0.08,
      phase: idx * 0.73,
      size: idx % 3 === 0 ? 5.5 : idx % 3 === 1 ? 4 : 3,
      points: idx % 2 === 0 ? 4 : 5,
    })),
    lastSummarySig: '',
  });

  useEffect(() => {
    parts.forEach((p) => {
      if (!iconImagesRef.current[p.iconUrl]) {
        const img = new Image();
        img.src = p.iconUrl;
        iconImagesRef.current[p.iconUrl] = img;
      }
    });
  }, [parts]);

  useEffect(() => {
    const idx = activePartId ? parts.findIndex((p) => p.id === activePartId) : -1;
    activeIdxRef.current = idx;
  }, [activePartId, parts]);

  useEffect(() => {
    const now = performance.now();
    const st = stateRef.current;
    const sig = parts.map((p) => `${p.id}:${p.size}`).join('|') + `|loaded:${isLoaded}|total:${totalSize}`;
    const complete = isLoaded && totalSize <= 0;

    if (st.isComplete !== complete) {
      const elapsed = st.completeStart ? Math.min(1, (now - st.completeStart) / COMPLETE_DURATION_MS) : 1;
      const curComplete = st.completeFrom + (st.completeTo - st.completeFrom) * easeOutQuint(elapsed);
      st.isComplete = complete;
      st.completeFrom = st.appeared ? curComplete : complete ? 1 : 0;
      st.completeTo = complete ? 1 : 0;
      st.completeStart = now;
    }

    if (st.lastSummarySig === sig) return;
    st.lastSummarySig = sig;

    const morphT = st.morphStart ? Math.min(1, (now - st.morphStart) / MORPH_DURATION_MS) : 1;
    const morphE = easeOutQuint(morphT);
    const currentShown: SliceGeometry[] = st.toGeo.map((to, i) => {
      const from = st.fromGeo[i] || { centerDeg: 0, halfDeg: 0 };
      return {
        centerDeg: from.centerDeg + (to.centerDeg - from.centerDeg) * morphE,
        halfDeg: from.halfDeg + (to.halfDeg - from.halfDeg) * morphE,
      };
    });

    const computed = computeTargetGeometries(parts);
    st.fromGeo = currentShown.length === parts.length ? currentShown : parts.map(() => ({ centerDeg: 0, halfDeg: 0 }));
    st.toGeo = computed.geometries;
    st.percents = computed.percents;
    st.showPercents = computed.showPercents;
    st.morphStart = now;

    for (let i = 0; i < parts.length; i++) {
      const targetA = computed.showPercents[i] ? 1 : 0;
      if (st.percentAlphas[i] !== targetA) {
        st.percentStarts[i] = now;
        st.percentAlphas[i] = targetA;
      }
    }

    if (!st.appeared && isLoaded) {
      st.appeared = true;
      st.appearStart = now;
    }
  }, [parts, totalSize, isLoaded]);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    let rafId = 0;

    const renderFrame = (now: number) => {
      const dpr = Math.min(2, window.devicePixelRatio || 1);
      const targetPx = Math.round(CHART_BOX_SIZE * dpr);
      if (canvas.width !== targetPx || canvas.height !== targetPx) {
        canvas.width = targetPx;
        canvas.height = targetPx;
      }

      ctx.save();
      ctx.scale(dpr, dpr);
      ctx.clearRect(0, 0, CHART_BOX_SIZE, CHART_BOX_SIZE);

      const st = stateRef.current;
      const currentParts = partsRef.current;
      const cx = CHART_BOX_SIZE / 2;
      const cy = CHART_BOX_SIZE / 2;

      const appearProgress = st.appeared
        ? easeOutQuint(Math.min(1, (now - st.appearStart) / APPEAR_DURATION_MS))
        : 0;
      const completeProgress = st.completeStart
        ? st.completeFrom +
          (st.completeTo - st.completeFrom) * easeOutQuint(Math.min(1, (now - st.completeStart) / COMPLETE_DURATION_MS))
        : st.completeTo;

      const appear = totalSize <= 0 && !st.appeared ? 1 : appearProgress;
      const segmentAppear = appear * (1 - completeProgress);
      const thickness = CHART_THIN + (CHART_THICKNESS - CHART_THIN) * segmentAppear;
      const midRadius = CHART_OUTER - thickness / 2;
      const rotationDeg = (1 - appear) * -120;

      const morphT = st.morphStart ? easeOutQuint(Math.min(1, (now - st.morphStart) / MORPH_DURATION_MS)) : 1;
      const shownGeo: SliceGeometry[] = st.toGeo.map((to, i) => {
        const from = st.fromGeo[i] || { centerDeg: 0, halfDeg: 0 };
        return {
          centerDeg: from.centerDeg + (to.centerDeg - from.centerDeg) * morphT,
          halfDeg: from.halfDeg + (to.halfDeg - from.halfDeg) * morphT,
        };
      });

      const isLight = document.documentElement.classList.contains('theme-light');
      const trackColor = isLight ? 'rgba(0, 0, 0, 0.08)' : 'rgba(255, 255, 255, 0.08)';

      if (totalSize <= 0 || segmentAppear < 0.995) {
        ctx.globalAlpha = Math.max(0.05, appear) * (totalSize > 0 ? 1 - segmentAppear : 1);
        ctx.beginPath();
        ctx.arc(cx, cy, midRadius, 0, Math.PI * 2);
        ctx.strokeStyle = trackColor;
        ctx.lineWidth = thickness;
        ctx.stroke();
      }

      const selectedIdx = hoveredIdxRef.current >= 0 ? hoveredIdxRef.current : activeIdxRef.current;
      for (let i = 0; i < currentParts.length; i++) {
        const wanted = selectedIdx === i && segmentAppear > 0.05 ? 1 : 0;
        if (st.selectTargets[i] !== wanted) {
          const prevEl = st.selectStarts[i]
            ? Math.min(1, (now - st.selectStarts[i]) / SELECT_DURATION_MS)
            : 1;
          const prevVal = st.selectVals[i] + (st.selectTargets[i] - st.selectVals[i]) * easeOutCubic(prevEl);
          st.selectVals[i] = prevVal;
          st.selectTargets[i] = wanted;
          st.selectStarts[i] = now;
        }
      }

      if (segmentAppear > 0.005) {
        const pTime = (now - st.particlesStart) / 10000;

        for (let i = 0; i < currentParts.length; i++) {
          const geo = shownGeo[i];
          if (!geo || geo.halfDeg <= 0.15) continue;

          const selElapsed = st.selectStarts[i]
            ? Math.min(1, (now - st.selectStarts[i]) / SELECT_DURATION_MS)
            : 1;
          const selVal = st.selectVals[i] + (st.selectTargets[i] - st.selectVals[i]) * easeOutCubic(selElapsed);
          const grow = selVal * CHART_SELECT_GROW;

          const segThickness = thickness + grow;
          const segMid = midRadius + grow / 2;
          const segOuter = CHART_OUTER + grow;
          const segInner = segOuter - segThickness;

          const fromDeg = geo.centerDeg - geo.halfDeg + rotationDeg;
          const toDeg = geo.centerDeg + geo.halfDeg + rotationDeg;
          const startRad = ((fromDeg - 90) * Math.PI) / 180;
          const endRad = ((toDeg - 90) * Math.PI) / 180;

          const baseColor = currentParts[i].color;
          const grad = ctx.createRadialGradient(cx, cy, Math.max(1, segInner), cx, cy, segOuter);
          grad.addColorStop(0, mixWithWhite(baseColor, 0.28));
          grad.addColorStop(1, baseColor);

          ctx.globalAlpha = segmentAppear;
          ctx.beginPath();
          ctx.arc(cx, cy, segMid, startRad, endRad);
          ctx.strokeStyle = grad;
          ctx.lineWidth = segThickness;
          ctx.lineCap = 'butt';
          ctx.stroke();

          const iconImg = iconImagesRef.current[currentParts[i].iconUrl];
          if (iconImg && iconImg.complete && iconImg.naturalWidth > 0) {
            ctx.save();
            ctx.beginPath();
            ctx.arc(cx, cy, segOuter, startRad, endRad);
            ctx.arc(cx, cy, segInner, endRad, startRad, true);
            ctx.closePath();
            ctx.clip();

            const step = 8.5;
            const fromStep = Math.floor(fromDeg / step);
            const toStep = Math.ceil(toDeg / step);
            const rFrom = segInner - 14;
            const rTo = segOuter + 14;

            for (let k = fromStep; k <= toStep; k++) {
              const angle = k * step;
              const speedMul = 1 + (Math.sin(angle * 2000) + 1) * 0.25;
              const t = (((pTime + 100) * speedMul) % 1 + 1) % 1;
              const radius = rFrom + (rTo - rFrom) * t;
              const pt = radialPoint(cx, cy, radius, angle);
              const dist = Math.hypot(pt.x - cx, pt.y - cy);
              const centerFade = Math.min(dist / 64, 1);
              const pAlpha = Math.max(
                0,
                Math.min(
                  1,
                  0.42 *
                    segmentAppear *
                    (-1.75 * Math.abs(t - 0.5) + 1) *
                    (0.25 * (Math.sin(t * Math.PI) - 1) + 1) *
                    centerFade
                )
              );
              if (pAlpha <= 0.01) continue;
              const pScale =
                0.78 *
                (0.25 * (Math.sin(t * Math.PI) - 1) + 1) *
                (0.8 + (Math.sin(angle) + 1) * 0.25);
              const side = 15 * pScale;
              ctx.globalAlpha = pAlpha;
              ctx.drawImage(iconImg, pt.x - side / 2, pt.y - side / 2, side, side);
            }

            ctx.restore();
          }
        }

        ctx.font = '700 13px Inter, -apple-system, BlinkMacSystemFont, sans-serif';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        for (let i = 0; i < currentParts.length; i++) {
          const geo = shownGeo[i];
          if (!geo || geo.halfDeg <= 0.15 || !st.showPercents[i]) continue;
          const pct = st.percents[i];
          if (pct <= 0) continue;

          const pElapsed = st.percentStarts[i]
            ? Math.min(1, (now - st.percentStarts[i]) / 200)
            : 1;
          const pAlpha = st.showPercents[i] ? easeOutCubic(pElapsed) : 1 - easeOutCubic(pElapsed);
          if (pAlpha <= 0.01) continue;

          const selElapsed = st.selectStarts[i]
            ? Math.min(1, (now - st.selectStarts[i]) / SELECT_DURATION_MS)
            : 1;
          const selVal = st.selectVals[i] + (st.selectTargets[i] - st.selectVals[i]) * easeOutCubic(selElapsed);
          const pt = radialPoint(cx, cy, midRadius + (selVal * CHART_SELECT_GROW) / 2, geo.centerDeg + rotationDeg);

          ctx.save();
          ctx.translate(pt.x, pt.y);
          const labelScale = 1 + selVal * 0.1;
          ctx.scale(labelScale, labelScale);
          ctx.globalAlpha = segmentAppear * pAlpha;
          ctx.shadowColor = 'rgba(0, 0, 0, 0.45)';
          ctx.shadowBlur = 4;
          ctx.fillStyle = '#FFFFFF';
          ctx.fillText(`${pct}%`, 0, 0);
          ctx.restore();
        }
      }

      if (completeProgress > 0.005) {
        const ringGrad = ctx.createLinearGradient(cx, cy - CHART_OUTER, cx, cy + CHART_OUTER);
        ringGrad.addColorStop(0, '#6ed556');
        ringGrad.addColorStop(1, '#41ba71');

        ctx.globalAlpha = completeProgress;
        ctx.beginPath();
        ctx.arc(cx, cy, midRadius, 0, Math.PI * 2);
        ctx.strokeStyle = ringGrad;
        ctx.lineWidth = thickness;
        ctx.stroke();

        const boxLeft = cx - CHART_OUTER;
        const boxTop = cy - CHART_OUTER;
        const diameter = CHART_OUTER * 2;
        ctx.beginPath();
        ctx.moveTo(boxLeft + diameter * 0.348, boxTop + diameter * 0.538);
        ctx.lineTo(boxLeft + diameter * 0.447, boxTop + diameter * 0.636);
        ctx.lineTo(boxLeft + diameter * 0.678, boxTop + diameter * 0.402);
        ctx.strokeStyle = ringGrad;
        ctx.lineWidth = CHART_THIN * 0.92;
        ctx.lineCap = 'round';
        ctx.lineJoin = 'round';
        ctx.stroke();

        const tSec = now / 1000;
        for (const star of st.completeStars) {
          const cycle = ((tSec * star.speed + star.phase) % 1 + 1) % 1;
          const driftR = star.baseRadius + cycle * 22;
          const pt = radialPoint(cx, cy, driftR, star.angle + Math.sin(tSec + star.phase) * 6);
          const alpha = completeProgress * Math.sin(cycle * Math.PI) * 0.78;
          if (alpha <= 0.02) continue;
          ctx.globalAlpha = alpha;
          ctx.fillStyle = cycle > 0.5 ? '#6ed556' : '#41ba71';
          drawStarPath(ctx, pt.x, pt.y, star.size * (0.65 + 0.5 * Math.sin(cycle * Math.PI)), star.points);
          ctx.fill();
        }
      }

      ctx.restore();
      rafId = requestAnimationFrame(renderFrame);
    };

    rafId = requestAnimationFrame(renderFrame);
    return () => cancelAnimationFrame(rafId);
  }, [totalSize]);

  const hitTestSlice = (clientX: number, clientY: number): number => {
    const canvas = canvasRef.current;
    if (!canvas || totalSize <= 0) return -1;
    const rect = canvas.getBoundingClientRect();
    const x = clientX - rect.left - CHART_BOX_SIZE / 2;
    const y = clientY - rect.top - CHART_BOX_SIZE / 2;
    const dist = Math.hypot(x, y);
    const inner = CHART_OUTER - CHART_THICKNESS - 4;
    const outer = CHART_OUTER + CHART_SELECT_GROW + 6;
    if (dist < inner || dist > outer) return -1;

    let deg = (Math.atan2(y, x) * 180) / Math.PI + 90;
    if (deg < 0) deg += 360;

    const geo = stateRef.current.toGeo;
    for (let i = 0; i < geo.length; i++) {
      if (geo[i].halfDeg <= 0.1) continue;
      let diff = Math.abs(deg - geo[i].centerDeg);
      if (diff > 180) diff = 360 - diff;
      if (diff <= geo[i].halfDeg + 1.5) return i;
    }
    return -1;
  };

  const inspectedIdx = hoveredIdx >= 0 ? hoveredIdx : activePartId ? parts.findIndex((p) => p.id === activePartId) : -1;
  const inspectedPart = inspectedIdx >= 0 ? parts[inspectedIdx] : null;
  const inspectedGeo = inspectedIdx >= 0 ? stateRef.current.toGeo[inspectedIdx] : null;
  const inspectedPct = inspectedIdx >= 0 ? stateRef.current.percents[inspectedIdx] : 0;

  const tooltipPos = (() => {
    if (!inspectedPart || !inspectedGeo || inspectedGeo.halfDeg <= 0 || totalSize <= 0) return null;
    const pt = radialPoint(CHART_BOX_SIZE / 2, CHART_BOX_SIZE / 2, CHART_OUTER + CHART_SELECT_GROW + 10, inspectedGeo.centerDeg);
    const rad = ((inspectedGeo.centerDeg - 90) * Math.PI) / 180;
    const cos = Math.cos(rad);
    const sin = Math.sin(rad);
    let placement: 'right' | 'left' | 'top' | 'bottom' = 'top';
    if (Math.abs(cos) >= Math.abs(sin)) {
      placement = cos >= 0 ? 'right' : 'left';
    } else {
      placement = sin >= 0 ? 'bottom' : 'top';
    }
    return { x: pt.x, y: pt.y, placement };
  })();

  useEffect(() => {
    if (!isClearing) {
      if (duckAnimRef.current) {
        try {
          duckAnimRef.current.stop();
          duckAnimRef.current.destroy();
        } catch {}
        duckAnimRef.current = null;
      }
      return;
    }

    let mounted = true;
    loadAnimatedEmoji(CLEANING_DUCK_TGS_URL)
      .then((raw) => {
        if (!mounted || !raw || !duckRef.current) return;
        if (duckAnimRef.current) {
          try {
            duckAnimRef.current.stop();
            duckAnimRef.current.destroy();
          } catch {}
          duckAnimRef.current = null;
        }
        duckRef.current.innerHTML = '';
        const dpr = typeof window !== 'undefined' ? Math.min(2, window.devicePixelRatio || 1) : 1;
        const anim = lottie.loadAnimation({
          container: duckRef.current,
          renderer: 'canvas',
          loop: true,
          autoplay: true,
          animationData: cloneDuckJson(raw),
          rendererSettings: {
            preserveAspectRatio: 'xMidYMid meet',
            clearCanvas: true,
            progressiveLoad: false,
            dpr,
          } as any,
        });
        anim.setSubframe(false);
        anim.addEventListener('DOMLoaded', () => {
          try {
            anim.resize();
          } catch {}
        });
        try {
          anim.resize();
        } catch {}
        duckAnimRef.current = anim;
      })
      .catch(() => {});

    return () => {
      mounted = false;
      if (duckAnimRef.current) {
        try {
          duckAnimRef.current.stop();
          duckAnimRef.current.destroy();
        } catch {}
        duckAnimRef.current = null;
      }
    };
  }, [isClearing]);

  return (
    <div
      style={{
        position: 'relative',
        width: CHART_BOX_SIZE,
        height: CHART_BOX_SIZE,
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
      }}
    >
      <canvas
        ref={canvasRef}
        style={{
          width: CHART_BOX_SIZE,
          height: CHART_BOX_SIZE,
          cursor: !isClearing && hoveredIdx >= 0 ? 'pointer' : 'default',
          display: 'block',
          opacity: isClearing ? 0 : 1,
          transition: 'opacity 180ms ease',
          pointerEvents: isClearing ? 'none' : 'auto',
        }}
        onMouseMove={(e) => {
          if (isClearing) return;
          const hit = hitTestSlice(e.clientX, e.clientY);
          if (hit !== hoveredIdxRef.current) {
            hoveredIdxRef.current = hit;
            setHoveredIdx(hit);
          }
        }}
        onMouseLeave={() => {
          hoveredIdxRef.current = -1;
          setHoveredIdx(-1);
        }}
        onClick={(e) => {
          if (isClearing) return;
          e.stopPropagation();
          const hit = hitTestSlice(e.clientX, e.clientY);
          if (hit >= 0) {
            const clickedId = parts[hit]?.id || null;
            onSelectPart(activePartId === clickedId ? null : clickedId);
          } else {
            onSelectPart(null);
          }
        }}
      />

      <div
        ref={duckRef}
        style={{
          position: 'absolute',
          width: 156,
          height: 156,
          opacity: isClearing ? 1 : 0,
          transform: isClearing ? 'scale(1)' : 'scale(0.88)',
          transition: 'opacity 180ms ease, transform 200ms cubic-bezier(0.2, 0, 0, 1)',
          pointerEvents: 'none',
        }}
      />

      {!isClearing && totalSize > 0 && (
        <div
          style={{
            position: 'absolute',
            inset: 0,
            display: 'flex',
            flexDirection: 'column',
            alignItems: 'center',
            justifyContent: 'center',
            pointerEvents: 'none',
          }}
        >
          <span
            style={{
              fontSize: 30,
              fontWeight: 800,
              color: 'var(--text-heading, var(--md-on-surface))',
              lineHeight: 1,
              letterSpacing: '-0.02em',
            }}
          >
            {centerValue}
          </span>
          <span
            style={{
              fontSize: 12.5,
              fontWeight: 600,
              color: 'var(--text-dim, var(--md-on-surface-var))',
              marginTop: 3,
              letterSpacing: '0.04em',
            }}
          >
            {centerUnit}
          </span>
        </div>
      )}

      <AnimatePresence>
        {!isClearing && inspectedPart && tooltipPos && totalSize > 0 && (
          <motion.div
            key={inspectedPart.id}
            initial={{ opacity: 0, scale: 0.92 }}
            animate={{ opacity: 1, scale: 1 }}
            exit={{ opacity: 0, scale: 0.92 }}
            transition={{ duration: 0.14 }}
            style={{
              position: 'absolute',
              left: tooltipPos.x,
              top: tooltipPos.y,
              transform:
                tooltipPos.placement === 'right'
                  ? 'translate(0, -50%)'
                  : tooltipPos.placement === 'left'
                  ? 'translate(-100%, -50%)'
                  : tooltipPos.placement === 'bottom'
                  ? 'translate(-50%, 0)'
                  : 'translate(-50%, -100%)',
              zIndex: 40,
              backgroundColor: 'var(--tg-menu-bg, rgba(30, 30, 32, 0.88))',
              backdropFilter: 'var(--tg-menu-backdrop-filter, blur(24px))',
              WebkitBackdropFilter: 'var(--tg-menu-backdrop-filter, blur(24px))',
              boxShadow: 'var(--tg-menu-shadow, 0 8px 24px rgba(0, 0, 0, 0.35))',
              borderRadius: 10,
              padding: '6px 10px',
              whiteSpace: 'nowrap',
              pointerEvents: 'none',
              textAlign: 'center',
            }}
          >
            <div style={{ fontSize: 11.5, fontWeight: 700, color: 'var(--text-main, #ffffff)', lineHeight: '15px' }}>
              {getCountLabel(inspectedPart.id, inspectedPart.count)}
            </div>
            <div style={{ fontSize: 10.5, fontWeight: 500, color: 'var(--text-dim, rgba(255, 255, 255, 0.72))', lineHeight: '14px' }}>
              {formatBytes(inspectedPart.size)} · {inspectedPct}%
            </div>
          </motion.div>
        )}
      </AnimatePresence>

      {!isClearing && isLoaded && totalSize <= 0 && (
        <span
          aria-hidden="true"
          style={{
            position: 'absolute',
            bottom: -10,
            fontSize: 12,
            fontWeight: 600,
            color: '#41ba71',
            pointerEvents: 'none',
          }}
        >
          {emptyLabel}
        </span>
      )}
    </div>
  );
};
