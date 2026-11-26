import { createClient, SupabaseClient } from '@supabase/supabase-js';
import { aesGcmEncrypt, aesGcmDecrypt } from '../lib/crypto';
import { encode as hexEncode, decode as hexDecode } from '@stablelib/hex';
import { HKDF } from '@stablelib/hkdf';
import { SHA256 } from '@stablelib/sha256';
import { generateGroupCode } from '../lib/groupCrypto';
import { sanitizePostgrestFilterValue, sanitizePostgrestLikeValue } from '../utils/postgrestUtils';

async function deriveLobbyKey(secretHex: string): Promise<Uint8Array> {
  const enc = new TextEncoder();
  const secretBytes = hexDecode(secretHex);
  const hkdf = new HKDF(SHA256, secretBytes, enc.encode('orbita-lobby-salt'), enc.encode('orbita-lobby-key'));
  return hkdf.expand(32);
}

async function encryptLobbyPayload(plaintext: string, secretHex: string): Promise<string> {
  const key = await deriveLobbyKey(secretHex);
  const plainBytes = new TextEncoder().encode(plaintext);
  const { ciphertext, nonce, tag } = await aesGcmEncrypt(key, plainBytes);
  const combined = new Uint8Array(nonce.length + ciphertext.length + tag.length);
  combined.set(nonce, 0);
  combined.set(ciphertext, nonce.length);
  combined.set(tag, nonce.length + ciphertext.length);
  return hexEncode(combined);
}

async function decryptLobbyPayload(hexCiphertext: string, secretHex: string): Promise<string> {
  const key = await deriveLobbyKey(secretHex);
  const combined = hexDecode(hexCiphertext);
  if (combined.byteLength < 28) return '[Encrypted]';
  const nonce = combined.subarray(0, 12);
  const ciphertext = combined.subarray(12, combined.byteLength - 16);
  const tag = combined.subarray(combined.byteLength - 16);
  const decrypted = await aesGcmDecrypt(key, ciphertext, nonce, tag);
  if (!decrypted) return '[Encrypted]';
  return new TextDecoder().decode(decrypted);
}

const SUPABASE_URL = 'https://majmrtymawymomliowbz.supabase.co';
const SUPABASE_ANON_KEY =
  'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6Im1ham1ydHltYXd5bW9tbGlvd2J6Iiwicm9sZSI6ImFub24iLCJpYXQiOjE3ODQzODQ5NzgsImV4cCI6MjA5OTk2MDk3OH0.VFyDYZdgRPm-_L-GObvfkKrilnE1GP7MJ2CWDW7-nRU';

export interface Lobby {
  id: string;
  code: string;
  name: string;
  description: string;
  avatarUrl: string | null;
  bannerUrl: string | null;
  category: string;
  creatorCode: string;
  creatorNickname: string;
  sharedSecret: string | null;
  isPublic: boolean;
  membersCount: number;
  maxMembers: number;
  activeCallRoom?: string | null;
  createdAt: number;
  updatedAt: number;
}

export interface LobbyChannel {
  id: string;
  lobbyId: string;
  name: string;
  type: 'text' | 'voice';
  position: number;
  createdAt: number;
}

export interface LobbyMember {
  id: string;
  lobbyId: string;
  userCode: string;
  nickname: string;
  avatarUrl: string | null;
  role: 'owner' | 'admin' | 'member';
  activeVoiceChannel?: string | null;
  voiceJoinedAt?: number | null;
  joinedAt: number;
  lastSeen: number;
}

export interface LobbyMessage {
  id: string;
  lobbyId: string;
  channelId?: string | null;
  senderCode: string;
  senderId?: string | null;
  senderNickname: string;
  senderAvatarUrl: string | null;
  text: string;
  mediaType?: 'photo' | 'video' | 'audio' | 'voice' | 'file' | null;
  mediaUrl?: string | null;
  mediaName?: string | null;
  mediaSize?: number | null;
  mediaKey?: string | null;
  mediaItems?: any[] | null;
  replyToId?: string | null;
  reactions?: Record<string, string[]>;
  pinned?: boolean;
  createdAt: number;
  editedAt?: number | null;
}

