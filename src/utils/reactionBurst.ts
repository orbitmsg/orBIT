interface BurstPoint {
  x: number;
  y: number;
}

const BURST_STYLES_ID = 'orbita-reaction-burst-styles';

function ensureBurstStyles(): void {
  if (typeof document === 'undefined' || document.getElementById(BURST_STYLES_ID)) return;
  const style = document.createElement('style');
  style.id = BURST_STYLES_ID;
  style.textContent = `
    @keyframes tgReactionParticle {
      0% {
        transform: translate3d(-50%, -50%, 0) scale(0.2);
        opacity: 0.95;
      }
      38% {
        transform: translate3d(calc(-50% + var(--tx)), calc(-50% + var(--ty)), 0) scale(var(--scale, 0.85));
        opacity: 1;
      }
      100% {
        transform: translate3d(calc(-50% + var(--tx) * 1.25), calc(-50% + var(--ty) + var(--fall)), 0) scale(0.2);
        opacity: 0;
      }
    }
    @keyframes tgReactionShockwave {
      0% {
        transform: translate(-50%, -50%) scale(0.3);
        opacity: 0.85;
      }
      100% {
        transform: translate(-50%, -50%) scale(2.2);
        opacity: 0;
      }
    }
    @keyframes tgReactionSparkle {
      0% {
        transform: translate(-50%, -50%) scale(0);
        opacity: 1;
      }
      50% {
        opacity: 1;
      }
      100% {
        transform: translate(calc(-50% + var(--stx)), calc(-50% + var(--sty))) scale(1);
        opacity: 0;
      }
    }
    .orbita-reaction-burst-container {
      position: fixed;
      left: 0;
      top: 0;
      width: 100vw;
      height: 100vh;
      pointer-events: none;
      z-index: 999999;
      overflow: hidden;
    }
    .orbita-reaction-particle-emoji {
      position: absolute;
      pointer-events: none;
      user-select: none;
      will-change: transform, opacity;
      line-height: 1;
      animation: tgReactionParticle 620ms cubic-bezier(0.18, 0.89, 0.32, 1) forwards;
    }
    .orbita-reaction-shockwave {
      position: absolute;
      border-radius: 50%;
      border: 2px solid rgba(255, 215, 0, 0.75);
      box-shadow: 0 0 16px rgba(255, 215, 0, 0.45);
      pointer-events: none;
      animation: tgReactionShockwave 420ms cubic-bezier(0.1, 0.8, 0.3, 1) forwards;
      will-change: transform, opacity;
    }
    .orbita-reaction-sparkle {
      position: absolute;
      border-radius: 50%;
      pointer-events: none;
      animation: tgReactionSparkle 500ms cubic-bezier(0.16, 1, 0.3, 1) forwards;
      will-change: transform, opacity;
    }
  `;
  document.head.appendChild(style);
}

const TG_PLACEHOLDER_VECTORS = [
  { dx: -22, dy: -68, fall: 40, scale: 0.85, delay: 0 },
  { dx: 45, dy: -80, fall: 46, scale: 0.95, delay: 15 },
  { dx: -68, dy: -58, fall: 34, scale: 0.8, delay: 25 },
  { dx: -44, dy: -86, fall: 50, scale: 0.9, delay: 35 },
  { dx: 62, dy: -92, fall: 44, scale: 0.88, delay: 45 },
  { dx: -4, dy: -102, fall: 54, scale: 1.0, delay: 20 },
  { dx: 30, dy: -74, fall: 38, scale: 0.82, delay: 30 },
];

const SPARKLE_COLORS = ['#FFD700', '#FFA500', '#FF69B4', '#A855F7', '#38BDF8', '#34D399', '#F43F5E'];

