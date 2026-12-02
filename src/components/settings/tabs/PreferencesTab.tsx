import React from 'react';
import { useTranslation } from 'react-i18next';
import { Check, ChevronRight, Download, RefreshCw, CheckCircle2 } from 'lucide-react';
import { MD3, PreferencesGroup, PreferenceSwitch, HotkeySwitch, Block } from '../SettingsShared';
import { useChatStore } from '../../../store/useChatStore';
import { useConnectionStore } from '../../../store/useConnectionStore';

export interface PreferencesTabProps {
  autoLaunch: boolean;
  setAutoLaunch: (val: boolean) => void;
  hideMenuBar: boolean;
  setHideMenuBar: (val: boolean) => void;
  showInSystemTray: boolean;
  setShowInSystemTray: (val: boolean) => void;
  hasMicrophonePermission: boolean;
  setMicrophonePermission: (val: boolean) => void;
  hasCameraPermission: boolean;
  setCameraPermission: (val: boolean) => void;
  autoUpdate: boolean;
  handleToggleAutoUpdate: () => void;
  updateStatus: {
    status: string;
    version?: string;
    percent?: number;
    transferred?: number;
    total?: number;
    error?: string;
  };
  handleRestartAndInstall: () => void;
  handleDownloadUpdate: () => void;
  handleCheckForUpdates: () => void;
  isCheckingUpdate: boolean;
  sendOnEnter: boolean;
  setSendOnEnter: (val: boolean) => void;
  appVersion: string;
  onOpenConnection?: () => void;
  proxyEnabled?: boolean;
  activeProxy?: any;
}

