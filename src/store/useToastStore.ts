import { create } from 'zustand';

export type ToastType = 'copy' | 'developer' | 'image' | 'text';

const DEFAULT_TOAST_DURATION_MS = 1500;

interface ToastState {
  isOpen: boolean;
  message: string;
  type: ToastType;
  devNickname?: string;
  toastId: number;
  showToast: (message: string, type?: ToastType, devNickname?: string, durationMs?: number) => void;
  showDevToast: (nickname?: string) => void;
  hideToast: () => void;
}

let toastTimer: ReturnType<typeof setTimeout> | null = null;

export const useToastStore = create<ToastState>((set) => ({
  isOpen: false,
  message: '',
  type: 'text',
  devNickname: undefined,
  toastId: 0,

  showToast: (
    message: string,
    type: ToastType = 'text',
    devNickname?: string,
    durationMs: number = DEFAULT_TOAST_DURATION_MS
  ) => {
    if (toastTimer) {
      clearTimeout(toastTimer);
      toastTimer = null;
    }
    const newId = Date.now();
    set({
      isOpen: true,
      message,
      type,
      devNickname,
      toastId: newId,
    });
    toastTimer = setTimeout(() => {
      set({ isOpen: false });
      toastTimer = null;
    }, Math.max(400, durationMs));
  },

  showDevToast: (nickname?: string) => {
    if (toastTimer) {
      clearTimeout(toastTimer);
      toastTimer = null;
    }
    const newId = Date.now();
    set({
      isOpen: true,
      message: '',
      type: 'developer',
      devNickname: nickname,
      toastId: newId,
    });
    toastTimer = setTimeout(() => {
      set({ isOpen: false });
      toastTimer = null;
    }, DEFAULT_TOAST_DURATION_MS);
  },

  hideToast: () => {
    if (toastTimer) {
      clearTimeout(toastTimer);
      toastTimer = null;
    }
    set({ isOpen: false });
  },
}));
