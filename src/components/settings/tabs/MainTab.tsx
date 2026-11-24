import React from 'react';
import { motion } from 'framer-motion';
import { useTranslation } from 'react-i18next';
import {
  ChevronRight,
  User,
  Database,
  RotateCcw,
  Trash2,
  BatteryCharging,
  Bell,
  Lock,
  Wifi,
  Phone,
  Sliders,
  Globe,
  HelpCircle,
  KeyRound,
  AtSign,
  Info,
  Cake,
  MessageSquare,
} from 'lucide-react';
import { Avatar } from '../../common/Avatar';
import { DeveloperBadge } from '../../ui/DeveloperBadge';
import { SettingsFolderIcon } from '../ChatFoldersSettings';
import { MD3, Block, QrCodeMiniIcon, type TabId } from '../SettingsShared';
import { type ChatFolder } from '../../../store/useChatStore';
import { useConnectionStore } from '../../../store/useConnectionStore';
import { formatBirthday } from '../../../utils/birthday';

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

const TgBadgeIcon = ({ bg, children }: { bg: string; children: React.ReactNode }) => (
  <div
    style={{
      width: 30,
      height: 30,
      borderRadius: 9,
      backgroundColor: bg,
      color: '#ffffff',
      display: 'flex',
      alignItems: 'center',
      justifyContent: 'center',
      flexShrink: 0,
    }}
  >
    {children}
  </div>
);

const TgSettingRow = ({
  badgeBg,
  icon,
  title,
  subtitle,
  rightElement,
  onClick,
  danger = false,
}: {
  badgeBg?: string;
  icon: React.ReactNode;
  title: string;
  subtitle?: string;
  rightElement?: React.ReactNode;
  onClick: () => void;
  danger?: boolean;
}) => (
  <button
    type="button"
    onClick={onClick}
    aria-label={title}
    style={{
      display: 'flex',
      alignItems: 'center',
      gap: 14,
      padding: subtitle ? '9px 12px' : '10px 12px',
      borderRadius: 12,
      margin: '1px 6px',
      width: 'calc(100% - 12px)',
      cursor: 'pointer',
      transition: 'background-color 140ms ease',
      backgroundColor: 'transparent',
      border: 'none',
      outline: 'none',
      boxSizing: 'border-box',
      textAlign: 'left',
      userSelect: 'none',
    }}
    onMouseEnter={(e) => {
      e.currentTarget.style.backgroundColor = danger ? 'rgba(255, 89, 90, 0.1)' : 'var(--surface-hover)';
    }}
    onMouseLeave={(e) => {
      e.currentTarget.style.backgroundColor = 'transparent';
    }}
  >
    {badgeBg ? (
      <TgBadgeIcon bg={badgeBg}>{icon}</TgBadgeIcon>
    ) : (
      <div
        style={{
          width: 30,
          height: 30,
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'center',
          color: danger ? MD3.error : MD3.onSurface,
          flexShrink: 0,
        }}
      >
        {icon}
      </div>
    )}
    <div style={{ flex: 1, minWidth: 0, display: 'flex', flexDirection: 'column', gap: 1 }}>
      <span
        style={{
          fontSize: 14.5,
          fontWeight: 500,
          color: danger ? MD3.error : MD3.onSurface,
          lineHeight: 1.3,
          overflow: 'hidden',
          textOverflow: 'ellipsis',
          whiteSpace: 'nowrap',
        }}
      >
        {title}
      </span>
      {subtitle && (
        <span
          style={{
            fontSize: 12.5,
            fontWeight: 400,
            color: MD3.onSurfaceVar,
            lineHeight: 1.3,
            overflow: 'hidden',
            textOverflow: 'ellipsis',
            whiteSpace: 'nowrap',
          }}
        >
          {subtitle}
        </span>
      )}
    </div>
    {rightElement}
  </button>
);

