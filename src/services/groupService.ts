import { gatewayManager } from './gatewayManager';
import { signalSenderKeyManager } from '../lib/senderKeys';
import { ensureValidUuid } from '../lib/crypto';
import { useAuthStore } from '../store/useAuthStore';
import {
  useChatStore,
  type Message,
  type GroupMember,
  type GroupPermissions,
  type GroupActiveCallInfo,
  type MessageReadReceipt,
} from '../store/useChatStore';
import { showNotification } from '../utils/notification';
import { getPusher } from '../utils/pusher';
import { ablyService } from './ablyService';
import i18n from '../i18n';

export interface GroupDto {
  id: string;
  title: string;
  description?: string;
  avatarUrl?: string | null;
  avatars?: string[];
  creatorCode: string;
  inviteCode?: string | null;
  keyEpoch: number;
  createdAt: number;
  updatedAt: number;
  memberCount: number;
  members: GroupMember[];
  permissions?: GroupPermissions;
  activeCall?: GroupActiveCallInfo | null;
}

export interface GroupMessagePlaintextPayload {
  v: 'gm1';
  text: string;
  sender?: string;
  senderCode?: string;
  senderId?: string;
  senderAvatarUrl?: string | null;
  mediaType?: Message['mediaType'];
  mediaUrl?: string;
  mediaName?: string;
  mediaKey?: string;
  mime?: string;
  fileSize?: number;
  mediaItems?: Message['mediaItems'];
  audioMetadata?: Message['audioMetadata'];
  thumbnail?: string;
  blurPreview?: string;
  preview?: string | null;
  width?: number;
  height?: number;
  duration?: number;
  waveform?: number[];
  linkPreview?: Message['linkPreview'];
  forwardedFrom?: Message['forwardedFrom'];
  systemType?: Message['systemType'];
  actorNickname?: string;
  targetNickname?: string;
  roomName?: string;
  callType?: 'audio' | 'video';
}

export interface IncomingGroupCallRing {
  groupId: string;
  groupTitle: string;
  groupAvatar?: string | null;
  call: GroupActiveCallInfo;
  callerCode: string;
  callerName: string;
  callerAvatar?: string | null;
  timestamp: number;
}

type GroupRingListener = (ring: IncomingGroupCallRing) => void;

class GroupService {
  private distributedEpochs: Map<string, string> = new Map();
  private keysCache: Map<string, { fetchedAt: number; keys: Record<string, { identityKey?: string }> }> = new Map();
  private groupSyncInFlight: Map<string, Promise<void>> = new Map();
  private ringListeners: Set<GroupRingListener> = new Set();
  private readBatchTimers: Map<string, { ids: Set<string>; timer: ReturnType<typeof setTimeout> }> = new Map();
  private keyRequestThrottle: Map<string, number> = new Map();
  private keyResendThrottle: Map<string, number> = new Map();
  private realtimeSentIds: Set<string> = new Set();
  private pendingNotifyIds: Map<string, Set<string>> = new Map();
  private inflightRealtimeMsgs: Map<string, Promise<void>> = new Map();
  private keyRetryTimers: Map<string, ReturnType<typeof setTimeout>> = new Map();

  private isUnreadableMessage(msg: Message | undefined | null): boolean {
    if (!msg) return false;
    if (msg.isWaitingForKey) return true;
    return (
      msg.text === '[ENCRYPTED_GROUP_MSG]' ||
      msg.text === 'Waiting for sender encryption key...' ||
      msg.text === 'Ожидание ключа шифрования отправителя...' ||
      msg.text === i18n.t('group.waitingForKey', 'Waiting for sender encryption key...')
    );
  }

  private isMentionedInMessage(groupId: string, msg: Message): boolean {
    const auth = useAuthStore.getState();
    const myCode = this.getMyCode();
    const text = (msg.text || '').toLowerCase();
    const candidates = [
      auth.username ? `@${auth.username.replace(/^@+/, '').toLowerCase()}` : '',
      auth.nickname ? `@${auth.nickname.replace(/\s+/g, '_').toLowerCase()}` : '',
      auth.nickname ? `@${auth.nickname.toLowerCase()}` : '',
      myCode ? `@${myCode.toLowerCase()}` : '',
    ].filter(Boolean);

    if (candidates.some((tag) => text.includes(tag))) {
      return true;
    }

    if (msg.replyToId) {
      const list = useChatStore.getState().messagesByChatId[groupId] || [];
      const repliedMsg = list.find((m) => m.id === msg.replyToId);
      if (repliedMsg?.isOutgoing) {
        return true;
      }
    }

    return false;
  }

  private scheduleKeyRetrySync(groupId: string): void {
    if (!groupId || this.keyRetryTimers.has(groupId)) return;
    const timer = setTimeout(() => {
      this.keyRetryTimers.delete(groupId);
      this.pullAndProcessSenderKeys(groupId)
        .then(() => this.syncGroupMessagesAndKeys(groupId))
        .catch(() => {});
    }, 900);
    this.keyRetryTimers.set(groupId, timer);
  }

  private emitGroupRealtime(groupId: string, payload: any): void {
    if (!groupId || !payload) return;
    try {
      ablyService.sendMessage(groupId, payload).catch(() => {});
    } catch {}
    try {
      const jsonLen = JSON.stringify(payload).length;
      if (jsonLen >= 9600) return;
      const pusher = getPusher();
      const chanName = `private-chat-${groupId}`;
      const channel = pusher.channel(chanName) || pusher.subscribe(chanName);
      if (channel.subscribed) {
        channel.trigger('client-message', payload);
      } else {
        const send = () => {
          try {
            channel.trigger('client-message', payload);
          } catch {}
          channel.unbind('pusher:subscription_succeeded', send);
        };
        channel.bind('pusher:subscription_succeeded', send);
      }
    } catch {}
  }

  getMyCode(): string {
    const chatState = useChatStore.getState();
    const authState = useAuthStore.getState();
    return (chatState.myCode || authState.numericId || authState.userId || '').trim();
  }

  onIncomingGroupCallRing(listener: GroupRingListener): () => void {
    this.ringListeners.add(listener);
    return () => {
      this.ringListeners.delete(listener);
    };
  }

  private emitRing(ring: IncomingGroupCallRing): void {
    this.ringListeners.forEach((cb) => {
      try { cb(ring); } catch {}
    });
  }