export class LobbyService {
  private client: SupabaseClient;

  constructor() {
    this.client = createClient(SUPABASE_URL, SUPABASE_ANON_KEY, {
      auth: {
        persistSession: false,
        autoRefreshToken: false,
        detectSessionInUrl: false,
        storageKey: 'orbita-lobby-auth',
      },
    });
  }

  private generateSharedSecret(): string {
    const bytes = new Uint8Array(32);
    crypto.getRandomValues(bytes);
    return Array.from(bytes).map((b) => b.toString(16).padStart(2, '0')).join('');
  }

  async createLobby(params: {
    name: string;
    description?: string;
    avatarUrl?: string | null;
    bannerUrl?: string | null;
    category?: string;
    isPublic?: boolean;
    creatorCode: string;
    creatorNickname: string;
    creatorAvatar?: string | null;
  }): Promise<Lobby> {
    const lobbyId = `lobby_${Date.now()}_${Math.random().toString(36).slice(2, 9)}`;
    const inviteCode = generateGroupCode();
    const sharedSecret = this.generateSharedSecret();
    const nowIso = new Date().toISOString();

    const { data: lobbyRow, error: lobbyError } = await this.client
      .from('lobbies')
      .insert({
        id: lobbyId,
        code: inviteCode,
        name: params.name.trim(),
        description: params.description?.trim() || '',
        avatar_url: params.avatarUrl || null,
        banner_url: params.bannerUrl || null,
        category: params.category || 'general',
        creator_code: params.creatorCode,
        creator_nickname: params.creatorNickname,
        shared_secret: sharedSecret,
        is_public: params.isPublic ?? false,
        members_count: 1,
        max_members: 50,
        created_at: nowIso,
        updated_at: nowIso,
      })
      .select('*')
      .single();

    if (lobbyError || !lobbyRow) {
      throw new Error(lobbyError?.message || 'Failed to create lobby');
    }

    await this.client.from('lobby_members').insert({
      lobby_id: lobbyId,
      user_code: params.creatorCode,
      nickname: params.creatorNickname,
      avatar_url: params.creatorAvatar || null,
      role: 'owner',
      joined_at: nowIso,
      last_seen: nowIso,
    });

    try {
      await this.client.from('lobby_channels').insert([
        {
          id: `ch_${Date.now()}_main`,
          lobby_id: lobbyId,
          name: 'Основной чат',
          type: 'text',
          position: 0,
          created_at: nowIso,
        },
        {
          id: `ch_${Date.now() + 1}_voice`,
          lobby_id: lobbyId,
          name: 'Голосовой 1',
          type: 'voice',
          position: 1,
          created_at: nowIso,
        },
      ]);
    } catch (chErr) {
      console.error('Failed to create default channels:', chErr);
    }

    return this.mapLobbyRow(lobbyRow);
  }

  async getPublicLobbies(category?: string, search?: string): Promise<Lobby[]> {
    let query = this.client
      .from('lobbies')
      .select('*')
      .eq('is_public', true)
      .order('members_count', { ascending: false });

    if (category && category !== 'all' && category !== 'general') {
      query = query.eq('category', category);
    }

    if (search && search.trim()) {
      const safeSearch = sanitizePostgrestLikeValue(search);
      if (safeSearch) {
        const s = `%${safeSearch}%`;
        query = query.or(`name.ilike.${s},description.ilike.${s}`);
      }
    }

    const { data, error } = await query.limit(50);
    if (error || !data) return [];
    return data.map((r) => this.mapLobbyRow(r));
  }

  async getLobbyByCode(code: string): Promise<Lobby | null> {
    const clean = sanitizePostgrestFilterValue(code);
    if (!clean) return null;
    const { data, error } = await this.client
      .from('lobbies')
      .select('*')
      .or(`code.eq.${clean},id.eq.${clean}`)
      .maybeSingle();

    if (error || !data) return null;
    return this.mapLobbyRow(data);
  }

