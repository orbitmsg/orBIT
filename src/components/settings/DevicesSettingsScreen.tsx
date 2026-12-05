import React, { useCallback, useEffect, useState } from 'react';
import { motion } from 'framer-motion';
import { useTranslation } from 'react-i18next';
import { Loader2, LogOut, Ban } from 'lucide-react';
import { cloudSecurityService, type AccountDeviceSession } from '../../services/cloudSecurityService';
import { useAccountStore } from '../../services/accountManager';
import { useToastStore } from '../../store/useToastStore';
import { MD3, Block } from './SettingsShared';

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

const TelegramOsIcon: React.FC<{ deviceName: string; platform: string }> = ({ deviceName, platform }) => {
  const hint = `${deviceName} ${platform}`.toLowerCase();

  if (hint.includes('win')) {
    return (
      <div
        style={{
          width: 40,
          height: 40,
          borderRadius: 10,
          backgroundColor: '#00a2ed',
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'center',
          flexShrink: 0,
        }}
      >
        <svg width="22" height="22" viewBox="0 0 24 24" fill="#ffffff" aria-hidden="true">
          <path d="M3 5.5L10.5 4.4V11.4H3V5.5ZM11.5 4.25L21 2.9V11.4H11.5V4.25ZM3 12.6H10.5V19.6L3 18.5V12.6ZM11.5 12.6H21V21.1L11.5 19.75V12.6Z" />
        </svg>
      </div>
    );
  }

  if (hint.includes('android') || hint.includes('pixel') || hint.includes('samsung') || hint.includes('xiaomi')) {
    return (
      <div
        style={{
          width: 40,
          height: 40,
          borderRadius: 10,
          backgroundColor: '#3ddc84',
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'center',
          flexShrink: 0,
        }}
      >
        <svg width="22" height="22" viewBox="0 0 24 24" fill="#ffffff" aria-hidden="true">
          <path d="M17.6 9.48l1.84-3.18c.16-.31.04-.69-.26-.85-.29-.15-.65-.06-.83.22l-1.88 3.24a11.46 11.46 0 0 0-8.94 0L5.65 5.67c-.19-.28-.54-.37-.83-.22-.3.16-.42.54-.26.85l1.84 3.18C3.28 11.17 1.24 14.37 1 18h22c-.24-3.63-2.28-6.83-5.4-8.52zM7 15.25a1.25 1.25 0 1 1 0-2.5 1.25 1.25 0 0 1 0 2.5zm10 0a1.25 1.25 0 1 1 0-2.5 1.25 1.25 0 0 1 0 2.5z" />
        </svg>
      </div>
    );
  }

  if (hint.includes('mac') || hint.includes('darwin') || hint.includes('iphone') || hint.includes('ipad') || hint.includes('ios')) {
    return (
      <div
        style={{
          width: 40,
          height: 40,
          borderRadius: 10,
          backgroundColor: '#3a3a3c',
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'center',
          flexShrink: 0,
        }}
      >
        <svg width="20" height="20" viewBox="0 0 24 24" fill="#ffffff" aria-hidden="true">
          <path d="M18.71 19.5c-.83 1.24-1.71 2.45-3.05 2.47-1.34.03-1.77-.79-3.29-.79-1.53 0-2 .77-3.27.82-1.31.05-2.3-1.32-3.14-2.53C4.25 17 2.94 12.45 4.7 9.39c.87-1.52 2.43-2.48 4.12-2.51 1.28-.02 2.5.87 3.29.87.78 0 2.26-1.07 3.81-.91.65.03 2.47.26 3.64 1.98-.09.06-2.17 1.28-2.15 3.81.03 3.02 2.65 4.03 2.68 4.04-.03.07-.42 1.44-1.38 2.83M15.96 6.33c.68-.83 1.14-1.98 1.01-3.13-.98.04-2.17.65-2.87 1.47-.62.72-1.17 1.89-1.02 3.01 1.1.09 2.21-.53 2.88-1.35z" />
        </svg>
      </div>
    );
  }

  return (
    <div
      style={{
        width: 40,
        height: 40,
        borderRadius: 10,
        backgroundColor: '#e95420',
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
        flexShrink: 0,
      }}
    >
      <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="#ffffff" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
        <polyline points="4 17 10 11 4 5" />
        <line x1="12" y1="19" x2="20" y2="19" />
      </svg>
    </div>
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
      <div
        key={device.deviceId}
        style={{
          padding: '12px 18px',
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
          gap: 14,
        }}
      >
        <div style={{ display: 'flex', alignItems: 'center', gap: 14, flex: 1, minWidth: 0 }}>
          <TelegramOsIcon deviceName={device.deviceName} platform={device.platform} />
          <div style={{ flex: 1, minWidth: 0, display: 'flex', flexDirection: 'column', gap: 2 }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: 8, minWidth: 0 }}>
              <span style={{ fontSize: 15, fontWeight: 600, color: MD3.onSurface, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                {device.deviceName}
              </span>
              {device.isPrimary && (
                <span style={{ fontSize: 11, fontWeight: 600, padding: '1px 7px', borderRadius: 999, backgroundColor: 'rgba(135, 116, 225, 0.16)', color: 'var(--accent-color, #8774E1)', flexShrink: 0 }}>
                  {t('devices.primary_badge', 'Главное')}
                </span>
              )}
            </div>
            <div style={{ fontSize: 13.5, color: MD3.onSurface, opacity: 0.9, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
              {device.appName} {device.appVersion}
            </div>
            <div style={{ fontSize: 12.5, color: MD3.onSurfaceVar, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
              {locationPart ? `${locationPart} · ` : ''}
              <span style={device.isCurrent ? { color: 'var(--accent-color, #8774E1)' } : undefined}>
                {statusText}
              </span>
            </div>
          </div>
        </div>

        {showTerminate && (
          <button
            type="button"
            disabled={terminatingId === device.deviceId}
            onClick={() => handleTerminateOne(device.deviceId)}
            aria-label={t('devices.terminate', 'Завершить')}
            style={{
              border: 'none',
              borderRadius: 10,
              padding: '7px 12px',
              backgroundColor: 'rgba(255, 89, 90, 0.12)',
              color: '#ff595a',
              fontSize: 12.5,
              fontWeight: 600,
              cursor: 'pointer',
              flexShrink: 0,
            }}
          >
            {terminatingId === device.deviceId ? '...' : t('devices.terminate', 'Завершить')}
          </button>
        )}
      </div>
    );
  };

  return (
    <motion.div
      initial={{ opacity: 0 }}
      animate={{ opacity: 1 }}
      transition={{ duration: 0.14 }}
      style={{ padding: '0 0 32px' }}
    >
      {isLoading ? (
        <div style={{ display: 'flex', justifyContent: 'center', padding: '32px 0', color: MD3.onSurfaceVar }}>
          <Loader2 size={22} className="animate-spin" />
        </div>
      ) : (
        <>
          {currentDevice && (
            <div style={{ marginBottom: 20 }}>
              <div style={{ fontSize: 13, fontWeight: 600, color: 'var(--accent-color, #8774E1)', padding: '0 20px', marginBottom: 6 }}>
                {t('devices.current_device', 'Это устройство')}
              </div>
              <Block>
                {renderDeviceRow(currentDevice, false)}
                {currentIsPrimary && otherDevices.length > 0 && (
                  <button
                    type="button"
                    disabled={isTerminatingAll}
                    onClick={handleTerminateAllOthers}
                    aria-label={t('devices.terminate_all_others', 'Завершить все другие сеансы')}
                    style={{
                      width: '100%',
                      padding: '13px 18px',
                      border: 'none',
                      borderTop: '1px solid var(--border-color, rgba(255, 255, 255, 0.06))',
                      backgroundColor: 'transparent',
                      color: '#ff595a',
                      fontSize: 14.5,
                      fontWeight: 500,
                      cursor: 'pointer',
                      display: 'flex',
                      alignItems: 'center',
                      gap: 14,
                      textAlign: 'left',
                    }}
                    onMouseEnter={(e) => (e.currentTarget.style.backgroundColor = 'rgba(255, 89, 90, 0.08)')}
                    onMouseLeave={(e) => (e.currentTarget.style.backgroundColor = 'transparent')}
                  >
                    <span style={{ width: 40, display: 'flex', justifyContent: 'center', flexShrink: 0 }}>
                      <Ban size={20} />
                    </span>
                    <span>
                      {isTerminatingAll
                        ? t('common.loading', 'Загрузка...')
                        : t('devices.terminate_all_others', 'Завершить все другие сеансы')}
                    </span>
                  </button>
                )}
              </Block>
            </div>
          )}

          <div style={{ marginBottom: 16 }}>
            <div style={{ fontSize: 13, fontWeight: 600, color: 'var(--accent-color, #8774E1)', padding: '0 20px', marginBottom: 6 }}>
              {t('devices.other_devices_tg', { count: otherDevices.length, max: maxDevices, defaultValue: `Активные сеансы (${devices.length} / ${maxDevices})` })}
            </div>
            {otherDevices.length === 0 ? (
              <Block style={{ padding: '14px 18px' }}>
                <div style={{ fontSize: 13.5, color: MD3.onSurfaceVar }}>
                  {t('devices.no_other_devices', 'Нет других активных устройств')}
                </div>
              </Block>
            ) : (
              <Block>
                {otherDevices.map((device) => renderDeviceRow(device, currentIsPrimary))}
              </Block>
            )}
          </div>

          <div style={{ padding: '0 20px 20px', fontSize: 12.5, lineHeight: 1.45, color: MD3.onSurfaceVar }}>
            {currentIsPrimary
              ? t('devices.primary_info', 'Это устройство имеет статус главного (более 96 часов в аккаунте) и может завершать другие сеансы.')
              : t('devices.wait_primary_info', {
                  hours: currentHoursUntilPrimary,
                  defaultValue: `Войти можно до ${maxDevices} устройств. Статус главного появится через ${currentHoursUntilPrimary} ч. (всего 96 ч.), после чего можно будет завершать другие сеансы.`,
                })}
          </div>

          <Block>
            <button
              type="button"
              onClick={() => useAccountStore.getState().logoutCurrentAccount()}
              aria-label={t('settings.logout', 'Выйти из аккаунта')}
              style={{
                width: '100%',
                padding: '13px 18px',
                border: 'none',
                backgroundColor: 'transparent',
                color: '#ff595a',
                fontSize: 14.5,
                fontWeight: 500,
                cursor: 'pointer',
                display: 'flex',
                alignItems: 'center',
                gap: 14,
                textAlign: 'left',
              }}
              onMouseEnter={(e) => (e.currentTarget.style.backgroundColor = 'rgba(255, 89, 90, 0.08)')}
              onMouseLeave={(e) => (e.currentTarget.style.backgroundColor = 'transparent')}
            >
              <span style={{ width: 40, display: 'flex', justifyContent: 'center', flexShrink: 0 }}>
                <LogOut size={20} />
              </span>
              <span>{t('settings.logout', 'Выйти из аккаунта')}</span>
            </button>
          </Block>
        </>
      )}
    </motion.div>
  );
};
