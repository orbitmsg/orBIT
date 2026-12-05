import React, { useEffect, useState } from 'react';
import { motion } from 'framer-motion';
import { useTranslation } from 'react-i18next';
import { Eye, EyeOff, FileDown, Copy, Check, Mail, KeyRound, Trash2 } from 'lucide-react';
import { cloudSecurityService } from '../../services/cloudSecurityService';
import { useAuthStore } from '../../store/useAuthStore';
import { useChatStore } from '../../store/useChatStore';
import { generateMnemonic } from '../../services/accountBackupService';
import { accountSyncService } from '../../services/accountSyncService';
import { useToastStore } from '../../store/useToastStore';
import { MD3, Block } from './SettingsShared';

export const CloudPasswordSettingsScreen: React.FC<{ onSaved?: () => void }> = ({ onSaved }) => {
  const { t } = useTranslation();
  const [hasPassword, setHasPassword] = useState(() => cloudSecurityService.getCachedStatus().hasCloudPassword);
  const [currentPassword, setCurrentPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [showCurrent, setShowCurrent] = useState(false);
  const [showNew, setShowNew] = useState(false);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [errorMsg, setErrorMsg] = useState('');
  const [successMsg, setSuccessMsg] = useState('');

  useEffect(() => {
    cloudSecurityService
      .fetchStatus()
      .then((s) => setHasPassword(s.hasCloudPassword))
      .catch(() => {});
  }, []);

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (isSubmitting) return;
    setErrorMsg('');
    setSuccessMsg('');

    if (hasPassword && !currentPassword) {
      setErrorMsg(t('security.err_wrong_current', 'Неверный текущий пароль'));
      return;
    }
    if (!newPassword || newPassword.length < 1) {
      setErrorMsg(t('security.err_too_short', 'Пароль должен содержать минимум 1 символ'));
      return;
    }
    if (newPassword !== confirmPassword) {
      setErrorMsg(t('security.err_mismatch', 'Пароли не совпадают'));
      return;
    }

    setIsSubmitting(true);
    try {
      await cloudSecurityService.setCloudPassword(newPassword, hasPassword ? currentPassword : undefined);
      setHasPassword(true);
      setCurrentPassword('');
      setNewPassword('');
      setConfirmPassword('');
      setSuccessMsg(t('cloudSecurity.password_saved', 'Облачный пароль сохранён'));
      onSaved?.();
    } catch (err: any) {
      if (String(err?.message) === 'INVALID_CURRENT_PASSWORD') {
        setErrorMsg(t('security.err_wrong_current', 'Неверный текущий пароль'));
      } else {
        setErrorMsg(t('welcome.err_server', 'Ошибка сервера'));
      }
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleRemove = async () => {
    if (!currentPassword) {
      setErrorMsg(t('security.err_wrong_current', 'Введите текущий облачный пароль'));
      return;
    }
    setIsSubmitting(true);
    setErrorMsg('');
    setSuccessMsg('');
    try {
      await cloudSecurityService.removeCloudPassword(currentPassword);
      setHasPassword(false);
      setCurrentPassword('');
      setNewPassword('');
      setConfirmPassword('');
      setSuccessMsg(t('cloudSecurity.password_removed', 'Облачный пароль удалён'));
      onSaved?.();
    } catch (err: any) {
      if (String(err?.message) === 'INVALID_CURRENT_PASSWORD') {
        setErrorMsg(t('security.err_wrong_current', 'Неверный текущий пароль'));
      } else {
        setErrorMsg(t('welcome.err_server', 'Ошибка сервера'));
      }
    } finally {
      setIsSubmitting(false);
    }
  };

  const inputStyle: React.CSSProperties = {
    width: '100%',
    height: 42,
    borderRadius: 10,
    border: '1px solid var(--border-color, rgba(255,255,255,0.12))',
    backgroundColor: 'rgba(255,255,255,0.04)',
    color: MD3.onSurface,
    padding: '0 38px 0 12px',
    fontSize: 14,
    outline: 'none',
    boxSizing: 'border-box',
  };

  return (
    <motion.div initial={{ opacity: 0 }} animate={{ opacity: 1 }} transition={{ duration: 0.16 }} style={{ padding: '0 0 32px' }}>
      <form onSubmit={handleSave}>
        <div style={{ marginBottom: 20 }}>
          <div style={{ fontSize: 12, fontWeight: 600, color: MD3.onSurfaceVar, padding: '0 20px', marginBottom: 8 }}>
            {t('cloudSecurity.cloud_password_title', 'Облачный пароль')}
          </div>
          <Block style={{ padding: '18px 20px', gap: 14 }}>
            <div style={{ fontSize: 13, color: MD3.onSurfaceVar, lineHeight: 1.45 }}>
              {t('cloudSecurity.cloud_password_hint', 'Нужен для входа в аккаунт с другого устройства (до 3 устройств). Переписки хранятся локально.')}
            </div>

            {hasPassword && (
              <div style={{ position: 'relative' }}>
                <input
                  type={showCurrent ? 'text' : 'password'}
                  value={currentPassword}
                  onChange={(e) => setCurrentPassword(e.target.value)}
                  placeholder={t('security.current_password', 'Текущий пароль')}
                  aria-label={t('security.current_password', 'Текущий пароль')}
                  style={inputStyle}
                />
                <button
                  type="button"
                  onClick={() => setShowCurrent((v) => !v)}
                  aria-label={t('security.toggle_password', 'Показать пароль')}
                  style={{ position: 'absolute', right: 10, top: '50%', transform: 'translateY(-50%)', background: 'none', border: 'none', color: MD3.onSurfaceVar, cursor: 'pointer' }}
                >
                  {showCurrent ? <EyeOff size={16} /> : <Eye size={16} />}
                </button>
              </div>
            )}

            <div style={{ position: 'relative' }}>
              <input
                type={showNew ? 'text' : 'password'}
                value={newPassword}
                onChange={(e) => setNewPassword(e.target.value)}
                placeholder={t('security.new_password', 'Новый пароль')}
                aria-label={t('security.new_password', 'Новый пароль')}
                style={inputStyle}
              />
              <button
                type="button"
                onClick={() => setShowNew((v) => !v)}
                aria-label={t('security.toggle_password', 'Показать пароль')}
                style={{ position: 'absolute', right: 10, top: '50%', transform: 'translateY(-50%)', background: 'none', border: 'none', color: MD3.onSurfaceVar, cursor: 'pointer' }}
              >
                {showNew ? <EyeOff size={16} /> : <Eye size={16} />}
              </button>
            </div>

            <input
              type={showNew ? 'text' : 'password'}
              value={confirmPassword}
              onChange={(e) => setConfirmPassword(e.target.value)}
              placeholder={t('security.confirm_password', 'Повторите пароль')}
              aria-label={t('security.confirm_password', 'Повторите пароль')}
              style={inputStyle}
            />

            {errorMsg && <div style={{ fontSize: 12.5, color: '#ff595a' }}>{errorMsg}</div>}
            {successMsg && <div style={{ fontSize: 12.5, color: '#10b981' }}>{successMsg}</div>}

            <div style={{ display: 'flex', gap: 10 }}>
              <button
                type="submit"
                disabled={isSubmitting}
                aria-label={hasPassword ? t('security.change_password', 'Изменить пароль') : t('security.set_password', 'Поставить пароль')}
                style={{
                  flex: 1,
                  height: 42,
                  borderRadius: 10,
                  border: 'none',
                  backgroundColor: 'var(--accent-color, #5c54e5)',
                  color: '#ffffff',
                  fontSize: 14,
                  fontWeight: 600,
                  cursor: 'pointer',
                }}
              >
                {hasPassword ? t('security.change_password', 'Изменить пароль') : t('security.set_password', 'Поставить пароль')}
              </button>

              {hasPassword && (
                <button
                  type="button"
                  disabled={isSubmitting}
                  onClick={handleRemove}
                  aria-label={t('cloudSecurity.remove_password', 'Удалить пароль')}
                  style={{
                    height: 42,
                    padding: '0 14px',
                    borderRadius: 10,
                    border: 'none',
                    backgroundColor: 'rgba(239, 68, 68, 0.14)',
                    color: '#ff595a',
                    fontSize: 13.5,
                    fontWeight: 600,
                    cursor: 'pointer',
                    display: 'flex',
                    alignItems: 'center',
                    gap: 6,
                  }}
                >
                  <Trash2 size={15} />
                  <span>{t('common.delete', 'Удалить')}</span>
                </button>
              )}
            </div>
          </Block>
        </div>
      </form>
    </motion.div>
  );
};

export const RecoveryEmailSettingsScreen: React.FC = () => {
  const { t } = useTranslation();
  const [savedEmail, setSavedEmail] = useState<string | null>(() => cloudSecurityService.getCachedStatus().recoveryEmail);
  const [emailInput, setEmailInput] = useState(() => cloudSecurityService.getCachedStatus().recoveryEmail || '');
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [errorMsg, setErrorMsg] = useState('');
  const [successMsg, setSuccessMsg] = useState('');

  useEffect(() => {
    cloudSecurityService
      .fetchStatus()
      .then((s) => {
        setSavedEmail(s.recoveryEmail);
        setEmailInput(s.recoveryEmail || '');
      })
      .catch(() => {});
  }, []);

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    const clean = emailInput.trim();
    if (!clean || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(clean)) {
      setErrorMsg(t('welcome.err_invalid_email', 'Некорректный адрес почты'));
      return;
    }
    setIsSubmitting(true);
    setErrorMsg('');
    setSuccessMsg('');
    try {
      await cloudSecurityService.setRecoveryEmail(clean);
      setSavedEmail(clean.toLowerCase());
      setSuccessMsg(t('cloudSecurity.email_saved', 'Почта для восстановления привязана'));
    } catch {
      setErrorMsg(t('welcome.err_server', 'Ошибка сервера'));
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleUnlink = async () => {
    setIsSubmitting(true);
    setErrorMsg('');
    setSuccessMsg('');
    try {
      await cloudSecurityService.setRecoveryEmail(null);
      setSavedEmail(null);
      setEmailInput('');
      setSuccessMsg(t('cloudSecurity.email_removed', 'Почта отвязана'));
    } catch {
      setErrorMsg(t('welcome.err_server', 'Ошибка сервера'));
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <motion.div initial={{ opacity: 0 }} animate={{ opacity: 1 }} transition={{ duration: 0.16 }} style={{ padding: '0 0 32px' }}>
      <form onSubmit={handleSave}>
        <div style={{ marginBottom: 20 }}>
          <div style={{ fontSize: 12, fontWeight: 600, color: MD3.onSurfaceVar, padding: '0 20px', marginBottom: 8 }}>
            {t('cloudSecurity.recovery_email_title', 'Почта для восстановления')}
          </div>
          <Block style={{ padding: '18px 20px', gap: 14 }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
              <Mail size={18} style={{ color: 'var(--accent-color, #9b7dd4)', flexShrink: 0 }} />
              <div style={{ fontSize: 13, color: MD3.onSurfaceVar, lineHeight: 1.45 }}>
                {t('cloudSecurity.recovery_email_hint', 'Почта сохраняется для будущего восстановления облачного пароля. Подтверждение кодом на почту временно недоступно.')}
              </div>
            </div>

            <input
              type="email"
              value={emailInput}
              onChange={(e) => setEmailInput(e.target.value)}
              placeholder={t('welcome.recovery_email_placeholder', 'name@example.com')}
              aria-label={t('cloudSecurity.recovery_email_title', 'Почта для восстановления')}
              style={{
                width: '100%',
                height: 42,
                borderRadius: 10,
                border: '1px solid var(--border-color, rgba(255,255,255,0.12))',
                backgroundColor: 'rgba(255,255,255,0.04)',
                color: MD3.onSurface,
                padding: '0 12px',
                fontSize: 14,
                outline: 'none',
                boxSizing: 'border-box',
              }}
            />

            {errorMsg && <div style={{ fontSize: 12.5, color: '#ff595a' }}>{errorMsg}</div>}
            {successMsg && <div style={{ fontSize: 12.5, color: '#10b981' }}>{successMsg}</div>}

            <div style={{ display: 'flex', gap: 10 }}>
              <button
                type="submit"
                disabled={isSubmitting}
                aria-label={savedEmail ? t('cloudSecurity.update_email', 'Обновить почту') : t('cloudSecurity.link_email', 'Привязать почту')}
                style={{
                  flex: 1,
                  height: 42,
                  borderRadius: 10,
                  border: 'none',
                  backgroundColor: 'var(--accent-color, #5c54e5)',
                  color: '#ffffff',
                  fontSize: 14,
                  fontWeight: 600,
                  cursor: 'pointer',
                }}
              >
                {savedEmail ? t('cloudSecurity.update_email', 'Обновить почту') : t('cloudSecurity.link_email', 'Привязать почту')}
              </button>

              {savedEmail && (
                <button
                  type="button"
                  disabled={isSubmitting}
                  onClick={handleUnlink}
                  aria-label={t('cloudSecurity.unlink_email', 'Отвязать')}
                  style={{
                    height: 42,
                    padding: '0 14px',
                    borderRadius: 10,
                    border: 'none',
                    backgroundColor: 'rgba(239, 68, 68, 0.14)',
                    color: '#ff595a',
                    fontSize: 13.5,
                    fontWeight: 600,
                    cursor: 'pointer',
                  }}
                >
                  {t('cloudSecurity.unlink_email', 'Отвязать')}
                </button>
              )}
            </div>
          </Block>
        </div>
      </form>
    </motion.div>
  );
};

export const SeedPhraseSettingsScreen: React.FC = () => {
  const { t } = useTranslation();
  const recoveryKey = useAuthStore((s) => s.recoveryKey) || '';
  const setRecoveryKey = useAuthStore((s) => s.setRecoveryKey);
  const masterSeed = useAuthStore((s) => s.masterSeed) || '';
  const nickname = useAuthStore((s) => s.nickname) || '';
  const publicId = useChatStore((s) => s.myCode) || useAuthStore((s) => s.numericId) || '';
  const [revealed, setRevealed] = useState(false);
  const [copied, setCopied] = useState(false);
  const [isExporting, setIsExporting] = useState(false);

  useEffect(() => {
    accountSyncService.ensureMasterSeed();
    if (!recoveryKey) {
      generateMnemonic()
        .then((m) => setRecoveryKey(m))
        .catch(() => {});
    }
  }, [recoveryKey, setRecoveryKey]);

  const words = recoveryKey.split(/\s+/).filter(Boolean);

  const handleCopy = async () => {
    if (!recoveryKey) return;
    try {
      await navigator.clipboard.writeText(recoveryKey);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {}
  };

  const handleExportPdf = async () => {
    if (words.length === 0 || isExporting) return;
    setIsExporting(true);
    try {
      const api = (window as any).orbita;
      if (api?.exportSeedPdf) {
        const res = await api.exportSeedPdf({
          words,
          masterSeed,
          nickname,
          publicId,
          title: t('cloudSecurity.seed_pdf_title', 'Сид-фраза восстановления orBIT'),
          warning: t('cloudSecurity.seed_pdf_warning', 'Храните этот документ в надёжном месте. Любой, у кого есть эти слова, сможет получить доступ к вашему аккаунту.'),
        });
        if (res?.success) {
          useToastStore.getState().showToast(t('cloudSecurity.seed_pdf_saved', 'Сид-фраза сохранена в PDF'));
        }
      } else {
        window.print();
      }
    } catch {
      useToastStore.getState().showToast(t('common.error', 'Ошибка'));
    } finally {
      setIsExporting(false);
    }
  };

  return (
    <motion.div initial={{ opacity: 0 }} animate={{ opacity: 1 }} transition={{ duration: 0.16 }} style={{ padding: '0 0 32px' }}>
      <div style={{ marginBottom: 20 }}>
        <div style={{ fontSize: 12, fontWeight: 600, color: MD3.onSurfaceVar, padding: '0 20px', marginBottom: 8 }}>
          {t('cloudSecurity.seed_phrases_title', 'Сид-фразы восстановления')}
        </div>
        <Block style={{ padding: '18px 20px', gap: 14 }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
            <KeyRound size={18} style={{ color: 'var(--accent-color, #9b7dd4)', flexShrink: 0 }} />
            <div style={{ fontSize: 13, color: MD3.onSurfaceVar, lineHeight: 1.45 }}>
              {t('cloudSecurity.seed_phrases_desc', 'Секретная фраза из 12 слов для восстановления доступа к аккаунту. Вы можете сохранить её в PDF.')}
            </div>
          </div>

          <div
            style={{
              display: 'grid',
              gridTemplateColumns: 'repeat(3, minmax(0, 1fr))',
              gap: 8,
              filter: revealed ? 'none' : 'blur(6px)',
              transition: 'filter 0.2s ease',
              userSelect: revealed ? 'text' : 'none',
            }}
          >
            {words.map((word, idx) => (
              <div
                key={idx}
                style={{
                  padding: '8px 10px',
                  borderRadius: 10,
                  backgroundColor: 'rgba(255, 255, 255, 0.05)',
                  border: '1px solid rgba(255, 255, 255, 0.08)',
                  fontSize: 12.5,
                  fontFamily: 'monospace',
                  color: MD3.onSurface,
                  display: 'flex',
                  gap: 6,
                }}
              >
                <span style={{ color: MD3.onSurfaceVar }}>{idx + 1}.</span>
                <span style={{ fontWeight: 600 }}>{word}</span>
              </div>
            ))}
          </div>

          <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
            <button
              type="button"
              onClick={() => setRevealed((v) => !v)}
              aria-label={revealed ? t('cloudSecurity.hide_phrase', 'Скрыть') : t('cloudSecurity.show_phrase', 'Показать фразу')}
              style={{
                height: 40,
                padding: '0 14px',
                borderRadius: 10,
                border: 'none',
                backgroundColor: 'rgba(255, 255, 255, 0.08)',
                color: MD3.onSurface,
                fontSize: 13,
                fontWeight: 600,
                cursor: 'pointer',
              }}
            >
              {revealed ? t('cloudSecurity.hide_phrase', 'Скрыть') : t('cloudSecurity.show_phrase', 'Показать фразу')}
            </button>

            <button
              type="button"
              onClick={handleCopy}
              aria-label={t('common.copy', 'Копировать')}
              style={{
                height: 40,
                padding: '0 14px',
                borderRadius: 10,
                border: 'none',
                backgroundColor: 'rgba(255, 255, 255, 0.08)',
                color: copied ? '#10b981' : MD3.onSurface,
                fontSize: 13,
                fontWeight: 600,
                cursor: 'pointer',
                display: 'flex',
                alignItems: 'center',
                gap: 6,
              }}
            >
              {copied ? <Check size={15} /> : <Copy size={15} />}
              <span>{copied ? t('common.copied', 'Скопировано') : t('common.copy', 'Копировать')}</span>
            </button>

            <button
              type="button"
              disabled={isExporting || words.length === 0}
              onClick={handleExportPdf}
              aria-label={t('cloudSecurity.save_pdf', 'Сохранить в PDF')}
              style={{
                flex: 1,
                minWidth: 150,
                height: 40,
                padding: '0 14px',
                borderRadius: 10,
                border: 'none',
                backgroundColor: 'var(--accent-color, #5c54e5)',
                color: '#ffffff',
                fontSize: 13.5,
                fontWeight: 600,
                cursor: 'pointer',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                gap: 8,
              }}
            >
              <FileDown size={16} />
              <span>{isExporting ? t('common.loading', 'Сохранение...') : t('cloudSecurity.save_pdf', 'Сохранить в PDF')}</span>
            </button>
          </div>
        </Block>
      </div>
    </motion.div>
  );
};
