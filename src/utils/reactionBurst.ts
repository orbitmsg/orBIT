import lottie, { AnimationItem } from 'lottie-web';
import bezierEasing, { EasingFn } from './bezierEasing';
import { resolveStaticEmojiSource } from '../components/chat/AnimatedEmoji';
import { getBakedSprite, getCachedWebp } from '../services/tgsSpriteCache';

type Vec3 = [number, number, number];

interface KeyframeBezier {
  x: number | Vec3;
  y: number | Vec3;
}

interface LottieKeyframe {
  i?: KeyframeBezier;
  o?: KeyframeBezier;
  t: number;
  s: Vec3;
}

type LottieTransformProp =
  | { a: 1; k: LottieKeyframe[] }
  | { a: 0; k: Vec3 };

interface GenericLayer {
  nm: string;
  op: number;
  ip: number;
  ks: {
    o?: LottieTransformProp;
    p?: LottieTransformProp;
    a?: LottieTransformProp;
    s?: LottieTransformProp;
  };
}

interface ComputedFrameTransform {
  opacity?: Vec3;
  translation?: Vec3;
  anchor?: Vec3;
  scale?: Vec3;
}

interface ParsedReactionGeneric {
  layersPositions: ComputedFrameTransform[][];
  op: number;
  fr: number;
}

class TransformationComputator {
  private keyframes: LottieKeyframe[];
  private keyframeIndex = 0;
  private keyframe?: LottieKeyframe;
  private nextKeyframe?: LottieKeyframe;
  private beziers: EasingFn | EasingFn[] = (x) => x;

  constructor(transformation: LottieTransformProp) {
    if (transformation.a === 1 && Array.isArray(transformation.k)) {
      this.keyframes = transformation.k;
      this.nextKeyframe = this.keyframes[0];
    } else {
      this.keyframes = [];
    }
  }

  private withProgress(point: number): Vec3 {
    if (!this.keyframe || !this.nextKeyframe) return [0, 0, 0];
    const span = this.nextKeyframe.t - this.keyframe.t || 1;
    let progress = Math.max(0, Math.min(1, (point - this.keyframe.t) / span));
    const isArr = Array.isArray(this.beziers);
    if (!isArr) {
      progress = (this.beziers as EasingFn)(progress);
    }
    const start = this.keyframe.s;
    const end = this.nextKeyframe.s;
    return start.map((val, idx) => {
      const p = isArr ? (this.beziers as EasingFn[])[idx](progress) : progress;
      return val + (end[idx] - val) * p;
    }) as Vec3;
  }

  computeAtPoint(point: number): Vec3 | undefined {
    if (!this.nextKeyframe) {
      return this.keyframe?.s;
    }
    while (this.nextKeyframe && point >= this.nextKeyframe.t) {
      this.keyframe = this.nextKeyframe;
      this.nextKeyframe = this.keyframes[++this.keyframeIndex];
      if (this.keyframe.o && this.keyframe.i) {
        const ox = this.keyframe.o.x;
        const oy = this.keyframe.o.y;
        const ix = this.keyframe.i.x;
        const iy = this.keyframe.i.y;
        if (!Array.isArray(ox)) {
          this.beziers = bezierEasing(ox as number, oy as number, ix as number, iy as number);
        } else {
          const oxArr = ox as Vec3;
          const oyArr = oy as Vec3;
          const ixArr = ix as Vec3;
          const iyArr = iy as Vec3;
          if (new Set(oxArr).size === 1 && new Set(oyArr).size === 1) {
            this.beziers = bezierEasing(oxArr[0], oyArr[0], ixArr[0], iyArr[0]);
          } else {
            this.beziers = oxArr.map((_, idx) => bezierEasing(oxArr[idx], oyArr[idx], ixArr[idx], iyArr[idx]));
          }
        }
      } else {
        this.beziers = (v) => v;
      }
    }
    if (!this.nextKeyframe) {
      return this.keyframe?.s;
    }
    if (this.keyframe) {
      return this.withProgress(point);
    }
    return this.nextKeyframe.s;
  }
}

