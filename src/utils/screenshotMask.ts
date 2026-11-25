import { useChatStore } from '../store/useChatStore';

export const useScreenshotMask = () => useChatStore((s) => s.isScreenshotMaskActive);

export function maskPersonName(value?: string | null, fallback = 'Пользователь'): string {
  if (!value || !value.trim()) return fallback;
  return '••••••••';
}

export function maskChatTitle(
  type?: 'private' | 'group' | 'channel' | 'bot' | string,
  t?: (key: string, defaultValue: string) => string,
): string {
  if (type === 'group') return t ? t('settings.masked_group', 'Группа') : 'Группа';
  if (type === 'channel') return t ? t('settings.masked_channel', 'Канал') : 'Канал';
  if (type === 'bot') return t ? t('settings.masked_bot', 'Бот') : 'Бот';
  return t ? t('settings.masked_chat', 'Собеседник') : 'Собеседник';
}
