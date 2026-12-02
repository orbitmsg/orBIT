import React, { useState, useRef, useEffect, useCallback } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import {
  Loader2,
  X,
  Search,
  Copy,
  Check,
} from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { useChatStore } from '../../store/useChatStore';
import { useAuthStore } from '../../store/useAuthStore';
import { extractCodeFromInput, parseOrbitaLink } from '../../utils/inviteLink';
import { useToastStore } from '../../store/useToastStore';
import { aivenRelayService, type UserDirectoryRecord } from '../../services/aivenRelayService';
import { Avatar } from '../common/Avatar';
import { renderPassportCardToPngBlob } from '../../utils/passportCardCanvas';

export type CreateModalType = 'friend';

interface ConnectModalProps {
  type?: CreateModalType;
  onClose: () => void;
  onConnectRequest: (friendCode: string, callback: (success: boolean, error?: string) => void) => void;
}

export const ConnectModal: React.FC<ConnectModalProps> = ({
  onClose,
  onConnectRequest,
}) => {
  const { t } = useTranslation();
  const [inputValue, setInputValue] = useState('');
  const [isFocused, setIsFocused] = useState(false);
  const [isLoading, setIsLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [tempWarning, setTempWarning] = useState<string | null>(null);
  const [liveResults, setLiveResults] = useState<UserDirectoryRecord[]>([]);
  const [copiedContactField, setCopiedContactField] = useState<'username' | 'id' | null>(null);
  const [tilt, setTilt] = useState({ x: 0, y: 0, gx: 50, gy: 50, active: false });
  const tempWarningTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const copyContactTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    const clean = inputValue.replace(/^@+/, '').trim().toLowerCase();
    if (clean.length < 2) {
      setLiveResults([]);
      return;
    }
    let cancelled = false;
    const timer = setTimeout(() => {
      aivenRelayService.searchPublicProfiles(clean, 5).then((results) => {
        if (!cancelled) {
          const myUid = useAuthStore.getState().userId;
          const myC = useChatStore.getState().myCode;
          setLiveResults((results || []).filter((u) => u.user_code !== myC && u.user_code !== myUid));
        }
      }).catch(() => {
        if (!cancelled) setLiveResults([]);
      });
    }, 150);

    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [inputValue]);

  const inputRef = useRef<HTMLInputElement>(null);

  const myUsername = useAuthStore((s) => s.username) || '';
  const myNickname = useAuthStore((s) => s.nickname) || '';
  const myAvatarUrl = useAuthStore((s) => s.avatarUrl);
  const myAvatars = useAuthStore((s) => s.avatars);
  const myUserId = useAuthStore((s) => s.userId);
  const myCode = useChatStore((s) => s.myCode);
  const myAvatar = myAvatarUrl || (Array.isArray(myAvatars) ? myAvatars[0] : null) || null;

  const cleanMyUsername = myUsername.replace(/^@+/, '').trim();
  const displayPassportName = myNickname.trim() || cleanMyUsername || myCode || 'User';

  const handleCardMouseMove = useCallback((e: React.MouseEvent<HTMLDivElement>) => {
    const rect = e.currentTarget.getBoundingClientRect();
    const px = Math.max(0, Math.min(1, (e.clientX - rect.left) / rect.width));
    const py = Math.max(0, Math.min(1, (e.clientY - rect.top) / rect.height));
    const rotateY = (px - 0.5) * 20;
    const rotateX = (0.5 - py) * 16;
    setTilt({
      x: rotateX,
      y: rotateY,
      gx: Math.round(px * 100),
      gy: Math.round(py * 100),
      active: true,
    });
  }, []);

  const handleCardMouseLeave = useCallback(() => {
    setTilt({ x: 0, y: 0, gx: 50, gy: 50, active: false });
  }, []);

  const handleCopyCardImage = useCallback(async () => {
    const accentColor =
      typeof window !== 'undefined'
        ? getComputedStyle(document.documentElement).getPropertyValue('--accent-color').trim()
        : '';
    const blob = await renderPassportCardToPngBlob({
      name: displayPassportName,
      id: myCode || '',
      username: cleanMyUsername,
      avatarUrl: myAvatar,
      accentColor,
    });
    if (!blob) return;
    try {
      await navigator.clipboard.write([new ClipboardItem({ 'image/png': blob })]);
      useToastStore
        .getState()
        .showToast(t('createModal.card_copied', 'Карточка скопирована в буфер обмена!'), 'copy');
    } catch {}
  }, [displayPassportName, myCode, cleanMyUsername, myAvatar, t]);

  const handleCopyContact = useCallback(
    async (value: string, field: 'username' | 'id') => {
      if (!value) return;
      try {
        await navigator.clipboard.writeText(value);
      } catch {}
      setCopiedContactField(field);
      const toastText =
        field === 'id'
          ? t('profile.id_copied_share', 'ID скопирован в буфер обмена. Поделитесь им!')
          : t('profile.username_copied_share', {
              username: value,
              defaultValue: `${value} скопирован в буфер обмена. Поделитесь им!`,
            });
      useToastStore.getState().showToast(toastText, 'copy');
      if (copyContactTimerRef.current) {
        clearTimeout(copyContactTimerRef.current);
      }
      copyContactTimerRef.current = setTimeout(() => {
        setCopiedContactField(null);
        copyContactTimerRef.current = null;
      }, 2000);
    },
    [t]
  );

  const showTempWarning = useCallback((msg: string) => {
    if (tempWarningTimerRef.current) {
      clearTimeout(tempWarningTimerRef.current);
    }
    setTempWarning(msg);
    inputRef.current?.focus();
    tempWarningTimerRef.current = setTimeout(() => {
      setTempWarning(null);
      tempWarningTimerRef.current = null;
    }, 2000);
  }, []);

  useEffect(() => {
    return () => {
      if (tempWarningTimerRef.current) {
        clearTimeout(tempWarningTimerRef.current);
      }
      if (copyContactTimerRef.current) {
        clearTimeout(copyContactTimerRef.current);
      }
    };
  }, []);

  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        onClose();
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [onClose]);

  const handleSubmit = useCallback(async () => {
    if (isLoading) return;
    const trimmed = inputValue.trim();

    if (!trimmed) {
      showTempWarning(t('createModal.specify_friend_id', 'Укажите ID вашего друга'));
      return;
    }

    const parsed = parseOrbitaLink(trimmed);
    const cleanInput = (parsed && (parsed.kind === 'user' || parsed.kind === 'slug'))
      ? parsed.identifier
      : extractCodeFromInput(trimmed).trim();
    const rawClean = cleanInput.replace(/^@+/, '').trim();
    if (!rawClean) {
      showTempWarning(t('createModal.invalid_content', 'Неверное содержимое'));
      return;
    }

    if (
      (myCode && rawClean.toUpperCase() === myCode.toUpperCase()) ||
      (myUserId && rawClean.toUpperCase() === myUserId.toUpperCase())
    ) {
      showTempWarning(t('discord.cannotAddSelf', 'Нельзя добавить самого себя'));
      return;
    }

    setIsLoading(true);
    setError(null);

    if (/^\d{8}$/.test(rawClean)) {
      onConnectRequest(rawClean, (ok, msg) => {
        setIsLoading(false);
        if (ok) {
          onClose();
        } else {
          showTempWarning(msg || t('createModal.invalid_content', 'Неверное содержимое'));
        }
      });
        return;
      }

      try {
        const found = await aivenRelayService.lookupProfileByUsername(rawClean);
        if (found && found.user_code) {
          onConnectRequest(found.user_code, (ok, msg) => {
            setIsLoading(false);
            if (ok) {
              onClose();
            } else {
              showTempWarning(msg || t('createModal.invalid_content', 'Неверное содержимое'));
            }
          });
          return;
        }

        const searchMatches = await aivenRelayService.searchPublicProfiles(rawClean, 1);
        if (searchMatches && searchMatches.length > 0 && searchMatches[0].user_code) {
          onConnectRequest(searchMatches[0].user_code, (ok, msg) => {
            setIsLoading(false);
            if (ok) {
              onClose();
            } else {
              showTempWarning(msg || t('createModal.invalid_content', 'Неверное содержимое'));
            }
          });
          return;
        }

        onConnectRequest(rawClean, (ok, msg) => {
          setIsLoading(false);
          if (ok) {
            onClose();
          } else {
            showTempWarning(msg || t('createModal.user_not_found', 'Пользователь не найден'));
          }
        });
      } catch {
        setIsLoading(false);
        showTempWarning(t('createModal.user_not_found', 'Пользователь не найден'));
      }
  }, [inputValue, isLoading, onConnectRequest, myCode, myUserId, onClose, t, showTempWarning]);

  const label = t('createModal.friend_id', 'Имя пользователя или ID друга');
  const modalTitle = t('createModal.add_friend_title', 'Добавить в друзья');
  const modalSubtitle = t('createModal.add_friend_subtitle', 'Найдите человека по @username, ID аккаунта или вставьте ссылку-приглашение');
  const submitLabel = t('createModal.send_request', 'Добавить');

  return (
    <AnimatePresence>
      <motion.div
        key="connect-modal-backdrop"
        initial={{ opacity: 0 }}
        animate={{ opacity: 1 }}
        exit={{ opacity: 0 }}
        transition={{ duration: 0.15 }}
        className="fixed inset-0 z-[500] flex items-center justify-center p-4 select-none"
        style={{
          backgroundColor: 'rgba(0, 0, 0, 0.58)',
          backdropFilter: 'none',
          WebkitBackdropFilter: 'none',
          border: 'none',
          outline: 'none',
        }}
        onClick={onClose}
      >
        <motion.div
          initial={{ scale: 0.95, opacity: 0 }}
          animate={{ scale: 1, opacity: 1 }}
          exit={{ scale: 0.95, opacity: 0 }}
          transition={{ duration: 0.16, ease: 'easeOut' }}
          className="w-full overflow-hidden relative"
          style={{
            maxWidth: '480px',
            backgroundColor: 'var(--settings-bg, var(--bg-secondary, #1e1b2e))',
            color: 'var(--text-main)',
            borderRadius: '10px',
            padding: '22px',
            border: 'none',
            outline: 'none',
            boxShadow: '0 24px 64px rgba(0, 0, 0, 0.42)',
            boxSizing: 'border-box',
          }}
          onClick={(e) => e.stopPropagation()}
        >
          <div className="flex items-start justify-between gap-3 mb-4">
            <div className="min-w-0">
              <h2
                className="m-0 text-[20px] font-bold leading-tight tracking-[-0.01em]"
                style={{ color: 'var(--text-heading, var(--text-main))' }}
              >
                {modalTitle}
              </h2>
              <p
                className="m-0 mt-1.5 text-[13px] leading-[1.45]"
                style={{ color: 'var(--text-dim)' }}
              >
                {modalSubtitle}
              </p>
            </div>

            <button
              type="button"
              onClick={onClose}
              aria-label={t('common.close', 'Закрыть')}
              className="w-8 h-8 flex items-center justify-center rounded-[10px] cursor-pointer transition-colors border-none outline-none shrink-0"
              style={{
                backgroundColor: 'var(--surface-container-soft)',
                color: 'var(--text-dim)',
                borderRadius: '10px',
                border: 'none',
                outline: 'none',
              }}
              onMouseEnter={(e) => {
                e.currentTarget.style.backgroundColor = 'var(--surface-hover)';
                e.currentTarget.style.color = 'var(--text-main)';
              }}
              onMouseLeave={(e) => {
                e.currentTarget.style.backgroundColor = 'var(--surface-container-soft)';
                e.currentTarget.style.color = 'var(--text-dim)';
              }}
            >
              <X size={16} />
            </button>
          </div>

              <div
                className="flex items-center gap-2 transition-all"
                style={{
                  backgroundColor: 'var(--surface-container)',
                  borderRadius: '16px',
                  padding: '6px 6px 6px 14px',
                  border: 'none',
                  boxShadow: tempWarning
                    ? '0 0 0 2px rgba(239, 68, 68, 0.5)'
                    : isFocused
                    ? '0 0 0 2px color-mix(in srgb, var(--accent-color, #5865F2) 48%, transparent)'
                    : 'none',
                  boxSizing: 'border-box',
                }}
              >
                <Search size={16} style={{ color: isFocused ? 'var(--accent-text, var(--accent-color))' : 'var(--text-dim)', flexShrink: 0 }} />
                <input
                  id="connect-modal-main-input"
                  ref={inputRef}
                  type="text"
                  value={inputValue}
                  placeholder={label}
                  aria-label={label}
                  onChange={(e) => {
                    setInputValue(e.target.value);
                    if (tempWarning) setTempWarning(null);
                    if (error) setError(null);
                  }}
                  onFocus={() => setIsFocused(true)}
                  onBlur={() => setIsFocused(false)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter') {
                      handleSubmit();
                    } else if (e.key === 'Escape') {
                      onClose();
                    }
                  }}
                  className="flex-1 min-w-0 bg-transparent border-none outline-none text-[14px]"
                  style={{
                    color: 'var(--text-main)',
                    border: 'none',
                    outline: 'none',
                    padding: '6px 4px',
                  }}
                  autoFocus
                />
                <button
                  type="button"
                  onMouseDown={(e) => e.preventDefault()}
                  onClick={handleSubmit}
                  disabled={isLoading}
                  aria-label={submitLabel}
                  className="shrink-0 flex items-center justify-center gap-1.5 px-4 py-2 text-[13px] font-semibold cursor-pointer transition-opacity disabled:opacity-50 disabled:cursor-not-allowed border-none outline-none"
                  style={{
                    background: 'var(--accent-gradient, var(--accent-color, #5865F2))',
                    color: 'var(--accent-on-color, #ffffff)',
                    borderRadius: '12px',
                    border: 'none',
                    outline: 'none',
                  }}
                >
                  {isLoading && <Loader2 size={14} className="animate-spin" />}
                  <span>{submitLabel}</span>
                </button>
              </div>

              {tempWarning && (
                <div className="mt-2 px-1 text-[12px] font-medium" style={{ color: '#ef4444' }}>
                  {tempWarning}
                </div>
              )}

              {liveResults.length > 0 && (
                <div
                  className="mt-3 p-1.5 flex flex-col gap-1 max-h-[168px] overflow-y-auto custom-scrollbar"
                  style={{
                    backgroundColor: 'var(--surface-container-soft)',
                    borderRadius: '16px',
                    border: 'none',
                  }}
                >
                  {liveResults.map((u) => (
                    <button
                      type="button"
                      key={u.user_code}
                      onClick={() => {
                        if (isLoading) return;
                        setIsLoading(true);
                        onConnectRequest(u.user_code, (ok, msg) => {
                          setIsLoading(false);
                          if (ok) {
                            onClose();
                          } else {
                            showTempWarning(msg || t('createModal.invalid_content', 'Неверное содержимое'));
                          }
                        });
                      }}
                      className="w-full text-left flex items-center gap-2.5 p-2 rounded-[12px] bg-transparent hover:bg-[var(--surface-hover)] cursor-pointer transition-colors border-none outline-none"
                      style={{ border: 'none', outline: 'none' }}
                    >
                      <Avatar src={u.avatar_url} alt={u.nickname} className="w-9 h-9 rounded-full flex-shrink-0" />
                      <div className="flex flex-col min-w-0 flex-1">
                        <span className="text-[13.5px] font-semibold text-[var(--text-main)] truncate leading-tight">
                          {u.nickname}
                        </span>
                        {u.username && (
                          <span className="text-[11.5px] text-[var(--accent-text,var(--accent-color,#7C3AED))] truncate leading-normal">
                            @{u.username}
                          </span>
                        )}
                      </div>
                      <span
                        className="shrink-0 px-2.5 py-1 text-[11.5px] font-semibold"
                        style={{
                          borderRadius: '10px',
                          backgroundColor: 'color-mix(in srgb, var(--accent-color, #5865F2) 16%, transparent)',
                          color: 'var(--accent-text, var(--accent-color, #5865F2))',
                        }}
                      >
                        {submitLabel}
                      </span>
                    </button>
                  ))}
                </div>
              )}

              {(myCode || cleanMyUsername) && (
                <div className="mt-4">
                  <div className="mb-2.5">
                    <div
                      className="text-[13.5px] font-bold leading-snug"
                      style={{ color: 'var(--text-heading, var(--text-main))' }}
                    >
                      {t('createModal.share_contacts_title', 'Поделиться своими контактами')}
                    </div>
                    <div
                      className="mt-0.5 text-[12px] leading-[1.4]"
                      style={{ color: 'var(--text-dim)' }}
                    >
                      {t('createModal.share_contacts_desc', 'Нажмите на ID или @username на карточке, чтобы скопировать и отправить другу')}
                    </div>
                  </div>

                  <div
                    onMouseMove={handleCardMouseMove}
                    onMouseLeave={handleCardMouseLeave}
                    onDoubleClick={handleCopyCardImage}
                    style={{
                      perspective: '1100px',
                      width: '100%',
                    }}
                  >
                    <div
                      style={{
                        position: 'relative',
                        borderRadius: '20px',
                        padding: '20px 22px 18px',
                        background:
                          'linear-gradient(135deg, color-mix(in srgb, var(--accent-color, #7C3AED) 76%, #141122) 0%, color-mix(in srgb, var(--accent-color, #7C3AED) 34%, #100d1c) 48%, #090711 100%)',
                        color: '#ffffff',
                        border: 'none',
                        boxShadow: tilt.active
                          ? '0 28px 56px rgba(0, 0, 0, 0.56), 0 0 32px color-mix(in srgb, var(--accent-color, #7C3AED) 28%, transparent)'
                          : '0 16px 36px rgba(0, 0, 0, 0.4)',
                        transform: `rotateX(${tilt.x}deg) rotateY(${tilt.y}deg) scale(${tilt.active ? 1.018 : 1})`,
                        transition: tilt.active
                          ? 'transform 0.08s ease-out, box-shadow 0.2s ease'
                          : 'transform 0.45s cubic-bezier(0.22, 1, 0.36, 1), box-shadow 0.4s ease',
                        transformStyle: 'preserve-3d',
                        overflow: 'hidden',
                        boxSizing: 'border-box',
                      }}
                    >
                      <div
                        aria-hidden="true"
                        style={{
                          position: 'absolute',
                          inset: 0,
                          pointerEvents: 'none',
                          backgroundImage:
                            'repeating-linear-gradient(115deg, rgba(255,255,255,0.03) 0px, rgba(255,255,255,0.03) 1px, transparent 1px, transparent 3px)',
                        }}
                      />
                      <svg
                        aria-hidden="true"
                        width="100%"
                        height="100%"
                        style={{
                          position: 'absolute',
                          inset: 0,
                          pointerEvents: 'none',
                        }}
                      >
                        <defs>
                          <pattern
                            id="orbit-passport-engraving-front"
                            width="48"
                            height="48"
                            patternUnits="userSpaceOnUse"
                            patternTransform="rotate(-18)"
                          >
                            <g transform="translate(7, 7) scale(0.031)" fill="rgba(255, 255, 255, 0.08)">
                              <path d="M 678.5 239.0 A 340 340 0 1 0 816.0 376.5 L 780.7 411.8 A 290 290 0 1 1 643.2 274.3 Z" />
                              <path d="M 603.7 313.8 A 240 240 0 1 0 741.2 451.3 L 705.2 487.3 A 190 190 0 1 1 567.7 349.8 Z" />
                              <rect x="605" y="355" width="85" height="85" />
                              <rect x="690" y="270" width="85" height="85" />
                              <rect x="775" y="185" width="85" height="85" />
                            </g>
                          </pattern>
                          <pattern
                            id="orbit-guilloche-mesh"
                            width="24"
                            height="24"
                            patternUnits="userSpaceOnUse"
                          >
                            <path
                              d="M 0 12 Q 6 4 12 12 T 24 12"
                              fill="none"
                              stroke="rgba(248, 227, 161, 0.055)"
                              strokeWidth="0.7"
                            />
                            <path
                              d="M 0 24 Q 6 16 12 24 T 24 24"
                              fill="none"
                              stroke="rgba(255, 255, 255, 0.04)"
                              strokeWidth="0.7"
                            />
                          </pattern>
                          <linearGradient id="orbit-gold-engraving" x1="0%" y1="0%" x2="100%" y2="100%">
                            <stop offset="0%" stopColor="rgba(248, 227, 161, 0.36)" />
                            <stop offset="50%" stopColor="rgba(255, 255, 255, 0.14)" />
                            <stop offset="100%" stopColor="rgba(212, 163, 66, 0.32)" />
                          </linearGradient>
                        </defs>
                        <rect width="100%" height="100%" fill="url(#orbit-guilloche-mesh)" />
                        <rect width="100%" height="100%" fill="url(#orbit-passport-engraving-front)" />
                        <circle cx="84%" cy="54%" r="82" fill="none" stroke="url(#orbit-gold-engraving)" strokeWidth="0.9" />
                        <circle cx="84%" cy="54%" r="108" fill="none" stroke="rgba(248, 227, 161, 0.12)" strokeWidth="0.9" strokeDasharray="2 4" />
                        <circle cx="84%" cy="54%" r="136" fill="none" stroke="rgba(255,255,255,0.06)" strokeWidth="0.8" />
                        <circle cx="84%" cy="54%" r="164" fill="none" stroke="rgba(248, 227, 161, 0.06)" strokeWidth="0.8" strokeDasharray="6 4" />
                        <path d="M 14 28 L 14 14 L 28 14" fill="none" stroke="url(#orbit-gold-engraving)" strokeWidth="1.2" strokeLinecap="round" />
                        <path d="M calc(100% - 28px) 14 L calc(100% - 14px) 14 L calc(100% - 14px) 28" fill="none" stroke="url(#orbit-gold-engraving)" strokeWidth="1.2" strokeLinecap="round" />
                      </svg>
                      <div
                        aria-hidden="true"
                        style={{
                          position: 'absolute',
                          inset: '9px',
                          borderRadius: '13px',
                          border: '1px solid rgba(248, 227, 161, 0.14)',
                          pointerEvents: 'none',
                        }}
                      />
                      <div
                        aria-hidden="true"
                        style={{
                          position: 'absolute',
                          inset: 0,
                          pointerEvents: 'none',
                          mixBlendMode: 'screen',
                          opacity: tilt.active ? 0.62 : 0.3,
                          background: `linear-gradient(${105 + (tilt.gx - 50) * 0.6}deg, transparent 14%, rgba(248, 227, 161, 0.2) 32%, rgba(167, 139, 250, 0.2) 48%, rgba(56, 189, 248, 0.16) 62%, transparent 82%)`,
                          transition: tilt.active ? 'opacity 0.15s ease' : 'opacity 0.4s ease',
                        }}
                      />
                      <div
                        aria-hidden="true"
                        style={{
                          position: 'absolute',
                          inset: 0,
                          pointerEvents: 'none',
                          background: `radial-gradient(circle at ${tilt.gx}% ${tilt.gy}%, rgba(255, 255, 255, 0.28) 0%, rgba(248, 227, 161, 0.09) 30%, transparent 62%)`,
                        }}
                      />
                      <svg
                        aria-hidden="true"
                        viewBox="140 140 720 720"
                        style={{
                          position: 'absolute',
                          right: '-24px',
                          bottom: '-26px',
                          width: '180px',
                          height: '180px',
                          opacity: 0.18,
                          color: '#f8e3a1',
                          filter: 'drop-shadow(0 1px 0 rgba(255,255,255,0.28)) drop-shadow(0 -1px 1px rgba(0,0,0,0.65))',
                          pointerEvents: 'none',
                        }}
                        fill="currentColor"
                      >
                        <path d="M 678.5 239.0 A 340 340 0 1 0 816.0 376.5 L 780.7 411.8 A 290 290 0 1 1 643.2 274.3 Z" />
                        <path d="M 603.7 313.8 A 240 240 0 1 0 741.2 451.3 L 705.2 487.3 A 190 190 0 1 1 567.7 349.8 Z" />
                        <rect x="605" y="355" width="85" height="85" />
                        <rect x="690" y="270" width="85" height="85" />
                        <rect x="775" y="185" width="85" height="85" />
                      </svg>

                      <div
                        className="relative flex items-center justify-between mb-4"
                        style={{ transform: 'translateZ(14px)' }}
                      >
                        <div className="flex items-center gap-2">
                          <span
                            style={{
                              fontSize: '11.5px',
                              fontWeight: 700,
                              letterSpacing: '0.16em',
                              color: 'rgba(255, 255, 255, 0.94)',
                              textShadow: '0 1px 2px rgba(0,0,0,0.6), 0 -0.5px 0 rgba(255,255,255,0.28)',
                            }}
                          >
                            orBIT PASSPORT
                          </span>
                          <span
                            style={{
                              fontSize: '8.5px',
                              fontWeight: 700,
                              letterSpacing: '0.14em',
                              padding: '2px 6px',
                              borderRadius: '4px',
                              background: 'linear-gradient(135deg, rgba(248, 227, 161, 0.2), rgba(212, 163, 66, 0.1))',
                              color: '#f5d87d',
                              border: '1px solid rgba(248, 227, 161, 0.3)',
                              textShadow: '0 1px 1px rgba(0,0,0,0.5)',
                            }}
                          >
                            LIMITED EDITION
                          </span>
                        </div>
                        <div className="flex items-center gap-2.5">
                          <svg
                            aria-hidden="true"
                            width="16"
                            height="16"
                            viewBox="0 0 24 24"
                            fill="none"
                            stroke="rgba(255, 255, 255, 0.58)"
                            strokeWidth="2"
                            strokeLinecap="round"
                          >
                            <path d="M5 12.55a11 11 0 0 1 0-1.1" />
                            <path d="M8.5 14.95a15 15 0 0 1 0-5.9" />
                            <path d="M12 17.35a19 19 0 0 1 0-10.7" />
                            <path d="M15.5 19.75a23 23 0 0 1 0-15.5" />
                          </svg>
                          <div
                            aria-hidden="true"
                            style={{
                              width: '38px',
                              height: '26px',
                              borderRadius: '6px',
                              background: 'linear-gradient(135deg, #f8e3a1 0%, #d4a342 48%, #f5d87d 100%)',
                              boxShadow: '0 2px 6px rgba(0, 0, 0, 0.35)',
                              position: 'relative',
                              overflow: 'hidden',
                            }}
                          >
                            <svg width="38" height="26" viewBox="0 0 38 26" fill="none">
                              <line x1="0" y1="9" x2="38" y2="9" stroke="rgba(90, 60, 12, 0.42)" strokeWidth="1" />
                              <line x1="0" y1="17" x2="38" y2="17" stroke="rgba(90, 60, 12, 0.42)" strokeWidth="1" />
                              <line x1="13" y1="0" x2="13" y2="26" stroke="rgba(90, 60, 12, 0.42)" strokeWidth="1" />
                              <line x1="25" y1="0" x2="25" y2="26" stroke="rgba(90, 60, 12, 0.42)" strokeWidth="1" />
                              <rect x="13" y="7" width="12" height="12" rx="2" fill="rgba(248, 227, 161, 0.55)" stroke="rgba(90, 60, 12, 0.45)" strokeWidth="1" />
                            </svg>
                          </div>
                        </div>
                      </div>

                      <div
                        className="relative flex items-center gap-4"
                        style={{ transform: 'translateZ(22px)' }}
                      >
                        <div
                          className="shrink-0 flex items-center justify-center rounded-full"
                          style={{
                            boxShadow: '0 10px 24px rgba(0, 0, 0, 0.42)',
                          }}
                        >
                          <Avatar
                            alt={displayPassportName}
                            src={myAvatar}
                            className="w-16 h-16 rounded-full"
                          />
                        </div>

                        <div className="min-w-0 flex-1 flex flex-col gap-2">
                          <div>
                            <div
                              style={{
                                fontSize: '9.5px',
                                fontWeight: 700,
                                letterSpacing: '0.14em',
                                textTransform: 'uppercase',
                                color: 'rgba(255, 255, 255, 0.58)',
                              }}
                            >
                              NAME
                            </div>
                            <div
                              className="truncate"
                              style={{
                                fontSize: '17px',
                                fontWeight: 700,
                                color: '#ffffff',
                                lineHeight: 1.2,
                                textShadow: '0 1px 2px rgba(0, 0, 0, 0.45)',
                              }}
                            >
                              {displayPassportName}
                            </div>
                          </div>

                          {myCode && (
                            <button
                              type="button"
                              onClick={() => handleCopyContact(myCode, 'id')}
                              aria-label="ID"
                              className="text-left bg-transparent border-none outline-none p-0 cursor-pointer group flex items-center gap-2"
                            >
                              <div className="min-w-0">
                                <div
                                  style={{
                                    fontSize: '9.5px',
                                    fontWeight: 700,
                                    letterSpacing: '0.14em',
                                    textTransform: 'uppercase',
                                    color: 'rgba(255, 255, 255, 0.58)',
                                  }}
                                >
                                  ID
                                </div>
                                <div
                                  className="flex items-center gap-1.5"
                                  style={{
                                    fontSize: '14.5px',
                                    fontWeight: 600,
                                    letterSpacing: '0.1em',
                                    color: '#ffffff',
                                    fontFamily: '"JetBrains Mono", Consolas, Menlo, monospace',
                                    textShadow: '0 1px 2px rgba(0, 0, 0, 0.45)',
                                  }}
                                >
                                  <span>{myCode}</span>
                                  <span style={{ opacity: 0.78, display: 'inline-flex' }}>
                                    {copiedContactField === 'id' ? <Check size={13} /> : <Copy size={13} />}
                                  </span>
                                </div>
                              </div>
                            </button>
                          )}
                        </div>
                      </div>

                      <div
                        className="relative mt-4 mb-2.5"
                        style={{
                          height: '1px',
                          background: 'linear-gradient(90deg, transparent 0%, rgba(255, 255, 255, 0.24) 20%, rgba(255, 255, 255, 0.24) 80%, transparent 100%)',
                          transform: 'translateZ(12px)',
                        }}
                      />

                      <div
                        className="relative flex items-center justify-between gap-3"
                        style={{ transform: 'translateZ(16px)' }}
                      >
                        <div
                          className="truncate"
                          style={{
                            fontSize: '10px',
                            letterSpacing: '0.16em',
                            color: 'rgba(255, 255, 255, 0.45)',
                            fontFamily: '"JetBrains Mono", Consolas, Menlo, monospace',
                            textShadow: '0 1px 1px rgba(0,0,0,0.45)',
                          }}
                        >
                          {`orBIT<<${(cleanMyUsername || myCode || 'USER').toUpperCase()}<<`}
                        </div>

                        <button
                          type="button"
                          disabled={!cleanMyUsername}
                          onClick={() => {
                            if (cleanMyUsername) handleCopyContact(`@${cleanMyUsername}`, 'username');
                          }}
                          aria-label={cleanMyUsername ? `@${cleanMyUsername}` : 'username'}
                          className="text-right bg-transparent border-none outline-none p-0 shrink-0 disabled:opacity-60 disabled:cursor-default cursor-pointer"
                        >
                          <div
                            className="flex items-center justify-end gap-1.5"
                            style={{
                              fontSize: '15px',
                              fontWeight: 600,
                              fontStyle: cleanMyUsername ? 'italic' : 'normal',
                              color: '#ffffff',
                              textShadow: '0 1px 2px rgba(0, 0, 0, 0.5)',
                            }}
                          >
                            <span>{cleanMyUsername ? `@${cleanMyUsername}` : t('createModal.not_set', 'Не указан')}</span>
                            {cleanMyUsername && (
                              <span style={{ opacity: 0.78, display: 'inline-flex' }}>
                                {copiedContactField === 'username' ? <Check size={12} /> : <Copy size={12} />}
                              </span>
                            )}
                          </div>
                        </button>
                      </div>
                    </div>
                  </div>
                </div>
              )}
        </motion.div>
      </motion.div>
    </AnimatePresence>
  );
};