function computeLayerTransforms(layer: GenericLayer): ComputedFrameTransform[] {
  const op = Math.ceil(layer.op || 91);
  const res: ComputedFrameTransform[] = new Array(op);
  const oComp = layer.ks.o && layer.ks.o.a === 1 ? new TransformationComputator(layer.ks.o) : null;
  const pComp = layer.ks.p && layer.ks.p.a === 1 ? new TransformationComputator(layer.ks.p) : null;
  const sComp = layer.ks.s && layer.ks.s.a === 1 ? new TransformationComputator(layer.ks.s) : null;
  const staticAnchor = layer.ks.a?.k as Vec3 | undefined;
  const staticScale = layer.ks.s && layer.ks.s.a === 0 ? (layer.ks.s.k as Vec3) : undefined;
  const staticOpacity = layer.ks.o && layer.ks.o.a === 0 ? (layer.ks.o.k as Vec3) : undefined;

  for (let point = 0; point < op; ++point) {
    if (point < layer.ip) continue;
    const prev = res[point - 1] || {};
    const t = pComp?.computeAtPoint(point) || prev.translation;
    const s = sComp?.computeAtPoint(point) || staticScale || prev.scale;
    const o = oComp?.computeAtPoint(point) || staticOpacity || prev.opacity;
    if (t || s || o) {
      res[point] = {
        translation: t,
        anchor: staticAnchor || prev.anchor,
        scale: s,
        opacity: o,
      };
    }
  }
  return res;
}

const effectJsonCache = new Map<string, any>();
const effectJsonPending = new Map<string, Promise<any>>();
let parsedGenericPromise: Promise<ParsedReactionGeneric | null> | null = null;

async function fetchEffectJson(assetName: string): Promise<any | null> {
  if (effectJsonCache.has(assetName)) return effectJsonCache.get(assetName);
  const pending = effectJsonPending.get(assetName);
  if (pending) return pending;

  const url = new URL(`./assets/tgs/${assetName}.json`, window.location.href).href;
  const p = (async () => {
    try {
      const res = await fetch(url);
      if (res && (res.ok || res.status === 0)) {
        const data = await res.json();
        effectJsonCache.set(assetName, data);
        return data;
      }
    } catch {}
    try {
      const text = await new Promise<string>((resolve, reject) => {
        const xhr = new XMLHttpRequest();
        xhr.open('GET', url, true);
        xhr.onload = () => {
          if ((xhr.status === 200 || xhr.status === 0) && xhr.responseText) {
            resolve(xhr.responseText);
          } else {
            reject(new Error('XHR error'));
          }
        };
        xhr.onerror = () => reject(new Error('XHR error'));
        xhr.send();
      });
      const data = JSON.parse(text);
      effectJsonCache.set(assetName, data);
      return data;
    } catch {}
    return null;
  })().finally(() => {
    effectJsonPending.delete(assetName);
  });

  effectJsonPending.set(assetName, p);
  return p;
}

function getParsedReactionGeneric(): Promise<ParsedReactionGeneric | null> {
  if (parsedGenericPromise) return parsedGenericPromise;
  parsedGenericPromise = fetchEffectJson('ReactionGeneric').then((data) => {
    if (!data || !Array.isArray(data.layers)) return null;
    const placeholders = (data.layers as GenericLayer[]).filter((l) => l.nm && l.nm.startsWith('placeholder_'));
    const layersPositions = placeholders.map((layer) => computeLayerTransforms(layer));
    return {
      layersPositions,
      op: Number(data.op) || 91,
      fr: Number(data.fr) || 60,
    };
  });
  return parsedGenericPromise;
}

export function prewarmReactionEffects(): void {
  getParsedReactionGeneric().catch(() => {});
  fetchEffectJson('StarReactionEffect2').catch(() => {});
}

