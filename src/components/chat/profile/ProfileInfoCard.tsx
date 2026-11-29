import React from 'react';
import { useTranslation } from 'react-i18next';
import { Bell, Calendar } from 'lucide-react';
import { type Chat } from '../../../store/useChatStore';
import { useToastStore } from '../../../store/useToastStore';
import { formatBirthday } from '../../../utils/birthday';
import { hasActiveSelection, triggerCopyMarkerFlash } from '../../../utils/clipboardToast';

interface ProfileInfoCardProps {
  chat: Chat;
  profileId?: string;
  formattedProfileId?: string;
  onCopyKey: (text?: string) => void;
  notificationsMuted?: boolean;
  onToggleNotifications?: () => void;
  i18nLang: string;
}

export const ProfileInfoCard: React.FC<ProfileInfoCardProps> = ({
  chat,
  profileId,
  formattedProfileId,
  onCopyKey,
  notificationsMuted = false,
  onToggleNotifications,
  i18nLang,
}) => {
  const { t } = useTranslation();

  const shouldShow =
    Boolean(profileId) ||
    Boolean(chat.description) ||
    Boolean(chat.username) ||
    Boolean(chat.birthday) ||
    Boolean(onToggleNotifications);
  if (!shouldShow) return null;

  return (
    <div
      style={{
        backgroundColor: 'var(--surface-container-soft, rgba(0, 0, 0, 0.22))',
        width: 'calc(100% - 20px)',
        margin: '0 10px 14px 10px',
        borderRadius: '18px',
        overflow: 'hidden',
        display: 'flex',
        flexDirection: 'column',
        padding: '4px 0',
        boxSizing: 'border-box',
      }}
    >
      {chat.username && (
            <div
              style={{
                padding: '12px 16px',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'space-between',
                gap: '12px',
                boxSizing: 'border-box',
              }}
            >
              <div style={{ minWidth: 0, flex: 1, display: 'flex', flexDirection: 'column' }}>
                <span
                  className="select-text cursor-text"
                  onClick={(e) => {
                    if (hasActiveSelection()) return;
                    triggerCopyMarkerFlash(e.currentTarget);
                    onCopyKey(`@${chat.username}`);
                  }}
                  style={{
                    fontSize: '14px',
                    fontWeight: 500,
                    color: 'var(--accent-color, #9b7dd4)',
                    wordBreak: 'break-all',
                    lineHeight: 1.3,
                    fontFamily: '"JetBrains Mono", Consolas, Menlo, monospace',
                    width: 'fit-content',
                    borderRadius: '4px',
                  }}
                >
                  @{chat.username}
                </span>
                <span style={{ fontSize: '11px', color: 'var(--text-dim, #8e8e93)', marginTop: '3px', userSelect: 'none' }}>
                  {t('profile.username', 'Имя пользователя')}
                </span>
              </div>
            </div>
          )}

          {chat.description && (
            <div
              style={{
                padding: '12px 16px',
                borderBottom: 'none',
                display: 'flex',
                flexDirection: 'column',
              }}
            >
              <div className="select-text cursor-text" style={{ fontSize: '14px', color: 'var(--text-main, #ffffff)', lineHeight: '1.35', wordBreak: 'break-word' }}>
                {chat.description}
              </div>
              <div style={{ fontSize: '11px', color: 'var(--text-dim, #8e8e93)', marginTop: '3px', userSelect: 'none' }}>
                {t('profile.bio', 'О себе')}
              </div>
            </div>
          )}

          {profileId ? (
            <div
              style={{
                padding: '12px 16px',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'space-between',
                gap: '12px',
                boxSizing: 'border-box',
              }}
            >
              <div style={{ minWidth: 0, flex: 1, display: 'flex', flexDirection: 'column' }}>
                <span
                  className="select-text cursor-text"
                  onClick={(e) => {
                    if (hasActiveSelection()) return;
                    triggerCopyMarkerFlash(e.currentTarget);
                    onCopyKey(profileId);
                  }}
                  style={{
                    fontSize: '13.5px',
                    fontWeight: 500,
                    color: 'var(--accent-color, #9b7dd4)',
                    wordBreak: 'break-all',
                    lineHeight: 1.3,
                    fontFamily: '"JetBrains Mono", Consolas, Menlo, monospace',
                    width: 'fit-content',
                    borderRadius: '4px',
                  }}
                >
                  {formattedProfileId}
                </span>
                <span style={{ fontSize: '11px', color: 'var(--text-dim, #8e8e93)', marginTop: '3px', userSelect: 'none' }}>
                  {t('profile.account_id', 'ID аккаунта')}
                </span>
              </div>
              {chat.type === 'private' && (
                <button
                  type="button"
                  aria-label={t('profile.registration_date', 'Дата регистрации')}
                  onClick={(e) => {
                    e.stopPropagation();
                    const rawDate = chat.registeredAt || chat.createdAt;
                    const dateObj = rawDate ? new Date(rawDate) : new Date();
                    const valid = Number.isNaN(dateObj.getTime()) ? new Date() : dateObj;
                    const formatted = new Intl.DateTimeFormat(i18nLang === 'en' ? 'en-US' : 'ru-RU', {
                      day: 'numeric',
                      month: 'long',
                      year: 'numeric',
                    })
                      .format(valid)
                      .replace(/\s*г\.?$/i, '');
                    const msg = t('profile.account_created_toast', {
                      name: chat.name,
                      date: formatted,
                      defaultValue: `${chat.name} создал свой аккаунт ${formatted}`,
                    });
                    useToastStore.getState().showToast(msg, 'text', undefined, 3200);
                  }}
                  style={{
                    background: 'transparent',
                    border: 'none',
                    color: 'var(--accent-color, #9b7dd4)',
                    cursor: 'pointer',
                    padding: '6px',
                    borderRadius: '8px',
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                    flexShrink: 0,
                  }}
                >
                  <Calendar size={18} />
                </button>
              )}
            </div>
          ) : null}

          {chat.birthday && formatBirthday(chat.birthday, i18nLang) && (
            <div
              style={{
                padding: '12px 16px',
                borderBottom: 'none',
                display: 'flex',
                flexDirection: 'column',
              }}
            >
              <div className="select-text cursor-text" style={{ fontSize: '14px', color: 'var(--text-main, #ffffff)', lineHeight: '1.35', wordBreak: 'break-word' }}>
                {formatBirthday(chat.birthday, i18nLang)}
              </div>
              <div style={{ fontSize: '11px', color: 'var(--text-dim, #8e8e93)', marginTop: '3px', userSelect: 'none' }}>
                {t('profile.birthday', 'День рождения')}
              </div>
            </div>
          )}

      {onToggleNotifications && (
        <div style={{ padding: '2px 6px' }}>
          <button
            type="button"
            role="switch"
            aria-checked={!notificationsMuted}
            aria-label={t('profile.notifications', 'Уведомления')}
            onClick={onToggleNotifications}
            className="tg-btn-menu-item"
            style={{
              width: '100%',
              padding: '9px 10px',
              background: 'transparent',
              border: 'none',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'space-between',
              gap: '12px',
              cursor: 'pointer',
              boxSizing: 'border-box',
              borderRadius: '14px',
            }}
          >
            <div style={{ display: 'flex', alignItems: 'center', gap: '12px', minWidth: 0 }}>
              <Bell size={18} style={{ color: 'var(--text-dim, #9ca3af)', flexShrink: 0 }} />
              <span style={{ fontSize: '14px', fontWeight: 500, color: 'var(--text-main, #ffffff)' }}>
                {t('profile.notifications', 'Уведомления')}
              </span>
            </div>
            <span
              style={{
                position: 'relative',
                width: '36px',
                height: '20px',
                borderRadius: '9999px',
                backgroundColor: !notificationsMuted ? 'var(--accent-color, #8774e1)' : 'transparent',
                border: `2px solid ${!notificationsMuted ? 'var(--accent-color, #8774e1)' : 'rgba(255, 255, 255, 0.45)'}`,
                transition: 'background-color 0.18s ease, border-color 0.18s ease',
                flexShrink: 0,
                boxSizing: 'border-box',
              }}
            >
              <span
                style={{
                  position: 'absolute',
                  top: '50%',
                  left: !notificationsMuted ? '17px' : '2px',
                  width: '12px',
                  height: '12px',
                  borderRadius: '50%',
                  backgroundColor: !notificationsMuted ? 'var(--accent-on-color, #ffffff)' : 'rgba(255, 255, 255, 0.55)',
                  transform: 'translateY(-50%)',
                  transition: 'left 0.18s cubic-bezier(0.4, 0, 0.2, 1), background-color 0.18s ease',
                }}
              />
            </span>
          </button>
        </div>
      )}
    </div>
  );
};
