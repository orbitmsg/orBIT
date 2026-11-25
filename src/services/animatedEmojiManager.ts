const MAX_CACHE_SIZE = 240;
const MAX_CONCURRENT_EXTRACTIONS = 8;
const IDLE_PRUNE_TARGET = 120;
const HIDDEN_CLEAR_DELAY_MS = 60000;

const emojiCache = new Map<string, any>();
const rawJsonCache = new Map<string, string>();
const pendingRequests = new Map<string, Promise<any>>();
const pendingRawRequests = new Map<string, Promise<string | null>>();
const extractionQueue: Array<() => void> = [];
let activeExtractions = 0;
let hiddenClearTimer: ReturnType<typeof setTimeout> | null = null;
let idlePruneTimer: ReturnType<typeof setTimeout> | null = null;

function acquireExtractionSlot(): Promise<void> {
  if (activeExtractions < MAX_CONCURRENT_EXTRACTIONS) {
    activeExtractions++;
    return Promise.resolve();
  }
  return new Promise<void>((resolve) => {
    extractionQueue.push(() => {
      activeExtractions++;
      resolve();
    });
  });
}

function releaseExtractionSlot(): void {
  activeExtractions--;
  const next = extractionQueue.shift();
  if (next) {
    next();
  }
}

function getCandidateUrls(path: string): string[] {
  const urls: string[] = [path];
  if (path.startsWith('./')) {
    urls.push(path.slice(2));
    urls.push('/' + path.slice(2));
  } else if (path.startsWith('/')) {
    urls.push('.' + path);
    urls.push(path.slice(1));
  } else if (
    !path.startsWith('http://') &&
    !path.startsWith('https://') &&
    !path.startsWith('data:') &&
    !path.startsWith('blob:')
  ) {
    urls.push('./' + path);
    urls.push('/' + path);
  }
  if (typeof window !== 'undefined' && window.location?.href) {
    try {
      urls.push(new URL(path, window.location.href).href);
    } catch {}
  }
  return Array.from(new Set(urls));
}

