import React from 'react';
import { useTranslation } from 'react-i18next';
import { Volume2, Bell, MessageSquare, Users, Heart, AtSign, Pin } from 'lucide-react';
import { NotificationMonitor, NotificationCountSelector } from '../NotificationPreview';
import {
  Block,
  SettingsRow,
  SectionHeader,
  M3Switch,
  TaskbarIcon,
  NotificationSenderAvatar,
  OrbitaLogoAvatar,
  TogglePill,
} from '../SettingsShared';
import { BubbleSlider } from '../AppearanceSettings';
import type { NotificationPosition } from '../../../store/useChatStore';
import { useChatStore } from '../../../store/useChatStore';
import { useAuthStore } from '../../../store/useAuthStore';
import { maskPersonName } from '../../../utils/screenshotMask';

export interface NotificationsTabProps {
  notificationsEnabled: boolean;
  setNotificationsEnabled: (val: boolean) => void;
  notificationFlashTaskbar: boolean;
  setNotificationFlashTaskbar: (val: boolean) => void;
  notificationSoundEnabled: boolean;
  setNotificationSoundEnabled: (val: boolean) => void;
  notificationVolume: number;
  setNotificationVolume: (val: number) => void;
  notificationShowName: boolean;
  setNotificationShowName: (val: boolean) => void;
  notificationShowText: boolean;
  setNotificationShowText: (val: boolean) => void;
  notificationNativeWindows: boolean;
  setNotificationNativeWindows: (val: boolean) => void;
  notificationRespectFocus: boolean;
  setNotificationRespectFocus: (val: boolean) => void;
  notificationCount: number;
  setNotificationCount: (val: number) => void;
  notificationPosition: NotificationPosition;
  setNotificationPosition: (val: NotificationPosition) => void;
}

