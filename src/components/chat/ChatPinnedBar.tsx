import React from 'react';
import { useTranslation } from 'react-i18next';
import { X } from 'lucide-react';
import { type Message, type Chat } from '../../store/useChatStore';
import { formatPreviewText, parseReplyChain } from '../../utils/messageUtils';
import { SafeMarkdownText } from '../common/SafeMarkdownText';

interface ChatPinnedBarProps {
  pinnedMessage: Message | null | undefined;
  activeChat?: Chat | null;
  isChannelOwner?: boolean;
  isMobileView?: boolean;
  onScrollToPinned: () => void;
  onUnpin: () => void;
  onLinkClick?: (url: string) => void;
}

export const ChatPinnedBar: React.FC<ChatPinnedBarProps> = ({
  pinnedMessage,
  activeChat,
  isChannelOwner,
  isMobileView = false,
  onScrollToPinned,
  onUnpin,
  onLinkClick,
}) => {
  const { t } = useTranslation();

  if (!pinnedMessage) return null;

  return (
    <div
      style={{
        width: '100%',
        padding: isMobileView ? '6px 10px 0 10px' : '6px 16px 0 16px',
        boxSizing: 'border-box',
        pointerEvents: 'none',
      }}
    >
      <div
        onClick={onScrollToPinned}
        className="flex-shrink-0 flex items-center justify-between cursor-pointer select-none"
        style={{
          maxWidth: isMobileView ? '100%' : '720px',
          width: '100%',
          minHeight: '46px',
          margin: '0 auto',
          backgroundColor: 'var(--tg-menu-bg, rgba(33, 33, 33, 0.72))',
          backdropFilter: 'var(--tg-menu-backdrop-filter, blur(50px)) saturate(1.4)',
          WebkitBackdropFilter: 'var(--tg-menu-backdrop-filter, blur(50px)) saturate(1.4)',
          boxShadow: 'var(--tg-menu-shadow, 0 8px 28px rgba(0, 0, 0, 0.35))',
          border: 'none',
          borderRadius: '9999px',
          padding: isMobileView ? '6px 10px 6px 16px' : '6px 14px 6px 20px',
          gap: '12px',
          boxSizing: 'border-box',
          pointerEvents: 'auto',
          transform: 'translateZ(0)',
          willChange: 'transform',
        }}
      >
        <div className="flex items-center gap-3 min-w-0 flex-1">
          <div style={{ width: '3px', height: '28px', backgroundColor: 'var(--accent-color)', borderRadius: '9999px', flexShrink: 0 }} />
          <div className="flex flex-col min-w-0 flex-1">
            <span className="font-semibold truncate" style={{ color: 'var(--accent-color)', fontSize: '13px', lineHeight: '1.2' }}>
              {t('chatWindow.pinned_message')}
            </span>
            <span
              className="truncate mt-0.5"
              style={{ color: 'var(--text-main)', fontSize: '13px', lineHeight: '1.3' }}
            >
              <SafeMarkdownText
                text={formatPreviewText(
                  parseReplyChain(pinnedMessage.text || '').body.trim() || pinnedMessage.text,
                  t
                )}
                themeColor="var(--accent-color)"
                onLinkClick={onLinkClick}
                singleLine={true}
              />
            </span>
          </div>
        </div>

        {(activeChat?.type !== 'channel' || isChannelOwner) && (
          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              onUnpin();
            }}
            className="tg-btn-icon w-8 h-8 flex-shrink-0"
            aria-label={t('common.unpin')}
          >
            <X size={18} />
          </button>
        )}
      </div>
    </div>
  );
};