  syncGroupDtoToStore(group: GroupDto): void {
    if (!group || !group.id) return;
    const chatStore = useChatStore.getState();
    const existing = chatStore.chats.find((c) => c.id === group.id);
    const myCode = this.getMyCode();

    for (const m of group.members || []) {
      if (m.userCode && m.userCode !== myCode) {
        chatStore.setUserProfile(m.userCode, {
          id: m.userCode,
          nickname: m.nickname || m.userCode,
          avatarUrl: m.avatarUrl || null,
          username: m.username || null,
        });
      }
    }

    if (existing) {
      chatStore.updateChat(group.id, {
        type: 'group',
        name: group.title,
        description: group.description || undefined,
        avatarUrl: group.avatarUrl || undefined,
        avatars: group.avatars,
        creatorCode: group.creatorCode,
        inviteCode: group.inviteCode,
        keyEpoch: group.keyEpoch,
        members: group.members,
        memberCount: group.memberCount,
        permissions: group.permissions,
        activeCall: group.activeCall ?? null,
        updatedAt: group.updatedAt,
      });
    } else {
      chatStore.addChat({
        id: group.id,
        type: 'group',
        name: group.title,
        description: group.description || undefined,
        avatarUrl: group.avatarUrl || undefined,
        avatars: group.avatars,
        creatorCode: group.creatorCode,
        inviteCode: group.inviteCode,
        keyEpoch: group.keyEpoch,
        members: group.members,
        memberCount: group.memberCount,
        permissions: group.permissions,
        activeCall: group.activeCall ?? null,
        lastMsg: i18n.t('group.createdLastMsg', 'Group created'),
        online: false,
        unreadCount: 0,
        createdAt: group.createdAt,
        updatedAt: group.updatedAt,
      });
    }
  }

  async fetchMyGroups(): Promise<GroupDto[]> {
    const myCode = this.getMyCode();
    if (!myCode) return [];
    const res = await gatewayManager.fetch(`/groups/my?userCode=${encodeURIComponent(myCode)}`);
    if (!res.ok) return [];
    const data = await res.json();
    const groups: GroupDto[] = Array.isArray(data?.groups) ? data.groups : [];
    for (const g of groups) {
      this.syncGroupDtoToStore(g);
    }
    void Promise.allSettled(
      groups.slice(0, 12).map((g) => this.distributeOwnSenderKey(g.id, { forceRotate: false }))
    );
    return groups;
  }

  async refreshGroup(groupId: string): Promise<GroupDto | null> {
    const myCode = this.getMyCode();
    if (!myCode || !groupId) return null;
    const res = await gatewayManager.fetch(`/groups/${encodeURIComponent(groupId)}?userCode=${encodeURIComponent(myCode)}`);
    if (!res.ok) return null;
    const data = await res.json();
    if (data?.group) {
      this.syncGroupDtoToStore(data.group);
      return data.group;
    }
    return null;
  }

