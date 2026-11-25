import React from 'react';
import { useTranslation } from 'react-i18next';

interface ChatScrollToBottomButtonProps {
  show: boolean;
  unreadCount: number;
  isMobileView?: boolean;
  bottomOffset?: number;
  onClick: () => void;
}

export const ChatScrollToBottomButton: React.FC<ChatScrollToBottomButtonProps> = ({
  show,
  unreadCount,
  isMobileView = false,
  bottomOffset,
  onClick,
}) => {
  const { t } = useTranslation();

  return (
    <button
      className={`scroll-btn tg-btn-circle tg-glass-surface ${show ? 'visible' : ''}`}
      onClick={onClick}
      aria-label={t('chatWindow.scroll_down', 'Прокрутить вниз')}
      style={{
        position: 'absolute',
        right: isMobileView ? '12px' : 'calc(max(20px, (100% - 720px) / 2 + 16px))',
        bottom: bottomOffset ? `${bottomOffset}px` : (isMobileView ? '70px' : '80px'),
        width: '48px',
        height: '48px',
        borderRadius: '50%',
        backgroundColor: 'var(--tg-menu-bg, rgba(33, 33, 33, 0.72))',
        backdropFilter: 'var(--tg-menu-backdrop-filter, blur(50px)) saturate(1.4)',
        WebkitBackdropFilter: 'var(--tg-menu-backdrop-filter, blur(50px)) saturate(1.4)',
        color: 'var(--text-main)',
        boxShadow: 'var(--tg-menu-shadow, 0 4px 18px rgba(0, 0, 0, 0.32))',
        border: '1px solid var(--border-color, rgba(255, 255, 255, 0.08))',
        outline: 'none',
        cursor: 'pointer',
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
        zIndex: 30,
      }}
    >
      {unreadCount > 0 && (
        <div
          style={{
            position: 'absolute',
            top: '-4px',
            right: unreadCount >= 10 ? '-5px' : '-2px',
            backgroundColor: 'var(--accent-color, #7C3AED)',
            color: '#ffffff',
            fontSize: '11px',
            fontWeight: 600,
            minWidth: '18px',
            height: '18px',
            borderRadius: unreadCount >= 10 ? '9999px' : '50%',
            padding: unreadCount >= 10 ? '0 6px' : '0',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            boxShadow: '0 2px 6px rgba(0,0,0,0.3)',
            lineHeight: 1,
            zIndex: 35,
            whiteSpace: 'nowrap',
          }}
        >
          {unreadCount > 99 ? '99+' : unreadCount}
        </div>
      )}
      <svg
        viewBox="0 0 24 24"
        width="24"
        height="24"
        fill="currentColor"
        style={{ color: 'var(--text-main)', flexShrink: 0 }}
        aria-hidden="true"
      >
        <path d="M12 4a1 1 0 0 1 1 1v11.586l4.293-4.293a1 1 0 0 1 1.414 1.414l-6 6a1 1 0 0 1-1.414 0l-6-6a1 1 0 1 1 1.414-1.414L11 16.586V5a1 1 0 0 1 1-1" />
      </svg>
    </button>
  );
};