export const PreferencesTab = React.memo(({
  autoLaunch,
  setAutoLaunch,
  hideMenuBar,
  setHideMenuBar,
  showInSystemTray,
  setShowInSystemTray,
  hasMicrophonePermission,
  setMicrophonePermission,
  hasCameraPermission,
  setCameraPermission,
  autoUpdate,
  handleToggleAutoUpdate,
  updateStatus,
  handleRestartAndInstall,
  handleDownloadUpdate,
  handleCheckForUpdates,
  isCheckingUpdate,
  sendOnEnter,
  setSendOnEnter,
  appVersion,
  onOpenConnection,
  proxyEnabled,
  activeProxy,
}: PreferencesTabProps) => {
  const { t } = useTranslation();
  const openMediaInSeparateWindow = useChatStore((s) => s.openMediaInSeparateWindow);
  const setOpenMediaInSeparateWindow = useChatStore((s) => s.setOpenMediaInSeparateWindow);
  const connectionStatus = useConnectionStore((s) => s.connectionStatus);

  return (
          <div style={{ padding: '4px 0 32px' }}>
            {onOpenConnection && (
              <div style={{ marginBottom: 24, width: '100%' }}>
                <div
                  style={{
                    fontSize: 14,
                    fontWeight: 600,
                    color: MD3.onSurfaceVar,
                    padding: '4px 16px 8px',
                  }}
                >
                  {t('settings.connection_section', 'Подключение и прокси')}
                </div>
                <Block>
                  <button
                    type="button"
                    onClick={onOpenConnection}
                    aria-label={t('settings.connection', 'Подключение')}
                    style={{
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'space-between',
                      width: '100%',
                      padding: '12px 14px',
                      borderRadius: 10,
                      border: 'none',
                      backgroundColor: 'transparent',
                      cursor: 'pointer',
                      textAlign: 'left',
                      boxSizing: 'border-box',
                    }}
                    onMouseEnter={(e) => (e.currentTarget.style.backgroundColor = 'var(--surface-hover)')}
                    onMouseLeave={(e) => (e.currentTarget.style.backgroundColor = 'transparent')}
                  >
                    <div style={{ flex: 1, minWidth: 0 }}>
                      <div style={{ fontSize: 14.5, fontWeight: 500, color: MD3.onSurface }}>
                        {t('settings.connection', 'Подключение')}
                      </div>
                      <div style={{ fontSize: 12.5, color: MD3.onSurfaceVar, marginTop: 2 }}>
                        {proxyEnabled
                          ? activeProxy?.name || t('settings.connection_proxy', 'Прокси активен')
                          : t('settings.connection_direct', 'Прямое соединение')}
                      </div>
                    </div>
                    <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexShrink: 0 }}>
                      {proxyEnabled && (
                        <span
                          style={{
                            width: 8,
                            height: 8,
                            borderRadius: '50%',
                            backgroundColor:
                              connectionStatus === 'error'
                                ? MD3.error
                                : connectionStatus === 'connecting'
                                ? MD3.onSurfaceVar
                                : MD3.primary,
                          }}
                        />
                      )}
                      <ChevronRight size={18} style={{ color: MD3.onSurfaceVar }} />
                    </div>
                  </button>
                </Block>
              </div>
            )}

            <PreferencesGroup title={t('settings.windows_and_media_section', 'Окна и медиа')}>
              <PreferenceSwitch
                label={t('settings.open_media_in_separate_window', 'Открывать медиафайлы в отдельном окне')}
                checked={openMediaInSeparateWindow}
                onChange={() => setOpenMediaInSeparateWindow(!openMediaInSeparateWindow)}
              />
            </PreferencesGroup>

            <PreferencesGroup title={t('settings.system_section')}>
              <PreferenceSwitch
                label={t('settings.open_at_login')}
                checked={autoLaunch}
                onChange={async () => {
                  const nextVal = !autoLaunch;
                  setAutoLaunch(nextVal);
                  if (typeof window !== 'undefined' && window.orbita?.setAutoLaunch) {
                    await window.orbita.setAutoLaunch(nextVal);
                  }
                }}
              />
              <PreferenceSwitch
                label={t('settings.hide_menu_bar')}
                checked={hideMenuBar}
                onChange={async () => {
                  const nextVal = !hideMenuBar;
                  setHideMenuBar(nextVal);
                  if (typeof window !== 'undefined' && window.orbita?.setHideMenuBar) {
                    await window.orbita.setHideMenuBar(nextVal);
                  }
                }}
              />
              <PreferenceSwitch
                label={t('settings.minimize_to_tray')}
                checked={showInSystemTray}
                onChange={async () => {
                  const nextVal = !showInSystemTray;
                  setShowInSystemTray(nextVal);
                  if (typeof window !== 'undefined' && window.orbita?.setShowInSystemTray) {
                    await window.orbita.setShowInSystemTray(nextVal);
                  }
                }}
              />
            </PreferencesGroup>

            <PreferencesGroup title={t('settings.permissions_section')}>
              <PreferenceSwitch
                label={t('settings.allow_microphone')}
                checked={hasMicrophonePermission}
                onChange={() => setMicrophonePermission(!hasMicrophonePermission)}
              />
              <PreferenceSwitch
                label={t('settings.allow_camera')}
                checked={hasCameraPermission}
                onChange={() => setCameraPermission(!hasCameraPermission)}
              />
            </PreferencesGroup>

            <PreferencesGroup title={t('settings.updates_section')}>
              <PreferenceSwitch
                label={t('settings.auto_download_updates')}
                checked={autoUpdate}
                onChange={handleToggleAutoUpdate}
              />
              {(() => {
                const totalMb = updateStatus.total && updateStatus.total > 0
                  ? (updateStatus.total / (1024 * 1024)).toFixed(1)
                  : '';
                const transferredMb = updateStatus.transferred && updateStatus.transferred > 0
                  ? (updateStatus.transferred / (1024 * 1024)).toFixed(1)
                  : '0.0';
                const percent = Math.min(100, Math.max(0, updateStatus.percent || 0));
                const showManualDownload = updateStatus.status === 'available' && !autoUpdate;
                const downloadBtnLabel = totalMb
                  ? `${t('settings.download_update')} (${totalMb} MB)`
                  : t('settings.download_update');

                return (
                  <div
                    style={{
                      display: 'flex',
                      flexDirection: 'column',
                      padding: '12px 0 8px',
                      gap: 10,
                    }}
                  >
                    <div
                      style={{
                        display: 'flex',
                        alignItems: 'center',
                        justifyContent: 'space-between',
                        flexWrap: 'wrap',
                        gap: '6px 12px',
                      }}
                    >
                      <div style={{ fontSize: 13.5, color: MD3.onSurfaceVar, whiteSpace: 'nowrap' }}>
                        {t('settings.current_version')}:{' '}
                        <span style={{ fontWeight: 600, color: MD3.onSurface }}>
                          v{appVersion || '2.3.1'}
                        </span>
                      </div>

                      {updateStatus.status === 'checking' && (
                        <div style={{ fontSize: 12.5, color: MD3.primary, display: 'flex', alignItems: 'center', gap: 6 }}>
                          <RefreshCw size={13} style={{ animation: 'spin 1.2s linear infinite' }} />
                          <span>{t('settings.checking_for_updates')}</span>
                        </div>
                      )}
                      {updateStatus.status === 'not-available' && (
                        <div style={{ fontSize: 12.5, color: '#23a559', display: 'flex', alignItems: 'center', gap: 5, fontWeight: 500 }}>
                          <Check size={14} />
                          <span>{t('settings.update_not_available')}</span>
                        </div>
                      )}
                      {updateStatus.status === 'available' && (
                        <div style={{ fontSize: 12.5, color: MD3.primary, fontWeight: 500 }}>
                          {t('settings.update_available')}{updateStatus.version ? ` v${updateStatus.version}` : ''}
                        </div>
                      )}
                      {updateStatus.status === 'downloading' && (
                        <div style={{ fontSize: 12.5, color: MD3.primary, fontWeight: 500 }}>
                          {t('settings.update_downloading')}
                        </div>
                      )}
                      {updateStatus.status === 'downloaded' && (
                        <div style={{ fontSize: 12.5, color: '#23a559', display: 'flex', alignItems: 'center', gap: 5, fontWeight: 500 }}>
                          <CheckCircle2 size={14} />
                          <span>{t('settings.update_downloaded')}</span>
                        </div>
                      )}
                      {updateStatus.status === 'dev-mode' && (
                        <div style={{ fontSize: 12.5, color: MD3.onSurfaceVar }}>
                          {t('settings.update_dev_mode')}
                        </div>
                      )}
                      {updateStatus.status === 'error' && (
                        <div style={{ fontSize: 12.5, color: '#e55353' }}>
                          {t('settings.update_error')}
                        </div>
                      )}
                    </div>

                    <div>
                      {updateStatus.status === 'downloaded' ? (
                        <button
                          type="button"
                          onClick={handleRestartAndInstall}
                          aria-label={t('settings.restart_and_install')}
                          style={{
                            width: '100%',
                            padding: '9px 14px',
                            borderRadius: 10,
                            backgroundColor: MD3.primary,
                            color: 'var(--accent-on-color, #ffffff)',
                            fontSize: 13.5,
                            fontWeight: 600,
                            border: 'none',
                            cursor: 'pointer',
                            outline: 'none',
                            display: 'flex',
                            alignItems: 'center',
                            justifyContent: 'center',
                            gap: 7,
                            transition: 'opacity 0.15s ease',
                          }}
                        >
                          <Check size={15} />
                          <span>{t('settings.restart_and_install')}</span>
                        </button>
                      ) : showManualDownload ? (
                        <button
                          type="button"
                          onClick={handleDownloadUpdate}
                          aria-label={downloadBtnLabel}
                          style={{
                            width: '100%',
                            padding: '9px 14px',
                            borderRadius: 10,
                            backgroundColor: MD3.primary,
                            color: 'var(--accent-on-color, #ffffff)',
                            fontSize: 13.5,
                            fontWeight: 600,
                            border: 'none',
                            cursor: 'pointer',
                            outline: 'none',
                            display: 'flex',
                            alignItems: 'center',
                            justifyContent: 'center',
                            gap: 7,
                            transition: 'opacity 0.15s ease',
                          }}
                        >
                          <Download size={15} />
                          <span>{downloadBtnLabel}</span>
                        </button>
                      ) : (
                        <button
                          type="button"
                          disabled={isCheckingUpdate || updateStatus.status === 'downloading'}
                          onClick={handleCheckForUpdates}
                          aria-label={t('settings.check_for_updates')}
                          style={{
                            width: '100%',
                            padding: '9px 14px',
                            borderRadius: 10,
                            backgroundColor: MD3.surfaceVar,
                            color: MD3.onSurface,
                            fontSize: 13.5,
                            fontWeight: 600,
                            border: 'none',
                            cursor: isCheckingUpdate || updateStatus.status === 'downloading' ? 'default' : 'pointer',
                            outline: 'none',
                            display: 'flex',
                            alignItems: 'center',
                            justifyContent: 'center',
                            gap: 7,
                            opacity: isCheckingUpdate || updateStatus.status === 'downloading' ? 0.65 : 1,
                            transition: 'background-color 0.15s ease, opacity 0.15s ease',
                          }}
                          onMouseEnter={(e) => {
                            if (!isCheckingUpdate && updateStatus.status !== 'downloading') {
                              e.currentTarget.style.backgroundColor = 'var(--surface-hover)';
                            }
                          }}
                          onMouseLeave={(e) => {
                            e.currentTarget.style.backgroundColor = MD3.surfaceVar;
                          }}
                        >
                          <RefreshCw
                            size={14}
                            style={{
                              animation: isCheckingUpdate ? 'spin 1s linear infinite' : 'none',
                            }}
                          />
                          <span>{t('settings.check_for_updates')}</span>
                        </button>
                      )}
                    </div>

                    {updateStatus.status === 'downloading' && (
                      <div style={{ paddingTop: 2 }}>
                        <div
                          style={{
                            width: '100%',
                            height: 4,
                            backgroundColor: 'var(--border-color, rgba(255,255,255,0.12))',
                            borderRadius: 999,
                            overflow: 'hidden',
                          }}
                        >
                          <div
                            style={{
                              width: `${percent}%`,
                              height: '100%',
                              backgroundColor: MD3.primary,
                              borderRadius: 999,
                              transition: 'width 0.2s ease',
                            }}
                          />
                        </div>
                        <div
                          style={{
                            fontSize: 11.5,
                            color: MD3.onSurfaceVar,
                            marginTop: 5,
                            display: 'flex',
                            justifyContent: 'space-between',
                            alignItems: 'center',
                          }}
                        >
                          <span>
                            {totalMb ? `${transferredMb} / ${totalMb} MB` : `${percent}%`}
                          </span>
                          <span>{percent}%</span>
                        </div>
                      </div>
                    )}
                  </div>
                );
              })()}
            </PreferencesGroup>

            <PreferencesGroup title={t('settings.preferences_time_group', 'Время и отображение')}>
              <PreferenceSwitch
                label={t('settings.show_seconds', 'Отображать секунды')}
                checked={useChatStore((s) => s.showSeconds)}
                onChange={() => {
                  const s = useChatStore.getState();
                  s.setShowSeconds(!s.showSeconds);
                }}
              />
              <PreferenceSwitch
                label={t('settings.time_format_12h', 'Отображать время в 12-часовом формате')}
                checked={useChatStore((s) => s.timeFormat === 'h12')}
                onChange={() => {
                  const s = useChatStore.getState();
                  s.setTimeFormat(s.timeFormat === 'h12' ? 'h23' : 'h12');
                }}
              />
            </PreferencesGroup>

            <PreferencesGroup title={t('settings.preferences_hotkeys')}>
              <HotkeySwitch
                enterLabel={t('settings.preferences_send_enter')}
                shiftEnterLabel={t('settings.preferences_send_shift_enter')}
                sendOnEnter={sendOnEnter}
                onChange={(value) => setSendOnEnter(value)}
              />
            </PreferencesGroup>
          </div>
  );
});
