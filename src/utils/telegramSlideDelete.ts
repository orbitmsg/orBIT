export function runTelegramSlideDelete(
  element: HTMLElement,
  _isOwn: boolean = false,
  onComplete?: () => void
) {
  if (!element || typeof element.animate !== 'function' || !element.isConnected) {
    onComplete?.();
    return;
  }

  const parent = element.parentElement;
  if (!parent) {
    onComplete?.();
    return;
  }

  const rect = element.getBoundingClientRect();
  const height = element.offsetHeight || rect.height;
  const computed = window.getComputedStyle(element);
  const marginBottom = computed.marginBottom || '0px';

  const placeholder = document.createElement('div');
  placeholder.className = 'bubble-delete-placeholder';
  placeholder.style.cssText = `width: 100%; height: ${height}px; margin-bottom: ${marginBottom}; pointer-events: none; overflow: hidden; flex-shrink: 0;`;

  const offsetParent = (element.offsetParent as HTMLElement) || parent;
  const offsetRect = offsetParent.getBoundingClientRect();
  const top = rect.top - offsetRect.top + offsetParent.scrollTop;
  const left = rect.left - offsetRect.left + offsetParent.scrollLeft;

  parent.insertBefore(placeholder, element);

  element.style.position = 'absolute';
  element.style.top = `${top}px`;
  element.style.left = `${left}px`;
  element.style.width = `${rect.width}px`;
  element.style.height = `${height}px`;
  element.style.margin = '0';
  element.style.pointerEvents = 'none';
  element.style.zIndex = '1';

  const options: KeyframeAnimationOptions = {
    duration: 250,
    fill: 'forwards',
    easing: 'cubic-bezier(.4, .0, .2, 1)',
  };

  const placeholderAnimation = placeholder.animate(
    [
      { height: `${height}px`, marginBottom },
      { height: '0.01px', marginBottom: '0px' },
    ],
    options
  );

  const deletionAnimation = element.animate(
    [
      { opacity: 1 },
      { opacity: 0 },
    ],
    options
  );

  let finished = false;
  const done = () => {
    if (finished) return;
    finished = true;
    placeholder.remove();
    element.style.display = 'none';
    element.style.position = '';
    element.style.top = '';
    element.style.left = '';
    element.style.width = '';
    element.style.height = '';
    element.style.margin = '';
    element.style.zIndex = '';
    onComplete?.();
  };

  Promise.all([placeholderAnimation.finished, deletionAnimation.finished])
    .then(done, done);

  setTimeout(done, 300);
}