  async getLobbyById(id: string): Promise<Lobby | null> {
    const { data, error } = await this.client
      .from('lobbies')
      .select('*')
      .eq('id', id)
      .maybeSingle();

    if (error || !data) return null;
    return this.mapLobbyRow(data);
  }

  async joinLobby(
    lobbyId: string,
    user: { userCode: string; nickname: string; avatarUrl?: string | null }
  ): Promise<Lobby | null> {
    const lobby = await this.getLobbyById(lobbyId);
    if (!lobby) return null;

    const maxLimit = lobby.maxMembers || 50;
    if (lobby.membersCount >= maxLimit) {
      throw new Error('Лимит участников в лобби достигнут (максимум 50)');
    }

    const nowIso = new Date().toISOString();
    await this.client.from('lobby_members').upsert(
      {
        lobby_id: lobbyId,
        user_code: user.userCode,
        nickname: user.nickname,
        avatar_url: user.avatarUrl || null,
        role: 'member',
        last_seen: nowIso,
      },
      { onConflict: 'lobby_id,user_code' }
    );

    const { count } = await this.client
      .from('lobby_members')
      .select('id', { count: 'exact', head: true })
      .eq('lobby_id', lobbyId);

    const newCount = count || lobby.membersCount + 1;
    await this.client.from('lobbies').update({ members_count: newCount }).eq('id', lobbyId);
    lobby.membersCount = newCount;

    return lobby;
  }

  async leaveLobby(lobbyId: string, userCode: string, memberId?: string): Promise<void> {
    if (!lobbyId || (!userCode && !memberId)) return;
    const isCodeUuid = Boolean(userCode && /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(userCode));
    const isIdUuid = Boolean(memberId && /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(memberId));

    const uuidTarget = isIdUuid ? memberId : (isCodeUuid ? userCode : null);
    const textTarget = !isCodeUuid ? userCode : (!isIdUuid ? memberId : null);

    try {
      if (uuidTarget) {
        await this.client
          .from('lobby_members')
          .delete()
          .eq('lobby_id', lobbyId)
          .eq('id', uuidTarget);
      }
      const safeTarget = sanitizePostgrestFilterValue(textTarget);
      if (safeTarget) {
        await this.client
          .from('lobby_members')
          .delete()
          .eq('lobby_id', lobbyId)
          .or(`user_code.eq.${safeTarget},nickname.eq.${safeTarget}`);
      }
    } catch (e) {
      console.error('Failed to remove lobby member:', e);
    }

    try {
      const { count } = await this.client
        .from('lobby_members')
        .select('id', { count: 'exact', head: true })
        .eq('lobby_id', lobbyId);

      await this.client
        .from('lobbies')
        .update({ members_count: Math.max(0, count || 0) })
        .eq('id', lobbyId);
    } catch (e) {
      console.error('Failed to update lobby members_count:', e);
    }
  }

  async updateLobby(
    lobbyId: string,
    updates: {
      name?: string;
      description?: string;
      avatarUrl?: string | null;
      bannerUrl?: string | null;
      isPublic?: boolean;
      category?: string;
    }
  ): Promise<void> {
    const patch: Record<string, any> = {
      updated_at: new Date().toISOString(),
    };
    if (updates.name !== undefined) patch.name = updates.name.trim();
    if (updates.description !== undefined) patch.description = updates.description.trim();
    if (updates.avatarUrl !== undefined) patch.avatar_url = updates.avatarUrl;
    if (updates.bannerUrl !== undefined) patch.banner_url = updates.bannerUrl;
    if (updates.isPublic !== undefined) patch.is_public = updates.isPublic;
    if (updates.category !== undefined) patch.category = updates.category;

    const { error } = await this.client
      .from('lobbies')
      .update(patch)
      .eq('id', lobbyId);

    if (error) {
      console.error('Failed to update lobby:', error);
    }
  }

