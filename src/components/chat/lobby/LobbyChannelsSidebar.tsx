import React, { useState, useEffect, useCallback, useMemo, useRef } from 'react';
import { useTranslation } from 'react-i18next';
import {
  Hash,
  Plus,
  Trash2,
  PhoneOff,
  ChevronDown,
  Search,
} from 'lucide-react';
import { lobbyService, type LobbyChannel, type LobbyMember } from '../../../services/lobbyService';
import { supabaseService } from '../../../services/supabaseService';
import { sqliteStorage } from '../../../services/sqliteStorage';
import { useCallStore } from '../../../store/useCallStore';
import { useAuthStore } from '../../../store/useAuthStore';
import { useChatStore } from '../../../store/useChatStore';
import { generateKeyPair, generateChatId, getDirectChatId } from '../../../lib/crypto';
import { Avatar } from '../../common/Avatar';
import { UserDockPanel } from '../../layout/sidebar/UserDockPanel';
import { CreateLobbyChannelModal } from './CreateLobbyChannelModal';

export type { LobbyChannel };

export interface LobbyChannelsSidebarProps {
  lobbyId: string;
  lobbyName: string;
  isOwnerOrAdmin: boolean;
  activeChannelId: string | null;
  onSelectChannel: (channel: LobbyChannel) => void;
  onOpenVoiceCall: (channel: LobbyChannel) => void;
  isVoiceActive?: boolean;
  onDisconnectVoice?: () => void;
  onProfileClick?: () => void;
  onOpenProfile?: () => void;
  onOpenSettings?: () => void;
}

const formatDuration = (totalSeconds: number) => {
  const mins = Math.floor(totalSeconds / 60);
  const secs = totalSeconds % 60;
  return `${mins.toString().padStart(2, '0')}:${secs.toString().padStart(2, '0')}`;
};