async function fetchBinary(path: string): Promise<ArrayBuffer> {
  const candidateUrls = getCandidateUrls(path);
  for (const url of candidateUrls) {
    try {
      const res = await fetch(url);
      if (res && (res.ok || res.status === 0)) {
        const buffer = await res.arrayBuffer();
        if (buffer && buffer.byteLength > 0) {
          return buffer;
        }
      }
    } catch {}

    try {
      const buffer = await new Promise<ArrayBuffer>((resolve, reject) => {
        const xhr = new XMLHttpRequest();
        xhr.open('GET', url, true);
        xhr.responseType = 'arraybuffer';
        xhr.onload = () => {
          if (
            (xhr.status === 200 || xhr.status === 0) &&
            xhr.response &&
            (xhr.response as ArrayBuffer).byteLength > 0
          ) {
            resolve(xhr.response as ArrayBuffer);
          } else {
            reject(new Error(String(xhr.status)));
          }
        };
        xhr.onerror = () => reject(new Error('XHR error'));
        xhr.send();
      });
      if (buffer && buffer.byteLength > 0) {
        return buffer;
      }
    } catch {}
  }

  if (typeof window !== 'undefined' && (window as any).require) {
    try {
      const fs = (window as any).require('fs');
      const resolvedPath = path.replace(/^\.\//, '').replace(/^\//, '');
      if (fs.existsSync(resolvedPath)) {
        const fileBuffer = fs.readFileSync(resolvedPath);
        return fileBuffer.buffer.slice(
          fileBuffer.byteOffset,
          fileBuffer.byteOffset + fileBuffer.byteLength
        );
      }
    } catch {}
  }

  throw new Error(`Failed to load sticker binary: ${path}`);
}

async function decompressTgsText(buffer: ArrayBuffer): Promise<string> {
  if (typeof DecompressionStream !== 'undefined') {
    try {
      const ds = new DecompressionStream('gzip');
      const blob = new Blob([buffer]);
      const stream = blob.stream().pipeThrough(ds);
      const decompressedBuffer = await new Response(stream).arrayBuffer();
      return new TextDecoder().decode(decompressedBuffer);
    } catch {
      try {
        const dsDeflate = new DecompressionStream('deflate');
        const blobDeflate = new Blob([buffer]);
        const streamDeflate = blobDeflate.stream().pipeThrough(dsDeflate);
        const decompressedBufferDeflate = await new Response(streamDeflate).arrayBuffer();
        return new TextDecoder().decode(decompressedBufferDeflate);
      } catch {
        return new TextDecoder().decode(buffer);
      }
    }
  }

  if (typeof window !== 'undefined' && (window as any).require) {
    try {
      const zlib = (window as any).require('zlib');
      const decompressed = zlib.gunzipSync(Buffer.from(buffer));
      return decompressed.toString('utf-8');
    } catch {}
  }

  return new TextDecoder().decode(buffer);
}

async function decompressTgs(buffer: ArrayBuffer): Promise<any> {
  const text = await decompressTgsText(buffer);
  return JSON.parse(text);
}

function addToCache(path: string, data: any): void {
  if (emojiCache.has(path)) {
    emojiCache.delete(path);
  } else if (emojiCache.size >= MAX_CACHE_SIZE) {
    const oldestKey = emojiCache.keys().next().value;
    if (oldestKey !== undefined) {
      emojiCache.delete(oldestKey);
    }
  }
  emojiCache.set(path, data);
}

export function getPreloadedEmoji(path: string): any {
  if (!emojiCache.has(path)) {
    return null;
  }
  const data = emojiCache.get(path);
  emojiCache.delete(path);
  emojiCache.set(path, data);
  return data;
}

export function pruneAnimatedEmojiCache(targetSize: number = IDLE_PRUNE_TARGET): void {
  while (emojiCache.size > targetSize) {
    const oldestKey = emojiCache.keys().next().value;
    if (oldestKey === undefined) {
      break;
    }
    emojiCache.delete(oldestKey);
  }
}

export function clearAnimatedEmojiCache(): void {
  emojiCache.clear();
  pendingRequests.clear();
}

function scheduleIdlePrune(): void {
  if (idlePruneTimer) {
    clearTimeout(idlePruneTimer);
  }
  idlePruneTimer = setTimeout(() => {
    idlePruneTimer = null;
    if (emojiCache.size > IDLE_PRUNE_TARGET) {
      if (typeof requestIdleCallback !== 'undefined') {
        requestIdleCallback(() => pruneAnimatedEmojiCache(IDLE_PRUNE_TARGET));
      } else {
        pruneAnimatedEmojiCache(IDLE_PRUNE_TARGET);
      }
    }
  }, 30000);
}

function addRawJsonToCache(path: string, text: string): void {
  if (rawJsonCache.has(path)) {
    rawJsonCache.delete(path);
  } else if (rawJsonCache.size >= MAX_CACHE_SIZE) {
    const oldestKey = rawJsonCache.keys().next().value;
    if (oldestKey !== undefined) rawJsonCache.delete(oldestKey);
  }
  rawJsonCache.set(path, text);
}

export function getPreloadedRawEmojiJson(path: string): string | null {
  const hit = rawJsonCache.get(path);
  if (!hit) return null;
  rawJsonCache.delete(path);
  rawJsonCache.set(path, hit);
  return hit;
}

export async function loadAnimatedEmojiJsonString(path: string): Promise<string | null> {
  const rawCached = getPreloadedRawEmojiJson(path);
  if (rawCached) return rawCached;

  const objCached = getPreloadedEmoji(path);
  if (objCached) {
    const str = typeof objCached === 'string' ? objCached : JSON.stringify(objCached);
    addRawJsonToCache(path, str);
    return str;
  }

  const pending = pendingRawRequests.get(path);
  if (pending) return pending;

  const promise = (async () => {
    try {
      if (typeof window !== 'undefined' && (window as any).orbita?.loadTgs) {
        try {
          const res = await (window as any).orbita.loadTgs(path);
          if (res) {
            const str = typeof res === 'string' ? res : JSON.stringify(res);
            addRawJsonToCache(path, str);
            return str;
          }
        } catch {}
      }

      await acquireExtractionSlot();
      try {
        const again = getPreloadedRawEmojiJson(path);
        if (again) return again;
        const buffer = await fetchBinary(path);
        const text = await decompressTgsText(buffer);
        addRawJsonToCache(path, text);
        return text;
      } finally {
        releaseExtractionSlot();
      }
    } catch {
      return null;
    } finally {
      pendingRawRequests.delete(path);
    }
  })();

  pendingRawRequests.set(path, promise);
  return promise;
}

export async function loadAnimatedEmoji(path: string): Promise<any> {
  const cached = getPreloadedEmoji(path);
  if (cached) {
    return cached;
  }

  const pending = pendingRequests.get(path);
  if (pending) {
    return pending;
  }

  const promise = (async () => {
    try {
      if (typeof window !== 'undefined' && (window as any).orbita?.loadTgs) {
        try {
          const jsonStr = await (window as any).orbita.loadTgs(path);
          if (jsonStr) {
            const parsed = typeof jsonStr === 'string' ? JSON.parse(jsonStr) : jsonStr;
            addToCache(path, parsed);
            scheduleIdlePrune();
            return parsed;
          }
        } catch {}
      }

      await acquireExtractionSlot();
      try {
        const existing = getPreloadedEmoji(path);
        if (existing) {
          return existing;
        }
        const buffer = await fetchBinary(path);
        const json = await decompressTgs(buffer);
        addToCache(path, json);
        scheduleIdlePrune();
        return json;
      } finally {
        releaseExtractionSlot();
      }
    } finally {
      pendingRequests.delete(path);
    }
  })();

  pendingRequests.set(path, promise);
  return promise;
}

const preloadQueue: string[] = [];
const preloadQueuedSet = new Set<string>();
let activePreloads = 0;
const MAX_CONCURRENT_PRELOADS = 2;
const MAX_PRELOAD_QUEUE = 48;

function drainPreloadQueue(): void {
  while (activePreloads < MAX_CONCURRENT_PRELOADS && preloadQueue.length > 0) {
    const nextPath = preloadQueue.shift();
    if (!nextPath) continue;
    preloadQueuedSet.delete(nextPath);
    if (emojiCache.has(nextPath) || pendingRequests.has(nextPath)) {
      continue;
    }
    activePreloads++;
    loadAnimatedEmoji(nextPath)
      .catch(() => {})
      .finally(() => {
        activePreloads--;
        if (preloadQueue.length > 0) {
          if (typeof requestIdleCallback !== 'undefined') {
            requestIdleCallback(() => drainPreloadQueue());
          } else {
            setTimeout(drainPreloadQueue, 0);
          }
        }
      });
  }
}

export function preloadAnimatedEmoji(path: string): void {
  if (!path || emojiCache.has(path) || pendingRequests.has(path) || preloadQueuedSet.has(path)) {
    return;
  }
  if (preloadQueue.length >= MAX_PRELOAD_QUEUE) {
    const dropped = preloadQueue.shift();
    if (dropped) preloadQueuedSet.delete(dropped);
  }
  preloadQueuedSet.add(path);
  preloadQueue.push(path);
  drainPreloadQueue();
}

export function batchPreloadAnimatedEmojis(paths: string[]): void {
  const missing: string[] = [];
  for (let i = 0; i < paths.length; i++) {
    const p = paths[i];
    if (p && !emojiCache.has(p) && !pendingRequests.has(p) && !preloadQueuedSet.has(p)) {
      missing.push(p);
    }
  }
  if (missing.length === 0) return;

  const immediateChunk = missing.slice(0, 24);
  if (typeof window !== 'undefined' && (window as any).orbita?.batchLoadTgs) {
    (window as any).orbita.batchLoadTgs(immediateChunk).catch(() => {});
  }
  for (let i = 0; i < immediateChunk.length; i++) {
    preloadAnimatedEmoji(immediateChunk[i]);
  }
}

if (typeof document !== 'undefined') {
  document.addEventListener('visibilitychange', () => {
    if (document.hidden) {
      if (!hiddenClearTimer) {
        hiddenClearTimer = setTimeout(() => {
          hiddenClearTimer = null;
          if (document.hidden) {
            pruneAnimatedEmojiCache(IDLE_PRUNE_TARGET);
          }
        }, HIDDEN_CLEAR_DELAY_MS);
      }
    } else {
      if (hiddenClearTimer) {
        clearTimeout(hiddenClearTimer);
        hiddenClearTimer = null;
      }
    }
  });
}

if (typeof window !== 'undefined') {
  window.addEventListener('orbita:app-visibility', (event: Event) => {
    const customEvent = event as CustomEvent<{ visible: boolean }>;
    if (customEvent.detail && !customEvent.detail.visible) {
      pruneAnimatedEmojiCache(IDLE_PRUNE_TARGET);
    }
  });
}