function createEmojiBitmapCanvas(emoji: string, staticSrc: string | undefined, px: number): HTMLCanvasElement {
  const c = document.createElement('canvas');
  c.width = px;
  c.height = px;
  const ctx = c.getContext('2d');
  if (!ctx) return c;

  if (staticSrc) {
    const tgsUrl = staticSrc.replace('/stickers/RestrictedEmoji_static/', '/stickers/RestrictedEmoji_tgs/').replace(/\.webp$/, '.tgs');
    const sprite = getBakedSprite(tgsUrl);
    if (sprite && sprite.frameCount > 0) {
      ctx.drawImage(sprite.image, 0, 0, sprite.cellPx, sprite.cellPx, 0, 0, px, px);
      return c;
    }
    const cachedImg = getCachedWebp(staticSrc, undefined, false);
    if (cachedImg && cachedImg.complete && cachedImg.naturalWidth > 0) {
      ctx.drawImage(cachedImg, 0, 0, px, px);
      return c;
    }
  }

  ctx.font = `${Math.round(px * 0.8)}px "Apple Color Emoji", "Segoe UI Emoji", "Noto Color Emoji", "Twemoji Mozilla", sans-serif`;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(emoji, px / 2, px / 2);
  return c;
}

function resolveEffectAssetForEmoji(emoji: string): { lottieName: string; lottieSizeRatio: number } {
  const party = new Set(['🎉', '🥳', '🎊', '🍾', '🎂', '🏆', '💯', '🎈']);
  const hearts = new Set(['❤️', '♥️', '🥰', '😍', '😘', '💘', '💋', '❤️‍🔥', '💖', '💗', '💓', '💕', '💔']);
  const stripped = emoji.replace(/[\uFE0E\uFE0F]/g, '');
  if (party.has(emoji) || party.has(stripped)) {
    return { lottieName: 'Congratulations', lottieSizeRatio: 1.0 };
  }
  if (hearts.has(emoji) || hearts.has(stripped)) {
    return { lottieName: 'StarReactionEffect3', lottieSizeRatio: 0.78 };
  }
  return { lottieName: 'StarReactionEffect1', lottieSizeRatio: 0.72 };
}

function spawnLottieEffectOverlay(
  host: HTMLElement,
  assetName: string,
  sizePx: number
): Promise<void> {
  return fetchEffectJson(assetName).then((data) => {
    if (!data || !host.isConnected) return;
    const wrap = document.createElement('div');
    wrap.style.position = 'absolute';
    wrap.style.left = '50%';
    wrap.style.top = '50%';
    wrap.style.width = `${sizePx}px`;
    wrap.style.height = `${sizePx}px`;
    wrap.style.transform = 'translate(-50%, -50%)';
    wrap.style.pointerEvents = 'none';
    host.appendChild(wrap);

    let anim: AnimationItem | null = null;
    try {
      anim = lottie.loadAnimation({
        container: wrap,
        renderer: 'canvas',
        loop: false,
        autoplay: true,
        animationData: data,
        rendererSettings: {
          preserveAspectRatio: 'xMidYMid meet',
          clearCanvas: true,
          progressiveLoad: false,
        },
      });
      anim.setSubframe(true);
    } catch {
      wrap.remove();
      return;
    }

    let cleaned = false;
    const cleanup = () => {
      if (cleaned) return;
      cleaned = true;
      if (anim) {
        try {
          anim.stop();
          anim.destroy();
        } catch {}
        anim = null;
      }
      wrap.remove();
    };

    anim.addEventListener('complete', cleanup);
    setTimeout(cleanup, 3200);
  });
}

