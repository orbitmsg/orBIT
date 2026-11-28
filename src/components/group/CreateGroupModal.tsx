import React, { useState, useMemo, useRef } from 'react';
import { createPortal } from 'react-dom';
import { motion, AnimatePresence } from 'framer-motion';
import { useTranslation } from 'react-i18next';
import { X, ArrowLeft, ArrowRight, Camera, Check, Search, Users, Link2 } from 'lucide-react';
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

  const [step, setStep] = useState<'members' | 'details' | 'join'>('members');
  const [search, setSearch] = useState('');
  const [selectedCodes, setSelectedCodes] = useState<string[]>([]);
  const [title, setTitle] = useState('');
  const [description, setDescription] = useState('');
  const [avatarUrl, setAvatarUrl] = useState<string | null>(null);
  const [isUploadingAvatar, setIsUploadingAvatar] = useState(false);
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
    setSelectedCodes((prev) => (prev.includes(code) ? prev.filter((x) => x !== code) : [...prev, code]));
  };

  const handleClose = () => {
    setStep('members');
    setSearch('');
    setSelectedCodes([]);
    setTitle('');
    setDescription('');
    setAvatarUrl(null);
    setInviteInput('');
    onClose();
  };

  const handlePickAvatar = async () => {
    if (isUploadingAvatar) return;
    if (window.orbita?.pickFile && window.orbita?.uploadToCloudinary) {
      try {
        const picked = await window.orbita.pickFile(['png', 'jpg', 'jpeg', 'webp']);
        const filePath = Array.isArray(picked) ? picked[0] : picked;
        if (!filePath) return;
        setIsUploadingAvatar(true);
        const publicId = buildMediaPublicId('avatar', `grp_${Date.now()}`);
        const res = await window.orbita.uploadToCloudinary(filePath, publicId);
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
    if (!window.orbita?.writeTempFile || !window.orbita?.uploadToCloudinary) return;
    try {
      setIsUploadingAvatar(true);
      const ab = await file.arrayBuffer();
      const tempPath = await window.orbita.writeTempFile(new Uint8Array(ab), file.name);
      if (!tempPath) return;
      const publicId = buildMediaPublicId('avatar', `grp_${Date.now()}`);
      const res = await window.orbita.uploadToCloudinary(tempPath, publicId);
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

  const handleCreate = async () => {
    const cleanTitle = title.trim();
    if (!cleanTitle || isCreating) return;
    setIsCreating(true);
    try {
      const group = await groupService.createGroup({
        title: cleanTitle,
        description: description.trim() || undefined,
        avatarUrl,
        memberCodes: selectedCodes,
      });
      setActiveChat(group.id);
      onCreated?.(group.id);
      handleClose();
    } catch (err: any) {
      useToastStore.getState().showToast(err?.message || t('group.createError', 'Не удалось создать группу'), 'text');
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

  return createPortal(
    <AnimatePresence>
      <motion.div
        initial={{ opacity: 0 }}
        animate={{ opacity: 1 }}
        exit={{ opacity: 0 }}
        transition={{ duration: 0.16 }}
        onClick={handleClose}
        className="fixed inset-0 z-[1200] flex items-center justify-center p-4"
        style={{ backgroundColor: 'rgba(0, 0, 0, 0.56)', backdropFilter: 'blur(4px)' }}
      >
        <motion.div
          initial={{ opacity: 0, scale: 0.94, y: 12 }}
          animate={{ opacity: 1, scale: 1, y: 0 }}
          exit={{ opacity: 0, scale: 0.94, y: 12 }}
          transition={{ duration: 0.18, ease: [0.16, 1, 0.3, 1] }}
          onClick={(e) => e.stopPropagation()}
          className="w-full max-w-[420px] flex flex-col overflow-hidden select-none"
          style={{
            backgroundColor: 'var(--bg-secondary, #212121)',
            color: 'var(--text-main, #ffffff)',
            borderRadius: '20px',
            boxShadow: '0 20px 56px rgba(0, 0, 0, 0.52)',
            maxHeight: '82vh',
          }}
        >
          <input
            ref={fileInputRef}
            type="file"
            accept="image/png,image/jpeg,image/webp"
            className="hidden"
            onChange={handleWebFileChange}
          />

          <div className="flex items-center justify-between px-4 py-3.5 border-b" style={{ borderColor: 'var(--surface-border, rgba(255,255,255,0.08))' }}>
            <div className="flex items-center gap-2.5 min-w-0">
              {step !== 'members' && (
                <button
                  type="button"
                  onClick={() => setStep('members')}
                  aria-label={t('common.back', 'Назад')}
                  className="tg-btn-icon w-8 h-8"
                >
                  <ArrowLeft size={18} />
                </button>
              )}
              <h2 className="text-[16px] font-semibold truncate m-0">
                {step === 'members'
                  ? t('group.newGroupTitle', 'Новая группа')
                  : step === 'details'
                  ? t('group.groupInfoStep', 'О группе')
                  : t('group.joinByInviteTitle', 'Вступить по ссылке')}
              </h2>
            </div>
            <div className="flex items-center gap-1">
              {step === 'members' && (
                <button
                  type="button"
                  onClick={() => setStep('join')}
                  aria-label={t('group.joinByInviteTitle', 'Вступить по ссылке')}
                  className="tg-btn-icon w-8 h-8"
                >
                  <Link2 size={17} />
                </button>
              )}
              <button
                type="button"
                onClick={handleClose}
                aria-label={t('common.close', 'Закрыть')}
                className="tg-btn-icon w-8 h-8"
              >
                <X size={18} />
              </button>
            </div>
          </div>

          {step === 'members' && (
            <>
              <div className="px-4 pt-3 pb-2">
                <div
                  className="flex items-center gap-2 px-3 h-10 rounded-full"
                  style={{ backgroundColor: 'var(--surface-container-soft, rgba(255,255,255,0.07))' }}
                >
                  <Search size={16} className="text-[var(--text-dim)] shrink-0" />
                  <input
                    type="text"
                    value={search}
                    onChange={(e) => setSearch(e.target.value)}
                    placeholder={t('group.searchMembersPlaceholder', 'Кого пригласить?')}
                    className="flex-1 bg-transparent border-none outline-none text-[14px] text-[var(--text-main)] placeholder:text-[var(--text-dim)]"
                  />
                </div>
                {selectedCodes.length > 0 && (
                  <div className="flex flex-wrap gap-1.5 mt-2.5 max-h-[84px] overflow-y-auto custom-scrollbar">
                    {selectedCodes.map((code) => {
                      const c = chats.find((ch) => (ch.peerCode || ch.originalPeerCode || ch.id) === code);
                      return (
                        <button
                          key={code}
                          type="button"
                          onClick={() => toggleMember(code)}
                          aria-label={c?.name || code}
                          className="flex items-center gap-1.5 pl-1 pr-2.5 py-0.5 rounded-full text-[12.5px] font-medium border-none cursor-pointer transition-opacity hover:opacity-85"
                          style={{
                            backgroundColor: 'color-mix(in srgb, var(--accent-color, #8774e1) 20%, transparent)',
                            color: 'var(--text-main)',
                          }}
                        >
                          <Avatar src={c?.avatarUrl} alt={c?.name || code} className="w-5 h-5 rounded-full" />
                          <span className="max-w-[110px] truncate">{c?.name || code}</span>
                          <X size={12} className="text-[var(--text-dim)]" />
                        </button>
                      );
                    })}
                  </div>
                )}
              </div>

              <div className="flex-1 overflow-y-auto px-2 pb-2 custom-scrollbar" style={{ minHeight: '220px' }}>
                {contacts.length === 0 ? (
                  <div className="flex flex-col items-center justify-center py-12 text-center px-6 text-[var(--text-dim)]">
                    <Users size={34} className="opacity-50 mb-2" />
                    <p className="text-[13.5px]">{t('group.noContactsToAdd', 'Нет контактов для добавления. Можно создать пустую группу и пригласить позже.')}</p>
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
                        className="w-full flex items-center gap-3 px-3 py-2 rounded-[12px] border-none bg-transparent text-left cursor-pointer transition-colors hover:bg-[var(--surface-container-strong,rgba(255,255,255,0.06))]"
                      >
                        <Avatar src={c.avatarUrl} alt={c.name} className="w-10 h-10 rounded-full shrink-0" />
                        <div className="flex-1 min-w-0">
                          <div className="text-[14px] font-semibold text-[var(--text-main)] truncate">{c.name}</div>
                          <div className="text-[12px] text-[var(--text-dim)] truncate">
                            {c.username ? `@${c.username}` : (c.online ? t('userStatus.online', 'в сети') : code)}
                          </div>
                        </div>
                        <div
                          className="w-5 h-5 rounded-full flex items-center justify-center shrink-0 transition-colors"
                          style={{
                            border: checked ? 'none' : '2px solid var(--text-dim, #757575)',
                            backgroundColor: checked ? 'var(--accent-color, #8774e1)' : 'transparent',
                            color: '#ffffff',
                          }}
                        >
                          {checked && <Check size={13} strokeWidth={2.6} />}
                        </div>
                      </button>
                    );
                  })
                )}
              </div>

              <div className="p-3.5 border-t flex items-center justify-between" style={{ borderColor: 'var(--surface-border, rgba(255,255,255,0.08))' }}>
                <span className="text-[13px] text-[var(--text-dim)]">
                  {t('group.selectedCount', { count: selectedCodes.length, defaultValue: `Выбрано: ${selectedCodes.length}` })}
                </span>
                <button
                  type="button"
                  onClick={() => setStep('details')}
                  aria-label={t('common.next', 'Далее')}
                  className="flex items-center gap-2 px-5 py-2 rounded-full border-none font-semibold text-[14px] cursor-pointer transition-transform active:scale-95"
                  style={{
                    backgroundColor: 'var(--accent-color, #8774e1)',
                    color: 'var(--accent-on-color, #ffffff)',
                  }}
                >
                  <span>{t('common.next', 'Далее')}</span>
                  <ArrowRight size={16} />
                </button>
              </div>
            </>
          )}

          {step === 'details' && (
            <div className="p-5 flex flex-col gap-4">
              <div className="flex items-center gap-4">
                <button
                  type="button"
                  onClick={handlePickAvatar}
                  aria-label={t('group.uploadPhoto', 'Загрузить фото группы')}
                  className="relative w-[72px] h-[72px] rounded-full flex items-center justify-center border-none cursor-pointer shrink-0 overflow-hidden transition-transform active:scale-95"
                  style={{
                    backgroundColor: 'color-mix(in srgb, var(--accent-color, #8774e1) 24%, transparent)',
                    color: 'var(--accent-color, #8774e1)',
                  }}
                >
                  {avatarUrl ? (
                    <img src={avatarUrl} alt="" className="w-full h-full object-cover" />
                  ) : (
                    <Camera size={28} />
                  )}
                  {isUploadingAvatar && (
                    <div className="absolute inset-0 bg-black/50 flex items-center justify-center text-white text-[11px] font-semibold">
                      ...
                    </div>
                  )}
                </button>
                <div className="flex-1 min-w-0">
                  <input
                    type="text"
                    value={title}
                    onChange={(e) => setTitle(e.target.value)}
                    placeholder={t('group.groupNamePlaceholder', 'Название группы')}
                    maxLength={128}
                    autoFocus
                    onKeyDown={(e) => {
                      if (e.key === 'Enter' && title.trim()) handleCreate();
                    }}
                    className="w-full px-3.5 py-2.5 rounded-[12px] border-none outline-none text-[15px] font-medium text-[var(--text-main)]"
                    style={{ backgroundColor: 'var(--surface-container-soft, rgba(255,255,255,0.08))' }}
                  />
                </div>
              </div>

              <textarea
                value={description}
                onChange={(e) => setDescription(e.target.value)}
                placeholder={t('group.descriptionPlaceholder', 'Описание (необязательно)')}
                maxLength={512}
                rows={3}
                className="w-full px-3.5 py-2.5 rounded-[12px] border-none outline-none text-[13.5px] text-[var(--text-main)] resize-none"
                style={{ backgroundColor: 'var(--surface-container-soft, rgba(255,255,255,0.08))' }}
              />

              <div className="text-[12.5px] text-[var(--text-dim)] flex items-center gap-2 px-1">
                <Users size={15} />
                <span>{t('group.totalMembersWithYou', { count: selectedCodes.length + 1, defaultValue: `Участников (с вами): ${selectedCodes.length + 1}` })}</span>
              </div>

              <button
                type="button"
                disabled={!title.trim() || isCreating || isUploadingAvatar}
                onClick={handleCreate}
                aria-label={t('group.createButton', 'Создать группу')}
                className="w-full py-2.5 rounded-full border-none font-semibold text-[14.5px] cursor-pointer transition-opacity disabled:opacity-50"
                style={{
                  backgroundColor: 'var(--accent-color, #8774e1)',
                  color: 'var(--accent-on-color, #ffffff)',
                }}
              >
                {isCreating ? t('common.creating', 'Создание...') : t('group.createButton', 'Создать группу')}
              </button>
            </div>
          )}

          {step === 'join' && (
            <div className="p-5 flex flex-col gap-4">
              <p className="text-[13.5px] text-[var(--text-dim)] m-0">
                {t('group.joinByInviteHint', 'Вставьте код приглашения или ссылку вида orbita.chat/join/...')}
              </p>
              <input
                type="text"
                value={inviteInput}
                onChange={(e) => setInviteInput(e.target.value)}
                placeholder={t('group.inviteInputPlaceholder', 'Код или ссылка приглашения')}
                autoFocus
                onKeyDown={(e) => {
                  if (e.key === 'Enter' && inviteInput.trim()) handleJoinByCode();
                }}
                className="w-full px-3.5 py-2.5 rounded-[12px] border-none outline-none text-[14px] text-[var(--text-main)]"
                style={{ backgroundColor: 'var(--surface-container-soft, rgba(255,255,255,0.08))' }}
              />
              <button
                type="button"
                disabled={!inviteInput.trim() || isJoining}
                onClick={handleJoinByCode}
                aria-label={t('group.joinButton', 'Присоединиться')}
                className="w-full py-2.5 rounded-full border-none font-semibold text-[14.5px] cursor-pointer transition-opacity disabled:opacity-50"
                style={{
                  backgroundColor: 'var(--accent-color, #8774e1)',
                  color: 'var(--accent-on-color, #ffffff)',
                }}
              >
                {isJoining ? t('common.loading', 'Загрузка...') : t('group.joinButton', 'Присоединиться')}
              </button>
            </div>
          )}
        </motion.div>
      </motion.div>
    </AnimatePresence>,
    document.body
  );
};