  async createGroup(params: {
    title: string;
    description?: string;
    avatarUrl?: string | null;
    memberCodes: string[];
  }): Promise<GroupDto> {
    const myCode = this.getMyCode();
    if (!myCode) throw new Error('Not authenticated');
    const authState = useAuthStore.getState();
    const chatStore = useChatStore.getState();
    const groupId = crypto.randomUUID();
    const now = Date.now();
    const myNick = authState.nickname || myCode;

    const cleanMembers = Array.from(new Set([myCode, ...(params.memberCodes || []).map((c) => String(c || '').trim()).filter(Boolean)]));
    const optimisticMembers: GroupMember[] = cleanMembers.map((code) => {
      if (code === myCode) {
        return {
          userCode: myCode,
          role: 'owner',
          addedBy: myCode,
          joinedAt: now,
          nickname: myNick,
          avatarUrl: authState.avatarUrl || null,
          username: authState.username || null,
          isOnline: true,
          lastSeen: now,
        };
      }
      const peerChat = chatStore.chats.find(
        (c) => c.type === 'private' && (c.peerCode === code || c.originalPeerCode === code || c.id === code)
      );
      const cachedProfile = chatStore.usersById?.[code];
      return {
        userCode: code,
        role: 'member',
        addedBy: myCode,
        joinedAt: now,
        nickname: peerChat?.name || cachedProfile?.nickname || code,
        avatarUrl: peerChat?.avatarUrl || cachedProfile?.avatarUrl || null,
        username: peerChat?.username || cachedProfile?.username || null,
        isOnline: Boolean(peerChat?.online),
        lastSeen: peerChat?.lastSeen || 0,
      };
    });

    const optimisticGroup: GroupDto = {
      id: groupId,
      title: params.title,
      description: params.description || '',
      avatarUrl: params.avatarUrl || null,
      avatars: params.avatarUrl ? [params.avatarUrl] : [],
      creatorCode: myCode,
      inviteCode: null,
      keyEpoch: 1,
      createdAt: now,
      updatedAt: now,
      memberCount: optimisticMembers.length,
      members: optimisticMembers,
      activeCall: null,
    };

    const sysMsgId = `gmsg_${now}_${Math.random().toString(36).slice(2, 9)}`;
    const sysText = i18n.t('group.systemCreated', { name: myNick, title: optimisticGroup.title });

    this.syncGroupDtoToStore(optimisticGroup);
    chatStore.addMessage(groupId, {
      id: sysMsgId,
      chatId: groupId,
      sender: myNick,
      senderId: ensureValidUuid(myCode),
      senderCode: myCode,
      senderAvatarUrl: authState.avatarUrl || null,
      isOutgoing: true,
      text: sysText,
      time: now,
      status: 'sending',
      mediaType: 'system',
      systemType: 'create',
      actorNickname: myNick,
    });

    void (async () => {
      try {
        const res = await gatewayManager.fetch('/groups/create', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            id: groupId,
            title: params.title,
            description: params.description || '',
            avatarUrl: params.avatarUrl || null,
            creatorCode: myCode,
            memberCodes: params.memberCodes,
          }),
        });
        if (!res.ok) {
          const err = await res.json().catch(() => ({ error: 'Create failed' }));
          throw new Error(err?.error || 'Failed to create group');
        }
        const data = await res.json();
        const serverGroup: GroupDto = data.group;
        this.syncGroupDtoToStore(serverGroup);
        await this.distributeOwnSenderKey(serverGroup.id, { forceRotate: false }).catch(() => {});
        await this.sendEncryptedMessage(
          serverGroup.id,
          {
            v: 'gm1',
            text: sysText,
            systemType: 'create',
            actorNickname: myNick,
            mediaType: 'system',
          },
          sysMsgId,
          'system'
        ).catch(() => {});
        useChatStore.getState().updateMessageStatus(serverGroup.id, sysMsgId, 'sent');
      } catch (err: any) {
        useChatStore.getState().deleteChat(groupId);
        const { useToastStore } = await import('../store/useToastStore');
        useToastStore.getState().showToast(err?.message || i18n.t('group.createError', 'Не удалось создать группу'), 'text');
      }
    })();

    return optimisticGroup;
  }

  async updateGroupInfo(
    groupId: string,
    updates: { title?: string; description?: string; avatarUrl?: string | null; permissions?: GroupPermissions }
  ): Promise<GroupDto | null> {
    const myCode = this.getMyCode();
    const store = useChatStore.getState();
    const prevChat = store.chats.find((c) => c.id === groupId);
    store.updateChat(groupId, {
      ...(updates.title !== undefined ? { name: updates.title } : {}),
      ...(updates.description !== undefined ? { description: updates.description || undefined } : {}),
      ...(updates.avatarUrl !== undefined ? { avatarUrl: updates.avatarUrl || undefined } : {}),
      ...(updates.permissions !== undefined ? { permissions: updates.permissions } : {}),
    });
    const res = await gatewayManager.fetch(`/groups/${encodeURIComponent(groupId)}/update`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ userCode: myCode, ...updates }),
    });
    if (!res.ok) {
      if (prevChat) {
        useChatStore.getState().updateChat(groupId, {
          name: prevChat.name,
          description: prevChat.description,
          avatarUrl: prevChat.avatarUrl,
        });
      }
      const err = await res.json().catch(() => ({ error: 'Update failed' }));
      throw new Error(err?.error || 'Failed to update group');
    }
    const data = await res.json();
    if (data?.group) {
      this.syncGroupDtoToStore(data.group);
      if (updates.title && prevChat && updates.title !== prevChat.name) {
        const myNick = useAuthStore.getState().nickname || myCode;
        const sysText = i18n.t('group.systemRenamed', {
          name: myNick,
          title: updates.title,
          defaultValue: `${myNick} изменил(а) название группы на «${updates.title}»`,
        });
        void this.sendEncryptedMessage(
          groupId,
          {
            v: 'gm1',
            text: sysText,
            systemType: 'title',
            actorNickname: myNick,
            targetNickname: updates.title,
            mediaType: 'system',
          },
          undefined,
          'system'
        ).catch(() => {});
      }
      return data.group;
    }
    return null;
  }

  async resetInviteLink(groupId: string): Promise<string | null> {
    const myCode = this.getMyCode();
    const res = await gatewayManager.fetch(`/groups/${encodeURIComponent(groupId)}/invite/reset`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ userCode: myCode }),
    });
    if (!res.ok) return null;
    const data = await res.json();
    if (data?.group) this.syncGroupDtoToStore(data.group);
    return data?.inviteCode || null;
  }

  async joinGroupByInviteCode(inviteCode: string): Promise<GroupDto | null> {
    const myCode = this.getMyCode();
    if (!myCode || !inviteCode) return null;
    const res = await gatewayManager.fetch('/groups/join-by-code', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ inviteCode: inviteCode.trim(), userCode: myCode }),
    });
    if (!res.ok) {
      const err = await res.json().catch(() => ({ error: 'Invalid invite link' }));
      throw new Error(err?.error || 'Invalid invite link');
    }
    const data = await res.json();
    const group: GroupDto = data.group;
    this.syncGroupDtoToStore(group);
    await this.distributeOwnSenderKey(group.id, { forceRotate: false }).catch(() => {});
    await this.syncGroupMessagesAndKeys(group.id).catch(() => {});
    return group;
  }

  async addMembers(groupId: string, memberCodes: string[]): Promise<GroupDto | null> {
    const myCode = this.getMyCode();
    this.keysCache.delete(groupId);
    const res = await gatewayManager.fetch(`/groups/${encodeURIComponent(groupId)}/members/add`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ userCode: myCode, memberCodes }),
    });
    if (!res.ok) {
      const err = await res.json().catch(() => ({ error: 'Failed to add members' }));
      throw new Error(err?.error || 'Failed to add members');
    }
    const data = await res.json();
    if (data?.group) {
      this.syncGroupDtoToStore(data.group);
      this.distributedEpochs.delete(groupId);
      await this.distributeOwnSenderKey(groupId, { forceRotate: false }).catch(() => {});
      const auth = useAuthStore.getState();
      const myNick = auth.nickname || myCode;
      const addedNames = memberCodes
        .map((code) => {
          const member = (data.group.members || []).find((m: any) => m.userCode === code);
          const profile = useChatStore.getState().usersById?.[code];
          return member?.nickname || profile?.nickname || code;
        })
        .join(', ');
      if (addedNames) {
        const sysText = i18n.t('group.systemAdded', {
          name: myNick,
          target: addedNames,
          defaultValue: `${myNick} добавил(а) ${addedNames}`,
        });
        void this.sendEncryptedMessage(
          groupId,
          {
            v: 'gm1',
            text: sysText,
            systemType: 'join',
            actorNickname: myNick,
            targetNickname: addedNames,
            mediaType: 'system',
          },
          undefined,
          'system'
        ).catch(() => {});
      }
      return data.group;
    }
    return null;
  }

  async removeMember(groupId: string, targetCode: string): Promise<GroupDto | null> {
    const myCode = this.getMyCode();
    this.keysCache.delete(groupId);
    const res = await gatewayManager.fetch(`/groups/${encodeURIComponent(groupId)}/members/remove`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ userCode: myCode, targetCode }),
    });
    if (!res.ok) {
      const err = await res.json().catch(() => ({ error: 'Failed to remove member' }));
      throw new Error(err?.error || 'Failed to remove member');
    }
    const prevGroup = useChatStore.getState().chats.find((c) => c.id === groupId);
    const removedMember = prevGroup?.members?.find((m) => m.userCode === targetCode);
    const data = await res.json();
    if (data?.group) {
      this.syncGroupDtoToStore(data.group);
      this.distributedEpochs.delete(groupId);
      await this.distributeOwnSenderKey(groupId, { forceRotate: true }).catch(() => {});
      const myNick = useAuthStore.getState().nickname || myCode;
      const targetName = removedMember?.nickname || useChatStore.getState().usersById?.[targetCode]?.nickname || targetCode;
      const sysText = i18n.t('group.systemKicked', {
        name: myNick,
        target: targetName,
        defaultValue: `${myNick} исключил(а) ${targetName}`,
      });
      void this.sendEncryptedMessage(
        groupId,
        {
          v: 'gm1',
          text: sysText,
          systemType: 'kick',
          actorNickname: myNick,
          targetNickname: targetName,
          mediaType: 'system',
        },
        undefined,
        'system'
      ).catch(() => {});
      return data.group;
    }
    return null;
  }

  async changeMemberRole(groupId: string, targetCode: string, role: 'admin' | 'member'): Promise<GroupDto | null> {
    const myCode = this.getMyCode();
    const res = await gatewayManager.fetch(`/groups/${encodeURIComponent(groupId)}/members/role`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ userCode: myCode, targetCode, role }),
    });
    if (!res.ok) {
      const err = await res.json().catch(() => ({ error: 'Failed to change role' }));
      throw new Error(err?.error || 'Failed to change role');
    }
    const data = await res.json();
    if (data?.group) {
      this.syncGroupDtoToStore(data.group);
      return data.group;
    }
    return null;
  }

  async leaveGroup(groupId: string): Promise<void> {
    const myCode = this.getMyCode();
    const myNick = useAuthStore.getState().nickname || myCode;
    const sysText = i18n.t('group.systemLeft', {
      name: myNick,
      defaultValue: `${myNick} покинул(а) группу`,
    });
    await this.sendEncryptedMessage(
      groupId,
      {
        v: 'gm1',
        text: sysText,
        systemType: 'leave',
        actorNickname: myNick,
        mediaType: 'system',
      },
      undefined,
      'system'
    ).catch(() => {});
    this.distributedEpochs.delete(groupId);
    this.keysCache.delete(groupId);
    useChatStore.getState().deleteChat(groupId);
    void signalSenderKeyManager.clearGroup(groupId, myCode).catch(() => {});
    void gatewayManager.fetch(`/groups/${encodeURIComponent(groupId)}/leave`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ userCode: myCode }),
    }).catch(() => {});
  }

  async deleteGroup(groupId: string): Promise<void> {
    const myCode = this.getMyCode();
    const store = useChatStore.getState();
    const prevChat = store.chats.find((c) => c.id === groupId);
    const msgs = store.messagesByChatId[groupId] || [];
    const mediaUrls = new Set<string>();
    for (const m of msgs) {
      if (m.mediaUrl && m.mediaUrl.startsWith('http')) mediaUrls.add(m.mediaUrl);
      if (Array.isArray(m.mediaItems)) {
        for (const it of m.mediaItems) {
          if (it?.url && it.url.startsWith('http')) mediaUrls.add(it.url);
        }
      }
    }
    this.distributedEpochs.delete(groupId);
    this.keysCache.delete(groupId);
    store.deleteChat(groupId);

    const res = await gatewayManager.fetch(`/groups/${encodeURIComponent(groupId)}/delete`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ userCode: myCode, mediaUrls: Array.from(mediaUrls) }),
    });
    if (!res.ok) {
      if (prevChat) {
        useChatStore.getState().addChat(prevChat);
      }
      const err = await res.json().catch(() => ({ error: 'Failed to delete group' }));
      throw new Error(err?.error || 'Failed to delete group');
    }
    void signalSenderKeyManager.clearGroup(groupId, myCode).catch(() => {});
  }

  async distributeOwnSenderKey(
    groupId: string,
    opts?: { forceRotate?: boolean }
  ): Promise<void> {
    const myCode = this.getMyCode();
    if (!myCode || !groupId) return;
    const chat = useChatStore.getState().chats.find((c) => c.id === groupId);
    const epoch = chat?.keyEpoch || 1;
    const expectedMemberCodes = Array.from(
      new Set([myCode, ...(chat?.members || []).map((m) => m.userCode).filter(Boolean)])
    ).sort();

    if (opts?.forceRotate) {
      this.keysCache.delete(groupId);
    }

    const dist = await signalSenderKeyManager.getOrCreateOwnSenderKey(
      groupId,
      myCode,
      Boolean(opts?.forceRotate)
    );

    let keysMap: Record<string, { identityKey?: string }> = {};
    const cachedKeys = this.keysCache.get(groupId);
    if (!opts?.forceRotate && cachedKeys && Date.now() - cachedKeys.fetchedAt < 60000) {
      keysMap = cachedKeys.keys || {};
    } else {
      const keysRes = await gatewayManager.fetch(`/groups/${encodeURIComponent(groupId)}/keys?userCode=${encodeURIComponent(myCode)}`);
      if (!keysRes.ok) {
        if (opts?.forceRotate) throw new Error('Failed to fetch member keys');
        return;
      }
      const keysData = await keysRes.json();
      keysMap = (keysData?.keys || {}) as Record<string, { identityKey?: string }>;
      this.keysCache.set(groupId, { fetchedAt: Date.now(), keys: keysMap });
    }

    const expectedCacheKey = `${epoch}:${dist.keyId}:${expectedMemberCodes
      .map((code) => `${code}:${(keysMap[code]?.identityKey || '').slice(0, 12)}`)
      .join(',')}`;
    if (!opts?.forceRotate && this.distributedEpochs.get(groupId) === expectedCacheKey) {
      return;
    }
    const myIdentityPub = useAuthStore.getState().identityKeyPair?.publicKey;

    const envelopes: Array<{
      recipientCode: string;
      keyId: number;
      epoch: number;
      envelope: string;
    }> = [];
    const sealedRecipients: string[] = [];

    for (const [memberCode, keyInfo] of Object.entries(keysMap)) {
      const pub = keyInfo?.identityKey;
      if (!pub) continue;
      try {
        const sealed = await signalSenderKeyManager.sealDistributionForRecipient(dist, pub);
        envelopes.push({
          recipientCode: memberCode,
          keyId: dist.keyId,
          epoch,
          envelope: sealed,
        });
        sealedRecipients.push(memberCode);
      } catch {}
    }

    if (myIdentityPub && !keysMap[myCode]) {
      try {
        const sealedSelf = await signalSenderKeyManager.sealDistributionForRecipient(dist, myIdentityPub);
        envelopes.push({
          recipientCode: myCode,
          keyId: dist.keyId,
          epoch,
          envelope: sealedSelf,
        });
        sealedRecipients.push(myCode);
      } catch {}
    }

    if (envelopes.length === 0) return;

    const postRes = await gatewayManager.fetch(`/groups/${encodeURIComponent(groupId)}/sender-keys`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ senderCode: myCode, envelopes }),
    });
    if (postRes.ok) {
      const allCovered = expectedMemberCodes.every((code) => sealedRecipients.includes(code));
      if (allCovered) {
        this.distributedEpochs.set(groupId, expectedCacheKey);
      }
    }
  }

  async pullAndProcessSenderKeys(groupId: string): Promise<void> {
    const myCode = this.getMyCode();
    const myPriv = useAuthStore.getState().identityKeyPair?.privateKey;
    if (!myCode || !myPriv || !groupId) return;

    const res = await gatewayManager.fetch(`/groups/${encodeURIComponent(groupId)}/sender-keys?userCode=${encodeURIComponent(myCode)}`);
    if (!res.ok) return;
    const data = await res.json();
    const envs = Array.isArray(data?.envelopes) ? data.envelopes : [];

    for (const item of envs) {
      if (!item?.envelope) continue;
      const opened = await signalSenderKeyManager.openSealedDistribution(item.envelope, myPriv);
      if (opened) {
        await signalSenderKeyManager.processDistributionMessage(opened, myCode);
      }
    }
  }

  async sendEncryptedMessage(
    groupId: string,
    payload: GroupMessagePlaintextPayload,
    existingId?: string,
    msgKind: 'chat' | 'system' = 'chat',
    replyToId?: string,
    onRealtimeSent?: () => void
  ): Promise<any> {
    const myCode = this.getMyCode();
    if (!myCode) throw new Error('Not authenticated');
    const auth = useAuthStore.getState();

    await this.distributeOwnSenderKey(groupId, { forceRotate: false });

    const enrichedPayload: GroupMessagePlaintextPayload = {
      ...payload,
      senderCode: payload.senderCode || myCode,
      senderId: payload.senderId || auth.userId || ensureValidUuid(myCode),
      sender: payload.sender || auth.nickname || myCode,
      senderAvatarUrl: payload.senderAvatarUrl ?? auth.avatarUrl ?? null,
    };

    const { ciphertext, keyId, iteration } = await signalSenderKeyManager.encryptMessage(
      groupId,
      myCode,
      JSON.stringify(enrichedPayload)
    );

    const msgId = existingId || `gmsg_${Date.now()}_${Math.random().toString(36).slice(2, 9)}`;
    const nowMs = Date.now();
    this.realtimeSentIds.add(msgId);
    this.emitGroupRealtime(groupId, {
      type: 'group-message',
      groupId,
      message: {
        id: msgId,
        groupId,
        senderCode: myCode,
        senderNickname: enrichedPayload.sender,
        senderAvatarUrl: enrichedPayload.senderAvatarUrl || null,
        keyId,
        iteration,
        ciphertext,
        replyToId: replyToId || null,
        msgKind,
        createdAt: nowMs,
        readBy: [],
        reactions: {},
      },
    });
    onRealtimeSent?.();

    const res = await gatewayManager.fetch(`/groups/${encodeURIComponent(groupId)}/messages`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        id: msgId,
        senderCode: myCode,
        ciphertext,
        keyId,
        iteration,
        replyToId: replyToId || null,
        msgKind,
      }),
    });
    if (!res.ok) {
      const err = await res.json().catch(() => ({ error: 'Send failed' }));
      throw new Error(err?.error || 'Failed to send group message');
    }
    return await res.json();
  }

  async editEncryptedMessage(
    groupId: string,
    messageId: string,
    payload: GroupMessagePlaintextPayload
  ): Promise<boolean> {
    const myCode = this.getMyCode();
    if (!myCode) return false;
    await this.distributeOwnSenderKey(groupId, { forceRotate: false });
    const { ciphertext, keyId, iteration } = await signalSenderKeyManager.encryptMessage(
      groupId,
      myCode,
      JSON.stringify({ ...payload, senderCode: payload.senderCode || myCode })
    );
    this.emitGroupRealtime(groupId, {
      type: 'group-message-edited',
      groupId,
      messageId,
      senderCode: myCode,
      ciphertext,
      keyId,
      iteration,
      editedAt: Date.now(),
    });
    const res = await gatewayManager.fetch(`/groups/${encodeURIComponent(groupId)}/messages/edit`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        userCode: myCode,
        messageId,
        ciphertext,
        keyId,
        iteration,
      }),
    });
    return res.ok;
  }

  async deleteGroupMessages(groupId: string, messageIds: string[]): Promise<boolean> {
    const myCode = this.getMyCode();
    if (!myCode || !messageIds.length) return false;
    const msgs = useChatStore.getState().messagesByChatId[groupId] || [];
    const targetSet = new Set(messageIds);
    const mediaUrls = new Set<string>();
    for (const m of msgs) {
      if (!m.id || !targetSet.has(m.id)) continue;
      if (m.mediaUrl && m.mediaUrl.startsWith('http')) mediaUrls.add(m.mediaUrl);
      if (Array.isArray(m.mediaItems)) {
        for (const it of m.mediaItems) {
          if (it?.url && it.url.startsWith('http')) mediaUrls.add(it.url);
        }
      }
    }
    this.emitGroupRealtime(groupId, {
      type: 'group-message-deleted',
      groupId,
      messageIds,
      senderCode: myCode,
    });
    const res = await gatewayManager.fetch(`/groups/${encodeURIComponent(groupId)}/messages/delete`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ userCode: myCode, messageIds, mediaUrls: Array.from(mediaUrls) }),
    });
    return res.ok;
  }

  async pinGroupMessage(groupId: string, messageId: string | null, pinned: boolean): Promise<boolean> {
    const myCode = this.getMyCode();
    if (!myCode) return false;
    this.emitGroupRealtime(groupId, {
      type: 'group-message-pinned',
      groupId,
      messageId,
      pinned,
      senderCode: myCode,
    });
    const res = await gatewayManager.fetch(`/groups/${encodeURIComponent(groupId)}/messages/pin`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ userCode: myCode, messageId, pinned }),
    });
    return res.ok;
  }

  async decryptGroupMessageRow(groupId: string, row: any, allowKeyPull = true): Promise<Message | null> {
    if (!row || !row.id) return null;
    const myCode = this.getMyCode();
    const myNick = useAuthStore.getState().nickname || 'User';
    const myUserId = useAuthStore.getState().userId || '';
    const isOutgoing = Boolean(
      (myCode && row.senderCode === myCode) ||
      (myUserId && row.senderCode === myUserId)
    );

    const readBy: MessageReadReceipt[] = Array.isArray(row.readBy)
      ? row.readBy.filter((r: any) => r && r.userCode !== row.senderCode)
      : [];
    const hasPeerRead = readBy.some((r) => r.userCode !== myCode && r.userId !== myCode);

    const existingList = useChatStore.getState().messagesByChatId[groupId] || [];
    const existingMsg = existingList.find((m) => m.id === row.id);
    if (existingMsg && !this.isUnreadableMessage(existingMsg) && !row.editedAt) {
      return {
        ...existingMsg,
        isWaitingForKey: false,
        readBy: readBy.length > 0 ? readBy : existingMsg.readBy,
        reactions: row.reactions && Object.keys(row.reactions).length > 0 ? row.reactions : existingMsg.reactions,
        read: isOutgoing ? (hasPeerRead || existingMsg.read) : existingMsg.read,
        status: isOutgoing && hasPeerRead ? 'read' : existingMsg.status,
        readAt: isOutgoing && hasPeerRead ? (existingMsg.readAt || readBy[0]?.readAt) : existingMsg.readAt,
      };
    }

    let plaintext = await signalSenderKeyManager.decryptMessage(
      groupId,
      row.senderCode,
      row.ciphertext,
      myCode
    );

    if (plaintext === null && allowKeyPull) {
      await this.pullAndProcessSenderKeys(groupId);
      plaintext = await signalSenderKeyManager.decryptMessage(
        groupId,
        row.senderCode,
        row.ciphertext,
        myCode
      );
    }

    if (plaintext === null) {
      return {
        id: row.id,
        chatId: groupId,
        sender: row.senderNickname || row.senderCode || 'Member',
        senderId: ensureValidUuid(row.senderCode),
        senderCode: row.senderCode,
        senderAvatarUrl: row.senderAvatarUrl || null,
        isOutgoing,
        text: i18n.t('group.waitingForKey', 'Waiting for sender encryption key...'),
        isWaitingForKey: true,
        encryptedText: row.ciphertext,
        time: row.createdAt || Date.now(),
        status: isOutgoing ? (hasPeerRead ? 'read' : 'sent') : 'sent',
        read: isOutgoing ? hasPeerRead : undefined,
        readBy,
        reactions: row.reactions || {},
      };
    }

    let parsed: GroupMessagePlaintextPayload | null = null;
    try {
      parsed = JSON.parse(plaintext);
    } catch {
      parsed = { v: 'gm1', text: plaintext };
    }

    const effectiveSenderCode = parsed?.senderCode || row.senderCode;
    const ensuredSender = parsed?.senderId || ensureValidUuid(effectiveSenderCode);
    const items = Array.isArray(parsed?.mediaItems)
      ? parsed!.mediaItems.map((it) => ({ ...it, senderId: it.senderId || ensuredSender }))
      : undefined;

    if (effectiveSenderCode && effectiveSenderCode !== myCode) {
      useChatStore.getState().setUserProfile(effectiveSenderCode, {
        id: effectiveSenderCode,
        nickname: row.senderNickname || parsed?.sender || effectiveSenderCode,
        avatarUrl: row.senderAvatarUrl || parsed?.senderAvatarUrl || null,
      });
    }

    return {
      id: row.id,
      chatId: groupId,
      sender: isOutgoing ? myNick : (row.senderNickname || parsed?.sender || effectiveSenderCode),
      senderId: ensuredSender,
      senderCode: effectiveSenderCode,
      senderAvatarUrl: row.senderAvatarUrl || parsed?.senderAvatarUrl || null,
      isOutgoing,
      text: parsed?.text || '',
      time: row.createdAt || Date.now(),
      read: isOutgoing ? hasPeerRead : false,
      readAt: isOutgoing && hasPeerRead ? readBy[0]?.readAt : undefined,
      readBy,
      status: isOutgoing ? (hasPeerRead ? 'read' : 'sent') : 'sent',
      mediaType: parsed?.mediaType || (row.msgKind === 'system' ? 'system' : undefined),
      systemType: parsed?.systemType,
      actorNickname: parsed?.actorNickname,
      targetNickname: parsed?.targetNickname,
      roomName: parsed?.roomName,
      mediaUrl: parsed?.mediaUrl,
      mediaName: parsed?.mediaName,
      mediaKey: parsed?.mediaKey,
      mime: parsed?.mime,
      fileSize: parsed?.fileSize,
      mediaItems: items,
      audioMetadata: parsed?.audioMetadata,
      thumbnail: parsed?.thumbnail,
      blurPreview: parsed?.blurPreview,
      preview: parsed?.preview,
      width: parsed?.width,
      height: parsed?.height,
      duration: parsed?.duration,
      waveform: parsed?.waveform,
      linkPreview: parsed?.linkPreview,
      forwardedFrom: parsed?.forwardedFrom,
      reactions: row.reactions || {},
      replyToId: row.replyToId || undefined,
      isEdited: Boolean(row.editedAt),
      editedAt: row.editedAt || undefined,
      isWaitingForKey: false,
    };
  }

  async syncGroupMessagesAndKeys(groupId: string): Promise<void> {
    if (!groupId) return;
    if (this.groupSyncInFlight.has(groupId)) {
      return this.groupSyncInFlight.get(groupId)!;
    }
    const task = (async () => {
      const myCode = this.getMyCode();
      if (!myCode) return;
      void this.distributeOwnSenderKey(groupId, { forceRotate: false }).catch(() => {});
      await this.pullAndProcessSenderKeys(groupId).catch(() => {});
      const res = await gatewayManager.fetch(`/groups/${encodeURIComponent(groupId)}/messages?userCode=${encodeURIComponent(myCode)}&limit=80`);
      if (!res.ok) return;
      const data = await res.json();
      const rows = Array.isArray(data?.messages) ? data.messages : [];
      if (rows.length === 0) return;

      const store = useChatStore.getState();
      const existingMsgs = store.messagesByChatId[groupId] || [];
      const existingById = new Map(existingMsgs.map((m) => [m.id, m]));
      const pendingNotify = this.pendingNotifyIds.get(groupId);
      const newlyDecryptedForNotify: Message[] = [];

      const decodedList: Message[] = [];
      for (const row of rows) {
        const msg = await this.decryptGroupMessageRow(groupId, row, false);
        if (msg) {
          const prev = existingById.get(msg.id);
          if (prev && !this.isUnreadableMessage(prev) && !row.editedAt) {
            decodedList.push({
              ...prev,
              isWaitingForKey: false,
              readBy: msg.readBy && msg.readBy.length > 0 ? msg.readBy : prev.readBy,
              read: msg.isOutgoing ? Boolean(msg.read || prev.read) : prev.read,
              status: msg.isOutgoing && (msg.status === 'read' || prev.status === 'read') ? 'read' : prev.status,
              readAt: prev.readAt || msg.readAt,
              reactions: msg.reactions && Object.keys(msg.reactions).length > 0 ? msg.reactions : prev.reactions,
            });
          } else {
            decodedList.push(msg);
            if (!msg.isWaitingForKey) {
              if (prev && this.isUnreadableMessage(prev) && typeof window !== 'undefined' && (window as any).orbita?.storageAddMessage) {
                (window as any).orbita.storageAddMessage(groupId, msg.id, msg).catch(() => {});
              }
              if (msg.id && pendingNotify?.has(msg.id)) {
                pendingNotify.delete(msg.id);
                if (!msg.isOutgoing) {
                  newlyDecryptedForNotify.push(msg);
                }
              }
            }
          }
        }
      }

      if (decodedList.length > 0) {
        const existingExtra = existingMsgs.filter((m) => m.id && !rows.some((r: any) => r.id === m.id));
        const merged = [...existingExtra, ...decodedList].sort((a, b) => (a.time || 0) - (b.time || 0));
        useChatStore.setState((s) => ({
          messagesByChatId: {
            ...s.messagesByChatId,
            [groupId]: merged,
          },
        }));
        const lastReadable = [...decodedList].reverse().find((m) => !m.isWaitingForKey);
        if (lastReadable) {
          const preview = lastReadable.text || (lastReadable.mediaType ? `[${lastReadable.mediaType}]` : '');
          if (preview) {
            store.updateLastMsg(groupId, preview);
          }
        }
        if (newlyDecryptedForNotify.length > 0) {
          const currentStore = useChatStore.getState();
          const targetGroup = currentStore.chats.find((c) => c.id === groupId);
          const isFocused = typeof document !== 'undefined' && document.hasFocus() && document.visibilityState === 'visible';
          const isViewingGroup = currentStore.activeChatId === groupId && isFocused;
          if (!isViewingGroup && targetGroup && !targetGroup.muted) {
            const latest = newlyDecryptedForNotify[newlyDecryptedForNotify.length - 1];
            const senderTitle = latest.sender || targetGroup.name;
            const previewBody = latest.text || (latest.mediaType ? `[${latest.mediaType}]` : i18n.t('chat.newMessage', 'New message'));
            showNotification(`${targetGroup.name} · ${senderTitle}`, previewBody, groupId, targetGroup.avatarUrl || latest.senderAvatarUrl || null);
          }
        }
        const pinnedRow = rows.find((r: any) => r.pinned);
        if (pinnedRow) {
          const pinnedDec = decodedList.find((m) => m.id === pinnedRow.id);
          if (pinnedDec) {
            store.updateChat(groupId, {
              pinnedMessage: {
                id: pinnedDec.id,
                messageId: pinnedDec.id,
                sender: pinnedDec.sender,
                text: pinnedDec.text || (pinnedDec.mediaType ? `[${pinnedDec.mediaType}]` : ''),
                time: pinnedDec.time,
              },
            });
          }
        }
      }
    })().finally(() => {
      this.groupSyncInFlight.delete(groupId);
    });
    this.groupSyncInFlight.set(groupId, task);
    return task;
  }

  queueMarkMessagesRead(groupId: string, messageIds: string[]): void {
    const state = useChatStore.getState();
    if (!groupId || messageIds.length === 0 || state.ghostModeEnabled || !state.readReceiptsEnabled) return;
    let entry = this.readBatchTimers.get(groupId);
    if (!entry) {
      entry = {
        ids: new Set(),
        timer: setTimeout(() => {
          const current = this.readBatchTimers.get(groupId);
          this.readBatchTimers.delete(groupId);
          if (current && current.ids.size > 0) {
            this.flushMarkMessagesRead(groupId, Array.from(current.ids)).catch(() => {});
          }
        }, 350),
      };
      this.readBatchTimers.set(groupId, entry);
    }
    for (const id of messageIds) {
      if (id) entry.ids.add(id);
    }
  }

  async flushMarkMessagesRead(groupId: string, messageIds: string[]): Promise<void> {
    const myCode = this.getMyCode();
    if (!myCode || !messageIds.length) return;
    await gatewayManager.fetch(`/groups/${encodeURIComponent(groupId)}/read`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ userCode: myCode, messageIds }),
    });
  }

  async fetchMessageReaders(groupId: string, messageId: string): Promise<MessageReadReceipt[]> {
    const myCode = this.getMyCode();
    if (!myCode || !groupId || !messageId) return [];
    const res = await gatewayManager.fetch(
      `/groups/${encodeURIComponent(groupId)}/messages/${encodeURIComponent(messageId)}/reads?userCode=${encodeURIComponent(myCode)}`
    );
    if (!res.ok) return [];
    const data = await res.json();
    const readers: MessageReadReceipt[] = Array.isArray(data?.readers) ? data.readers : [];
    for (const r of readers) {
      useChatStore.getState().applyGroupReadReceipts(groupId, [messageId], r);
    }
    return readers;
  }

  async startOrJoinGroupCall(groupId: string, callType: 'audio' | 'video'): Promise<{
    call: GroupActiveCallInfo;
    token: string;
    url: string;
    identity: string;
  }> {
    const myCode = this.getMyCode();
    const auth = useAuthStore.getState();
    const res = await gatewayManager.fetch(`/groups/${encodeURIComponent(groupId)}/call/start`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        userCode: myCode,
        nickname: auth.nickname || myCode,
        avatarUrl: auth.avatarUrl || null,
        callType,
        ringMembers: true,
      }),
    });
    if (!res.ok) {
      const err = await res.json().catch(() => ({ error: 'Call start failed' }));
      throw new Error(err?.error || 'Failed to start group call');
    }
    const data = await res.json();
    if (data?.call) {
      useChatStore.getState().updateChat(groupId, { activeCall: data.call });
    }
    return data;
  }

  async joinGroupCall(groupId: string, callType: 'audio' | 'video' = 'audio'): Promise<{
    call: GroupActiveCallInfo;
    token: string;
    url: string;
    identity: string;
  }> {
    const myCode = this.getMyCode();
    const auth = useAuthStore.getState();
    const res = await gatewayManager.fetch(`/groups/${encodeURIComponent(groupId)}/call/join`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        userCode: myCode,
        nickname: auth.nickname || myCode,
        avatarUrl: auth.avatarUrl || null,
        callType,
      }),
    });
    if (!res.ok) {
      const err = await res.json().catch(() => ({ error: 'Call join failed' }));
      throw new Error(err?.error || 'Failed to join group call');
    }
    const data = await res.json();
    if (data?.call) {
      useChatStore.getState().updateChat(groupId, { activeCall: data.call });
    }
    return data;
  }

  async ringGroupCallMembers(groupId: string, targetCodes?: string[]): Promise<void> {
    const myCode = this.getMyCode();
    await gatewayManager.fetch(`/groups/${encodeURIComponent(groupId)}/call/ring`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ userCode: myCode, targetCodes }),
    }).catch(() => {});
  }

  async leaveGroupCall(groupId: string): Promise<void> {
    const myCode = this.getMyCode();
    const res = await gatewayManager.fetch(`/groups/${encodeURIComponent(groupId)}/call/leave`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ userCode: myCode }),
    }).catch(() => null);
    if (res && res.ok) {
      const data = await res.json().catch(() => ({}));
      useChatStore.getState().updateChat(groupId, { activeCall: data?.active ? data.call : null });
    }
  }

  async endGroupCall(groupId: string): Promise<void> {
    const myCode = this.getMyCode();
    await gatewayManager.fetch(`/groups/${encodeURIComponent(groupId)}/call/end`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ userCode: myCode }),
    }).catch(() => {});
    useChatStore.getState().updateChat(groupId, { activeCall: null });
  }

  async handleRealtimeEvent(data: any): Promise<void> {
    if (!data || !data.type) return;
    const myCode = this.getMyCode();
    const store = useChatStore.getState();

    if (data.type === 'group-created' && data.group) {
      this.syncGroupDtoToStore(data.group);
      await this.distributeOwnSenderKey(data.group.id, { forceRotate: false }).catch(() => {});
      await this.syncGroupMessagesAndKeys(data.group.id).catch(() => {});
      return;
    }

    if (data.type === 'group-updated' && data.group) {
      this.syncGroupDtoToStore(data.group);
      return;
    }

    if (data.type === 'group-members-changed' && data.group) {
      this.syncGroupDtoToStore(data.group);
      this.keysCache.delete(data.group.id);
      if (data.rotateKeys) {
        this.distributedEpochs.delete(data.group.id);
        await this.distributeOwnSenderKey(data.group.id, { forceRotate: true }).catch(() => {});
      } else {
        this.distributedEpochs.delete(data.group.id);
        await this.distributeOwnSenderKey(data.group.id, { forceRotate: false }).catch(() => {});
      }
      return;
    }

    if ((data.type === 'group-kicked' || data.type === 'group-deleted') && data.groupId) {
      await signalSenderKeyManager.clearGroup(data.groupId, myCode).catch(() => {});
      this.distributedEpochs.delete(data.groupId);
      this.keysCache.delete(data.groupId);
      this.pendingNotifyIds.delete(data.groupId);
      store.deleteChat(data.groupId);
      return;
    }

    if (data.type === 'group-request-sender-key' && data.groupId) {
      if (data.requesterCode === myCode) return;
      if (data.targetSenderCode && data.targetSenderCode !== myCode) return;
      const throttleKey = `${data.groupId}:${data.requesterCode || 'all'}`;
      const lastSent = this.keyResendThrottle.get(throttleKey) || 0;
      if (Date.now() - lastSent < 2000) return;
      this.keyResendThrottle.set(throttleKey, Date.now());
      this.distributedEpochs.delete(data.groupId);
      this.keysCache.delete(data.groupId);
      await this.distributeOwnSenderKey(data.groupId, { forceRotate: false }).catch(() => {});
      this.emitGroupRealtime(data.groupId, {
        type: 'group-sender-key-available',
        groupId: data.groupId,
        senderCode: myCode,
      });
      return;
    }

    if (data.type === 'group-sender-key-available' && data.groupId) {
      if (data.senderCode === myCode) return;
      await this.pullAndProcessSenderKeys(data.groupId).catch(() => {});
      await this.syncGroupMessagesAndKeys(data.groupId).catch(() => {});
      return;
    }

    if ((data.type === 'group-message' || data.type === 'group-message-notify') && data.groupId && data.message) {
      const msgRow = data.message;
      if (msgRow.senderCode === myCode) {
        if (!this.realtimeSentIds.has(msgRow.id)) {
          store.updateMessageStatus(data.groupId, msgRow.id, 'sent');
        }
        return;
      }

      const dedupKey = msgRow.id ? `${data.groupId}:${msgRow.id}` : '';
      if (dedupKey && this.inflightRealtimeMsgs.has(dedupKey)) {
        await this.inflightRealtimeMsgs.get(dedupKey);
        return;
      }

      const processTask = (async () => {
        const currentExisting = (useChatStore.getState().messagesByChatId[data.groupId] || []).find((m) => m.id === msgRow.id);
        if (currentExisting && !this.isUnreadableMessage(currentExisting)) {
          return;
        }

        if (!useChatStore.getState().chats.some((c) => c.id === data.groupId)) {
          await this.refreshGroup(data.groupId).catch(() => {});
        }
        const decrypted = await this.decryptGroupMessageRow(data.groupId, msgRow, true);
        if (!decrypted) return;

        if (decrypted.isWaitingForKey) {
          if (decrypted.id) {
            let set = this.pendingNotifyIds.get(data.groupId);
            if (!set) {
              set = new Set();
              this.pendingNotifyIds.set(data.groupId, set);
            }
            set.add(decrypted.id);
          }
          if (msgRow.senderCode) {
            const reqKey = `${data.groupId}:${msgRow.senderCode}`;
            const lastReq = this.keyRequestThrottle.get(reqKey) || 0;
            if (Date.now() - lastReq > 2000) {
              this.keyRequestThrottle.set(reqKey, Date.now());
              this.emitGroupRealtime(data.groupId, {
                type: 'group-request-sender-key',
                groupId: data.groupId,
                targetSenderCode: msgRow.senderCode,
                requesterCode: myCode,
              });
            }
          }
          this.scheduleKeyRetrySync(data.groupId);
        } else if (decrypted.id) {
          this.pendingNotifyIds.get(data.groupId)?.delete(decrypted.id);
        }

        const existingMsg = (useChatStore.getState().messagesByChatId[data.groupId] || []).find((m) => m.id === decrypted.id);
        if (!existingMsg || (this.isUnreadableMessage(existingMsg) && !decrypted.isWaitingForKey)) {
          useChatStore.getState().addMessage(data.groupId, decrypted);
        }

        const currentStore = useChatStore.getState();
        const targetGroup = currentStore.chats.find((c) => c.id === data.groupId);
        const isFocused = typeof document !== 'undefined' && document.hasFocus() && document.visibilityState === 'visible';
        const isViewingGroup = currentStore.activeChatId === data.groupId && isFocused;
        const myAuth = useAuthStore.getState();

        if (decrypted.id) {
          if (isViewingGroup) {
            this.emitGroupRealtime(data.groupId, {
              type: 'group-read',
              groupId: data.groupId,
              messageIds: [decrypted.id],
              readerCode: myCode,
              readerNickname: myAuth.nickname || myCode,
              readerAvatarUrl: myAuth.avatarUrl || null,
              readAt: Date.now(),
            });
            this.queueMarkMessagesRead(data.groupId, [decrypted.id]);
          } else {
            this.emitGroupRealtime(data.groupId, {
              type: 'group-delivered',
              groupId: data.groupId,
              messageIds: [decrypted.id],
              recipientCode: myCode,
              deliveredAt: Date.now(),
            });
          }
        }

        if (!decrypted.isWaitingForKey && !isViewingGroup && targetGroup) {
          const isMention = this.isMentionedInMessage(data.groupId, decrypted);
          if (isMention) {
            useChatStore.getState().incrementChatMention(data.groupId);
          }
          const isPinned = decrypted.systemType === 'pin';
          const senderTitle = decrypted.sender || targetGroup.name;
          const previewBody = decrypted.text || (decrypted.mediaType ? `[${decrypted.mediaType}]` : i18n.t('chat.newMessage', 'New message'));
          showNotification(
            `${targetGroup.name} · ${senderTitle}`,
            previewBody,
            data.groupId,
            targetGroup.avatarUrl || decrypted.senderAvatarUrl || null,
            { isMention, isPinned }
          );
        }
      })();

      if (dedupKey) {
        this.inflightRealtimeMsgs.set(dedupKey, processTask);
        try {
          await processTask;
        } finally {
          this.inflightRealtimeMsgs.delete(dedupKey);
        }
      } else {
        await processTask;
      }
      return;
    }

    if (data.type === 'group-delivered' && data.groupId && Array.isArray(data.messageIds)) {
      if (data.recipientCode === myCode) return;
      for (const mid of data.messageIds) {
        store.updateMessageStatus(data.groupId, mid, 'delivered');
      }
      return;
    }

    if (data.type === 'group-message-edited' && data.groupId && data.messageId) {
      if (data.senderCode === myCode) return;
      const msgRow = {
        id: data.messageId,
        senderCode: data.senderCode,
        ciphertext: data.ciphertext,
        keyId: data.keyId,
        iteration: data.iteration,
        editedAt: data.editedAt || Date.now(),
      };
      const dec = await this.decryptGroupMessageRow(data.groupId, msgRow, true);
      if (dec) {
        store.editMessage(data.groupId, data.messageId, dec.text);
      }
      return;
    }

    if (data.type === 'group-message-deleted' && data.groupId && Array.isArray(data.messageIds)) {
      if (data.messageIds.length === 1) {
        store.deleteMessage(data.groupId, data.messageIds[0], true);
      } else {
        store.deleteMessages(data.groupId, data.messageIds);
      }
      return;
    }

    if (data.type === 'group-message-pinned' && data.groupId) {
      if (data.pinned && data.messageId) {
        const msg = (store.messagesByChatId[data.groupId] || []).find((m) => m.id === data.messageId);
        store.updateChat(data.groupId, {
          pinnedMessage: msg
            ? { id: msg.id, messageId: msg.id, sender: msg.sender, text: msg.text || (msg.mediaType ? `[${msg.mediaType}]` : ''), time: msg.time }
            : null,
        });
      } else {
        store.updateChat(data.groupId, { pinnedMessage: null });
      }
      return;
    }

    if (data.type === 'group-read' && data.groupId && Array.isArray(data.messageIds) && data.readerCode) {
      if (data.readerCode === myCode) return;
      store.applyGroupReadReceipts(data.groupId, data.messageIds, {
        userId: data.readerCode,
        userCode: data.readerCode,
        nickname: data.readerNickname || data.readerCode,
        avatarUrl: data.readerAvatarUrl || null,
        readAt: data.readAt || Date.now(),
      });
      return;
    }

    if ((data.type === 'group-call-started' || data.type === 'group-call-updated') && data.groupId && data.call) {
      store.updateChat(data.groupId, { activeCall: data.call });
      return;
    }

    if (data.type === 'group-call-ended' && data.groupId) {
      store.updateChat(data.groupId, { activeCall: null });
      return;
    }

    if (data.type === 'group-call-ring' && data.groupId && data.call) {
      if (data.callerCode === myCode) return;
      store.updateChat(data.groupId, { activeCall: data.call });
      const targetGroup = store.chats.find((c) => c.id === data.groupId);
      const groupTitle = data.groupTitle || targetGroup?.name || i18n.t('group.groupLabel', 'Group');
      const callerName = data.callerName || data.callerCode;
      if (!targetGroup?.muted) {
        showNotification(
          groupTitle,
          i18n.t('group.callPushStarted', { name: callerName, defaultValue: `${callerName} started a call` }),
          data.groupId,
          data.groupAvatar || targetGroup?.avatarUrl || data.callerAvatar || null
        );
      }
      this.emitRing({
        groupId: data.groupId,
        groupTitle,
        groupAvatar: data.groupAvatar || targetGroup?.avatarUrl || null,
        call: data.call,
        callerCode: data.callerCode,
        callerName,
        callerAvatar: data.callerAvatar || null,
        timestamp: Date.now(),
      });
    }
  }
}

export const groupService = new GroupService();
