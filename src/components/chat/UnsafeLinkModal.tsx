import React from 'react';
import { createPortal } from 'react-dom';
import { motion, AnimatePresence } from 'framer-motion';
import { AlertTriangle } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { evaluateLinkSafety } from '../../utils/linkSafety';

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

  if (!isOpen) return null;

  const safety = evaluateLinkSafety(url);
  const isDangerous = safety.level === 'dangerous';
  const targetUrl = safety.normalizedUrl || url;

  const handleOpen = () => {
    onClose();
    if (window.orbita?.openExternal) {
      window.orbita.openExternal(targetUrl);
    } else {
      window.open(targetUrl, '_blank', 'noopener,noreferrer');
    }
  };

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
            {isDangerous ? (
              <div className="flex items-start gap-2.5">
                <span
                  aria-hidden="true"
                  style={{
                    color: '#ff595a',
                    display: 'inline-flex',
                    marginTop: '2px',
                    flexShrink: 0,
                  }}
                >
                  <AlertTriangle size={19} />
                </span>
                <h3
                  className="text-[15.5px] font-semibold leading-snug m-0"
                  style={{ color: '#ff595a' }}
                >
                  {t('confirmModal.dangerous_link_title', 'Осторожно! Небезопасный ресурс')}
                </h3>
              </div>
            ) : (
              <h3
                className="text-[15.5px] font-semibold leading-snug m-0"
                style={{ color: 'var(--text-main, #ffffff)' }}
              >
                {t('confirmModal.open_link_title', 'Вы уверены, что хотите открыть эту ссылку в браузере?')}
              </h3>
            )}

            <div
              className="text-[13px] mt-3.5 font-mono break-all px-3 py-2.5 rounded-[8px] border select-text cursor-text"
              style={{
                borderRadius: '8px',
                backgroundColor: isDangerous
                  ? 'rgba(255, 89, 90, 0.08)'
                  : 'rgba(255, 255, 255, 0.04)',
                borderColor: isDangerous
                  ? 'rgba(255, 89, 90, 0.35)'
                  : 'rgba(255, 255, 255, 0.12)',
                color: isDangerous
                  ? 'rgba(255, 160, 160, 0.92)'
                  : 'var(--accent-color, #9b7dd4)',
                lineHeight: 1.4,
                userSelect: 'text',
                WebkitUserSelect: 'text',
              }}
            >
              <span>{safety.parts.prefix}</span>
              <strong
                style={{
                  fontWeight: 700,
                  color: isDangerous ? '#ff595a' : 'var(--accent-color, #9b7dd4)',
                }}
              >
                {safety.parts.host}
              </strong>
              <span style={{ opacity: isDangerous ? 0.9 : 0.88 }}>{safety.parts.suffix}</span>
            </div>

            {isDangerous && (
              <p
                className="text-[12.5px] leading-relaxed mt-3 mb-0"
                style={{ color: 'var(--text-dim, #a1a1aa)' }}
              >
                {t(
                  'confirmModal.dangerous_link_desc',
                  'Этот сайт отмечен в локальном списке ненадёжных ресурсов. Переход может быть небезопасен для вашей приватности.'
                )}
              </p>
            )}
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
              aria-label={
                isDangerous
                  ? t('confirmModal.open_anyway', 'Открыть всё равно')
                  : t('common.open', 'Открыть')
              }
              className="px-3.5 py-2 rounded-[8px] text-[14px] font-semibold transition-colors cursor-pointer"
              style={{
                border: 'none',
                backgroundColor: 'transparent',
                color: isDangerous ? '#ff595a' : 'var(--accent-color, #9b7dd4)',
              }}
              onMouseEnter={(e) => {
                e.currentTarget.style.backgroundColor = isDangerous
                  ? 'rgba(255, 89, 90, 0.14)'
                  : 'color-mix(in srgb, var(--accent-color, #9b7dd4) 12%, transparent)';
              }}
              onMouseLeave={(e) => {
                e.currentTarget.style.backgroundColor = 'transparent';
              }}
            >
              {isDangerous
                ? t('confirmModal.open_anyway', 'Открыть всё равно')
                : t('common.open', 'Открыть')}
            </button>
          </div>
        </motion.div>
      </motion.div>
    </AnimatePresence>,
    document.body
  );
};