  async deleteLobby(lobbyId: string): Promise<void> {
    try {
      await this.client.from('lobby_messages').delete().eq('lobby_id', lobbyId);
      await this.client.from('lobby_members').delete().eq('lobby_id', lobbyId);
      await this.client.from('lobby_channels').delete().eq('lobby_id', lobbyId);
      await this.client.from('lobbies').delete().eq('id', lobbyId);
    } catch (e) {
      console.error('Failed to delete lobby:', e);
    }
  }

  subscribeToPublicLobbies(onChange: () => void): () => void {
    const channelId = `public:lobbies:${Math.random().toString(36).slice(2, 9)}`;
    const channel = this.client
      .channel(channelId)
      .on(
        'postgres_changes',
        { event: '*', schema: 'public', table: 'lobbies' },
        () => {
          onChange();
        }
      )
      .subscribe();

    return () => {
      this.client.removeChannel(channel);
    };
  }

  async getLobbyChannels(lobbyId: string): Promise<LobbyChannel[]> {
    const { data, error } = await this.client
      .from('lobby_channels')
      .select('*')
      .eq('lobby_id', lobbyId)
      .order('position', { ascending: true })
      .order('created_at', { ascending: true });

    if (error || !data) return [];
    if (data.length === 0) {
      const nowIso = new Date().toISOString();
      const defaultChannels = [
        {
          id: `ch_${Date.now()}_main`,
          lobby_id: lobbyId,
          name: 'Основной чат',
          type: 'text',
          position: 0,
          created_at: nowIso,
        },
        {
          id: `ch_${Date.now() + 1}_voice`,
          lobby_id: lobbyId,
          name: 'Голосовой 1',
          type: 'voice',
          position: 1,
          created_at: nowIso,
        },
      ];
      try {
        await this.client.from('lobby_channels').insert(defaultChannels);
        return defaultChannels.map((r) => ({
          id: r.id,
          lobbyId: r.lobby_id,
          name: r.name === 'основной' ? 'Основной чат' : r.name,
          type: r.type as 'text' | 'voice',
          position: r.position,
          createdAt: new Date(r.created_at).getTime(),
        }));
      } catch {
        return [];
      }
    }

    return data.map((r: any) => ({
      id: r.id,
      lobbyId: r.lobby_id,
      name: r.name === 'основной' ? 'Основной чат' : r.name,
      type: r.type || 'text',
      position: r.position ?? 0,
      createdAt: new Date(r.created_at).getTime(),
    }));
  }

