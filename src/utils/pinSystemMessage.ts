import { useChatStore, type Message } from '../store/useChatStore';

export function recordPinStateSystemMessage(params: {
  chatId: string;
  action: 'pin' | 'unpin';
  actor?: string;
  timestamp?: number;
  systemMessage?: Message;
  targetNickname?: string;
}): void {
  const { chatId, action, actor, timestamp, systemMessage, targetNickname } = params;
  const ts = timestamp || systemMessage?.time || Date.now();
  const state = useChatStore.getState();
  const existing = state.messagesByChatId[chatId] || [];

  if (systemMessage?.id && existing.some((m) => m.id === systemMessage.id)) {
    return;
  }

  const isDuplicateWindow = existing.some(
    (m) => m.systemType === action && Math.abs((m.time || 0) - ts) < 5000
  );
  if (isDuplicateWindow) {
    return;
  }

  const cleanActor = (actor || '').trim();
  const defaultText = action === 'pin'
    ? (cleanActor ? `${cleanActor} закрепил(а) сообщение` : 'Сообщение закреплено')
    : (cleanActor ? `${cleanActor} открепил(а) сообщение` : 'Сообщение откреплено');

  const msg: Message = systemMessage || {
    id: `sys_${action}_${Date.now()}_${Math.random().toString(36).substring(2, 7)}`,
    sender: 'system',
    text: defaultText,
    time: ts,
    status: 'sent',
    mediaType: 'system',
    systemType: action,
    actorNickname: cleanActor,
    ...(targetNickname ? { targetNickname } : {}),
  };

  state.addMessage(chatId, msg);
  try {
    (window as any).orbita?.storageAddMessage?.(chatId, msg.id, msg);
  } catch {}
}