export const NotificationsTab = React.memo(({
  notificationsEnabled,
  setNotificationsEnabled,
  notificationFlashTaskbar,
  setNotificationFlashTaskbar,
  notificationSoundEnabled,
  setNotificationSoundEnabled,
  notificationVolume,
  setNotificationVolume,
  notificationShowName,
  setNotificationShowName,
  notificationShowText,
  setNotificationShowText,
  notificationNativeWindows,
  setNotificationNativeWindows,
  notificationRespectFocus,
  setNotificationRespectFocus,
  notificationCount,
  setNotificationCount,
  notificationPosition,
  setNotificationPosition,
}: NotificationsTabProps) => {
  const { t } = useTranslation();
  const userNickname = useAuthStore((s) => s.nickname);
  const isScreenshotMaskActive = useChatStore((s) => s.isScreenshotMaskActive);
  const notificationPrivateEnabled = useChatStore((s) => s.notificationPrivateEnabled);
  const setNotificationPrivateEnabled = useChatStore((s) => s.setNotificationPrivateEnabled);
  const notificationPrivatePreview = useChatStore((s) => s.notificationPrivatePreview);
  const setNotificationPrivatePreview = useChatStore((s) => s.setNotificationPrivatePreview);
  const notificationGroupsEnabled = useChatStore((s) => s.notificationGroupsEnabled);
  const setNotificationGroupsEnabled = useChatStore((s) => s.setNotificationGroupsEnabled);
  const notificationGroupsPreview = useChatStore((s) => s.notificationGroupsPreview);
  const setNotificationGroupsPreview = useChatStore((s) => s.setNotificationGroupsPreview);
  const notificationMentionsEnabled = useChatStore((s) => s.notificationMentionsEnabled);
  const setNotificationMentionsEnabled = useChatStore((s) => s.setNotificationMentionsEnabled);
  const notificationReactionsEnabled = useChatStore((s) => s.notificationReactionsEnabled);
  const setNotificationReactionsEnabled = useChatStore((s) => s.setNotificationReactionsEnabled);
  const notificationPinnedEnabled = useChatStore((s) => s.notificationPinnedEnabled);
  const setNotificationPinnedEnabled = useChatStore((s) => s.setNotificationPinnedEnabled);
  return (
          <div>
            <SectionHeader title={t('settings.general_settings') || 'Общие настройки'} />
            <Block style={{ marginBottom: 4 }}>
              <SettingsRow
                label={t('settings.desktop_notifications') || 'Уведомления на рабочем столе'}
                icon={<Bell size={18} />}
                right={
                  <M3Switch
                    checked={notificationsEnabled}
                    onChange={() => setNotificationsEnabled(!notificationsEnabled)}
                  />
                }
              />
              <SettingsRow
                label={t('settings.flash_taskbar') || 'Анимация иконки на панели задач'}
                icon={<TaskbarIcon />}
                right={
                  <M3Switch
                    checked={notificationFlashTaskbar}
                    onChange={() => setNotificationFlashTaskbar(!notificationFlashTaskbar)}
                  />
                }
              />
              <SettingsRow
                label={t('settings.sound') || 'Звук'}
                icon={<Volume2 size={18} />}
                right={
                  <M3Switch
                    checked={notificationSoundEnabled}
                    onChange={() => setNotificationSoundEnabled(!notificationSoundEnabled)}
                  />
                }
              />
            </Block>

            <BubbleSlider
              value={notificationVolume}
              onChangeCommitted={setNotificationVolume}
              min={0}
              max={100}
              step={1}
              label={t('settings.volume') || 'Громкость'}
              formatValue={(v) => `${Math.round(v)}%`}
              valuePlacement="right"
              containerStyle={{ marginTop: 22 }}
              ariaLabel={t('settings.volume') || 'Громкость'}
            />

            <div
              style={{
                backgroundColor: 'var(--surface-container, var(--bg-secondary, #1c182a))',
                borderRadius: '10px',
                padding: '12px 16px',
                margin: '4px 10px 18px 10px',
                width: 'calc(100% - 20px)',
                minHeight: '82px',
                display: 'flex',
                alignItems: 'center',
                gap: '12px',
                border: 'none',
                boxShadow: 'none',
                boxSizing: 'border-box',
                fontFamily: 'var(--main-font), "Apple Color Emoji", "Segoe UI Emoji", sans-serif',
              }}
            >
              {notificationShowName ? <NotificationSenderAvatar /> : <OrbitaLogoAvatar />}
              <div style={{ flex: 1, minWidth: 0, display: 'flex', flexDirection: 'column', justifyContent: 'center', gap: '3px' }}>
                <div style={{ fontSize: '14.5px', fontWeight: 600, color: 'var(--text-main, #ffffff)', lineHeight: 1.25 }}>
                  {notificationShowName
                    ? isScreenshotMaskActive
                      ? maskPersonName(userNickname, t('settings.masked_user', 'Пользователь'))
                      : userNickname || t('settings.preview_sender_name') || 'Saizzi'
                    : t('settings.hidden_name') || 'orBIT'}
                </div>
                <div style={{ fontSize: '13px', color: 'var(--text-dim, #a89ec4)', marginTop: '2px', lineHeight: 1.35 }}>
                  {notificationShowText ? (t('settings.preview_message_text') || 'А ты любишь пингвинов?') : (t('settings.new_message') || 'Новое сообщение')}
                </div>
              </div>
            </div>

            <div style={{ display: 'flex', justifyContent: 'center', gap: '14px', margin: '0 20px 24px 20px' }}>
              <TogglePill
                active={notificationShowName}
                label={t('settings.name') || 'Имя'}
                onClick={() => setNotificationShowName(!notificationShowName)}
              />
              <TogglePill
                active={notificationShowText}
                label={t('settings.text') || 'Текст'}
                onClick={() => setNotificationShowText(!notificationShowText)}
              />
            </div>

            <SectionHeader title={t('settings.private_chats', 'Личные чаты')} style={{ marginTop: 8 }} />
            <Block style={{ marginBottom: 8 }}>
              <SettingsRow
                label={t('settings.notify_private_chats', 'Уведомления для личных чатов')}
                icon={<MessageSquare size={18} />}
                right={
                  <M3Switch
                    checked={notificationPrivateEnabled}
                    onChange={() => setNotificationPrivateEnabled(!notificationPrivateEnabled)}
                  />
                }
              />
              <SettingsRow
                label={t('settings.message_preview', 'Предпросмотр сообщений')}
                right={
                  <M3Switch
                    checked={notificationPrivatePreview}
                    onChange={() => setNotificationPrivatePreview(!notificationPrivatePreview)}
                  />
                }
              />
            </Block>

            <SectionHeader title={t('settings.groups_section', 'Группы')} style={{ marginTop: 12 }} />
            <Block style={{ marginBottom: 8 }}>
              <SettingsRow
                label={t('settings.notify_groups', 'Уведомления для групп')}
                icon={<Users size={18} />}
                right={
                  <M3Switch
                    checked={notificationGroupsEnabled}
                    onChange={() => setNotificationGroupsEnabled(!notificationGroupsEnabled)}
                  />
                }
              />
              <SettingsRow
                label={t('settings.message_preview', 'Предпросмотр сообщений')}
                right={
                  <M3Switch
                    checked={notificationGroupsPreview}
                    onChange={() => setNotificationGroupsPreview(!notificationGroupsPreview)}
                  />
                }
              />
            </Block>

            <SectionHeader title={t('settings.notify_events', 'Что присылать в уведомлениях')} style={{ marginTop: 12 }} />
            <Block style={{ marginBottom: 8 }}>
              <SettingsRow
                label={t('settings.notify_reactions', 'Реакции')}
                icon={<Heart size={18} />}
                right={
                  <M3Switch
                    checked={notificationReactionsEnabled}
                    onChange={() => setNotificationReactionsEnabled(!notificationReactionsEnabled)}
                  />
                }
              />
              <SettingsRow
                label={t('settings.notify_mentions', 'Упоминания (@) и ответы')}
                icon={<AtSign size={18} />}
                right={
                  <M3Switch
                    checked={notificationMentionsEnabled}
                    onChange={() => setNotificationMentionsEnabled(!notificationMentionsEnabled)}
                  />
                }
              />
              <SettingsRow
                label={t('settings.notify_pinned', 'Закреплённые сообщения')}
                icon={<Pin size={18} />}
                right={
                  <M3Switch
                    checked={notificationPinnedEnabled}
                    onChange={() => setNotificationPinnedEnabled(!notificationPinnedEnabled)}
                  />
                }
              />
            </Block>

            <SectionHeader title={t('settings.system_integration') || 'Взаимодействие с системой'} style={{ marginTop: 12 }} />
            <Block style={{ marginBottom: 8 }}>
              <SettingsRow
                label={t('settings.use_windows_notifications') || 'Использовать уведомления Windows'}
                right={
                  <M3Switch
                    checked={notificationNativeWindows}
                    onChange={() => setNotificationNativeWindows(!notificationNativeWindows)}
                  />
                }
              />
              <SettingsRow
                label={t('settings.respect_focus_assist') || 'Соблюдать режим фокусирования'}
                right={
                  <M3Switch
                    checked={notificationRespectFocus}
                    onChange={() => setNotificationRespectFocus(!notificationRespectFocus)}
                  />
                }
              />
            </Block>

            <SectionHeader title={t('settings.screen_position') || 'Расположение на экране'} style={{ marginTop: 16 }} />
            <div style={{ margin: '8px 0 16px 0' }}>
              <NotificationMonitor
                count={notificationCount}
                position={notificationPosition}
                onPositionChange={setNotificationPosition}
              />
            </div>

            <SectionHeader title={t('settings.notification_count') || 'Количество уведомлений'} />
            <div style={{ margin: '4px 0 24px 0' }}>
              <NotificationCountSelector
                count={notificationCount}
                onChange={setNotificationCount}
              />
            </div>
          </div>
  );
});
