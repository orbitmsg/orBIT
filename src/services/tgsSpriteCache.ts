import lottie, { AnimationItem } from 'lottie-web';
import { loadAnimatedEmoji, getPreloadedEmoji } from './animatedEmojiManager';
import { appVisibility } from '../utils/appVisibility';

export const SPRITE_CELL_PX = 44;
const ATLAS_COLS = 12;
const MAX_FALLBACK_FRAMES = 60;
const MAX_SPRITE_ENTRIES = 260;
const MAX_WEBP_ENTRIES = 1200;
const MAX_SILHOUETTE_ENTRIES = 900;
const MAX_CONCURRENT_WEBP = 8;
const MAX_BAKE_QUEUE = 96;
const BAKE_BUDGET_MS = 4.0;
const WORKER_POOL_SIZE = 2;

export interface BakedSprite {
  image: ImageBitmap | HTMLCanvasElement;
  cellPx: number;
  atlasCols: number;
  frameCount: number;
  frameDurationMs: number;
}

const spriteCache = new Map<string, BakedSprite>();
const spriteWaiters = new Map<string, Set<() => void>>();

const bakeQueue: string[] = [];
const bakeQueueSet = new Set<string>();
const activeBakingUrls = new Set<string>();
let isScrollPaused = false;
let scrollResumeTimer: ReturnType<typeof setTimeout> | null = null;
let offscreenHost: HTMLDivElement | null = null;
let fallbackBaking = false;

const webpCache = new Map<string, HTMLImageElement>();
const webpQueue: string[] = [];
const webpQueueSet = new Set<string>();
const webpActiveSet = new Set<string>();
const webpCallbacks = new Map<string, Set<() => void>>();
let activeWebpLoads = 0;

const silhouetteCache = new Map<string, HTMLCanvasElement>();

const tickSubscribers = new Set<(nowMs: number) => void>();
let tickRafId: number | null = null;

function ensureTickLoop(): void {
  if (tickRafId !== null || tickSubscribers.size === 0) return;
  if (typeof document !== 'undefined' && (document.hidden || !appVisibility.getIsVisible())) return;

  const step = (now: number) => {
    if (tickSubscribers.size === 0 || (typeof document !== 'undefined' && (document.hidden || !appVisibility.getIsVisible()))) {
      tickRafId = null;
      return;
    }
    tickSubscribers.forEach((cb) => cb(now));
    tickRafId = requestAnimationFrame(step);
  };
  tickRafId = requestAnimationFrame(step);
}

if (typeof document !== 'undefined') {
  document.addEventListener('visibilitychange', () => {
    if (document.hidden) {
      if (tickRafId !== null) {
        cancelAnimationFrame(tickRafId);
        tickRafId = null;
      }
    } else if (tickSubscribers.size > 0) {
      ensureTickLoop();
    }
  });
  appVisibility.subscribe((visible) => {
    if (!visible) {
      if (tickRafId !== null) {
        cancelAnimationFrame(tickRafId);
        tickRafId = null;
      }
    } else if (tickSubscribers.size > 0) {
      ensureTickLoop();
    }
  });
}

export function subscribeSpriteTick(cb: (nowMs: number) => void): () => void {
  tickSubscribers.add(cb);
  ensureTickLoop();
  return () => {
    tickSubscribers.delete(cb);
    if (tickSubscribers.size === 0 && tickRafId !== null) {
      cancelAnimationFrame(tickRafId);
      tickRafId = null;
    }
  };
}

interface WorkerSlot {
  worker: Worker;
  ready: boolean;
  busy: boolean;
  currentTaskId: number;
  currentUrl: string | null;
}

const workerPool: WorkerSlot[] = [];
let wasmInitPromise: Promise<boolean> | null = null;
let wasmUnavailable = false;
let nextWorkerTaskId = 1;

