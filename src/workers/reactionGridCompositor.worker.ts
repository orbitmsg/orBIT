let wasmExports: any = null;
let canvas: OffscreenCanvas | null = null;
let context: OffscreenCanvasRenderingContext2D | null = null;
let dpr = 1;
let viewportHeight = 320;
let currentScrollTop = 0;
let hoveredId: string | null = null;
let running = false;
let animFrameId: number | null = null;

interface WorkerItem {
  id: string;
  tgsUrl: string;
  x: number;
  y: number;
  size: number;
  handle?: number;
  frameCount?: number;
  frameRate?: number;
  loading?: boolean;
}

const itemsMap = new Map<string, WorkerItem>();
const frameCache = new Map<string, ImageBitmap>();
const pendingBitmaps = new Set<string>();
const MAX_CACHED_BITMAPS = 1800;

async function initWasm(wasmUrl: string) {
  if (wasmExports) return;
  const res = await fetch(wasmUrl);
  const buffer = await res.arrayBuffer();
  const { instance } = await WebAssembly.instantiate(buffer, {});
  wasmExports = instance.exports;
}

async function loadTgs(url: string): Promise<string> {
  const res = await fetch(url);
  const buffer = await res.arrayBuffer();
  if (typeof DecompressionStream !== 'undefined') {
    try {
      const ds = new DecompressionStream('gzip');
      const blob = new Blob([buffer]);
      const stream = blob.stream().pipeThrough(ds);
      const decompressed = await new Response(stream).arrayBuffer();
      return new TextDecoder().decode(decompressed);
    } catch {}
  }
  return new TextDecoder().decode(buffer);
}

function createAnimationHandle(jsonStr: string) {
  if (!wasmExports) return null;
  const encoder = new TextEncoder();
  const bytes = encoder.encode(jsonStr);
  const ptr = wasmExports.tlottie_alloc(bytes.length);
  if (!ptr) return null;
  new Uint8Array(wasmExports.memory.buffer, ptr, bytes.length).set(bytes);
  const handle = wasmExports.tlottie_new_with_options(ptr, bytes.length, 0, 0, 0);
  wasmExports.tlottie_free(ptr, bytes.length);
  if (!handle) return null;
  const frameCount = wasmExports.tlottie_frame_count(handle);
  const frameRate = wasmExports.tlottie_frame_rate(handle) || 60;
  return { handle, frameCount, frameRate };
}

function cleanCache() {
  if (frameCache.size > MAX_CACHED_BITMAPS) {
    let count = 0;
    for (const [key, bmp] of frameCache.entries()) {
      bmp.close?.();
      frameCache.delete(key);
      count++;
      if (count > 400) break;
    }
  }
}

function tick(now: number) {
  if (!running) return;

  if (canvas && context && wasmExports) {
    context.clearRect(0, 0, canvas.width, canvas.height);

    for (const item of itemsMap.values()) {
      const screenY = item.y - currentScrollTop;
      const screenX = item.x;
      const size = item.size;

      if (screenY + size < -10 || screenY > viewportHeight + 10) {
        continue;
      }

      if (!item.handle) {
        if (!item.loading) {
          item.loading = true;
          loadTgs(item.tgsUrl)
            .then((jsonStr) => {
              const res = createAnimationHandle(jsonStr);
              if (res) {
                item.handle = res.handle;
                item.frameCount = res.frameCount;
                item.frameRate = res.frameRate;
              }
            })
            .catch(() => {})
            .finally(() => {
              item.loading = false;
            });
        }
        continue;
      }

      const isHovered = hoveredId === item.id;
      const scale = isHovered ? 1.2 : 1;
      const drawSize = size * scale;
      const drawX = screenX - (drawSize - size) / 2;
      const drawY = screenY - (drawSize - size) / 2;

      const totalFrames = item.frameCount || 60;
      const fps = item.frameRate || 60;
      const frameNo = Math.floor((now / 1000) * fps) % totalFrames;
      const cacheKey = `${item.id}_${frameNo}_${Math.round(drawSize * dpr)}`;
      const cached = frameCache.get(cacheKey);

      if (cached) {
        context.drawImage(
          cached,
          Math.round(drawX * dpr),
          Math.round(drawY * dpr),
          Math.round(drawSize * dpr),
          Math.round(drawSize * dpr)
        );
      } else if (!pendingBitmaps.has(cacheKey)) {
        pendingBitmaps.add(cacheKey);
        const renderPx = Math.round(drawSize * dpr);
        const ptr = wasmExports.tlottie_render(item.handle, frameNo, renderPx, renderPx, 1);
        if (ptr) {
          const pixels = new Uint8ClampedArray(
            wasmExports.memory.buffer,
            ptr,
            renderPx * renderPx * 4
          );
          const imgData = new ImageData(new Uint8ClampedArray(pixels), renderPx, renderPx);
          createImageBitmap(imgData)
            .then((bmp) => {
              frameCache.set(cacheKey, bmp);
              cleanCache();
            })
            .catch(() => {})
            .finally(() => {
              pendingBitmaps.delete(cacheKey);
            });
        } else {
          pendingBitmaps.delete(cacheKey);
        }
      }
    }
  }

  animFrameId = requestAnimationFrame(tick);
}

self.onmessage = async (e: MessageEvent) => {
  const { type, payload } = e.data;

  if (type === 'init') {
    canvas = payload.canvas;
    dpr = payload.dpr || 1;
    viewportHeight = payload.height || 320;
    if (canvas) {
      canvas.width = Math.round((payload.width || 296) * dpr);
      canvas.height = Math.round((payload.height || 320) * dpr);
      context = canvas.getContext('2d');
    }
    await initWasm(payload.wasmUrl || '/tlottie.wasm');
    if (!running) {
      running = true;
      animFrameId = requestAnimationFrame(tick);
    }
  } else if (type === 'setItems') {
    const newItems: WorkerItem[] = payload.items;
    const newIds = new Set(newItems.map((i) => i.id));

    for (const [id, item] of itemsMap.entries()) {
      if (!newIds.has(id)) {
        if (item.handle && wasmExports) {
          try {
            wasmExports.tlottie_drop(item.handle);
          } catch {}
        }
        itemsMap.delete(id);
      }
    }

    for (const item of newItems) {
      const existing = itemsMap.get(item.id);
      if (existing) {
        existing.x = item.x;
        existing.y = item.y;
        existing.size = item.size;
      } else {
        itemsMap.set(item.id, { ...item });
      }
    }
  } else if (type === 'setScroll') {
    currentScrollTop = payload.scrollTop || 0;
  } else if (type === 'setHovered') {
    hoveredId = payload.hoveredId || null;
  } else if (type === 'resize') {
    viewportHeight = payload.height;
    if (canvas) {
      canvas.width = Math.round(payload.width * dpr);
      canvas.height = Math.round(payload.height * dpr);
    }
  } else if (type === 'destroy') {
    running = false;
    if (animFrameId !== null) {
      cancelAnimationFrame(animFrameId);
      animFrameId = null;
    }
    if (wasmExports) {
      for (const item of itemsMap.values()) {
        if (item.handle) {
          try {
            wasmExports.tlottie_drop(item.handle);
          } catch {}
        }
      }
    }
    itemsMap.clear();
    for (const bmp of frameCache.values()) {
      bmp.close?.();
    }
    frameCache.clear();
    pendingBitmaps.clear();
  }
};
