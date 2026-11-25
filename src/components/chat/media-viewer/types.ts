export interface MediaOriginRect {
  left: number;
  top: number;
  width: number;
  height: number;
  borderRadius?: string;
  isCircle?: boolean;
  loadedSrc?: string;
  aspectRatio?: number;
}

export const buildMediaMvKey = (messageId?: string, url?: string): string =>
  `${messageId || ''}::${url || ''}`;

export const captureOriginRect = (
  el?: HTMLElement | null,
  fallbackKey?: string
): MediaOriginRect | null => {
  if (typeof document === 'undefined') return null;
  let targetEl = el || null;
  if (!targetEl && fallbackKey) {
    const escaped = typeof CSS !== 'undefined' && CSS.escape ? CSS.escape(fallbackKey) : fallbackKey.replace(/"/g, '\\"');
    targetEl = document.querySelector(`[data-mv-key="${escaped}"]`) as HTMLElement | null;
  }
  if (!targetEl) return null;

  const mediaEl = (
    targetEl.matches('img, video')
      ? targetEl
      : targetEl.querySelector('img, video')
  ) as (HTMLImageElement | HTMLVideoElement) | null;

  const boxEl = mediaEl || targetEl;
  const rect = boxEl.getBoundingClientRect();
  if (!rect || rect.width <= 0 || rect.height <= 0) return null;

  const cs = window.getComputedStyle(targetEl);
  const mediaCs = mediaEl ? window.getComputedStyle(mediaEl) : cs;
  const rawRadius = mediaCs.borderRadius && mediaCs.borderRadius !== '0px' ? mediaCs.borderRadius : cs.borderRadius;
  const isCircle = rawRadius === '50%' || parseFloat(rawRadius) >= Math.min(rect.width, rect.height) * 0.48;

  let loadedSrc: string | undefined;
  let aspectRatio: number | undefined;
  if (mediaEl instanceof HTMLImageElement) {
    if (mediaEl.complete && mediaEl.naturalWidth > 0) {
      loadedSrc = mediaEl.currentSrc || mediaEl.src || undefined;
      aspectRatio = mediaEl.naturalWidth / mediaEl.naturalHeight;
    }
  } else if (mediaEl instanceof HTMLVideoElement) {
    if (mediaEl.videoWidth > 0 && mediaEl.videoHeight > 0) {
      aspectRatio = mediaEl.videoWidth / mediaEl.videoHeight;
      loadedSrc = mediaEl.currentSrc || mediaEl.src || undefined;
    }
  }

  return {
    left: rect.left,
    top: rect.top,
    width: rect.width,
    height: rect.height,
    borderRadius: rawRadius || '0px',
    isCircle,
    loadedSrc,
    aspectRatio,
  };
};

export interface MediaViewerItem {
  id: string;
  url: string;
  type: 'photo' | 'video' | 'gif' | 'image' | 'videos' | 'photos';
  directUrl?: string;
  chatId?: string;
  name?: string;
  mime?: string;
  sender?: string;
  senderId?: string;
  time?: number;
  messageId?: string;
  messageIndex?: number;
  duration?: number;
  width?: number;
  height?: number;
  size?: number | string;
  caption?: string;
  isAlbum?: boolean;
  albumGroupId?: string;
  key?: string;
  sharedSecret?: string;
  thumbnail?: string;
  preview?: string;
  blurPreview?: string;
  isOwn?: boolean;
  isAvatar?: boolean;
}

export interface TelegramMediaViewerProps {
  isOpen: boolean;
  items: MediaViewerItem[];
  initialIndex?: number;
  sharedSecret?: string;
  showCarouselAlways?: boolean;
  isWindowMode?: boolean;
  originRect?: MediaOriginRect | null;
  onClose: () => void;
  onGoToMessage?: (messageId: string) => void;
  onForwardMessage?: (messageId: string) => void;
  onDeleteMessage?: (messageId: string) => void;
  onOpenAllMedia?: () => void;
}

export const formatTelegramDate = (timestamp: number, lang: string = 'ru') => {
  const d = new Date(timestamp);
  const now = new Date();
  const isToday =
    d.getFullYear() === now.getFullYear() &&
    d.getMonth() === now.getMonth() &&
    d.getDate() === now.getDate();

  const yesterday = new Date(now.getFullYear(), now.getMonth(), now.getDate() - 1);
  const isYesterday =
    d.getFullYear() === yesterday.getFullYear() &&
    d.getMonth() === yesterday.getMonth() &&
    d.getDate() === yesterday.getDate();

  const timeStr = d.toLocaleTimeString(lang === 'ru' ? 'ru-RU' : 'en-US', { hour: '2-digit', minute: '2-digit' });

  if (isToday) {
    return lang === 'ru' ? `сегодня в ${timeStr}` : `today at ${timeStr}`;
  }
  if (isYesterday) {
    return lang === 'ru' ? `вчера в ${timeStr}` : `yesterday at ${timeStr}`;
  }
  const dateStr = d.toLocaleDateString(lang === 'ru' ? 'ru-RU' : 'en-US', { day: 'numeric', month: 'short' });
  return `${dateStr} в ${timeStr}`;
};

export const formatVideoTime = (seconds: number) => {
  if (isNaN(seconds) || seconds < 0) return '00:00';
  const mins = Math.floor(seconds / 60);
  const secs = Math.floor(seconds % 60);
  const pad = (n: number) => (n < 10 ? `0${n}` : `${n}`);
  if (mins >= 60) {
    const hrs = Math.floor(mins / 60);
    const remMins = mins % 60;
    return `${hrs}:${pad(remMins)}:${pad(secs)}`;
  }
  return `${pad(mins)}:${pad(secs)}`;
};

export interface SeparateMediaWindowPayload {
  items: MediaViewerItem[];
  initialIndex: number;
  sharedSecret?: string;
  chatId?: string | null;
  usersById?: Record<string, any>;
  myUserId?: string;
  myNickname?: string;
}

export const tryOpenInSeparateMediaWindow = (payload: SeparateMediaWindowPayload): boolean => {
  const orbita = typeof window !== 'undefined' ? (window as any).orbita : undefined;
  if (!orbita?.openMediaWindow) return false;
  orbita.openMediaWindow(payload);
  return true;
};