async function fetchWasmBytes(): Promise<ArrayBuffer> {
  const url = new URL('./wasm/tlottie.wasm', window.location.href).href;
  try {
    const res = await fetch(url);
    if (res && (res.ok || res.status === 0)) {
      const buf = await res.arrayBuffer();
      if (buf.byteLength > 0) return buf;
    }
  } catch {}

  try {
    const buf = await new Promise<ArrayBuffer>((resolve, reject) => {
      const xhr = new XMLHttpRequest();
      xhr.open('GET', url, true);
      xhr.responseType = 'arraybuffer';
      xhr.onload = () => {
        if ((xhr.status === 200 || xhr.status === 0) && xhr.response) {
          resolve(xhr.response as ArrayBuffer);
        } else {
          reject(new Error('XHR failed'));
        }
      };
      xhr.onerror = () => reject(new Error('XHR error'));
      xhr.send();
    });
    if (buf.byteLength > 0) return buf;
  } catch {}

  if (typeof window !== 'undefined' && (window as any).require) {
    try {
      const fs = (window as any).require('fs');
      const path = (window as any).require('path');
      const candidates = [
        path.join(process.cwd(), 'public', 'wasm', 'tlottie.wasm'),
        path.join(process.cwd(), 'dist', 'wasm', 'tlottie.wasm'),
      ];
      for (const p of candidates) {
        if (fs.existsSync(p)) {
          const b = fs.readFileSync(p);
          return b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength);
        }
      }
    } catch {}
  }

  throw new Error('tlottie.wasm not found');
}

function handleWorkerMessage(slot: WorkerSlot, event: MessageEvent): void {
  const msg = event.data;
  if (!msg) return;

  if (msg.type === 'ready') {
    slot.ready = true;
    drainBakeQueue();
    return;
  }

  if (msg.type === 'init_error') {
    slot.ready = false;
    wasmUnavailable = true;
    drainBakeQueue();
    return;
  }

  if (msg.type === 'baked' || msg.type === 'failed') {
    const url = msg.url || slot.currentUrl;
    slot.busy = false;
    slot.currentUrl = null;
    if (url) {
      activeBakingUrls.delete(url);
      if (msg.type === 'baked' && msg.bitmap) {
        setSpriteCache(url, {
          image: msg.bitmap as ImageBitmap,
          cellPx: msg.cellPx || SPRITE_CELL_PX,
          atlasCols: msg.atlasCols || ATLAS_COLS,
          frameCount: msg.frameCount || 1,
          frameDurationMs: msg.frameDurationMs || 16.67,
        });
        notifySpriteWaiters(url);
      }
    }
    drainBakeQueue();
  }
}

function ensureWorkerPool(): Promise<boolean> {
  if (wasmUnavailable || typeof Worker === 'undefined' || typeof OffscreenCanvas === 'undefined') {
    wasmUnavailable = true;
    return Promise.resolve(false);
  }
  if (wasmInitPromise) return wasmInitPromise;

  wasmInitPromise = fetchWasmBytes()
    .then((buf) => WebAssembly.compile(buf))
    .then((compiledModule) => {
      for (let i = 0; i < WORKER_POOL_SIZE; i++) {
        const w = new Worker(new URL('../workers/tlottieSprite.worker.ts', import.meta.url), {
          type: 'module',
        });
        const slot: WorkerSlot = {
          worker: w,
          ready: false,
          busy: false,
          currentTaskId: 0,
          currentUrl: null,
        };
        w.onmessage = (e) => handleWorkerMessage(slot, e);
        w.onerror = () => {
          if (slot.currentUrl) {
            activeBakingUrls.delete(slot.currentUrl);
          }
          slot.busy = false;
          slot.currentUrl = null;
          wasmUnavailable = true;
          drainBakeQueue();
        };
        workerPool.push(slot);
        w.postMessage({ type: 'init', wasmModule: compiledModule });
      }
      return true;
    })
    .catch(() => {
      wasmUnavailable = true;
      return false;
    });

  return wasmInitPromise;
}

function getOffscreenHost(): HTMLDivElement | null {
  if (typeof document === 'undefined' || !document.body) return null;
  if (!offscreenHost) {
    offscreenHost = document.createElement('div');
    offscreenHost.style.position = 'fixed';
    offscreenHost.style.left = '-9999px';
    offscreenHost.style.top = '-9999px';
    offscreenHost.style.width = `${SPRITE_CELL_PX}px`;
    offscreenHost.style.height = `${SPRITE_CELL_PX}px`;
    offscreenHost.style.visibility = 'hidden';
    offscreenHost.style.pointerEvents = 'none';
    offscreenHost.style.overflow = 'hidden';
    document.body.appendChild(offscreenHost);
  }
  return offscreenHost;
}

