import React from 'react';
import { useTranslation } from 'react-i18next';

type MessageStatusType = 'sent' | 'delivered' | 'read' | 'sending' | 'pending' | 'failed' | 'error';

interface MessageStatusProps {
  status: MessageStatusType;
  className?: string;
  isOwn?: boolean;
  color?: string;
  onRetry?: () => void;
}

export const MessageStatus: React.FC<MessageStatusProps> = ({ status, className = '', isOwn = false, color, onRetry }) => {
  const { t } = useTranslation();
  const statusStyle: React.CSSProperties = {
    transform: 'translateY(-0.5px)',
    flexShrink: 0,
  };

  const checkColor = color || (isOwn ? 'rgba(255, 255, 255, 0.95)' : 'var(--text-dim, #808080)');

  if (status === 'failed' || status === 'error') {
    return (
      <span
        onClick={(e) => {
          if (onRetry) {
            e.stopPropagation();
            onRetry();
          }
        }}
        style={{
          display: 'inline-flex',
          alignItems: 'center',
          justifyContent: 'center',
          cursor: onRetry ? 'pointer' : 'default',
          flexShrink: 0,
          transform: 'translateY(-0.5px)',
        }}
        aria-label={t('common.not_delivered', 'Не доставлено')}
      >
        <svg
          viewBox="0 0 16 16"
          fill="none"
          xmlns="http://www.w3.org/2000/svg"
          width="15"
          height="15"
          className={className}
          aria-hidden="true"
        >
          <circle cx="8" cy="8" r="7" stroke="#ff4d4f" strokeWidth="1.5" fill="rgba(255, 77, 79, 0.2)" />
          <path d="M8 4.5V8.5" stroke="#ff4d4f" strokeWidth="1.5" strokeLinecap="round" />
          <circle cx="8" cy="11.25" r="0.75" fill="#ff4d4f" />
        </svg>
      </span>
    );
  }

  if (status === 'sending' || status === 'pending') {
    return (
      <svg
        viewBox="0 0 16 12"
        fill="none"
        xmlns="http://www.w3.org/2000/svg"
        width="16"
        height="12"
        aria-label={t('common.sending', 'Отправка...')}
        className={className}
        style={statusStyle}
      >
        <circle cx="10" cy="6" r="4.25" fill="none" stroke={checkColor} strokeWidth="1.2" />
        <path d="M10 3.75V6H11.8" fill="none" stroke={checkColor} strokeWidth="1.2" strokeLinecap="round" strokeLinejoin="round" />
      </svg>
    );
  }

  if (status === 'read' || status === 'delivered' || status === 'sent') {
    const isRead = status === 'read';
    const customVars = color
      ? ({
          '--status-check-color': color,
          '--status-read-color': color,
        } as React.CSSProperties)
      : undefined;

    return (
      <svg
        viewBox="0 0 16 12"
        fill="none"
        xmlns="http://www.w3.org/2000/svg"
        width="16"
        height="12"
        className={`status-checks ${isRead ? 'is-read' : ''} ${className}`}
        style={{ ...statusStyle, ...customVars }}
        aria-hidden="true"
      >
        <path className="check-left" d="M1.5 6L4.2 8.7L9.5 3.4" opacity={isRead ? 1 : 0} />
        <path className="check-right" d="M7 6L9.7 8.7L15 3.4" />
      </svg>
    );
  }

  return null;
};