export function playTelegramReactionFlight(
  emoji: string,
  fromRect?: { left: number; top: number; width: number; height: number } | null,
  targetEl?: HTMLElement | null
): void {
  if (typeof window === 'undefined' || typeof document === 'undefined') return;

  let toRect = { left: window.innerWidth / 2, top: window.innerHeight / 2, width: 28, height: 28 };
  if (targetEl) {
    const r = targetEl.getBoundingClientRect();
    if (r.width > 0 && r.height > 0) {
      toRect = { left: r.left, top: r.top, width: r.width, height: r.height };
    }
  }

  if (!fromRect) {
    playReactionBurst(emoji, targetEl, { x: toRect.left + toRect.width / 2, y: toRect.top + toRect.height / 2 });
    return;
  }

  const DURATION = 300;
  const ELEVATION = 35;
  const startX = fromRect.left + fromRect.width / 2;
  const startY = fromRect.top + fromRect.height / 2;
  const endX = toRect.left + toRect.width / 2;
  const endY = toRect.top + toRect.height / 2;

  const flight = document.createElement('div');
  flight.style.position = 'fixed';
  flight.style.left = '0';
  flight.style.top = '0';
  flight.style.zIndex = '999999';
  flight.style.pointerEvents = 'none';
  flight.style.userSelect = 'none';

  const emojiEl = document.createElement('div');
  emojiEl.textContent = emoji;
  const initSize = Math.max(24, Math.min(36, fromRect.width));
  emojiEl.style.fontSize = `${initSize}px`;
  emojiEl.style.lineHeight = '1';
  emojiEl.style.transformOrigin = 'center center';
  emojiEl.className = 'emoji-font';
  flight.appendChild(emojiEl);
  document.body.appendChild(flight);

  const b = 4 * (startY - ELEVATION - startY) - (endY - startY);
  const a = endY - startY - b;

  const STEPS = 16;
  const keyframes: Keyframe[] = [];
  for (let i = 0; i <= STEPS; i++) {
    const t = i / STEPS;
    const curX = startX + (endX - startX) * t;
    const curY = startY + b * t + a * t * t;
    const scale = 1.05 - 0.22 * t;
    keyframes.push({
      transform: `translate3d(${curX - initSize / 2}px, ${curY - initSize / 2}px, 0) scale(${scale})`,
      opacity: t > 0.9 ? (1 - t) / 0.1 : 1,
      offset: t,
    });
  }

  const anim = flight.animate(keyframes, {
    duration: DURATION,
    easing: 'linear',
    fill: 'forwards',
  });

  anim.onfinish = () => {
    if (flight.parentNode) {
      flight.parentNode.removeChild(flight);
    }
    playReactionBurst(emoji, targetEl, { x: endX, y: endY });
  };
}

export function playReactionBurst(emoji: string, targetEl?: HTMLElement | null, point?: BurstPoint): void {
  if (typeof window === 'undefined' || typeof document === 'undefined') return;

  ensureBurstStyles();

  let cx = point?.x ?? 0;
  let cy = point?.y ?? 0;

  if (targetEl) {
    const rect = targetEl.getBoundingClientRect();
    if (rect.width > 0 && rect.height > 0) {
      cx = rect.left + rect.width / 2;
      cy = rect.top + rect.height / 2;
    }
    if (targetEl.hasAttribute('data-reaction-emoji') || targetEl.classList.contains('reaction-badge')) {
      try {
        targetEl.animate(
          [
            { transform: 'scale(1)' },
            { transform: 'scale(1.28)' },
            { transform: 'scale(0.92)' },
            { transform: 'scale(1.06)' },
            { transform: 'scale(1)' },
          ],
          { duration: 320, easing: 'cubic-bezier(0.16, 1, 0.3, 1)' }
        );
      } catch {}
    }
  }

  if (cx === 0 && cy === 0) {
    cx = window.innerWidth / 2;
    cy = window.innerHeight / 2;
  }

  const container = document.createElement('div');
  container.className = 'orbita-reaction-burst-container';

  const shockwave = document.createElement('div');
  shockwave.className = 'orbita-reaction-shockwave';
  shockwave.style.left = `${cx}px`;
  shockwave.style.top = `${cy}px`;
  shockwave.style.width = '32px';
  shockwave.style.height = '32px';
  container.appendChild(shockwave);

  for (let i = 0; i < TG_PLACEHOLDER_VECTORS.length; i++) {
    const v = TG_PLACEHOLDER_VECTORS[i];
    const particle = document.createElement('div');
    particle.className = 'orbita-reaction-particle-emoji emoji-font';
    particle.textContent = emoji;
    particle.style.left = `${cx}px`;
    particle.style.top = `${cy}px`;
    particle.style.fontSize = '20px';
    particle.style.setProperty('--tx', `${v.dx}px`);
    particle.style.setProperty('--ty', `${v.dy}px`);
    particle.style.setProperty('--fall', `${v.fall}px`);
    particle.style.setProperty('--scale', `${v.scale}`);
    particle.style.animationDelay = `${v.delay}ms`;
    container.appendChild(particle);
  }

  const sparkleCount = 8;
  for (let i = 0; i < sparkleCount; i++) {
    const spark = document.createElement('div');
    spark.className = 'orbita-reaction-sparkle';
    spark.style.left = `${cx}px`;
    spark.style.top = `${cy}px`;

    const angle = (i / sparkleCount) * Math.PI * 2 + (Math.random() - 0.5) * 0.5;
    const dist = 28 + Math.random() * 32;
    const stx = Math.cos(angle) * dist;
    const sty = Math.sin(angle) * dist;
    const size = 3.5 + Math.random() * 3.5;
    const color = SPARKLE_COLORS[Math.floor(Math.random() * SPARKLE_COLORS.length)];

    spark.style.width = `${size.toFixed(1)}px`;
    spark.style.height = `${size.toFixed(1)}px`;
    spark.style.backgroundColor = color;
    spark.style.boxShadow = `0 0 8px ${color}`;
    spark.style.setProperty('--stx', `${stx.toFixed(1)}px`);
    spark.style.setProperty('--sty', `${sty.toFixed(1)}px`);

    container.appendChild(spark);
  }

  document.body.appendChild(container);

  setTimeout(() => {
    if (container.parentNode) {
      container.parentNode.removeChild(container);
    }
  }, 750);
}
