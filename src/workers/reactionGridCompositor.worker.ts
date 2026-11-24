let wasmExports: any = null;
let canvas: OffscreenCanvas | null = null;
let context: OffscreenCanvasRenderingContext2D | null = null;
let scratchCanvas: OffscreenCanvas | null = null;
let scratchCtx: OffscreenCanvasRenderingContext2D | null = null;
let scratchSize = 0;
let dpr = 1;
let viewportHeight = 320;
let currentScrollTop = 0;
let hoveredId: string | null = null;
let running = false;
let animFrameId: number | null = null;
let isExpanded = false;

interface WorkerItem {
  id: string;
  tgsUrl: string;
  char: string;
  x: number;
  y: number;
  size: number;
  handle?: number;
  frameCount?: number;
  frameRate?: number;
  loading?: boolean;
  ready?: boolean;
}

const itemsMap = new Map<string, WorkerItem>();
const jsonCache = new Map<string, string>();
const handleCache = new Map<string, { handle: number; frameCount: number; frameRate: number }>();
const tgsBufferCache = new Map<string, ArrayBuffer>();
const pendingTgsResolvers = new Map<string, Array<() => void>>();
const failedTgs = new Set<string>();

function getScratch(size: number) {
  if (!scratchCanvas || scratchSize < size) {
    scratchSize = Math.max(size, 128);
    scratchCanvas = new OffscreenCanvas(scratchSize, scratchSize);
    scratchCtx = scratchCanvas.getContext('2d', { willReadFrequently: true });
  }
  return { scratchCanvas, scratchCtx };
}

function fetchBinary(url: string): Promise<ArrayBuffer> {
  return new Promise((resolve, reject) => {
    try {
      fetch(url)
        .then((res) => {
          if (res.ok || res.status === 0) {
            return res.arrayBuffer();
          }
          throw new Error(String(res.status));
        })
        .then((buf) => {
          if (buf && buf.byteLength > 0) {
            resolve(buf);
          } else {
            throw new Error('Empty buffer');
          }
        })
        .catch(() => {
          const xhr = new XMLHttpRequest();
          xhr.open('GET', url, true);
          xhr.responseType = 'arraybuffer';
          xhr.onload = () => {
            if ((xhr.status === 200 || xhr.status === 0) && xhr.response && (xhr.response as ArrayBuffer).byteLength > 0) {
              resolve(xhr.response as ArrayBuffer);
            } else {
              reject(new Error(String(xhr.status)));
            }
          };
          xhr.onerror = () => reject(new Error('XHR error'));
          xhr.send();
        });
    } catch {
      const xhr = new XMLHttpRequest();
      xhr.open('GET', url, true);
      xhr.responseType = 'arraybuffer';
      xhr.onload = () => {
        if ((xhr.status === 200 || xhr.status === 0) && xhr.response && (xhr.response as ArrayBuffer).byteLength > 0) {
          resolve(xhr.response as ArrayBuffer);
        } else {
          reject(new Error(String(xhr.status)));
        }
      };
      xhr.onerror = () => reject(new Error('XHR error'));
      xhr.send();
    }
  });
}

async function initWasm(wasmUrl: string) {
  if (wasmExports) return;
  const buffer = await fetchBinary(wasmUrl);
  const { instance } = await WebAssembly.instantiate(buffer, {});
  wasmExports = instance.exports;
}