function setSpriteCache(url: string, sprite: BakedSprite): void {
  if (spriteCache.has(url)) {
    const prev = spriteCache.get(url);
    if (prev && prev.image !== sprite.image && typeof (prev.image as ImageBitmap).close === 'function') {
      try {
        (prev.image as ImageBitmap).close();
      } catch {}
    }
    spriteCache.delete(url);
  } else if (spriteCache.size >= MAX_SPRITE_ENTRIES) {
    const oldestKey = spriteCache.keys().next().value;
    if (oldestKey !== undefined) {
      const evicted = spriteCache.get(oldestKey);
      if (evicted && typeof (evicted.image as ImageBitmap).close === 'function') {
        try {
          (evicted.image as ImageBitmap).close();
        } catch {}
      }
      spriteCache.delete(oldestKey);
    }
  }
  spriteCache.set(url, sprite);
}

export function getBakedSprite(url: string): BakedSprite | null {
  if (!url) return null;
  const hit = spriteCache.get(url);
  if (!hit) return null;
  spriteCache.delete(url);
  spriteCache.set(url, hit);
  return hit;
}

export function pauseSpriteBakingDuringScroll(durationMs = 75): void {
  isScrollPaused = true;
  if (scrollResumeTimer !== null) {
    clearTimeout(scrollResumeTimer);
  }
  scrollResumeTimer = setTimeout(() => {
    scrollResumeTimer = null;
    isScrollPaused = false;
    drainBakeQueue();
  }, durationMs);
}

function notifySpriteWaiters(url: string): void {
  const waiters = spriteWaiters.get(url);
  if (!waiters) return;
  spriteWaiters.delete(url);
  waiters.forEach((cb) => cb());
}

export function requestBakeSprite(url: string, onReady?: () => void, highPriority = false): void {
  if (!url || spriteCache.has(url)) return;
  if (onReady) {
    let set = spriteWaiters.get(url);
    if (!set) {
      set = new Set();
      spriteWaiters.set(url, set);
    }
    set.add(onReady);
  }
  if (activeBakingUrls.has(url)) return;
  if (bakeQueueSet.has(url)) {
    if (highPriority) {
      const idx = bakeQueue.indexOf(url);
      if (idx > 0) {
        bakeQueue.splice(idx, 1);
        bakeQueue.unshift(url);
      }
    }
    return;
  }
  bakeQueueSet.add(url);
  if (highPriority) {
    bakeQueue.unshift(url);
    if (bakeQueue.length > MAX_BAKE_QUEUE) {
      const dropped = bakeQueue.pop();
      if (dropped) {
        bakeQueueSet.delete(dropped);
        spriteWaiters.delete(dropped);
      }
    }
  } else {
    bakeQueue.push(url);
    if (bakeQueue.length > MAX_BAKE_QUEUE) {
      const dropped = bakeQueue.shift();
      if (dropped) {
        bakeQueueSet.delete(dropped);
        spriteWaiters.delete(dropped);
      }
    }
  }
  drainBakeQueue();
}

export function prioritizeVisibleSprites(urls: string[], onReady?: () => void): void {
  for (let i = urls.length - 1; i >= 0; i--) {
    const u = urls[i];
    if (u && !spriteCache.has(u)) {
      requestBakeSprite(u, onReady, true);
    }
  }
}

