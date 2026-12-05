import React, { useCallback, useEffect, useState } from 'react';
import { motion } from 'framer-motion';
import { useTranslation } from 'react-i18next';
import { Loader2, LogOut, Ban } from 'lucide-react';
import { cloudSecurityService, type AccountDeviceSession } from '../../services/cloudSecurityService';
import { useAccountStore } from '../../services/accountManager';
import { useToastStore } from '../../store/useToastStore';
import {
  Block,
  TgIconBackdrop,
  TgIslandTitle,
  TgIslandDescription,
  TgRow,
  type TgBackdropColor,
} from './SettingsShared';

function formatDeviceLastSeen(lastSeenAt: number, isCurrent: boolean, t: (k: string, d?: any) => string): string {
  if (isCurrent) {
    return t('devices.online_now', 'в сети');
  }
  const diffMs = Math.max(0, Date.now() - lastSeenAt);
  const mins = Math.floor(diffMs / 60000);
  if (mins < 2) return t('devices.online_now', 'в сети');
  if (mins < 60) {
    return t('devices.last_seen_mins', { count: mins, defaultValue: `в сети ${mins} мин. назад` });
  }
  const hours = Math.floor(mins / 60);
  if (hours < 24) {
    return t('devices.last_seen_hours', { count: hours, defaultValue: `в сети ${hours} ч. назад` });
  }
  const days = Math.floor(hours / 24);
  if (days === 7) {
    return t('devices.last_seen_week', 'в сети неделю назад');
  }
  return t('devices.last_seen_days', { count: days, defaultValue: `в сети ${days} дн. назад` });
}

function getTgDeviceBackdrop(deviceName: string, platform: string): { color: TgBackdropColor; type: 'windows' | 'android' | 'apple' | 'linux' } {
  const hint = `${deviceName} ${platform}`.toLowerCase();
  if (hint.includes('android') || hint.includes('pixel') || hint.includes('samsung') || hint.includes('xiaomi')) {
    return { color: 'green', type: 'android' };
  }
  if (hint.includes('mac') || hint.includes('darwin') || hint.includes('iphone') || hint.includes('ipad') || hint.includes('ios')) {
    return { color: 'blue', type: 'apple' };
  }
  if (hint.includes('win')) {
    return { color: 'blue', type: 'windows' };
  }
  return { color: 'orange', type: 'linux' };
}

const TelegramOsIcon: React.FC<{ deviceName: string; platform: string }> = ({ deviceName, platform }) => {
  const { color, type } = getTgDeviceBackdrop(deviceName, platform);
  return (
    <TgIconBackdrop color={color} size={38} borderRadius={11}>
      {type === 'windows' && (
        <svg width="20" height="20" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
          <path d="M3 5.5L10.5 4.4V11.4H3V5.5ZM11.5 4.25L21 2.9V11.4H11.5V4.25ZM3 12.6H10.5V19.6L3 18.5V12.6ZM11.5 12.6H21V21.1L11.5 19.75V12.6Z" />
        </svg>
      )}
      {type === 'android' && (
        <svg width="21" height="21" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
          <path d="M17.6 9.48l1.84-3.18c.16-.31.04-.69-.26-.85-.29-.15-.65-.06-.83.22l-1.88 3.24a11.46 11.46 0 0 0-8.94 0L5.65 5.67c-.19-.28-.54-.37-.83-.22-.3.16-.42.54-.26.85l1.84 3.18C3.28 11.17 1.24 14.37 1 18h22c-.24-3.63-2.28-6.83-5.4-8.52zM7 15.25a1.25 1.25 0 1 1 0-2.5 1.25 1.25 0 0 1 0 2.5zm10 0a1.25 1.25 0 1 1 0-2.5 1.25 1.25 0 0 1 0 2.5z" />
        </svg>
      )}
      {type === 'apple' && (
        <svg width="19" height="19" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
          <path d="M18.71 19.5c-.83 1.24-1.71 2.45-3.05 2.47-1.34.03-1.77-.79-3.29-.79-1.53 0-2 .77-3.27.82-1.31.05-2.3-1.32-3.14-2.53C4.25 17 2.94 12.45 4.7 9.39c.87-1.52 2.43-2.48 4.12-2.51 1.28-.02 2.5.87 3.29.87.78 0 2.26-1.07 3.81-.91.65.03 2.47.26 3.64 1.98-.09.06-2.17 1.28-2.15 3.81.03 3.02 2.65 4.03 2.68 4.04-.03.07-.42 1.44-1.38 2.83M15.96 6.33c.68-.83 1.14-1.98 1.01-3.13-.98.04-2.17.65-2.87 1.47-.62.72-1.17 1.89-1.02 3.01 1.1.09 2.21-.53 2.88-1.35z" />
        </svg>
      )}
      {type === 'linux' && (
        <svg width="19" height="19" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
          <polyline points="4 17 10 11 4 5" />
          <line x1="12" y1="19" x2="20" y2="19" />
        </svg>
      )}
    </TgIconBackdrop>
  );
};

