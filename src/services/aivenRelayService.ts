import { relayRouter } from './relayRouter';
import { getVercelBaseUrl } from './gatewayManager';
import { SUPPORT_AVATAR_URL } from './supportService';
import { networkManager } from './networkManager';

import type { ProfileMusic } from '../store/chat/types';

export type {
  OfflineMessageRecord,
  OfflineHandshakeRecord,
  ProfileUpdateRecord,
  UserDirectoryRecord,
  UserPublicKeysRecord,
  OneTimePreKeyRecord,
  PreKeyBundle,
} from './relayTypes';
import type {
  OfflineMessageRecord,
  OfflineHandshakeRecord,
  ProfileUpdateRecord,
  UserDirectoryRecord,
  PreKeyBundle,
} from './relayTypes';

class AivenRelayService {
  private failedRelays: Map<string, number> = new Map();
  private presenceHeartbeatTimers: Map<string, ReturnType<typeof setInterval>> = new Map();
  private lastPresenceWriteAt: Map<string, number> = new Map();

  private getOrderedRelays(key?: string) {
    const nodes = relayRouter.getNodes();
    if (!key || nodes.length <= 1) return nodes;
    const primary = relayRouter.getRelayForRecipient(key);
    return [primary, ...nodes.filter((n) => n.url !== primary.url)];
  }

  async checkHealth(timeoutMs = 3000): Promise<boolean> {
    try {
      const res = await networkManager.safeFetch(`${getVercelBaseUrl()}/health`, { method: 'GET' }, timeoutMs, 0);
      return res.ok;
    } catch {
      return false;
    }
  }

  async allocateUserId(
    authUserId: string,
    signingPublicKey?: string | null,
    nickname?: string | null
  ): Promise<string | null> {
    const cleanUid = authUserId?.trim();
    if (!cleanUid) return null;

    return networkManager.deduplicateRequest(`register_id:${cleanUid}`, async () => {
      const relays = this.getOrderedRelays(cleanUid);
      let lastError: any = null;

      for (const relay of relays) {
        try {
          const res = await networkManager.safeFetch(
            `${relay.url}/relay/register-id`,
            {
              method: 'POST',
              headers: { 'Content-Type': 'application/json' },
              body: JSON.stringify({
                authUserId: cleanUid,
                signingPublicKey: signingPublicKey || null,
                nickname: nickname || null,
              }),
            },
            8000,
            1
          );
          if (!res.ok) {
            const errData = await res.json().catch(() => ({ error: res.statusText }));
            throw new Error(errData?.error || `HTTP ${res.status}`);
          }
          const data = (await res.json()) as { publicId?: string };
          if (data?.publicId && /^\d{8}$/.test(data.publicId)) {
            return data.publicId;
          }
        } catch (err) {
          lastError = err;
        }
      }

      if (lastError) {
        throw lastError;
      }
      return null;
    });
  }

