interface Subscriber {
  canvas: HTMLCanvasElement;
  visible: boolean;
  autoplay: boolean;
  onError: () => void;
}

interface SharedSource {
  video: HTMLVideoElement;
  subscribers: Set<Subscriber>;
  rafId: number | null;
  lastDrawTime: number;
  hasError: boolean;
  cleanupTimer: ReturnType<typeof setTimeout> | null;
}

const sources = new Map<string, SharedSource>();
let visibilityBound = false;

function ensureVisibilityListener() {
  if (visibilityBound || typeof document === 'undefined') return;
  visibilityBound = true;
  document.addEventListener('visibilitychange', () => {
    sources.forEach((entry) => {
      syncPlayback(entry);
    });
  });
}

function hasVisibleSubscriber(entry: SharedSource): boolean {
  if (typeof document !== 'undefined' && document.hidden) return false;
  for (const sub of entry.subscribers) {
    if (sub.visible && sub.autoplay) return true;
  }
  return false;
}

function drawFrameToSubscriber(video: HTMLVideoElement, sub: Subscriber) {
  if (!sub.visible || video.readyState < 2 || video.videoWidth === 0 || video.videoHeight === 0) return;
  const canvas = sub.canvas;
  const dpr = Math.min(2, window.devicePixelRatio || 1);
  const rectW = canvas.clientWidth || 40;
  const rectH = canvas.clientHeight || 40;
  const targetW = Math.max(1, Math.round(rectW * dpr));
  const targetH = Math.max(1, Math.round(rectH * dpr));
  if (canvas.width !== targetW || canvas.height !== targetH) {
    canvas.width = targetW;
    canvas.height = targetH;
  }
  const ctx = canvas.getContext('2d');
  if (!ctx) return;

  const vw = video.videoWidth;
  const vh = video.videoHeight;
  const scale = Math.max(targetW / vw, targetH / vh);
  const dw = vw * scale;
  const dh = vh * scale;
  const dx = (targetW - dw) / 2;
  const dy = (targetH - dh) / 2;

  ctx.clearRect(0, 0, targetW, targetH);
  ctx.drawImage(video, dx, dy, dw, dh);
}

function tick(src: string, now: number) {
  const entry = sources.get(src);
  if (!entry) return;
  if (!hasVisibleSubscriber(entry)) {
    entry.rafId = null;
    return;
  }
  if (now - entry.lastDrawTime >= 32) {
    entry.lastDrawTime = now;
    entry.subscribers.forEach((sub) => {
      drawFrameToSubscriber(entry.video, sub);
    });
  }
  entry.rafId = requestAnimationFrame((t) => tick(src, t));
}

function syncPlayback(entry: SharedSource, src?: string) {
  const shouldPlay = hasVisibleSubscriber(entry);
  if (shouldPlay && !entry.hasError) {
    if (entry.video.paused) {
      entry.video.play().catch(() => {});
    }
    if (entry.rafId === null && src) {
      entry.rafId = requestAnimationFrame((t) => tick(src, t));
    }
  } else {
    if (!entry.video.paused) {
      entry.video.pause();
    }
    if (entry.rafId !== null) {
      cancelAnimationFrame(entry.rafId);
      entry.rafId = null;
    }
  }
}

export function subscribeSharedVideoAvatar(
  src: string,
  canvas: HTMLCanvasElement,
  onError: () => void,
  autoplay = true
): { setVisible: (visible: boolean) => void; setAutoplay: (autoplay: boolean) => void; unsubscribe: () => void } {
  ensureVisibilityListener();

  let entry = sources.get(src);
  if (!entry) {
    const video = document.createElement('video');
    video.src = src;
    video.muted = true;
    video.loop = true;
    video.playsInline = true;
    video.preload = 'auto';
    video.crossOrigin = 'anonymous';

    entry = {
      video,
      subscribers: new Set(),
      rafId: null,
      lastDrawTime: 0,
      hasError: false,
      cleanupTimer: null,
    };

    const currentEntry = entry;
    video.addEventListener('loadeddata', () => {
      currentEntry.subscribers.forEach((s) => drawFrameToSubscriber(video, s));
    });
    video.addEventListener('error', () => {
      currentEntry.hasError = true;
      currentEntry.subscribers.forEach((s) => s.onError());
    });

    sources.set(src, entry);
  }

  if (entry.cleanupTimer) {
    clearTimeout(entry.cleanupTimer);
    entry.cleanupTimer = null;
  }

  const sub: Subscriber = { canvas, visible: false, autoplay, onError };
  entry.subscribers.add(sub);

  if (entry.hasError) {
    onError();
  }

  return {
    setVisible: (visible: boolean) => {
      sub.visible = visible;
      const current = sources.get(src);
      if (!current) return;
      if (visible) {
        drawFrameToSubscriber(current.video, sub);
      }
      syncPlayback(current, src);
    },
    setAutoplay: (nextAutoplay: boolean) => {
      sub.autoplay = nextAutoplay;
      const current = sources.get(src);
      if (!current) return;
      if (sub.visible) {
        drawFrameToSubscriber(current.video, sub);
      }
      syncPlayback(current, src);
    },
    unsubscribe: () => {
      const current = sources.get(src);
      if (!current) return;
      current.subscribers.delete(sub);
      syncPlayback(current, src);
      if (current.subscribers.size === 0) {
        current.cleanupTimer = setTimeout(() => {
          const check = sources.get(src);
          if (check && check.subscribers.size === 0) {
            if (check.rafId !== null) cancelAnimationFrame(check.rafId);
            check.video.pause();
            check.video.src = '';
            sources.delete(src);
          }
        }, 15000);
      }
    },
  };
}
