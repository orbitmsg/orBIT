import React, { useMemo, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { RotateCcw, Search, X, Pencil } from 'lucide-react';
import { Avatar } from '../common/Avatar';
import { DeveloperBadge } from '../ui/DeveloperBadge';
import {
  WebAAccountFilledIcon,
  WebAAppearanceFilledIcon,
  WebAFolderFilledIcon,
  WebAAnimationsFilledIcon,
  WebANotificationsFilledIcon,
  WebALockFilledIcon,
  WebAPieChartFilledIcon,
  WebAPhoneFilledIcon,
  WebASettingsFilledIcon,
  WebAWebFilledIcon,
  WebAHelpFilledIcon,
  WebADeleteFilledIcon,
} from '../common/WebAIcons';
import { MD3, QrCodeMiniIcon, type TabId } from './SettingsShared';
import { ExperimentalSettingsModal } from './ExperimentalSettingsModal';
import { useConnectionStore } from '../../store/useConnectionStore';
import { useChatStore } from '../../store/useChatStore';
import { maskPersonName } from '../../utils/screenshotMask';

interface SidebarSubItem {
  id: TabId;
  label: string;
}

interface SidebarItem {
  id: TabId;
  label: string;
  icon: React.ReactNode;
  badge?: React.ReactNode;
  subItems?: SidebarSubItem[];
}

interface SidebarGroup {
  id: string;
  title: string;
  items: SidebarItem[];
}

export interface DiscordSettingsSidebarProps {
  activeTab: TabId;
  avatarUrl: string | null;
  nickname: string;
  userId: string | null;
  myCode: string;
  appVersion: string;
  proxyEnabled: boolean;
  activeProxy: any;
  foldersCount: number;
  language: string | null;
  onSelectTab: (tab: TabId) => void;
  onDeleteAccount: () => void;
  onTriggerDevToast: () => void;
}

export const DiscordSettingsSidebar: React.FC<DiscordSettingsSidebarProps> = ({
  activeTab,
  avatarUrl,
  nickname,
  userId,
  myCode,
  appVersion,
  proxyEnabled,
  activeProxy,
  foldersCount,
  language,
  onSelectTab,
  onDeleteAccount,
  onTriggerDevToast,
}) => {
  const { t } = useTranslation();
  const [searchQuery, setSearchQuery] = useState('');
  const [experimentalOpen, setExperimentalOpen] = useState(false);
  const versionClickCountRef = useRef(0);
  const versionClickTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const connectionStatus = useConnectionStore((s) => s.connectionStatus);
  const isScreenshotMaskActive = useChatStore((s) => s.isScreenshotMaskActive);

  const handleVersionFooterClick = () => {
    if (versionClickTimerRef.current) {
      clearTimeout(versionClickTimerRef.current);
      versionClickTimerRef.current = null;
    }
    versionClickCountRef.current += 1;
    if (versionClickCountRef.current >= 5) {
      versionClickCountRef.current = 0;
      setExperimentalOpen(true);
      return;
    }
    versionClickTimerRef.current = setTimeout(() => {
      versionClickCountRef.current = 0;
      versionClickTimerRef.current = null;
    }, 2000);
  };

  const proxyStatusDot = useMemo(() => {
    if (!proxyEnabled) return null;
    if (connectionStatus === 'error') return MD3.error;
    if (connectionStatus === 'connecting') return MD3.onSurfaceVar;
    return 'var(--accent-color, #5865F2)';
  }, [proxyEnabled, connectionStatus]);

  const groups: SidebarGroup[] = useMemo(() => [
    {
      id: 'user',
      title: t('settings.sidebar_user', 'Настройки пользователя'),
      items: [
        {
          id: 'myAccount',
          label: t('settings.my_account', 'Мой аккаунт'),
          icon: <WebAAccountFilledIcon size={17} />,
        },
        {
          id: 'qrCode',
          label: t('qrModal.title', 'Получить QR-код'),
          icon: <QrCodeMiniIcon size={17} color="currentColor" />,
        },
        {
          id: 'security',
          label: t('settings.privacy', 'Приватность'),
          icon: <WebALockFilledIcon size={17} />,
          subItems: [
            { id: 'security', label: t('settings.privacy', 'Приватность') },
            { id: 'password', label: t('settings.passcode', 'Код-пароль') },
            { id: 'orbitaKey', label: t('settings.orbita_key_short', 'Orbita Key') },
          ],
        },
        {
          id: 'backup',
          label: t('backup.title', 'Резервные копии'),
          icon: <RotateCcw size={17} />,
          subItems: [
            { id: 'cloudBackup', label: t('backup.cloud_backup_title', 'Облачная копия') },
            { id: 'pcBackup', label: t('backup.desktop_backup_title', 'Копия на ПК') },
          ],
        },
      ],
    },
    {
      id: 'app',
      title: t('settings.sidebar_app', 'Настройки приложения'),
      items: [
        {
          id: 'chats',
          label: t('settings.chat_settings', 'Настройка чатов'),
          icon: <WebAAppearanceFilledIcon size={17} />,
        },
        {
          id: 'folders',
          label: t('settings.chat_folders', 'Папки с чатами'),
          icon: <WebAFolderFilledIcon size={17} />,
          badge: foldersCount > 0 ? (
            <span
              style={{
                fontSize: 11,
                fontWeight: 600,
                padding: '1px 6px',
                borderRadius: 999,
                backgroundColor: 'var(--surface-container-strong)',
                color: MD3.onSurfaceVar,
              }}
            >
              {foldersCount}
            </span>
          ) : undefined,
        },
        {
          id: 'energy',
          label: t('settings.energy_and_animations', 'Анимации и энергия'),
          icon: <WebAAnimationsFilledIcon size={17} />,
        },
        {
          id: 'language',
          label: t('settings.language', 'Язык'),
          icon: <WebAWebFilledIcon size={17} />,
          badge: language ? (
            <span
              style={{
                fontSize: 10.5,
                fontWeight: 600,
                textTransform: 'uppercase',
                color: MD3.onSurfaceVar,
              }}
            >
              {language}
            </span>
          ) : undefined,
        },
      ],
    },
    {
      id: 'interaction',
      title: t('settings.sidebar_interaction', 'Взаимодействие и система'),
      items: [
        {
          id: 'notifications',
          label: t('common.notifications', 'Уведомления и звуки'),
          icon: <WebANotificationsFilledIcon size={17} />,
        },
        {
          id: 'calls',
          label: t('settings.calls', 'Звонки'),
          icon: <WebAPhoneFilledIcon size={17} />,
        },
        {
          id: 'dataMemory',
          label: t('settings.data_memory', 'Данные и память'),
          icon: <WebAPieChartFilledIcon size={17} />,
        },
        {
          id: 'connection',
          label: t('settings.connection', 'Подключение'),
          icon: <WebAWebFilledIcon size={17} />,
          badge: proxyStatusDot ? (
            <span
              style={{
                width: 8,
                height: 8,
                borderRadius: '50%',
                backgroundColor: proxyStatusDot,
                flexShrink: 0,
              }}
              aria-label={activeProxy ? activeProxy.name : t('proxy.enabled')}
            />
          ) : undefined,
        },
        {
          id: 'preferences',
          label: t('settings.advanced_settings', 'Продвинутые настройки'),
          icon: <WebASettingsFilledIcon size={17} />,
        },
      ],
    },
  ], [t, foldersCount, language, proxyStatusDot, activeProxy]);

  const normalizedQuery = searchQuery.trim().toLowerCase();

  const filteredGroups = useMemo(() => {
    if (!normalizedQuery) return groups;
    return groups
      .map((group) => ({
        ...group,
        items: group.items.filter((item) => {
          if (item.label.toLowerCase().includes(normalizedQuery)) return true;
          return Boolean(item.subItems?.some((sub) => sub.label.toLowerCase().includes(normalizedQuery)));
        }),
      }))
      .filter((group) => group.items.length > 0);
  }, [groups, normalizedQuery]);

  const isParentActive = (item: SidebarItem) => {
    if (item.id === activeTab) return true;
    if (item.id === 'chats' && activeTab === 'font') return true;
    return Boolean(item.subItems?.some((sub) => sub.id === activeTab));
  };

  return (
    <aside
      style={{
        width: 268,
        flexShrink: 0,
        display: 'flex',
        flexDirection: 'column',
        backgroundColor: 'var(--bg-secondary, #2b2d31)',
        borderRight: 'none',
        padding: '14px 10px 12px',
        boxSizing: 'border-box',
        minHeight: 0,
      }}
    >
      <button
        type="button"
        onClick={() => onSelectTab('myAccount')}
        aria-label={t('settings.edit_profile', 'Редактировать профиль')}
        style={{
          display: 'flex',
          alignItems: 'center',
          gap: 10,
          padding: '8px 10px',
          borderRadius: 10,
          border: 'none',
          backgroundColor: 'transparent',
          cursor: 'pointer',
          textAlign: 'left',
          width: '100%',
          boxSizing: 'border-box',
          transition: 'background-color 140ms ease',
        }}
        onMouseEnter={(e) => {
          e.currentTarget.style.backgroundColor = 'var(--surface-hover)';
        }}
        onMouseLeave={(e) => {
          e.currentTarget.style.backgroundColor = 'transparent';
        }}
      >
        <Avatar
          src={avatarUrl}
          alt={nickname || '?'}
          className="w-[38px] h-[38px] rounded-[10px] shrink-0"
          style={{ width: 38, height: 38, flexShrink: 0, borderRadius: '10px' }}
        />
        <div style={{ flex: 1, minWidth: 0, display: 'flex', flexDirection: 'column', gap: 1 }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 4, minWidth: 0 }}>
            <span
              className="truncate"
              style={{
                fontSize: 14,
                fontWeight: 600,
                color: MD3.onSurface,
                lineHeight: 1.25,
              }}
            >
              {isScreenshotMaskActive ? maskPersonName(nickname, t('settings.masked_user', 'Пользователь')) : nickname || 'User'}
            </span>
            {!isScreenshotMaskActive && (
              <DeveloperBadge
                userId={userId || myCode}
                size={18}
                onClick={(e) => {
                  e?.stopPropagation();
                  onTriggerDevToast();
                }}
              />
            )}
          </div>
          <div
            style={{
              display: 'flex',
              alignItems: 'center',
              gap: 4,
              fontSize: 11.5,
              color: MD3.onSurfaceVar,
              lineHeight: 1.25,
            }}
          >
            <span className="truncate">{t('settings.edit_profile', 'Редактировать профиль')}</span>
            <Pencil size={10} style={{ flexShrink: 0, opacity: 0.85 }} />
          </div>
        </div>
      </button>

      <div style={{ padding: '8px 4px 10px' }}>
        <div
          style={{
            display: 'flex',
            alignItems: 'center',
            gap: 8,
            height: 32,
            padding: '0 10px',
            borderRadius: 10,
            backgroundColor: 'var(--surface-container, #1e1f22)',
            border: 'none',
            boxSizing: 'border-box',
          }}
        >
          <Search size={14} style={{ color: MD3.onSurfaceVar, flexShrink: 0 }} />
          <input
            type="text"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder={t('common.search', 'Поиск')}
            aria-label={t('common.search', 'Поиск')}
            style={{
              flex: 1,
              minWidth: 0,
              backgroundColor: 'transparent',
              border: 'none',
              outline: 'none',
              color: MD3.onSurface,
              fontSize: 13,
              fontFamily: 'inherit',
            }}
          />
          {searchQuery && (
            <button
              type="button"
              onClick={() => setSearchQuery('')}
              aria-label={t('common.clear', 'Очистить')}
              style={{
                background: 'none',
                border: 'none',
                padding: 2,
                cursor: 'pointer',
                color: MD3.onSurfaceVar,
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
              }}
            >
              <X size={13} />
            </button>
          )}
        </div>
      </div>

      <div
        className="chat-list-scrollbar"
        style={{
          flex: 1,
          minHeight: 0,
          overflowY: 'auto',
          overflowX: 'hidden',
          paddingRight: 2,
          display: 'flex',
          flexDirection: 'column',
          gap: 12,
        }}
      >
        {filteredGroups.length === 0 ? (
          <div
            style={{
              padding: '20px 12px',
              textAlign: 'center',
              fontSize: 12.5,
              color: MD3.onSurfaceVar,
            }}
          >
            {t('settings.sidebar_empty_search', 'Ничего не найдено')}
          </div>
        ) : (
          filteredGroups.map((group, groupIdx) => (
            <div
              key={group.id}
              style={{
                display: 'flex',
                flexDirection: 'column',
                gap: 2,
                paddingTop: groupIdx > 0 ? 8 : 0,
                borderTop: 'none',
              }}
            >
              <div
                style={{
                  fontSize: 11,
                  fontWeight: 700,
                  letterSpacing: '0.04em',
                  color: MD3.onSurfaceVar,
                  padding: '2px 10px 4px',
                  userSelect: 'none',
                }}
              >
                {group.title}
              </div>

              {group.items.map((item) => {
                const parentActive = isParentActive(item);
                const showSubItems = Boolean(
                  item.subItems &&
                  (parentActive || (normalizedQuery.length > 0 && item.subItems.some((sub) => sub.label.toLowerCase().includes(normalizedQuery))))
                );

                return (
                  <div key={item.id} style={{ display: 'flex', flexDirection: 'column', gap: 2 }}>
                    <button
                      type="button"
                      onClick={() => onSelectTab(item.id)}
                      aria-label={item.label}
                      style={{
                        display: 'flex',
                        alignItems: 'center',
                        gap: 10,
                        height: 34,
                        padding: '0 10px',
                        borderRadius: 10,
                        border: 'none',
                        cursor: 'pointer',
                        width: '100%',
                        boxSizing: 'border-box',
                        textAlign: 'left',
                        backgroundColor: parentActive ? 'var(--surface-active)' : 'transparent',
                        color: parentActive ? 'var(--text-heading, var(--md-on-surface))' : MD3.onSurfaceVar,
                        fontSize: 13.5,
                        fontWeight: parentActive ? 600 : 500,
                        transition: 'background-color 120ms ease, color 120ms ease',
                      }}
                      onMouseEnter={(e) => {
                        if (!parentActive) {
                          e.currentTarget.style.backgroundColor = 'var(--surface-hover)';
                          e.currentTarget.style.color = MD3.onSurface;
                        }
                      }}
                      onMouseLeave={(e) => {
                        if (!parentActive) {
                          e.currentTarget.style.backgroundColor = 'transparent';
                          e.currentTarget.style.color = MD3.onSurfaceVar;
                        }
                      }}
                    >
                      <span
                        style={{
                          width: 18,
                          height: 18,
                          display: 'flex',
                          alignItems: 'center',
                          justifyContent: 'center',
                          flexShrink: 0,
                        }}
                      >
                        {item.icon}
                      </span>
                      <span className="truncate" style={{ flex: 1 }}>
                        {item.label}
                      </span>
                      {item.badge}
                    </button>

                    {showSubItems && item.subItems && (
                      <div
                        style={{
                          marginLeft: 18,
                          paddingLeft: 10,
                          borderLeft: 'none',
                          display: 'flex',
                          flexDirection: 'column',
                          gap: 2,
                          marginTop: 2,
                          marginBottom: 4,
                        }}
                      >
                        {item.subItems.map((sub) => {
                          const isSubActive = activeTab === sub.id;
                          return (
                            <button
                              key={sub.id}
                              type="button"
                              onClick={() => onSelectTab(sub.id)}
                              aria-label={sub.label}
                              style={{
                                display: 'flex',
                                alignItems: 'center',
                                height: 30,
                                padding: '0 10px',
                                borderRadius: 10,
                                border: 'none',
                                cursor: 'pointer',
                                width: '100%',
                                boxSizing: 'border-box',
                                textAlign: 'left',
                                backgroundColor: isSubActive ? 'var(--surface-active)' : 'transparent',
                                color: isSubActive ? 'var(--text-heading, var(--md-on-surface))' : MD3.onSurfaceVar,
                                fontSize: 13,
                                fontWeight: isSubActive ? 600 : 400,
                                transition: 'background-color 120ms ease, color 120ms ease',
                              }}
                              onMouseEnter={(e) => {
                                if (!isSubActive) {
                                  e.currentTarget.style.backgroundColor = 'var(--surface-hover)';
                                  e.currentTarget.style.color = MD3.onSurface;
                                }
                              }}
                              onMouseLeave={(e) => {
                                if (!isSubActive) {
                                  e.currentTarget.style.backgroundColor = 'transparent';
                                  e.currentTarget.style.color = MD3.onSurfaceVar;
                                }
                              }}
                            >
                              <span className="truncate">{sub.label}</span>
                            </button>
                          );
                        })}
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          ))
        )}

        {!normalizedQuery && (
          <div
            style={{
              display: 'flex',
              flexDirection: 'column',
              gap: 2,
              paddingTop: 6,
              borderTop: 'none',
            }}
          >
            <button
              type="button"
              onClick={() => {
                if ((window as any).orbita?.openExternal) {
                  (window as any).orbita.openExternal('https://github.com/saizzi/orbita-messenger');
                }
              }}
              aria-label={t('common.help', 'Помощь')}
              style={{
                display: 'flex',
                alignItems: 'center',
                gap: 10,
                height: 34,
                padding: '0 10px',
                borderRadius: 10,
                border: 'none',
                cursor: 'pointer',
                width: '100%',
                boxSizing: 'border-box',
                textAlign: 'left',
                backgroundColor: 'transparent',
                color: MD3.onSurfaceVar,
                fontSize: 13.5,
                fontWeight: 500,
                transition: 'background-color 120ms ease, color 120ms ease',
              }}
              onMouseEnter={(e) => {
                e.currentTarget.style.backgroundColor = 'var(--surface-hover)';
                e.currentTarget.style.color = MD3.onSurface;
              }}
              onMouseLeave={(e) => {
                e.currentTarget.style.backgroundColor = 'transparent';
                e.currentTarget.style.color = MD3.onSurfaceVar;
              }}
            >
              <WebAHelpFilledIcon size={17} style={{ flexShrink: 0 }} />
              <span className="truncate">{t('common.help', 'Помощь')}</span>
            </button>

            <button
              type="button"
              onClick={onDeleteAccount}
              aria-label={t('common.clear_identity', 'Очистить личность')}
              style={{
                display: 'flex',
                alignItems: 'center',
                gap: 10,
                height: 34,
                padding: '0 10px',
                borderRadius: 10,
                border: 'none',
                cursor: 'pointer',
                width: '100%',
                boxSizing: 'border-box',
                textAlign: 'left',
                backgroundColor: 'transparent',
                color: MD3.error,
                fontSize: 13.5,
                fontWeight: 500,
                transition: 'background-color 120ms ease',
              }}
              onMouseEnter={(e) => {
                e.currentTarget.style.backgroundColor = MD3.errorCont;
              }}
              onMouseLeave={(e) => {
                e.currentTarget.style.backgroundColor = 'transparent';
              }}
            >
              <WebADeleteFilledIcon size={17} style={{ flexShrink: 0 }} />
              <span className="truncate">{t('common.clear_identity', 'Очистить личность')}</span>
            </button>
          </div>
        )}
      </div>

      <div
        onClick={handleVersionFooterClick}
        style={{
          marginTop: 8,
          paddingTop: 8,
          paddingLeft: 10,
          paddingRight: 10,
          borderTop: 'none',
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'center',
          fontSize: 12,
          color: MD3.onSurfaceVar,
          opacity: 0.78,
          userSelect: 'none',
          cursor: 'default',
        }}
      >
        <span>orBIT {appVersion || '2.3.1'}</span>
      </div>
      <ExperimentalSettingsModal
        isOpen={experimentalOpen}
        onClose={() => setExperimentalOpen(false)}
      />
    </aside>
  );
};
