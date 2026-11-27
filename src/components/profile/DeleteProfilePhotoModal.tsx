import React, { memo, useEffect } from 'react';
import { createPortal } from 'react-dom';
import { AnimatePresence, motion } from 'framer-motion';
import { useTranslation } from 'react-i18next';

interface DeleteProfilePhotoModalProps {
  isOpen: boolean;
  onConfirm: () => void;
  onClose: () => void;
}

export const DeleteProfilePhotoModal: React.FC<DeleteProfilePhotoModalProps> = memo(({
  isOpen,
  onConfirm,
  onClose,
}) => {
  const { t } = useTranslation();

  useEffect(() => {
    if (!isOpen) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
      else if (e.key === 'Enter') {
        onConfirm();
        onClose();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [isOpen, onConfirm, onClose]);

  if (typeof document === 'undefined') return null;

  return createPortal(
    <AnimatePresence>
      {isOpen && (
        <motion.div
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          transition={{ duration: 0.14 }}
          onClick={onClose}
          style={{
            position: 'fixed',
            inset: 0,
            zIndex: 100030,
            backgroundColor: 'rgba(0, 0, 0, 0.56)',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            padding: '16px',
          }}
        >
          <motion.div
            initial={{ opacity: 0, scale: 0.94 }}
            animate={{ opacity: 1, scale: 1 }}
            exit={{ opacity: 0, scale: 0.94 }}
            transition={{ duration: 0.16, ease: [0.22, 1, 0.36, 1] }}
            onClick={(e) => e.stopPropagation()}
            role="dialog"
            aria-modal="true"
            aria-label={t('profile.are_you_sure', 'Вы уверены?')}
            style={{
              width: '100%',
              maxWidth: '300px',
              borderRadius: '14px',
              backgroundColor: 'var(--settings-bg, var(--bg-secondary, #212121))',
              boxShadow: '0 16px 40px rgba(0, 0, 0, 0.5)',
              padding: '18px 18px 12px',
              color: 'var(--text-main, #ffffff)',
              display: 'flex',
              flexDirection: 'column',
              gap: '8px',
            }}
          >
            <div style={{ fontSize: '18px', fontWeight: 600, lineHeight: 1.3 }}>
              {t('profile.are_you_sure', 'Вы уверены?')}
            </div>
            <div style={{ fontSize: '14px', color: 'var(--text-dim, #9e9ea6)', lineHeight: 1.4 }}>
              {t('profile.delete_photo_confirm', 'Удалить эту фотографию профиля?')}
            </div>
            <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'flex-end', gap: '4px', marginTop: '8px' }}>
              <button
                type="button"
                onClick={() => {
                  onConfirm();
                  onClose();
                }}
                aria-label={t('profile.delete_photo', 'Удалить фото')}
                style={{
                  padding: '8px 12px',
                  borderRadius: '10px',
                  border: 'none',
                  background: 'transparent',
                  color: '#ef4444',
                  fontSize: '14px',
                  fontWeight: 600,
                  cursor: 'pointer',
                }}
              >
                {t('profile.delete_photo', 'Удалить фото')}
              </button>
              <button
                type="button"
                onClick={onClose}
                aria-label={t('common.cancel', 'Отмена')}
                style={{
                  padding: '8px 12px',
                  borderRadius: '10px',
                  border: 'none',
                  background: 'transparent',
                  color: 'var(--accent-text, var(--accent-color, #8774E1))',
                  fontSize: '14px',
                  fontWeight: 600,
                  cursor: 'pointer',
                }}
              >
                {t('common.cancel', 'Отмена')}
              </button>
            </div>
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>,
    document.body
  );
});
DeleteProfilePhotoModal.displayName = 'DeleteProfilePhotoModal';