async function bakeFallbackWithLottieWeb(url: string): Promise<BakedSprite | null> {
  const host = getOffscreenHost();
  if (!host) return null;

  const animData = getPreloadedEmoji(url) || await loadAnimatedEmoji(url).catch(() => null);
  if (!animData) return null;

  return new Promise<BakedSprite | null>((resolve) => {
    let anim: AnimationItem | null = null;
    let disposed = false;

    const finish = (result: BakedSprite | null) => {
      if (disposed) return;
      disposed = true;
      if (anim) {
        try {
          anim.stop();
          anim.destroy();
        } catch {}
        anim = null;
      }
      host.innerHTML = '';
      resolve(result);
    };

    try {
      host.innerHTML = '';
      anim = lottie.loadAnimation({
        container: host,
        renderer: 'canvas',
        loop: false,
        autoplay: false,
        animationData: animData,
        rendererSettings: {
          preserveAspectRatio: 'xMidYMid meet',
          clearCanvas: true,
          progressiveLoad: false,
        },
      });
    } catch {
      finish(null);
      return;
    }

    let started = false;
    const beginCapture = () => {
      if (started || disposed || !anim) return;
      started = true;

      const sourceCanvas = host.querySelector('canvas');
      if (!sourceCanvas) {
        finish(null);
        return;
      }

      const firstFrame = Number((anim as any).firstFrame) || 0;
      const totalFrames = Math.max(1, Number((anim as any).totalFrames) || 60);
      const frameRate = Math.max(15, Number((anim as any).frameRate) || 60);
      const durationMs = Math.max(250, Math.round((totalFrames / frameRate) * 1000));
      const frameCount = Math.min(MAX_FALLBACK_FRAMES, Math.max(1, totalFrames));
      const frameDurationMs = frameCount > 1 ? durationMs / frameCount : 1000;

      const cols = Math.min(ATLAS_COLS, frameCount);
      const rows = Math.ceil(frameCount / cols);
      const atlas = document.createElement('canvas');
      atlas.width = cols * SPRITE_CELL_PX;
      atlas.height = rows * SPRITE_CELL_PX;
      const aCtx = atlas.getContext('2d');
      if (!aCtx) {
        finish(null);
        return;
      }

      let currentIdx = 0;

      const captureSlice = () => {
        if (disposed || !anim) return;
        const startT = performance.now();

        while (currentIdx < frameCount) {
          const srcFrame = frameCount > 1
            ? firstFrame + (currentIdx / (frameCount - 1)) * Math.max(0, totalFrames - 1)
            : firstFrame;
          try {
            anim.goToAndStop(srcFrame, true);
          } catch {}
          if (sourceCanvas.width > 0 && sourceCanvas.height > 0) {
            const col = currentIdx % cols;
            const row = (currentIdx / cols) | 0;
            aCtx.drawImage(
              sourceCanvas,
              0,
              0,
              sourceCanvas.width,
              sourceCanvas.height,
              col * SPRITE_CELL_PX,
              row * SPRITE_CELL_PX,
              SPRITE_CELL_PX,
              SPRITE_CELL_PX
            );
          }
          currentIdx++;
          if (performance.now() - startT >= BAKE_BUDGET_MS) {
            break;
          }
        }

        if (currentIdx < frameCount) {
          requestAnimationFrame(captureSlice);
        } else {
          finish({
            image: atlas,
            cellPx: SPRITE_CELL_PX,
            atlasCols: cols,
            frameCount,
            frameDurationMs,
          });
        }
      };

      requestAnimationFrame(captureSlice);
    };

    anim.addEventListener('DOMLoaded', beginCapture);
    anim.addEventListener('data_ready', beginCapture);
    if ((anim as any).isLoaded) {
      beginCapture();
    }
    setTimeout(() => {
      if (!started && !disposed) {
        beginCapture();
      }
    }, 80);
  });
}

function dispatchToWorker(slot: WorkerSlot, url: string): void {
  activeBakingUrls.add(url);
  slot.busy = true;
  slot.currentUrl = url;
  const taskId = nextWorkerTaskId++;
  slot.currentTaskId = taskId;

  const cached = getPreloadedEmoji(url);
  const promise = cached ? Promise.resolve(cached) : loadAnimatedEmoji(url);
  promise
    .then((animData) => {
      if (!animData || wasmUnavailable) {
        slot.busy = false;
        slot.currentUrl = null;
        activeBakingUrls.delete(url);
        drainBakeQueue();
        return;
      }
      const jsonString = typeof animData === 'string' ? animData : JSON.stringify(animData);
      slot.worker.postMessage({
        type: 'bake',
        taskId,
        url,
        jsonString,
        cellPx: SPRITE_CELL_PX,
      });
    })
    .catch(() => {
      slot.busy = false;
      slot.currentUrl = null;
      activeBakingUrls.delete(url);
      drainBakeQueue();
    });
}

