import React, { useState, useMemo, useRef } from 'react';
import { useTranslation } from 'react-i18next';
import {
  Camera,
  Check,
  Copy,
  Edit3,
  Link2,
  LogOut,
  Phone,
  RefreshCw,
  Shield,
  ShieldOff,
  Trash2,
  UserMinus,
  UserPlus,
  X,
} from 'lucide-react';
import { Avatar } from '../common/Avatar';
import { PillToggle } from '../common/PillToggle';
import { AvatarCropperModal } from '../settings/AvatarCropperModal';
import { useChatStore, type Chat, type GroupMember } from '../../store/useChatStore';
import { useAuthStore, getInitialNumericId } from '../../store/useAuthStore';
import { groupService } from '../../services/groupService';
import { useToastStore } from '../../store/useToastStore';
import { writeClipboardTextSafe } from '../../utils/clipboardToast';
import { generateKeyPair, getDirectChatId } from '../../lib/crypto';
import {
  MAX_AVATAR_BANNER_SIZE,
  buildMediaPublicId,
  compressAvatarDataUrl,
  isStaticImageDataUrl,
} from '../../utils/staticImageValidation';

interface GroupInfoPanelProps {
  chat: Chat;
  onStartCall: (callType?: 'audio' | 'video') => void;
  onCloseProfile?: () => void;
}