export const MainTab = ({
  avatarUrl,
  nickname,
  username,
  bio,
  birthday,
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
  handleCopyCode,
  handleCopyUsername,
  setDeleteModalOpen,
}: MainTabProps) => {
  const { t, i18n } = useTranslation();
  const connectionStatus = useConnectionStore((s) => s.connectionStatus);

  const getProxyStatusText = () => {
    if (!proxyEnabled) return t('proxy.direct_short');
    if (connectionStatus === 'error') return t('proxy.status_error');
    if (connectionStatus === 'connecting') return t('proxy.status_connecting');
    return activeProxy ? activeProxy.name : t('proxy.enabled');
  };

  const getProxyStatusColor = () => {
    if (!proxyEnabled || connectionStatus === 'connecting') return MD3.onSurfaceVar;
    if (connectionStatus === 'error') return MD3.error;
    return 'var(--accent-text, var(--accent-color, #8774E1))';
  };

  return (
    <motion.div
      initial={{ opacity: 0 }}
      animate={{ opacity: 1 }}
      transition={{ duration: 0.18 }}
      style={{ display: 'flex', flexDirection: 'column', gap: 12, paddingBottom: 20 }}
    >
      <div
        onClick={() => pushTab('myAccount')}
        style={{
          display: 'flex',
          flexDirection: 'column',
          alignItems: 'center',
          justifyContent: 'center',
          padding: '16px 16px 8px',
          cursor: 'pointer',
          userSelect: 'none',
        }}
      >
        <div style={{ position: 'relative', width: 96, height: 96, marginBottom: 12 }}>
          <Avatar
            src={avatarUrl}
            alt={nickname || '?'}
            className="w-24 h-24 rounded-full"
            style={{ width: 96, height: 96, borderRadius: '50%' }}
          />
        </div>

        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 5, maxWidth: '100%' }}>
          <span
            style={{
              fontSize: 20,
              fontWeight: 600,
              color: MD3.onSurface,
              lineHeight: 1.25,
              textAlign: 'center',
            }}
            className="truncate"
          >
            {nickname || 'User'}
          </span>
          <DeveloperBadge
            userId={userId || myCode}
            size={28}
            onClick={(e) => {
              e?.stopPropagation();
              triggerDevToast();
            }}
          />
        </div>

        <div
          style={{
            fontSize: 13.5,
            fontWeight: 400,
            color: MD3.onSurfaceVar,
            marginTop: 2,
          }}
        >
          {t('userStatus.just_now', 'был(а) только что')}
        </div>
      </div>

      <Block>
        <TgSettingRow
          badgeBg="#34c759"
          icon={<KeyRound size={16} strokeWidth={2.2} />}
          title={myCode || userId || '------'}
          subtitle={t('profile.account_id', 'ID аккаунта')}
          onClick={handleCopyCode}
        />

        <TgSettingRow
          badgeBg="#3390ec"
          icon={<AtSign size={16} strokeWidth={2.2} />}
          title={username ? `@${username}` : t('profile.username_not_set', 'Не установлено')}
          subtitle={t('profile.username_label', 'Имя пользователя')}
          onClick={() => (username ? handleCopyUsername() : pushTab('myAccount'))}
          rightElement={
            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                pushTab('qrCode');
              }}
              aria-label={t('qrModal.title', 'Получить QR-код')}
              style={{
                background: 'transparent',
                border: 'none',
                borderRadius: '50%',
                color: 'var(--accent-text, var(--accent-color, #8774E1))',
                cursor: 'pointer',
                width: 34,
                height: 34,
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                transition: 'background-color 140ms ease',
              }}
              onMouseEnter={(e) => {
                e.currentTarget.style.backgroundColor = 'var(--surface-hover)';
              }}
              onMouseLeave={(e) => {
                e.currentTarget.style.backgroundColor = 'transparent';
              }}
            >
              <QrCodeMiniIcon size={20} color="currentColor" />
            </button>
          }
        />

        <TgSettingRow
          badgeBg="#7c8798"
          icon={<Info size={16} strokeWidth={2.2} />}
          title={bio || t('profile.add_bio', 'Добавить информацию о себе')}
          subtitle={t('profile.bio_placeholder', 'О себе')}
          onClick={() => pushTab('myAccount')}
        />

        <TgSettingRow
          badgeBg="#a855f7"
          icon={<Cake size={16} strokeWidth={2.2} />}
          title={birthday ? formatBirthday(birthday, i18n.language) : t('profile.birthday_not_set', 'Не указан')}
          subtitle={t('profile.birthday', 'День рождения')}
          onClick={() => pushTab('myAccount')}
        />
      </Block>

      <Block>
        <TgSettingRow
          badgeBg="#3390ec"
          icon={<User size={16} strokeWidth={2.2} />}
          title={t('settings.my_account', 'Мой аккаунт')}
          subtitle={t('settings.my_account_sub', 'Имя пользователя, «О себе», день рождения')}
          onClick={() => pushTab('myAccount')}
        />

        <TgSettingRow
          badgeBg="#ff9500"
          icon={<MessageSquare size={16} strokeWidth={2.2} />}
          title={t('settings.chat_settings', 'Настройка чатов')}
          subtitle={t('settings.chat_settings_sub', 'Обои, тема, размер текста, клавиатура')}
          onClick={() => pushTab('chats')}
        />

        <TgSettingRow
          badgeBg="#ff3b30"
          icon={<Bell size={16} strokeWidth={2.2} />}
          title={t('common.notifications', 'Уведомления')}
          subtitle={t('settings.notifications_sub', 'Звуки, звонки, счётчик сообщений')}
          onClick={() => pushTab('notifications')}
        />

        <TgSettingRow
          badgeBg="#8e8e93"
          icon={<Lock size={16} strokeWidth={2.2} />}
          title={t('settings.privacy', 'Конфиденциальность')}
          subtitle={t('settings.privacy_sub', 'Код-пароль, Orbita Key, защита')}
          onClick={() => pushTab('security')}
        />

        <TgSettingRow
          badgeBg="#0ea5e9"
          icon={<SettingsFolderIcon size={16} style={{ color: '#ffffff' }} />}
          title={t('settings.chat_folders', 'Папки с чатами')}
          onClick={() => pushTab('folders')}
          rightElement={
            folders.length > 0 ? (
              <span style={{ fontSize: 13.5, color: MD3.onSurfaceVar, paddingRight: 4 }}>
                {folders.length}
              </span>
            ) : undefined
          }
        />

        <TgSettingRow
          badgeBg="#30d158"
          icon={<Database size={16} strokeWidth={2.2} />}
          title={t('settings.data_memory', 'Данные и память')}
          onClick={() => pushTab('dataMemory')}
        />

        <TgSettingRow
          badgeBg="#f59e0b"
          icon={<BatteryCharging size={16} strokeWidth={2.2} />}
          title={t('settings.energy_and_animations', 'Заряд батареи и анимации')}
          onClick={() => pushTab('energy')}
        />

        <TgSettingRow
          badgeBg="#22c55e"
          icon={<Phone size={16} strokeWidth={2.2} />}
          title={t('settings.calls', 'Звонки')}
          onClick={() => pushTab('calls')}
        />

        <TgSettingRow
          badgeBg="#6366f1"
          icon={<Wifi size={16} strokeWidth={2.2} />}
          title={t('settings.connection', 'Подключение')}
          onClick={() => pushTab('connection')}
          rightElement={
            <div style={{ display: 'flex', alignItems: 'center', gap: 4 }}>
              <span style={{ fontSize: 13, color: getProxyStatusColor() }}>
                {getProxyStatusText()}
              </span>
              <ChevronRight size={16} color={MD3.onSurfaceVar} />
            </div>
          }
        />

        <TgSettingRow
          badgeBg="#af52de"
          icon={<Globe size={16} strokeWidth={2.2} />}
          title={t('settings.language', 'Язык')}
          onClick={() => pushTab('language')}
          rightElement={
            <div style={{ display: 'flex', alignItems: 'center', gap: 4 }}>
              <span style={{ fontSize: 13, color: MD3.onSurfaceVar }}>
                {languageDisplayOptions.find((o) => o.value === language)?.label || language || '...'}
              </span>
              <ChevronRight size={16} color={MD3.onSurfaceVar} />
            </div>
          }
        />

        <TgSettingRow
          badgeBg="#64748b"
          icon={<Sliders size={16} strokeWidth={2.2} />}
          title={t('settings.preferences', 'Предпочтения')}
          onClick={() => pushTab('preferences')}
        />

        <TgSettingRow
          badgeBg="#06b6d4"
          icon={<RotateCcw size={16} strokeWidth={2.2} />}
          title={t('backup.title', 'Резервные копии')}
          onClick={() => pushTab('backup')}
        />
      </Block>

      <Block>
        <TgSettingRow
          badgeBg="#3b82f6"
          icon={<HelpCircle size={16} strokeWidth={2.2} />}
          title={t('common.help', 'Помощь')}
          onClick={() => {
            if ((window as any).orbita?.openExternal) {
              (window as any).orbita.openExternal('https://github.com/saizzi/orbita-messenger');
            }
          }}
        />
        <TgSettingRow
          icon={<Trash2 size={18} style={{ color: MD3.error }} />}
          title={t('common.clear_identity', 'Удалить аккаунт')}
          onClick={() => setDeleteModalOpen(true)}
          danger
        />
      </Block>

      <div
        style={{
          padding: '6px 20px 12px',
          textAlign: 'center',
          color: MD3.onSurfaceVar,
          fontSize: 12.5,
          userSelect: 'none',
        }}
      >
        orBIT Messenger Desktop v{appVersion || '2.0.2'}
      </div>
    </motion.div>
  );
};