  async sendOfflineMessage(
    chatId: string,
    senderId: string,
    recipientId: string,
    ciphertext: string,
    index: number,
    dhPublicKey: string,
    clientMsgId?: string,
    prevChainCount?: number
  ): Promise<void> {
    const allRelays = this.getOrderedRelays(recipientId);
    let lastError: any = null;

    for (const relay of allRelays) {
      try {
        const res = await networkManager.safeFetch(
          `${relay.url}/relay/message`,
          {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
              chatId,
              senderId,
              recipientId,
              ciphertext,
              messageIndex: index,
              dhPublicKey,
              clientMsgId,
              prevChainCount,
            }),
          },
          8000,
          0
        );

        if (!res.ok) {
          const errorData = await res.json().catch(() => ({ error: res.statusText }));
          throw new Error(errorData.error || `HTTP ${res.status}`);
        }
        return;
      } catch (err) {
        lastError = err;
      }
    }

    throw lastError || new Error('All relays failed');
  }

  async saveNonMessage(
    chatId: string,
    senderId: string,
    recipientId: string,
    plaintext: string,
    messageId: string
  ): Promise<void> {
    for (const relay of relayRouter.getNodes()) {
      try {
        const res = await fetch(`${relay.url}/relay/non-message`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            id: messageId,
            chatId,
            senderId,
            recipientId,
            ciphertext: plaintext,
          }),
        });
        if (res.ok) return;
      } catch {}
    }
  }

  async getPendingNonMessagesBatch(recipientIds: string[]): Promise<OfflineMessageRecord[]> {
    if (!recipientIds || recipientIds.length === 0) return [];
    const cleanIds = Array.from(new Set(recipientIds.map((id) => id.trim()).filter(Boolean)));
    if (cleanIds.length === 0) return [];

    const allNonMessages: OfflineMessageRecord[] = [];
    const seenIds = new Set<string>();
    const idsParam = cleanIds.join(',');

    for (const relay of relayRouter.getNodes()) {
      try {
        const res = await networkManager.safeFetch(
          `${relay.url}/relay/non-messages?recipientIds=${encodeURIComponent(idsParam)}`,
          undefined,
          7000,
          1
        );
        if (res.ok) {
          const data = (await res.json()) as { non_messages: OfflineMessageRecord[] };
          for (const rec of data?.non_messages || []) {
            if (!seenIds.has(rec.id)) {
              seenIds.add(rec.id);
              allNonMessages.push(rec);
            }
          }
          return allNonMessages;
        }
      } catch {}
    }

    return allNonMessages;
  }

  async getPendingNonMessages(recipientId: string): Promise<OfflineMessageRecord[]> {
    return this.getPendingNonMessagesBatch([recipientId]);
  }

  async markNonMessageDelivered(messageId: string): Promise<void> {
    if (!messageId) return;
    for (const relay of relayRouter.getNodes()) {
      fetch(`${relay.url}/relay/non-message/delivered`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ messageId }),
      }).catch(() => {});
    }
  }

  async purgeServerMessages(chatId: string, messageIds: string[]): Promise<void> {
    if (!messageIds || messageIds.length === 0) return;
    const cleanIds = Array.from(new Set(messageIds.filter(Boolean)));
    if (cleanIds.length === 0) return;

    const relays = relayRouter.getNodes();
    const CHUNK = 50;
    for (let i = 0; i < cleanIds.length; i += CHUNK) {
      const chunk = cleanIds.slice(i, i + CHUNK);
      await Promise.all(
        relays.map((relay) =>
          fetch(`${relay.url}/relay/delete-messages`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ chatId, messageIds: chunk }),
          }).catch(() => {})
        )
      );
    }
  }

  async sendOfflineDeleteMessagesBatch(
    chatId: string,
    messageIds: string[],
    recipientId?: string,
    senderId?: string
  ): Promise<void> {
    if (!chatId || !recipientId || !messageIds || messageIds.length === 0) return;
    const cleanIds = Array.from(new Set(messageIds.filter(Boolean)));
    if (cleanIds.length === 0) return;

    const CHUNK = 50;
    for (let i = 0; i < cleanIds.length; i += CHUNK) {
      const chunk = cleanIds.slice(i, i + CHUNK);
      const deletePayload = JSON.stringify({
        type: 'delete-messages',
        targetMessageIds: chunk,
        chatId,
      });
      const eventId = `del_batch_${Date.now()}_${i}_${Math.random().toString(36).slice(2, 7)}`;
      await this.sendOfflineMessage(
        chatId,
        senderId || 'system',
        recipientId,
        deletePayload,
        0,
        'PRE_HANDSHAKE',
        eventId
      ).catch(() => {});
    }
  }

  async deleteMessage(
    chatId: string,
    messageId: string,
    recipientId?: string,
    senderId?: string
  ): Promise<void> {
    if (!chatId || !messageId) return;
    for (const relay of this.getOrderedRelays(chatId)) {
      try {
        const res = await fetch(`${relay.url}/relay/delete-message`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ chatId, messageId, recipientId, senderId }),
        });
        if (res.ok) return;
      } catch {}
    }
  }

  async deleteChatData(chatId: string, recipientId?: string | string[], senderId?: string, mediaUrls?: string[]): Promise<void> {
    if (!chatId || chatId === 'notes') return;
    for (const relay of this.getOrderedRelays(chatId)) {
      try {
        const res = await fetch(`${relay.url}/relay/delete-chat`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ chatId, recipientId, senderId, mediaUrls: mediaUrls && mediaUrls.length > 0 ? mediaUrls : undefined }),
        });
        if (res.ok) return;
      } catch {}
    }
  }

  async clearChatHistory(chatId: string, recipientId?: string | string[], senderId?: string): Promise<void> {
    if (!chatId || chatId === 'notes') return;
    for (const relay of this.getOrderedRelays(chatId)) {
      try {
        const res = await fetch(`${relay.url}/relay/clear-history`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ chatId, recipientId, senderId }),
        });
        if (res.ok) return;
      } catch {}
    }
  }

  async getPendingMessagesBatch(recipientIds: string[]): Promise<OfflineMessageRecord[]> {
    if (!recipientIds || recipientIds.length === 0) return [];
    const cleanIds = Array.from(new Set(recipientIds.map((id) => (id || '').trim()).filter(Boolean))).sort();
    if (cleanIds.length === 0) return [];

    return networkManager.deduplicateRequest(`pending_msgs:${cleanIds.join(',')}`, async () => {
      for (const relay of this.getOrderedRelays(cleanIds[0])) {
        const lastFail = this.failedRelays.get(relay.url) || 0;
        if (Date.now() - lastFail < 5000) continue;

        try {
          const url = `${relay.url}/relay/messages?recipientIds=${encodeURIComponent(cleanIds.join(','))}`;
          const res = await networkManager.safeFetch(url, undefined, 6000, 1);
          if (res.ok) {
            const data = (await res.json()) as { messages: OfflineMessageRecord[] };
            if (Array.isArray(data.messages)) {
              return data.messages;
            }
          } else {
            this.failedRelays.set(relay.url, Date.now());
          }
        } catch {
          this.failedRelays.set(relay.url, Date.now());
        }
      }

      return [];
    });
  }

  async getPendingMessages(recipientId: string): Promise<OfflineMessageRecord[]> {
    return this.getPendingMessagesBatch([recipientId]);
  }

  async markMessageDelivered(messageId: string, recipientId?: string): Promise<void> {
    if (!messageId) return;
    const relays = recipientId ? relayRouter.getActiveRelaysForMe(recipientId) : relayRouter.getNodes();
    await Promise.all(
      relays.map((relay) =>
        networkManager.safeFetch(
          `${relay.url}/relay/message/delivered`,
          {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ messageId }),
          },
          5000,
          0
        ).catch(() => {})
      )
    );
  }

  async sendOfflineHandshake(
    chatId: string,
    recipientCode: string,
    senderNickname: string,
    senderPublicKey: string,
    senderAvatarUrl: string | null,
    senderCode: string,
    senderUsername?: string | null,
    senderBirthday?: string | null
  ): Promise<void> {
    const allRelays = this.getOrderedRelays(recipientCode);
    let lastError: any = null;

    const relayPayload: Record<string, any> = {
      chatId,
      recipientCode,
      senderNickname,
      senderPublicKey,
      senderAvatarUrl,
      senderCode,
    };
    if (senderUsername !== undefined) relayPayload.senderUsername = senderUsername;
    if (senderBirthday !== undefined) relayPayload.senderBirthday = senderBirthday;

    for (const relay of allRelays) {
      try {
        const res = await networkManager.safeFetch(
          `${relay.url}/relay/handshake`,
          {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify(relayPayload),
          },
          6000,
          0
        );
        if (!res.ok) {
          const errorData = await res.json().catch(() => ({ error: res.statusText }));
          throw new Error(errorData.error || `HTTP ${res.status}`);
        }
        return;
      } catch (err) {
        lastError = err;
      }
    }

    throw lastError || new Error('All relay nodes failed');
  }

  async getPendingHandshakesBatch(recipientCodes: string[]): Promise<OfflineHandshakeRecord[]> {
    if (!recipientCodes || recipientCodes.length === 0) return [];
    const cleanCodes = Array.from(new Set(recipientCodes.map((c) => c.trim()).filter(Boolean))).sort();
    if (cleanCodes.length === 0) return [];
    const codesParam = cleanCodes.join(',');

    return networkManager.deduplicateRequest(`pending_hs:${codesParam}`, async () => {
      const allHandshakes: OfflineHandshakeRecord[] = [];
      const seenIds = new Set<string>();

      for (const relay of relayRouter.getNodes()) {
        const lastFail = this.failedRelays.get(relay.url) || 0;
        if (Date.now() - lastFail < 5000) continue;

        try {
          const res = await networkManager.safeFetch(
            `${relay.url}/relay/handshakes?recipientCodes=${encodeURIComponent(codesParam)}`,
            undefined,
            6000,
            1
          );
          if (res.ok) {
            const data = (await res.json()) as { handshakes: OfflineHandshakeRecord[] };
            for (const hs of data.handshakes || []) {
              if (!seenIds.has(hs.id)) {
                seenIds.add(hs.id);
                allHandshakes.push(hs);
              }
            }
            break;
          } else {
            this.failedRelays.set(relay.url, Date.now());
          }
        } catch {
          this.failedRelays.set(relay.url, Date.now());
        }
      }

      return allHandshakes.sort((a, b) => new Date(a.created_at).getTime() - new Date(b.created_at).getTime());
    });
  }

  async getPendingHandshakes(recipientCode: string): Promise<OfflineHandshakeRecord[]> {
    return this.getPendingHandshakesBatch([recipientCode]);
  }

  async markHandshakeConsumed(handshakeId: string, _recipientCode?: string): Promise<void> {
    if (!handshakeId) return;
    await Promise.all(
      relayRouter.getNodes().map((relay) =>
        fetch(`${relay.url}/relay/handshake/consumed`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ handshakeId }),
        }).catch(() => {})
      )
    );
  }

  private normalizeUsername(username?: string | null): string | null | undefined {
    if (username === undefined) return undefined;
    if (username === null) return null;
    const cleaned = username.replace(/^@+/, '').trim().toLowerCase();
    return cleaned.length > 0 ? cleaned : null;
  }

  private coalesceProfileRecords(records: ProfileUpdateRecord[]): ProfileUpdateRecord | null {
    if (!records || records.length === 0) return null;
    const newest = records[0];
    const newestSender = newest.sender_code ? newest.sender_code.toLowerCase() : null;
    const ownerRecords = records.filter((r) => {
      if (!newestSender) {
        return !r.sender_code || (r.chat_id && newest.chat_id && r.chat_id.toLowerCase() === newest.chat_id.toLowerCase());
      }
      return !r.sender_code || r.sender_code.toLowerCase() === newestSender;
    });
    const pick = <K extends keyof ProfileUpdateRecord>(key: K): ProfileUpdateRecord[K] | null => {
      for (const r of ownerRecords) {
        const val = r[key];
        if (val !== undefined && val !== null && val !== '') {
          return val;
        }
      }
      return null;
    };
    return {
      ...newest,
      nickname: pick('nickname'),
      avatar_url: pick('avatar_url'),
      avatars: ownerRecords.find((r) => Array.isArray(r.avatars) && r.avatars.length > 0)?.avatars || (pick('avatar_url') ? [pick('avatar_url')!] : []),
      banner_url: pick('banner_url'),
      username: pick('username'),
      bio: pick('bio'),
      birthday: pick('birthday'),
      profile_music: ownerRecords.find((r) => r.profile_music !== undefined)?.profile_music ?? null,
      sender_code: pick('sender_code'),
      numeric_id: pick('numeric_id'),
      hide_profile_id: ownerRecords.find((r) => r.hide_profile_id !== undefined && r.hide_profile_id !== null)?.hide_profile_id ?? null,
    };
  }

  invalidateProfileCache(...codes: Array<string | null | undefined>): void {
    const unique = Array.from(new Set(codes.map((c) => c?.trim()).filter((c): c is string => Boolean(c))));
    for (const c of unique) {
      networkManager.invalidateCache(`profile_update:${c}:`);
      networkManager.invalidateCache(`public_profile:${c}`);
    }
    networkManager.invalidateCache('profiles_batch:');
  }

  private async fetchProfileCandidates(chatId: string, excludeCode?: string): Promise<ProfileUpdateRecord[]> {
    const nodes = relayRouter.getNodes();
    const queryParam = excludeCode ? `&excludeCode=${encodeURIComponent(excludeCode)}` : '';
    const ex = excludeCode ? excludeCode.toLowerCase() : null;
    const candidates: ProfileUpdateRecord[] = [];

    const relayResults = await Promise.allSettled(
      nodes.map(async (relay) => {
        const res = await networkManager.safeFetch(
          `${relay.url}/relay/profile?chatId=${encodeURIComponent(chatId)}${queryParam}`,
          undefined,
          7000,
          1
        );
        if (!res.ok) return null;
        const data = (await res.json()) as { profile: ProfileUpdateRecord | null };
        return data?.profile ? this.parseProfileRow(data.profile) : null;
      })
    );

    for (const res of relayResults) {
      if (res.status === 'fulfilled' && res.value) {
        const p = res.value;
        if (ex && p.sender_code && p.sender_code.toLowerCase() === ex) continue;
        candidates.push(p);
      }
    }

    if (candidates.length === 0) return [];

    candidates.sort((a, b) => {
      const tA = a.updated_at ? new Date(a.updated_at).getTime() : 0;
      const tB = b.updated_at ? new Date(b.updated_at).getTime() : 0;
      return tB - tA;
    });

    if (!ex) {
      const targetLower = chatId.toLowerCase();
      const directPublic = candidates.filter((c) =>
        (c.sender_code && c.sender_code.toLowerCase() === targetLower) ||
        (c.chat_id && c.chat_id.toLowerCase() === targetLower && !c.sender_code)
      );
      if (directPublic.length > 0) {
        return directPublic;
      }
    }

    return candidates;
  }

  async saveProfileUpdate(
    chatId: string,
    nickname: string | null,
    avatarUrl: string | null,
    senderCode?: string | null,
    bio?: string | null,
    username?: string | null,
    birthday?: string | null,
    bannerUrl?: string | null,
    profileMusic?: ProfileMusic | null,
    avatars?: string[]
  ): Promise<void> {
    if (!chatId || chatId === 'notes') return;

    let cleanUsername = this.normalizeUsername(username);
    const cleanBirthday = birthday !== undefined ? (birthday || null) : undefined;
    let cleanBannerUrl = bannerUrl !== undefined ? (bannerUrl || null) : undefined;
    let cleanBio = bio !== undefined ? (bio || null) : undefined;
    const cleanNickname: string | null | undefined = nickname !== undefined ? nickname : undefined;
    const cleanAvatarUrl: string | null | undefined = avatarUrl !== undefined ? avatarUrl : undefined;
    let cleanMusic: ProfileMusic | null | undefined = profileMusic;

    if (typeof cleanBio === 'string') {
      const bannerMatch = cleanBio.match(/<!--banner:(.*?)-->/);
      if (bannerMatch && cleanBannerUrl === undefined) {
        cleanBannerUrl = bannerMatch[1] || null;
      }
      const musicMatch = cleanBio.match(/<!--music:(.*?)-->/);
      if (musicMatch && cleanMusic === undefined) {
        try {
          cleanMusic = JSON.parse(decodeURIComponent(musicMatch[1]));
        } catch {}
      }
      cleanBio = cleanBio.replace(/<!--banner:.*?-->/g, '').replace(/<!--music:.*?-->/g, '').trim() || null;
    }

    if (cleanUsername) {
      try {
        const isAvailable = await this.isUsernameAvailable(cleanUsername, senderCode || chatId);
        if (!isAvailable) {
          throw new Error('USERNAME_TAKEN');
        }
      } catch (err: any) {
        if (err?.message === 'USERNAME_TAKEN') {
          throw err;
        }
      }
    }

    const relayBody: Record<string, any> = { chatId };
    if (cleanNickname !== undefined) relayBody.nickname = cleanNickname;
    if (cleanAvatarUrl !== undefined) relayBody.avatarUrl = cleanAvatarUrl;
    if (cleanBannerUrl !== undefined) relayBody.bannerUrl = cleanBannerUrl;
    if (senderCode !== undefined) relayBody.senderCode = senderCode;
    if (cleanBio !== undefined) relayBody.bio = cleanBio;
    if (cleanUsername !== undefined) relayBody.username = cleanUsername;
    if (cleanBirthday !== undefined) relayBody.birthday = cleanBirthday;
    if (cleanMusic !== undefined) relayBody.profileMusic = cleanMusic;
    if (avatars !== undefined) relayBody.avatars = avatars;

    let relaySuccessCount = 0;
    let lastRelayError: any = null;

    for (const relay of this.getOrderedRelays(chatId)) {
      try {
        const res = await fetch(`${relay.url}/relay/profile`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(relayBody),
        });
        if (res.status === 409) {
          throw new Error('USERNAME_TAKEN');
        }
        if (!res.ok) {
          const errData = await res.json().catch(() => ({ error: res.statusText }));
          throw new Error(errData?.error || `HTTP ${res.status}`);
        }
        relaySuccessCount++;
        break;
      } catch (err: any) {
        if (err?.message === 'USERNAME_TAKEN') {
          throw err;
        }
        lastRelayError = err;
      }
    }

    if (relaySuccessCount === 0) {
      throw lastRelayError || new Error('Failed to save profile update on all relay nodes');
    }

    networkManager.invalidateCache(`profile_update:${chatId}:`);
    networkManager.invalidateCache(`public_profile:${chatId}`);
    if (senderCode) {
      networkManager.invalidateCache(`profile_update:${senderCode}:`);
      networkManager.invalidateCache(`public_profile:${senderCode}`);
    }
    networkManager.invalidateCache('profiles_batch:');
    if (cleanUsername) {
      networkManager.invalidateCache(`profile_username:${cleanUsername}`);
    }
  }

  private parseProfileRow(row: any): ProfileUpdateRecord | null {
    if (!row) return null;
    let bannerUrl = row.banner_url || null;
    let profileMusic: ProfileMusic | null = row.profile_music || null;
    let avatars: string[] = Array.isArray(row.avatars)
      ? row.avatars.filter((u: any) => typeof u === 'string' && u.trim().length > 0)
      : [];
    let bio = row.bio || null;
    if (bio && typeof bio === 'string') {
      const bannerMatch = bio.match(/<!--banner:(.*?)-->/);
      if (bannerMatch) {
        if (!bannerUrl) {
          bannerUrl = bannerMatch[1] || null;
        }
        bio = bio.replace(/<!--banner:.*?-->/g, '').trim() || null;
      }
      const musicMatch = bio?.match(/<!--music:(.*?)-->/);
      if (musicMatch) {
        if (!profileMusic) {
          try {
            profileMusic = JSON.parse(decodeURIComponent(musicMatch[1]));
          } catch {}
        }
        bio = bio!.replace(/<!--music:.*?-->/g, '').trim() || null;
      }
      const avatarsMatch = bio?.match(/<!--avatars:(.*?)-->/);
      if (avatarsMatch) {
        if (avatars.length === 0) {
          try {
            const parsed = JSON.parse(decodeURIComponent(avatarsMatch[1]));
            if (Array.isArray(parsed)) {
              avatars = parsed.filter((u: any) => typeof u === 'string' && u.trim().length > 0);
            }
          } catch {}
        }
        bio = bio!.replace(/<!--avatars:.*?-->/g, '').trim() || null;
      }
    }
    if (avatars.length === 0 && row.avatar_url && typeof row.avatar_url === 'string' && row.avatar_url.trim()) {
      avatars = [row.avatar_url.trim()];
    }
    const normalizedUsername = this.normalizeUsername(row.username);
    return {
      ...row,
      username: normalizedUsername === undefined ? null : normalizedUsername,
      avatars,
      banner_url: bannerUrl,
      profile_music: profileMusic,
      bio,
    };
  }

  async getLatestProfileUpdate(chatId: string, excludeCode?: string): Promise<ProfileUpdateRecord | null> {
    if (!chatId || chatId === 'notes') return null;
    const cacheKey = `profile_update:${chatId}:${excludeCode || ''}`;
    const cached = networkManager.getCached<ProfileUpdateRecord>(cacheKey);
    if (cached) return cached;

    return networkManager.deduplicateRequest(cacheKey, async () => {
      const candidates = await this.fetchProfileCandidates(chatId, excludeCode);
      const coalesced = this.coalesceProfileRecords(candidates);
      if (coalesced) {
        networkManager.setCache(cacheKey, coalesced, 60000);
      }
      return coalesced;
    });
  }

  async getLatestProfileUpdatesForChats(chatIds: string[]): Promise<ProfileUpdateRecord[]> {
    if (chatIds.length === 0) return [];
    const map = await this.fetchProfilesBatch(chatIds);
    return Array.from(map.values());
  }

  async fetchProfilesBatch(codes: string[]): Promise<Map<string, ProfileUpdateRecord>> {
    const result = new Map<string, ProfileUpdateRecord>();
    const cleanCodes = Array.from(
      new Set((codes || []).map((c) => c?.trim()).filter((c): c is string => Boolean(c && c !== 'notes')))
    ).sort();
    if (cleanCodes.length === 0) return result;

    const batchKey = `profiles_batch:${cleanCodes.join(',')}`;
    return networkManager.deduplicateRequest(batchKey, async () => {
      for (const relay of relayRouter.getNodes()) {
        try {
          const res = await networkManager.safeFetch(
            `${relay.url}/relay/profiles-batch`,
            {
              method: 'POST',
              headers: { 'Content-Type': 'application/json' },
              body: JSON.stringify({ codes: cleanCodes }),
            },
            6000,
            0
          );
          if (!res.ok) continue;
          const data = (await res.json()) as { profiles?: Record<string, any> };
          const mapObj = data?.profiles;
          if (mapObj && typeof mapObj === 'object') {
            for (const [code, raw] of Object.entries(mapObj)) {
              const normalized = this.parseProfileRow(raw);
              if (normalized) {
                result.set(code, normalized);
                networkManager.setCache(`profile_update:${code}:`, normalized, 60000);
              }
            }
            return result;
          }
        } catch {}
      }
      return result;
    });
  }

  async publishPublicProfile(
    userCode: string,
    nickname: string,
    avatarUrl: string | null,
    _publicKey?: string | null,
    bio?: string | null,
    username?: string | null,
    birthday?: string | null,
    bannerUrl?: string | null,
    profileMusic?: ProfileMusic | null,
    avatars?: string[]
  ): Promise<void> {
    if (!userCode || !nickname) return;
    await this.saveProfileUpdate(userCode, nickname, avatarUrl, userCode, bio, username, birthday, bannerUrl, profileMusic, avatars);
  }

  async lookupPublicProfile(userCode: string): Promise<UserDirectoryRecord | null> {
    if (!userCode) return null;
    const cacheKey = `public_profile:${userCode}`;
    const cached = networkManager.getCached<UserDirectoryRecord>(cacheKey);
    if (cached) return cached;

    return networkManager.deduplicateRequest(cacheKey, async () => {
      try {
        const update = await this.getLatestProfileUpdate(userCode);
        if (update && (update.nickname || update.username || update.birthday || update.avatar_url || update.bio || update.banner_url || update.profile_music)) {
          const profile: UserDirectoryRecord = {
            user_code: userCode,
            numeric_id: update.numeric_id || (/^\d{8}$/.test(userCode) ? userCode : null),
            nickname: update.nickname || '',
            avatar_url: update.avatar_url,
            avatars: update.avatars || (update.avatar_url ? [update.avatar_url] : []),
            banner_url: update.banner_url,
            username: update.username,
            bio: update.bio,
            birthday: update.birthday,
            profile_music: update.profile_music || null,
            created_at: update.created_at || undefined,
            updated_at: update.updated_at,
          };
          networkManager.setCache(cacheKey, profile, 60000);
          return profile;
        }
      } catch {}
      return null;
    });
  }

  async isUsernameAvailable(username: string, excludeCode?: string | null): Promise<boolean> {
    const cleanUsername = username ? username.replace(/^@+/, '').trim().toLowerCase() : '';
    if (!cleanUsername) return false;
    if (cleanUsername === 'support') return false;

    for (const relay of relayRouter.getNodes()) {
      try {
        const param = excludeCode ? `&excludeCode=${encodeURIComponent(excludeCode)}` : '';
        const res = await fetch(`${relay.url}/relay/check-username?username=${encodeURIComponent(cleanUsername)}${param}`);
        if (res.ok) {
          const data = (await res.json()) as { available?: boolean };
          if (typeof data.available === 'boolean') {
            return data.available;
          }
        }
      } catch {}
    }

    throw new Error('USERNAME_CHECK_FAILED');
  }

  async lookupProfileByUsername(username: string): Promise<UserDirectoryRecord | null> {
    if (!username) return null;
    const cleanUsername = username.replace(/^@+/, '').trim().toLowerCase();
    if (!cleanUsername) return null;
    const cacheKey = `profile_username:${cleanUsername}`;
    const cached = networkManager.getCached<UserDirectoryRecord>(cacheKey);
    if (cached) return cached;

    return networkManager.deduplicateRequest(cacheKey, async () => {
      for (const relay of relayRouter.getNodes()) {
        try {
          const res = await networkManager.safeFetch(
            `${relay.url}/relay/resolve-username?username=${encodeURIComponent(cleanUsername)}`,
            undefined,
            7000,
            1
          );
          if (res.ok) {
            const data = await res.json();
            if (data?.user) {
              const parsed = this.parseProfileRow(data.user);
              const resolvedCode = data.user.user_code || data.user.sender_code || data.user.chat_id;
              const profile: UserDirectoryRecord = {
                user_code: resolvedCode,
                numeric_id: data.user.numeric_id || (/^\d{8}$/.test(String(resolvedCode || '')) ? String(resolvedCode) : null),
                nickname: data.user.nickname || '',
                avatar_url: data.user.avatar_url,
                banner_url: parsed?.banner_url || data.user.banner_url || null,
                username: parsed?.username || data.user.username,
                bio: parsed?.bio || data.user.bio,
                birthday: data.user.birthday,
                profile_music: parsed?.profile_music || data.user.profile_music || null,
                created_at: parsed?.created_at || data.user.created_at || undefined,
                updated_at: data.user.updated_at,
              };
              networkManager.setCache(cacheKey, profile, 60000);
              return profile;
            }
            return null;
          }
        } catch {}
      }
      return null;
    });
  }

  async ensureSupportProfile(): Promise<void> {
    const supportCode = 'system_support';
    for (const relay of relayRouter.getNodes()) {
      try {
        await fetch(`${relay.url}/relay/profile`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            chatId: supportCode,
            senderCode: supportCode,
            nickname: 'Техническая поддержка',
            username: 'support',
            bio: 'Официальная служба технической поддержки мессенджера Orbita',
            avatarUrl: SUPPORT_AVATAR_URL,
          }),
        });
        return;
      } catch {}
    }
  }

  async searchPublicProfiles(query: string, limit: number = 20): Promise<UserDirectoryRecord[]> {
    if (!query) return [];
    const cleanQuery = query.replace(/^@+/, '').trim().toLowerCase();
    if (!cleanQuery) return [];

    const seen = new Set<string>();
    const results: UserDirectoryRecord[] = [];

    for (const relay of relayRouter.getNodes()) {
      try {
        const res = await fetch(`${relay.url}/relay/search-users?q=${encodeURIComponent(cleanQuery)}&limit=${limit}`);
        if (res.ok) {
          const data = await res.json();
          if (Array.isArray(data?.users)) {
            for (const u of data.users) {
              const code = u.user_code;
              if (code && !seen.has(code)) {
                seen.add(code);
                const parsed = this.parseProfileRow(u);
                results.push({
                  ...u,
                  banner_url: parsed?.banner_url || u.banner_url || null,
                  bio: parsed?.bio || u.bio,
                });
              }
            }
            return results;
          }
        }
      } catch {}
    }

    return results;
  }

  async getHandshakeRecordsForChat(chatId: string): Promise<OfflineHandshakeRecord[]> {
    if (!chatId || chatId === 'notes') return [];
    for (const relay of relayRouter.getNodes()) {
      try {
        const res = await fetch(`${relay.url}/relay/chat-handshakes?chatId=${encodeURIComponent(chatId)}`);
        if (res.ok) {
          const data = (await res.json()) as { handshakes: OfflineHandshakeRecord[] };
          if (data?.handshakes) return data.handshakes;
        }
      } catch {}
    }
    return [];
  }

  async saveReaction(
    chatId: string,
    recipientIdOrMessageIndex: string | number | undefined,
    messageId: string | undefined,
    emoji: string,
    userId: string,
    action: 'add' | 'remove',
    _senderNickname?: string
  ): Promise<void> {
    if (!messageId) return;
    const resolvedRecipientId = typeof recipientIdOrMessageIndex === 'string' ? recipientIdOrMessageIndex : undefined;
    for (const relay of this.getOrderedRelays(chatId)) {
      try {
        const res = await fetch(`${relay.url}/relay/reaction`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ chatId, messageId, emoji, userId, action, recipientId: resolvedRecipientId }),
        });
        if (res.ok) return;
      } catch {}
    }
  }

  async getReactionsForChat(chatId: string): Promise<Array<{ message_id: string | null; emoji: string; user_id: string }>> {
    if (!chatId) return [];
    for (const relay of this.getOrderedRelays(chatId)) {
      try {
        const res = await fetch(`${relay.url}/relay/reactions?chatId=${encodeURIComponent(chatId)}`);
        if (res.ok) {
          const data = (await res.json()) as { reactions?: Array<{ message_id: string | null; emoji: string; user_id: string }> };
          if (Array.isArray(data?.reactions)) return data.reactions;
        }
      } catch {}
    }
    return [];
  }

  async deleteReaction(chatId: string, messageId: string, emoji?: string): Promise<void> {
    if (!chatId || !messageId) return;
    for (const relay of this.getOrderedRelays(chatId)) {
      try {
        await fetch(`${relay.url}/relay/reaction/delete`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ chatId, messageId, emoji }),
        });
        return;
      } catch {}
    }
  }

  async deleteReactionsForChat(chatId: string): Promise<void> {
    if (!chatId) return;
    for (const relay of this.getOrderedRelays(chatId)) {
      try {
        await fetch(`${relay.url}/relay/reaction/delete`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ chatId }),
        });
        return;
      } catch {}
    }
  }

  async getDeveloperCodes(): Promise<string[]> {
    const cacheKey = 'developer_codes_v1';
    const cached = networkManager.getCached<string[]>(cacheKey);
    if (cached) return cached;

    return networkManager.deduplicateRequest(cacheKey, async () => {
      const primaryWorkerUrl = getVercelBaseUrl();
      const urlsToTry = [`${primaryWorkerUrl}/developers`, `${primaryWorkerUrl}/relay/developers`];
      const allCodes = new Set<string>();

      for (const url of urlsToTry) {
        try {
          const controller = new AbortController();
          const timeoutId = setTimeout(() => controller.abort(), 3500);
          const res = await fetch(url, { method: 'GET', signal: controller.signal });
          clearTimeout(timeoutId);
          if (res.ok) {
            const json = await res.json();
            const list = json.developers || json.codes || json.data || [];
            if (Array.isArray(list)) {
              list.forEach((c: any) => {
                const codeStr = typeof c === 'string' ? c : c?.code;
                if (codeStr && typeof codeStr === 'string') {
                  allCodes.add(codeStr.trim());
                }
              });
              break;
            }
          }
        } catch {}
      }

      const result = Array.from(allCodes);
      if (result.length > 0) {
        networkManager.setCache(cacheKey, result, 10 * 60 * 1000);
      }
      return result;
    });
  }

  subscribeToDevelopers(onChange: (codes: string[]) => void): () => void {
    let disposed = false;
    const timer = setInterval(async () => {
      if (disposed) return;
      if (typeof navigator !== 'undefined' && !navigator.onLine) return;
      if (typeof document !== 'undefined' && document.visibilityState === 'hidden') return;
      const codes = await this.getDeveloperCodes().catch(() => null);
      if (!disposed && codes) {
        onChange(codes);
      }
    }, 30 * 60 * 1000);

    return () => {
      disposed = true;
      clearInterval(timer);
    };
  }

  async uploadPublicKeys(
    userCode: string,
    identityKey: string,
    signedPreKey: string,
    preKeySignature: string,
    oneTimePreKeys: Array<{ keyId: number; publicKey: string }>,
    identitySigningKey?: string
  ): Promise<void> {
    if (!userCode) return;
    let lastError: any = null;
    for (const relay of this.getOrderedRelays(userCode)) {
      try {
        const res = await fetch(`${relay.url}/relay/keys/upload`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            userCode,
            identityKey,
            signedPreKey,
            preKeySignature,
            identitySigningKey,
            oneTimePreKeys,
          }),
        });
        if (res.ok) return;
        lastError = new Error(`HTTP ${res.status}`);
      } catch (e) {
        lastError = e;
      }
    }
    if (lastError) throw lastError;
  }

  async fetchPreKeyBundle(userCode: string): Promise<PreKeyBundle | null> {
    if (!userCode) return null;
    return networkManager.deduplicateRequest(`prekey_bundle:${userCode}`, async () => {
      for (const relay of this.getOrderedRelays(userCode)) {
        try {
          const res = await networkManager.safeFetch(
            `${relay.url}/relay/keys/bundle?userCode=${encodeURIComponent(userCode)}`,
            undefined,
            6000,
            1
          );
          if (res.ok) {
            const data = (await res.json()) as { bundle?: PreKeyBundle | null };
            return data?.bundle || null;
          }
        } catch {}
      }
      return null;
    });
  }

  async getOneTimePreKeyCount(userCode: string): Promise<number | null> {
    if (!userCode) return null;
    return networkManager.deduplicateRequest(`otpk_count:${userCode}`, async () => {
      for (const relay of this.getOrderedRelays(userCode)) {
        try {
          const res = await networkManager.safeFetch(
            `${relay.url}/relay/keys/count?userCode=${encodeURIComponent(userCode)}`,
            undefined,
            5000,
            1
          );
          if (res.ok) {
            const data = (await res.json()) as { count?: number };
            if (typeof data.count === 'number') return data.count;
          }
        } catch {}
      }
      return null;
    });
  }

  async replenishOneTimePreKeys(
    userCode: string,
    oneTimePreKeys: Array<{ keyId: number; publicKey: string }>
  ): Promise<boolean> {
    if (!userCode || !oneTimePreKeys.length) return false;
    for (const relay of this.getOrderedRelays(userCode)) {
      try {
        const res = await fetch(`${relay.url}/relay/keys/replenish`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ userCode, oneTimePreKeys }),
        });
        if (res.ok) return true;
      } catch {}
    }
    return false;
  }

  async deleteAccountOnServer(params: {
    userId?: string;
    myCode?: string;
    numericId?: string;
    signature?: string;
    timestamp?: number;
    avatarUrl?: string | null;
    bannerUrl?: string | null;
    avatars?: string[];
  }): Promise<boolean> {
    const key = params.myCode || params.numericId || params.userId || '';
    for (const relay of this.getOrderedRelays(key)) {
      try {
        const res = await fetch(`${relay.url}/relay/delete-account`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(params),
        });
        if (res.ok) return true;
      } catch {}
    }
    return false;
  }

  async setUserPresence(userCode: string, isOnline: boolean): Promise<void> {
    if (!userCode || !userCode.trim()) return;
    const cleanCode = userCode.trim();
    if (!cleanCode) return;
    const now = Date.now();
    const lastWrite = this.lastPresenceWriteAt.get(cleanCode) || 0;
    if (isOnline && now - lastWrite < 30000) return;
    this.lastPresenceWriteAt.set(cleanCode, now);

    for (const relay of this.getOrderedRelays(cleanCode)) {
      try {
        const res = await fetch(`${relay.url}/relay/presence`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ userCode: cleanCode, isOnline }),
        });
        if (res.ok) return;
      } catch {}
    }
  }

  private clearPresenceTimer(userCode?: string): boolean {
    if (userCode) {
      const clean = userCode.trim();
      const existing = this.presenceHeartbeatTimers.get(clean);
      if (existing) {
        clearInterval(existing);
        this.presenceHeartbeatTimers.delete(clean);
        return true;
      }
      return false;
    }
    const hadAny = this.presenceHeartbeatTimers.size > 0;
    for (const timer of this.presenceHeartbeatTimers.values()) {
      clearInterval(timer);
    }
    this.presenceHeartbeatTimers.clear();
    return hadAny;
  }

  startPresenceHeartbeat(userCode: string): void {
    const clean = userCode?.trim();
    if (!clean) return;
    this.clearPresenceTimer(clean);
    this.setUserPresence(clean, true);
    const timer = setInterval(() => {
      if (typeof navigator !== 'undefined' && !navigator.onLine) return;
      if (typeof document !== 'undefined' && document.visibilityState === 'hidden') return;
      this.setUserPresence(clean, true);
    }, 240000);
    this.presenceHeartbeatTimers.set(clean, timer);
  }

  sendPresenceBeacon(userCode: string, isOnline: boolean): void {
    const cleanCode = (userCode || '').trim();
    if (!cleanCode) return;
    const payloadStr = JSON.stringify({ userCode: cleanCode, isOnline });
    const relays = this.getOrderedRelays(cleanCode);
    const primary = relays[0];
    if (!primary) return;
    const url = `${primary.url}/relay/presence`;
    try {
      fetch(url, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: payloadStr,
        keepalive: true,
        credentials: 'omit',
      }).catch(() => {});
    } catch {}
  }

  stopPresenceHeartbeat(userCode?: string, useBeacon = false): void {
    const hadTimer = this.clearPresenceTimer(userCode);
    if (userCode && (hadTimer || useBeacon)) {
      this.lastPresenceWriteAt.delete(userCode.trim());
      if (useBeacon) {
        this.sendPresenceBeacon(userCode, false);
      } else {
        this.setUserPresence(userCode, false);
      }
    }
  }

  async fetchPeersPresence(peerCodes: string[], excludeCodes?: string[]): Promise<Map<string, { isOnline: boolean; lastSeen: number }>> {
    const result = new Map<string, { isOnline: boolean; lastSeen: number }>();
    if (!peerCodes || peerCodes.length === 0) return result;
    const excludeSet = new Set((excludeCodes || []).map((c) => c?.trim()).filter(Boolean));
    const cleanCodes = Array.from(new Set(
      peerCodes
        .map((c) => c?.trim())
        .filter((c): c is string => Boolean(c && !excludeSet.has(c) && c !== 'notes'))
    )).sort();
    if (cleanCodes.length === 0) return result;

    const dedupeKey = `peers_presence:${cleanCodes.join(',')}`;
    const cached = networkManager.getCached<Map<string, { isOnline: boolean; lastSeen: number }>>(dedupeKey);
    if (cached) return cached;

    return networkManager.deduplicateRequest(dedupeKey, async () => {
      for (const relay of relayRouter.getNodes()) {
        try {
          const res = await networkManager.safeFetch(
            `${relay.url}/relay/peers-presence`,
            {
              method: 'POST',
              headers: { 'Content-Type': 'application/json' },
              body: JSON.stringify({ peerCodes: cleanCodes }),
            },
            5000,
            0
          );
          if (!res.ok) continue;
          const payload = (await res.json()) as {
            records?: Array<{
              sender_code?: string;
              updated_at?: string;
              is_online?: boolean | null;
              last_seen_ms?: number | string | null;
              bio?: string;
            }>;
          };
          const rows = payload?.records;
          if (Array.isArray(rows)) {
            const now = Date.now();
            for (const row of rows) {
              const key = row.sender_code;
              if (!key || excludeSet.has(key)) continue;
              const rawUpdatedTime = row.updated_at ? new Date(row.updated_at).getTime() : 0;
              const updatedTime = Number.isFinite(rawUpdatedTime) ? rawUpdatedTime : 0;
              let isExplicitOnline = false;
              let explicitTimestamp = updatedTime;
              if (typeof row.is_online === 'boolean') {
                isExplicitOnline = row.is_online;
                const parsedLastSeen = Number(row.last_seen_ms);
                if (Number.isFinite(parsedLastSeen) && parsedLastSeen > 0) {
                  explicitTimestamp = parsedLastSeen;
                }
              } else {
                const bio = row.bio || '';
                const match = bio.match(/<!--presence:(0|1):(\d+)-->/);
                if (match) {
                  isExplicitOnline = match[1] === '1';
                  const parsedExplicit = Number(match[2]);
                  if (Number.isFinite(parsedExplicit) && parsedExplicit > 0) {
                    explicitTimestamp = parsedExplicit;
                  }
                }
              }
              const recordTimestamp = Math.max(updatedTime, explicitTimestamp);
              const isFresh = recordTimestamp > 0 && (now - recordTimestamp) < 180000;
              const isOnline = Boolean(isExplicitOnline && isFresh);
              const lastSeen = isOnline ? now : (recordTimestamp > 0 ? recordTimestamp : 0);
              const existing = result.get(key);
              if (!existing || lastSeen > existing.lastSeen || (isOnline && !existing.isOnline)) {
                result.set(key, { isOnline, lastSeen });
              }
            }
            networkManager.setCache(dedupeKey, result, 15000);
            break;
          }
        } catch {}
      }
      return result;
    });
  }

  async grantForwardedMessageAccess(params: {
    refId: string;
    sourceChatId?: string;
    sourceMessageId: string;
    creatorCode: string;
    granteeCodes: string[];
    isAnonymous?: boolean;
    mediaUrl?: string | null;
    mediaKey?: string | null;
  }): Promise<boolean> {
    if (!params.refId || !params.sourceMessageId || !params.creatorCode || !params.granteeCodes.length) {
      return false;
    }
    const cleanGrantees = Array.from(new Set(params.granteeCodes.map((g) => g?.trim()).filter(Boolean) as string[]));
    if (cleanGrantees.length === 0) return false;

    for (const relay of relayRouter.getNodes()) {
      try {
        const res = await fetch(`${relay.url}/relay/forward-grant`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            refId: params.refId,
            sourceChatId: params.sourceChatId || 'private',
            sourceMessageId: params.sourceMessageId,
            creatorCode: params.creatorCode,
            granteeCodes: cleanGrantees,
            isAnonymous: Boolean(params.isAnonymous),
            mediaUrl: params.mediaUrl || null,
            mediaKey: params.mediaKey || null,
          }),
        });
        if (res.ok) return true;
      } catch {}
    }

    return false;
  }

  async fetchGrantedForwardedMessage(
    refId: string,
    sourceMessageId: string,
    granteeCodes: string[]
  ): Promise<{ source_message_id: string; media_url?: string | null; media_key?: string | null; is_anonymous?: boolean } | null> {
    if (!refId || !sourceMessageId || !granteeCodes.length) return null;
    const cleanCodes = Array.from(new Set(granteeCodes.map((c) => c?.trim()).filter(Boolean) as string[]));
    if (cleanCodes.length === 0) return null;

    for (const relay of relayRouter.getNodes()) {
      try {
        const url = `${relay.url}/relay/forward-grant?refId=${encodeURIComponent(refId)}&sourceMessageId=${encodeURIComponent(sourceMessageId)}&granteeCodes=${encodeURIComponent(cleanCodes.join(','))}`;
        const res = await fetch(url);
        if (res.ok) {
          const data = (await res.json()) as { ref?: { source_message_id: string; media_url?: string | null; media_key?: string | null; is_anonymous?: boolean } | null };
          if (data?.ref) return data.ref;
        }
      } catch {}
    }
    return null;
  }
}

export const aivenRelayService = new AivenRelayService();
