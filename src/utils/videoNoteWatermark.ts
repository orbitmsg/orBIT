function cubicBezier(t: number, p1x: number, p1y: number, p2x: number, p2y: number): number {
  const cx = 3 * p1x;
  const bx = 3 * (p2x - p1x) - cx;
  const ax = 1 - cx - bx;
  const cy = 3 * p1y;
  const by = 3 * (p2y - p1y) - cy;
  const ay = 1 - cy - by;
  let u = t;
  for (let i = 0; i < 6; i++) {
    const x = ((ax * u + bx) * u + cx) * u - t;
    const dx = (3 * ax * u + 2 * bx) * u + cx;
    if (Math.abs(dx) < 1e-5) break;
    u -= x / dx;
  }
  u = Math.max(0, Math.min(1, u));
  return ((ay * u + by) * u + cy) * u;
}

function drawRoundedRect(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number
): void {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.lineTo(x + w - r, y);
  ctx.quadraticCurveTo(x + w, y, x + w, y + r);
  ctx.lineTo(x + w, y + h - r);
  ctx.quadraticCurveTo(x + w, y + h, x + w - r, y + h);
  ctx.lineTo(x + r, y + h);
  ctx.quadraticCurveTo(x, y + h, x, y + h - r);
  ctx.lineTo(x, y + r);
  ctx.quadraticCurveTo(x, y, x + r, y);
  ctx.closePath();
  ctx.fill();
}

function drawGrayOrbitIcon(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  size: number,
  phase = 0
): void {
  const scale = size / 740;
  ctx.save();
  ctx.translate(x, y);
  ctx.scale(scale, scale);
  ctx.translate(-140, -150);

  ctx.fillStyle = '#ffffff';

  const p1 = new Path2D('M 678.5 239.0 A 340 340 0 1 0 816.0 376.5 L 780.7 411.8 A 290 290 0 1 1 643.2 274.3 Z');
  ctx.fill(p1);

  const p2 = new Path2D('M 603.7 313.8 A 240 240 0 1 0 741.2 451.3 L 705.2 487.3 A 190 190 0 1 1 567.7 349.8 Z');
  ctx.fill(p2);

  let prog = 0;
  if (phase > 0.15 && phase < 0.8) {
    prog = cubicBezier((phase - 0.15) / 0.65, 0.25, 0.1, 0.25, 1);
  } else if (phase >= 0.8) {
    prog = 1;
  }

  const dx = 85 * prog;
  const dy = -85 * prog;

  const blocks = [
    { x: 520, y: 440, alpha: prog },
    { x: 605, y: 355, alpha: 1 },
    { x: 690, y: 270, alpha: 1 },
    { x: 775, y: 185, alpha: 1 - prog },
  ];

  for (const b of blocks) {
    if (b.alpha <= 0.01) continue;
    ctx.fillStyle = `rgba(255, 255, 255, ${b.alpha.toFixed(3)})`;
    drawRoundedRect(ctx, b.x + dx, b.y + dy, 85, 85, 5);
  }

  ctx.restore();
}

function drawCurvedOrbitText(
  ctx: CanvasRenderingContext2D,
  cx: number,
  cy: number,
  radius: number,
  size: number
): void {
  const text = 'orBIT';
  const fontSize = Math.max(12, Math.round(size * 0.036));
  const charStepAngle = 0.058;
  const centerAngle = Math.PI * 0.25;
  const startAngle = centerAngle + ((text.length - 1) * charStepAngle) / 2;

  ctx.save();
  ctx.font = `700 ${fontSize}px -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif`;
  ctx.fillStyle = '#e5e7eb';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';

  for (let i = 0; i < text.length; i++) {
    const angle = startAngle - i * charStepAngle;
    const x = cx + Math.cos(angle) * radius;
    const y = cy + Math.sin(angle) * radius;

    ctx.save();
    ctx.translate(x, y);
    ctx.rotate(angle - Math.PI / 2);
    ctx.fillText(text[i], 0, 0);
    ctx.restore();
  }

  ctx.restore();
}