export const GroupInfoPanel: React.FC<GroupInfoPanelProps> = ({ chat, onStartCall, onCloseProfile }) => {
  const { t } = useTranslation();
  const chats = useChatStore((s) => s.chats);
  const myCode = useChatStore((s) => s.myCode) || useAuthStore.getState().numericId || useAuthStore.getState().userId;
  const toggleChatMuted = useChatStore((s) => s.toggleChatMuted);
  const setActiveProfileChatId = useChatStore((s) => s.setActiveProfileChatId);

  const members: GroupMember[] = chat.members || [];
  const myMember = members.find((m) => m.userCode === myCode);
  const myRole = myMember?.role || (chat.creatorCode === myCode ? 'owner' : 'member');
  const canManage = myRole === 'owner' || myRole === 'admin';
  const isOwner = myRole === 'owner';
  const permissions = chat.permissions || {
    canSendMessages: true,
    canSendMedia: true,
    canPinMessages: false,
    canInviteUsers: true,
  };
  const canInvite = canManage || permissions.canInviteUsers;

  const togglePermission = (key: keyof typeof permissions) => {
    if (!canManage) return;
    const next = { ...permissions, [key]: !permissions[key] };
    void groupService.updateGroupInfo(chat.id, { permissions: next }).catch((err: any) => {
      useToastStore.getState().showToast(err?.message || t('common.error', 'Ошибка'), 'text');
    });
  };

  const [isEditing, setIsEditing] = useState(false);
  const [editTitle, setEditTitle] = useState(chat.name);
  const [editDesc, setEditDesc] = useState(chat.description || '');
  const [showAddPicker, setShowAddPicker] = useState(false);
  const [isUpdatingRole, setIsUpdatingRole] = useState<string | null>(null);
  const [isConfirmDelete, setIsConfirmDelete] = useState(false);
  const [cropperSrc, setCropperSrc] = useState<string | null>(null);
  const [isCropperOpen, setIsCropperOpen] = useState(false);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const addableContacts = useMemo(() => {
    const existingSet = new Set(members.map((m) => m.userCode));
    return chats.filter((c) => {
      if (c.type !== 'private' || c.id === 'notes' || c.isDeletedAccount || c.name === '__ORBITA_DELETED__') return false;
      const code = c.peerCode || c.originalPeerCode || (c.id && /^\d{8}$/.test(c.id) ? c.id : '');
      return Boolean(code && !existingSet.has(code));
    });
  }, [chats, members]);

  const handleSaveEdit = () => {
    const cleanTitle = editTitle.trim();
    if (!cleanTitle) return;
    setIsEditing(false);
    useToastStore.getState().showToast(t('common.saved', 'Сохранено'), 'text');
    void groupService.updateGroupInfo(chat.id, {
      title: cleanTitle,
      description: editDesc.trim(),
    }).catch((err: any) => {
      useToastStore.getState().showToast(err?.message || t('common.error', 'Ошибка'), 'text');
    });
  };

  const openCropperWithDataUrl = (dataUrl: string) => {
    if (!isStaticImageDataUrl(dataUrl)) {
      useToastStore.getState().showToast(t('settings.static_images_only', 'Поддерживаются только изображения'), 'text');
      return;
    }
    setCropperSrc(dataUrl);
    setIsCropperOpen(true);
  };

  const handleSaveCroppedAvatar = async (croppedDataUrl: string) => {
    if (!window.orbita?.writeTempFile || !window.orbita?.uploadMedia) return;
    try {
      const prepared = await compressAvatarDataUrl(croppedDataUrl);
      const tempPath = await window.orbita.writeTempFile(prepared.base64, prepared.ext);
      if (!tempPath) return;
      const res = await window.orbita.uploadMedia(tempPath, buildMediaPublicId('avatar', `grp_${Date.now()}`));
      window.orbita.deleteTempFile?.(tempPath);
      if (res?.success && res.secure_url) {
        await groupService.updateGroupInfo(chat.id, { avatarUrl: res.secure_url });
      }
    } catch {
      useToastStore.getState().showToast(t('group.avatarUploadError', 'Не удалось загрузить фото'), 'text');
    }
  };

  const handleChangeAvatar = async () => {
    if (!canManage) return;
    if (window.orbita?.pickFile && window.orbita?.readFileAsDataURL) {
      try {
        const picked = await window.orbita.pickFile(['png', 'jpg', 'jpeg', 'webp']);
        const filePath = Array.isArray(picked) ? picked[0] : picked;
        if (!filePath) return;
        const sizeBytes = await window.orbita.getFileSize?.(filePath);
        if (typeof sizeBytes === 'number' && sizeBytes > MAX_AVATAR_BANNER_SIZE) {
          useToastStore.getState().showToast(t('settings.file_too_large_3mb'), 'text');
          return;
        }
        const dataUrl = await window.orbita.readFileAsDataURL(filePath);
        if (dataUrl) {
          openCropperWithDataUrl(dataUrl);
        }
      } catch {
        useToastStore.getState().showToast(t('group.avatarUploadError', 'Не удалось загрузить фото'), 'text');
      }
      return;
    }
    fileInputRef.current?.click();
  };

  const handleCopyInvite = () => {
    if (!chat.inviteCode) return;
    const link = `https://orbita.chat/join/${chat.inviteCode}`;
    writeClipboardTextSafe(link);
    useToastStore.getState().showToast(t('group.inviteCopied', 'Ссылка скопирована'), 'text');
  };

  const handleResetInvite = async () => {
    const code = await groupService.resetInviteLink(chat.id);
    if (code) {
      useToastStore.getState().showToast(t('group.inviteResetSuccess', 'Ссылка обновлена'), 'text');
    }
  };

  const handleLeave = () => {
    void groupService.leaveGroup(chat.id);
    onCloseProfile?.();
  };

  const handleDeleteGroup = () => {
    onCloseProfile?.();
    void groupService.deleteGroup(chat.id).catch((err: any) => {
      useToastStore.getState().showToast(err?.message || t('common.error', 'Ошибка'), 'text');
    });
  };

  const handleToggleRole = async (m: GroupMember) => {
    if (!isOwner || m.role === 'owner' || isUpdatingRole) return;
    setIsUpdatingRole(m.userCode);
    try {
      await groupService.changeMemberRole(chat.id, m.userCode, m.role === 'admin' ? 'member' : 'admin');
    } finally {
      setIsUpdatingRole(null);
    }
  };

  const handleKick = async (m: GroupMember) => {
    if (!canManage || m.role === 'owner' || isUpdatingRole) return;
    setIsUpdatingRole(m.userCode);
    try {
      await groupService.removeMember(chat.id, m.userCode);
    } catch (err: any) {
      useToastStore.getState().showToast(err?.message || t('common.error', 'Ошибка'), 'text');
    } finally {
      setIsUpdatingRole(null);
    }
  };

  const handleOpenMemberChat = (m: GroupMember) => {
    if (!m.userCode || m.userCode === myCode) return;
    const direct = chats.find((c) => c.type === 'private' && (c.peerCode === m.userCode || c.originalPeerCode === m.userCode || c.id === m.userCode));
    if (direct) {
      setActiveProfileChatId(direct.id);
      return;
    }
    const myKeys = generateKeyPair();
    const newChatId = myCode ? getDirectChatId(myCode, m.userCode) : m.userCode;
    useChatStore.getState().addChat({
      id: newChatId,
      type: 'private',
      name: m.nickname || m.userCode,
      lastMsg: '',
      online: Boolean(m.isOnline),
      isChatInitiator: true,
      sharedSecret: myKeys.privateKey,
      avatarUrl: m.avatarUrl || undefined,
      username: m.username || undefined,
      numericId: getInitialNumericId(m.userCode),
      peerCode: m.userCode,
      originalPeerCode: m.userCode,
    });
    setActiveProfileChatId(newChatId);
  };

  return (
    <div className="w-full flex flex-col gap-3 px-2.5 pb-4 box-border">
      <input
        ref={fileInputRef}
        type="file"
        accept="image/png,image/jpeg,image/webp"
        className="hidden"
        onChange={(e) => {
          const f = e.target.files?.[0];
          e.target.value = '';
          if (!f) return;
          if (f.size > MAX_AVATAR_BANNER_SIZE) {
            useToastStore.getState().showToast(t('settings.file_too_large_3mb'), 'text');
            return;
          }
          const reader = new FileReader();
          reader.onload = () => {
            if (typeof reader.result === 'string') {
              openCropperWithDataUrl(reader.result);
            }
          };
          reader.readAsDataURL(f);
        }}
      />
      <AvatarCropperModal
        isOpen={isCropperOpen}
        imageSrc={cropperSrc}
        onClose={() => {
          setIsCropperOpen(false);
          setCropperSrc(null);
        }}
        onSave={(cropped) => {
          void handleSaveCroppedAvatar(cropped);
        }}
      />

      <div className="flex items-center justify-center gap-2">
        <button
          type="button"
          onClick={() => onStartCall(chat.activeCall?.callType || 'audio')}
          aria-label={chat.activeCall ? t('group.joinCall', 'Присоединиться к звонку') : t('call.call', 'Позвонить')}
          className="flex flex-col items-center justify-center gap-1 px-4 py-2.5 rounded-[14px] border-none cursor-pointer transition-opacity hover:opacity-90 min-w-[74px]"
          style={{
            backgroundColor: 'var(--surface-container-soft, rgba(255,255,255,0.07))',
            color: 'var(--text-main)',
          }}
        >
          <Phone size={18} style={{ color: 'var(--accent-text, var(--accent-color))' }} />
          <span className="text-[11.5px] font-medium">{t('call.call', 'Звонок')}</span>
        </button>

        {canInvite && (
          <button
            type="button"
            onClick={() => setShowAddPicker((v) => !v)}
            aria-label={t('group.addMembers', 'Добавить')}
            className="flex flex-col items-center justify-center gap-1 px-4 py-2.5 rounded-[14px] border-none cursor-pointer transition-opacity hover:opacity-90 min-w-[74px]"
            style={{
              backgroundColor: 'var(--surface-container-soft, rgba(255,255,255,0.07))',
              color: 'var(--text-main)',
            }}
          >
            <UserPlus size={18} style={{ color: 'var(--accent-text, var(--accent-color))' }} />
            <span className="text-[11.5px] font-medium">{t('group.addShort', 'Добавить')}</span>
          </button>
        )}

        {canManage && (
          <button
            type="button"
            onClick={() => {
              setEditTitle(chat.name);
              setEditDesc(chat.description || '');
              setIsEditing((v) => !v);
            }}
            aria-label={t('common.edit', 'Изменить')}
            className="flex flex-col items-center justify-center gap-1 px-4 py-2.5 rounded-[14px] border-none cursor-pointer transition-opacity hover:opacity-90 min-w-[74px]"
            style={{
              backgroundColor: 'var(--surface-container-soft, rgba(255,255,255,0.07))',
              color: 'var(--text-main)',
            }}
          >
            <Edit3 size={18} style={{ color: 'var(--accent-text, var(--accent-color))' }} />
            <span className="text-[11.5px] font-medium">{t('common.edit', 'Изменить')}</span>
          </button>
        )}
      </div>

      {isEditing && canManage && (
        <div
          className="p-3.5 rounded-[18px] flex flex-col gap-2.5"
          style={{ backgroundColor: 'var(--surface-container-soft, rgba(255,255,255,0.07))' }}
        >
          <div className="flex items-center gap-2.5">
            <button
              type="button"
              onClick={handleChangeAvatar}
              aria-label={t('group.uploadPhoto', 'Изменить фото')}
              className="w-10 h-10 rounded-full flex items-center justify-center border-none cursor-pointer shrink-0"
              style={{
                backgroundColor: 'color-mix(in srgb, var(--accent-color) 22%, transparent)',
                color: 'var(--accent-color)',
              }}
            >
              <Camera size={18} />
            </button>
            <input
              type="text"
              value={editTitle}
              onChange={(e) => setEditTitle(e.target.value)}
              placeholder={t('group.groupNamePlaceholder', 'Название группы')}
              className="flex-1 px-3 py-2 rounded-[10px] border-none outline-none text-[14px] text-[var(--text-main)]"
              style={{ backgroundColor: 'var(--surface-container-strong, rgba(255,255,255,0.08))' }}
            />
          </div>
          <textarea
            value={editDesc}
            onChange={(e) => setEditDesc(e.target.value)}
            placeholder={t('group.descriptionPlaceholder', 'Описание (необязательно)')}
            rows={2}
            className="w-full px-3 py-2 rounded-[10px] border-none outline-none text-[13px] text-[var(--text-main)] resize-none"
            style={{ backgroundColor: 'var(--surface-container-strong, rgba(255,255,255,0.08))' }}
          />
          <div className="flex justify-end gap-2">
            <button
              type="button"
              onClick={() => setIsEditing(false)}
              aria-label={t('common.cancel', 'Отмена')}
              className="px-3.5 py-1.5 rounded-full border-none bg-transparent text-[12.5px] text-[var(--text-dim)] cursor-pointer"
            >
              {t('common.cancel', 'Отмена')}
            </button>
            <button
              type="button"
              disabled={!editTitle.trim()}
              onClick={handleSaveEdit}
              aria-label={t('common.save', 'Сохранить')}
              className="px-4 py-1.5 rounded-full border-none text-[12.5px] font-semibold cursor-pointer"
              style={{ backgroundColor: 'var(--accent-color)', color: 'var(--accent-on-color, #ffffff)' }}
            >
              {t('common.save', 'Сохранить')}
            </button>
          </div>
        </div>
      )}

      {showAddPicker && (
        <div
          className="p-3 rounded-[18px] flex flex-col gap-2"
          style={{ backgroundColor: 'var(--surface-container-soft, rgba(255,255,255,0.07))' }}
        >
          <div className="flex items-center justify-between px-1">
            <span className="text-[13px] font-semibold text-[var(--text-main)]">
              {t('group.addMembers', 'Добавить участников')}
            </span>
            <button
              type="button"
              onClick={() => setShowAddPicker(false)}
              aria-label={t('common.close', 'Закрыть')}
              className="tg-btn-icon w-6 h-6"
            >
              <X size={14} />
            </button>
          </div>
          {addableContacts.length === 0 ? (
            <div className="text-[12.5px] text-[var(--text-dim)] px-1 py-2">
              {t('group.allContactsAdded', 'Все ваши контакты уже в группе')}
            </div>
          ) : (
            <div className="max-h-[180px] overflow-y-auto flex flex-col gap-1 custom-scrollbar">
              {addableContacts.map((c) => {
                const code = c.peerCode || c.originalPeerCode || c.id;
                return (
                  <button
                    key={c.id}
                    type="button"
                    onClick={async () => {
                      await groupService.addMembers(chat.id, [code]);
                    }}
                    aria-label={c.name}
                    className="flex items-center gap-2.5 px-2.5 py-1.5 rounded-[10px] border-none bg-transparent text-left cursor-pointer hover:bg-[var(--surface-container-strong,rgba(255,255,255,0.08))]"
                  >
                    <Avatar src={c.avatarUrl} alt={c.name} className="w-8 h-8 rounded-full shrink-0" />
                    <span className="flex-1 text-[13.5px] font-medium text-[var(--text-main)] truncate">{c.name}</span>
                    <Check size={15} style={{ color: 'var(--accent-color)' }} />
                  </button>
                );
              })}
            </div>
          )}
        </div>
      )}

      <div
        className="rounded-[18px] overflow-hidden flex flex-col"
        style={{ backgroundColor: 'var(--surface-container-soft, rgba(0, 0, 0, 0.22))' }}
      >
        {chat.description && (
          <div className="px-4 py-3 border-b" style={{ borderColor: 'var(--surface-border, rgba(255,255,255,0.06))' }}>
            <div className="text-[13.5px] text-[var(--text-main)] break-words select-text">{chat.description}</div>
            <div className="text-[12px] text-[var(--text-dim)] mt-0.5">{t('profile.bio', 'Описание')}</div>
          </div>
        )}

        {chat.inviteCode && (
          <div className="px-4 py-3 flex items-center justify-between gap-2 border-b" style={{ borderColor: 'var(--surface-border, rgba(255,255,255,0.06))' }}>
            <div className="flex items-center gap-3 min-w-0 flex-1">
              <Link2 size={18} className="text-[var(--accent-color)] shrink-0" />
              <div className="min-w-0 flex-1">
                <div className="text-[13.5px] text-[var(--text-main)] truncate font-mono">
                  orbita.chat/join/{chat.inviteCode}
                </div>
                <div className="text-[12px] text-[var(--text-dim)]">{t('group.inviteLinkLabel', 'Пригласительная ссылка')}</div>
              </div>
            </div>
            <div className="flex items-center gap-1 shrink-0">
              <button
                type="button"
                onClick={handleCopyInvite}
                aria-label={t('common.copy', 'Копировать')}
                className="tg-btn-icon w-8 h-8"
              >
                <Copy size={15} />
              </button>
              {canManage && (
                <button
                  type="button"
                  onClick={handleResetInvite}
                  aria-label={t('group.resetInvite', 'Сбросить ссылку')}
                  className="tg-btn-icon w-8 h-8"
                >
                  <RefreshCw size={15} />
                </button>
              )}
            </div>
          </div>
        )}

        <div className="px-4 py-3 flex items-center justify-between">
          <span className="text-[14px] font-medium text-[var(--text-main)]">
            {t('profile.notifications', 'Уведомления')}
          </span>
          <PillToggle
            checked={!chat.muted}
            onChange={() => toggleChatMuted(chat.id)}
          />
        </div>
      </div>

      {canManage && (
        <div
          className="rounded-[18px] overflow-hidden flex flex-col"
          style={{ backgroundColor: 'var(--surface-container-soft, rgba(0, 0, 0, 0.22))' }}
        >
          <div className="px-4 py-2.5 text-[12.5px] font-semibold uppercase tracking-wide text-[var(--text-dim)]">
            {t('group.permissionsHeader', 'Разрешения участников')}
          </div>
          <div className="px-4 py-2.5 flex items-center justify-between border-t" style={{ borderColor: 'var(--surface-border, rgba(255,255,255,0.06))' }}>
            <span className="text-[13.5px] text-[var(--text-main)]">{t('group.permSendMessages', 'Отправка сообщений')}</span>
            <PillToggle checked={permissions.canSendMessages} onChange={() => togglePermission('canSendMessages')} />
          </div>
          <div className="px-4 py-2.5 flex items-center justify-between border-t" style={{ borderColor: 'var(--surface-border, rgba(255,255,255,0.06))' }}>
            <span className="text-[13.5px] text-[var(--text-main)]">{t('group.permSendMedia', 'Отправка медиафайлов')}</span>
            <PillToggle checked={permissions.canSendMedia} onChange={() => togglePermission('canSendMedia')} />
          </div>
          <div className="px-4 py-2.5 flex items-center justify-between border-t" style={{ borderColor: 'var(--surface-border, rgba(255,255,255,0.06))' }}>
            <span className="text-[13.5px] text-[var(--text-main)]">{t('group.permPinMessages', 'Закрепление сообщений')}</span>
            <PillToggle checked={permissions.canPinMessages} onChange={() => togglePermission('canPinMessages')} />
          </div>
          <div className="px-4 py-2.5 flex items-center justify-between border-t" style={{ borderColor: 'var(--surface-border, rgba(255,255,255,0.06))' }}>
            <span className="text-[13.5px] text-[var(--text-main)]">{t('group.permInviteUsers', 'Добавление участников')}</span>
            <PillToggle checked={permissions.canInviteUsers} onChange={() => togglePermission('canInviteUsers')} />
          </div>
        </div>
      )}

      <div
        className="rounded-[18px] overflow-hidden flex flex-col"
        style={{ backgroundColor: 'var(--surface-container-soft, rgba(0, 0, 0, 0.22))' }}
      >
        <div className="px-4 py-2.5 text-[12.5px] font-semibold uppercase tracking-wide text-[var(--text-dim)]">
          {t('group.membersHeader', { count: members.length, defaultValue: `Участники · ${members.length}` })}
        </div>
        {members.map((m) => {
          const isMe = m.userCode === myCode;
          const roleLabel = m.role === 'owner'
            ? t('group.roleOwner', 'владелец')
            : m.role === 'admin'
            ? t('group.roleAdmin', 'админ')
            : null;
          return (
            <div
              key={m.userCode}
              onClick={() => handleOpenMemberChat(m)}
              className="px-4 py-2.5 flex items-center gap-3 transition-colors hover:bg-[var(--surface-container-strong,rgba(255,255,255,0.05))]"
              style={{ cursor: isMe ? 'default' : 'pointer' }}
            >
              <Avatar src={m.avatarUrl} alt={m.nickname || m.userCode} className="w-9 h-9 rounded-full shrink-0" />
              <div className="flex-1 min-w-0">
                <div className="flex items-center gap-1.5 min-w-0">
                  <span className="text-[14px] font-medium text-[var(--text-main)] truncate">
                    {m.nickname || m.userCode}
                  </span>
                  {isMe && (
                    <span className="text-[11px] text-[var(--text-dim)]">({t('common.you', 'вы')})</span>
                  )}
                </div>
                <div className="text-[12px]" style={{ color: m.isOnline ? 'var(--accent-text, var(--accent-color))' : 'var(--text-dim)' }}>
                  {m.isOnline ? t('userStatus.online', 'в сети') : (m.username ? `@${m.username}` : m.userCode)}
                </div>
              </div>
              {roleLabel && (
                <span
                  className="text-[11.5px] font-medium px-2 py-0.5 rounded-full shrink-0"
                  style={{
                    backgroundColor: 'color-mix(in srgb, var(--accent-color) 16%, transparent)',
                    color: 'var(--accent-text, var(--accent-color))',
                  }}
                >
                  {roleLabel}
                </span>
              )}
              {!isMe && m.role !== 'owner' && (isOwner || (canManage && m.role !== 'admin')) && (
                <div className="flex items-center gap-0.5 shrink-0" onClick={(e) => e.stopPropagation()}>
                  {isOwner && (
                    <button
                      type="button"
                      onClick={() => handleToggleRole(m)}
                      aria-label={m.role === 'admin' ? t('group.removeAdmin', 'Снять админа') : t('group.makeAdmin', 'Назначить админом')}
                      className="tg-btn-icon w-7 h-7"
                    >
                      {m.role === 'admin' ? <ShieldOff size={14} /> : <Shield size={14} />}
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => handleKick(m)}
                    aria-label={t('group.kickMember', 'Исключить')}
                    className="tg-btn-icon w-7 h-7 text-[#ff595a]"
                  >
                    <UserMinus size={14} />
                  </button>
                </div>
              )}
            </div>
          );
        })}
      </div>

      <div className="flex flex-col gap-2 pt-1">
        <button
          type="button"
          onClick={handleLeave}
          aria-label={t('group.leaveGroup', 'Выйти из группы')}
          className="w-full py-2.5 px-4 rounded-[14px] border-none flex items-center justify-center gap-2 text-[14px] font-medium cursor-pointer transition-opacity hover:opacity-85"
          style={{
            backgroundColor: 'var(--surface-container-soft, rgba(255,255,255,0.07))',
            color: '#ff595a',
          }}
        >
          <LogOut size={16} />
          <span>{t('group.leaveGroup', 'Выйти из группы')}</span>
        </button>

        {isOwner && (
          <button
            type="button"
            onClick={() => {
              if (isConfirmDelete) {
                handleDeleteGroup();
              } else {
                setIsConfirmDelete(true);
              }
            }}
            aria-label={t('group.deleteGroup', 'Удалить группу')}
            className="w-full py-2.5 px-4 rounded-[14px] border-none flex items-center justify-center gap-2 text-[14px] font-semibold cursor-pointer transition-opacity hover:opacity-90"
            style={{
              backgroundColor: 'rgba(255, 89, 90, 0.14)',
              color: '#ff595a',
            }}
          >
            <Trash2 size={16} />
            <span>
              {isConfirmDelete
                ? t('group.confirmDeleteGroup', 'Нажмите ещё раз для удаления')
                : t('group.deleteGroup', 'Удалить группу')}
            </span>
          </button>
        )}
      </div>
    </div>
  );
};
