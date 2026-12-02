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
  const [dragRotation, setDragRotation] = useState({ x: 0, y: 0 });
  const [isDraggingCard, setIsDraggingCard] = useState(false);
  const dragStateRef = useRef<{
    dragging: boolean;
    moved: boolean;
    startX: number;
    startY: number;
    baseRotX: number;
    baseRotY: number;
  }>({ dragging: false, moved: false, startX: 0, startY: 0, baseRotX: 0, baseRotY: 0 });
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

  const handleCardPointerDown = useCallback((e: React.PointerEvent<HTMLDivElement>) => {
    if (e.button !== 0) return;
    dragStateRef.current = {
      dragging: true,
      moved: false,
      startX: e.clientX,
      startY: e.clientY,
      baseRotX: dragRotation.x,
      baseRotY: dragRotation.y,
    };
    setIsDraggingCard(true);
    try {
      e.currentTarget.setPointerCapture(e.pointerId);
    } catch {}
  }, [dragRotation.x, dragRotation.y]);

  const handleCardPointerMove = useCallback((e: React.PointerEvent<HTMLDivElement>) => {
    const rect = e.currentTarget.getBoundingClientRect();
    const px = Math.max(0, Math.min(1, (e.clientX - rect.left) / rect.width));
    const py = Math.max(0, Math.min(1, (e.clientY - rect.top) / rect.height));
    if (dragStateRef.current.dragging) {
      const dx = e.clientX - dragStateRef.current.startX;
      const dy = e.clientY - dragStateRef.current.startY;
      if (Math.abs(dx) > 4 || Math.abs(dy) > 4) {
        dragStateRef.current.moved = true;
      }
      setDragRotation({
        x: dragStateRef.current.baseRotX - dy * 0.45,
        y: dragStateRef.current.baseRotY + dx * 0.55,
      });
      setTilt((prev) => ({ ...prev, gx: Math.round(px * 100), gy: Math.round(py * 100), active: true }));
      return;
    }
    const rotateY = (px - 0.5) * 16;
    const rotateX = (0.5 - py) * 12;
    setTilt({
      x: rotateX,
      y: rotateY,
      gx: Math.round(px * 100),
      gy: Math.round(py * 100),
      active: true,
    });
  }, []);

  const handleCardPointerUp = useCallback((e: React.PointerEvent<HTMLDivElement>) => {
    if (!dragStateRef.current.dragging) return;
    dragStateRef.current.dragging = false;
    setIsDraggingCard(false);
    try {
      e.currentTarget.releasePointerCapture(e.pointerId);
    } catch {}
  }, []);

  const handleCardMouseLeave = useCallback(() => {
    if (dragStateRef.current.dragging) return;
    setTilt({ x: 0, y: 0, gx: 50, gy: 50, active: false });
  }, []);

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
      useToastStore.getState().showToast(toastText, 'image');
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
                    onPointerDown={handleCardPointerDown}
                    onPointerMove={handleCardPointerMove}
                    onPointerUp={handleCardPointerUp}
                    onPointerCancel={handleCardPointerUp}
                    onMouseLeave={handleCardMouseLeave}
                    onDoubleClick={() => setDragRotation({ x: 0, y: 0 })}
                    style={{
                      perspective: '1100px',
                      width: '100%',
                      cursor: isDraggingCard ? 'grabbing' : 'grab',
                      touchAction: 'none',
                    }}
                  >
                    <div
                      style={{
                        position: 'relative',
                        minHeight: '214px',
                        transform: `rotateX(${dragRotation.x + (isDraggingCard ? 0 : tilt.x)}deg) rotateY(${dragRotation.y + (isDraggingCard ? 0 : tilt.y)}deg) scale(${tilt.active ? 1.015 : 1})`,
                        transition: isDraggingCard
                          ? 'none'
                          : tilt.active
                            ? 'transform 0.08s ease-out'
                            : 'transform 0.45s cubic-bezier(0.22, 1, 0.36, 1)',
                        transformStyle: 'preserve-3d',
                        boxSizing: 'border-box',
                      }}
                    >
                      <div
                        style={{
                          position: 'relative',
                          borderRadius: '20px',
                          padding: '18px 20px 16px',
                          background:
                            'linear-gradient(135deg, color-mix(in srgb, var(--accent-color, #7C3AED) 82%, #191628) 0%, color-mix(in srgb, var(--accent-color, #7C3AED) 42%, #131020) 52%, #0e0c18 100%)',
                          color: '#ffffff',
                          boxShadow: tilt.active
                            ? '0 24px 48px rgba(0, 0, 0, 0.45), inset 0 0 0 1px rgba(255, 255, 255, 0.22), inset 0 1px 0 rgba(255, 255, 255, 0.34)'
                            : '0 14px 32px rgba(0, 0, 0, 0.34), inset 0 0 0 1px rgba(255, 255, 255, 0.16), inset 0 1px 0 rgba(255, 255, 255, 0.26)',
                          backfaceVisibility: 'hidden',
                          WebkitBackfaceVisibility: 'hidden',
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
                              width="52"
                              height="52"
                              patternUnits="userSpaceOnUse"
                              patternTransform="rotate(-18)"
                            >
                              <g transform="translate(8, 8) scale(0.034)" fill="rgba(255, 255, 255, 0.11)">
                                <path d="M 678.5 239.0 A 340 340 0 1 0 816.0 376.5 L 780.7 411.8 A 290 290 0 1 1 643.2 274.3 Z" />
                                <path d="M 603.7 313.8 A 240 240 0 1 0 741.2 451.3 L 705.2 487.3 A 190 190 0 1 1 567.7 349.8 Z" />
                                <rect x="605" y="355" width="85" height="85" />
                                <rect x="690" y="270" width="85" height="85" />
                                <rect x="775" y="185" width="85" height="85" />
                              </g>
                            </pattern>
                          </defs>
                          <rect width="100%" height="100%" fill="url(#orbit-passport-engraving-front)" />
                          <circle cx="84%" cy="54%" r="92" fill="none" stroke="rgba(255,255,255,0.08)" strokeWidth="1" />
                          <circle cx="84%" cy="54%" r="118" fill="none" stroke="rgba(255,255,255,0.06)" strokeWidth="1" strokeDasharray="4 4" />
                          <circle cx="84%" cy="54%" r="146" fill="none" stroke="rgba(255,255,255,0.045)" strokeWidth="1" />
                        </svg>
                        <div
                          aria-hidden="true"
                          style={{
                            position: 'absolute',
                            inset: 0,
                            pointerEvents: 'none',
                            background: `radial-gradient(circle at ${tilt.gx}% ${tilt.gy}%, rgba(255, 255, 255, 0.28) 0%, rgba(255, 255, 255, 0.08) 32%, transparent 64%)`,
                          }}
                        />
                        <svg
                          aria-hidden="true"
                          viewBox="140 140 720 720"
                          style={{
                            position: 'absolute',
                            right: '-22px',
                            bottom: '-24px',
                            width: '176px',
                            height: '176px',
                            opacity: 0.14,
                            color: '#ffffff',
                            filter: 'drop-shadow(0 1px 0 rgba(255,255,255,0.22)) drop-shadow(0 -1px 1px rgba(0,0,0,0.45))',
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
                          className="relative flex items-center justify-between mb-3.5"
                          style={{ transform: 'translateZ(12px)' }}
                        >
                          <div className="flex items-center gap-2">
                            <span
                              style={{
                                fontSize: '11px',
                                fontWeight: 700,
                                letterSpacing: '0.14em',
                                color: 'rgba(255, 255, 255, 0.9)',
                                textShadow: '0 1px 2px rgba(0,0,0,0.55), 0 -0.5px 0 rgba(255,255,255,0.25)',
                              }}
                            >
                              orBIT PASSPORT
                            </span>
                          </div>
                          <div
                            aria-hidden="true"
                            style={{
                              width: '34px',
                              height: '24px',
                              borderRadius: '6px',
                              background: 'linear-gradient(135deg, #f3d78a 0%, #d4a64a 55%, #f7e3a8 100%)',
                              boxShadow: 'inset 0 0 0 1px rgba(0, 0, 0, 0.22)',
                              position: 'relative',
                              overflow: 'hidden',
                            }}
                          >
                            <div
                              style={{
                                position: 'absolute',
                                inset: '5px 7px',
                                border: '1px solid rgba(90, 62, 14, 0.45)',
                                borderRadius: '3px',
                              }}
                            />
                          </div>
                        </div>

                        <div
                          className="relative flex items-center gap-4"
                          style={{ transform: 'translateZ(18px)' }}
                        >
                          <div className="shrink-0 flex items-center justify-center">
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
                                  fontSize: '10px',
                                  fontWeight: 600,
                                  letterSpacing: '0.08em',
                                  textTransform: 'uppercase',
                                  color: 'rgba(255, 255, 255, 0.64)',
                                }}
                              >
                                {t('createModal.passport_name', 'Имя')}
                              </div>
                              <div
                                className="truncate"
                                style={{
                                  fontSize: '16px',
                                  fontWeight: 700,
                                  color: '#ffffff',
                                  lineHeight: 1.2,
                                }}
                              >
                                {displayPassportName}
                              </div>
                            </div>

                            {myCode && (
                              <button
                                type="button"
                                onClick={() => {
                                  if (dragStateRef.current.moved) return;
                                  handleCopyContact(myCode, 'id');
                                }}
                                aria-label={t('createModal.passport_mailbox', 'Почтовый ящик')}
                                className="text-left bg-transparent border-none outline-none p-0 cursor-pointer group flex items-center gap-2"
                              >
                                <div className="min-w-0">
                                  <div
                                    style={{
                                      fontSize: '10px',
                                      fontWeight: 600,
                                      letterSpacing: '0.08em',
                                      textTransform: 'uppercase',
                                      color: 'rgba(255, 255, 255, 0.64)',
                                    }}
                                  >
                                    {t('createModal.passport_mailbox', 'Почтовый ящик')}
                                  </div>
                                  <div
                                    className="flex items-center gap-1.5"
                                    style={{
                                      fontSize: '14px',
                                      fontWeight: 600,
                                      letterSpacing: '0.06em',
                                      color: '#ffffff',
                                      fontFamily: '"JetBrains Mono", Consolas, Menlo, monospace',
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
                          className="relative flex items-end justify-between gap-3 mt-4 pt-2.5"
                          style={{
                            transform: 'translateZ(14px)',
                            borderTop: '1px solid rgba(255, 255, 255, 0.14)',
                          }}
                        >
                          <div
                            className="truncate"
                            style={{
                              fontSize: '10px',
                              letterSpacing: '0.14em',
                              color: 'rgba(255, 255, 255, 0.45)',
                              fontFamily: '"JetBrains Mono", Consolas, Menlo, monospace',
                            }}
                          >
                            {`orBIT<<${(cleanMyUsername || myCode || 'USER').toUpperCase()}<<`}
                          </div>

                          <button
                            type="button"
                            disabled={!cleanMyUsername}
                            onClick={() => {
                              if (dragStateRef.current.moved) return;
                              if (cleanMyUsername) handleCopyContact(`@${cleanMyUsername}`, 'username');
                            }}
                            aria-label={t('createModal.passport_signature', 'Подпись')}
                            className="text-right bg-transparent border-none outline-none p-0 shrink-0 disabled:opacity-60 disabled:cursor-default cursor-pointer"
                          >
                            <div
                              style={{
                                fontSize: '9.5px',
                                fontWeight: 600,
                                letterSpacing: '0.08em',
                                textTransform: 'uppercase',
                                color: 'rgba(255, 255, 255, 0.62)',
                              }}
                            >
                              {t('createModal.passport_signature', 'Подпись')}
                            </div>
                            <div
                              className="flex items-center justify-end gap-1.5"
                              style={{
                                fontSize: '14px',
                                fontWeight: 600,
                                fontStyle: cleanMyUsername ? 'italic' : 'normal',
                                color: '#ffffff',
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

                      <div
                        style={{
                          position: 'absolute',
                          inset: 0,
                          borderRadius: '20px',
                          background:
                            'linear-gradient(135deg, #161325 0%, color-mix(in srgb, var(--accent-color, #7C3AED) 38%, #141122) 52%, #0e0c18 100%)',
                          color: '#ffffff',
                          boxShadow: '0 18px 40px rgba(0, 0, 0, 0.38), inset 0 0 0 1px rgba(255, 255, 255, 0.16), inset 0 1px 0 rgba(255, 255, 255, 0.24)',
                          backfaceVisibility: 'hidden',
                          WebkitBackfaceVisibility: 'hidden',
                          transform: 'rotateY(180deg)',
                          overflow: 'hidden',
                          display: 'flex',
                          flexDirection: 'column',
                          justifyContent: 'space-between',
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
                              'repeating-linear-gradient(115deg, rgba(255,255,255,0.025) 0px, rgba(255,255,255,0.025) 1px, transparent 1px, transparent 3px)',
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
                              id="orbit-passport-engraving-back"
                              width="52"
                              height="52"
                              patternUnits="userSpaceOnUse"
                              patternTransform="rotate(-18)"
                            >
                              <g transform="translate(8, 8) scale(0.034)" fill="rgba(255, 255, 255, 0.09)">
                                <path d="M 678.5 239.0 A 340 340 0 1 0 816.0 376.5 L 780.7 411.8 A 290 290 0 1 1 643.2 274.3 Z" />
                                <path d="M 603.7 313.8 A 240 240 0 1 0 741.2 451.3 L 705.2 487.3 A 190 190 0 1 1 567.7 349.8 Z" />
                                <rect x="605" y="355" width="85" height="85" />
                                <rect x="690" y="270" width="85" height="85" />
                                <rect x="775" y="185" width="85" height="85" />
                              </g>
                            </pattern>
                          </defs>
                          <rect width="100%" height="100%" fill="url(#orbit-passport-engraving-back)" />
                          <circle cx="50%" cy="56%" r="68" fill="none" stroke="rgba(255,255,255,0.09)" strokeWidth="1" />
                          <circle cx="50%" cy="56%" r="96" fill="none" stroke="rgba(255,255,255,0.06)" strokeWidth="1" strokeDasharray="4 4" />
                        </svg>
                        <div
                          aria-hidden="true"
                          style={{
                            position: 'absolute',
                            inset: 0,
                            pointerEvents: 'none',
                            background: `radial-gradient(circle at ${100 - tilt.gx}% ${tilt.gy}%, rgba(255, 255, 255, 0.2) 0%, rgba(255, 255, 255, 0.04) 36%, transparent 64%)`,
                          }}
                        />
                        <div
                          className="relative"
                          style={{
                            width: '100%',
                            height: '36px',
                            marginTop: '18px',
                            background: 'linear-gradient(180deg, rgba(0,0,0,0.78) 0%, rgba(18,16,28,0.88) 100%)',
                          }}
                        />

                        <div
                          className="flex flex-col items-center justify-center gap-1.5"
                          style={{
                            transform: 'translateZ(12px)',
                          }}
                        >
                          <svg
                            aria-hidden="true"
                            viewBox="140 140 720 720"
                            style={{
                              width: '74px',
                              height: '74px',
                              color: 'rgba(255, 255, 255, 0.24)',
                              filter: 'drop-shadow(0 1px 0 rgba(255,255,255,0.22)) drop-shadow(0 -1px 1px rgba(0,0,0,0.55))',
                            }}
                            fill="currentColor"
                          >
                            <path d="M 678.5 239.0 A 340 340 0 1 0 816.0 376.5 L 780.7 411.8 A 290 290 0 1 1 643.2 274.3 Z" />
                            <path d="M 603.7 313.8 A 240 240 0 1 0 741.2 451.3 L 705.2 487.3 A 190 190 0 1 1 567.7 349.8 Z" />
                            <rect x="605" y="355" width="85" height="85" />
                            <rect x="690" y="270" width="85" height="85" />
                            <rect x="775" y="185" width="85" height="85" />
                          </svg>
                          <span
                            style={{
                              fontSize: '12px',
                              fontWeight: 700,
                              letterSpacing: '0.24em',
                              color: 'rgba(255, 255, 255, 0.32)',
                              textShadow: '0 1px 0 rgba(255,255,255,0.16), 0 -1px 1px rgba(0,0,0,0.6)',
                            }}
                          >
                            orBIT
                          </span>
                        </div>

                        <div
                          className="flex items-center justify-between px-5 pb-3.5"
                          style={{
                            fontSize: '10px',
                            letterSpacing: '0.14em',
                            color: 'rgba(255, 255, 255, 0.4)',
                            fontFamily: '"JetBrains Mono", Consolas, Menlo, monospace',
                          }}
                        >
                          <span>{`orBIT<<${myCode || '00000000'}`}</span>
                          <span>{cleanMyUsername ? `@${cleanMyUsername}` : 'PASSPORT'}</span>
                        </div>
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