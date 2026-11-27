import { useCallback, useRef } from 'react';
import { useChatStore, type Chat } from '../../../store/useChatStore';
import { useAuthStore } from '../../../store/useAuthStore';
import { supabaseService } from '../../../services/supabaseService';
import { groupService } from '../../../services/groupService';
import { channelService } from '../../../services/channelService';
import { lobbyService } from '../../../services/lobbyService';

export const isValidProfileString = (val: unknown): val is string =>
  typeof val === 'string' && val.trim().length > 0 && val.trim() !== 'undefined' && val.trim() !== 'null';

export const sanitizeProfileBio = (val: unknown): string | undefined => {
  if (!isValidProfileString(val)) return undefined;
  const cleaned = val
    .replace(/<!--presence:.*?-->/g, '')
    .replace(/<!--banner:.*?-->/g, '')
    .replace(/<!--music:.*?-->/g, '')
    .replace(/<!--avatars:.*?-->/g, '')
    .trim();
  return cleaned.length > 0 ? cleaned : undefined;
};

export const parseProfileTimestamp = (val?: string | number | null): number => {
  if (typeof val === 'number') return Number.isFinite(val) ? val : 0;
  if (typeof val === 'string' && val.trim().length > 0) {
    const parsed = Date.parse(val);
    return Number.isFinite(parsed) ? parsed : 0;
  }
  return 0;
};

export interface UseProfileSyncParams {
  nickname: string | null;
  myCode: string | null;
  updateChat: (chatId: string, updates: Partial<Chat>) => void;
}

export interface UseProfileSyncResult {
  recoverCorruptedFriendProfiles: () => Promise<void>;
  reconcileSelfProfile: () => Promise<void>;
  syncOfflineFriendProfiles: () => Promise<void>;
}