export const DevicesSettingsScreen: React.FC = () => {
  const { t } = useTranslation();
  const [devices, setDevices] = useState<AccountDeviceSession[]>([]);
  const [maxDevices, setMaxDevices] = useState(3);
  const [currentIsPrimary, setCurrentIsPrimary] = useState(false);
  const [currentHoursUntilPrimary, setCurrentHoursUntilPrimary] = useState(96);
  const [isLoading, setIsLoading] = useState(true);
  const [terminatingId, setTerminatingId] = useState<string | null>(null);
  const [isTerminatingAll, setIsTerminatingAll] = useState(false);

  const loadDevices = useCallback(async () => {
    setIsLoading(true);
    try {
      await cloudSecurityService.heartbeatDevice().catch(() => {});
      const data = await cloudSecurityService.fetchDevices();
      setDevices(data.devices);
      setMaxDevices(data.maxDevices || 3);
      setCurrentIsPrimary(data.currentIsPrimary);
      setCurrentHoursUntilPrimary(data.currentHoursUntilPrimary);
    } catch {
      useToastStore.getState().showToast(t('welcome.err_server', 'Ошибка сервера'));
    } finally {
      setIsLoading(false);
    }
  }, [t]);

  useEffect(() => {
    loadDevices();
  }, [loadDevices]);

  const handleTerminateOne = async (targetDeviceId: string) => {
    setTerminatingId(targetDeviceId);
    try {
      await cloudSecurityService.terminateDevice(targetDeviceId);
      setDevices((prev) => prev.filter((d) => d.deviceId !== targetDeviceId));
      useToastStore.getState().showToast(t('devices.session_ended', 'Сеанс завершён'));
    } catch (err: any) {
      const code = String(err?.message || '');
      if (code === 'NOT_PRIMARY_DEVICE') {
        useToastStore.getState().showToast(t('devices.err_not_primary', 'Только главное устройство (более 96 ч.) может завершать сеансы'));
      } else {
        useToastStore.getState().showToast(t('common.error', 'Ошибка'));
      }
    } finally {
      setTerminatingId(null);
    }
  };

  const handleTerminateAllOthers = async () => {
    setIsTerminatingAll(true);
    try {
      await cloudSecurityService.terminateAllOtherDevices();
      setDevices((prev) => prev.filter((d) => d.isCurrent));
      useToastStore.getState().showToast(t('devices.all_other_ended', 'Все остальные сеансы завершены'));
    } catch (err: any) {
      const code = String(err?.message || '');
      if (code === 'NOT_PRIMARY_DEVICE') {
        useToastStore.getState().showToast(t('devices.err_not_primary', 'Только главное устройство (более 96 ч.) может завершать сеансы'));
      } else {
        useToastStore.getState().showToast(t('common.error', 'Ошибка'));
      }
    } finally {
      setIsTerminatingAll(false);
    }
  };

  const currentDevice = devices.find((d) => d.isCurrent);
  const otherDevices = devices.filter((d) => !d.isCurrent);

  const renderDeviceRow = (device: AccountDeviceSession, showTerminate: boolean) => {
    const statusText = formatDeviceLastSeen(device.lastSeenAt, device.isCurrent, t);
    const locationPart = (device.location || '').trim();
    return (
      <TgRow
        key={device.deviceId}
        isStatic
        before={<TelegramOsIcon deviceName={device.deviceName} platform={device.platform} />}
        title={
          <span style={{ display: 'inline-flex', alignItems: 'center', gap: 8 }}>
            <span>{device.deviceName}</span>
            {device.isPrimary && (
              <span style={{ fontSize: 11, fontWeight: 600, padding: '1px 7px', borderRadius: 999, backgroundColor: 'rgba(135, 116, 225, 0.16)', color: 'var(--accent-color, #8774E1)' }}>
                {t('devices.primary_badge', 'Главное')}
              </span>
            )}
          </span>
        }
        subtitle={
          <>
            <span style={{ display: 'block', color: 'var(--text-main, #ffffff)', opacity: 0.9 }}>
              {device.appName} {device.appVersion}
            </span>
            <span style={{ display: 'block', marginTop: 2 }}>
              {locationPart ? `${locationPart} · ` : ''}
              <span style={device.isCurrent ? { color: 'var(--accent-color, #8774E1)' } : undefined}>
                {statusText}
              </span>
            </span>
          </>
        }
        after={
          showTerminate ? (
            <button
              type="button"
              disabled={terminatingId === device.deviceId}
              onClick={() => handleTerminateOne(device.deviceId)}
              aria-label={t('devices.terminate', 'Завершить')}
              style={{
                border: 'none',
                borderRadius: 10,
                padding: '6px 12px',
                backgroundColor: 'rgba(255, 89, 90, 0.12)',
                color: '#ff595a',
                fontSize: 12.5,
                fontWeight: 600,
                cursor: 'pointer',
              }}
            >
              {terminatingId === device.deviceId ? '...' : t('devices.terminate', 'Завершить')}
            </button>
          ) : undefined
        }
      />
    );
  };

  return (
    <motion.div
      initial={{ opacity: 0 }}
      animate={{ opacity: 1 }}
      transition={{ duration: 0.14 }}
      style={{ padding: '4px 0 32px' }}
    >
      {isLoading ? (
        <div style={{ display: 'flex', justifyContent: 'center', padding: '32px 0', opacity: 0.6 }}>
          <Loader2 size={22} className="animate-spin" />
        </div>
      ) : (
        <>
          {currentDevice && (
            <div style={{ marginBottom: 18 }}>
              <TgIslandTitle>{t('devices.current_device', 'Это устройство')}</TgIslandTitle>
              <Block>
                {renderDeviceRow(currentDevice, false)}
                {currentIsPrimary && otherDevices.length > 0 && (
                  <TgRow
                    isDestructive
                    before={
                      <span style={{ width: 38, display: 'flex', justifyContent: 'center' }}>
                        <Ban size={20} />
                      </span>
                    }
                    title={
                      isTerminatingAll
                        ? t('common.loading', 'Загрузка...')
                        : t('devices.terminate_all_others', 'Завершить все другие сеансы')
                    }
                    onClick={isTerminatingAll ? undefined : handleTerminateAllOthers}
                    ariaLabel={t('devices.terminate_all_others', 'Завершить все другие сеансы')}
                  />
                )}
              </Block>
            </div>
          )}

          <div style={{ marginBottom: 16 }}>
            <TgIslandTitle>
              {t('devices.other_devices_tg', { count: devices.length, max: maxDevices, defaultValue: `Активные сеансы (${devices.length} / ${maxDevices})` })}
            </TgIslandTitle>
            {otherDevices.length === 0 ? (
              <Block>
                <TgRow
                  isStatic
                  title={<span style={{ fontSize: 14, opacity: 0.65 }}>{t('devices.no_other_devices', 'Нет других активных устройств')}</span>}
                />
              </Block>
            ) : (
              <Block>{otherDevices.map((device) => renderDeviceRow(device, currentIsPrimary))}</Block>
            )}
            <TgIslandDescription>
              {currentIsPrimary
                ? t('devices.primary_info', 'Это устройство имеет статус главного (более 96 часов в аккаунте) и может завершать другие сеансы.')
                : t('devices.wait_primary_info', {
                    hours: currentHoursUntilPrimary,
                    defaultValue: `Войти можно до ${maxDevices} устройств. Статус главного появится через ${currentHoursUntilPrimary} ч. (всего 96 ч.), после чего можно будет завершать другие сеансы.`,
                  })}
            </TgIslandDescription>
          </div>

          <Block>
            <TgRow
              isDestructive
              before={
                <span style={{ width: 38, display: 'flex', justifyContent: 'center' }}>
                  <LogOut size={20} />
                </span>
              }
              title={t('settings.logout', 'Выйти из аккаунта')}
              onClick={() => useAccountStore.getState().logoutCurrentAccount()}
              ariaLabel={t('settings.logout', 'Выйти из аккаунта')}
            />
          </Block>
        </>
      )}
    </motion.div>
  );
};
