export interface PassportCardRenderOptions {
  name: string;
  id: string;
  username?: string;
  avatarUrl?: string | null;
  accentColor?: string;
}

const drawRoundedRectPath = (
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number
) => {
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
};

const drawOrbitaLogoMark = (
  ctx: CanvasRenderingContext2D,
  cx: number,
  cy: number,
  scale: number,
  fillStyle: string
) => {
  ctx.save();
  ctx.translate(cx - 500 * scale, cy - 500 * scale);
  ctx.scale(scale, scale);
  ctx.fillStyle = fillStyle;
  ctx.fill(new Path2D('M 678.5 239.0 A 340 340 0 1 0 816.0 376.5 L 780.7 411.8 A 290 290 0 1 1 643.2 274.3 Z'));
  ctx.fill(new Path2D('M 603.7 313.8 A 240 240 0 1 0 741.2 451.3 L 705.2 487.3 A 190 190 0 1 1 567.7 349.8 Z'));
  ctx.fillRect(605, 355, 85, 85);
  ctx.fillRect(690, 270, 85, 85);
  ctx.fillRect(775, 185, 85, 85);
  ctx.restore();
};

const loadImageSafe = (src: string): Promise<HTMLImageElement | null> =>
  new Promise((resolve) => {
    const img = new Image();
    if (!src.startsWith('data:') && !src.startsWith('blob:')) {
      img.crossOrigin = 'anonymous';
    }
    const timer = setTimeout(() => resolve(null), 3000);
    img.onload = () => {
      clearTimeout(timer);
      resolve(img.naturalWidth > 0 ? img : null);
    };
    img.onerror = () => {
      clearTimeout(timer);
      resolve(null);
    };
    img.src = src;
  });

