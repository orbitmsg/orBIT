import React, { useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Avatar } from '../../common/Avatar';
import { DeveloperBadge } from '../../ui/DeveloperBadge';
import {
  WebAAccountFilledIcon,
  WebAAppearanceFilledIcon,
  WebANotificationsFilledIcon,
  WebALockFilledIcon,
  WebAPieChartFilledIcon,
  WebAFolderFilledIcon,
  WebAAnimationsFilledIcon,
  WebAPhoneFilledIcon,
  WebASettingsFilledIcon,
  WebAWebFilledIcon,
  WebAHelpFilledIcon,
  WebADeleteFilledIcon,
} from '../../common/WebAIcons';
import { MD3, Block, type TabId } from '../SettingsShared';
import { ExperimentalSettingsModal } from '../ExperimentalSettingsModal';
import { type ChatFolder, useChatStore } from '../../../store/useChatStore';
import { useConnectionStore } from '../../../store/useConnectionStore';
import { maskPersonName } from '../../../utils/screenshotMask';

export interface MainTabProps {
  avatarUrl: string | null;
  nickname: string;
  username: string | null;
  bio: string | null;
  birthday: string | null;
  userId: string | null;
  myCode: string;
  appVersion: string;
  proxyEnabled: boolean;
  activeProxy: any;
  folders: ChatFolder[];
  language: string | null;
  languageDisplayOptions: { value: string; label: string }[];
  pushTab: (tab: TabId) => void;
  triggerDevToast: () => void;
  handleCopyCode: () => void;
  handleCopyUsername: () => void;
  setDeleteModalOpen: (val: boolean) => void;
}

