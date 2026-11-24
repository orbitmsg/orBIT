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
    @keyframes orbitaReactionPop {
      0% {
        transform: translate(-50%, -50%) scale(0.2);
        opacity: 0;
      }
      45% {
        transform: translate(-50%, -50%) scale(1.35);
        opacity: 1;
      }
      70% {
        transform: translate(-50%, -50%) scale(0.95);
        opacity: 1;
      }
      100% {
        transform: translate(-50%, -50%) scale(1);
        opacity: 0;
      }
    }
    @keyframes orbitaReactionShockwave {
      0% {
        transform: translate(-50%, -50%) scale(0.2);
        opacity: 0.9;
      }
      100% {
        transform: translate(-50%, -50%) scale(2.2);
        opacity: 0;
      }
    }
    @keyframes orbitaReactionParticle {
      0% {
        transform: translate(0, 0) scale(1);
        opacity: 1;
      }
      80% {
        opacity: 0.9;
      }
      100% {
        transform: translate(var(--tx), var(--ty)) scale(0);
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
      z-index: 99999;
      overflow: hidden;
    }
    .orbita-reaction-pop-emoji {
      position: absolute;
      pointer-events: none;
      animation: orbitaReactionPop 650ms cubic-bezier(0.175, 0.885, 0.32, 1.275) forwards;
      user-select: none;
      will-change: transform, opacity;
      line-height: 1;
    }
    .orbita-reaction-shockwave {
      position: absolute;
      border-radius: 50%;
      border: 2px solid rgba(255, 215, 0, 0.7);
      box-shadow: 0 0 12px rgba(255, 215, 0, 0.4);
      pointer-events: none;
      animation: orbitaReactionShockwave 500ms cubic-bezier(0.1, 0.8, 0.3, 1) forwards;
      will-change: transform, opacity;
    }
    .orbita-reaction-spark {
      position: absolute;
      border-radius: 50%;
      pointer-events: none;
      animation: orbitaReactionParticle var(--life, 550ms) cubic-bezier(0.15, 0.8, 0.25, 1) forwards;
      will-change: transform, opacity;
    }
  `;
  document.head.appendChild(style);
}

const SPARK_COLORS = ['#FFD700', '#FFA500', '#FF69B4', '#A855F7', '#38BDF8', '#34D399', '#F43F5E'];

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

  const DURATION = 320;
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
  emojiEl.style.fontSize = `${Math.max(26, fromRect.width)}px`;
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
    const scale = 1.1 - 0.25 * t;
    keyframes.push({
      transform: `translate3d(${curX - 14}px, ${curY - 14}px, 0) scale(${scale})`,
      opacity: t > 0.88 ? (1 - t) / 0.12 : 1,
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
    if (targetEl.hasAttribute('data-reaction-emoji')) {
      try {
        targetEl.animate(
          [
            { transform: 'scale(1)' },
            { transform: 'scale(1.18)' },
            { transform: 'scale(1)' },
          ],
          { duration: 220, easing: 'cubic-bezier(0.16, 1, 0.3, 1)' }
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
  shockwave.style.width = '36px';
  shockwave.style.height = '36px';
  container.appendChild(shockwave);

  const popEmoji = document.createElement('div');
  popEmoji.className = 'orbita-reaction-pop-emoji';
  popEmoji.style.left = `${cx}px`;
  popEmoji.style.top = `${cy - 10}px`;
  popEmoji.style.fontSize = '34px';
  popEmoji.textContent = emoji;
  container.appendChild(popEmoji);

  const particleCount = 14;
  for (let i = 0; i < particleCount; i++) {
    const spark = document.createElement('div');
    spark.className = 'orbita-reaction-spark';
    spark.style.left = `${cx}px`;
    spark.style.top = `${cy}px`;

    const angle = (i / particleCount) * Math.PI * 2 + (Math.random() - 0.5) * 0.4;
    const dist = 32 + Math.random() * 38;
    const tx = Math.cos(angle) * dist;
    const ty = Math.sin(angle) * dist;
    const size = 3 + Math.random() * 4;
    const color = SPARK_COLORS[Math.floor(Math.random() * SPARK_COLORS.length)];
    const life = 450 + Math.random() * 200;

    spark.style.width = `${size.toFixed(1)}px`;
    spark.style.height = `${size.toFixed(1)}px`;
    spark.style.backgroundColor = color;
    spark.style.boxShadow = `0 0 6px ${color}`;
    spark.style.setProperty('--tx', `${tx.toFixed(1)}px`);
    spark.style.setProperty('--ty', `${ty.toFixed(1)}px`);
    spark.style.setProperty('--life', `${Math.round(life)}ms`);

    container.appendChild(spark);
  }

  document.body.appendChild(container);

  setTimeout(() => {
    if (container.parentNode) {
      container.parentNode.removeChild(container);
    }
  }, 750);
}