function paintWatermarkOverlay(
  ctx: CanvasRenderingContext2D,
  size: number,
  includeLogo = false,
  phase = 0
): void {
  const cx = size / 2;
  const cy = size / 2;
  const circleRadius = size * 0.49;

  if (includeLogo) {
    const logoSize = Math.round(size * 0.11);
    const pad = Math.round(size * 0.035);
    drawGrayOrbitIcon(ctx, pad, size - pad - logoSize, logoSize, phase);
  }

  drawCurvedOrbitText(ctx, cx, cy, circleRadius + size * 0.042, size);
}

export async function createVideoNoteOverlayPng(size = 720): Promise<Uint8Array> {
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('Canvas 2D unavailable');
  ctx.imageSmoothingEnabled = true;
  ctx.imageSmoothingQuality = 'high';

  paintWatermarkOverlay(ctx, size, false);

  const blob = await new Promise<Blob>((resolve, reject) => {
    canvas.toBlob((b) => (b ? resolve(b) : reject(new Error('toBlob failed'))), 'image/png');
  });
  return new Uint8Array(await blob.arrayBuffer());
}

export async function createCircleAlphaPng(size = 720): Promise<Uint8Array> {
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('Canvas 2D unavailable');

  ctx.fillStyle = '#000000';
  ctx.fillRect(0, 0, size, size);
  ctx.fillStyle = '#ffffff';
  ctx.beginPath();
  ctx.arc(size / 2, size / 2, size * 0.49, 0, Math.PI * 2);
  ctx.fill();

  const blob = await new Promise<Blob>((resolve, reject) => {
    canvas.toBlob((b) => (b ? resolve(b) : reject(new Error('toBlob failed'))), 'image/png');
  });
  return new Uint8Array(await blob.arrayBuffer());
}

export async function createAnimatedLogoFrames(logoSize = 80, frameCount = 24): Promise<Uint8Array[]> {
  const canvas = document.createElement('canvas');
  canvas.width = logoSize;
  canvas.height = logoSize;
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('Canvas 2D unavailable');
  ctx.imageSmoothingEnabled = true;
  ctx.imageSmoothingQuality = 'high';

  const frames: Uint8Array[] = [];
  for (let i = 0; i < frameCount; i++) {
    ctx.clearRect(0, 0, logoSize, logoSize);
    drawGrayOrbitIcon(ctx, 0, 0, logoSize, i / frameCount);
    const blob = await new Promise<Blob>((resolve, reject) => {
      canvas.toBlob((b) => (b ? resolve(b) : reject(new Error('toBlob failed'))), 'image/png');
    });
    frames.push(new Uint8Array(await blob.arrayBuffer()));
  }
  return frames;
}