async function loadTgs(url: string): Promise<string> {
  const cachedJson = jsonCache.get(url);
  if (cachedJson) return cachedJson;

  let buffer = tgsBufferCache.get(url);
  if (!buffer && !failedTgs.has(url)) {
    try {
      buffer = await fetchBinary(url);
      tgsBufferCache.set(url, buffer);
    } catch {
      buffer = await new Promise<ArrayBuffer>((resolve, reject) => {
        const list = pendingTgsResolvers.get(url) || [];
        list.push(() => {
          const b = tgsBufferCache.get(url);
          if (b) resolve(b);
          else reject(new Error('TGS buffer failed'));
        });
        pendingTgsResolvers.set(url, list);
        self.postMessage({ type: 'requestTgs', payload: { url } });
      });
    }
  }

  if (!buffer) {
    throw new Error('No buffer');
  }

  let jsonStr = '';
  if (typeof DecompressionStream !== 'undefined') {
    try {
      const ds = new DecompressionStream('gzip');
      const blob = new Blob([buffer]);
      const stream = blob.stream().pipeThrough(ds);
      const decompressed = await new Response(stream).arrayBuffer();
      jsonStr = new TextDecoder().decode(decompressed);
    } catch {
      try {
        const ds = new DecompressionStream('deflate');
        const blob = new Blob([buffer]);
        const stream = blob.stream().pipeThrough(ds);
        const decompressed = await new Response(stream).arrayBuffer();
        jsonStr = new TextDecoder().decode(decompressed);
      } catch {
        jsonStr = new TextDecoder().decode(buffer);
      }
    }
  } else {
    jsonStr = new TextDecoder().decode(buffer);
  }

  if (jsonStr) {
    jsonCache.set(url, jsonStr);
  }
  return jsonStr;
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

function tick(now: number) {
  if (!running) return;

  if (canvas && context) {
    context.clearRect(0, 0, canvas.width, canvas.height);

    if (isExpanded) {
      context.save();
      context.beginPath();
      context.rect(0, 44 * dpr, canvas.width, (viewportHeight - 44) * dpr);
      context.clip();
    }

    for (const item of itemsMap.values()) {
      const screenY = item.y - currentScrollTop;
      const screenX = item.x;
      const size = item.size;

      const minY = isExpanded ? 40 : -10;
      if (screenY + size < minY || screenY > viewportHeight + 10) {
        continue;
      }

      const isHovered = hoveredId === item.id;
      const scale = isHovered ? 1.2 : 1;
      const drawSize = size * scale;
      const drawX = screenX - (drawSize - size) / 2;
      const drawY = screenY - (drawSize - size) / 2;

      if (item.handle && wasmExports) {
        const totalFrames = item.frameCount || 60;
        const fps = item.frameRate || 60;
        const frameNo = Math.floor((now / 1000) * fps) % totalFrames;
        const renderPx = Math.round(drawSize * dpr);

        const ptr = wasmExports.tlottie_render(item.handle, frameNo, renderPx, renderPx, 1);
        if (ptr) {
          const pixels = new Uint8ClampedArray(
            wasmExports.memory.buffer,
            ptr,
            renderPx * renderPx * 4
          );
          const imgData = new ImageData(pixels, renderPx, renderPx);
          const { scratchCanvas: sCanvas, scratchCtx: sCtx } = getScratch(renderPx);
          if (sCanvas && sCtx) {
            sCtx.putImageData(imgData, 0, 0);
            context.drawImage(
              sCanvas,
              0,
              0,
              renderPx,
              renderPx,
              Math.round(drawX * dpr),
              Math.round(drawY * dpr),
              renderPx,
              renderPx
            );
          }
        }
        continue;
      }

      if (item.tgsUrl && !item.handle && !failedTgs.has(item.tgsUrl)) {
        if (!item.loading) {
          item.loading = true;
          const cached = handleCache.get(item.tgsUrl);
          if (cached) {
            item.handle = cached.handle;
            item.frameCount = cached.frameCount;
            item.frameRate = cached.frameRate;
            item.loading = false;
            self.postMessage({ type: 'itemReady', payload: { id: item.id } });
          } else {
            loadTgs(item.tgsUrl)
              .then((jsonStr) => {
                const res = createAnimationHandle(jsonStr);
                if (res) {
                  handleCache.set(item.tgsUrl, res);
                  item.handle = res.handle;
                  item.frameCount = res.frameCount;
                  item.frameRate = res.frameRate;
                  self.postMessage({ type: 'itemReady', payload: { id: item.id } });
                }
              })
              .catch(() => {
                failedTgs.add(item.tgsUrl);
              })
              .finally(() => {
                item.loading = false;
              });
          }
        }
      }

      if (item.char) {
        context.fillStyle = '#ffffff';
        const fontSize = Math.round(drawSize * dpr * 0.82);
        context.font = `${fontSize}px "Apple Color Emoji", "Segoe UI Emoji", "Noto Color Emoji", "Twemoji Mozilla", sans-serif`;
        context.textAlign = 'center';
        context.textBaseline = 'middle';
        context.fillText(
          item.char,
          Math.round((drawX + drawSize / 2) * dpr),
          Math.round((drawY + drawSize / 2) * dpr)
        );
        if (!item.ready) {
          item.ready = true;
          self.postMessage({ type: 'itemReady', payload: { id: item.id } });
        }
      }
    }

    if (isExpanded) {
      context.restore();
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
    isExpanded = Boolean(payload.isExpanded);
    if (canvas) {
      canvas.width = Math.round((payload.width || 296) * dpr);
      canvas.height = Math.round((payload.height || 320) * dpr);
      context = canvas.getContext('2d');
    }
    if (!running) {
      running = true;
      animFrameId = requestAnimationFrame(tick);
    }
    if (payload.wasmBuffer) {
      try {
        const { instance } = await WebAssembly.instantiate(payload.wasmBuffer, {});
        wasmExports = instance.exports;
      } catch {
        await initWasm(payload.wasmUrl || '/tlottie.wasm');
      }
    } else {
      await initWasm(payload.wasmUrl || '/tlottie.wasm');
    }
  } else if (type === 'setItems') {
    const newItems: WorkerItem[] = payload.items;
    const newIds = new Set(newItems.map((i) => i.id));

    for (const id of Array.from(itemsMap.keys())) {
      if (!newIds.has(id)) {
        itemsMap.delete(id);
      }
    }

    for (const item of newItems) {
      const existing = itemsMap.get(item.id);
      if (existing) {
        existing.x = item.x;
        existing.y = item.y;
        existing.size = item.size;
        existing.tgsUrl = item.tgsUrl;
        existing.char = item.char;
        if (existing.handle || (!item.tgsUrl && item.char)) {
          if (!existing.ready) {
            existing.ready = true;
          }
          self.postMessage({ type: 'itemReady', payload: { id: existing.id } });
        }
      } else {
        if (!item.tgsUrl && item.char) {
          itemsMap.set(item.id, { ...item, ready: true });
          self.postMessage({ type: 'itemReady', payload: { id: item.id } });
        } else {
          const cached = handleCache.get(item.tgsUrl);
          if (cached) {
            itemsMap.set(item.id, {
              ...item,
              handle: cached.handle,
              frameCount: cached.frameCount,
              frameRate: cached.frameRate,
            });
            self.postMessage({ type: 'itemReady', payload: { id: item.id } });
          } else {
            itemsMap.set(item.id, { ...item });
          }
        }
      }
    }
  } else if (type === 'setScroll') {
    currentScrollTop = payload.scrollTop || 0;
  } else if (type === 'setHovered') {
    hoveredId = payload.hoveredId || null;
  } else if (type === 'setExpanded') {
    isExpanded = Boolean(payload.isExpanded);
  } else if (type === 'resize') {
    viewportHeight = payload.height;
    if (payload.isExpanded !== undefined) {
      isExpanded = Boolean(payload.isExpanded);
    }
    if (canvas) {
      canvas.width = Math.round(payload.width * dpr);
      canvas.height = Math.round(payload.height * dpr);
    }
  } else if (type === 'supplyTgs') {
    const { url, buffer } = payload;
    tgsBufferCache.set(url, buffer);
    const callbacks = pendingTgsResolvers.get(url);
    if (callbacks) {
      pendingTgsResolvers.delete(url);
      for (const cb of callbacks) cb();
    }
  } else if (type === 'failTgs') {
    const { url } = payload;
    failedTgs.add(url);
    const callbacks = pendingTgsResolvers.get(url);
    if (callbacks) {
      pendingTgsResolvers.delete(url);
      for (const cb of callbacks) cb();
    }
  } else if (type === 'destroy') {
    running = false;
    if (animFrameId !== null) {
      cancelAnimationFrame(animFrameId);
      animFrameId = null;
    }
    if (wasmExports) {
      for (const item of handleCache.values()) {
        try {
          wasmExports.tlottie_drop(item.handle);
        } catch {}
      }
    }
    handleCache.clear();
    jsonCache.clear();
    tgsBufferCache.clear();
    pendingTgsResolvers.clear();
    failedTgs.clear();
    itemsMap.clear();
  }
};