export const LobbyChannelsSidebar: React.FC<LobbyChannelsSidebarProps> = ({
  lobbyId,
  lobbyName,
  isOwnerOrAdmin,
  activeChannelId,
  onSelectChannel,
  isVoiceActive = false,
  onDisconnectVoice,
  onProfileClick,
  onOpenProfile,
  onOpenSettings,
}) => {
  const { t } = useTranslation();
  const storeMyCode = useChatStore((s) => s.myCode);
  const callDuration = useCallStore((s) => s.duration);
  const activeChatObj = useChatStore((s) => s.chats.find((c) => c.id === lobbyId));
  const usersById = useChatStore((s) => s.usersById);
  const allChats = useChatStore((s) => s.chats);
  const [channels, setChannels] = useState<LobbyChannel[]>([]);
  const [members, setMembers] = useState<LobbyMember[]>([]);
  const [isModalOpen, setIsModalOpen] = useState(false);
  const [deletingId, setDeletingId] = useState<string | null>(null);
  const [memberSearch, setMemberSearch] = useState('');
  const onSelectChannelRef = useRef(onSelectChannel);
  onSelectChannelRef.current = onSelectChannel;

  const loadMembers = useCallback(async () => {
    try {
      const list = await lobbyService.getLobbyMembers(lobbyId);
      setMembers(list);
      sqliteStorage.setJson(`orbita_lobby_members_${lobbyId}`, list).catch(() => {});
      const validMembers = list.map((m) => ({
        userId: m.userCode || m.id,
        userCode: m.userCode,
        nickname: m.nickname,
        role: m.role,
        lastSeen: m.lastSeen || Date.now(),
        avatarUrl: m.avatarUrl || null,
      }));

      const existingChat = useChatStore.getState().chats.find((c) => c.id === lobbyId);
      const existingMembers = existingChat?.members || [];
      const hasMembersChanged =
        existingMembers.length !== validMembers.length ||
        validMembers.some((vm, idx) => {
          const em = existingMembers[idx] as any;
          return !em || em.userId !== vm.userId || em.userCode !== vm.userCode || em.nickname !== vm.nickname || em.avatarUrl !== vm.avatarUrl || em.role !== vm.role;
        });

      if (hasMembersChanged) {
        useChatStore.getState().updateChat(lobbyId, {
          members: validMembers,
          membersCount: validMembers.length,
        });
      }

      const currentMyCode = useChatStore.getState().myCode;
      const currentMyUid = useAuthStore.getState().userId;
      const myIds = [currentMyCode, currentMyUid].filter(Boolean);
      const isOwner = list.some((m) => myIds.includes(m.userCode) && m.role === 'owner') || activeChatObj?.creatorCode === currentMyCode;
      if (!isOwner && list.length > 0 && !list.some((m) => myIds.includes(m.userCode) || (m.id && myIds.includes(m.id)))) {
        useChatStore.getState().deleteChat(lobbyId);
      }

      list.forEach((m) => {
        const code = m.userCode || m.id;
        if (code) {
          if (m.nickname || m.avatarUrl) {
            useChatStore.getState().setUserProfile(code, {
              nickname: m.nickname,
              avatarUrl: m.avatarUrl,
            });
            const targetDirectChat = useChatStore.getState().chats.find(
              (c: any) =>
                c.type === 'private' &&
                c.id !== 'notes' &&
                (c.peerCode === code || c.originalPeerCode === code || c.userId === code)
            );
            if (targetDirectChat && m.nickname && targetDirectChat.name !== m.nickname) {
              useChatStore.getState().updateChat(targetDirectChat.id, {
                name: m.nickname,
                avatarUrl: m.avatarUrl || targetDirectChat.avatarUrl,
              });
            }
          }
          const existingProfile = useChatStore.getState().usersById[code];
          if ((!m.avatarUrl || !m.nickname) && (!existingProfile?.avatarUrl || !existingProfile?.nickname) && code.length >= 6) {
            supabaseService.lookupPublicProfile(code).then((p) => {
              if (p?.avatar_url || p?.nickname) {
                useChatStore.getState().setUserProfile(code, {
                  nickname: p.nickname,
                  avatarUrl: p.avatar_url,
                });
              }
            }).catch(() => {});
          }
        }
      });
    } catch (e) {
      console.error('Failed to load lobby members:', e);
    }
  }, [lobbyId, activeChatObj?.creatorCode]);

  const handleMemberClick = useCallback((m: LobbyMember) => {
    const currentMyCode = useChatStore.getState().myCode;
    const currentMyUid = useAuthStore.getState().userId;
    const myIds = [currentMyCode, currentMyUid].filter(Boolean);
    if (myIds.includes(m.userCode) || (m.id && myIds.includes(m.id))) {
      return;
    }
    const chatStore = useChatStore.getState();
    const currentChats = chatStore.chats;
    const targetCode = m.userCode || m.id;
    if (!targetCode) return;

    const directChatId = currentMyCode ? getDirectChatId(currentMyCode, targetCode) : null;
    const existing = currentChats.find((c) =>
      c.type === 'private' &&
      c.id !== 'notes' &&
      (c.id === directChatId || c.peerCode === targetCode || c.originalPeerCode === targetCode || (c as any).userId === targetCode)
    );

    if (existing) {
      chatStore.setActiveChat(existing.id);
    } else {
      const myKeys = generateKeyPair();
      const newChatId = directChatId || generateChatId();
      chatStore.addChat({
        id: newChatId,
        type: 'private',
        name: m.nickname || targetCode,
        lastMsg: '',
        online: true,
        isChatInitiator: true,
        sharedSecret: myKeys.privateKey,
        avatarUrl: m.avatarUrl || undefined,
        peerCode: targetCode,
        unreadCount: 0,
      });
      chatStore.setActiveChat(newChatId);
    }
  }, []);

  const handleKickMember = useCallback(async (e: React.MouseEvent, m: LobbyMember) => {
    e.stopPropagation();
    if (window.confirm(`${t('groupSettings.kick', 'Исключить')} ${m.nickname}?`)) {
      try {
        await lobbyService.leaveLobby(lobbyId, m.userCode || '', m.id);
        const remaining = members.filter((mem) => mem.userCode !== m.userCode && mem.id !== m.id);
        setMembers(remaining);
        useChatStore.getState().updateChat(lobbyId, {
          members: remaining.map((rem) => ({
            userId: rem.userCode || rem.id,
            userCode: rem.userCode,
            nickname: rem.nickname,
            role: rem.role,
            lastSeen: rem.lastSeen || Date.now(),
            avatarUrl: rem.avatarUrl || null,
          })),
          membersCount: remaining.length,
        });
      } catch (err) {
        console.error('Failed to kick lobby member:', err);
      }
    }
  }, [lobbyId, members, t]);

  useEffect(() => {
    sqliteStorage.getJson<LobbyMember[]>(`orbita_lobby_members_${lobbyId}`, []).then((cached) => {
      if (Array.isArray(cached) && cached.length > 0) {
        setMembers((prev) => (prev.length === 0 ? cached : prev));
      }
    }).catch(() => {});
    sqliteStorage.getJson<LobbyChannel[]>(`orbita_lobby_channels_${lobbyId}`, []).then((cached) => {
      if (Array.isArray(cached) && cached.length > 0) {
        setChannels((prev) => (prev.length === 0 ? cached : prev));
        if (!useChatStore.getState().activeChannelId) {
          const firstText = cached.find((c) => c.type === 'text') || cached[0];
          onSelectChannelRef.current({ ...firstText, name: firstText.name === 'основной' ? 'Основной чат' : firstText.name });
        }
      }
    }).catch(() => {});
  }, [lobbyId]);

  useEffect(() => {
    loadMembers();
    const unsub = lobbyService.subscribeToLobby(
      lobbyId,
      () => {},
      () => {
        loadMembers();
      }
    );
    return () => {
      unsub();
    };
  }, [loadMembers, lobbyId]);

  const loadChannels = useCallback(async () => {
    try {
      const list = await lobbyService.getLobbyChannels(lobbyId);
      const textOnly = list.filter((c) => c.type === 'text');
      const finalList = textOnly.length > 0 ? textOnly : list;
      setChannels(finalList);
      sqliteStorage.setJson(`orbita_lobby_channels_${lobbyId}`, finalList).catch(() => {});
      if (!useChatStore.getState().activeChannelId && finalList.length > 0) {
        const firstText = finalList.find((c) => c.type === 'text') || finalList[0];
        onSelectChannelRef.current({ ...firstText, name: firstText.name === 'основной' ? 'Основной чат' : firstText.name });
      }
    } catch (e) {
      console.error('Failed to load lobby channels:', e);
    }
  }, [lobbyId]);

  useEffect(() => {
    loadChannels();
    const unsub = lobbyService.subscribeToLobbyChannels(lobbyId, () => {
      loadChannels();
    });
    return () => {
      unsub();
    };
  }, [loadChannels, lobbyId]);

  const handleDeleteChannel = async (e: React.MouseEvent, channelId: string) => {
    e.stopPropagation();
    if (channels.length <= 1) return;
    setDeletingId(channelId);
    try {
      await lobbyService.deleteLobbyChannel(channelId);
      const remaining = channels.filter((c) => c.id !== channelId);
      setChannels(remaining);
      sqliteStorage.setJson(`orbita_lobby_channels_${lobbyId}`, remaining).catch(() => {});
      sqliteStorage.remove(`orbita_reactions_${lobbyId}:${channelId}`).catch(() => {});
      if (typeof window !== 'undefined' && (window as any).orbita?.storageDeleteMessages) {
        (window as any).orbita.storageDeleteMessages(`${lobbyId}:${channelId}`).catch(() => {});
      }
      useChatStore.setState((s) => {
        const { [`${lobbyId}:${channelId}`]: _, ...rest } = s.messagesByChatId;
        return { messagesByChatId: rest };
      });
      if (activeChannelId === channelId && remaining.length > 0) {
        onSelectChannel(remaining[0]);
      }
    } finally {
      setDeletingId(null);
    }
  };

  const textChannels = channels.filter((c) => c.type === 'text');

  const filteredMembers = useMemo(() => {
    const q = memberSearch.trim().toLowerCase();
    if (!q) return members;
    return members.filter((m) => m.nickname.toLowerCase().includes(q));
  }, [members, memberSearch]);

  const totalMembersCount = members.length || activeChatObj?.membersCount || 1;
  const onlineMembersCount = Math.max(1, Math.min(totalMembersCount, (activeChatObj as any)?.onlineCount || totalMembersCount));

  return (
    <aside
      aria-label={t('lobby.channels_sidebar', 'Каналы лобби')}
      className="w-full flex-1 min-w-0 h-full flex flex-col select-none"
      style={{
        backgroundColor: 'transparent',
      }}
    >
      <button
        type="button"
        onClick={onProfileClick}
        aria-label={lobbyName}
        className="w-full px-4 py-2.5 min-h-[52px] flex items-center justify-between border-b border-white/5 hover:bg-white/5 transition-colors cursor-pointer border-none outline-none text-left shrink-0"
        style={{
          boxShadow: '0 1px 2px rgba(0,0,0,0.2)',
          backgroundColor: 'transparent',
        }}
      >
        <div className="flex flex-col min-w-0 pr-2">
          <span className="font-bold text-[15px] text-white truncate">
            {lobbyName}
          </span>
          <span className="text-[11.5px] text-[#949ba4] font-medium truncate mt-0.5">
            {onlineMembersCount} {t('lobby.online_count', 'в сети')}, {totalMembersCount} {t('lobby.members_count', 'участников')}
          </span>
        </div>
        <ChevronDown size={18} className="text-[#949ba4] shrink-0" />
      </button>

      <div className="flex-1 overflow-y-auto no-scrollbar px-2 py-3 flex flex-col gap-4">
        <div className="flex flex-col gap-0.5">
          <div className="px-2 py-1 flex items-center justify-between group">
            <span className="text-[12px] font-bold text-[#949ba4]">
              {t('lobby.text_channels_title', 'Текстовые каналы')}
            </span>
            {isOwnerOrAdmin && (
              <button
                type="button"
                onClick={() => setIsModalOpen(true)}
                aria-label={t('lobby.add_channel', 'Добавить раздел')}
                className="w-5 h-5 flex items-center justify-center text-[#949ba4] hover:text-white transition-colors cursor-pointer border-none bg-transparent outline-none"
              >
                <Plus size={15} />
              </button>
            )}
          </div>

          {textChannels.map((ch) => {
            const isActive = activeChannelId === ch.id;
            const displayName = ch.name === 'основной' ? 'Основной чат' : ch.name;
            return (
              <div
                key={ch.id}
                onClick={() => onSelectChannel({ ...ch, name: displayName })}
                className="rp group relative flex items-center justify-between px-2.5 py-1.5 rounded-md cursor-pointer transition-colors"
                style={{
                  backgroundColor: isActive ? 'var(--surface-active, rgba(255,255,255,0.12))' : 'transparent',
                  color: isActive ? 'var(--text-main, #ffffff)' : 'var(--text-dim, #949ba4)',
                }}
                onMouseEnter={(e) => {
                  if (!isActive) {
                    e.currentTarget.style.backgroundColor = 'var(--surface-hover, rgba(255,255,255,0.08))';
                    e.currentTarget.style.color = 'var(--text-main, #dbdee1)';
                  }
                }}
                onMouseLeave={(e) => {
                  if (!isActive) {
                    e.currentTarget.style.backgroundColor = 'transparent';
                    e.currentTarget.style.color = 'var(--text-dim, #949ba4)';
                  }
                }}
              >
                <div className="flex items-center gap-2 min-w-0">
                  <Hash size={18} className="shrink-0 text-[#80848e]" />
                  <span className="text-[13.5px] font-medium truncate">
                    {displayName}
                  </span>
                </div>

                {isOwnerOrAdmin && textChannels.length > 1 && (
                  <button
                    type="button"
                    disabled={deletingId === ch.id}
                    onClick={(e) => handleDeleteChannel(e, ch.id)}
                    aria-label={t('common.delete', 'Удалить')}
                    className="opacity-0 group-hover:opacity-100 hover:text-red-400 transition-opacity text-[#949ba4] cursor-pointer border-none bg-transparent outline-none p-1"
                  >
                    <Trash2 size={13} />
                  </button>
                )}
              </div>
            );
          })}
        </div>

        <div className="flex flex-col gap-1 mt-1 pt-2 border-t border-white/5">
          <div className="px-2 py-1 flex items-center justify-between">
            <span className="text-[12px] font-bold text-[#949ba4]">
              {t('lobby.members_list_title', 'Список участников')}
            </span>
          </div>

          <div className="relative w-full px-1 my-1">
            <div className="relative w-full">
              <input
                type="text"
                value={memberSearch}
                onChange={(e) => setMemberSearch(e.target.value)}
                placeholder={t('lobby.search_short', 'Поиск')}
                className="w-full pl-8 pr-3 py-1.5 rounded-lg text-[12.5px] font-medium border-none outline-none"
                style={{
                  backgroundColor: 'var(--surface-container, #111214)',
                  color: 'var(--text-main, #ffffff)',
                }}
              />
              <Search size={14} className="absolute left-2.5 top-2.5 text-[#949ba4] pointer-events-none" />
            </div>
          </div>

          <div className="flex flex-col gap-0.5">
            {filteredMembers.map((m) => {
              const isOwner = m.role === 'owner';
              const isAdmin = m.role === 'admin';
              const isSelf = m.userCode === storeMyCode || (m.id && m.id === storeMyCode);
              const canKick = isOwnerOrAdmin && !isOwner && !isSelf;

              const candidateCodes = [m.userCode, m.id].filter(Boolean) as string[];
              const userObj = Object.values(usersById || {}).find(
                (u: any) =>
                  candidateCodes.some((c) => u.id === c || (u as any).userId === c || (u as any).userCode === c || (u as any).user_code === c) ||
                  (m.nickname && u.nickname && u.nickname.toLowerCase() === m.nickname.toLowerCase())
              );
              const directChat = allChats.find(
                (c: any) =>
                  c.type === 'private' &&
                  c.id !== 'notes' &&
                  ((c.peerCode && candidateCodes.includes(c.peerCode)) ||
                    (c.originalPeerCode && candidateCodes.includes(c.originalPeerCode)) ||
                    (c.userId && candidateCodes.includes(c.userId)) ||
                    (m.nickname && c.name && c.name.toLowerCase() === m.nickname.toLowerCase()))
              );

              const effectiveAvatar = isSelf
                ? (useAuthStore.getState().avatarUrl || m.avatarUrl || undefined)
                : (m.avatarUrl || userObj?.avatarUrl || directChat?.avatarUrl || undefined);

              const effectiveNickname = isSelf
                ? (useAuthStore.getState().nickname || m.nickname)
                : (m.nickname || userObj?.nickname || (directChat?.name && directChat.name !== directChat.peerCode ? directChat.name : undefined) || m.userCode);

              return (
                <div
                  key={m.id || m.userCode}
                  onClick={() => handleMemberClick(m)}
                  className="group relative flex items-center gap-2 px-2.5 py-1.5 rounded-md hover:bg-white/10 active:scale-[0.99] transition-all cursor-pointer"
                >
                  <div className="relative shrink-0">
                    <Avatar
                      src={effectiveAvatar}
                      alt={effectiveNickname}
                      className="w-[24px] h-[24px] rounded-full"
                    />
                  </div>
                  <span className="text-[13px] font-medium text-white/90 truncate flex-1">
                    {effectiveNickname}
                  </span>
                  {isOwner && (
                    <span
                      className="text-[10px] font-semibold px-2 py-0.5 rounded-full shrink-0"
                      style={{
                        backgroundColor: 'var(--accent-color, #7C3AED)',
                        color: '#ffffff',
                      }}
                    >
                      {t('lobby.role_owner', 'Владелец')}
                    </span>
                  )}
                  {isAdmin && (
                    <span
                      className="text-[10px] font-semibold px-2 py-0.5 rounded-full shrink-0"
                      style={{
                        backgroundColor: '#4a4d57',
                        color: '#ffffff',
                      }}
                    >
                      {t('lobby.role_admin', 'Админ')}
                    </span>
                  )}
                  {canKick && (
                    <button
                      type="button"
                      onClick={(e) => handleKickMember(e, m)}
                      aria-label={t('groupSettings.kick', 'Исключить')}
                      className="opacity-0 group-hover:opacity-100 hover:text-red-400 transition-opacity text-[#949ba4] cursor-pointer border-none bg-transparent outline-none p-1 shrink-0"
                    >
                      <Trash2 size={13} />
                    </button>
                  )}
                </div>
              );
            })}
          </div>
        </div>
      </div>

      {isVoiceActive && (
        <div
          className="px-3 py-2 flex items-center justify-between shrink-0 border-t border-white/5"
          style={{ backgroundColor: 'transparent' }}
        >
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="w-2.5 h-2.5 rounded-full bg-emerald-500 animate-pulse shrink-0" />
            <div className="flex flex-col min-w-0">
              <span className="text-[12px] font-bold text-emerald-400 leading-tight">
                {t('lobby.voice_connected', 'Голос подключен')}
              </span>
              <span className="text-[11px] text-[#949ba4] font-mono leading-tight">
                {formatDuration(callDuration)}
              </span>
            </div>
          </div>

          <button
            type="button"
            onClick={onDisconnectVoice}
            aria-label={t('lobby.disconnect_voice', 'Отключиться')}
            className="w-8 h-8 rounded-lg flex items-center justify-center text-red-400 hover:text-white hover:bg-red-500/20 transition-colors border-none outline-none cursor-pointer"
          >
            <PhoneOff size={16} />
          </button>
        </div>
      )}

      <div className="shrink-0 p-1.5">
        <UserDockPanel onOpenProfile={onOpenProfile} onOpenSettings={onOpenSettings} />
      </div>

      <CreateLobbyChannelModal
        isOpen={isModalOpen}
        onClose={() => setIsModalOpen(false)}
        lobbyId={lobbyId}
        lobbyName={lobbyName}
        initialType="text"
        onChannelCreated={(newCh) => {
          setChannels((prev) => [...prev, newCh]);
          if (newCh.type === 'text') {
            onSelectChannel(newCh);
          }
        }}
      />
    </aside>
  );
};