export async function renderVideoNoteWithWatermark(
  inputBuffer: ArrayBuffer,
  mimeHint = 'video/mp4'
): Promise<{ buffer: ArrayBuffer; ext: string }> {
  if (typeof window !== 'undefined' && (window as any).orbita?.watermarkVideoNote) {
    try {
      const [overlayPng, logoFrames, alphaMaskPng] = await Promise.all([
        createVideoNoteOverlayPng(720),
        createAnimatedLogoFrames(80, 24),
        createCircleAlphaPng(720),
      ]);
      const res = await (window as any).orbita.watermarkVideoNote({
        videoData: new Uint8Array(inputBuffer),
        overlayPng,
        logoFrames,
        alphaMaskPng,
      });
      if (res?.success && res.buffer) {
        const u8 = res.buffer instanceof Uint8Array ? res.buffer : new Uint8Array(res.buffer);
        return { buffer: u8.buffer.slice(u8.byteOffset, u8.byteOffset + u8.byteLength), ext: 'mp4' };
      }
    } catch {}
  }

  const inputBlob = new Blob([inputBuffer], { type: mimeHint });
  const srcUrl = URL.createObjectURL(inputBlob);

  try {
    const video = document.createElement('video');
    video.src = srcUrl;
    video.playsInline = true;
    video.muted = false;
    video.volume = 0.0001;
    video.preload = 'auto';

    await new Promise<void>((resolve, reject) => {
      video.onloadedmetadata = () => resolve();
      video.onerror = () => reject(new Error('Video load error'));
      setTimeout(() => reject(new Error('Video load timeout')), 8000);
    });

    const rawW = video.videoWidth || 384;
    const rawH = video.videoHeight || 384;
    const size = Math.min(480, Math.max(240, Math.min(rawW, rawH)));

    const canvas = document.createElement('canvas');
    canvas.width = size;
    canvas.height = size;
    const ctx = canvas.getContext('2d');
    if (!ctx) throw new Error('Canvas 2D unavailable');

    const stream = canvas.captureStream(30);
    try {
      const vidStream = (video as any).captureStream ? (video as any).captureStream() : (video as any).mozCaptureStream?.();
      if (vidStream) {
        vidStream.getAudioTracks().forEach((t: MediaStreamTrack) => stream.addTrack(t));
      }
    } catch {}

    const preferredMimes = [
      'video/mp4;codecs=avc1,mp4a',
      'video/mp4',
      'video/webm;codecs=vp9,opus',
      'video/webm;codecs=vp8,opus',
      'video/webm',
    ];
    const chosenMime = preferredMimes.find((m) => MediaRecorder.isTypeSupported(m)) || 'video/webm';
    const ext = chosenMime.includes('mp4') ? 'mp4' : 'webm';

    const recorder = new MediaRecorder(stream, {
      mimeType: chosenMime,
      videoBitsPerSecond: 1_500_000,
    });
    const chunks: Blob[] = [];
    recorder.ondataavailable = (ev) => {
      if (ev.data && ev.data.size > 0) chunks.push(ev.data);
    };

    const donePromise = new Promise<ArrayBuffer>((resolve, reject) => {
      recorder.onstop = async () => {
        try {
          const outBlob = new Blob(chunks, { type: chosenMime });
          resolve(await outBlob.arrayBuffer());
        } catch (err) {
          reject(err);
        }
      };
      recorder.onerror = () => reject(new Error('Recorder failed'));
    });

    let rafId = 0;
    const drawFrame = () => {
      ctx.clearRect(0, 0, size, size);
      const scale = Math.max(size / rawW, size / rawH);
      const dw = rawW * scale;
      const dh = rawH * scale;
      const dx = (size - dw) / 2;
      const dy = (size - dh) / 2;

      ctx.save();
      ctx.filter = 'blur(22px) brightness(0.42)';
      ctx.drawImage(video, dx, dy, dw, dh);
      ctx.restore();

      ctx.save();
      ctx.beginPath();
      ctx.arc(size / 2, size / 2, size * 0.49, 0, Math.PI * 2);
      ctx.closePath();
      ctx.clip();
      ctx.drawImage(video, dx, dy, dw, dh);
      ctx.restore();

      paintWatermarkOverlay(ctx, size, true, (video.currentTime || 0) % 1);

      if (!video.paused && !video.ended) {
        rafId = requestAnimationFrame(drawFrame);
      }
    };

    recorder.start(100);
    await video.play();
    rafId = requestAnimationFrame(drawFrame);

    await new Promise<void>((resolve) => {
      video.onended = () => resolve();
      setTimeout(resolve, Math.min(65000, Math.max(3000, (video.duration || 10) * 1000 + 800)));
    });

    cancelAnimationFrame(rafId);
    drawFrame();
    if (recorder.state !== 'inactive') {
      recorder.stop();
    }

    const outBuffer = await donePromise;
    return { buffer: outBuffer, ext };
  } finally {
    URL.revokeObjectURL(srcUrl);
  }
}