export async function renderPassportCardToPngBlob(
  options: PassportCardRenderOptions
): Promise<Blob | null> {
  const width = 980;
  const height = 640;
  const cardW = 700;
  const cardH = 420;
  const cardX = -cardW / 2;
  const cardY = -cardH / 2;
  const radius = 34;

  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d');
  if (!ctx) return null;

  ctx.clearRect(0, 0, width, height);

  const avatarImg = options.avatarUrl ? await loadImageSafe(options.avatarUrl) : null;
  const accent = (options.accentColor || '#7C3AED').trim() || '#7C3AED';

  ctx.save();
  ctx.translate(width / 2, height / 2 - 4);
  ctx.rotate(-0.085);
  ctx.transform(1, 0.04, -0.06, 0.94, 0, 0);

  ctx.save();
  ctx.shadowColor = 'rgba(0, 0, 0, 0.52)';
  ctx.shadowBlur = 46;
  ctx.shadowOffsetX = 10;
  ctx.shadowOffsetY = 26;
  drawRoundedRectPath(ctx, cardX, cardY, cardW, cardH, radius);
  ctx.fillStyle = '#120f1e';
  ctx.fill();
  ctx.restore();

  ctx.save();
  drawRoundedRectPath(ctx, cardX, cardY, cardW, cardH, radius);
  ctx.clip();

  const bgGrad = ctx.createLinearGradient(cardX, cardY, cardX + cardW, cardY + cardH);
  bgGrad.addColorStop(0, accent);
  bgGrad.addColorStop(0.52, '#1c1633');
  bgGrad.addColorStop(1, '#090711');
  ctx.fillStyle = bgGrad;
  ctx.fillRect(cardX, cardY, cardW, cardH);

  const darkOverlay = ctx.createLinearGradient(cardX, cardY, cardX + cardW, cardY + cardH);
  darkOverlay.addColorStop(0, 'rgba(14, 11, 24, 0.24)');
  darkOverlay.addColorStop(1, 'rgba(9, 7, 17, 0.45)');
  ctx.fillStyle = darkOverlay;
  ctx.fillRect(cardX, cardY, cardW, cardH);

  ctx.strokeStyle = 'rgba(248, 227, 161, 0.06)';
  ctx.lineWidth = 1.2;
  for (let y = cardY; y <= cardY + cardH + 24; y += 26) {
    ctx.beginPath();
    for (let x = cardX; x <= cardX + cardW; x += 24) {
      if (x === cardX) ctx.moveTo(x, y);
      else ctx.quadraticCurveTo(x - 12, y - 10, x, y);
    }
    ctx.stroke();
  }

  for (let gx = cardX - 40; gx <= cardX + cardW + 40; gx += 76) {
    for (let gy = cardY - 40; gy <= cardY + cardH + 40; gy += 76) {
      drawOrbitaLogoMark(ctx, gx, gy, 0.044, 'rgba(255, 255, 255, 0.075)');
    }
  }

  const ringCx = cardX + cardW * 0.84;
  const ringCy = cardY + cardH * 0.54;
  [132, 174, 218, 262].forEach((r, idx) => {
    ctx.beginPath();
    ctx.arc(ringCx, ringCy, r, 0, Math.PI * 2);
    ctx.strokeStyle = idx % 2 === 0 ? 'rgba(248, 227, 161, 0.16)' : 'rgba(255, 255, 255, 0.08)';
    ctx.lineWidth = 1.2;
    ctx.stroke();
  });

  drawOrbitaLogoMark(ctx, cardX + cardW - 96, cardY + cardH - 92, 0.36, 'rgba(248, 227, 161, 0.18)');

  const prismGrad = ctx.createLinearGradient(cardX, cardY, cardX + cardW, cardY + cardH);
  prismGrad.addColorStop(0.15, 'rgba(255, 255, 255, 0)');
  prismGrad.addColorStop(0.35, 'rgba(248, 227, 161, 0.14)');
  prismGrad.addColorStop(0.5, 'rgba(167, 139, 250, 0.14)');
  prismGrad.addColorStop(0.65, 'rgba(56, 189, 248, 0.1)');
  prismGrad.addColorStop(0.85, 'rgba(255, 255, 255, 0)');
  ctx.fillStyle = prismGrad;
  ctx.fillRect(cardX, cardY, cardW, cardH);

  drawRoundedRectPath(ctx, cardX + 16, cardY + 16, cardW - 32, cardH - 32, 22);
  ctx.strokeStyle = 'rgba(248, 227, 161, 0.18)';
  ctx.lineWidth = 1.4;
  ctx.stroke();

  ctx.fillStyle = 'rgba(255, 255, 255, 0.94)';
  ctx.font = '700 18px system-ui, -apple-system, Segoe UI, sans-serif';
  ctx.textBaseline = 'middle';
  ctx.fillText('orBIT PASSPORT', cardX + 38, cardY + 48);

  const badgeX = cardX + 210;
  const badgeY = cardY + 34;
  drawRoundedRectPath(ctx, badgeX, badgeY, 138, 26, 7);
  ctx.fillStyle = 'rgba(248, 227, 161, 0.16)';
  ctx.fill();
  ctx.strokeStyle = 'rgba(248, 227, 161, 0.36)';
  ctx.lineWidth = 1.2;
  ctx.stroke();
  ctx.fillStyle = '#f5d87d';
  ctx.font = '700 12px system-ui, -apple-system, Segoe UI, sans-serif';
  ctx.fillText('LIMITED EDITION', badgeX + 12, badgeY + 13.5);

  const chipX = cardX + cardW - 102;
  const chipY = cardY + 32;
  const chipGrad = ctx.createLinearGradient(chipX, chipY, chipX + 64, chipY + 44);
  chipGrad.addColorStop(0, '#f8e3a1');
  chipGrad.addColorStop(0.5, '#d4a342');
  chipGrad.addColorStop(1, '#f5d87d');
  drawRoundedRectPath(ctx, chipX, chipY, 64, 44, 10);
  ctx.fillStyle = chipGrad;
  ctx.fill();

  ctx.strokeStyle = 'rgba(90, 60, 12, 0.45)';
  ctx.lineWidth = 1.3;
  ctx.beginPath();
  ctx.moveTo(chipX, chipY + 15);
  ctx.lineTo(chipX + 64, chipY + 15);
  ctx.moveTo(chipX, chipY + 29);
  ctx.lineTo(chipX + 64, chipY + 29);
  ctx.moveTo(chipX + 22, chipY);
  ctx.lineTo(chipX + 22, chipY + 44);
  ctx.moveTo(chipX + 42, chipY);
  ctx.lineTo(chipX + 42, chipY + 44);
  ctx.stroke();

  const avCx = cardX + 94;
  const avCy = cardY + 196;
  const avR = 54;
  ctx.save();
  ctx.beginPath();
  ctx.arc(avCx, avCy, avR, 0, Math.PI * 2);
  ctx.clip();
  if (avatarImg) {
    const scale = Math.max((avR * 2) / avatarImg.naturalWidth, (avR * 2) / avatarImg.naturalHeight);
    const dw = avatarImg.naturalWidth * scale;
    const dh = avatarImg.naturalHeight * scale;
    ctx.drawImage(avatarImg, avCx - dw / 2, avCy - dh / 2, dw, dh);
  } else {
    ctx.fillStyle = '#10b981';
    ctx.fillRect(avCx - avR, avCy - avR, avR * 2, avR * 2);
    ctx.fillStyle = '#ffffff';
    ctx.font = '700 44px system-ui, -apple-system, Segoe UI, sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText((options.name || 'U').charAt(0).toUpperCase(), avCx, avCy + 2);
    ctx.textAlign = 'left';
  }
  ctx.restore();

  const textX = cardX + 178;
  ctx.fillStyle = 'rgba(255, 255, 255, 0.58)';
  ctx.font = '700 14px system-ui, -apple-system, Segoe UI, sans-serif';
  ctx.fillText('NAME', textX, cardY + 148);

  ctx.fillStyle = '#ffffff';
  ctx.font = '700 30px system-ui, -apple-system, Segoe UI, sans-serif';
  ctx.fillText(options.name || 'User', textX, cardY + 180);

  ctx.fillStyle = 'rgba(255, 255, 255, 0.58)';
  ctx.font = '700 14px system-ui, -apple-system, Segoe UI, sans-serif';
  ctx.fillText('ID', textX, cardY + 224);

  ctx.fillStyle = '#ffffff';
  ctx.font = '600 24px Consolas, Menlo, monospace';
  ctx.fillText(options.id || '', textX, cardY + 254);

  const divGrad = ctx.createLinearGradient(cardX + 36, 0, cardX + cardW - 36, 0);
  divGrad.addColorStop(0, 'rgba(255, 255, 255, 0)');
  divGrad.addColorStop(0.25, 'rgba(255, 255, 255, 0.26)');
  divGrad.addColorStop(0.75, 'rgba(255, 255, 255, 0.26)');
  divGrad.addColorStop(1, 'rgba(255, 255, 255, 0)');
  ctx.fillStyle = divGrad;
  ctx.fillRect(cardX + 36, cardY + cardH - 86, cardW - 72, 1.5);

  const cleanUser = (options.username || '').replace(/^@+/, '').trim();
  ctx.fillStyle = 'rgba(255, 255, 255, 0.45)';
  ctx.font = '500 16px Consolas, Menlo, monospace';
  ctx.fillText(`orBIT<<${(cleanUser || options.id || 'USER').toUpperCase()}<<`, cardX + 38, cardY + cardH - 46);

  if (cleanUser) {
    ctx.fillStyle = '#ffffff';
    ctx.font = 'italic 600 25px system-ui, -apple-system, Segoe UI, sans-serif';
    ctx.textAlign = 'right';
    ctx.fillText(`@${cleanUser}`, cardX + cardW - 38, cardY + cardH - 46);
    ctx.textAlign = 'left';
  }

  ctx.restore();
  ctx.restore();

  return new Promise((resolve) => {
    canvas.toBlob((blob) => resolve(blob), 'image/png');
  });
}