function playGenericEffectCanvas(
  host: HTMLElement,
  emoji: string,
  canvasSize: number,
  copyBaseSize: number,
  reflectX: boolean
): void {
  const staticSrc = resolveStaticEmojiSource(undefined, undefined, undefined, emoji);
  const dpr = Math.min(window.devicePixelRatio || 1, 2);
  let sourceCanvas = createEmojiBitmapCanvas(emoji, staticSrc, Math.round(copyBaseSize * dpr * 1.4));

  if (staticSrc) {
    getCachedWebp(staticSrc, () => {
      const loaded = getCachedWebp(staticSrc, undefined, false);
      if (loaded && loaded.complete && loaded.naturalWidth > 0) {
        const sCtx = sourceCanvas.getContext('2d');
        if (sCtx) {
          sCtx.clearRect(0, 0, sourceCanvas.width, sourceCanvas.height);
          sCtx.drawImage(loaded, 0, 0, sourceCanvas.width, sourceCanvas.height);
        }
      }
    }, true);
  }

  getParsedReactionGeneric().then((parsed) => {
    if (!parsed || !host.isConnected) return;

    const canvas = document.createElement('canvas');
    const pxSize = Math.round(canvasSize * dpr);
    canvas.width = pxSize;
    canvas.height = pxSize;
    canvas.style.position = 'absolute';
    canvas.style.inset = '0';
    canvas.style.width = `${canvasSize}px`;
    canvas.style.height = `${canvasSize}px`;
    canvas.style.pointerEvents = 'none';
    if (reflectX) {
      canvas.style.transform = 'scaleX(-1)';
    }
    host.appendChild(canvas);

    const ctx = canvas.getContext('2d');
    if (!ctx) {
      canvas.remove();
      return;
    }
    ctx.imageSmoothingEnabled = true;
    ctx.imageSmoothingQuality = 'high';

    const scaleFactor = pxSize / 512;
    const baseDraw = copyBaseSize * dpr;
    const startTime = performance.now();
    const durationMs = (parsed.op / parsed.fr) * 1000;
    let rafId: number | null = null;

    const renderStep = (now: number) => {
      if (!host.isConnected || !canvas.isConnected) {
        canvas.remove();
        return;
      }
      const elapsed = now - startTime;
      const frameNo = Math.min(parsed.op - 1, Math.floor((elapsed / 1000) * parsed.fr));
      ctx.clearRect(0, 0, pxSize, pxSize);

      for (let i = 0; i < parsed.layersPositions.length; i++) {
        const frames = parsed.layersPositions[i];
        const tr = frames[frameNo];
        if (!tr || !tr.translation) continue;

        let saved = false;
        let scaledW = baseDraw;
        let scaledH = baseDraw;
        let flippedX = false;
        let flippedY = false;

        if (tr.scale) {
          const [sx, sy] = tr.scale;
          scaledW *= (sx * 4) / 100;
          scaledH *= (sy * 4) / 100;
          flippedX = sx < 0;
          flippedY = sy < 0;
        }

        const anchor = tr.anchor || [256, 256, 0];
        let x = (tr.translation[0] + anchor[0]) * scaleFactor - Math.abs(scaledW) / 2;
        let y = (tr.translation[1] + anchor[1]) * scaleFactor - Math.abs(scaledH) / 2;

        if (flippedX || flippedY) {
          saved = true;
          ctx.save();
          ctx.scale(flippedX ? -1 : 1, flippedY ? -1 : 1);
          if (flippedX) x = -x;
          if (flippedY) y = -y;
        }

        if (tr.opacity) {
          if (!saved) {
            saved = true;
            ctx.save();
          }
          ctx.globalAlpha = Math.max(0, Math.min(1, tr.opacity[0] / 100));
        }

        ctx.drawImage(sourceCanvas, x, y, scaledW, scaledH);

        if (saved) {
          ctx.restore();
        }
      }

      if (elapsed < durationMs) {
        rafId = requestAnimationFrame(renderStep);
      } else {
        canvas.remove();
      }
    };

    rafId = requestAnimationFrame(renderStep);
    setTimeout(() => {
      if (rafId !== null) cancelAnimationFrame(rafId);
      canvas.remove();
    }, durationMs + 400);
  });
}

function getOrCreateOverlayRoot(): HTMLElement {
  const existing = document.getElementById('orbita-tg-effects-root');
  if (existing) return existing;
  const root = document.createElement('div');
  root.id = 'orbita-tg-effects-root';
  root.style.position = 'fixed';
  root.style.inset = '0';
  root.style.pointerEvents = 'none';
  root.style.overflow = 'hidden';
  root.style.zIndex = '999998';
  document.body.appendChild(root);
  return root;
}

export function playReactionBurst(
  emoji: string,
  targetEl?: HTMLElement | null,
  point?: { x: number; y: number },
  isOwn = false
): void {
  if (typeof window === 'undefined' || typeof document === 'undefined') return;

  let cx = point?.x ?? 0;
  let cy = point?.y ?? 0;
  if (targetEl) {
    const rect = targetEl.getBoundingClientRect();
    if (rect.width > 0 && rect.height > 0) {
      cx = rect.left + rect.width / 2;
      cy = rect.top + rect.height / 2;
    }
  }
  if (cx === 0 && cy === 0) {
    cx = window.innerWidth / 2;
    cy = window.innerHeight / 2;
  }

  const effectSize = 240;
  const host = document.createElement('div');
  host.style.position = 'fixed';
  host.style.left = `${Math.round(cx - effectSize / 2)}px`;
  host.style.top = `${Math.round(cy - effectSize / 2)}px`;
  host.style.width = `${effectSize}px`;
  host.style.height = `${effectSize}px`;
  host.style.pointerEvents = 'none';
  getOrCreateOverlayRoot().appendChild(host);

  playGenericEffectCanvas(host, emoji, effectSize, 22, isOwn);
  spawnLottieEffectOverlay(host, 'StarReactionEffect2', 112);

  setTimeout(() => {
    host.remove();
  }, 2200);
}

