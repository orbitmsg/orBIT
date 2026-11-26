import React, { useState, useEffect } from 'react';
import { useTranslation } from 'react-i18next';
import { motion, AnimatePresence } from 'framer-motion';
import { useAuthStore } from '../../../store/useAuthStore';
import { useConnectionStore } from '../../../store/useConnectionStore';
import { useChatStore } from '../../../store/useChatStore';
import { callSoundService } from '../../../services/callSoundService';
import { formatLastSeen } from '../../../utils/messageUtils';
import { Avatar } from '../../common/Avatar';
import { OnlineIndicator } from '../../common/OnlineIndicator';
import { GearIcon, MicToggleIcon, HeadphonesToggleIcon } from './ProfileDockIcons';
import { maskPersonName } from '../../../utils/screenshotMask';

export interface UserDockPanelProps {
  onOpenProfile?: () => void;
  onOpenSettings?: () => void;
}

export const UserDockPanel: React.FC<UserDockPanelProps> = ({
  onOpenProfile,
  onOpenSettings,
}) => {
  const { t } = useTranslation();
  const nickname = useAuthStore((s) => s.nickname);
  const avatarUrl = useAuthStore((s) => s.avatarUrl);
  const isScreenshotMaskActive = useChatStore((s) => s.isScreenshotMaskActive);
  const networkStatus = useConnectionStore((s) => s.networkStatus);
  const lastConnectedAt = useConnectionStore((s) => s.lastConnectedAt);
  const isServerConnected = networkStatus === 'connected';
  const [isMicMuted, setIsMicMuted] = useState(false);
  const [isDeafened, setIsDeafened] = useState(false);
  const [isProfileHovered, setIsProfileHovered] = useState(false);
  const [, setTick] = useState(0);

  useEffect(() => {
    if (isServerConnected) return;
    const timer = setInterval(() => {
      setTick((v) => v + 1);
    }, 30000);
    return () => clearInterval(timer);
  }, [isServerConnected]);

  const dockRingColor = isProfileHovered
    ? 'color-mix(in srgb, var(--accent-on-color, #ffffff) 14%, #232428)'
    : '#232428';

  return (
    <div className="shrink-0 w-full z-20 select-none pointer-events-auto rounded-[10px]">
      <style>{`
        .orbita-dock-panel .dock-profile-btn:hover,
        .orbita-dock-panel .dock-btn:hover {
          background-color: color-mix(in srgb, var(--accent-on-color, #ffffff) 14%, transparent);
        }
        .orbita-dock-panel .dock-profile-btn:active,
        .orbita-dock-panel .dock-btn:active {
          background-color: color-mix(in srgb, var(--accent-on-color, #ffffff) 22%, transparent);
        }
        .orbita-dock-panel .pdi-gear-wrap,
        .orbita-dock-panel .pdi-mic-unmuted,
        .orbita-dock-panel .pdi-hp-unmuted {
          color: color-mix(in srgb, var(--accent-on-color, #ffffff) 82%, transparent);
        }
        .orbita-dock-panel .dock-btn:hover .pdi-gear-wrap,
        .orbita-dock-panel .dock-btn:hover .pdi-mic-unmuted,
        .orbita-dock-panel .dock-btn:hover .pdi-hp-unmuted {
          color: var(--accent-on-color, #ffffff);
        }
      `}</style>
      <div
        className="orbita-dock-panel flex items-center justify-between px-2.5 py-1.5"
        style={{
          minHeight: '62px',
          height: '62px',
          backgroundColor: '#232428',
          borderRadius: '10px',
          boxShadow: '0 4px 16px rgba(0, 0, 0, 0.45)',
          border: 'none',
          outline: 'none',
          color: '#ffffff',
          boxSizing: 'border-box',
        }}
      >
        <button
          type="button"
          onClick={() => {
            if (onOpenProfile) {
              onOpenProfile();
            } else {
              useChatStore.getState().openSettings('profile');
            }
          }}
          onMouseEnter={() => setIsProfileHovered(true)}
          onMouseLeave={() => setIsProfileHovered(false)}
          aria-label={t('mainMenu.my_profile', 'Мой профиль')}
          className="dock-profile-btn flex items-center gap-2.5 min-w-0 flex-1 rounded-xl transition-colors bg-transparent border-none outline-none cursor-pointer text-left p-1"
          style={{
            WebkitTapHighlightColor: 'transparent',
            borderRadius: '4px',
            outline: 'none',
            boxShadow: 'none',
            border: 'none',
            color: 'var(--accent-on-color, #ffffff)',
          }}
        >
          <div className="relative shrink-0">
            <Avatar
              src={avatarUrl}
              alt={nickname || 'Saizzi'}
              className="w-[42px] h-[42px]"
              style={{ borderRadius: '12px' }}
            />
            <OnlineIndicator
              online={isServerConnected}
              showOffline={!isServerConnected}
              size="xs"
              ringColor={dockRingColor}
              color="var(--accent-color, #917bbd)"
              ariaLabel={isServerConnected ? t('discord.online', 'В сети') : networkStatus === 'offline' ? t('common.network_waiting', 'Ожидание сети...') : t('common.network_connecting_title', 'Соединение...')}
            />
          </div>
          <div className="flex flex-col min-w-0 flex-1 leading-none overflow-hidden">
            <div className="h-[18px] relative flex items-center min-w-0">
              <AnimatePresence mode="wait" initial={false}>
                {isServerConnected ? (
                  <motion.span
                    key="nickname"
                    initial={{ opacity: 0, y: -3 }}
                    animate={{ opacity: 1, y: 0 }}
                    exit={{ opacity: 0, y: 3 }}
                    transition={{ duration: 0.2 }}
                    className="text-[14px] font-bold truncate leading-tight block w-full"
                    style={{ color: 'var(--accent-on-color, #ffffff)' }}
                  >
                    {isScreenshotMaskActive ? maskPersonName(nickname, t('settings.masked_user', 'Пользователь')) : nickname || 'Saizzi'}
                  </motion.span>
                ) : networkStatus === 'offline' ? (
                  <motion.span
                    key="offline"
                    initial={{ opacity: 0, y: -3 }}
                    animate={{ opacity: 1, y: 0 }}
                    exit={{ opacity: 0, y: 3 }}
                    transition={{ duration: 0.2 }}
                    className="text-[13px] font-semibold truncate leading-tight block w-full text-amber-300"
                  >
                    {t('common.network_waiting', 'Ожидание сети...')}
                  </motion.span>
                ) : (
                  <motion.span
                    key="connecting"
                    initial={{ opacity: 0, y: -3 }}
                    animate={{ opacity: 1, y: 0 }}
                    exit={{ opacity: 0, y: 3 }}
                    transition={{ duration: 0.2 }}
                    className="text-[13px] font-semibold truncate leading-tight block w-full flex items-center"
                    style={{ color: 'var(--accent-on-color, #ffffff)' }}
                  >
                    <span>Connecting</span>
                    <span className="orbita-typing-dots" aria-hidden="true">
                      <span className="orbita-typing-dot" />
                      <span className="orbita-typing-dot" />
                      <span className="orbita-typing-dot" />
                    </span>
                  </motion.span>
                )}
              </AnimatePresence>
            </div>
            <div className="h-[15px] relative flex items-center min-w-0 mt-0.5">
              <AnimatePresence mode="wait" initial={false}>
                {isServerConnected ? (
                  <motion.span
                    key="online"
                    initial={{ opacity: 0, y: 2 }}
                    animate={{ opacity: 1, y: 0 }}
                    exit={{ opacity: 0, y: -2 }}
                    transition={{ duration: 0.2 }}
                    className="text-[12px] truncate block w-full"
                    style={{ color: 'var(--accent-text, var(--accent-color, #917bbd))' }}
                  >
                    {t('discord.online', 'В сети')}
                  </motion.span>
                ) : (
                  <motion.span
                    key="lastSeen"
                    initial={{ opacity: 0, y: 2 }}
                    animate={{ opacity: 1, y: 0 }}
                    exit={{ opacity: 0, y: -2 }}
                    transition={{ duration: 0.2 }}
                    className="text-[11px] truncate block w-full"
                    style={{ color: 'color-mix(in srgb, var(--accent-on-color, #ffffff) 70%, transparent)' }}
                  >
                    {formatLastSeen(lastConnectedAt, t)}
                  </motion.span>
                )}
              </AnimatePresence>
            </div>
          </div>
        </button>

        <div className="flex items-center gap-1 shrink-0">
          <button
            type="button"
            onClick={(e) => {
              e.currentTarget.blur();
              const next = !isMicMuted;
              setIsMicMuted(next);
              if (!next && isDeafened) {
                setIsDeafened(false);
              }
              callSoundService.play(next ? 'mute' : 'unmute');
            }}
            aria-label={isMicMuted ? t('discord.unmuteMicrophone', 'Включить микрофон') : t('discord.muteMicrophone', 'Отключить микрофон')}
            className="dock-btn flex items-center justify-center m-0 bg-transparent transition-colors duration-150 border-none outline-none select-none cursor-pointer"
            style={{
              WebkitTapHighlightColor: 'transparent',
              width: '32px',
              height: '32px',
              borderRadius: '4px',
              outline: 'none',
              boxShadow: 'none',
              border: 'none',
              color: 'var(--accent-on-color, #ffffff)',
            }}
          >
            <MicToggleIcon muted={isMicMuted} />
          </button>

          <button
            type="button"
            onClick={(e) => {
              e.currentTarget.blur();
              const next = !isDeafened;
              setIsDeafened(next);
              if (next) {
                setIsMicMuted(true);
              } else {
                setIsMicMuted(false);
              }
              callSoundService.play(next ? 'mute' : 'unmute');
            }}
            aria-label={isDeafened ? t('discord.undeafenAudio', 'Включить звук') : t('discord.deafenAudio', 'Заглушить звук')}
            className="dock-btn flex items-center justify-center m-0 bg-transparent transition-colors duration-150 border-none outline-none select-none cursor-pointer"
            style={{
              WebkitTapHighlightColor: 'transparent',
              width: '32px',
              height: '32px',
              borderRadius: '4px',
              outline: 'none',
              boxShadow: 'none',
              border: 'none',
              color: 'var(--accent-on-color, #ffffff)',
            }}
          >
            <HeadphonesToggleIcon muted={isDeafened} />
          </button>

          <button
            type="button"
            onClick={(e) => {
              e.currentTarget.blur();
              if (onOpenSettings) {
                onOpenSettings();
              } else {
                useChatStore.getState().openSettings('main');
              }
            }}
            aria-label={t('discord.userSettings', 'Настройки пользователя')}
            className="dock-btn flex items-center justify-center m-0 bg-transparent transition-colors duration-150 border-none outline-none select-none cursor-pointer"
            style={{
              WebkitTapHighlightColor: 'transparent',
              width: '32px',
              height: '32px',
              borderRadius: '4px',
              outline: 'none',
              boxShadow: 'none',
              border: 'none',
              color: 'var(--accent-on-color, #ffffff)',
            }}
          >
            <GearIcon />
          </button>
        </div>
      </div>
    </div>
  );
};
