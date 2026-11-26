import React, { useEffect, useCallback } from 'react';
import { createPortal } from 'react-dom';
import { motion, AnimatePresence } from 'framer-motion';
import { useTranslation } from 'react-i18next';
import { splitUrlParts } from '../../utils/linkSafety';

interface UnsafeLinkModalProps {
  isOpen: boolean;
  url: string;
  onClose: () => void;
}

export const UnsafeLinkModal: React.FC<UnsafeLinkModalProps> = ({
  isOpen,
  url,
  onClose,
}) => {
  const { t } = useTranslation();
  const { normalizedUrl, parts } = splitUrlParts(url);
  const targetUrl = normalizedUrl || url;

  const handleOpen = useCallback(() => {
    onClose();
    if (window.orbita?.openExternal) {
      window.orbita.openExternal(targetUrl);
    } else {
      window.open(targetUrl, '_blank', 'noopener,noreferrer');
    }
  }, [onClose, targetUrl]);

  useEffect(() => {
    if (!isOpen) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        e.stopPropagation();
        onClose();
      } else if (e.key === 'Enter') {
        e.preventDefault();
        e.stopPropagation();
        handleOpen();
      }
    };
    window.addEventListener('keydown', handleKeyDown, true);
    return () => window.removeEventListener('keydown', handleKeyDown, true);
  }, [isOpen, onClose, handleOpen]);

  if (!isOpen) return null;

  return createPortal(
    <AnimatePresence>
      <motion.div
        initial={{ opacity: 0 }}
        animate={{ opacity: 1 }}
        exit={{ opacity: 0 }}
        transition={{ duration: 0.14 }}
        className="fixed inset-0 z-[500] flex items-center justify-center p-4 select-none"
        style={{
          backgroundColor: 'rgba(0, 0, 0, 0.55)',
          backdropFilter: 'none',
          WebkitBackdropFilter: 'none',
        }}
        onClick={onClose}
      >
        <motion.div
          initial={{ scale: 0.94, opacity: 0 }}
          animate={{ scale: 1, opacity: 1 }}
          exit={{ scale: 0.94, opacity: 0 }}
          transition={{ duration: 0.14, ease: 'easeOut' }}
          className="w-full overflow-hidden"
          style={{
            maxWidth: '364px',
            backgroundColor: 'color-mix(in srgb, var(--bg-secondary, #1e1b2e) 96%, #000)',
            borderRadius: '10px',
            border: 'none',
            padding: '22px 24px 16px',
            boxShadow: '0 20px 50px rgba(0, 0, 0, 0.55)',
          }}
          onClick={(e) => e.stopPropagation()}
        >
          <div className="text-left">
            <div
              className="text-[15px] leading-snug m-0"
              style={{
                fontWeight: 400,
                color: 'var(--text-main, #ffffff)',
              }}
            >
              {t('confirmModal.open_this_link', 'Открыть эту ссылку?')}
            </div>

            <div
              className="text-[14.5px] mt-3.5 break-all select-text cursor-text"
              style={{
                color: 'var(--text-main, #ffffff)',
                lineHeight: 1.45,
                userSelect: 'text',
                WebkitUserSelect: 'text',
              }}
            >
              <span>{parts.prefix}</span>
              <strong style={{ fontWeight: 700 }}>{parts.host}</strong>
              <span>{parts.suffix}</span>
            </div>
          </div>

          <div className="flex justify-end items-center gap-2 mt-5">
            <button
              type="button"
              onClick={onClose}
              aria-label={t('common.cancel', 'Отмена')}
              className="px-3.5 py-2 rounded-[8px] text-[14px] font-semibold transition-colors cursor-pointer"
              style={{
                border: 'none',
                backgroundColor: 'transparent',
                color: 'var(--accent-color, #9b7dd4)',
              }}
              onMouseEnter={(e) => {
                e.currentTarget.style.backgroundColor =
                  'color-mix(in srgb, var(--accent-color, #9b7dd4) 12%, transparent)';
              }}
              onMouseLeave={(e) => {
                e.currentTarget.style.backgroundColor = 'transparent';
              }}
            >
              {t('common.cancel', 'Отмена')}
            </button>

            <button
              type="button"
              onClick={handleOpen}
              aria-label={t('common.open', 'Открыть')}
              className="px-3.5 py-2 rounded-[8px] text-[14px] font-semibold transition-colors cursor-pointer"
              style={{
                border: 'none',
                backgroundColor: 'transparent',
                color: 'var(--accent-color, #9b7dd4)',
              }}
              onMouseEnter={(e) => {
                e.currentTarget.style.backgroundColor =
                  'color-mix(in srgb, var(--accent-color, #9b7dd4) 12%, transparent)';
              }}
              onMouseLeave={(e) => {
                e.currentTarget.style.backgroundColor = 'transparent';
              }}
            >
              {t('common.open', 'Открыть')}
            </button>
          </div>
        </motion.div>
      </motion.div>
    </AnimatePresence>,
    document.body
  );
};