function drainBakeQueue(): void {
  if (isScrollPaused || bakeQueue.length === 0) return;

  if (!wasmUnavailable) {
    if (workerPool.length === 0) {
      ensureWorkerPool().then((ok) => {
        if (ok) drainBakeQueue();
        else drainBakeQueue();
      });
      return;
    }

    for (let i = 0; i < workerPool.length; i++) {
      const slot = workerPool[i];
      if (!slot.ready || slot.busy) continue;
      while (bakeQueue.length > 0) {
        const nextUrl = bakeQueue.shift();
        if (!nextUrl) continue;
        bakeQueueSet.delete(nextUrl);
        if (spriteCache.has(nextUrl)) {
          notifySpriteWaiters(nextUrl);
          continue;
        }
        if (activeBakingUrls.has(nextUrl)) continue;
        dispatchToWorker(slot, nextUrl);
        break;
      }
    }
    return;
  }

  if (fallbackBaking) return;
  const nextUrl = bakeQueue.shift();
  if (!nextUrl) return;
  bakeQueueSet.delete(nextUrl);
  if (spriteCache.has(nextUrl)) {
    notifySpriteWaiters(nextUrl);
    drainBakeQueue();
    return;
  }
  fallbackBaking = true;
  activeBakingUrls.add(nextUrl);
  bakeFallbackWithLottieWeb(nextUrl)
    .then((sprite) => {
      if (sprite) {
        setSpriteCache(nextUrl, sprite);
        notifySpriteWaiters(nextUrl);
      }
    })
    .finally(() => {
      activeBakingUrls.delete(nextUrl);
      fallbackBaking = false;
      if (!isScrollPaused && bakeQueue.length > 0) {
        requestAnimationFrame(drainBakeQueue);
      }
    });
}

function drainWebpQueue(): void {
  if (typeof Image === 'undefined') return;
  while (activeWebpLoads < MAX_CONCURRENT_WEBP && webpQueue.length > 0) {
    const url = webpQueue.shift();
    if (!url) continue;
    webpQueueSet.delete(url);
    if (webpCache.has(url)) {
      const cbs = webpCallbacks.get(url);
      webpCallbacks.delete(url);
      if (cbs) cbs.forEach((cb) => cb());
      continue;
    }
    if (webpActiveSet.has(url)) continue;
    webpActiveSet.add(url);
    activeWebpLoads++;
    const img = new Image();
    img.decoding = 'async';
    img.src = url;
    const finish = () => {
      webpActiveSet.delete(url);
      activeWebpLoads--;
      drainWebpQueue();
    };
    img.onload = () => {
      const dec = typeof img.decode === 'function' ? img.decode().catch(() => {}) : Promise.resolve();
      dec.finally(() => {
        if (webpCache.size >= MAX_WEBP_ENTRIES) {
          const oldest = webpCache.keys().next().value;
          if (oldest !== undefined) webpCache.delete(oldest);
        }
        webpCache.set(url, img);
        const cbs = webpCallbacks.get(url);
        webpCallbacks.delete(url);
        if (cbs) cbs.forEach((cb) => cb());
        finish();
      });
    };
    img.onerror = () => {
      webpCallbacks.delete(url);
      finish();
    };
  }
}

export function getCachedWebp(url: string, onLoaded?: () => void, highPriority = true): HTMLImageElement | null {
  if (!url) return null;
  const cached = webpCache.get(url);
  if (cached) {
    webpCache.delete(url);
    webpCache.set(url, cached);
    return cached;
  }
  if (onLoaded) {
    let set = webpCallbacks.get(url);
    if (!set) {
      set = new Set();
      webpCallbacks.set(url, set);
    }
    set.add(onLoaded);
  }
  if (webpActiveSet.has(url)) return null;
  if (webpQueueSet.has(url)) {
    if (highPriority) {
      const idx = webpQueue.indexOf(url);
      if (idx > 0) {
        webpQueue.splice(idx, 1);
        webpQueue.unshift(url);
      }
    }
  } else {
    webpQueueSet.add(url);
    if (highPriority) {
      webpQueue.unshift(url);
      if (webpQueue.length > 160) {
        const dropped = webpQueue.pop();
        if (dropped) {
          webpQueueSet.delete(dropped);
          webpCallbacks.delete(dropped);
        }
      }
    } else {
      webpQueue.push(url);
    }
    drainWebpQueue();
  }
  return null;
}