const activeSingleEmojiHosts = new WeakMap<HTMLElement, number>();

export function playSingleEmojiEffect(
  emoji: string,
  targetEl?: HTMLElement | null,
  isOwn = false
): void {
  if (typeof window === 'undefined' || typeof document === 'undefined' || !targetEl) return;

  const activeCount = activeSingleEmojiHosts.get(targetEl) || 0;
  if (activeCount >= 3) return;
  activeSingleEmojiHosts.set(targetEl, activeCount + 1);

  try {
    targetEl.animate(
      [
        { transform: 'scale(1)' },
        { transform: 'scale(1.16)' },
        { transform: 'scale(0.94)' },
        { transform: 'scale(1)' },
      ],
      { duration: 300, easing: 'cubic-bezier(0.22, 1, 0.36, 1)' }
    );
  } catch {}

  const rect = targetEl.getBoundingClientRect();
  if (rect.width === 0 || rect.height === 0) {
    activeSingleEmojiHosts.set(targetEl, Math.max(0, (activeSingleEmojiHosts.get(targetEl) || 1) - 1));
    return;
  }

  const effectSize = 340;
  const cx = isOwn ? rect.left + rect.width * 0.15 : rect.left + rect.width * 0.85;
  const cy = rect.top + rect.height / 2;

  const host = document.createElement('div');
  host.style.position = 'fixed';
  host.style.left = `${Math.round(cx - effectSize / 2)}px`;
  host.style.top = `${Math.round(cy - effectSize / 2)}px`;
  host.style.width = `${effectSize}px`;
  host.style.height = `${effectSize}px`;
  host.style.pointerEvents = 'none';
  getOrCreateOverlayRoot().appendChild(host);

  const { lottieName, lottieSizeRatio } = resolveEffectAssetForEmoji(emoji);
  playGenericEffectCanvas(host, emoji, effectSize, 32, isOwn);
  spawnLottieEffectOverlay(host, lottieName, Math.round(effectSize * lottieSizeRatio));

  setTimeout(() => {
    host.remove();
    const cur = activeSingleEmojiHosts.get(targetEl) || 0;
    if (cur <= 1) activeSingleEmojiHosts.delete(targetEl);
    else activeSingleEmojiHosts.set(targetEl, cur - 1);
  }, 3300);
}

