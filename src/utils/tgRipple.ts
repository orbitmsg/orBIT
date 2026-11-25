const RIPPLE_SELECTOR = '.rp, .tg-btn, .tg-btn-icon, .tg-btn-tile, .tg-btn-primary, .tg-btn-menu-item, .tg-btn-circle';

let initialized = false;
let clickCounter = 0;

function ensureContainer(elem: HTMLElement): HTMLElement {
  let container = elem.querySelector(':scope > .c-ripple') as HTMLElement | null;
  if (!container) {
    container = document.createElement('div');
    container.className = 'c-ripple';
    elem.prepend(container);
  }
  return container;
}

function getRippleDurationMs(container: HTMLElement): number {
  const raw = getComputedStyle(container).getPropertyValue('--ripple-duration').trim();
  if (!raw) return 650;
  if (raw.endsWith('ms')) {
    const ms = parseFloat(raw);
    return Number.isFinite(ms) ? ms : 650;
  }
  const sec = parseFloat(raw.replace('s', ''));
  return Number.isFinite(sec) ? sec * 1000 : 650;
}

export function startTgRippleWave(
  container: HTMLElement,
  clientX: number,
  clientY: number,
  isStale?: () => boolean
): () => void {
  const startTime = Date.now();
  const circle = document.createElement('div');
  const duration = getRippleDurationMs(container);

  requestAnimationFrame(() => {
    if (isStale?.()) return;

    const rect = container.getBoundingClientRect();
    if (rect.width <= 0 || rect.height <= 0) return;

    circle.className = 'c-ripple__circle';

    const clickX = clientX - rect.left;
    const clickY = clientY - rect.top;

    const radius = Math.sqrt(
      (Math.abs(clickY - rect.height / 2) + rect.height / 2) ** 2 +
      (Math.abs(clickX - rect.width / 2) + rect.width / 2) ** 2
    );
    const size = radius;

    circle.style.width = `${size}px`;
    circle.style.height = `${size}px`;
    circle.style.left = `${clickX - size / 2}px`;
    circle.style.top = `${clickY - size / 2}px`;
    circle.style.opacity = '0';

    container.appendChild(circle);
    void circle.offsetWidth;
    circle.style.opacity = '';
  });

  return () => {
    const elapsed = Date.now() - startTime;
    const removeCircle = () => {
      circle.remove();
    };
    if (elapsed < duration) {
      const delay = Math.max(duration - elapsed, duration / 2);
      setTimeout(() => circle.classList.add('hiding'), Math.max(delay - duration / 2, 0));
      setTimeout(removeCircle, delay);
    } else {
      circle.classList.add('hiding');
      setTimeout(removeCircle, duration / 2);
    }
  };
}

export function initTgRippleDelegate(): void {
  if (initialized || typeof document === 'undefined') return;
  initialized = true;

  let activeEndHandler: (() => void) | null = null;
  let lastClickId = -1;

  const triggerRipple = (elem: HTMLElement, clientX: number, clientY: number, useMouseRelease: boolean) => {
    if (
      elem.dataset.ripple === '0' ||
      (elem as HTMLButtonElement).disabled ||
      elem.getAttribute('aria-disabled') === 'true'
    ) {
      return;
    }

    const container = ensureContainer(elem);
    const myId = ++clickCounter;
    lastClickId = myId;

    const release = startTgRippleWave(container, clientX, clientY, () => lastClickId !== myId);

    const end = () => {
      if (activeEndHandler === end) {
        activeEndHandler = null;
      }
      release();
      if (useMouseRelease) {
        window.removeEventListener('mouseup', end);
        window.removeEventListener('contextmenu', end);
        elem.removeEventListener('mouseleave', end);
      }
    };

    activeEndHandler = end;

    if (useMouseRelease) {
      window.addEventListener('mouseup', end, { once: true, passive: true });
      window.addEventListener('contextmenu', end, { once: true, passive: true });
      elem.addEventListener('mouseleave', end, { once: true, passive: true });
    } else {
      const touchEnd = () => {
        end();
        elem.removeEventListener('touchend', touchEnd);
        elem.removeEventListener('touchcancel', touchEnd);
      };
      elem.addEventListener('touchend', touchEnd, { once: true, passive: true });
      elem.addEventListener('touchcancel', touchEnd, { once: true, passive: true });
    }
  };

  document.addEventListener(
    'mousedown',
    (e: MouseEvent) => {
      if (e.button !== 0 && e.button !== 2) return;
      const target = e.target as HTMLElement | null;
      if (!target || typeof target.closest !== 'function') return;
      const elem = target.closest(RIPPLE_SELECTOR) as HTMLElement | null;
      if (!elem) return;
      triggerRipple(elem, e.clientX, e.clientY, true);
    },
    { passive: true }
  );

  document.addEventListener(
    'touchstart',
    (e: TouchEvent) => {
      if (e.touches.length !== 1) return;
      const target = e.target as HTMLElement | null;
      if (!target || typeof target.closest !== 'function') return;
      const elem = target.closest(RIPPLE_SELECTOR) as HTMLElement | null;
      if (!elem) return;
      const t = e.touches[0];
      triggerRipple(elem, t.clientX, t.clientY, false);
    },
    { passive: true }
  );

  void activeEndHandler;
}
