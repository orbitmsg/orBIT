import { useChatStore, type ProfileMusic } from '../../store/useChatStore';
import { useAuthStore } from '../../store/useAuthStore';
import { useToastStore } from '../../store/useToastStore';
import { aivenRelayService } from '../../services/aivenRelayService';
import { ablyService } from '../../services/ablyService';
import { getPusher } from '../../utils/pusher';
import i18n from '../../i18n';

export type ProfileField = 'nickname' | 'avatarUrl' | 'avatars' | 'bannerUrl' | 'bio' | 'username' | 'birthday' | 'profileMusic';

export interface ProfileUpdates {
  avatarUrl?: string | null;
  avatars?: string[];
  bannerUrl?: string | null;
  nickname?: string;
  bio?: string | null;
  username?: string | null;
  birthday?: string | null;
  profileMusic?: ProfileMusic | null;
  clearedFields?: ProfileField[];
}

export const broadcastProfileUpdate = async (updates: ProfileUpdates): Promise<boolean> => {
  const clearedSet = new Set<ProfileField>(updates.clearedFields || []);
  if (updates.avatarUrl === null) {
    clearedSet.add('avatarUrl');
  }
  const currentNickname = useAuthStore.getState().nickname;
  const currentAvatar = useAuthStore.getState().avatarUrl;
  const currentAvatarsRaw = useAuthStore.getState().avatars || [];
  const currentAvatars = currentAvatarsRaw.length > 0
    ? currentAvatarsRaw
    : (currentAvatar ? [currentAvatar] : []);
  const currentBanner = useAuthStore.getState().bannerUrl;
  const currentUserId = useAuthStore.getState().userId;
  const currentBio = useAuthStore.getState().bio;
  const currentUsername = useAuthStore.getState().username;
  const currentBirthday = useAuthStore.getState().birthday;
  const currentMusic = useAuthStore.getState().profileMusic;
  const currentNumericId = useAuthStore.getState().numericId;
  const myCode = useChatStore.getState().myCode;
  const finalNickname = updates.nickname !== undefined ? updates.nickname : currentNickname;
  const finalAvatar = updates.avatarUrl !== undefined ? updates.avatarUrl : (clearedSet.has('avatarUrl') ? null : currentAvatar);
  const finalAvatars = updates.avatars !== undefined
    ? Array.from(new Set(updates.avatars.filter((u) => typeof u === 'string' && u.trim().length > 0)))
    : (updates.avatarUrl === null || clearedSet.has('avatarUrl'))
      ? []
      : (finalAvatar ? [finalAvatar, ...currentAvatars.filter((u) => u !== finalAvatar)] : currentAvatars);
  const finalBanner = updates.bannerUrl !== undefined ? updates.bannerUrl : (clearedSet.has('bannerUrl') ? null : currentBanner);
  const finalBio = updates.bio !== undefined ? updates.bio : (clearedSet.has('bio') ? null : currentBio);
  const finalUsername = updates.username !== undefined ? updates.username : (clearedSet.has('username') ? null : currentUsername);
  const finalBirthday = updates.birthday !== undefined ? updates.birthday : (clearedSet.has('birthday') ? null : currentBirthday);
  const finalMusic = updates.profileMusic !== undefined ? updates.profileMusic : (clearedSet.has('profileMusic') ? null : currentMusic);

  const resolveServerOptional = (explicit: string | null | undefined, field: ProfileField): string | null | undefined => {
    if (explicit !== undefined) return explicit;
    if (clearedSet.has(field)) return null;
    return undefined;
  };

  const resolvePayloadField = (
    explicit: string | null | undefined,
    field: ProfileField,
    resolved: string | null
  ): string | null | undefined => {
    if (explicit !== undefined || clearedSet.has(field)) return resolved;
    return resolved || undefined;
  };

  const serverBio = resolveServerOptional(updates.bio, 'bio');
  const serverUsername = resolveServerOptional(updates.username, 'username');
  const serverBirthday = resolveServerOptional(updates.birthday, 'birthday');
  const serverBanner = resolveServerOptional(updates.bannerUrl, 'bannerUrl');
  const serverMusic = updates.profileMusic !== undefined ? updates.profileMusic : (clearedSet.has('profileMusic') ? null : undefined);
  const serverAvatars = (updates.avatars !== undefined || updates.avatarUrl !== undefined || clearedSet.has('avatarUrl'))
    ? finalAvatars
    : undefined;

  const publicCode = myCode || currentUserId;
  if (publicCode) {
    try {
      await aivenRelayService.publishPublicProfile(
        publicCode,
        finalNickname,
        updates.avatarUrl !== undefined || clearedSet.has('avatarUrl') ? (finalAvatar ?? null) : (finalAvatar ?? null),
        null,
        serverBio,
        serverUsername,
        serverBirthday,
        serverBanner,
        serverMusic,
        serverAvatars
      );
    } catch (err) {
      const msg = err instanceof Error ? err.message : '';
      if (msg === 'USERNAME_TAKEN') {
        useToastStore.getState().showToast(i18n.t('profile.username_taken', 'Это имя пользователя уже занято'), 'text');
        return false;
      }
    }
  }

  const payload = {
    type: 'profile-update',
    sender: finalNickname,
    senderUserId: currentUserId,
    userId: currentUserId,
    senderCode: myCode,
    numericId: currentNumericId,
    senderId: currentUserId || myCode,
    avatarUrl: finalAvatar,
    avatars: finalAvatars,
    clearedFields: Array.from(clearedSet),
    bannerUrl: resolvePayloadField(updates.bannerUrl, 'bannerUrl', finalBanner),
    nickname: finalNickname,
    bio: resolvePayloadField(updates.bio, 'bio', finalBio),
    username: resolvePayloadField(updates.username, 'username', finalUsername),
    birthday: resolvePayloadField(updates.birthday, 'birthday', finalBirthday),
    profileMusic: updates.profileMusic !== undefined || clearedSet.has('profileMusic') ? finalMusic : (finalMusic || undefined),
    updatedAt: Date.now(),
  };

  if (currentUserId || myCode) {
    const userProfilePatch = {
      nickname: finalNickname,
      avatarUrl: finalAvatar,
      avatars: finalAvatars,
      bio: finalBio,
      username: finalUsername,
      birthday: finalBirthday,
      bannerUrl: finalBanner,
      profileMusic: finalMusic,
    };
    if (currentUserId) {
      useChatStore.getState().setUserProfile(currentUserId, userProfilePatch);
    }
    if (myCode && myCode !== currentUserId) {
      useChatStore.getState().setUserProfile(myCode, userProfilePatch);
    }
  }

  const chats = useChatStore.getState().chats;
  chats.forEach((chat) => {
    if (chat.type === 'private' && chat.id !== 'notes' && chat.id !== 'system_support' && !chat.isOfficial) {
      ablyService.sendMessage(chat.id, payload).catch(() => {});
      const pusher = getPusher();
      const channel = pusher.subscribe(`private-chat-${chat.id}`);
      const send = () => {
        channel.trigger('client-message', payload);
      };
      if (channel.subscribed) send();
      else channel.bind('pusher:subscription_succeeded', send);

      const recipientTargets = Array.from(new Set([
        chat.peerCode,
        chat.originalPeerCode,
        chat.name && /^\d{8}$/.test(chat.name.trim()) ? chat.name.trim() : undefined,
      ].filter((t): t is string => Boolean(t && t !== myCode))));

      for (const target of recipientTargets) {
        aivenRelayService.saveNonMessage(
          chat.id,
          myCode || 'user',
          target,
          JSON.stringify(payload),
          `prof_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`
        ).catch(() => {});
      }
    }
  });

  return true;
};