export function playTelegramReactionFlight(
  emoji: string,
  fromRect?: { left: number; top: number; width: number; height: number } | null,
  targetEl?: HTMLElement | null,
  isOwn = false
): void {
  if (typeof window === 'undefined' || typeof document === 'undefined') return;

  let toRect = { left: window.innerWidth / 2, top: window.innerHeight / 2, width: 28, height: 28 };
  if (targetEl) {
    const r = targetEl.getBoundingClientRect();
    if (r.width > 0 && r.height > 0) {
      toRect = { left: r.left, top: r.top, width: r.width, height: r.height };
    }
  }

  const endX = toRect.left + toRect.width / 2;
  const endY = toRect.top + toRect.height / 2;

  if (!fromRect) {
    playReactionBurst(emoji, targetEl, { x: endX, y: endY }, isOwn);
    return;
  }

  const DURATION = 300;
  const ELEVATION = 30;
  const NEAR = 5;
  const STEPS = 16;
  const HIT_AT = 0.75;

  const fromSize = Math.max(22, Math.min(48, fromRect.width || fromRect.height || 32));
  const toWidth = toRect.width > 0 ? toRect.width : fromSize;
  const toHeight = toRect.height > 0 ? toRect.height : fromSize;

  const flight = document.createElement('div');
  flight.style.position = 'fixed';
  flight.style.left = `${fromRect.left}px`;
  flight.style.top = `${fromRect.top}px`;
  flight.style.width = `${fromSize}px`;
  flight.style.height = `${fromSize}px`;
  flight.style.zIndex = '999999';
  flight.style.pointerEvents = 'none';
  flight.style.userSelect = 'none';

  const path = document.createElement('div');
  path.style.position = 'absolute';
  path.style.inset = '0';
  path.style.transformOrigin = '0 0';

  const staticSrc = resolveStaticEmojiSource(undefined, undefined, undefined, emoji);
  if (staticSrc) {
    const img = document.createElement('img');
    img.src = staticSrc;
    img.alt = emoji;
    img.draggable = false;
    img.style.width = '100%';
    img.style.height = '100%';
    img.style.objectFit = 'contain';
    img.style.pointerEvents = 'none';
    img.style.userSelect = 'none';
    path.appendChild(img);
  } else {
    const span = document.createElement('span');
    span.className = 'emoji-font';
    span.textContent = emoji;
    span.style.width = '100%';
    span.style.height = '100%';
    span.style.display = 'flex';
    span.style.alignItems = 'center';
    span.style.justifyContent = 'center';
    span.style.fontSize = `${fromSize * 0.75}px`;
    span.style.lineHeight = '1';
    path.appendChild(span);
  }

  flight.appendChild(path);
  document.body.appendChild(flight);

  const isBadge = Boolean(
    targetEl &&
    (targetEl.hasAttribute('data-reaction-emoji') ||
      targetEl.classList.contains('reaction-badge') ||
      targetEl.classList.contains('reaction-badge-btn'))
  );

  let prevTargetVisibility = '';
  if (isBadge && targetEl) {
    prevTargetVisibility = targetEl.style.visibility;
    targetEl.style.visibility = 'hidden';
  }

  const scaleX = toWidth / fromSize;
  const scaleY = toHeight / fromSize;

  const startY = fromRect.top + fromSize / 2;
  const endYCenter = toRect.top + toHeight / 2;
  const near = Math.abs(toRect.left - fromRect.left) < NEAR && Math.abs(endYCenter - startY) < NEAR;
  const halfwayY = near ? (startY + endYCenter) / 2 : startY - ELEVATION;
  const b = 4 * (halfwayY - startY) - (endYCenter - startY);
  const a = endYCenter - startY - b;

  const up: Keyframe[] = [];
  for (let i = 0; i <= STEPS; ++i) {
    const offset = i / STEPS;
    const height = fromSize * (1 + (scaleY - 1) * offset);
    const middle = startY + b * offset + a * offset * offset;
    up.push({
      transform: `translate3d(0, ${middle - height / 2 - fromRect.top}px, 0)`,
      offset,
    });
  }

  flight.animate(up, {
    duration: DURATION,
    easing: 'linear',
    fill: 'forwards',
  });

  const across = path.animate(
    [
      { transform: 'translate3d(0, 0, 0) scale(1, 1)' },
      { transform: `translate3d(${toRect.left - fromRect.left}px, 0, 0) scale(${scaleX}, ${scaleY})` },
    ],
    {
      duration: DURATION,
      easing: 'linear',
      fill: 'forwards',
    }
  );

  let hitFired = false;
  const triggerHit = () => {
    if (hitFired) return;
    hitFired = true;
    playReactionBurst(emoji, targetEl, { x: endX, y: endY }, isOwn);
  };

  const hitTimeout = setTimeout(triggerHit, DURATION * HIT_AT);

  across.onfinish = () => {
    clearTimeout(hitTimeout);
    triggerHit();
    if (flight.parentNode) {
      flight.parentNode.removeChild(flight);
    }
    if (isBadge && targetEl) {
      targetEl.style.visibility = prevTargetVisibility;
      try {
        targetEl.animate(
          [
            { transform: 'scale(0.62)' },
            { transform: 'scale(1.18)' },
            { transform: 'scale(0.95)' },
            { transform: 'scale(1.03)' },
            { transform: 'scale(1)' },
          ],
          { duration: 260, easing: 'cubic-bezier(0.18, 0.89, 0.32, 1.28)' }
        );
      } catch {}
    }
  };
}
