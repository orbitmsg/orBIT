import React, { useState, useEffect } from 'react';
import { useTranslation } from 'react-i18next';
import { useShallow } from 'zustand/react/shallow';
import { ChevronRight } from 'lucide-react';
import { useChatStore } from '../../store/useChatStore';
import { securityService } from '../../services/securityService';
import { orbitaKeyService } from '../../services/orbitaKeyService';
import { cloudSecurityService } from '../../services/cloudSecurityService';
import { MD3, Block, M3Switch } from './SettingsShared';
export const PrivacySettingsScreen = React.memo(({
  onOpenPassword,
  onOpenBackup,
  onOpenOrbitaKey,
  onOpenDevices,
  onOpenCloudPassword,
  onOpenRecoveryEmail,
  onOpenSeedPhrase,
}: {
  onOpenPassword: () => void;
  onOpenBackup?: () => void;
  onOpenOrbitaKey?: () => void;
  onOpenDevices?: () => void;
  onOpenCloudPassword?: () => void;
  onOpenRecoveryEmail?: () => void;
  onOpenSeedPhrase?: () => void;
}) => {
  const { t } = useTranslation();
  const {
    voiceCallsEnabled,
    setVoiceCallsEnabled,
    readReceiptsEnabled,
    setReadReceiptsEnabled,
    typingIndicatorsEnabled,
    setTypingIndicatorsEnabled,
    linkPreviewsEnabled,
    setLinkPreviewsEnabled,
    anonymousForwardingEnabled,
    setAnonymousForwardingEnabled,
    screenProtectionEnabled,
    setScreenProtectionEnabled,
  } = useChatStore(useShallow((s) => ({
    voiceCallsEnabled: s.voiceCallsEnabled,
    setVoiceCallsEnabled: s.setVoiceCallsEnabled,
    readReceiptsEnabled: s.readReceiptsEnabled,
    setReadReceiptsEnabled: s.setReadReceiptsEnabled,
    typingIndicatorsEnabled: s.typingIndicatorsEnabled,
    setTypingIndicatorsEnabled: s.setTypingIndicatorsEnabled,
    linkPreviewsEnabled: s.linkPreviewsEnabled,
    setLinkPreviewsEnabled: s.setLinkPreviewsEnabled,
    anonymousForwardingEnabled: s.anonymousForwardingEnabled,
    setAnonymousForwardingEnabled: s.setAnonymousForwardingEnabled,
    screenProtectionEnabled: s.screenProtectionEnabled,
    setScreenProtectionEnabled: s.setScreenProtectionEnabled,
  })));

  const [isPasswordSet, setIsPasswordSet] = useState(() => securityService.isPasswordSet());
  const [isKeyConfigured, setIsKeyConfigured] = useState(() => orbitaKeyService.isKeyConfigured());
  const [hasCloudPassword, setHasCloudPassword] = useState(() => cloudSecurityService.getCachedStatus().hasCloudPassword);
  const [recoveryEmail, setRecoveryEmail] = useState<string | null>(() => cloudSecurityService.getCachedStatus().recoveryEmail);
  const [devicesCount, setDevicesCount] = useState<number | null>(null);

  useEffect(() => {
    setIsPasswordSet(securityService.isPasswordSet());
    setIsKeyConfigured(orbitaKeyService.isKeyConfigured());
    cloudSecurityService
      .fetchStatus()
      .then((s) => {
        setHasCloudPassword(s.hasCloudPassword);
        setRecoveryEmail(s.recoveryEmail);
      })
      .catch(() => {});
    cloudSecurityService
      .fetchDevices()
      .then((d) => setDevicesCount(d.devices.length))
      .catch(() => {});
  }, []);

  const handleToggleScreenProtection = async () => {
    const nextVal = !screenProtectionEnabled;
    setScreenProtectionEnabled(nextVal);
    if (typeof window !== 'undefined' && window.orbita?.setScreenProtection) {
      await window.orbita.setScreenProtection(nextVal);
    }
  };

  return (
    <div style={{ padding: '0 0 32px' }}>
      <div style={{ marginBottom: 24 }}>
        <div style={{
          fontSize: 12,
          fontWeight: 600,
          color: MD3.onSurfaceVar,
          padding: '0 20px',
          marginBottom: 8,
        }}>
          {t('settings.voice_calls_group', 'Звонки')}
        </div>
        <Block>
          <div style={{
            padding: '16px 20px',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
          }}>
            <div style={{ flex: 1, minWidth: 0 }}>
              <div style={{ fontSize: 14, fontWeight: 600, color: MD3.onSurface }}>{t('settings.voice_calls')}</div>
              <div style={{ fontSize: 12, color: MD3.onSurfaceVar, marginTop: 2 }}>{t('settings.voice_calls_desc')}</div>
            </div>
            <M3Switch checked={voiceCallsEnabled} onChange={() => setVoiceCallsEnabled(!voiceCallsEnabled)} />
          </div>
        </Block>
      </div>

      <div style={{ marginBottom: 24 }}>
        <div style={{
          fontSize: 12,
          fontWeight: 600,
          color: MD3.onSurfaceVar,
          padding: '0 20px',
          marginBottom: 8,
        }}>
          {t('settings.communication_group', 'Общение')}
        </div>
        <Block>
          <div style={{
            padding: '16px 20px',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
          }}>
            <div style={{ flex: 1, minWidth: 0 }}>
              <div style={{ fontSize: 14, fontWeight: 600, color: MD3.onSurface }}>{t('settings.read_receipts_title')}</div>
              <div style={{ fontSize: 12, color: MD3.onSurfaceVar, marginTop: 2 }}>{t('settings.read_receipts_desc')}</div>
            </div>
            <M3Switch checked={readReceiptsEnabled} onChange={() => setReadReceiptsEnabled(!readReceiptsEnabled)} />
          </div>

          <div style={{
            padding: '16px 20px',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
          }}>
            <div style={{ flex: 1, minWidth: 0 }}>
              <div style={{ fontSize: 14, fontWeight: 600, color: MD3.onSurface }}>{t('settings.typing_indicators_title')}</div>
              <div style={{ fontSize: 12, color: MD3.onSurfaceVar, marginTop: 2 }}>{t('settings.typing_indicators_desc')}</div>
            </div>
            <M3Switch checked={typingIndicatorsEnabled} onChange={() => setTypingIndicatorsEnabled(!typingIndicatorsEnabled)} />
          </div>

          <div style={{
            padding: '16px 20px',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
          }}>
            <div style={{ flex: 1, minWidth: 0 }}>
              <div style={{ fontSize: 14, fontWeight: 600, color: MD3.onSurface }}>{t('settings.link_previews_title', 'Предпросмотр ссылок')}</div>
              <div style={{ fontSize: 12, color: MD3.onSurfaceVar, marginTop: 2 }}>{t('settings.link_previews_desc', 'Генерировать предпросмотр для отправляемых ссылок (анонимно на стороне отправителя)')}</div>
            </div>
            <M3Switch checked={linkPreviewsEnabled} onChange={() => setLinkPreviewsEnabled(!linkPreviewsEnabled)} />
          </div>

          <div style={{
            padding: '16px 20px',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
          }}>
            <div style={{ flex: 1, minWidth: 0 }}>
              <div style={{ fontSize: 14, fontWeight: 600, color: MD3.onSurface }}>{t('settings.anonymous_forwarding_title', 'Анонимная пересылка')}</div>
              <div style={{ fontSize: 12, color: MD3.onSurfaceVar, marginTop: 2 }}>{t('settings.anonymous_forwarding_desc', 'Скрывать имя и ссылку на профиль автора при пересылке сообщений')}</div>
            </div>
            <M3Switch checked={anonymousForwardingEnabled} onChange={() => setAnonymousForwardingEnabled(!anonymousForwardingEnabled)} />
          </div>
        </Block>
      </div>

      <div style={{ marginBottom: 24 }}>
        <div style={{
          fontSize: 12,
          fontWeight: 600,
          color: MD3.onSurfaceVar,
          padding: '0 20px',
          marginBottom: 8,
        }}>
          {t('security.group_title', 'Безопасность')}
        </div>
        <Block>
          {onOpenDevices && (
            <div
              onClick={onOpenDevices}
              style={{
                padding: '14px 14px',
                borderRadius: '10px',
                margin: '2px 6px',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'space-between',
                cursor: 'pointer',
                transition: 'background 150ms',
                backgroundColor: 'transparent',
                boxSizing: 'border-box',
              }}
              onMouseEnter={e => (e.currentTarget.style.backgroundColor = 'rgba(202,196,208,0.08)')}
              onMouseLeave={e => (e.currentTarget.style.backgroundColor = 'transparent')}
            >
              <div style={{ flex: 1, minWidth: 0 }}>
                <div style={{ fontSize: 14, fontWeight: 600, color: MD3.onSurface, display: 'flex', alignItems: 'center', gap: 8 }}>
                  <span>{t('devices.menu_title', 'Устройства')}</span>
                  {devicesCount !== null && (
                    <span style={{ fontSize: 11, padding: '2px 8px', borderRadius: 999, backgroundColor: 'rgba(124, 58, 237, 0.14)', color: 'var(--accent-color, #9b7dd4)', fontWeight: 600 }}>
                      {devicesCount} / 3
                    </span>
                  )}
                </div>
                <div style={{ fontSize: 12, color: MD3.onSurfaceVar, marginTop: 2 }}>
                  {t('devices.menu_subtitle', 'Активные сеансы (до 3 устройств, главное через 96 ч.)')}
                </div>
              </div>
              <ChevronRight size={20} style={{ color: MD3.onSurfaceVar }} />
            </div>
          )}

          {onOpenCloudPassword && (
            <div
              onClick={onOpenCloudPassword}
              style={{
                padding: '14px 14px',
                borderRadius: '10px',
                margin: '2px 6px',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'space-between',
                cursor: 'pointer',
                transition: 'background 150ms',
                backgroundColor: 'transparent',
                boxSizing: 'border-box',
              }}
              onMouseEnter={e => (e.currentTarget.style.backgroundColor = 'rgba(202,196,208,0.08)')}
              onMouseLeave={e => (e.currentTarget.style.backgroundColor = 'transparent')}
            >
              <div style={{ flex: 1, minWidth: 0 }}>
                <div style={{ fontSize: 14, fontWeight: 600, color: MD3.onSurface, display: 'flex', alignItems: 'center', gap: 8 }}>
                  <span>{t('cloudSecurity.cloud_password_title', 'Облачный пароль')}</span>
                  {hasCloudPassword && (
                    <span style={{ fontSize: 11, padding: '2px 8px', borderRadius: 999, backgroundColor: 'rgba(16, 185, 129, 0.15)', color: '#10b981', fontWeight: 600 }}>
                      {t('cloudSecurity.status_set', 'Установлен')}
                    </span>
                  )}
                </div>
                <div style={{ fontSize: 12, color: MD3.onSurfaceVar, marginTop: 2 }}>
                  {hasCloudPassword
                    ? t('cloudSecurity.cloud_password_set_desc', 'Можно изменить или удалить облачный пароль.')
                    : t('cloudSecurity.cloud_password_not_set_desc', 'Поставьте пароль для входа с другого устройства.')}
                </div>
              </div>
              <ChevronRight size={20} style={{ color: MD3.onSurfaceVar }} />
            </div>
          )}

          {onOpenRecoveryEmail && (
            <div
              onClick={onOpenRecoveryEmail}
              style={{
                padding: '14px 14px',
                borderRadius: '10px',
                margin: '2px 6px',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'space-between',
                cursor: 'pointer',
                transition: 'background 150ms',
                backgroundColor: 'transparent',
                boxSizing: 'border-box',
              }}
              onMouseEnter={e => (e.currentTarget.style.backgroundColor = 'rgba(202,196,208,0.08)')}
              onMouseLeave={e => (e.currentTarget.style.backgroundColor = 'transparent')}
            >
              <div style={{ flex: 1, minWidth: 0 }}>
                <div style={{ fontSize: 14, fontWeight: 600, color: MD3.onSurface }}>
                  {t('cloudSecurity.recovery_email_title', 'Почта для восстановления')}
                </div>
                <div style={{ fontSize: 12, color: MD3.onSurfaceVar, marginTop: 2 }}>
                  {recoveryEmail || t('cloudSecurity.recovery_email_not_set', 'Не привязана. Можно привязать в любое время.')}
                </div>
              </div>
              <ChevronRight size={20} style={{ color: MD3.onSurfaceVar }} />
            </div>
          )}

          {onOpenSeedPhrase && (
            <div
              onClick={onOpenSeedPhrase}
              style={{
                padding: '14px 14px',
                borderRadius: '10px',
                margin: '2px 6px',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'space-between',
                cursor: 'pointer',
                transition: 'background 150ms',
                backgroundColor: 'transparent',
                boxSizing: 'border-box',
              }}
              onMouseEnter={e => (e.currentTarget.style.backgroundColor = 'rgba(202,196,208,0.08)')}
              onMouseLeave={e => (e.currentTarget.style.backgroundColor = 'transparent')}
            >
              <div style={{ flex: 1, minWidth: 0 }}>
                <div style={{ fontSize: 14, fontWeight: 600, color: MD3.onSurface }}>
                  {t('cloudSecurity.seed_phrases_title', 'Сид-фразы восстановления')}
                </div>
                <div style={{ fontSize: 12, color: MD3.onSurfaceVar, marginTop: 2 }}>
                  {t('cloudSecurity.seed_phrases_short', 'Просмотр 12 слов и сохранение в PDF')}
                </div>
              </div>
              <ChevronRight size={20} style={{ color: MD3.onSurfaceVar }} />
            </div>
          )}

          <div
            onClick={onOpenPassword}
            style={{
              padding: '14px 14px',
              borderRadius: '10px',
              margin: '2px 6px',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'space-between',
              cursor: 'pointer',
              transition: 'background 150ms',
              backgroundColor: 'transparent',
              boxSizing: 'border-box',
            }}
            onMouseEnter={e => (e.currentTarget.style.backgroundColor = 'rgba(202,196,208,0.08)')}
            onMouseLeave={e => (e.currentTarget.style.backgroundColor = 'transparent')}
          >
            <div style={{ flex: 1, minWidth: 0 }}>
              <div style={{ fontSize: 14, fontWeight: 600, color: MD3.onSurface }}>
                {t('security.passcode_title', 'Код-пароль')}
              </div>
              <div style={{ fontSize: 12, color: MD3.onSurfaceVar, marginTop: 2 }}>
                {isPasswordSet
                  ? t('security.passcode_set_desc', 'Установлен. Можно изменить или удалить.')
                  : t('security.passcode_not_set_desc', 'Можно поставить от 1 символа и более.')}
              </div>
            </div>
            <ChevronRight size={20} style={{ color: MD3.onSurfaceVar }} />
          </div>
          <div
            onClick={onOpenOrbitaKey}
            style={{
              padding: '14px 14px',
              borderRadius: '10px',
              margin: '2px 6px',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'space-between',
              cursor: 'pointer',
              transition: 'background 150ms',
              backgroundColor: 'transparent',
              boxSizing: 'border-box',
            }}
            onMouseEnter={e => (e.currentTarget.style.backgroundColor = 'rgba(202,196,208,0.08)')}
            onMouseLeave={e => (e.currentTarget.style.backgroundColor = 'transparent')}
          >
            <div style={{ flex: 1, minWidth: 0 }}>
              <div style={{ fontSize: 14, fontWeight: 600, color: MD3.onSurface, display: 'flex', alignItems: 'center', gap: 8 }}>
                <span>{t('security.orbita_key_title', 'Orbita Key (USB-флешка)')}</span>
                {isKeyConfigured && (
                  <span style={{ fontSize: 11, padding: '2px 8px', borderRadius: 999, backgroundColor: 'rgba(16, 185, 129, 0.15)', color: '#10b981', fontWeight: 600 }}>
                    {t('security.orbita_key_active', 'Активен')}
                  </span>
                )}
              </div>
              <div style={{ fontSize: 12, color: MD3.onSurfaceVar, marginTop: 2 }}>
                {isKeyConfigured
                  ? t('security.orbita_key_subtitle_configured', 'Ключ привязан. Разблокировка по флешке настроена.')
                  : t('security.orbita_key_subtitle_not_configured', 'Настроить разблокировку с помощью USB-накопителя.')}
              </div>
            </div>
            <ChevronRight size={20} style={{ color: MD3.onSurfaceVar }} />
          </div>
          <div style={{
            padding: '14px 14px',
            margin: '2px 6px',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            boxSizing: 'border-box',
          }}>
            <div style={{ flex: 1, minWidth: 0 }}>
              <div style={{ fontSize: 14, fontWeight: 600, color: MD3.onSurface }}>
                {t('settings.screen_protection')}
              </div>
              <div style={{ fontSize: 12, color: MD3.onSurfaceVar, marginTop: 2 }}>
                {t('settings.screen_protection_desc')}
              </div>
            </div>
            <M3Switch checked={screenProtectionEnabled} onChange={handleToggleScreenProtection} />
          </div>
        </Block>
      </div>

      <div style={{ marginBottom: 24 }}>
        <div style={{
          fontSize: 12,
          fontWeight: 600,
          color: MD3.onSurfaceVar,
          padding: '0 20px',
          marginBottom: 8,
        }}>
          {t('backup.main_group_title', 'Резервное копирование')}
        </div>
        <Block>
          <div
            onClick={onOpenBackup}
            style={{
              padding: '14px 14px',
              borderRadius: '10px',
              margin: '2px 6px',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'space-between',
              cursor: 'pointer',
              transition: 'background 150ms',
              backgroundColor: 'transparent',
              boxSizing: 'border-box',
            }}
            onMouseEnter={e => (e.currentTarget.style.backgroundColor = 'rgba(202,196,208,0.08)')}
            onMouseLeave={e => (e.currentTarget.style.backgroundColor = 'transparent')}
          >
            <div style={{ flex: 1, minWidth: 0 }}>
              <div style={{ fontSize: 14, fontWeight: 600, color: MD3.onSurface }}>
                {t('backup.create_title', 'Создать резервную копию')}
              </div>
              <div style={{ fontSize: 12, color: MD3.onSurfaceVar, marginTop: 2 }}>
                {t('backup.create_desc', 'Зашифровать аккаунт, настройки и список чатов секретной фразой из 12 слов.')}
              </div>
            </div>
            <ChevronRight size={20} style={{ color: MD3.onSurfaceVar }} />
          </div>
        </Block>
      </div>
    </div>
  );
});