export const useProfileSync = ({
  nickname,
  myCode,
  updateChat,
}: UseProfileSyncParams): UseProfileSyncResult => {
  const checkedRecoveryChatsRef = useRef<Set<string>>(new Set());

  const recoverCorruptedFriendProfiles = useCallback(async () => {
    const currentChats = useChatStore.getState().chats;
    const privateChats = currentChats.filter((c) => c.type === 'private' && c.id !== 'notes');
    if (privateChats.length === 0) return;

    for (const chat of privateChats) {
      if (checkedRecoveryChatsRef.current.has(chat.id)) continue;
      const isPublicCodeName = Boolean(chat.name && /^\d{8}$/.test(chat.name.trim()));
      const isCorruptedName =
        Boolean(nickname && chat.name === nickname) ||
        chat.name === 'undefined' ||
        chat.name === 'null' ||
        isPublicCodeName;

      const isCorruptedAvatar = Boolean(
        chat.avatarUrl === 'undefined' ||
        chat.avatarUrl === 'null'
      );

      const isCorruptedPeerCode = Boolean(myCode && chat.peerCode === myCode);

      if (!isCorruptedName && !isCorruptedAvatar && !isCorruptedPeerCode) continue;

      let recoveredName: string | undefined;
      let recoveredAvatar: string | undefined = isCorruptedAvatar ? undefined : chat.avatarUrl;
      let recoveredPeerCode: string | undefined = (chat.peerCode && chat.peerCode !== 'undefined' && chat.peerCode !== 'null' && (!myCode || chat.peerCode !== myCode)) ? chat.peerCode : undefined;

      const msgs = useChatStore.getState().messagesByChatId[chat.id] || [];
      const myUserId = useAuthStore.getState().userId;
      for (const m of msgs) {
        if (
          !m.isOutgoing &&
          (!myUserId || m.senderId !== myUserId) &&
          (!myCode || m.senderId !== myCode) &&
          m.sender &&
          (!nickname || m.sender !== nickname) &&
          m.sender !== 'YOU' &&
          m.sender !== 'undefined' &&
          m.sender !== 'null' &&
          !/^\d{8}$/.test(m.sender.trim())
        ) {
          recoveredName = m.sender.trim();
        }
        if (
          m.senderId &&
          myCode &&
          m.senderId !== myCode &&
          m.senderId !== 'undefined' &&
          m.senderId !== 'null' &&
          m.senderId.length >= 8
        ) {
          recoveredPeerCode = m.senderId.trim();
        }
        if (recoveredName && recoveredPeerCode) break;
      }

      try {
        const handshakes = await supabaseService.getHandshakeRecordsForChat(chat.id);
        for (const hs of handshakes) {
          if (hs.sender_code && myCode && hs.sender_code !== myCode && hs.sender_code !== 'undefined' && hs.sender_code !== 'null') {
            if (!recoveredName && hs.sender_nickname && !/^\d{8}$/.test(hs.sender_nickname.trim()) && hs.sender_nickname !== 'undefined' && hs.sender_nickname !== 'null') {
              recoveredName = hs.sender_nickname.trim();
            }
            if (!recoveredAvatar && hs.sender_avatar_url && hs.sender_avatar_url !== 'undefined' && hs.sender_avatar_url !== 'null' && hs.sender_avatar_url.trim()) {
              recoveredAvatar = hs.sender_avatar_url.trim();
            }
            if (!recoveredPeerCode) {
              recoveredPeerCode = hs.sender_code.trim();
            }
            break;
          } else if (
            hs.sender_code && myCode && hs.sender_code !== myCode &&
            hs.sender_nickname &&
            (!nickname || hs.sender_nickname !== nickname) &&
            hs.sender_nickname !== 'undefined' &&
            hs.sender_nickname !== 'null' &&
            !/^\d{8}$/.test(hs.sender_nickname.trim())
          ) {
            if (!recoveredName) recoveredName = hs.sender_nickname.trim();
            if (!recoveredAvatar && hs.sender_avatar_url && hs.sender_avatar_url !== 'undefined' && hs.sender_avatar_url !== 'null' && hs.sender_avatar_url.trim()) {
              recoveredAvatar = hs.sender_avatar_url.trim();
            }
          }
          if (
            hs.recipient_code &&
            myCode &&
            hs.recipient_code !== myCode &&
            !hs.recipient_code.startsWith('CONFIRM:') &&
            hs.recipient_code !== 'undefined' &&
            hs.recipient_code !== 'null'
          ) {
            if (!recoveredPeerCode) {
              recoveredPeerCode = hs.recipient_code.trim();
            }
          }
        }
      } catch (err) {
        console.warn('[Recovery] Failed to fetch handshake for chat', chat.id, err);
      }

      const updates: Partial<Chat> = {};
      const targetCode = (recoveredPeerCode || (!myCode || chat.peerCode !== myCode ? chat.peerCode : undefined))?.trim();
      if (targetCode && targetCode !== 'undefined' && targetCode !== 'null' && (!myCode || targetCode !== myCode)) {
        try {
          const profile = await supabaseService.lookupPublicProfile(targetCode);
          if (profile) {
            if ((profile as any).is_deleted || profile.nickname === '__ORBITA_DELETED__') {
              updateChat(chat.id, {
                isDeletedAccount: true,
                name: '__ORBITA_DELETED__',
                avatarUrl: undefined,
                bannerUrl: undefined,
                username: undefined,
                description: undefined,
                birthday: undefined,
                profileMusic: null,
                online: false,
                lastSeen: undefined,
              });
              checkedRecoveryChatsRef.current.add(chat.id);
              continue;
            }
            if (!recoveredName && profile.nickname && !/^\d{8}$/.test(profile.nickname.trim()) && profile.nickname !== 'undefined' && profile.nickname !== 'null') {
              recoveredName = profile.nickname.trim();
            }
            if (profile.avatar_url && profile.avatar_url !== 'undefined' && profile.avatar_url !== 'null' && profile.avatar_url.trim()) {
              recoveredAvatar = profile.avatar_url.trim();
            }
            if (profile.banner_url && profile.banner_url !== 'undefined' && profile.banner_url !== 'null' && profile.banner_url.trim()) {
              updates.bannerUrl = profile.banner_url.trim();
            }
            if (isValidProfileString(profile.username)) {
              updates.username = profile.username.trim();
            }
            if (isValidProfileString(profile.birthday)) {
              updates.birthday = profile.birthday.trim();
            }
            if (isValidProfileString(profile.bio)) {
              updates.description = profile.bio.trim();
            }
            if (isValidProfileString(profile.numeric_id)) {
              updates.numericId = profile.numeric_id.trim();
            }
            if (profile.profile_music !== undefined) {
              updates.profileMusic = profile.profile_music || null;
            }
          }
        } catch {}
      }

      if (isCorruptedAvatar && (recoveredAvatar === 'undefined' || recoveredAvatar === 'null')) {
        recoveredAvatar = undefined;
      }

      const updatesFinal: Partial<Chat> = { ...updates };
      if (recoveredName && recoveredName !== chat.name && recoveredName !== 'undefined' && recoveredName !== 'null') {
        updatesFinal.name = recoveredName;
      }
      if (isCorruptedAvatar) {
        if (recoveredAvatar !== chat.avatarUrl) {
          updatesFinal.avatarUrl = recoveredAvatar ?? '';
        }
      } else if (recoveredAvatar && recoveredAvatar !== chat.avatarUrl && recoveredAvatar !== 'undefined' && recoveredAvatar !== 'null') {
        updatesFinal.avatarUrl = recoveredAvatar;
      }
      if (recoveredPeerCode && recoveredPeerCode !== chat.peerCode && recoveredPeerCode !== 'undefined' && recoveredPeerCode !== 'null') {
        updatesFinal.peerCode = recoveredPeerCode;
      } else if (chat.peerCode && myCode && chat.peerCode === myCode && !recoveredPeerCode) {
        updatesFinal.peerCode = undefined;
      }

      if (Object.keys(updatesFinal).length > 0) {
        console.log('[Recovery] Cleaned friend profile for chat', chat.id, updatesFinal);
        updateChat(chat.id, updatesFinal);
      }

      const finalName = updatesFinal.name || chat.name;
      const finalAvatar = updatesFinal.avatarUrl !== undefined ? updatesFinal.avatarUrl : chat.avatarUrl;
      const finalPeerCode = updatesFinal.peerCode !== undefined ? updatesFinal.peerCode : chat.peerCode;
      const stillCorrupted =
        Boolean(nickname && finalName === nickname) ||
        finalAvatar === 'undefined' ||
        finalAvatar === 'null' ||
        (myCode && finalPeerCode === myCode);
      if (!stillCorrupted) {
        checkedRecoveryChatsRef.current.add(chat.id);
      }
    }
  }, [nickname, myCode, updateChat]);

  const lastProfileCheckTimeRef = useRef<Map<string, number>>(new Map());
  const lastChannelCheckTimeRef = useRef<Map<string, number>>(new Map());
  const lastSelfProfileSyncRef = useRef<number>(0);

  const reconcileSelfProfile = useCallback(async () => {
    if (typeof navigator !== 'undefined' && !navigator.onLine) return;
    const authState = useAuthStore.getState();
    const chatHydrated = useChatStore.persist?.hasHydrated ? useChatStore.persist.hasHydrated() : true;
    if (!authState._hasHydrated || !chatHydrated) return;

    const now = Date.now();
    const SELF_PROFILE_TTL = 900000;
    if (now - lastSelfProfileSyncRef.current < SELF_PROFILE_TTL) return;

    const currentMyCode = myCode || useChatStore.getState().myCode;
    const lookupKeys = Array.from(new Set([currentMyCode, authState.userId].filter(isValidProfileString)));
    if (lookupKeys.length === 0) return;

    try {
      let pub: Awaited<ReturnType<typeof supabaseService.lookupPublicProfile>> = null;
      let upd: Awaited<ReturnType<typeof supabaseService.getLatestProfileUpdate>> = null;

      for (const key of lookupKeys) {
        const [pubRes, updRes] = await Promise.allSettled([
          supabaseService.lookupPublicProfile(key),
          supabaseService.getLatestProfileUpdate(key),
        ]);
        if (pubRes.status === 'rejected' && updRes.status === 'rejected') {
          throw pubRes.reason || updRes.reason;
        }
        if (!pub && pubRes.status === 'fulfilled' && pubRes.value) pub = pubRes.value;
        if (!upd && updRes.status === 'fulfilled' && updRes.value) upd = updRes.value;
        if (pub && upd) break;
      }

      const pickServerField = (pubVal: unknown, updVal: unknown): string | undefined => {
        const hasPub = isValidProfileString(pubVal);
        const hasUpd = isValidProfileString(updVal);
        if (hasPub && hasUpd) {
          const pubTs = parseProfileTimestamp(pub?.updated_at);
          const updTs = parseProfileTimestamp(upd?.updated_at);
          return updTs > pubTs ? updVal.trim() : pubVal.trim();
        }
        if (hasPub) return pubVal.trim();
        if (hasUpd) return updVal.trim();
        return undefined;
      };

      const latestAuth = useAuthStore.getState();
      const serverNickname = pickServerField(pub?.nickname, upd?.nickname);
      const serverUsername = pickServerField(pub?.username, upd?.username);
      const serverBirthday = pickServerField(pub?.birthday, upd?.birthday);
      const serverBio = sanitizeProfileBio(pickServerField(pub?.bio, upd?.bio));
      const serverBannerUrl = pickServerField(pub?.banner_url, upd?.banner_url);
      const serverAvatarUrl = pickServerField(pub?.avatar_url, upd?.avatar_url);

      if (typeof latestAuth.bio === 'string' && /<!--(?:presence|banner|music|avatars):.*?-->/.test(latestAuth.bio)) {
        const cleanedLocalBio = sanitizeProfileBio(latestAuth.bio) ?? null;
        latestAuth.setBio(cleanedLocalBio);
      }
      const serverAvatars = Array.isArray(upd?.avatars) && upd.avatars.length > 0
        ? upd.avatars
        : (Array.isArray(pub?.avatars) && pub.avatars.length > 0 ? pub.avatars : (serverAvatarUrl ? [serverAvatarUrl] : []));
      if ((!Array.isArray(latestAuth.avatars) || latestAuth.avatars.length === 0) && serverAvatars.length > 0) {
        latestAuth.setAvatars(serverAvatars);
      }

      if (!isValidProfileString(latestAuth.nickname) && serverNickname) {
        latestAuth.setNickname(serverNickname);
      }
      if (!isValidProfileString(latestAuth.username) && serverUsername) {
        latestAuth.setUsername(serverUsername);
      }
      if (!isValidProfileString(latestAuth.birthday) && serverBirthday) {
        latestAuth.setBirthday(serverBirthday);
      }
      if (!sanitizeProfileBio(latestAuth.bio) && serverBio) {
        latestAuth.setBio(serverBio);
      }
      if (!isValidProfileString(latestAuth.bannerUrl) && serverBannerUrl) {
        latestAuth.setBannerUrl(serverBannerUrl);
      }
      if (!isValidProfileString(latestAuth.avatarUrl) && serverAvatarUrl) {
        latestAuth.setAvatarUrl(serverAvatarUrl);
      }

      const profileKey = latestAuth.userId || currentMyCode;
      if (profileKey) {
        const afterAuth = useAuthStore.getState();
        const cachedUser = useChatStore.getState().getUserProfile(profileKey);
        const patch: Partial<Record<'nickname' | 'username' | 'birthday' | 'bio' | 'bannerUrl' | 'avatarUrl', string>> = {};

        const finalNickname = isValidProfileString(afterAuth.nickname) ? afterAuth.nickname : serverNickname;
        const finalUsername = isValidProfileString(afterAuth.username) ? afterAuth.username : serverUsername;
        const finalBirthday = isValidProfileString(afterAuth.birthday) ? afterAuth.birthday : serverBirthday;
        const finalBio = isValidProfileString(afterAuth.bio) ? afterAuth.bio : serverBio;
        const finalBanner = isValidProfileString(afterAuth.bannerUrl) ? afterAuth.bannerUrl : serverBannerUrl;
        const finalAvatar = isValidProfileString(afterAuth.avatarUrl) ? afterAuth.avatarUrl : serverAvatarUrl;

        if (!isValidProfileString(cachedUser?.nickname) && finalNickname) patch.nickname = finalNickname;
        if (!isValidProfileString(cachedUser?.username) && finalUsername) patch.username = finalUsername;
        if (!isValidProfileString(cachedUser?.birthday) && finalBirthday) patch.birthday = finalBirthday;
        if (!isValidProfileString(cachedUser?.bio) && finalBio) patch.bio = finalBio;
        if (!isValidProfileString(cachedUser?.bannerUrl) && finalBanner) patch.bannerUrl = finalBanner;
        if (!isValidProfileString(cachedUser?.avatarUrl) && finalAvatar) patch.avatarUrl = finalAvatar;

        if (Object.keys(patch).length > 0) {
          useChatStore.getState().setUserProfile(profileKey, patch);
        }
      }

      lastSelfProfileSyncRef.current = now;
    } catch {}
  }, [myCode]);

  const syncOfflineFriendProfiles = useCallback(async () => {
    if (typeof navigator !== 'undefined' && !navigator.onLine) return;
    const currentMyCode = useChatStore.getState().myCode;
    const currentChats = useChatStore.getState().chats;
    const privateChats = currentChats.filter((c) => c.type === 'private' && c.id !== 'notes');
    const now = Date.now();
    const PROFILE_TTL = 900000;

    const staleChats = privateChats.filter((chat) => {
      const lastCheck = lastProfileCheckTimeRef.current.get(chat.id) || 0;
      return now - lastCheck >= PROFILE_TTL;
    });
    if (staleChats.length === 0) return;

    const batchKeys = new Set<string>();
    const peerLookupByChat = new Map<string, string[]>();
    for (const chat of staleChats) {
      lastProfileCheckTimeRef.current.set(chat.id, now);
      const keysForChat = Array.from(new Set([
        chat.peerCode && chat.peerCode !== currentMyCode ? chat.peerCode.trim() : '',
        chat.originalPeerCode && chat.originalPeerCode !== currentMyCode ? chat.originalPeerCode.trim() : '',
        chat.numericId && chat.numericId !== currentMyCode ? chat.numericId.trim() : '',
        chat.name && /^\d{8}$/.test(chat.name.trim()) && chat.name !== currentMyCode ? chat.name.trim() : '',
        chat.id,
      ].filter(Boolean)));
      peerLookupByChat.set(chat.id, keysForChat);
      for (const k of keysForChat) batchKeys.add(k);
    }

    const batchMap = await supabaseService.fetchProfilesBatch(Array.from(batchKeys)).catch(() => new Map());

    for (const chat of staleChats) {
      try {
        const myUserId = useAuthStore.getState().userId;
        const keysForChat = peerLookupByChat.get(chat.id) || [];
        const sources: Array<{
          ts: number;
          nickname?: string | null;
          avatar_url?: string | null;
          avatars?: string[];
          banner_url?: string | null;
          username?: string | null;
          birthday?: string | null;
          bio?: string | null;
          numeric_id?: string | null;
          user_code?: string | null;
          profile_music?: any;
        }> = [];

        for (const k of keysForChat) {
          const rec = batchMap.get(k);
          if (!rec) continue;
          const isMyOwn = Boolean(
            (currentMyCode && rec.sender_code === currentMyCode) ||
            (myUserId && (rec.user_id === myUserId || rec.sender_id === myUserId))
          );
          if (isMyOwn) continue;
          sources.push({
            ...rec,
            user_code: rec.sender_code || null,
            ts: parseProfileTimestamp(rec.updated_at),
          });
        }

        if (sources.length === 0) {
          continue;
        }

        if (sources.some((s: any) => s.is_deleted || s.nickname === '__ORBITA_DELETED__')) {
          updateChat(chat.id, {
            isDeletedAccount: true,
            name: '__ORBITA_DELETED__',
            avatarUrl: undefined,
            bannerUrl: undefined,
            username: undefined,
            description: undefined,
            birthday: undefined,
            profileMusic: null,
            online: false,
            lastSeen: undefined,
          });
          lastProfileCheckTimeRef.current.set(chat.id, now);
          continue;
        }

        const pickBestString = (getter: (s: typeof sources[number]) => unknown): string | undefined => {
          let bestVal: string | undefined;
          let bestTs = -1;
          for (const src of sources) {
            const val = getter(src);
            if (isValidProfileString(val)) {
              const trimmed = val.trim();
              if (bestVal === undefined || src.ts > bestTs) {
                bestVal = trimmed;
                bestTs = src.ts;
              }
            }
          }
          return bestVal;
        };

        const updates: Partial<Chat> = {};
        const nextNick = pickBestString((s) => s.nickname);
        const nextAvatar = pickBestString((s) => s.avatar_url);
        const nextBanner = pickBestString((s) => s.banner_url);
        const nextUsername = pickBestString((s) => s.username);
        const nextBirthday = pickBestString((s) => s.birthday);
        const nextBio = sanitizeProfileBio(pickBestString((s) => s.bio));
        const nextNumericId = pickBestString((s) => s.numeric_id);
        const nextPeerCode = pickBestString((s) => s.user_code);

        let hasMusicCandidate = false;
        let bestMusic: any = undefined;
        let bestMusicTs = -1;
        for (const src of sources) {
          if (src.profile_music !== undefined) {
            if (!hasMusicCandidate || src.ts > bestMusicTs || (src.ts === bestMusicTs && src.profile_music && !bestMusic)) {
              bestMusic = src.profile_music || null;
              bestMusicTs = src.ts;
              hasMusicCandidate = true;
            }
          }
        }

        let hasAvatarsCandidate = false;
        let bestAvatars: string[] = [];
        let bestAvatarsTs = -1;
        for (const src of sources) {
          if (Array.isArray(src.avatars)) {
            if (!hasAvatarsCandidate || src.ts > bestAvatarsTs || (src.ts === bestAvatarsTs && src.avatars.length > 0)) {
              bestAvatars = src.avatars;
              bestAvatarsTs = src.ts;
              hasAvatarsCandidate = true;
            }
          }
        }
        const serverClearedAvatar = sources.some((s) => s.avatar_url === null) && !nextAvatar;

        if (nextNick && nextNick !== chat.name) updates.name = nextNick;
        if (serverClearedAvatar && chat.avatarUrl) {
          (updates as any).avatarUrl = null;
        } else if (nextAvatar && nextAvatar !== chat.avatarUrl) {
          updates.avatarUrl = nextAvatar;
        }
        if (hasAvatarsCandidate && JSON.stringify(bestAvatars) !== JSON.stringify(chat.avatars || [])) {
          updates.avatars = bestAvatars;
        }
        if (nextBanner && nextBanner !== chat.bannerUrl) updates.bannerUrl = nextBanner;
        if (nextUsername && nextUsername !== chat.username) updates.username = nextUsername;
        if (nextBirthday && nextBirthday !== chat.birthday) updates.birthday = nextBirthday;
        if (nextBio && nextBio !== chat.description) updates.description = nextBio;
        if (nextNumericId && nextNumericId !== chat.numericId) updates.numericId = nextNumericId;
        if (hasMusicCandidate && JSON.stringify(bestMusic || null) !== JSON.stringify(chat.profileMusic || null)) {
          updates.profileMusic = bestMusic || null;
        }
        if (nextPeerCode && (!currentMyCode || nextPeerCode !== currentMyCode) && !chat.peerCode) {
          updates.peerCode = nextPeerCode;
          if (!chat.originalPeerCode) {
            updates.originalPeerCode = nextPeerCode;
          }
        }

        if (Object.keys(updates).length > 0) {
          updateChat(chat.id, updates);
        }
        lastProfileCheckTimeRef.current.set(chat.id, now);
      } catch {}
    }

    return;

    const currentChannels = useChatStore.getState().chats.filter((c) => c.type === 'channel');
    for (const ch of currentChannels) {
      const lastCheck = lastChannelCheckTimeRef.current.get(ch.id) || 0;
      if (now - lastCheck < PROFILE_TTL) {
        continue;
      }
      lastChannelCheckTimeRef.current.set(ch.id, now);
      channelService.getChannel(ch.id).then((info: any) => {
        if (info) {
          const current = useChatStore.getState().chats.find((c) => c.id === ch.id);
          if (current?.updatedAt && info.updatedAt && current.updatedAt > info.updatedAt) {
            return;
          }
          const currentUserId = useAuthStore.getState().userId;
          const isCreator = Boolean(
            current?.isOwner ||
            current?.role === 'owner' ||
            (currentUserId && (
              (info.creatorId && info.creatorId === currentUserId) ||
              (ch.creatorId && ch.creatorId === currentUserId) ||
              (current?.creatorId && current.creatorId === currentUserId) ||
              (current?.members?.some(m => m.userId === currentUserId && (m.role === 'owner' || m.role === 'admin')))
            ))
          );
          const updates: Partial<Chat> = {
            subscribersCount: info.subscribersCount,
            creatorId: info.creatorId || ch.creatorId,
            creatorNickname: info.creatorNickname || ch.creatorNickname,
          };
          if (isCreator) {
            updates.isOwner = true;
          }
          if (info.name) updates.name = info.name;
          if (info.description !== undefined) updates.description = info.description;
          updates.avatarUrl = info.avatarUrl || undefined;
          if (info.updatedAt) updates.updatedAt = info.updatedAt;
          useChatStore.getState().updateChat(ch.id, updates);
        }
      }).catch(() => {});
    }

    const currentGroups = useChatStore.getState().chats.filter((c) => c.type === 'group');
    for (const grp of currentGroups) {
      const lastCheck = lastProfileCheckTimeRef.current.get(grp.id) || 0;
      if (now - lastCheck < PROFILE_TTL) {
        continue;
      }
      lastProfileCheckTimeRef.current.set(grp.id, now);
      groupService.getGroup(grp.id).then((info) => {
        if (info && info.members && info.members.length > 0) {
          const myUid = useAuthStore.getState().userId;
          const myC = useChatStore.getState().myCode;
          const myNick = useAuthStore.getState().nickname;
          const isStillMember = info.members.some((m: any) => {
            const mCodes = [m.userId, m.userCode, m.user_id, m.user_code].filter(Boolean);
            if (myUid && mCodes.includes(myUid)) return true;
            if (myC && mCodes.includes(myC)) return true;
            if (myNick && m.nickname === myNick) return true;
            return false;
          });
          if (!isStillMember) {
            useChatStore.getState().deleteChat(grp.id);
            return;
          }
          useChatStore.getState().updateChat(grp.id, {
            name: info.name,
            description: info.description || '',
            avatarUrl: info.avatarUrl || undefined,
            members: info.members as any[],
            membersCount: (info.members && info.members.length > 0) ? info.members.length : (info.membersCount || 1),
            creatorNickname: info.creatorNickname,
          });
        }
      }).catch(() => {});
    }

    const currentLobbies = useChatStore.getState().chats.filter((c) => c.id.startsWith('lobby_'));
    for (const lob of currentLobbies) {
      const lastCheck = lastProfileCheckTimeRef.current.get(lob.id) || 0;
      if (now - lastCheck < PROFILE_TTL) {
        continue;
      }
      lastProfileCheckTimeRef.current.set(lob.id, now);
      const rawLobbyId = lob.id.replace(/^lobby_/, '');
      lobbyService.getLobbyById(rawLobbyId).then(async (lobbyData) => {
        if (!lobbyData) {
          useChatStore.getState().deleteChat(lob.id);
          return;
        }
        const myUid = useAuthStore.getState().userId;
        const myC = useChatStore.getState().myCode;
        if (lobbyData.creatorCode === myC || (myUid && lobbyData.creatorCode === myUid)) {
          return;
        }
        const members = await lobbyService.getLobbyMembers(rawLobbyId);
        const isStillMember = members.some((m) => {
          return (myC && m.userCode === myC) || (myUid && (m as any).userId === myUid);
        });
        if (!isStillMember) {
          useChatStore.getState().deleteChat(lob.id);
        }
      }).catch(() => {});
    }
  }, [updateChat]);

  return {
    recoverCorruptedFriendProfiles,
    reconcileSelfProfile,
    syncOfflineFriendProfiles,
  };
};
