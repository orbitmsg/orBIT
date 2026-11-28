import React, { useState, useMemo, useRef } from 'react';
import { createPortal } from 'react-dom';
import { motion, AnimatePresence } from 'framer-motion';
import { useTranslation } from 'react-i18next';
import { X, Camera, Check, Search, Users, Link2 } from 'lucide-react';
import { Avatar } from '../common/Avatar';
import { useChatStore, type Chat } from '../../store/useChatStore';
import { groupService } from '../../services/groupService';
import { useToastStore } from '../../store/useToastStore';
import { buildMediaPublicId } from '../../utils/staticImageValidation';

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

  const [step, setStep] = useState<'info' | 'members' | 'join'>('info');
  const [title, setTitle] = useState('');
  const [description, setDescription] = useState('');
  const [avatarUrl, setAvatarUrl] = useState<string | null>(null);
  const [isUploadingAvatar, setIsUploadingAvatar] = useState(false);
  const [search, setSearch] = useState('');
  const [selectedCodes, setSelectedCodes] = useState<string[]>([]);
  const [inviteInput, setInviteInput] = useState('');
  const [isJoining, setIsJoining] = useState(false);
  const [titleFocused, setTitleFocused] = useState(false);
  const [descFocused, setDescFocused] = useState(false);
  const [inviteFocused, setInviteFocused] = useState(false);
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
    setStep('info');
    setTitle('');
    setDescription('');
    setAvatarUrl(null);
    setSearch('');
    setSelectedCodes([]);
    setInviteInput('');
    onClose();
  };

  const handlePickAvatar = async () => {
    if (isUploadingAvatar) return;
    if (window.orbita?.pickFile && window.orbita?.uploadMedia) {
      try {
        const picked = await window.orbita.pickFile(['png', 'jpg', 'jpeg', 'webp']);
        const filePath = Array.isArray(picked) ? picked[0] : picked;
        if (!filePath) return;
        setIsUploadingAvatar(true);
        const publicId = buildMediaPublicId('avatar', `grp_${Date.now()}`);
        const res = await window.orbita.uploadMedia(filePath, publicId);
        if (res?.success && res.secure_url) {
          setAvatarUrl(res.secure_url);
        } else {
          useToastStore.getState().showToast(t('group.avatarUploadError', 'Не удалось загрузить фото'), 'text');
        }
      } catch {
        useToastStore.getState().showToast(t('group.avatarUploadError', 'Не удалось загрузить фото'), 'text');
      } finally {
        setIsUploadingAvatar(false);
      }
      return;
    }
    fileInputRef.current?.click();
  };

  const handleWebFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    e.target.value = '';
    if (!window.orbita?.writeTempFile || !window.orbita?.uploadMedia) return;
    try {
      setIsUploadingAvatar(true);
      const ab = await file.arrayBuffer();
      const tempPath = await window.orbita.writeTempFile(new Uint8Array(ab), file.name);
      if (!tempPath) return;
      const publicId = buildMediaPublicId('avatar', `grp_${Date.now()}`);
      const res = await window.orbita.uploadMedia(tempPath, publicId);
      window.orbita.deleteTempFile?.(tempPath);
      if (res?.success && res.secure_url) {
        setAvatarUrl(res.secure_url);
      }
    } catch {
      useToastStore.getState().showToast(t('group.avatarUploadError', 'Не удалось загрузить фото'), 'text');
    } finally {
      setIsUploadingAvatar(false);
    }
  };

  const handleNextToMembers = () => {
    if (!title.trim()) return;
    setStep('members');
  };

  const handleCreateInstant = () => {
    const cleanTitle = title.trim();
    if (!cleanTitle) return;
    const membersCopy = [...selectedCodes];
    const descCopy = description.trim() || undefined;
    const avatarCopy = avatarUrl;
    handleClose();
    void groupService.createGroup({
      title: cleanTitle,
      description: descCopy,
      avatarUrl: avatarCopy,
      memberCodes: membersCopy,
    }).then((group) => {
      setActiveChat(group.id);
      onCreated?.(group.id);
    });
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

  return createPortal(
    <AnimatePresence>
      <motion.div
        initial={{ opacity: 0 }}
        animate={{ opacity: 1 }}
        exit={{ opacity: 0 }}
        transition={{ duration: 0.14 }}
        onClick={handleClose}
        className="fixed inset-0 z-[1200] flex items-center justify-center p-4"
        style={{ backgroundColor: 'rgba(0, 0, 0, 0.52)', backdropFilter: 'blur(3px)' }}
      >
        <motion.div
          initial={{ opacity: 0, scale: 0.96, y: 8 }}
          animate={{ opacity: 1, scale: 1, y: 0 }}
          exit={{ opacity: 0, scale: 0.96, y: 8 }}
          transition={{ duration: 0.16, ease: [0.16, 1, 0.3, 1] }}
          onClick={(e) => e.stopPropagation()}
          className="w-full max-w-[390px] flex flex-col overflow-hidden select-none"
          style={{
            backgroundColor: 'var(--bg-secondary, #212121)',
            color: 'var(--text-main, #ffffff)',
            borderRadius: '14px',
            boxShadow: '0 16px 48px rgba(0, 0, 0, 0.55)',
            maxHeight: '84vh',
          }}
        >
          <input
            ref={fileInputRef}
            type="file"
            accept="image/png,image/jpeg,image/webp"
            className="hidden"
            onChange={handleWebFileChange}
          />

          {step === 'info' && (
            <div className="px-6 pt-5 pb-4 flex flex-col gap-5">
              <div className="flex items-center gap-4 pt-1">
                <button
                  type="button"
                  onClick={handlePickAvatar}
                  aria-label={t('group.uploadPhoto', 'Загрузить фото группы')}
                  className="relative w-[68px] h-[68px] rounded-full flex items-center justify-center border-none cursor-pointer shrink-0 overflow-hidden transition-transform active:scale-95"
                  style={{
                    backgroundColor: 'var(--accent-color, #5288c1)',
                    color: '#ffffff',
                  }}
                >
                  {avatarUrl ? (
                    <img src={avatarUrl} alt="" className="w-full h-full object-cover" />
                  ) : (
                    <Camera size={26} strokeWidth={2} />
                  )}
                  {isUploadingAvatar && (
                    <div className="absolute inset-0 bg-black/55 flex items-center justify-center text-white text-[11px] font-semibold">
                      ...
                    </div>
                  )}
                </button>

                <div className="flex-1 min-w-0 flex flex-col">
                  <span
                    className="text-[12px] font-medium mb-1 transition-colors"
                    style={{ color: titleFocused ? 'var(--accent-text, var(--accent-color))' : 'var(--text-dim, #8a96a3)' }}
                  >
                    {t('group.groupNamePlaceholder', 'Название группы')}
                  </span>
                  <input
                    type="text"
                    value={title}
                    onChange={(e) => setTitle(e.target.value)}
                    onFocus={() => setTitleFocused(true)}
                    onBlur={() => setTitleFocused(false)}
                    maxLength={128}
                    autoFocus
                    onKeyDown={(e) => {
                      if (e.key === 'Enter' && title.trim()) handleNextToMembers();
                    }}
                    className="w-full pb-1.5 bg-transparent border-0 outline-none text-[15px] text-[var(--text-main)]"
                    style={{
                      borderBottom: `2px solid ${titleFocused ? 'var(--accent-color, #5288c1)' : 'var(--surface-border, rgba(255,255,255,0.16))'}`,
                      transition: 'border-color 0.15s ease',
                    }}
                  />
                </div>
              </div>

              <div className="flex flex-col">
                <span
                  className="text-[12px] font-medium mb-1 transition-colors"
                  style={{ color: descFocused ? 'var(--accent-text, var(--accent-color))' : 'var(--text-dim, #8a96a3)' }}
                >
                  {t('group.descriptionPlaceholder', 'Описание (необязательно)')}
                </span>
                <input
                  type="text"
                  value={description}
                  onChange={(e) => setDescription(e.target.value)}
                  onFocus={() => setDescFocused(true)}
                  onBlur={() => setDescFocused(false)}
                  maxLength={512}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter' && title.trim()) handleNextToMembers();
                  }}
                  className="w-full pb-1.5 bg-transparent border-0 outline-none text-[14px] text-[var(--text-main)]"
                  style={{
                    borderBottom: `1.5px solid ${descFocused ? 'var(--accent-color, #5288c1)' : 'var(--surface-border, rgba(255,255,255,0.14))'}`,
                    transition: 'border-color 0.15s ease',
                  }}
                />
              </div>

              <div className="flex items-center justify-between pt-2">
                <button
                  type="button"
                  onClick={() => setStep('join')}
                  aria-label={t('group.joinByInviteTitle', 'Вступить по ссылке')}
                  className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-[8px] border-none bg-transparent text-[13px] font-medium cursor-pointer transition-colors hover:bg-[var(--surface-container-soft,rgba(255,255,255,0.06))]"
                  style={{ color: 'var(--text-dim, #8a96a3)' }}
                >
                  <Link2 size={15} />
                  <span>{t('group.joinByInviteTitle', 'По ссылке')}</span>
                </button>

                <div className="flex items-center gap-1">
                  <button
                    type="button"
                    onClick={handleClose}
                    aria-label={t('common.cancel', 'Отмена')}
                    className="px-4 py-2 rounded-[8px] border-none bg-transparent text-[14px] font-semibold cursor-pointer transition-colors hover:bg-[var(--surface-container-soft,rgba(255,255,255,0.07))]"
                    style={{ color: 'var(--accent-text, var(--accent-color))' }}
                  >
                    {t('common.cancel', 'Отмена')}
                  </button>
                  <button
                    type="button"
                    disabled={!title.trim() || isUploadingAvatar}
                    onClick={handleNextToMembers}
                    aria-label={t('common.next', 'Далее')}
                    className="px-4 py-2 rounded-[8px] border-none bg-transparent text-[14px] font-semibold cursor-pointer transition-colors hover:bg-[var(--surface-container-soft,rgba(255,255,255,0.07))] disabled:opacity-40 disabled:pointer-events-none"
                    style={{ color: 'var(--accent-text, var(--accent-color))' }}
                  >
                    {t('common.next', 'Далее')}
                  </button>
                </div>
              </div>
            </div>
          )}

          {step === 'members' && (
            <>
              <div className="px-5 pt-4 pb-2.5 flex items-baseline justify-between">
                <div className="flex items-baseline gap-2.5 min-w-0">
                  <h2 className="text-[16px] font-semibold m-0 text-[var(--text-main)]">
                    {t('group.addMembers', 'Добавить участников')}
                  </h2>
                  <span className="text-[13px] font-medium text-[var(--text-dim)] tabular-nums">
                    {selectedCodes.length} / 200
                  </span>
                </div>
                <button
                  type="button"
                  onClick={handleClose}
                  aria-label={t('common.close', 'Закрыть')}
                  className="tg-btn-icon w-7 h-7 shrink-0"
                >
                  <X size={16} />
                </button>
              </div>

              <div
                className="px-4 pb-2.5 border-b flex flex-wrap items-center gap-1.5"
                style={{ borderColor: 'var(--surface-border, rgba(255,255,255,0.08))' }}
              >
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
                <div className="flex items-center gap-2 flex-1 min-w-[140px] px-1 h-8">
                  {selectedCodes.length === 0 && <Search size={15} className="text-[var(--text-dim)] shrink-0" />}
                  <input
                    type="text"
                    value={search}
                    onChange={(e) => setSearch(e.target.value)}
                    autoFocus
                    placeholder={t('common.search', 'Поиск')}
                    className="flex-1 bg-transparent border-none outline-none text-[14px] text-[var(--text-main)] placeholder:text-[var(--text-dim)]"
                  />
                </div>
              </div>

              <div className="flex-1 overflow-y-auto py-1.5 px-2 custom-scrollbar" style={{ minHeight: '260px', maxHeight: '360px' }}>
                {contacts.length === 0 ? (
                  <div className="flex flex-col items-center justify-center py-12 text-center px-6 text-[var(--text-dim)]">
                    <Users size={32} className="opacity-45 mb-2" />
                    <p className="text-[13.5px] m-0">
                      {t('group.noContactsToAdd', 'Нет контактов для добавления. Можно создать группу и пригласить позже.')}
                    </p>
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
                        className="w-full flex items-center gap-3 px-3 py-2 rounded-[10px] border-none bg-transparent text-left cursor-pointer transition-colors hover:bg-[var(--surface-container-soft,rgba(255,255,255,0.06))]"
                      >
                        <div className="relative shrink-0">
                          <Avatar src={c.avatarUrl} alt={c.name} className="w-[42px] h-[42px] rounded-full" />
                          {checked && (
                            <span
                              className="absolute -bottom-0.5 -right-0.5 w-[18px] h-[18px] rounded-full flex items-center justify-center"
                              style={{
                                backgroundColor: 'var(--accent-color, #5288c1)',
                                color: '#ffffff',
                                border: '2px solid var(--bg-secondary, #212121)',
                              }}
                            >
                              <Check size={10} strokeWidth={3} />
                            </span>
                          )}
                        </div>
                        <div className="flex-1 min-w-0">
                          <div className="text-[14px] font-semibold text-[var(--text-main)] truncate">{c.name}</div>
                          <div
                            className="text-[12.5px] truncate"
                            style={{ color: c.online ? 'var(--accent-text, var(--accent-color))' : 'var(--text-dim)' }}
                          >
                            {c.online ? t('userStatus.online', 'в сети') : (c.username ? `@${c.username}` : code)}
                          </div>
                        </div>
                      </button>
                    );
                  })
                )}
              </div>

              <div className="px-4 py-3 border-t flex items-center justify-between" style={{ borderColor: 'var(--surface-border, rgba(255,255,255,0.08))' }}>
                <button
                  type="button"
                  onClick={() => setStep('info')}
                  aria-label={t('common.back', 'Назад')}
                  className="px-4 py-2 rounded-[8px] border-none bg-transparent text-[14px] font-semibold cursor-pointer transition-colors hover:bg-[var(--surface-container-soft,rgba(255,255,255,0.07))]"
                  style={{ color: 'var(--accent-text, var(--accent-color))' }}
                >
                  {t('common.back', 'Назад')}
                </button>
                <button
                  type="button"
                  onClick={handleCreateInstant}
                  aria-label={selectedCodes.length > 0 ? t('group.createButton', 'Создать') : t('common.skip', 'Пропустить')}
                  className="px-4 py-2 rounded-[8px] border-none bg-transparent text-[14px] font-semibold cursor-pointer transition-colors hover:bg-[var(--surface-container-soft,rgba(255,255,255,0.07))]"
                  style={{ color: 'var(--accent-text, var(--accent-color))' }}
                >
                  {selectedCodes.length > 0
                    ? t('group.createButton', 'Создать')
                    : t('common.skip', 'Пропустить')}
                </button>
              </div>
            </>
          )}

          {step === 'join' && (
            <div className="px-6 pt-5 pb-4 flex flex-col gap-4">
              <div className="flex items-center justify-between">
                <h2 className="text-[16px] font-semibold m-0 text-[var(--text-main)]">
                  {t('group.joinByInviteTitle', 'Вступить по ссылке')}
                </h2>
                <button
                  type="button"
                  onClick={handleClose}
                  aria-label={t('common.close', 'Закрыть')}
                  className="tg-btn-icon w-7 h-7"
                >
                  <X size={16} />
                </button>
              </div>
              <p className="text-[13px] text-[var(--text-dim)] m-0">
                {t('group.joinByInviteHint', 'Вставьте код приглашения или ссылку вида orbita.chat/join/...')}
              </p>
              <input
                type="text"
                value={inviteInput}
                onChange={(e) => setInviteInput(e.target.value)}
                onFocus={() => setInviteFocused(true)}
                onBlur={() => setInviteFocused(false)}
                placeholder={t('group.inviteInputPlaceholder', 'Код или ссылка приглашения')}
                autoFocus
                onKeyDown={(e) => {
                  if (e.key === 'Enter' && inviteInput.trim()) handleJoinByCode();
                }}
                className="w-full pb-1.5 bg-transparent border-0 outline-none text-[14.5px] text-[var(--text-main)] placeholder:text-[var(--text-dim)]"
                style={{
                  borderBottom: `2px solid ${inviteFocused ? 'var(--accent-color, #5288c1)' : 'var(--surface-border, rgba(255,255,255,0.16))'}`,
                }}
              />
              <div className="flex items-center justify-end gap-1 pt-2">
                <button
                  type="button"
                  onClick={() => setStep('info')}
                  aria-label={t('common.back', 'Назад')}
                  className="px-4 py-2 rounded-[8px] border-none bg-transparent text-[14px] font-semibold cursor-pointer transition-colors hover:bg-[var(--surface-container-soft,rgba(255,255,255,0.07))]"
                  style={{ color: 'var(--accent-text, var(--accent-color))' }}
                >
                  {t('common.back', 'Назад')}
                </button>
                <button
                  type="button"
                  disabled={!inviteInput.trim() || isJoining}
                  onClick={handleJoinByCode}
                  aria-label={t('group.joinButton', 'Присоединиться')}
                  className="px-4 py-2 rounded-[8px] border-none bg-transparent text-[14px] font-semibold cursor-pointer transition-colors hover:bg-[var(--surface-container-soft,rgba(255,255,255,0.07))] disabled:opacity-40"
                  style={{ color: 'var(--accent-text, var(--accent-color))' }}
                >
                  {isJoining ? t('common.loading', 'Загрузка...') : t('group.joinButton', 'Присоединиться')}
                </button>
              </div>
            </div>
          )}
        </motion.div>
      </motion.div>
    </AnimatePresence>,
    document.body
  );
};
