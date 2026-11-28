function drawGrayOrbitLogo(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  size: number,
  timeSec: number
): void {
  const scale = size / 800;
  ctx.save();
  ctx.translate(x, y);
  ctx.scale(scale, scale);
  ctx.translate(-100, -100);

  const grayMain = 'rgba(165, 165, 172, 0.9)';
  const grayStroke = 'rgba(130, 130, 138, 0.7)';

  ctx.save();
  ctx.fillStyle = grayMain;
  ctx.strokeStyle = grayStroke;
  ctx.lineWidth = 5;

  const p1 = new Path2D('M 678.5 239.0 A 340 340 0 1 0 816.0 376.5 L 780.7 411.8 A 290 290 0 1 1 643.2 274.3 Z');
  ctx.fill(p1);
  ctx.stroke(p1);

  const p2 = new Path2D('M 603.7 313.8 A 240 240 0 1 0 741.2 451.3 L 705.2 487.3 A 190 190 0 1 1 567.7 349.8 Z');
  ctx.fill(p2);
  ctx.stroke(p2);

  const pulse1 = 0.65 + 0.35 * Math.sin(timeSec * 4.5);
  const pulse2 = 0.65 + 0.35 * Math.sin(timeSec * 4.5 + 1.1);
  const pulse3 = 0.65 + 0.35 * Math.sin(timeSec * 4.5 + 2.2);

  ctx.fillStyle = `rgba(190, 190, 196, ${pulse1.toFixed(2)})`;
  ctx.fillRect(605, 355, 85, 85);

  ctx.fillStyle = `rgba(190, 190, 196, ${pulse2.toFixed(2)})`;
  ctx.fillRect(690, 270, 85, 85);

  ctx.fillStyle = `rgba(190, 190, 196, ${pulse3.toFixed(2)})`;
  ctx.fillRect(775, 185, 85, 85);

  ctx.restore();
  ctx.restore();
}

export async function renderVideoNoteWithWatermark(
  inputBuffer: ArrayBuffer,
  mimeHint = 'video/mp4'
): Promise<{ buffer: ArrayBuffer; ext: string }> {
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

    const logoSize = Math.round(size * 0.13);
    const pad = Math.round(size * 0.045);
    const textFontSize = Math.max(11, Math.round(size * 0.038));
    let rafId = 0;

    const drawFrame = () => {
      ctx.clearRect(0, 0, size, size);

      ctx.save();
      ctx.fillStyle = '#0e0e11';
      ctx.fillRect(0, 0, size, size);

      ctx.beginPath();
      ctx.arc(size / 2, size / 2, size / 2 - 2, 0, Math.PI * 2);
      ctx.closePath();
      ctx.clip();

      const scale = Math.max(size / rawW, size / rawH);
      const dw = rawW * scale;
      const dh = rawH * scale;
      ctx.drawImage(video, (size - dw) / 2, (size - dh) / 2, dw, dh);
      ctx.restore();

      const t = video.currentTime || 0;
      const logoX = size - pad - logoSize;
      const logoY = size - pad - logoSize - textFontSize - 2;
      drawGrayOrbitLogo(ctx, logoX, logoY, logoSize, t);

      ctx.save();
      ctx.font = `600 ${textFontSize}px -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif`;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'top';
      ctx.fillStyle = 'rgba(170, 170, 178, 0.9)';
      ctx.fillText('orBIT', logoX + logoSize / 2, logoY + logoSize + 2);
      ctx.restore();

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
