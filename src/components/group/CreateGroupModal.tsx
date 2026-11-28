import React, { useState, useMemo, useRef } from 'react';
import { useTranslation } from 'react-i18next';
import { ArrowLeft, ArrowRight, Camera, Check, Link2, Search, X } from 'lucide-react';
import { Avatar } from '../common/Avatar';
import { AvatarCropperModal } from '../settings/AvatarCropperModal';
import { useChatStore, type Chat } from '../../store/useChatStore';
import { groupService } from '../../services/groupService';
import { useToastStore } from '../../store/useToastStore';
import {
  MAX_AVATAR_BANNER_SIZE,
  buildMediaPublicId,
  compressAvatarDataUrl,
  isStaticImageDataUrl,
} from '../../utils/staticImageValidation';
import './telegramNewChat.css';

interface CreateGroupModalProps {
  isOpen: boolean;
  onClose: () => void;
  onCreated?: (groupId: string) => void;
}

export const CreateGroupModal: React.FC<CreateGroupModalProps> = ({ isOpen, onClose, onCreated }) => {
  const { t } = useTranslation();
  const chats = useChatStore((s) => s.chats);
  const myCode = useChatStore((s) => s.myCode);
  const setActiveChat = useChatStore((s) => s.setActiveChat);

  const [step, setStep] = useState<'members' | 'info' | 'join'>('members');
  const [selectedCodes, setSelectedCodes] = useState<string[]>([]);
  const [search, setSearch] = useState('');
  const [title, setTitle] = useState('');
  const [description, setDescription] = useState('');
  const [avatarDataUrl, setAvatarDataUrl] = useState<string | null>(null);
  const [cropperSrc, setCropperSrc] = useState<string | null>(null);
  const [isCropperOpen, setIsCropperOpen] = useState(false);
  const [isCreating, setIsCreating] = useState(false);
  const [inviteInput, setInviteInput] = useState('');
  const [isJoining, setIsJoining] = useState(false);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const contacts = useMemo(() => {
    const seen = new Set<string>();
    return chats
      .filter((c): c is Chat & { peerCode: string } => {
        if (c.type !== 'private' || c.id === 'notes' || c.isDeletedAccount || c.name === '__ORBITA_DELETED__') return false;
        const code = c.peerCode || c.originalPeerCode || (c.id && /^\d{8}$/.test(c.id) ? c.id : '');
        if (!code || code === myCode || seen.has(code)) return false;
        seen.add(code);
        return true;
      })
      .filter((c) => {
        if (!search.trim()) return true;
        const q = search.trim().toLowerCase();
        return (
          (c.name || '').toLowerCase().includes(q) ||
          (c.username || '').toLowerCase().includes(q) ||
          (c.peerCode || '').toLowerCase().includes(q)
        );
      });
  }, [chats, myCode, search]);

  const toggleMember = (code: string) => {
    setSelectedCodes((prev) => {
      if (prev.includes(code)) return prev.filter((x) => x !== code);
      if (prev.length >= 200) return prev;
      return [...prev, code];
    });
  };

  const handleClose = () => {
    setStep('members');
    setSelectedCodes([]);
    setSearch('');
    setTitle('');
    setDescription('');
    setAvatarDataUrl(null);
    setCropperSrc(null);
    setIsCropperOpen(false);
    setInviteInput('');
    onClose();
  };

  const openCropperWithDataUrl = (dataUrl: string) => {
    if (!isStaticImageDataUrl(dataUrl)) {
      useToastStore.getState().showToast(t('settings.static_images_only', 'Поддерживаются только изображения'), 'text');
      return;
    }
    setCropperSrc(dataUrl);
    setIsCropperOpen(true);
  };

  const handlePickAvatar = async () => {
    if (isCreating) return;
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

  const handleWebFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    if (file.size > MAX_AVATAR_BANNER_SIZE) {
      useToastStore.getState().showToast(t('settings.file_too_large_3mb'), 'text');
      return;
    }
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === 'string') {
        openCropperWithDataUrl(reader.result);
      }
    };
    reader.readAsDataURL(file);
  };

  const handleCreateGroup = async () => {
    const cleanTitle = title.trim();
    if (!cleanTitle || isCreating) return;
    setIsCreating(true);
    let uploadedAvatarUrl: string | null = null;
    try {
      if (avatarDataUrl && window.orbita?.writeTempFile && window.orbita?.uploadMedia) {
        const prepared = await compressAvatarDataUrl(avatarDataUrl);
        const tempPath = await window.orbita.writeTempFile(prepared.base64, prepared.ext);
        if (tempPath) {
          const publicId = buildMediaPublicId('avatar', `grp_${Date.now()}`);
          const res = await window.orbita.uploadMedia(tempPath, publicId);
          window.orbita.deleteTempFile?.(tempPath);
          if (res?.success && res.secure_url) {
            uploadedAvatarUrl = res.secure_url;
          }
        }
      }
      const membersCopy = [...selectedCodes];
      const descCopy = description.trim() || undefined;
      handleClose();
      const group = await groupService.createGroup({
        title: cleanTitle,
        description: descCopy,
        avatarUrl: uploadedAvatarUrl,
        memberCodes: membersCopy,
      });
      setActiveChat(group.id);
      onCreated?.(group.id);
    } catch {
      useToastStore.getState().showToast(t('group.createError', 'Не удалось создать группу'), 'text');
    } finally {
      setIsCreating(false);
    }
  };

  const handleJoinByCode = async () => {
    const raw = inviteInput.trim();
    if (!raw || isJoining) return;
    const match = raw.match(/(?:join\/|invite=|code=)([a-zA-Z0-9_-]+)/i);
    const code = match?.[1] || raw;
    setIsJoining(true);
    try {
      const group = await groupService.joinGroupByInviteCode(code);
      if (group?.id) {
        setActiveChat(group.id);
        onCreated?.(group.id);
        handleClose();
      }
    } catch (err: any) {
      useToastStore.getState().showToast(err?.message || t('group.invalidInvite', 'Недействительная ссылка'), 'text');
    } finally {
      setIsJoining(false);
    }
  };

  if (!isOpen) return null;

  return (
    <>
      <div className="tg-new-chat">
        <input
          ref={fileInputRef}
          type="file"
          accept="image/png,image/jpeg,image/webp"
          className="hidden"
          onChange={handleWebFileChange}
        />

        {step === 'members' && (
          <>
            <div className="tg-left-header">
              <button
                type="button"
                onClick={handleClose}
                aria-label={t('common.back', 'Назад')}
                className="tg-btn-icon w-10 h-10 shrink-0"
              >
                <ArrowLeft size={20} />
              </button>
              <h3>{t('group.addMembers', 'Добавить участников')}</h3>
              <button
                type="button"
                onClick={() => setStep('join')}
                aria-label={t('group.joinByInviteTitle', 'Вступить по ссылке')}
                className="tg-btn-icon w-9 h-9 shrink-0"
              >
                <Link2 size={18} />
              </button>
            </div>

            <div className="tg-new-chat-inner">
              <div className="tg-picker-search">
                {selectedCodes.map((code) => {
                  const c = chats.find((ch) => (ch.peerCode || ch.originalPeerCode || ch.id) === code);
                  return (
                    <button
                      key={code}
                      type="button"
                      onClick={() => toggleMember(code)}
                      aria-label={c?.name || code}
                      className="flex items-center gap-1.5 pl-0.5 pr-2 py-0.5 rounded-full text-[12.5px] font-medium border-none cursor-pointer transition-opacity hover:opacity-85"
                      style={{
                        backgroundColor: 'var(--surface-container-strong, rgba(255,255,255,0.1))',
                        color: 'var(--text-main)',
                      }}
                    >
                      <Avatar src={c?.avatarUrl} alt={c?.name || code} className="w-6 h-6 rounded-full" />
                      <span className="max-w-[96px] truncate">{c?.name || code}</span>
                      <X size={12} className="text-[var(--text-dim)]" />
                    </button>
                  );
                })}
                <div className="flex items-center gap-2 flex-1 min-w-[140px] h-9">
                  {selectedCodes.length === 0 && <Search size={16} className="text-[var(--text-dim)] shrink-0" />}
                  <input
                    type="text"
                    value={search}
                    onChange={(e) => setSearch(e.target.value)}
                    placeholder={t('group.addPeoplePlaceholder', 'Кого добавить?')}
                    autoFocus
                    className="flex-1 bg-transparent border-none outline-none text-[14.5px] text-[var(--text-main)] placeholder:text-[var(--text-dim)]"
                  />
                </div>
              </div>

              <div className="tg-picker-list custom-scrollbar">
                {contacts.length === 0 ? (
                  <div className="py-12 px-6 text-center text-[13.5px] text-[var(--text-dim)]">
                    {t('group.noContactsToAdd', 'Нет контактов для добавления. Вы можете перейти дальше и пригласить участников позже.')}
                  </div>
                ) : (
                  contacts.map((c) => {
                    const code = c.peerCode || c.originalPeerCode || c.id;
                    const checked = selectedCodes.includes(code);
                    return (
                      <button
                        key={c.id}
                        type="button"
                        onClick={() => toggleMember(code)}
                        aria-label={c.name}
                        className="tg-peer-row"
                      >
                        <span className={`tg-checkbox-round${checked ? ' checked' : ''}`}>
                          {checked && <Check size={12} strokeWidth={3} />}
                        </span>
                        <Avatar src={c.avatarUrl} alt={c.name} className="w-[44px] h-[44px] rounded-full shrink-0" />
                        <div className="flex-1 min-w-0">
                          <div className="text-[15px] font-medium text-[var(--text-main)] truncate">{c.name}</div>
                          <div
                            className="text-[13px] truncate"
                            style={{ color: c.online ? 'var(--accent-text, var(--accent-color))' : 'var(--text-dim)' }}
                          >
                            {c.online ? t('userStatus.online', 'в сети') : (c.username ? `@${c.username}` : t('userStatus.offline', 'был(а) недавно'))}
                          </div>
                        </div>
                      </button>
                    );
                  })
                )}
              </div>

              <button
                type="button"
                onClick={() => setStep('info')}
                aria-label={t('common.next', 'Далее')}
                className="tg-fab revealed"
              >
                <ArrowRight size={24} />
              </button>
            </div>
          </>
        )}

        {step === 'info' && (
          <>
            <div className="tg-left-header">
              <button
                type="button"
                onClick={() => setStep('members')}
                aria-label={t('common.back', 'Назад')}
                className="tg-btn-icon w-10 h-10 shrink-0"
              >
                <ArrowLeft size={20} />
              </button>
              <h3>{t('group.newGroupTitle', 'Новая группа')}</h3>
            </div>

            <div className="tg-new-chat-inner step-2">
              <div className="tg-avatar-editable">
                <label
                  role="button"
                  tabIndex={0}
                  onClick={handlePickAvatar}
                  onKeyDown={(e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); handlePickAvatar(); } }}
                  aria-label={t('group.uploadPhoto', 'Добавить фото')}
                  className={avatarDataUrl ? 'filled' : undefined}
                >
                  {avatarDataUrl && <img src={avatarDataUrl} draggable={false} alt="" />}
                  <Camera size={44} strokeWidth={1.75} className="tg-camera-icon" />
                </label>
              </div>

              <div className={`tg-input-group${title ? ' touched' : ''}`}>
                <input
                  id="tg-new-group-title"
                  type="text"
                  value={title}
                  onChange={(e) => setTitle(e.target.value.replace(/^\s+/, ''))}
                  maxLength={128}
                  autoFocus
                  onKeyDown={(e) => {
                    if (e.key === 'Enter' && title.trim()) void handleCreateGroup();
                  }}
                />
                <label htmlFor="tg-new-group-title">
                  {t('group.groupNamePlaceholder', 'Название группы')}
                </label>
              </div>

              <div className={`tg-input-group${description ? ' touched' : ''}`}>
                <input
                  id="tg-new-group-about"
                  type="text"
                  value={description}
                  onChange={(e) => setDescription(e.target.value)}
                  maxLength={255}
                />
                <label htmlFor="tg-new-group-about">
                  {t('group.descriptionPlaceholder', 'Описание (необязательно)')}
                </label>
              </div>

              {selectedCodes.length > 0 && (
                <>
                  <h3 className="tg-chat-members-heading">
                    {t('group.membersHeader', { count: selectedCodes.length, defaultValue: `Участники · ${selectedCodes.length}` })}
                  </h3>
                  <div className="tg-chat-members-list custom-scrollbar">
                    {selectedCodes.map((code) => {
                      const c = chats.find((ch) => (ch.peerCode || ch.originalPeerCode || ch.id) === code);
                      return (
                        <div key={code} className="tg-peer-row" style={{ cursor: 'default' }}>
                          <Avatar src={c?.avatarUrl} alt={c?.name || code} className="w-[42px] h-[42px] rounded-full shrink-0" />
                          <div className="flex-1 min-w-0">
                            <div className="text-[14.5px] font-medium text-[var(--text-main)] truncate">{c?.name || code}</div>
                            <div className="text-[12.5px] text-[var(--text-dim)] truncate">
                              {c?.online ? t('userStatus.online', 'в сети') : (c?.username ? `@${c.username}` : t('userStatus.offline', 'был(а) недавно'))}
                            </div>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                </>
              )}

              <button
                type="button"
                disabled={isCreating || title.trim().length === 0}
                onClick={() => void handleCreateGroup()}
                aria-label={t('group.createButton', 'Создать группу')}
                className={`tg-fab${title.trim().length > 0 ? ' revealed' : ''}`}
              >
                {isCreating ? (
                  <span className="w-5 h-5 rounded-full border-2 border-white/30 border-t-white animate-spin" />
                ) : (
                  <ArrowRight size={24} />
                )}
              </button>
            </div>
          </>
        )}

        {step === 'join' && (
          <>
            <div className="tg-left-header">
              <button
                type="button"
                onClick={() => setStep('members')}
                aria-label={t('common.back', 'Назад')}
                className="tg-btn-icon w-10 h-10 shrink-0"
              >
                <ArrowLeft size={20} />
              </button>
              <h3>{t('group.joinByInviteTitle', 'Вступить по ссылке')}</h3>
            </div>

            <div className="tg-new-chat-inner step-2">
              <p className="text-[13.5px] text-[var(--text-dim)] mb-5 mt-1">
                {t('group.joinByInviteHint', 'Вставьте код приглашения или ссылку вида orbita.chat/join/...')}
              </p>
              <div className={`tg-input-group${inviteInput ? ' touched' : ''}`}>
                <input
                  id="tg-join-group-invite"
                  type="text"
                  value={inviteInput}
                  onChange={(e) => setInviteInput(e.target.value)}
                  autoFocus
                  onKeyDown={(e) => {
                    if (e.key === 'Enter' && inviteInput.trim()) void handleJoinByCode();
                  }}
                />
                <label htmlFor="tg-join-group-invite">
                  {t('group.inviteInputPlaceholder', 'Код или ссылка приглашения')}
                </label>
              </div>
              <button
                type="button"
                disabled={isJoining || inviteInput.trim().length === 0}
                onClick={() => void handleJoinByCode()}
                aria-label={t('group.joinButton', 'Присоединиться')}
                className={`tg-fab${inviteInput.trim().length > 0 ? ' revealed' : ''}`}
              >
                {isJoining ? (
                  <span className="w-5 h-5 rounded-full border-2 border-white/30 border-t-white animate-spin" />
                ) : (
                  <ArrowRight size={24} />
                )}
              </button>
            </div>
          </>
        )}
      </div>

      <AvatarCropperModal
        isOpen={isCropperOpen}
        imageSrc={cropperSrc}
        onClose={() => {
          setIsCropperOpen(false);
          setCropperSrc(null);
        }}
        onSave={(cropped) => {
          setAvatarDataUrl(cropped);
        }}
      />
    </>
  );
};
