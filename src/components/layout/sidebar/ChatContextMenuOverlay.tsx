import React from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import { useTranslation } from 'react-i18next';
import type { Chat } from '../../../store/useChatStore';
import {
  WebAPinIcon,
  WebAUnpinIcon,
  WebAArchiveIcon,
  WebAUnarchiveIcon,
  WebAMuteIcon,
  WebAUnmuteIcon,
  WebAEraserIcon,
  WebADeleteIcon,
  WebALogoutIcon,
} from '../../common/WebAIcons';

export interface ChatContextMenuProps {
  chatContextMenu: { visible: boolean; x: number; y: number; chatId: string };
  chatMenuRef: React.RefObject<HTMLDivElement | null>;
  chats: Chat[];
  pinnedChatsSet: Set<string>;
  handlePinChat: (id: string) => void;
  handleToggleArchiveChat: (id: string) => void;
  handleMuteChat: (id: string) => void;
  requestClearHistory: (id: string) => void;
  requestDeleteChat: (id: string) => void;
}

export const ChatContextMenuOverlay = ({
  chatContextMenu,
  chatMenuRef,
  chats,
  pinnedChatsSet,
  handlePinChat,
  handleToggleArchiveChat,
  handleMuteChat,
  requestClearHistory,
  requestDeleteChat,
}: ChatContextMenuProps) => {
  const { t } = useTranslation();

  const isNotes = chatContextMenu.chatId === 'notes';
  const targetChat = chats.find((c) => c.id === chatContextMenu.chatId);
  const isChannel = targetChat?.type === 'channel';
  const isPinned = pinnedChatsSet.has(chatContextMenu.chatId);
  const isMuted = targetChat?.muted;

  const items: {
    label: string;
    onClick: () => void;
    icon: React.ReactNode;
    isDanger: boolean;
  }[] = [];

  if (!isNotes) {
    items.push({
      label: isPinned ? t('common.unpin') : t('common.pin'),
      onClick: () => handlePinChat(chatContextMenu.chatId),
      icon: isPinned ? <WebAUnpinIcon size={20} /> : <WebAPinIcon size={20} />,
      isDanger: false,
    });

    items.push({
      label: targetChat?.isArchived ? t('common.from_archive') : t('common.to_archive'),
      onClick: () => handleToggleArchiveChat(chatContextMenu.chatId),
      icon: targetChat?.isArchived ? <WebAUnarchiveIcon size={20} /> : <WebAArchiveIcon size={20} />,
      isDanger: false,
    });

    items.push({
      label: isMuted ? t('common.unmute_notifications') : t('common.mute_notifications'),
      onClick: () => handleMuteChat(chatContextMenu.chatId),
      icon: isMuted ? <WebAUnmuteIcon size={20} /> : <WebAMuteIcon size={20} />,
      isDanger: false,
    });
  }

  if (!isNotes && !isChannel) {
    items.push({
      label: t('common.clear_history'),
      onClick: () => requestClearHistory(chatContextMenu.chatId),
      icon: <WebAEraserIcon size={20} />,
      isDanger: false,
    });
  }

  items.push({
    label: isChannel ? t('channel.leave_channel', 'Покинуть канал') : t('common.delete_chat'),
    onClick: () => requestDeleteChat(chatContextMenu.chatId),
    icon: isChannel ? <WebALogoutIcon size={20} /> : <WebADeleteIcon size={20} />,
    isDanger: true,
  });

  const menuWidth = 200;
  const menuHeight = items.length * 32 + 8;
  const maxLeft = (typeof window !== 'undefined' ? window.innerWidth : 800) - menuWidth - 16;
  const maxTop = (typeof window !== 'undefined' ? window.innerHeight : 600) - menuHeight - 16;
  const left = Math.max(16, Math.min(chatContextMenu.x, maxLeft));
  const top = Math.max(16, Math.min(chatContextMenu.y, maxTop));

  return (
    <AnimatePresence>
      {chatContextMenu.visible && (
        <motion.div
          ref={chatMenuRef}
          initial={{ opacity: 0, scale: 0.95 }}
          animate={{ opacity: 1, scale: 1 }}
          exit={{ opacity: 0, scale: 0.95 }}
          transition={{ duration: 0.12, ease: [0.16, 1, 0.3, 1] }}
          className="fixed z-[300] select-none overflow-hidden"
          style={{
            left,
            top,
            transformOrigin: 'top left',
            minWidth: '180px',
            width: 'max-content',
            backgroundColor: 'var(--tg-menu-bg, rgba(33, 33, 33, 0.78))',
            backdropFilter: 'blur(50px) saturate(1.4)',
            WebkitBackdropFilter: 'blur(50px) saturate(1.4)',
            borderRadius: '16px',
            border: 'none',
            boxShadow: 'var(--tg-menu-shadow, 0 8px 28px rgba(0, 0, 0, 0.44))',
            padding: '4px 0',
            display: 'flex',
            flexDirection: 'column',
          }}
          onClick={(e) => e.stopPropagation()}
        >
          {items.map((item, idx) => (
            <button
              key={idx}
              type="button"
              onClick={item.onClick}
              aria-label={item.label}
              className="flex items-center text-[14px] leading-[14px] font-[500] normal-case transition-all cursor-pointer select-none active:scale-[0.96]"
              style={{
                height: '32px',
                padding: '4px 12px',
                margin: '0 4px',
                color: item.isDanger ? '#ff595a' : 'var(--text-main, #ffffff)',
                borderRadius: '12px',
                border: 'none',
                backgroundColor: 'transparent',
                textAlign: 'start',
                width: 'calc(100% - 8px)',
                boxSizing: 'border-box',
              }}
              onMouseEnter={(e) => {
                e.currentTarget.style.backgroundColor = item.isDanger
                  ? 'rgba(255, 89, 90, 0.12)'
                  : 'rgba(255, 255, 255, 0.08)';
              }}
              onMouseLeave={(e) => {
                e.currentTarget.style.backgroundColor = 'transparent';
              }}
            >
              <span
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  width: '20px',
                  height: '20px',
                  marginInlineEnd: '20px',
                  flexShrink: 0,
                  color: item.isDanger ? '#ff595a' : 'currentColor',
                }}
              >
                {item.icon}
              </span>
              <span className="whitespace-nowrap" style={{ paddingRight: '12px' }}>
                {item.label}
              </span>
            </button>
          ))}
        </motion.div>
      )}
    </AnimatePresence>
  );
};