export function preloadWebpBatch(urls: string[]): void {
  for (let i = 0; i < urls.length; i++) {
    const u = urls[i];
    if (u && !webpCache.has(u) && !webpQueueSet.has(u) && !webpActiveSet.has(u)) {
      webpQueueSet.add(u);
      webpQueue.push(u);
    }
  }
  drainWebpQueue();
}

export function getGlyphSilhouette(char: string, sizePx: number, shadowColor: string): HTMLCanvasElement | null {
  if (!char || sizePx <= 0 || typeof document === 'undefined') return null;
  const key = `${char}|${sizePx}|${shadowColor}`;
  const cached = silhouetteCache.get(key);
  if (cached) {
    silhouetteCache.delete(key);
    silhouetteCache.set(key, cached);
    return cached;
  }
  const offscreen = document.createElement('canvas');
  offscreen.width = sizePx;
  offscreen.height = sizePx;
  const oCtx = offscreen.getContext('2d');
  if (!oCtx) return null;
  const fontSize = Math.round(sizePx * 0.82);
  oCtx.font = `${fontSize}px "Apple Color Emoji", "Segoe UI Emoji", "Noto Color Emoji", "Twemoji Mozilla", sans-serif`;
  oCtx.textAlign = 'center';
  oCtx.textBaseline = 'middle';
  oCtx.fillText(char, Math.round(sizePx / 2), Math.round(sizePx / 2));
  oCtx.globalCompositeOperation = 'source-in';
  oCtx.fillStyle = shadowColor;
  oCtx.fillRect(0, 0, sizePx, sizePx);
  if (silhouetteCache.size >= MAX_SILHOUETTE_ENTRIES) {
    const oldest = silhouetteCache.keys().next().value;
    if (oldest !== undefined) silhouetteCache.delete(oldest);
  }
  silhouetteCache.set(key, offscreen);
  return offscreen;
}

export function drawEmojiCell(
  ctx: CanvasRenderingContext2D,
  item: { tgsUrl?: string; webpUrl?: string; char?: string },
  dx: number,
  dy: number,
  drawSizePx: number,
  nowMs: number,
  animate: boolean,
  shadowColor: string,
  onAssetReady?: () => void
): void {
  if (animate && item.tgsUrl) {
    const sprite = getBakedSprite(item.tgsUrl);
    if (sprite && sprite.frameCount > 0) {
      const frameIdx = Math.floor(nowMs / sprite.frameDurationMs) % sprite.frameCount;
      const col = frameIdx % sprite.atlasCols;
      const row = (frameIdx / sprite.atlasCols) | 0;
      ctx.drawImage(
        sprite.image,
        col * sprite.cellPx,
        row * sprite.cellPx,
        sprite.cellPx,
        sprite.cellPx,
        dx,
        dy,
        drawSizePx,
        drawSizePx
      );
      return;
    }
    requestBakeSprite(item.tgsUrl, onAssetReady, true);
  }

  if (item.webpUrl) {
    const img = getCachedWebp(item.webpUrl, onAssetReady, true);
    if (img && img.complete && img.naturalWidth > 0) {
      ctx.drawImage(img, dx, dy, drawSizePx, drawSizePx);
      return;
    }
  }

  if (item.char) {
    const sil = getGlyphSilhouette(item.char, drawSizePx, shadowColor);
    if (sil) {
      ctx.drawImage(sil, dx, dy);
    }
  }
}

export function prewarmSpriteAndWebp(items: Array<{ tgsUrl?: string; webpUrl?: string }>): void {
  const webps: string[] = [];
  for (let i = 0; i < items.length; i++) {
    const it = items[i];
    if (it.webpUrl) webps.push(it.webpUrl);
    if (it.tgsUrl && !spriteCache.has(it.tgsUrl)) {
      requestBakeSprite(it.tgsUrl, undefined, false);
    }
  }
  if (webps.length > 0) {
    preloadWebpBatch(webps);
  }
}
