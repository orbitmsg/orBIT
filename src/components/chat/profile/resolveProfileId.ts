import { useChatStore } from '../../../store/useChatStore';
import { isUserPublicId } from '../../../lib/codes';

export function resolveProfileId(chat: any, chatId: string): string {
  if (!chat) return '';
  if (chat.type === 'channel') return chat.id;
  if (chatId === 'notes') return '';
  const candidates = [
    chat.userCode,
    chat.user_code,
    chat.peerCode,
    chat.originalPeerCode,
    chat.userId,
    (chat.name && isUserPublicId(chat.name) ? chat.name : undefined),
  ].filter((x): x is string => typeof x === 'string' && x.length > 0);
  const directId = candidates.find((c) => isUserPublicId(c));
  if (directId) return directId;

  for (const code of candidates) {
    const users = Object.values(useChatStore.getState().usersById || {});
    const user = users.find((u: any) => u.id === code || u.userId === code || u.user_code === code || u.userCode === code);
    if (user) {
      const uCode = (user as any).userCode || (user as any).user_code || (isUserPublicId(user.id) ? user.id : null);
      if (uCode && isUserPublicId(uCode)) return uCode;
    }
    for (const c of useChatStore.getState().chats) {
      if (c.members) {
        const m = c.members.find((mb: any) => mb.userId === code || mb.user_id === code || mb.userCode === code || mb.user_code === code);
        const mCode = (m?.userCode && isUserPublicId(m.userCode) ? m.userCode : null) || ((m as any)?.user_code && isUserPublicId((m as any).user_code) ? (m as any).user_code : null);
        if (mCode) return mCode;
      }
    }
  }

  if (chat.avatarUrl) {
    const otherChat = useChatStore.getState().chats.find(
      (c) => c.type === 'private' && c.id !== chat.id && c.avatarUrl === chat.avatarUrl && c.peerCode && isUserPublicId(c.peerCode)
    );
    if (otherChat?.peerCode) return otherChat.peerCode;
  }

  const fallbackCandidate = candidates.find((c) => c.length !== 64);
  return fallbackCandidate || '';
}
