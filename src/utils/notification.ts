import { useChatStore, FONT_MAP, FontFamily } from '../store/useChatStore';
import { themePalettes } from '../theme';
import i18n from '../i18n';

/**
 * Запрашивает разрешение на показ уведомлений (нужно только для веб-версии).
 */
export async function requestNotificationPermission(): Promise<boolean> {
  // В Electron разрешения не нужны — используем кастомное окно
  if (typeof window !== 'undefined' && (window as any).orbita?.showCustomNotification) {
    return true;
  }

  if (!('Notification' in window)) return false;
  if (Notification.permission === 'granted') return true;
  if (Notification.permission === 'denied') return false;

  try {
    const result = await Notification.requestPermission();
    return result === 'granted';
  } catch {
    return false;
  }
}

/**
 * Возвращает полное CSS-значение для шрифта по его имени с поддержкой Apple Color Emoji.
 */
function getFontFamilyCSS(fontName: string): string {
  const base = FONT_MAP[fontName as FontFamily] || FONT_MAP['system'];
  return `${base}, 'Apple Color Emoji', 'Segoe UI Emoji', 'Noto Color Emoji', sans-serif`;
}

/**
 * Показать уведомление.
 *
 * @param title     — Имя отправителя / заголовок
 * @param body      — Текст сообщения
 * @param chatId    — ID чата (для перехода при клике)
 * @param avatarUrl — Аватарка отправителя / чата
 */
export interface ShowNotificationOptions {
  isMention?: boolean;
  isReaction?: boolean;
  isPinned?: boolean;
}

export function showNotification(
  title: string,
  body: string,
  chatId?: string,
  avatarUrl?: string | null,
  options?: ShowNotificationOptions,
): void {
  const state = useChatStore.getState();

  const targetChat = chatId ? state.chats.find(c => c.id === chatId) : undefined;
  const isGroup = targetChat?.type === 'group';

  if (options?.isReaction && state.notificationReactionsEnabled === false) {
    return;
  }
  if (options?.isMention && state.notificationMentionsEnabled === false) {
    return;
  }
  if (options?.isPinned && state.notificationPinnedEnabled === false) {
    return;
  }

  if (targetChat) {
    const canBypassMuteForMention = Boolean(options?.isMention && state.notificationMentionsEnabled !== false);
    if (targetChat.muted && !canBypassMuteForMention) {
      return;
    }
    if (!isGroup && state.notificationPrivateEnabled === false && !options?.isMention && !options?.isReaction) {
      return;
    }
    if (isGroup && state.notificationGroupsEnabled === false && !options?.isMention && !options?.isReaction) {
      return;
    }
    if (targetChat.notificationsEnabled === false && !canBypassMuteForMention) {
      if (state.notificationSoundEnabled) {
        playNotificationSound();
      }
      return;
    }
  }

  if (!state.notificationsEnabled) {
    if (state.notificationSoundEnabled) {
      playNotificationSound();
    }
    return;
  }

  const {
    notificationHideContent,
    notificationShowName,
    notificationShowText,
    notificationPosition,
    notificationPreviewTheme,
    notificationCount,
    fontFamily,
    notificationSoundEnabled,
    notificationVolume,
    notificationFlashTaskbar,
    notificationNativeWindows,
  } = state;

  let finalTitle = title;
  let finalBody = body;
  if (typeof finalBody === 'string') {
    const trimmed = finalBody.trim();
    if (trimmed.startsWith('orb_e2e:') || trimmed === '[ENCRYPTED MESSAGE]') {
      finalBody = i18n.t('chatWindow.new_message') || 'Новое сообщение';
    } else if (
      /^\[Sticker\]/i.test(trimmed) ||
      /(\.stickers|\/stickers|stickers\/)/i.test(trimmed) ||
      /bisquit/i.test(trimmed)
    ) {
      finalBody = i18n.t('chatWindow.sticker') || 'Стикер';
    } else if (
      /^\[Audio\]\s+voice_/i.test(trimmed) ||
      /^voice_\d+/i.test(trimmed) ||
      /[\/\\]voice_\d+/i.test(trimmed) ||
      trimmed.includes('voice_')
    ) {
      finalBody = i18n.t('chatWindow.voice_message') || 'Голосовое сообщение';
    } else if (/^\[Photo\]/i.test(trimmed)) {
      finalBody = i18n.t('chatWindow.photo') || 'Фотография';
    } else if (/^\[Video\]/i.test(trimmed)) {
      finalBody = i18n.t('chatWindow.video') || 'Видео';
    } else if (/^\[Audio\]/i.test(trimmed)) {
      finalBody = i18n.t('chatWindow.audio') || 'Аудиозапись';
    } else if (/^\[File\]/i.test(trimmed)) {
      finalBody = i18n.t('chatWindow.file') || 'Файл';
    }
  }
  let finalAvatarUrl: string | undefined = avatarUrl || undefined;

  const isNameHidden = Boolean(notificationHideContent || !notificationShowName);
  const typePreviewHidden = isGroup
    ? state.notificationGroupsPreview === false
    : Boolean(targetChat && state.notificationPrivatePreview === false);
  const isTextHidden = Boolean(notificationHideContent || !notificationShowText || typePreviewHidden);

  if (isNameHidden) {
    finalTitle = i18n.t('settings.hidden_name') || 'orBIT';
    finalAvatarUrl = undefined;
  }
  if (isTextHidden) {
    finalBody = i18n.t('settings.new_message') || 'Новое сообщение';
  }

  const fontFamilyCSS = getFontFamilyCSS(fontFamily);

  // ── Electron & Нативные уведомления Windows ──
  if (notificationNativeWindows && ('Notification' in window)) {
    if (Notification.permission === 'granted') {
      try {
        const appIcon = state.appIcon;
        const iconPath = appIcon === 'pride'
          ? '/icons/pride.png'
          : appIcon === 'apple'
            ? '/icons/apple.png'
            : '/icons/128x128.png';
        const n = new Notification(finalTitle, {
          body: finalBody,
          icon: finalAvatarUrl || iconPath,
          tag: chatId || 'orbita-message',
        });
        n.addEventListener('click', () => {
          window.focus();
          if (chatId) {
            useChatStore.getState().setCurrentView('chats');
            useChatStore.getState().setActiveChat(chatId);
          }
        });
        if (notificationSoundEnabled) {
          playNotificationSound();
        }
        return;
      } catch (err) {
        console.warn('[Notification] Windows notification failed, fallback to custom:', err);
      }
    }
  }

  if (typeof window !== 'undefined' && (window as any).orbita?.showCustomNotification) {
    const themeDef = themePalettes[state.currentTheme] || themePalettes.dark;
    const colors = {
      accent:      state.chatColor || themeDef.vars['--accent-color'] || '#5c54e5',
      accentLight: themeDef.vars['--accent-light'] || '#7c75f2',
      bg:          themeDef.vars['--bg-secondary'] || themeDef.vars['--surface-container'] || '#1b1b1b',
      text:        themeDef.vars['--text-main'] || themeDef.preview.text || '#ffffff',
      textDim:     themeDef.vars['--text-dim'] || '#848484',
    };

    (window as any).orbita.showCustomNotification({
      title:        finalTitle,
      body:         finalBody,
      chatId,
      position:     notificationPosition    ?? 'bottom-right',
      theme:        notificationPreviewTheme ?? 'dark',
      hideContent:  notificationHideContent  ?? false,
      hideAvatar:   isNameHidden,
      maxCount:     notificationCount        ?? 3,
      fontFamily:   fontFamilyCSS,
      soundEnabled: notificationSoundEnabled ?? true,
      volume:       notificationVolume       ?? 100,
      flashTaskbar: notificationFlashTaskbar ?? true,
      avatarUrl:    finalAvatarUrl,
      colors,
      hideAllText:  i18n.t('common.hide_all') || 'Скрыть все',
      appIcon:      state.appIcon || 'orbita1',
    });
    return;
  }

  if (!('Notification' in window) || Notification.permission !== 'granted') return;

  try {
    const n = new Notification(finalTitle, {
      body: finalBody,
      icon: '/icons/128x128.png',
      tag:  chatId || 'orbita-message',
    });
    n.addEventListener('click', () => {
      window.focus();
      if (chatId) {
        useChatStore.getState().setCurrentView('chats');
        useChatStore.getState().setActiveChat(chatId);
      }
    });
    if (notificationSoundEnabled) {
      playNotificationSound();
    }
  } catch (err) {
    console.error('[Notification] Browser API error:', err);
  }
}

