import React, { useEffect } from 'react';
import { createPortal } from 'react-dom';
import { AnimatePresence, motion } from 'framer-motion';
import { useTranslation } from 'react-i18next';
import { X } from 'lucide-react';
import { useChatStore } from '../../store/useChatStore';
import { M3Switch, MD3 } from './SettingsShared';

interface ExperimentalSettingsModalProps {
  isOpen: boolean;
  onClose: () => void;
}

export const ExperimentalSettingsModal: React.FC<ExperimentalSettingsModalProps> = ({
  isOpen,
  onClose,
}) => {
  const { t } = useTranslation();
  const f11FullscreenEnabled = useChatStore((s) => s.f11FullscreenEnabled);
  const setF11FullscreenEnabled = useChatStore((s) => s.setF11FullscreenEnabled);
  const maskDataOnScreenshot = useChatStore((s) => s.maskDataOnScreenshot);
  const setMaskDataOnScreenshot = useChatStore((s) => s.setMaskDataOnScreenshot);

  useEffect(() => {
    if (!isOpen) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.stopPropagation();
        onClose();
      }
    };
    window.addEventListener('keydown', handleKeyDown, true);
    return () => window.removeEventListener('keydown', handleKeyDown, true);
  }, [isOpen, onClose]);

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
            zIndex: 99999,
            backgroundColor: 'rgba(0, 0, 0, 0.56)',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            padding: 16,
            userSelect: 'none',
          }}
        >
          <motion.div
            initial={{ opacity: 0, scale: 0.94, y: 6 }}
            animate={{ opacity: 1, scale: 1, y: 0 }}
            exit={{ opacity: 0, scale: 0.94, y: 6 }}
            transition={{ duration: 0.16, ease: [0.16, 1, 0.3, 1] }}
            onClick={(e) => e.stopPropagation()}
            style={{
              width: '100%',
              maxWidth: 360,
              backgroundColor: 'var(--settings-surface, #212121)',
              color: MD3.onSurface,
              borderRadius: 14,
              boxShadow: '0 20px 56px rgba(0, 0, 0, 0.52)',
              overflow: 'hidden',
            }}
          >
            <div
              style={{
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'space-between',
                padding: '14px 16px 10px',
              }}
            >
              <span style={{ fontSize: 16, fontWeight: 600, color: MD3.onSurface }}>
                {t('settings.experimental_settings_title', 'Экспериментальные настройки')}
              </span>
              <button
                type="button"
                onClick={onClose}
                aria-label={t('common.close', 'Закрыть')}
                className="tg-btn-icon"
                style={{ width: 32, height: 32, padding: 0, color: MD3.onSurfaceVar }}
              >
                <X size={18} />
              </button>
            </div>

            <div style={{ padding: '4px 8px 12px', display: 'flex', flexDirection: 'column', gap: 2 }}>
              <div
                onClick={() => {
                  const next = !f11FullscreenEnabled;
                  setF11FullscreenEnabled(next);
                  window.orbita?.setF11FullscreenEnabled?.(next);
                }}
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'space-between',
                  gap: 12,
                  padding: '11px 12px',
                  borderRadius: 10,
                  cursor: 'pointer',
                }}
                onMouseEnter={(e) => (e.currentTarget.style.backgroundColor = 'var(--surface-hover)')}
                onMouseLeave={(e) => (e.currentTarget.style.backgroundColor = 'transparent')}
              >
                <span style={{ fontSize: 14, fontWeight: 500, color: MD3.onSurface }}>
                  {t('settings.f11_fullscreen', 'Раскрывать на весь экран по F11')}
                </span>
                <M3Switch
                  checked={f11FullscreenEnabled}
                  onChange={() => {
                    const next = !f11FullscreenEnabled;
                    setF11FullscreenEnabled(next);
                    window.orbita?.setF11FullscreenEnabled?.(next);
                  }}
                />
              </div>

              <div
                onClick={() => {
                  const next = !maskDataOnScreenshot;
                  setMaskDataOnScreenshot(next);
                  window.orbita?.setMaskDataOnScreenshot?.(next);
                }}
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'space-between',
                  gap: 12,
                  padding: '11px 12px',
                  borderRadius: 10,
                  cursor: 'pointer',
                }}
                onMouseEnter={(e) => (e.currentTarget.style.backgroundColor = 'var(--surface-hover)')}
                onMouseLeave={(e) => (e.currentTarget.style.backgroundColor = 'transparent')}
              >
                <div style={{ display: 'flex', flexDirection: 'column', gap: 2, minWidth: 0 }}>
                  <span style={{ fontSize: 14, fontWeight: 500, color: MD3.onSurface }}>
                    {t('settings.mask_data_screenshot', 'При скриншотах маскировать данные')}
                  </span>
                  <span style={{ fontSize: 12, color: MD3.onSurfaceVar }}>
                    {t('settings.screenshot_shortcut_hint', 'Быстрый скриншот в буфер обмена: Win + Alt + O')}
                  </span>
                </div>
                <M3Switch
                  checked={maskDataOnScreenshot}
                  onChange={() => {
                    const next = !maskDataOnScreenshot;
                    setMaskDataOnScreenshot(next);
                    window.orbita?.setMaskDataOnScreenshot?.(next);
                  }}
                />
              </div>
            </div>
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>,
    document.body
  );
};
