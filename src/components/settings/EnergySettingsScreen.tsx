import React, { useState } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import { useTranslation } from 'react-i18next';
import { ChevronDown } from 'lucide-react';
import { useChatStore } from '../../store/useChatStore';
import { Block, M3Switch, MD3 } from './SettingsShared';

export const EnergySettingsScreen: React.FC = React.memo(() => {
  const { t } = useTranslation();

  const stickersAutoplayPanel = useChatStore((s) => s.stickersAutoplayPanel);
  const stickersAutoplayChat = useChatStore((s) => s.stickersAutoplayChat);
  const setStickersAutoplayPanel = useChatStore((s) => s.setStickersAutoplayPanel);
  const setStickersAutoplayChat = useChatStore((s) => s.setStickersAutoplayChat);

  const emojiAutoplayPicker = useChatStore((s) => s.emojiAutoplayPicker);
  const emojiAutoplayChat = useChatStore((s) => s.emojiAutoplayChat);
  const emojiAutoplayReactions = useChatStore((s) => s.emojiAutoplayReactions);
  const setEmojiAutoplayPicker = useChatStore((s) => s.setEmojiAutoplayPicker);
  const setEmojiAutoplayChat = useChatStore((s) => s.setEmojiAutoplayChat);
  const setEmojiAutoplayReactions = useChatStore((s) => s.setEmojiAutoplayReactions);

  const chatAutoPlayVideos = useChatStore((s) => s.chatAutoPlayVideos);
  const setChatAutoPlayVideos = useChatStore((s) => s.setChatAutoPlayVideos);
  const autoplayVideoAvatars = useChatStore((s) => s.autoplayVideoAvatars);
  const setAutoplayVideoAvatars = useChatStore((s) => s.setAutoplayVideoAvatars);
  const chatElementAnimations = useChatStore((s) => s.chatElementAnimations);
  const setChatElementAnimations = useChatStore((s) => s.setChatElementAnimations);
  const messageDeleteAnimation = useChatStore((s) => s.messageDeleteAnimation);
  const setMessageDeleteAnimation = useChatStore((s) => s.setMessageDeleteAnimation);
  const reactionSendAnimation = useChatStore((s) => s.reactionSendAnimation);
  const setReactionSendAnimation = useChatStore((s) => s.setReactionSendAnimation);
  const lowPerfMode = useChatStore((s) => s.lowPerfMode);
  const setLowPerfMode = useChatStore((s) => s.setLowPerfMode);
  const setPerformanceProfileSet = useChatStore((s) => s.setPerformanceProfileSet);

  const [isStickersOpen, setIsStickersOpen] = useState(false);
  const [isEmojiOpen, setIsEmojiOpen] = useState(false);
  const [isChatOpen, setIsChatOpen] = useState(false);

  const stickersCount = (stickersAutoplayPanel ? 1 : 0) + (stickersAutoplayChat ? 1 : 0);
  const emojiCount = (emojiAutoplayPicker ? 1 : 0) + (emojiAutoplayChat ? 1 : 0) + (emojiAutoplayReactions ? 1 : 0);
  const chatCount = (chatAutoPlayVideos ? 1 : 0) + (chatElementAnimations ? 1 : 0) + (messageDeleteAnimation ? 1 : 0) + (reactionSendAnimation ? 1 : 0);

  const handleToggleStickers = () => {
    const next = stickersCount === 0;
    setStickersAutoplayPanel(next);
    setStickersAutoplayChat(next);
  };

  const handleToggleEmoji = () => {
    const next = emojiCount === 0;
    setEmojiAutoplayPicker(next);
    setEmojiAutoplayChat(next);
    setEmojiAutoplayReactions(next);
  };

  const handleToggleChat = () => {
    const next = chatCount === 0;
    setChatAutoPlayVideos(next);
    setChatElementAnimations(next);
    setMessageDeleteAnimation(next);
    setReactionSendAnimation(next);
  };

  const handleToggleLowPerfMode = () => {
    const next = !lowPerfMode;
    setPerformanceProfileSet(true);
    setLowPerfMode(next);
    const enabled = !next;
    setStickersAutoplayPanel(enabled);
    setStickersAutoplayChat(enabled);
    setEmojiAutoplayPicker(enabled);
    setEmojiAutoplayChat(enabled);
    setEmojiAutoplayReactions(enabled);
    setAutoplayVideoAvatars(enabled);
    setChatElementAnimations(enabled);
    setMessageDeleteAnimation(enabled);
    setReactionSendAnimation(enabled);
    if (next) {
      setChatAutoPlayVideos(false);
    }
  };

  return (
    <div style={{ padding: '0 0 32px' }}>
      <Block style={{ marginBottom: 12 }}>
        <div
          onClick={handleToggleLowPerfMode}
          style={{
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            padding: '12px 16px',
            minHeight: '56px',
            boxSizing: 'border-box',
            cursor: 'pointer',
            userSelect: 'none',
            gap: '12px',
          }}
        >
          <div style={{ display: 'flex', flexDirection: 'column', gap: '2px', flex: 1 }}>
            <span style={{ fontSize: '15px', fontWeight: 500, color: MD3.onSurface }}>
              {t('energy.low_perf_mode', 'Режим слабого ПК')}
            </span>
            <span style={{ fontSize: '13px', color: MD3.onSurfaceVar }}>
              {t('energy.low_perf_mode_desc', 'Отключает размытие, видеоаватарки и тяжёлые анимации')}
            </span>
          </div>
          <div onClick={(e) => e.stopPropagation()} style={{ display: 'flex', alignItems: 'center' }}>
            <M3Switch checked={lowPerfMode} onChange={handleToggleLowPerfMode} />
          </div>
        </div>
      </Block>

      <Block style={{ marginBottom: 12 }}>
        <div>
          <div
            style={{
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'space-between',
              padding: '12px 16px',
              minHeight: '48px',
              boxSizing: 'border-box',
            }}
          >
            <div
              onClick={() => setIsStickersOpen((v) => !v)}
              style={{
                display: 'flex',
                alignItems: 'center',
                gap: '12px',
                flex: 1,
                cursor: 'pointer',
                userSelect: 'none',
              }}
            >
              <svg
                viewBox="0 0 24 24"
                width="20"
                height="20"
                style={{ color: MD3.onSurface, flexShrink: 0 }}
                fill="currentColor"
                aria-hidden="true"
              >
                <path d="M16 10.5c0 .828-.448 1.5-1 1.5s-1-.672-1-1.5s.448-1.5 1-1.5s1 .672 1 1.5m-6 0c0 .828-.448 1.5-1 1.5s-1-.672-1-1.5S8.448 9 9 9s1 .672 1 1.5" />
                <path
                  fillRule="evenodd"
                  clipRule="evenodd"
                  d="M11.943 1.25h.114c2.309 0 4.118 0 5.53.19c1.444.194 2.584.6 3.479 1.494c.895.895 1.3 2.035 1.494 3.48c.19 1.411.19 3.22.19 5.529V15A7.75 7.75 0 0 1 15 22.75h-3.057c-2.309 0-4.118 0-5.53-.19c-1.444-.194-2.584-.6-3.479-1.494c-.895-.895-1.3-2.035-1.494-3.48c-.19-1.411-.19-3.22-.19-5.529v-.114c0-2.309 0-4.118.19-5.53c.194-1.444.6-2.584 1.494-3.479c.895-.895 2.035-1.3 3.48-1.494c1.411-.19 3.22-.19 5.529-.19m-5.33 1.676c-1.278.172-2.049.5-2.618 1.069c-.57.57-.897 1.34-1.069 2.619c-.174 1.3-.176 3.008-.176 5.386s.002 4.086.176 5.386c.172 1.279.5 2.05 1.069 2.62c.57.569 1.34.896 2.619 1.068c1.3.174 3.008.176 5.386.176h2.25c.004-1.366.034-2.264.281-3.027a5.8 5.8 0 0 1 .741-1.496A5.76 5.76 0 0 1 12 17.75a5.77 5.77 0 0 1-3.447-1.148a.75.75 0 1 1 .894-1.204c.728.54 1.607.852 2.553.852s1.825-.313 2.553-.852a.75.75 0 0 1 1.183.744a5.75 5.75 0 0 1 2.487-1.61c.763-.248 1.66-.278 3.027-.282V12c0-2.378-.002-4.086-.176-5.386c-.172-1.279-.5-2.05-1.069-2.62c-.57-.569-1.34-.896-2.619-1.068c-1.3-.174-3.008-.176-5.386-.176s-4.086.002-5.386.176m14.592 12.825c-1.357.006-1.999.038-2.518.207a4.25 4.25 0 0 0-2.729 2.729c-.169.52-.2 1.161-.207 2.518a6.25 6.25 0 0 0 5.454-5.454"
                />
              </svg>
              <div style={{ display: 'flex', alignItems: 'center', gap: '8px', flexWrap: 'wrap' }}>
                <span style={{ fontSize: '15px', fontWeight: 500, color: MD3.onSurface }}>
                  {t('energy.stickers_animations', 'Анимация стикеров')}
                </span>
                <span
                  style={{
                    fontSize: '13px',
                    fontWeight: 500,
                    color: MD3.onSurfaceVar,
                  }}
                >
                  {stickersCount}/2
                </span>
                <motion.div
                  animate={{ rotate: isStickersOpen ? 180 : 0 }}
                  transition={{ duration: 0.2 }}
                  style={{ display: 'flex', alignItems: 'center', justifyContent: 'center' }}
                >
                  <ChevronDown size={16} color={MD3.onSurfaceVar} />
                </motion.div>
              </div>
            </div>

            <div style={{ display: 'flex', alignItems: 'center', gap: '10px' }}>
              <M3Switch checked={stickersCount > 0} onChange={handleToggleStickers} />
            </div>
          </div>

          <AnimatePresence initial={false}>
            {isStickersOpen && (
              <motion.div
                initial={{ height: 0, opacity: 0 }}
                animate={{ height: 'auto', opacity: 1 }}
                exit={{ height: 0, opacity: 0 }}
                transition={{ duration: 0.2 }}
                style={{ overflow: 'hidden', paddingBottom: '6px' }}
              >
                <div
                  onClick={() => setStickersAutoplayPanel(!stickersAutoplayPanel)}
                  style={{
                    display: 'flex',
                    alignItems: 'center',
                    gap: '12px',
                    padding: '8px 16px 8px 48px',
                    cursor: 'pointer',
                    userSelect: 'none',
                  }}
                  className="hover:bg-[var(--surface-hover)]"
                >
                  <div
                    style={{
                      width: '18px',
                      height: '18px',
                      borderRadius: '4px',
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'center',
                      backgroundColor: stickersAutoplayPanel ? 'var(--accent-color, #7C3AED)' : 'transparent',
                      border: stickersAutoplayPanel ? 'none' : '2px solid var(--border-color)',
                      transition: 'all 0.15s ease',
                      flexShrink: 0,
                    }}
                  >
                    {stickersAutoplayPanel && (
                      <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="var(--accent-on-color, #ffffff)" strokeWidth="3.2" strokeLinecap="round" strokeLinejoin="round">
                        <polyline points="20 6 9 17 4 12" />
                      </svg>
                    )}
                  </div>
                  <span style={{ fontSize: '14px', color: stickersAutoplayPanel ? MD3.onSurface : MD3.onSurfaceVar }}>
                    {t('energy.stickers_autoplay_panel', 'Автозапуск в боковой панели')}
                  </span>
                </div>

                <div
                  onClick={() => setStickersAutoplayChat(!stickersAutoplayChat)}
                  style={{
                    display: 'flex',
                    alignItems: 'center',
                    gap: '12px',
                    padding: '8px 16px 8px 48px',
                    cursor: 'pointer',
                    userSelect: 'none',
                  }}
                  className="hover:bg-[var(--surface-hover)]"
                >
                  <div
                    style={{
                      width: '18px',
                      height: '18px',
                      borderRadius: '4px',
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'center',
                      backgroundColor: stickersAutoplayChat ? 'var(--accent-color, #7C3AED)' : 'transparent',
                      border: stickersAutoplayChat ? 'none' : '2px solid var(--border-color)',
                      transition: 'all 0.15s ease',
                      flexShrink: 0,
                    }}
                  >
                    {stickersAutoplayChat && (
                      <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="var(--accent-on-color, #ffffff)" strokeWidth="3.2" strokeLinecap="round" strokeLinejoin="round">
                        <polyline points="20 6 9 17 4 12" />
                      </svg>
                    )}
                  </div>
                  <span style={{ fontSize: '14px', color: stickersAutoplayChat ? MD3.onSurface : MD3.onSurfaceVar }}>
                    {t('energy.stickers_autoplay_chat', 'Автозапуск в чате')}
                  </span>
                </div>
              </motion.div>
            )}
          </AnimatePresence>
        </div>

        <div>
          <div
            style={{
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'space-between',
              padding: '12px 16px',
              minHeight: '48px',
              boxSizing: 'border-box',
            }}
          >
            <div
              onClick={() => setIsEmojiOpen((v) => !v)}
              style={{
                display: 'flex',
                alignItems: 'center',
                gap: '12px',
                flex: 1,
                cursor: 'pointer',
                userSelect: 'none',
              }}
            >
              <svg
                viewBox="0 0 24 24"
                width="20"
                height="20"
                style={{ color: MD3.onSurface, flexShrink: 0 }}
                fill="currentColor"
                aria-hidden="true"
              >
                <path d="M15.475 9.516c.215.8-.044 1.565-.577 1.707c-.534.143-1.14-.39-1.354-1.19s.044-1.564.577-1.707c.534-.143 1.14.39 1.354 1.19M9.68 11.069c.214.8-.044 1.564-.578 1.707s-1.14-.39-1.354-1.19s.044-1.564.578-1.707s1.14.39 1.354 1.19" />
                <path
                  fillRule="evenodd"
                  clipRule="evenodd"
                  d="M12 2.75a9.25 9.25 0 0 0-.75 18.47c.002-1.976.026-3.276.302-4.34a8.6 8.6 0 0 1-2.822-.22a.75.75 0 1 1 .365-1.454c.928.232 1.97.276 3.045.088l.057-.007a7.75 7.75 0 0 1 4.243-3.602c1.147-.401 2.523-.433 4.78-.435A9.25 9.25 0 0 0 12 2.75m9.14 10c-2.257.006-3.336.047-4.204.35a6.25 6.25 0 0 0-3.835 3.836c-.304.868-.345 1.947-.35 4.203zM1.25 12C1.25 6.063 6.063 1.25 12 1.25S22.75 6.063 22.75 12q0 .543-.053 1.074l-.026.267l-9.33 9.33l-.267.026q-.53.053-1.074.053C6.063 22.75 1.25 17.937 1.25 12"
                />
              </svg>
              <div style={{ display: 'flex', alignItems: 'center', gap: '8px', flexWrap: 'wrap' }}>
                <span style={{ fontSize: '15px', fontWeight: 500, color: MD3.onSurface }}>
                  {t('energy.emoji_animations', 'Анимация эмодзи')}
                </span>
                <span
                  style={{
                    fontSize: '13px',
                    fontWeight: 500,
                    color: MD3.onSurfaceVar,
                  }}
                >
                  {emojiCount}/3
                </span>
                <motion.div
                  animate={{ rotate: isEmojiOpen ? 180 : 0 }}
                  transition={{ duration: 0.2 }}
                  style={{ display: 'flex', alignItems: 'center', justifyContent: 'center' }}
                >
                  <ChevronDown size={16} color={MD3.onSurfaceVar} />
                </motion.div>
              </div>
            </div>

            <div style={{ display: 'flex', alignItems: 'center', gap: '10px' }}>
              <M3Switch checked={emojiCount > 0} onChange={handleToggleEmoji} />
            </div>
          </div>

          <AnimatePresence initial={false}>
            {isEmojiOpen && (
              <motion.div
                initial={{ height: 0, opacity: 0 }}
                animate={{ height: 'auto', opacity: 1 }}
                exit={{ height: 0, opacity: 0 }}
                transition={{ duration: 0.2 }}
                style={{ overflow: 'hidden', paddingBottom: '6px' }}
              >
                <div
                  onClick={() => setEmojiAutoplayPicker(!emojiAutoplayPicker)}
                  style={{
                    display: 'flex',
                    alignItems: 'center',
                    gap: '12px',
                    padding: '8px 16px 8px 48px',
                    cursor: 'pointer',
                    userSelect: 'none',
                  }}
                  className="hover:bg-[var(--surface-hover)]"
                >
                  <div
                    style={{
                      width: '18px',
                      height: '18px',
                      borderRadius: '4px',
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'center',
                      backgroundColor: emojiAutoplayPicker ? 'var(--accent-color, #7C3AED)' : 'transparent',
                      border: emojiAutoplayPicker ? 'none' : '2px solid var(--border-color)',
                      transition: 'all 0.15s ease',
                      flexShrink: 0,
                    }}
                  >
                    {emojiAutoplayPicker && (
                      <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="var(--accent-on-color, #ffffff)" strokeWidth="3.2" strokeLinecap="round" strokeLinejoin="round">
                        <polyline points="20 6 9 17 4 12" />
                      </svg>
                    )}
                  </div>
                  <span style={{ fontSize: '14px', color: emojiAutoplayPicker ? MD3.onSurface : MD3.onSurfaceVar }}>
                    {t('energy.emoji_autoplay_picker', 'Автозапуск в боковой панели')}
                  </span>
                </div>

                <div
                  onClick={() => setEmojiAutoplayChat(!emojiAutoplayChat)}
                  style={{
                    display: 'flex',
                    alignItems: 'center',
                    gap: '12px',
                    padding: '8px 16px 8px 48px',
                    cursor: 'pointer',
                    userSelect: 'none',
                  }}
                  className="hover:bg-[var(--surface-hover)]"
                >
                  <div
                    style={{
                      width: '18px',
                      height: '18px',
                      borderRadius: '4px',
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'center',
                      backgroundColor: emojiAutoplayChat ? 'var(--accent-color, #7C3AED)' : 'transparent',
                      border: emojiAutoplayChat ? 'none' : '2px solid var(--border-color)',
                      transition: 'all 0.15s ease',
                      flexShrink: 0,
                    }}
                  >
                    {emojiAutoplayChat && (
                      <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="var(--accent-on-color, #ffffff)" strokeWidth="3.2" strokeLinecap="round" strokeLinejoin="round">
                        <polyline points="20 6 9 17 4 12" />
                      </svg>
                    )}
                  </div>
                  <span style={{ fontSize: '14px', color: emojiAutoplayChat ? MD3.onSurface : MD3.onSurfaceVar }}>
                    {t('energy.emoji_autoplay_chat', 'Автозапуск в сообщениях')}
                  </span>
                </div>

                <div
                  onClick={() => setEmojiAutoplayReactions(!emojiAutoplayReactions)}
                  style={{
                    display: 'flex',
                    alignItems: 'center',
                    gap: '12px',
                    padding: '8px 16px 8px 48px',
                    cursor: 'pointer',
                    userSelect: 'none',
                  }}
                  className="hover:bg-[var(--surface-hover)]"
                >
                  <div
                    style={{
                      width: '18px',
                      height: '18px',
                      borderRadius: '4px',
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'center',
                      backgroundColor: emojiAutoplayReactions ? 'var(--accent-color, #7C3AED)' : 'transparent',
                      border: emojiAutoplayReactions ? 'none' : '2px solid var(--border-color)',
                      transition: 'all 0.15s ease',
                      flexShrink: 0,
                    }}
                  >
                    {emojiAutoplayReactions && (
                      <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="var(--accent-on-color, #ffffff)" strokeWidth="3.2" strokeLinecap="round" strokeLinejoin="round">
                        <polyline points="20 6 9 17 4 12" />
                      </svg>
                    )}
                  </div>
                  <span style={{ fontSize: '14px', color: emojiAutoplayReactions ? MD3.onSurface : MD3.onSurfaceVar }}>
                    {t('energy.emoji_autoplay_reactions', 'Автозапуск реакций в контекстном меню')}
                  </span>
                </div>
              </motion.div>
            )}
          </AnimatePresence>
        </div>

        <div>
          <div
            style={{
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'space-between',
              padding: '12px 16px',
              minHeight: '48px',
              boxSizing: 'border-box',
            }}
          >
            <div
              onClick={() => setIsChatOpen((v) => !v)}
              style={{
                display: 'flex',
                alignItems: 'center',
                gap: '12px',
                flex: 1,
                cursor: 'pointer',
                userSelect: 'none',
              }}
            >
              <svg
                viewBox="0 0 24 24"
                width="20"
                height="20"
                style={{ color: MD3.onSurface, flexShrink: 0 }}
                fill="none"
                stroke="currentColor"
                strokeLinecap="round"
                strokeLinejoin="round"
                strokeWidth="1.5"
                aria-hidden="true"
              >
                <path d="M12 21a9 9 0 1 0-9-9c0 1.44.338 2.8.94 4.007c.453.911-.177 2.14-.417 3.037a1.17 1.17 0 0 0 1.433 1.433c.897-.24 2.126-.87 3.037-.416A9 9 0 0 0 12 21" />
              </svg>
              <div style={{ display: 'flex', alignItems: 'center', gap: '8px', flexWrap: 'wrap' }}>
                <span style={{ fontSize: '15px', fontWeight: 500, color: MD3.onSurface }}>
                  {t('energy.chat_animations', 'Анимации в чатах')}
                </span>
                <span
                  style={{
                    fontSize: '13px',
                    fontWeight: 500,
                    color: MD3.onSurfaceVar,
                  }}
                >
                  {chatCount}/4
                </span>
                <motion.div
                  animate={{ rotate: isChatOpen ? 180 : 0 }}
                  transition={{ duration: 0.2 }}
                  style={{ display: 'flex', alignItems: 'center', justifyContent: 'center' }}
                >
                  <ChevronDown size={16} color={MD3.onSurfaceVar} />
                </motion.div>
              </div>
            </div>

            <div style={{ display: 'flex', alignItems: 'center', gap: '10px' }}>
              <M3Switch checked={chatCount > 0} onChange={handleToggleChat} />
            </div>
          </div>

          <AnimatePresence initial={false}>
            {isChatOpen && (
              <motion.div
                initial={{ height: 0, opacity: 0 }}
                animate={{ height: 'auto', opacity: 1 }}
                exit={{ height: 0, opacity: 0 }}
                transition={{ duration: 0.2 }}
                style={{ overflow: 'hidden', paddingBottom: '6px' }}
              >
                <div
                  onClick={() => setChatAutoPlayVideos(!chatAutoPlayVideos)}
                  style={{
                    display: 'flex',
                    alignItems: 'center',
                    gap: '12px',
                    padding: '8px 16px 8px 48px',
                    cursor: 'pointer',
                    userSelect: 'none',
                  }}
                  className="hover:bg-[var(--surface-hover)]"
                >
                  <div
                    style={{
                      width: '18px',
                      height: '18px',
                      borderRadius: '4px',
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'center',
                      backgroundColor: chatAutoPlayVideos ? 'var(--accent-color, #7C3AED)' : 'transparent',
                      border: chatAutoPlayVideos ? 'none' : '2px solid var(--border-color)',
                      transition: 'all 0.15s ease',
                      flexShrink: 0,
                    }}
                  >
                    {chatAutoPlayVideos && (
                      <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="var(--accent-on-color, #ffffff)" strokeWidth="3.2" strokeLinecap="round" strokeLinejoin="round">
                        <polyline points="20 6 9 17 4 12" />
                      </svg>
                    )}
                  </div>
                  <span style={{ fontSize: '14px', color: chatAutoPlayVideos ? MD3.onSurface : MD3.onSurfaceVar }}>
                    {t('energy.autoplay_videos', 'Проигрывать видео')}
                  </span>
                </div>

                <div
                  onClick={() => setAutoplayVideoAvatars(!autoplayVideoAvatars)}
                  style={{
                    display: 'flex',
                    alignItems: 'center',
                    gap: '12px',
                    padding: '8px 16px 8px 48px',
                    cursor: 'pointer',
                    userSelect: 'none',
                  }}
                  className="hover:bg-[var(--surface-hover)]"
                >
                  <div
                    style={{
                      width: '18px',
                      height: '18px',
                      borderRadius: '4px',
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'center',
                      backgroundColor: autoplayVideoAvatars ? 'var(--accent-color, #7C3AED)' : 'transparent',
                      border: autoplayVideoAvatars ? 'none' : '2px solid var(--border-color)',
                      transition: 'all 0.15s ease',
                      flexShrink: 0,
                    }}
                  >
                    {autoplayVideoAvatars && (
                      <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="var(--accent-on-color, #ffffff)" strokeWidth="3.2" strokeLinecap="round" strokeLinejoin="round">
                        <polyline points="20 6 9 17 4 12" />
                      </svg>
                    )}
                  </div>
                  <span style={{ fontSize: '14px', color: autoplayVideoAvatars ? MD3.onSurface : MD3.onSurfaceVar }}>
                    {t('energy.autoplay_video_avatars', 'Проигрывать видеоаватарки')}
                  </span>
                </div>

                <div
                  onClick={() => setChatElementAnimations(!chatElementAnimations)}
                  style={{
                    display: 'flex',
                    alignItems: 'center',
                    gap: '12px',
                    padding: '8px 16px 8px 48px',
                    cursor: 'pointer',
                    userSelect: 'none',
                  }}
                  className="hover:bg-[var(--surface-hover)]"
                >
                  <div
                    style={{
                      width: '18px',
                      height: '18px',
                      borderRadius: '4px',
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'center',
                      backgroundColor: chatElementAnimations ? 'var(--accent-color, #7C3AED)' : 'transparent',
                      border: chatElementAnimations ? 'none' : '2px solid var(--border-color)',
                      transition: 'all 0.15s ease',
                      flexShrink: 0,
                    }}
                  >
                    {chatElementAnimations && (
                      <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="var(--accent-on-color, #ffffff)" strokeWidth="3.2" strokeLinecap="round" strokeLinejoin="round">
                        <polyline points="20 6 9 17 4 12" />
                      </svg>
                    )}
                  </div>
                  <span style={{ fontSize: '14px', color: chatElementAnimations ? MD3.onSurface : MD3.onSurfaceVar }}>
                    {t('energy.element_animations', 'Анимации элементов')}
                  </span>
                </div>

                <div
                  onClick={() => setMessageDeleteAnimation(!messageDeleteAnimation)}
                  style={{
                    display: 'flex',
                    alignItems: 'center',
                    gap: '12px',
                    padding: '8px 16px 8px 48px',
                    cursor: 'pointer',
                    userSelect: 'none',
                  }}
                  className="hover:bg-[var(--surface-hover)]"
                >
                  <div
                    style={{
                      width: '18px',
                      height: '18px',
                      borderRadius: '4px',
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'center',
                      backgroundColor: messageDeleteAnimation ? 'var(--accent-color, #7C3AED)' : 'transparent',
                      border: messageDeleteAnimation ? 'none' : '2px solid var(--border-color)',
                      transition: 'all 0.15s ease',
                      flexShrink: 0,
                    }}
                  >
                    {messageDeleteAnimation && (
                      <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="var(--accent-on-color, #ffffff)" strokeWidth="3.2" strokeLinecap="round" strokeLinejoin="round">
                        <polyline points="20 6 9 17 4 12" />
                      </svg>
                    )}
                  </div>
                  <span style={{ fontSize: '14px', color: messageDeleteAnimation ? MD3.onSurface : MD3.onSurfaceVar }}>
                    {t('energy.message_delete_animation', 'Анимация удаления сообщений')}
                  </span>
                </div>

                <div
                  onClick={() => setReactionSendAnimation(!reactionSendAnimation)}
                  style={{
                    display: 'flex',
                    alignItems: 'center',
                    gap: '12px',
                    padding: '8px 16px 8px 48px',
                    cursor: 'pointer',
                    userSelect: 'none',
                  }}
                  className="hover:bg-[var(--surface-hover)]"
                >
                  <div
                    style={{
                      width: '18px',
                      height: '18px',
                      borderRadius: '4px',
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'center',
                      backgroundColor: reactionSendAnimation ? 'var(--accent-color, #7C3AED)' : 'transparent',
                      border: reactionSendAnimation ? 'none' : '2px solid var(--border-color)',
                      transition: 'all 0.15s ease',
                      flexShrink: 0,
                    }}
                  >
                    {reactionSendAnimation && (
                      <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="var(--accent-on-color, #ffffff)" strokeWidth="3.2" strokeLinecap="round" strokeLinejoin="round">
                        <polyline points="20 6 9 17 4 12" />
                      </svg>
                    )}
                  </div>
                  <span style={{ fontSize: '14px', color: reactionSendAnimation ? MD3.onSurface : MD3.onSurfaceVar }}>
                    {t('energy.reaction_send_animation', 'Эффект при отправке реакции')}
                  </span>
                </div>
              </motion.div>
            )}
          </AnimatePresence>
        </div>
      </Block>
    </div>
  );
});
