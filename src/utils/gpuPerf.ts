function isSoftwareOrVirtualGpu(): boolean {
  if (typeof window === 'undefined' || typeof document === 'undefined') return false;
  try {
    const cores = navigator.hardwareConcurrency || 0;
    const mem = (navigator as any).deviceMemory || 0;
    if ((cores > 0 && cores <= 4) || (mem > 0 && mem <= 4)) {
      return true;
    }

    const canvas = document.createElement('canvas');
    const gl =
      canvas.getContext('webgl2', { failIfMajorPerformanceCaveat: false }) ||
      canvas.getContext('webgl', { failIfMajorPerformanceCaveat: false }) ||
      canvas.getContext('experimental-webgl');

    if (!gl) return true;

    const webgl = gl as WebGLRenderingContext;
    const dbg = webgl.getExtension('WEBGL_debug_renderer_info');
    const renderer = dbg
      ? String(webgl.getParameter(dbg.UNMASKED_RENDERER_WEBGL) || '')
      : String(webgl.getParameter(webgl.RENDERER) || '');

    if (/swiftshader|llvmpipe|softpipe|basic render|software|virtualbox|vmware|qemu|virgl|parallels|gdi generic/i.test(renderer)) {
      return true;
    }
  } catch {
    return true;
  }
  return false;
}

export function initAdaptiveGpuPerformance(): () => void {
  if (typeof document === 'undefined') return () => {};

  const applyLowGpu = () => {
    document.documentElement.classList.add('orbita-low-gpu');
  };

  if (isSoftwareOrVirtualGpu()) {
    applyLowGpu();
    return () => {};
  }

  let rafId = 0;
  let lastTime = performance.now();
  let slowFrames = 0;
  let checks = 0;
  let stopped = false;

  const sampleFrame = (now: number) => {
    if (stopped) return;
    const delta = now - lastTime;
    lastTime = now;
    checks++;

    if (document.visibilityState === 'visible' && delta > 55 && delta < 500) {
      slowFrames++;
      if (slowFrames >= 8) {
        applyLowGpu();
        stopped = true;
        return;
      }
    } else if (delta <= 25 && slowFrames > 0) {
      slowFrames--;
    }

    if (checks < 180) {
      rafId = requestAnimationFrame(sampleFrame);
    }
  };

  rafId = requestAnimationFrame(sampleFrame);

  return () => {
    stopped = true;
    if (rafId) cancelAnimationFrame(rafId);
  };
}
