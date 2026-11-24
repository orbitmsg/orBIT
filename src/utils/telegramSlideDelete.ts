export function runTelegramSlideDelete(
  element: HTMLElement,
  isOwn: boolean = false,
  onComplete?: () => void
) {
  if (!element || typeof element.animate !== 'function') {
    onComplete?.();
    return;
  }

  const initialHeight = element.offsetHeight;
  const slideDistance = isOwn ? 48 : -48;

  const bubbleOrContent = (element.querySelector('[data-bubble="true"]') ||
    element.querySelector('[data-message="true"]') ||
    element) as HTMLElement;

  const animOptions: KeyframeAnimationOptions = {
    duration: 250,
    easing: 'cubic-bezier(0.4, 0, 0.2, 1)',
    fill: 'forwards',
  };

  element.style.pointerEvents = 'none';
  element.style.overflow = 'hidden';

  const rowAnim = element.animate(
    [
      { height: `${initialHeight}px`, maxHeight: `${initialHeight}px`, opacity: 1, marginBottom: '', paddingTop: '', paddingBottom: '' },
      { height: '0px', maxHeight: '0px', opacity: 0, marginBottom: '0px', paddingTop: '0px', paddingBottom: '0px' },
    ],
    animOptions
  );

  if (bubbleOrContent !== element) {
    bubbleOrContent.animate(
      [
        { transform: 'translateX(0px) scale(1)', opacity: 1 },
        { transform: `translateX(${slideDistance}px) scale(0.85)`, opacity: 0 },
      ],
      animOptions
    );
  }

  let finished = false;
  const done = () => {
    if (finished) return;
    finished = true;
    onComplete?.();
  };

  rowAnim.onfinish = done;
  setTimeout(done, 280);
}
