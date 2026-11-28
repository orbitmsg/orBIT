interface TargetState {
  el: HTMLElement;
  height: number;
  paddingTop: number;
  paddingBottom: number;
  marginTop: number;
  marginBottom: number;
  totalHeight: number;
  aboveViewport: boolean;
}

function measureTargets(elements: HTMLElement[], scrollContainer: HTMLElement | null): TargetState[] {
  const containerTop = scrollContainer ? scrollContainer.getBoundingClientRect().top : 0;
  const result: TargetState[] = [];
  for (const el of elements) {
    if (!el || !el.isConnected || el.dataset.deleting === '1') continue;
    const rect = el.getBoundingClientRect();
    const cs = window.getComputedStyle(el);
    const height = rect.height || el.offsetHeight;
    const paddingTop = parseFloat(cs.paddingTop) || 0;
    const paddingBottom = parseFloat(cs.paddingBottom) || 0;
    const marginTop = parseFloat(cs.marginTop) || 0;
    const marginBottom = parseFloat(cs.marginBottom) || 0;
    const totalHeight = height + marginTop + marginBottom;
    if (totalHeight <= 0) continue;
    el.dataset.deleting = '1';
    result.push({
      el,
      height,
      paddingTop,
      paddingBottom,
      marginTop,
      marginBottom,
      totalHeight,
      aboveViewport: scrollContainer ? rect.bottom <= containerTop + 1 : false,
    });
  }
  return result;
}

export function runTelegramBatchDelete(
  elements: HTMLElement[],
  onComplete?: () => void
) {
  if (!elements || elements.length === 0) {
    onComplete?.();
    return;
  }

  const firstConnected = elements.find((el) => el && el.isConnected);
  const scrollContainer = firstConnected
    ? (firstConnected.closest('.chat-list-scrollbar') as HTMLElement | null)
    : null;

  const targets = measureTargets(elements, scrollContainer);
  if (targets.length === 0) {
    onComplete?.();
    return;
  }

  const totalHeight = targets.reduce((acc, t) => acc + t.totalHeight, 0);
  const kBaseDuration = 400;
  const kPerPixelDuration = 0.15;
  const kMaxDuration = 600;
  const duration = Math.min(kMaxDuration, Math.max(kBaseDuration, Math.round(kBaseDuration + totalHeight * kPerPixelDuration)));

  const savedScrollTop = scrollContainer ? scrollContainer.scrollTop : 0;
  const maxScrollTop = scrollContainer ? Math.max(0, scrollContainer.scrollHeight - scrollContainer.clientHeight) : 0;
  const wasAtBottom = scrollContainer ? savedScrollTop >= maxScrollTop - 2 : false;

  if (scrollContainer) {
    scrollContainer.dataset.collapsingScroll = '1';
  }

  for (const t of targets) {
    t.el.style.boxSizing = 'border-box';
    t.el.style.overflow = 'hidden';
    t.el.style.pointerEvents = 'none';
    t.el.style.willChange = 'height, opacity, transform';
    t.el.style.height = `${t.height}px`;
    t.el.style.minHeight = '0px';
    t.el.style.paddingTop = `${t.paddingTop}px`;
    t.el.style.paddingBottom = `${t.paddingBottom}px`;
    t.el.style.marginTop = `${t.marginTop}px`;
    t.el.style.marginBottom = `${t.marginBottom}px`;
  }

  const startTime = performance.now();
  let finished = false;
  let rafId = 0;

  const finish = () => {
    if (finished) return;
    finished = true;
    if (rafId) cancelAnimationFrame(rafId);

    for (const t of targets) {
      if (!t.el.isConnected) continue;
      t.el.style.height = '0px';
      t.el.style.minHeight = '0px';
      t.el.style.paddingTop = '0px';
      t.el.style.paddingBottom = '0px';
      t.el.style.marginTop = '0px';
      t.el.style.marginBottom = '0px';
      t.el.style.opacity = '0';
    }

    if (scrollContainer && scrollContainer.isConnected) {
      if (wasAtBottom) {
        scrollContainer.scrollTop = Math.max(0, scrollContainer.scrollHeight - scrollContainer.clientHeight);
      } else {
        const collapsedAbove = targets.reduce((acc, t) => acc + (t.aboveViewport ? t.totalHeight : 0), 0);
        if (collapsedAbove > 0) {
          scrollContainer.scrollTop = Math.max(0, savedScrollTop - collapsedAbove);
        }
      }
    }

    onComplete?.();

    if (scrollContainer && scrollContainer.isConnected) {
      requestAnimationFrame(() => {
        requestAnimationFrame(() => {
          if (scrollContainer && scrollContainer.isConnected) {
            if (wasAtBottom) {
              scrollContainer.scrollTop = Math.max(0, scrollContainer.scrollHeight - scrollContainer.clientHeight);
            }
            delete scrollContainer.dataset.collapsingScroll;
          }
        });
      });
    }
  };

  const step = (now: number) => {
    if (finished) return;
    const rawProgress = Math.min(1, Math.max(0, (now - startTime) / duration));
    const eased = Math.sin((rawProgress * Math.PI) / 2);
    const remainingFactor = Math.max(0, 1 - eased);
    const fadeProgress = Math.min(1, rawProgress / 0.65);

    let collapsedAbove = 0;
    for (const t of targets) {
      const curH = t.height * remainingFactor;
      const curPt = t.paddingTop * remainingFactor;
      const curPb = t.paddingBottom * remainingFactor;
      const curMt = t.marginTop * remainingFactor;
      const curMb = t.marginBottom * remainingFactor;

      t.el.style.height = `${curH.toFixed(2)}px`;
      t.el.style.paddingTop = `${curPt.toFixed(2)}px`;
      t.el.style.paddingBottom = `${curPb.toFixed(2)}px`;
      t.el.style.marginTop = `${curMt.toFixed(2)}px`;
      t.el.style.marginBottom = `${curMb.toFixed(2)}px`;
      t.el.style.opacity = `${Math.max(0, 1 - fadeProgress).toFixed(3)}`;
      t.el.style.transform = `scale(${(1 - 0.025 * fadeProgress).toFixed(4)})`;

      if (t.aboveViewport) {
        collapsedAbove += t.totalHeight * (1 - remainingFactor);
      }
    }

    if (scrollContainer) {
      if (wasAtBottom) {
        scrollContainer.scrollTop = Math.max(0, scrollContainer.scrollHeight - scrollContainer.clientHeight);
      } else if (collapsedAbove > 0) {
        scrollContainer.scrollTop = Math.max(0, savedScrollTop - collapsedAbove);
      }
    }

    if (rawProgress >= 1) {
      finish();
    } else {
      rafId = requestAnimationFrame(step);
    }
  };

  rafId = requestAnimationFrame(step);
  setTimeout(finish, duration + 120);
}

export function runTelegramSlideDelete(
  element: HTMLElement,
  _isOwn: boolean = false,
  onComplete?: () => void
) {
  runTelegramBatchDelete(element ? [element] : [], onComplete);
}
