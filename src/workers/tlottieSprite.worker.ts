type TLottieExports = WebAssembly.Exports & {
  memory: WebAssembly.Memory;
  tlottie_alloc: (length: number) => number;
  tlottie_free: (pointer: number, length: number) => void;
  tlottie_new_with_options: (
    pointer: number,
    length: number,
    fitzModifier: number,
    replacementsPointer: number,
    replacementsLength: number
  ) => number;
  tlottie_drop: (handle: number) => void;
  tlottie_frame_rate: (handle: number) => number;
  tlottie_frame_count: (handle: number) => number;
  tlottie_render: (
    handle: number,
    frame: number,
    width: number,
    height: number,
    antialias: number
  ) => number;
};

const MAX_ATLAS_FRAMES = 96;
const ATLAS_COLS = 12;
const RECYCLE_HEAP_BYTES = 32 * 1024 * 1024;

const encoder = new TextEncoder();
const workerScope = self as unknown as {
  onmessage: ((e: MessageEvent) => void) | null;
  postMessage: (message: unknown, transfer?: Transferable[]) => void;
};

let wasmModule: WebAssembly.Module | null = null;
let wasmExports: TLottieExports | null = null;
let reusableCanvas: OffscreenCanvas | null = null;
let reusableImageData: ImageData | null = null;

function ensureInstance(): TLottieExports | null {
  if (!wasmModule) return null;
  if (!wasmExports) {
    wasmExports = new WebAssembly.Instance(wasmModule, {}).exports as TLottieExports;
  }
  return wasmExports;
}

function maybeRecycleHeap(): void {
  if (!wasmModule || !wasmExports) return;
  if (wasmExports.memory.buffer.byteLength > RECYCLE_HEAP_BYTES) {
    wasmExports = new WebAssembly.Instance(wasmModule, {}).exports as TLottieExports;
  }
}

function getOffscreen(width: number, height: number): { canvas: OffscreenCanvas; ctx: OffscreenCanvasRenderingContext2D } | null {
  if (typeof OffscreenCanvas === 'undefined') return null;
  if (!reusableCanvas) {
    reusableCanvas = new OffscreenCanvas(width, height);
  } else if (reusableCanvas.width !== width || reusableCanvas.height !== height) {
    reusableCanvas.width = width;
    reusableCanvas.height = height;
  }
  const ctx = reusableCanvas.getContext('2d');
  if (!ctx) return null;
  ctx.clearRect(0, 0, width, height);
  return { canvas: reusableCanvas, ctx };
}

function renderAtlas(
  jsonString: string,
  cellPx: number,
  maxFramesLimit?: number
): { bitmap: ImageBitmap; cellPx: number; atlasCols: number; frameCount: number; frameDurationMs: number } | null {
  const exports = ensureInstance();
  if (!exports) return null;

  const bytes = encoder.encode(jsonString);
  const strPtr = exports.tlottie_alloc(bytes.length);
  if (!strPtr) return null;

  let animPtr = 0;
  try {
    new Uint8Array(exports.memory.buffer, strPtr, bytes.length).set(bytes);
    animPtr = exports.tlottie_new_with_options(strPtr, bytes.length, 0, 0, 0);
  } finally {
    exports.tlottie_free(strPtr, bytes.length);
  }

  if (!animPtr) return null;

  try {
    const rawFrameCount = Math.max(1, exports.tlottie_frame_count(animPtr) || 1);
    const fps = Math.max(15, Math.min(120, exports.tlottie_frame_rate(animPtr) || 60));

    const cap = maxFramesLimit && maxFramesLimit > 0 ? maxFramesLimit : MAX_ATLAS_FRAMES;
    const frameCount = rawFrameCount <= cap ? rawFrameCount : cap;
    const durationMs = Math.max(200, Math.round((rawFrameCount / fps) * 1000));
    const frameDurationMs = frameCount > 1 ? durationMs / frameCount : 1000;

    const cols = Math.min(ATLAS_COLS, frameCount);
    const rows = Math.ceil(frameCount / cols);
    const offscreen = getOffscreen(cols * cellPx, rows * cellPx);
    if (!offscreen) return null;

    if (!reusableImageData || reusableImageData.width !== cellPx || reusableImageData.height !== cellPx) {
      reusableImageData = new ImageData(cellPx, cellPx);
    }

    const byteCount = cellPx * cellPx * 4;
    for (let i = 0; i < frameCount; i++) {
      const srcFrame = frameCount > 1 && rawFrameCount > 1
        ? Math.round((i / (frameCount - 1)) * (rawFrameCount - 1))
        : 0;
      const rgbaPtr = exports.tlottie_render(animPtr, srcFrame, cellPx, cellPx, 1);
      if (!rgbaPtr) continue;
      const slice = new Uint8Array(exports.memory.buffer, rgbaPtr, byteCount);
      reusableImageData.data.set(slice);
      const col = i % cols;
      const row = (i / cols) | 0;
      offscreen.ctx.putImageData(reusableImageData, col * cellPx, row * cellPx);
    }

    const bitmap = offscreen.canvas.transferToImageBitmap();
    return {
      bitmap,
      cellPx,
      atlasCols: cols,
      frameCount,
      frameDurationMs,
    };
  } finally {
    exports.tlottie_drop(animPtr);
    maybeRecycleHeap();
  }
}

workerScope.onmessage = (event: MessageEvent) => {
  const data = event.data;
  if (!data) return;

  if (data.type === 'init') {
    if (data.wasmModule instanceof WebAssembly.Module) {
      wasmModule = data.wasmModule;
      wasmExports = null;
      workerScope.postMessage({ type: 'ready' });
    } else if (data.wasmBuffer instanceof ArrayBuffer) {
      WebAssembly.compile(data.wasmBuffer)
        .then((mod) => {
          wasmModule = mod;
          wasmExports = null;
          workerScope.postMessage({ type: 'ready' });
        })
        .catch(() => {
          workerScope.postMessage({ type: 'init_error' });
        });
    }
    return;
  }

  if (data.type === 'bake') {
    const { taskId, url, cacheKey, jsonString, cellPx, maxFrames } = data;
    try {
      const result = renderAtlas(jsonString, cellPx, maxFrames);
      if (result) {
        workerScope.postMessage(
          {
            type: 'baked',
            taskId,
            url,
            cacheKey,
            bitmap: result.bitmap,
            cellPx: result.cellPx,
            atlasCols: result.atlasCols,
            frameCount: result.frameCount,
            frameDurationMs: result.frameDurationMs,
          },
          [result.bitmap]
        );
        return;
      }
    } catch {}
    workerScope.postMessage({ type: 'failed', taskId, url, cacheKey });
  }
};

export {};
