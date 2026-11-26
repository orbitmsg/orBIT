export async function writeClipboardTextSafe(text: string): Promise<boolean> {
  if (!text) return false;
  if (typeof window !== 'undefined' && window.orbita?.writeClipboardText) {
    try {
      const ok = await window.orbita.writeClipboardText(text);
      if (ok) return true;
    } catch {}
  }
  try {
    await navigator.clipboard.writeText(text);
    return true;
  } catch {
    try {
      const ta = document.createElement('textarea');
      ta.value = text;
      ta.style.position = 'fixed';
      ta.style.opacity = '0';
      document.body.appendChild(ta);
      ta.focus();
      ta.select();
      const ok = document.execCommand('copy');
      document.body.removeChild(ta);
      return ok;
    } catch {
      return false;
    }
  }
}

export function triggerCopyMarkerFlash(el: HTMLElement | null): void {
  if (!el) return;
  el.classList.remove('orbita-copy-flash');
  void el.offsetWidth;
  el.classList.add('orbita-copy-flash');
}

export function hasActiveSelection(): boolean {
  try {
    return Boolean(window.getSelection()?.toString()?.trim());
  } catch {
    return false;
  }
}
