import React, { useState, useEffect } from 'react';
import { useTranslation } from 'react-i18next';
import { useShallow } from 'zustand/react/shallow';
import {
  ChevronRight,
  Laptop,
  Lock,
  Mail,
  KeyRound,
  ShieldCheck,
  Usb,
  EyeOff,
  HardDrive,
} from 'lucide-react';
import { useChatStore } from '../../store/useChatStore';
import { securityService } from '../../services/securityService';
import { orbitaKeyService } from '../../services/orbitaKeyService';
import { cloudSecurityService } from '../../services/cloudSecurityService';
import { MD3, Block, M3Switch, TgIconBackdrop, TgIslandTitle, TgRow } from './SettingsShared';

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
    <div style={{ padding: '4px 0 32px' }}>
      <div style={{ marginBottom: 20 }}>
        <TgIslandTitle>{t('security.group_title', 'Безопасность')}</TgIslandTitle>
        <Block>
          {onOpenDevices && (
            <TgRow
              onClick={onOpenDevices}
              ariaLabel={t('devices.menu_title', 'Устройства')}
              before={
                <TgIconBackdrop color="blue">
                  <Laptop size={17} />
                </TgIconBackdrop>
              }
              title={t('devices.menu_title', 'Устройства')}
              after={
                <>
                  <span>{devicesCount !== null ? `${devicesCount} / 3` : '3'}</span>
                  <ChevronRight size={18} style={{ opacity: 0.6 }} />
                </>
              }
            />
          )}

          {onOpenCloudPassword && (
            <TgRow
              onClick={onOpenCloudPassword}
              ariaLabel={t('cloudSecurity.cloud_password_title', 'Облачный пароль')}
              before={
                <TgIconBackdrop color="orange">
                  <Lock size={17} />
                </TgIconBackdrop>
              }
              title={t('cloudSecurity.cloud_password_title', 'Облачный пароль')}
              after={
                <>
                  <span style={hasCloudPassword ? { color: '#10b981' } : undefined}>
                    {hasCloudPassword ? t('cloudSecurity.status_set', 'Установлен') : t('common.off', 'Выкл')}
                  </span>
                  <ChevronRight size={18} style={{ opacity: 0.6 }} />
                </>
              }
            />
          )}

          {onOpenRecoveryEmail && (
            <TgRow
              onClick={onOpenRecoveryEmail}
              ariaLabel={t('cloudSecurity.recovery_email_title', 'Почта для восстановления')}
              before={
                <TgIconBackdrop color="green">
                  <Mail size={17} />
                </TgIconBackdrop>
              }
              title={t('cloudSecurity.recovery_email_title', 'Почта для восстановления')}
              after={
                <>
                  <span style={{ maxWidth: 130, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                    {recoveryEmail || t('common.off', 'Выкл')}
                  </span>
                  <ChevronRight size={18} style={{ opacity: 0.6 }} />
                </>
              }
            />
          )}

          {onOpenSeedPhrase && (
            <TgRow
              onClick={onOpenSeedPhrase}
              ariaLabel={t('cloudSecurity.seed_phrases_title', 'Сид-фразы восстановления')}
              before={
                <TgIconBackdrop color="purple">
                  <KeyRound size={17} />
                </TgIconBackdrop>
              }
              title={t('cloudSecurity.seed_phrases_title', 'Сид-фразы восстановления')}
              after={
                <>
                  <span>PDF</span>
                  <ChevronRight size={18} style={{ opacity: 0.6 }} />
                </>
              }
            />
          )}

          <TgRow
            onClick={onOpenPassword}
            ariaLabel={t('security.passcode_title', 'Код-пароль')}
            before={
              <TgIconBackdrop color="red">
                <ShieldCheck size={17} />
              </TgIconBackdrop>
            }
            title={t('security.passcode_title', 'Код-пароль')}
            after={
              <>
                <span style={isPasswordSet ? { color: '#10b981' } : undefined}>
                  {isPasswordSet ? t('common.on', 'Вкл') : t('common.off', 'Выкл')}
                </span>
                <ChevronRight size={18} style={{ opacity: 0.6 }} />
              </>
            }
          />

          {onOpenOrbitaKey && (
            <TgRow
              onClick={onOpenOrbitaKey}
              ariaLabel={t('security.orbita_key_title', 'Orbita Key (USB-флешка)')}
              before={
                <TgIconBackdrop color="gray">
                  <Usb size={17} />
                </TgIconBackdrop>
              }
              title={t('security.orbita_key_title', 'Orbita Key (USB-флешка)')}
              after={
                <>
                  {isKeyConfigured && <span style={{ color: '#10b981' }}>{t('security.orbita_key_active', 'Активен')}</span>}
                  <ChevronRight size={18} style={{ opacity: 0.6 }} />
                </>
              }
            />
          )}

          <TgRow
            isStatic
            before={
              <TgIconBackdrop color="blue">
                <EyeOff size={17} />
              </TgIconBackdrop>
            }
            title={t('settings.screen_protection')}
            subtitle={t('settings.screen_protection_desc')}
            after={<M3Switch checked={screenProtectionEnabled} onChange={handleToggleScreenProtection} />}
          />
        </Block>
      </div>

      <div style={{ marginBottom: 20 }}>
        <TgIslandTitle>{t('settings.communication_group', 'Общение')}</TgIslandTitle>
        <Block>
          <TgRow
            isStatic
            title={t('settings.voice_calls')}
            subtitle={t('settings.voice_calls_desc')}
            after={<M3Switch checked={voiceCallsEnabled} onChange={() => setVoiceCallsEnabled(!voiceCallsEnabled)} />}
          />
          <TgRow
            isStatic
            title={t('settings.read_receipts_title')}
            subtitle={t('settings.read_receipts_desc')}
            after={<M3Switch checked={readReceiptsEnabled} onChange={() => setReadReceiptsEnabled(!readReceiptsEnabled)} />}
          />
          <TgRow
            isStatic
            title={t('settings.typing_indicators_title')}
            subtitle={t('settings.typing_indicators_desc')}
            after={<M3Switch checked={typingIndicatorsEnabled} onChange={() => setTypingIndicatorsEnabled(!typingIndicatorsEnabled)} />}
          />
          <TgRow
            isStatic
            title={t('settings.link_previews_title', 'Предпросмотр ссылок')}
            subtitle={t('settings.link_previews_desc', 'Генерировать предпросмотр для отправляемых ссылок (анонимно на стороне отправителя)')}
            after={<M3Switch checked={linkPreviewsEnabled} onChange={() => setLinkPreviewsEnabled(!linkPreviewsEnabled)} />}
          />
          <TgRow
            isStatic
            title={t('settings.anonymous_forwarding_title', 'Анонимная пересылка')}
            subtitle={t('settings.anonymous_forwarding_desc', 'Скрывать имя и ссылку на профиль автора при пересылке сообщений')}
            after={<M3Switch checked={anonymousForwardingEnabled} onChange={() => setAnonymousForwardingEnabled(!anonymousForwardingEnabled)} />}
          />
        </Block>
      </div>

      {onOpenBackup && (
        <div style={{ marginBottom: 20 }}>
          <TgIslandTitle>{t('backup.main_group_title', 'Резервное копирование')}</TgIslandTitle>
          <Block>
            <TgRow
              onClick={onOpenBackup}
              ariaLabel={t('backup.create_title', 'Создать резервную копию')}
              before={
                <TgIconBackdrop color="purple">
                  <HardDrive size={17} />
                </TgIconBackdrop>
              }
              title={t('backup.create_title', 'Создать резервную копию')}
              subtitle={t('backup.create_desc', 'Зашифровать аккаунт, настройки и список чатов секретной фразой из 12 слов.')}
              after={<ChevronRight size={18} style={{ color: MD3.onSurfaceVar }} />}
            />
          </Block>
        </div>
      )}
    </div>
  );
});