let notificationAudioContext: AudioContext | null = null;
let notificationAudioBuffer: AudioBuffer | null = null;

/**
 * Воспроизводит звук уведомления через Web Audio API.
 * Использует AudioContext вместо HTMLAudioElement, чтобы звук уведомления
 * не перехватывался системным медиаплеером Windows (SMTC).
 */
export async function playNotificationSound() {
  const state = useChatStore.getState();
  if (!state.notificationSoundEnabled) return;

  try {
    const AudioCtx = window.AudioContext || (window as any).webkitAudioContext;
    if (!AudioCtx) return;

    if (!notificationAudioContext || notificationAudioContext.state === 'closed') {
      notificationAudioContext = new AudioCtx();
    }
    if (notificationAudioContext.state === 'suspended') {
      await notificationAudioContext.resume();
    }

    if (!notificationAudioBuffer) {
      const candidates = ['./sounds/notification.mp3', '/sounds/notification.mp3', 'sounds/notification.mp3'];
      for (const candidate of candidates) {
        try {
          const response = await fetch(candidate);
          if (!response.ok) continue;
          const arrayBuffer = await response.arrayBuffer();
          notificationAudioBuffer = await notificationAudioContext.decodeAudioData(arrayBuffer);
          break;
        } catch {}
      }
    }

    if (!notificationAudioBuffer) {
      try {
        const audio = new Audio('./sounds/notification.mp3');
        const vol = typeof state.notificationVolume === 'number' ? Math.max(0, Math.min(1, state.notificationVolume / 100)) : 1.0;
        audio.volume = vol;
        audio.play().catch(() => {});
      } catch {}
      return;
    }

    const vol = typeof state.notificationVolume === 'number' ? Math.max(0, Math.min(1, state.notificationVolume / 100)) : 1.0;
    const gainNode = notificationAudioContext.createGain();
    gainNode.gain.value = vol;
    gainNode.connect(notificationAudioContext.destination);

    const source = notificationAudioContext.createBufferSource();
    source.buffer = notificationAudioBuffer;
    source.connect(gainNode);
    source.start(0);
  } catch (err) {
    console.warn('[Notification] Failed to play sound via Web Audio API:', err);
  }
}