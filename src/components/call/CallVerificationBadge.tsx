import React, { useState } from 'react';
import { useTranslation } from 'react-i18next';

interface CallVerificationBadgeProps {
  emojis: string[];
  peerName?: string;
  className?: string;
  style?: React.CSSProperties;
}

export const CallVerificationBadge: React.FC<CallVerificationBadgeProps> = ({
  emojis,
  peerName,
  className = '',
  style = {},
}) => {
  const { t } = useTranslation();
  const [isOpen, setIsOpen] = useState(false);

  if (!emojis || emojis.length !== 4) return null;

  return (
    <>
      {isOpen && (
        <div
          onClick={() => setIsOpen(false)}
          className="fixed inset-0 z-40 flex flex-col items-center justify-start select-none cursor-pointer"
          style={{
            backgroundColor: 'rgba(0, 0, 0, 0.72)',
            transition: 'background-color 250ms ease-in-out',
          }}
        >
          <div
            className="flex items-center gap-3 select-none"
            style={{
              marginTop: '4.25rem',
              fontSize: '2.5rem',
              lineHeight: 1,
              filter: 'drop-shadow(0 4px 12px rgba(0, 0, 0, 0.45))',
            }}
          >
            {emojis.map((emoji, idx) => (
              <span key={idx}>{emoji}</span>
            ))}
          </div>
          <p
            className="mt-6 max-w-xs px-6 text-center text-sm font-medium text-white leading-relaxed select-none"
          >
            {peerName
              ? `${peerName} — ${t('call.encryption_info')}`
              : t('call.encryption_info')}
          </p>
        </div>
      )}
      <button
        type="button"
        onClick={() => setIsOpen((v) => !v)}
        aria-label={t('call.encryption_info')}
        className={`relative inline-flex items-center justify-center select-none px-3.5 py-1.5 rounded-full cursor-pointer border-0 outline-none transition-transform active:scale-95 ${className}`}
        style={{
          backgroundColor: 'rgba(0, 0, 0, 0.25)',
          backdropFilter: 'blur(12px)',
          WebkitBackdropFilter: 'blur(12px)',
          ...style,
        }}
      >
        <div
          className="flex items-center gap-1.5 select-none"
          style={{
            fontSize: '22px',
            lineHeight: 1,
          }}
        >
          {emojis.map((emoji, idx) => (
            <span key={idx}>{emoji}</span>
          ))}
        </div>
      </button>
    </>
  );
};
