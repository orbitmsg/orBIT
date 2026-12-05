import React, { useCallback, useEffect, useState } from 'react';
import { motion } from 'framer-motion';
import { useTranslation } from 'react-i18next';
import { Laptop, Smartphone, ShieldCheck, LogOut, Loader2, RefreshCw } from 'lucide-react';
import { cloudSecurityService, type AccountDeviceSession } from '../../services/cloudSecurityService';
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

  const renderDeviceIcon = (platform: string) => {
    const p = (platform || '').toLowerCase();
    if (p.includes('android') || p.includes('ios') || p.includes('iphone')) {
      return <Smartphone size={20} style={{ color: 'var(--accent-color, #9b7dd4)' }} />;
    }
    return <Laptop size={20} style={{ color: 'var(--accent-color, #9b7dd4)' }} />;
  };

  return (
    <motion.div
      initial={{ opacity: 0 }}
      animate={{ opacity: 1 }}
      transition={{ duration: 0.16 }}
      style={{ padding: '0 0 32px' }}
    >
      <div style={{ marginBottom: 16 }}>
        <div
          style={{
            fontSize: 12,
            fontWeight: 600,
            color: MD3.onSurfaceVar,
            padding: '0 20px',
            marginBottom: 8,
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
          }}
        >
          <span>{t('devices.active_count', { count: devices.length, max: maxDevices, defaultValue: `Устройства (${devices.length} / ${maxDevices})` })}</span>
          <button
            type="button"
            onClick={loadDevices}
            aria-label={t('common.refresh', 'Обновить')}
            style={{
              background: 'none',
              border: 'none',
              color: MD3.onSurfaceVar,
              cursor: 'pointer',
              padding: 2,
              display: 'flex',
              alignItems: 'center',
            }}
          >
            <RefreshCw size={14} />
          </button>
        </div>

        <Block style={{ padding: '14px 18px', gap: 10 }}>
          <div style={{ display: 'flex', alignItems: 'flex-start', gap: 10 }}>
            <ShieldCheck size={18} style={{ color: currentIsPrimary ? '#10b981' : MD3.onSurfaceVar, flexShrink: 0, marginTop: 2 }} />
            <div style={{ fontSize: 12.5, lineHeight: 1.45, color: MD3.onSurfaceVar }}>
              {currentIsPrimary
                ? t('devices.primary_info', 'Это устройство имеет статус главного (более 96 часов в аккаунте) и может завершать другие сеансы.')
                : t('devices.wait_primary_info', {
                    hours: currentHoursUntilPrimary,
                    defaultValue: `Войти можно до ${maxDevices} устройств. Статус главного появится через ${currentHoursUntilPrimary} ч. (всего 96 ч.), после чего можно будет завершать другие сеансы.`,
                  })}
            </div>
          </div>
        </Block>
      </div>

      {isLoading ? (
        <div style={{ display: 'flex', justifyContent: 'center', padding: '28px 0', color: MD3.onSurfaceVar }}>
          <Loader2 size={22} className="animate-spin" />
        </div>
      ) : (
        <>
          {currentDevice && (
            <div style={{ marginBottom: 20 }}>
              <div style={{ fontSize: 12, fontWeight: 600, color: MD3.onSurfaceVar, padding: '0 20px', marginBottom: 8 }}>
                {t('devices.current_device', 'Это устройство')}
              </div>
              <Block>
                <div style={{ padding: '14px 18px', display: 'flex', alignItems: 'center', gap: 14 }}>
                  <div
                    style={{
                      width: 38,
                      height: 38,
                      borderRadius: 12,
                      backgroundColor: 'rgba(124, 58, 237, 0.14)',
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'center',
                      flexShrink: 0,
                    }}
                  >
                    {renderDeviceIcon(currentDevice.platform)}
                  </div>
                  <div style={{ flex: 1, minWidth: 0 }}>
                    <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
                      <span style={{ fontSize: 14.5, fontWeight: 650, color: MD3.onSurface }}>{currentDevice.deviceName}</span>
                      {currentDevice.isPrimary && (
                        <span style={{ fontSize: 11, fontWeight: 600, padding: '2px 8px', borderRadius: 999, backgroundColor: 'rgba(16, 185, 129, 0.16)', color: '#10b981' }}>
                          {t('devices.primary_badge', 'Главное')}
                        </span>
                      )}
                    </div>
                    <div style={{ fontSize: 12.5, color: MD3.onSurfaceVar, marginTop: 2 }}>
                      {currentDevice.appName} {currentDevice.appVersion}
                    </div>
                    <div style={{ fontSize: 12, color: 'var(--accent-color, #9b7dd4)', marginTop: 2, fontWeight: 500 }}>
                      {formatDeviceLastSeen(currentDevice.lastSeenAt, true, t)}
                    </div>
                  </div>
                </div>
              </Block>
            </div>
          )}

          <div style={{ marginBottom: 20 }}>
            <div style={{ fontSize: 12, fontWeight: 600, color: MD3.onSurfaceVar, padding: '0 20px', marginBottom: 8 }}>
              {t('devices.other_devices', 'Другие сеансы')}
            </div>
            {otherDevices.length === 0 ? (
              <Block style={{ padding: '16px 18px' }}>
                <div style={{ fontSize: 13, color: MD3.onSurfaceVar }}>
                  {t('devices.no_other_devices', 'Нет других активных устройств')}
                </div>
              </Block>
            ) : (
              <Block>
                {otherDevices.map((device) => (
                  <div
                    key={device.deviceId}
                    style={{
                      padding: '14px 18px',
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'space-between',
                      gap: 12,
                    }}
                  >
                    <div style={{ display: 'flex', alignItems: 'center', gap: 14, flex: 1, minWidth: 0 }}>
                      <div
                        style={{
                          width: 38,
                          height: 38,
                          borderRadius: 12,
                          backgroundColor: 'rgba(255, 255, 255, 0.06)',
                          display: 'flex',
                          alignItems: 'center',
                          justifyContent: 'center',
                          flexShrink: 0,
                        }}
                      >
                        {renderDeviceIcon(device.platform)}
                      </div>
                      <div style={{ flex: 1, minWidth: 0 }}>
                        <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
                          <span style={{ fontSize: 14.5, fontWeight: 650, color: MD3.onSurface }}>{device.deviceName}</span>
                          {device.isPrimary && (
                            <span style={{ fontSize: 11, fontWeight: 600, padding: '2px 8px', borderRadius: 999, backgroundColor: 'rgba(16, 185, 129, 0.16)', color: '#10b981' }}>
                              {t('devices.primary_badge', 'Главное')}
                            </span>
                          )}
                        </div>
                        <div style={{ fontSize: 12.5, color: MD3.onSurfaceVar, marginTop: 2 }}>
                          {device.appName} {device.appVersion}
                        </div>
                        <div style={{ fontSize: 12, color: MD3.onSurfaceVar, marginTop: 2 }}>
                          {formatDeviceLastSeen(device.lastSeenAt, false, t)}
                        </div>
                      </div>
                    </div>

                    {currentIsPrimary && (
                      <button
                        type="button"
                        disabled={terminatingId === device.deviceId}
                        onClick={() => handleTerminateOne(device.deviceId)}
                        aria-label={t('devices.terminate', 'Завершить')}
                        style={{
                          border: 'none',
                          borderRadius: 10,
                          padding: '7px 12px',
                          backgroundColor: 'rgba(239, 68, 68, 0.14)',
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
                ))}
              </Block>
            )}
          </div>

          {currentIsPrimary && otherDevices.length > 0 && (
            <div style={{ padding: '0 16px' }}>
              <button
                type="button"
                disabled={isTerminatingAll}
                onClick={handleTerminateAllOthers}
                aria-label={t('devices.terminate_all_others', 'Завершить все остальные сеансы')}
                style={{
                  width: '100%',
                  height: 44,
                  borderRadius: 12,
                  border: 'none',
                  backgroundColor: 'rgba(239, 68, 68, 0.14)',
                  color: '#ff595a',
                  fontSize: 14,
                  fontWeight: 650,
                  cursor: 'pointer',
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  gap: 8,
                }}
              >
                <LogOut size={16} />
                <span>
                  {isTerminatingAll
                    ? t('common.loading', 'Загрузка...')
                    : t('devices.terminate_all_others', 'Завершить все остальные сеансы')}
                </span>
              </button>
            </div>
          )}
        </>
      )}
    </motion.div>
  );
};