  async createLobbyChannel(
    lobbyId: string,
    name: string,
    type: 'text' | 'voice' = 'text'
  ): Promise<LobbyChannel> {
    const id = `ch_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;
    const nowIso = new Date().toISOString();
    const cleanName = name.trim().toLowerCase().replace(/\s+/g, '-');
    const existingChannels = await this.getLobbyChannels(lobbyId);
    const position = existingChannels.length;
    const { data, error } = await this.client
      .from('lobby_channels')
      .insert({
        id,
        lobby_id: lobbyId,
        name: cleanName,
        type,
        position,
        created_at: nowIso,
      })
      .select('*')
      .single();

    if (error || !data) {
      throw new Error(error?.message || 'Failed to create channel');
    }

    return {
      id: data.id,
      lobbyId: data.lobby_id,
      name: data.name,
      type: data.type || 'text',
      position: data.position ?? 0,
      createdAt: new Date(data.created_at).getTime(),
    };
  }

  async deleteLobbyChannel(channelId: string): Promise<void> {
    try {
      await this.client.from('lobby_messages').delete().eq('channel_id', channelId);
      await this.client.from('lobby_channels').delete().eq('id', channelId);
    } catch (e) {
      console.error('Failed to delete channel:', e);
    }
  }

  subscribeToLobbyChannels(lobbyId: string, onChange: () => void): () => void {
    const channelUniqueId = `channels:${lobbyId}:${Math.random().toString(36).slice(2, 9)}`;
    const channel = this.client
      .channel(channelUniqueId)
      .on(
        'postgres_changes',
        { event: '*', schema: 'public', table: 'lobby_channels', filter: `lobby_id=eq.${lobbyId}` },
        () => {
          onChange();
        }
      )
      .subscribe();

    return () => {
      this.client.removeChannel(channel);
    };
  }

  async getLobbyMembers(lobbyId: string): Promise<LobbyMember[]> {
    const { data, error } = await this.client
      .from('lobby_members')
      .select('*')
      .eq('lobby_id', lobbyId)
      .order('joined_at', { ascending: true });

    if (error || !data) return [];
    return data.map((r) => ({
      id: r.id,
      lobbyId: r.lobby_id,
      userCode: r.user_code,
      nickname: r.nickname,
      avatarUrl: r.avatar_url,
      role: r.role,
      activeVoiceChannel: r.active_voice_channel || null,
      voiceJoinedAt: r.voice_joined_at ? new Date(r.voice_joined_at).getTime() : null,
      joinedAt: new Date(r.joined_at).getTime(),
      lastSeen: new Date(r.last_seen).getTime(),
    }));
  }

  async setMemberVoiceChannel(lobbyId: string, userCode: string, channelId: string | null): Promise<void> {
    try {
      await this.client
        .from('lobby_members')
        .update({
          active_voice_channel: channelId,
          voice_joined_at: channelId ? new Date().toISOString() : null,
        })
        .eq('lobby_id', lobbyId)
        .eq('user_code', userCode);
    } catch (e) {
      console.warn('Failed to update member voice channel:', e);
    }
  }

  async sendLobbyMessage(params: {
    id?: string;
    lobbyId: string;
    channelId?: string | null;
    senderCode: string;
    senderId?: string | null;
    senderNickname: string;
    senderAvatarUrl?: string | null;
    text: string;
    sharedSecret?: string | null;
    mediaType?: 'photo' | 'video' | 'audio' | 'voice' | 'file';
    mediaUrl?: string | null;
    mediaName?: string | null;
    mediaSize?: number | null;
    mediaKey?: string | null;
    mediaItems?: any[] | null;
    replyToId?: string | null;
  }): Promise<LobbyMessage> {
    const msgId = params.id || `lmsg_${Date.now()}_${Math.random().toString(36).slice(2, 9)}`;
    const nowIso = new Date().toISOString();

    let ciphertext: string | null = null;
    let storedText = params.text;
    let storedMediaKey = params.mediaKey || null;
    let storedMediaItems = params.mediaItems || null;

    if (params.sharedSecret) {
      if (params.text) {
        try {
          ciphertext = await encryptLobbyPayload(params.text, params.sharedSecret);
          storedText = '';
        } catch (e) {
          console.error('Failed to encrypt lobby message:', e);
        }
      }
      if (params.mediaKey) {
        try {
          storedMediaKey = await encryptLobbyPayload(params.mediaKey, params.sharedSecret);
        } catch (e) {
          console.error('Failed to encrypt lobby media key:', e);
        }
      }
      if (storedMediaItems && Array.isArray(storedMediaItems)) {
        try {
          storedMediaItems = await Promise.all(
            storedMediaItems.map(async (item: any) => {
              if (item.key) {
                const encKey = await encryptLobbyPayload(item.key, params.sharedSecret!);
                return { ...item, key: encKey };
              }
              return item;
            })
          );
        } catch (e) {
          console.error('Failed to encrypt lobby media items:', e);
        }
      }
    }

    const { data, error } = await this.client
      .from('lobby_messages')
      .insert({
        id: msgId,
        lobby_id: params.lobbyId,
        channel_id: params.channelId || null,
        sender_code: params.senderCode,
        sender_id: params.senderId || params.senderCode,
        sender_nickname: params.senderNickname,
        sender_avatar_url: params.senderAvatarUrl || null,
        text: storedText,
        ciphertext: ciphertext,
        media_type: params.mediaType || null,
        media_url: params.mediaUrl || null,
        media_name: params.mediaName || null,
        media_size: params.mediaSize || null,
        media_key: storedMediaKey,
        media_items: storedMediaItems,
        reply_to_id: params.replyToId || null,
        created_at: nowIso,
      })
      .select('*')
      .single();

    if (error || !data) {
      throw new Error(error?.message || 'Failed to send message to lobby');
    }

    return {
      id: data.id,
      lobbyId: data.lobby_id,
      channelId: data.channel_id,
      senderCode: data.sender_code,
      senderId: data.sender_id || data.sender_code,
      senderNickname: data.sender_nickname,
      senderAvatarUrl: data.sender_avatar_url,
      text: params.text,
      mediaType: data.media_type,
      mediaUrl: data.media_url,
      mediaName: data.media_name,
      mediaSize: data.media_size,
      mediaKey: params.mediaKey || null,
      mediaItems: params.mediaItems || null,
      replyToId: data.reply_to_id,
      reactions: data.reactions || {},
      pinned: data.pinned || false,
      createdAt: new Date(data.created_at).getTime(),
      editedAt: data.edited_at ? new Date(data.edited_at).getTime() : null,
    };
  }

  async getLobbyMessages(
    lobbyId: string,
    sharedSecret?: string | null,
    limit = 50,
    channelId?: string | null,
    isDefaultChannel = false
  ): Promise<LobbyMessage[]> {
    let query = this.client
      .from('lobby_messages')
      .select('*')
      .eq('lobby_id', lobbyId);

    if (channelId) {
      const safeChannelId = sanitizePostgrestFilterValue(channelId);
      if (isDefaultChannel && safeChannelId) {
        query = query.or(`channel_id.eq.${safeChannelId},channel_id.is.null`);
      } else {
        query = query.eq('channel_id', channelId);
      }
    } else {
      query = query.is('channel_id', null);
    }

    const { data, error } = await query
      .order('created_at', { ascending: false })
      .limit(limit);

    if (error || !data) return [];

    const messages = await Promise.all(
      data.reverse().map(async (r) => {
        let text = r.text || '';
        if (r.ciphertext && sharedSecret) {
          try {
            text = await decryptLobbyPayload(r.ciphertext, sharedSecret);
          } catch {
            text = '[Зашифрованное сообщение]';
          }
        }
        let mediaKey = r.media_key || null;
        if (r.media_key && sharedSecret) {
          try {
            const dec = await decryptLobbyPayload(r.media_key, sharedSecret);
            if (dec && dec !== '[Encrypted]') {
              mediaKey = dec;
            }
          } catch {}
        }
        let mediaItems = r.media_items || null;
        if (mediaItems && Array.isArray(mediaItems) && sharedSecret) {
          try {
            const decItems = await Promise.all(
              mediaItems.map(async (item: any) => {
                if (item.key) {
                  const decKey = await decryptLobbyPayload(item.key, sharedSecret);
                  return { ...item, key: decKey && decKey !== '[Encrypted]' ? decKey : item.key };
                }
                return item;
              })
            );
            mediaItems = decItems;
          } catch {}
        }
        return {
          id: r.id,
          lobbyId: r.lobby_id,
          channelId: r.channel_id,
          senderCode: r.sender_code,
          senderId: r.sender_id || r.sender_code,
          senderNickname: r.sender_nickname,
          senderAvatarUrl: r.sender_avatar_url,
          text,
          mediaType: r.media_type,
          mediaUrl: r.media_url,
          mediaName: r.media_name,
          mediaSize: r.media_size,
          mediaKey,
          mediaItems,
          replyToId: r.reply_to_id,
          reactions: r.reactions || {},
          pinned: r.pinned || false,
          createdAt: new Date(r.created_at).getTime(),
          editedAt: r.edited_at ? new Date(r.edited_at).getTime() : null,
        };
      })
    );

    return messages;
  }

  async deleteLobbyMessage(lobbyId: string, messageId: string): Promise<boolean> {
    try {
      const { error } = await this.client
        .from('lobby_messages')
        .delete()
        .eq('id', messageId)
        .eq('lobby_id', lobbyId);
      if (error) {
        console.error('Failed to delete lobby message:', error);
        return false;
      }
      return true;
    } catch (e) {
      console.error('Failed to delete lobby message:', e);
      return false;
    }
  }

  async updateMemberRole(lobbyId: string, userCode: string, role: 'owner' | 'admin' | 'member'): Promise<void> {
    await this.client
      .from('lobby_members')
      .update({ role })
      .eq('lobby_id', lobbyId)
      .eq('user_code', userCode);
  }

  async updateMemberProfile(
    userId: string,
    userCode: string,
    newNickname: string,
    newAvatarUrl: string | null
  ): Promise<void> {
    const safeUserId = sanitizePostgrestFilterValue(userId);
    const safeUserCode = sanitizePostgrestFilterValue(userCode);
    const filters: string[] = [];
    if (safeUserId) filters.push(`user_code.eq.${safeUserId}`);
    if (safeUserCode && safeUserCode !== safeUserId) filters.push(`user_code.eq.${safeUserCode}`);
    if (filters.length === 0) return;

    const patch: { nickname?: string; avatar_url: string | null } = {
      avatar_url: newAvatarUrl || null,
    };
    if (newNickname) patch.nickname = newNickname.trim();

    try {
      await this.client
        .from('lobby_members')
        .update(patch)
        .or(filters.join(','));
    } catch {}
  }

  async toggleLobbyReaction(
    lobbyId: string,
    messageId: string,
    emoji: string,
    userId: string,
    action?: 'add' | 'remove' | 'toggle',
    userAliases: string[] = []
  ): Promise<Record<string, string[]> | null> {
    try {
      const cleanLobbyId = (lobbyId || '').split(':')[0];
      const { data, error } = await this.client
        .from('lobby_messages')
        .select('reactions')
        .eq('id', messageId)
        .eq('lobby_id', cleanLobbyId)
        .maybeSingle();

      if (error || !data) return null;

      const currentReactions: Record<string, string[]> = { ...(data.reactions || {}) };
      const userList = Array.isArray(currentReactions[emoji]) ? [...currentReactions[emoji]] : [];
      
      const aliases = new Set([userId, ...userAliases].filter(Boolean).map((a) => a.toLowerCase()));
      const userIndex = userList.findIndex((u) => aliases.has(u.toLowerCase()));

      const isAdding = action === 'add' || (action === 'toggle' || !action ? userIndex === -1 : false);

      if (isAdding) {
        if (userIndex === -1) {
          userList.push(userId);
        }
      } else {
        if (userIndex !== -1) {
          userList.splice(userIndex, 1);
        }
      }

      if (userList.length > 0) {
        currentReactions[emoji] = userList;
      } else {
        delete currentReactions[emoji];
      }

      const { error: updateError } = await this.client
        .from('lobby_messages')
        .update({ reactions: currentReactions })
        .eq('id', messageId)
        .eq('lobby_id', cleanLobbyId);

      if (updateError) {
        console.error('Failed to update lobby reactions:', updateError);
        return null;
      }

      return currentReactions;
    } catch (e) {
      console.error('toggleLobbyReaction error:', e);
      return null;
    }
  }

  subscribeToLobby(
    lobbyId: string,
    onMessage: (msg: LobbyMessage) => void,
    onMemberChange?: () => void,
    sharedSecret?: string | null,
    onDelete?: (messageId: string) => void,
    onReactionUpdate?: (messageId: string, reactions: Record<string, string[]>) => void
  ) {
    const channelUniqueId = `lobby:${lobbyId}:${Math.random().toString(36).slice(2, 9)}`;
    const channel = this.client
      .channel(channelUniqueId)
      .on(
        'postgres_changes',
        { event: 'INSERT', schema: 'public', table: 'lobby_messages', filter: `lobby_id=eq.${lobbyId}` },
        async (payload) => {
          const r = payload.new as any;
          let text = r.text || '';
          if (r.ciphertext && sharedSecret) {
            try {
              text = await decryptLobbyPayload(r.ciphertext, sharedSecret);
            } catch {}
          }
          let mediaKey = r.media_key || null;
          if (r.media_key && sharedSecret) {
            try {
              const dec = await decryptLobbyPayload(r.media_key, sharedSecret);
              if (dec && dec !== '[Encrypted]') {
                mediaKey = dec;
              }
            } catch {}
          }
          let mediaItems = r.media_items || null;
          if (mediaItems && Array.isArray(mediaItems) && sharedSecret) {
            try {
              const decItems = await Promise.all(
                mediaItems.map(async (item: any) => {
                  if (item.key) {
                    const decKey = await decryptLobbyPayload(item.key, sharedSecret);
                    return { ...item, key: decKey && decKey !== '[Encrypted]' ? decKey : item.key };
                  }
                  return item;
                })
              );
              mediaItems = decItems;
            } catch {}
          }
          onMessage({
            id: r.id,
            lobbyId: r.lobby_id,
            channelId: r.channel_id,
            senderCode: r.sender_code,
            senderId: r.sender_id || r.sender_code,
            senderNickname: r.sender_nickname,
            senderAvatarUrl: r.sender_avatar_url,
            text,
            mediaType: r.media_type,
            mediaUrl: r.media_url,
            mediaName: r.media_name,
            mediaSize: r.media_size,
            mediaKey,
            mediaItems,
            replyToId: r.reply_to_id,
            reactions: r.reactions || {},
            pinned: r.pinned || false,
            createdAt: new Date(r.created_at).getTime(),
            editedAt: r.edited_at ? new Date(r.edited_at).getTime() : null,
          });
        }
      )
      .on(
        'postgres_changes',
        { event: 'UPDATE', schema: 'public', table: 'lobby_messages', filter: `lobby_id=eq.${lobbyId}` },
        (payload) => {
          const r = payload.new as any;
          if (r?.id && onReactionUpdate) {
            onReactionUpdate(r.id, r.reactions || {});
          }
        }
      )
      .on(
        'postgres_changes',
        { event: 'DELETE', schema: 'public', table: 'lobby_messages', filter: `lobby_id=eq.${lobbyId}` },
        (payload) => {
          const old = payload.old as any;
          if (old?.id && onDelete) {
            onDelete(old.id);
          }
        }
      )
      .on(
        'postgres_changes',
        { event: '*', schema: 'public', table: 'lobby_members', filter: `lobby_id=eq.${lobbyId}` },
        () => {
          onMemberChange?.();
        }
      )
      .subscribe();

    return () => {
      this.client.removeChannel(channel);
    };
  }

  subscribeToUserKicks(userCode: string | null, onKicked: (lobbyId: string) => void): () => void {
    if (!userCode) return () => {};
    const channelName = `user_lobby_kicks_${userCode}_${Math.random().toString(36).slice(2, 7)}`;
    const channel = this.client
      .channel(channelName)
      .on(
        'postgres_changes',
        { event: 'DELETE', schema: 'public', table: 'lobby_members', filter: `user_code=eq.${userCode}` },
        (payload) => {
          const old = payload.old as any;
          if (old?.lobby_id) {
            onKicked(old.lobby_id);
          }
        }
      )
      .subscribe();

    return () => {
      this.client.removeChannel(channel);
    };
  }

  private mapLobbyRow(r: any): Lobby {
    return {
      id: r.id,
      code: r.code,
      name: r.name,
      description: r.description || '',
      avatarUrl: r.avatar_url,
      bannerUrl: r.banner_url,
      category: r.category || 'general',
      creatorCode: r.creator_code,
      creatorNickname: r.creator_nickname,
      sharedSecret: r.shared_secret,
      isPublic: r.is_public,
      membersCount: r.members_count || 1,
      maxMembers: r.max_members || 1000,
      activeCallRoom: r.active_call_room,
      createdAt: new Date(r.created_at).getTime(),
      updatedAt: new Date(r.updated_at).getTime(),
    };
  }
}

export const lobbyService = new LobbyService();