const WebASettingItem = ({
  icon,
  title,
  subtitle,
  rightValue,
  onClick,
  destructive = false,
}: {
  icon: React.ReactNode;
  title: string;
  subtitle?: string;
  rightValue?: React.ReactNode;
  onClick: () => void;
  destructive?: boolean;
}) => (
  <button
    type="button"
    onClick={onClick}
    aria-label={title}
    className="rp"
    style={{
      display: 'flex',
      alignItems: 'center',
      gap: 20,
      minHeight: 50,
      padding: subtitle ? '8px 12px' : '10px 12px',
      borderRadius: 10,
      width: '100%',
      cursor: 'pointer',
      backgroundColor: 'transparent',
      border: 'none',
      outline: 'none',
      textAlign: 'left',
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
    <div
      style={{
        width: 24,
        height: 24,
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
        flexShrink: 0,
        color: destructive ? MD3.error : 'var(--text-main, #ffffff)',
        opacity: destructive ? 1 : 0.78,
      }}
    >
      {icon}
    </div>
    <div style={{ flex: 1, minWidth: 0, display: 'flex', flexDirection: 'column', gap: 1 }}>
      <span
        style={{
          fontSize: 15,
          fontWeight: 500,
          lineHeight: '20px',
          color: destructive ? MD3.error : MD3.onSurface,
        }}
      >
        {title}
      </span>
      {subtitle && (
        <span
          style={{
            fontSize: 13,
            lineHeight: '17px',
            color: MD3.onSurfaceVar,
            overflow: 'hidden',
            textOverflow: 'ellipsis',
            whiteSpace: 'nowrap',
          }}
        >
          {subtitle}
        </span>
      )}
    </div>
    {rightValue !== undefined && rightValue !== null && (
      <div
        style={{
          display: 'flex',
          alignItems: 'center',
          gap: 6,
          flexShrink: 0,
          marginLeft: 8,
          fontSize: 14,
          color: MD3.onSurfaceVar,
        }}
      >
        {rightValue}
      </div>
    )}
  </button>
);

export const MainTab = React.memo(({
  avatarUrl,
  nickname,
  username,
  userId,
  myCode,
  appVersion,
  proxyEnabled,
  activeProxy,
  folders,
  language,
  languageDisplayOptions,
  pushTab,
  triggerDevToast,
  setDeleteModalOpen,
}: MainTabProps) => {
  const { t } = useTranslation();
  const isServerConnected = useConnectionStore((s) => s.isServerConnected);
  const connectionStatus = useConnectionStore((s) => s.connectionStatus);
  const isScreenshotMaskActive = useChatStore((s) => s.isScreenshotMaskActive);
  const [experimentalOpen, setExperimentalOpen] = useState(false);
  const versionClickCountRef = useRef(0);
  const versionClickTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const currentLanguageLabel =
    languageDisplayOptions.find((l) => l.value === (language || 'ru'))?.label || language || 'Русский';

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

  const displayNickname = isScreenshotMaskActive
    ? maskPersonName(nickname, t('settings.masked_user', 'Пользователь'))
    : nickname || 'Saizzi';

  const displayVersion = appVersion || '2.3.1';

  return (
    <div
      style={{
        display: 'flex',
        flexDirection: 'column',
        gap: 10,
        paddingBottom: 16,
      }}
    >
      <div
        style={{
          display: 'flex',
          flexDirection: 'column',
          alignItems: 'center',
          justifyContent: 'center',
          padding: '14px 20px 10px',
        }}
      >
        <div
          onClick={() => pushTab('myAccount')}
          style={{
            position: 'relative',
            width: 96,
            height: 96,
            borderRadius: '50%',
            overflow: 'hidden',
            marginBottom: 12,
            cursor: 'pointer',
            backgroundColor: 'var(--settings-surface, #212121)',
            userSelect: 'none',
          }}
        >
          <Avatar
            src={avatarUrl}
            alt={displayNickname}
            className="w-24 h-24 rounded-full"
            style={{ width: '96px', height: '96px', borderRadius: '50%' }}
          />
        </div>
        <div style={{ display: 'flex', alignItems: 'center', gap: 5, maxWidth: '100%' }}>
          <span
            className="select-text cursor-text"
            style={{
              fontSize: 19,
              fontWeight: 600,
              color: MD3.onSurface,
              lineHeight: '24px',
              overflow: 'hidden',
              textOverflow: 'ellipsis',
              whiteSpace: 'nowrap',
              userSelect: 'text',
              WebkitUserSelect: 'text',
            }}
          >
            {displayNickname}
          </span>
          {!isScreenshotMaskActive && (
            <DeveloperBadge
              userId={userId || myCode}
              nickname={nickname}
              username={username || undefined}
              size={22}
              onClick={() => triggerDevToast()}
            />
          )}
        </div>
        <span
          style={{
            fontSize: 13.5,
            color: isServerConnected ? MD3.primary : MD3.onSurfaceVar,
            marginTop: 2,
            userSelect: 'none',
          }}
        >
          {isServerConnected ? t('chatWindow.online', 'в сети') : t('chatWindow.offline', 'не в сети')}
        </span>
      </div>

      <Block>
        <WebASettingItem
          icon={<WebAAccountFilledIcon size={22} />}
          title={t('settings.my_account', 'Мой аккаунт')}
          subtitle={t('settings.my_account_sub', 'Имя, @username, «О себе», дата рождения')}
          onClick={() => pushTab('myAccount')}
        />
        <WebASettingItem
          icon={<WebAAppearanceFilledIcon size={22} />}
          title={t('settings.chat_settings', 'Настройка чатов')}
          subtitle={t('settings.chat_settings_sub', 'Обои, тема, шрифт, клавиша отправки')}
          onClick={() => pushTab('chats')}
        />
        <WebASettingItem
          icon={<WebAFolderFilledIcon size={22} />}
          title={t('settings.chat_folders', 'Папки с чатами')}
          rightValue={folders.length > 0 ? <span>{folders.length}</span> : undefined}
          onClick={() => pushTab('folders')}
        />
        <WebASettingItem
          icon={<WebAAnimationsFilledIcon size={22} />}
          title={t('settings.energy_and_animations', 'Анимации и энергия')}
          subtitle={t('settings.energy_sub', 'Стикеры, эмодзи, эффекты')}
          onClick={() => pushTab('energy')}
        />
      </Block>

      <Block>
        <WebASettingItem
          icon={<WebANotificationsFilledIcon size={22} />}
          title={t('common.notifications', 'Уведомления и звуки')}
          subtitle={t('settings.notifications_sub', 'Звуки, предпросмотр, счётчик')}
          onClick={() => pushTab('notifications')}
        />
        <WebASettingItem
          icon={<WebALockFilledIcon size={22} />}
          title={t('settings.privacy', 'Конфиденциальность')}
          subtitle={t('settings.privacy_sub', 'Код-пароль, Orbita Key, резервные копии')}
          onClick={() => pushTab('security')}
        />
        <WebASettingItem
          icon={<WebAPieChartFilledIcon size={22} />}
          title={t('settings.data_memory', 'Данные и память')}
          subtitle={t('settings.data_memory_sub', 'Кэш, автозагрузка, папка хранения')}
          onClick={() => pushTab('dataMemory')}
        />
        <WebASettingItem
          icon={<WebAPhoneFilledIcon size={22} />}
          title={t('settings.calls', 'Звонки')}
          subtitle={t('settings.calls_sub', 'Микрофон, камера, шумоподавление')}
          onClick={() => pushTab('calls')}
        />
      </Block>

      <Block>
        <WebASettingItem
          icon={<WebASettingsFilledIcon size={22} />}
          title={t('settings.advanced_settings', 'Продвинутые настройки')}
          subtitle={t('settings.advanced_settings_sub', 'Прокси, окна, автозапуск, обновления')}
          rightValue={
            proxyEnabled ? (
              <span style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}>
                <span
                  style={{
                    width: 7,
                    height: 7,
                    borderRadius: '50%',
                    backgroundColor:
                      connectionStatus === 'error'
                        ? MD3.error
                        : connectionStatus === 'connecting'
                        ? MD3.onSurfaceVar
                        : MD3.primary,
                  }}
                />
                <span>{activeProxy?.name || t('proxy.enabled', 'Прокси')}</span>
              </span>
            ) : undefined
          }
          onClick={() => pushTab('preferences')}
        />
        <WebASettingItem
          icon={<WebAWebFilledIcon size={22} />}
          title={t('settings.language', 'Язык')}
          rightValue={<span>{currentLanguageLabel}</span>}
          onClick={() => pushTab('language')}
        />
      </Block>

      <Block>
        <WebASettingItem
          icon={<WebAHelpFilledIcon size={22} />}
          title={t('common.help', 'Помощь')}
          onClick={() => {
            if (typeof window !== 'undefined' && (window as any).orbita?.openExternal) {
              (window as any).orbita.openExternal('https://orbitad.vercel.app');
            }
          }}
        />
        <WebASettingItem
          icon={<WebADeleteFilledIcon size={22} />}
          title={t('common.clear_identity', 'Удалить аккаунт')}
          destructive
          onClick={() => setDeleteModalOpen(true)}
        />
      </Block>

      <div
        style={{
          padding: '8px 20px 6px',
          textAlign: 'center',
          userSelect: 'none',
        }}
      >
        <span
          onClick={handleVersionFooterClick}
          style={{
            color: MD3.onSurfaceVar,
            fontSize: 13,
            fontWeight: 500,
            cursor: 'default',
            display: 'inline-block',
            padding: '4px 10px',
            borderRadius: 8,
          }}
        >
          orBIT {displayVersion}
        </span>
      </div>

      <ExperimentalSettingsModal
        isOpen={experimentalOpen}
        onClose={() => setExperimentalOpen(false)}
      />
    </div>
  );
});
