import { useAuthStore } from '../store/useAuthStore';
import { broadcastProfileUpdate } from '../components/settings/broadcastProfileUpdate';

const isValidAvatarStr = (val: unknown): val is string =>
  typeof val === 'string' && val.trim().length > 0 && val.trim() !== 'undefined' && val.trim() !== 'null';

export function getProfileAvatarsList(
  primaryUrl?: string | null,
  avatars?: string[] | null
): string[] {
  const result: string[] = [];
  const seen = new Set<string>();
  const push = (u: unknown) => {
    if (!isValidAvatarStr(u)) return;
    const clean = u.trim();
    if (seen.has(clean)) return;
    seen.add(clean);
    result.push(clean);
  };
  if (Array.isArray(avatars)) {
    for (const item of avatars) {
      push(item);
    }
  }
  if (isValidAvatarStr(primaryUrl)) {
    const cleanPrimary = primaryUrl.trim();
    const rest = result.filter((u) => u !== cleanPrimary);
    return [cleanPrimary, ...rest];
  }
  return result;
}

export function addMyProfileAvatar(newUrl: string): string[] {
  const auth = useAuthStore.getState();
  const current = getProfileAvatarsList(auth.avatarUrl, auth.avatars);
  const nextAvatars = [newUrl, ...current.filter((u) => u !== newUrl)];
  auth.setAvatarUrl(newUrl);
  auth.setAvatars(nextAvatars);
  return nextAvatars;
}

export async function removeMyProfileAvatar(targetUrl?: string | null): Promise<{
  avatarUrl: string | null;
  avatars: string[];
}> {
  const auth = useAuthStore.getState();
  const current = getProfileAvatarsList(auth.avatarUrl, auth.avatars);
  const urlToRemove = targetUrl || current[0] || auth.avatarUrl;
  const nextAvatars = urlToRemove ? current.filter((u) => u !== urlToRemove) : current;
  const nextPrimary = nextAvatars[0] || null;
  auth.setAvatarUrl(nextPrimary);
  auth.setAvatars(nextAvatars);
  await broadcastProfileUpdate({
    avatarUrl: nextPrimary,
    avatars: nextAvatars,
    clearedFields: nextPrimary ? [] : ['avatarUrl'],
  });
  return { avatarUrl: nextPrimary, avatars: nextAvatars };
}

export async function setPrimaryMyProfileAvatar(targetUrl: string): Promise<string[]> {
  const auth = useAuthStore.getState();
  const current = getProfileAvatarsList(auth.avatarUrl, auth.avatars);
  const nextAvatars = [targetUrl, ...current.filter((u) => u !== targetUrl)];
  auth.setAvatarUrl(targetUrl);
  auth.setAvatars(nextAvatars);
  await broadcastProfileUpdate({
    avatarUrl: targetUrl,
    avatars: nextAvatars,
  });
  return nextAvatars;
}
