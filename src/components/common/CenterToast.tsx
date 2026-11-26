import React from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import { useTranslation } from 'react-i18next';
import { Check } from 'lucide-react';
import { useToastStore, type ToastType } from '../../store/useToastStore';
import { OrbitaBadgeIcon, DEV_BADGE_COLOR } from '../ui/DeveloperBadge';
import { ToastLottieIcon } from './ToastLottieIcon';

const DEFAULT_TOAST_RADIUS = 8;
const DEFAULT_TOAST_MIN_WIDTH = 160;
const DEFAULT_TOAST_MAX_WIDTH = 360;
const DEFAULT_TOAST_FADE_IN_S = 0.2;
const DEFAULT_TOAST_FADE_OUT_S = 1.0;

export const TelegramToastView: React.FC<{
  isOpen: boolean;
  toastKey?: string | number;
  message: string;
  type: ToastType;
  zIndex?: number;
}> = ({ isOpen, toastKey = 'toast', message, type, zIndex = 999999 }) => {
  const hasIcon = type === 'copy' || type === 'developer' || type === 'image';

  return (
    <AnimatePresence mode="wait">
      {isOpen && (
        <div
          key={toastKey}
          style={{
            position: 'fixed',
            inset: 0,
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            pointerEvents: 'none',
            zIndex,
            padding: '13px',
          }}
        >
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1, transition: { duration: DEFAULT_TOAST_FADE_IN_S, ease: 'linear' } }}
            exit={{ opacity: 0, transition: { duration: DEFAULT_TOAST_FADE_OUT_S, ease: 'linear' } }}
            style={{
              backgroundColor: 'var(--tg-toast-bg, rgba(0, 0, 0, 0.8))',
              color: 'var(--tg-toast-fg, #ffffff)',
              minWidth: `${DEFAULT_TOAST_MIN_WIDTH}px`,
              maxWidth: `${DEFAULT_TOAST_MAX_WIDTH}px`,
              paddingTop: '13px',
              paddingBottom: '12px',
              paddingRight: '19px',
              paddingLeft: hasIcon ? '12px' : '19px',
              borderRadius: `${DEFAULT_TOAST_RADIUS}px`,
              border: 'none',
              outline: 'none',
              display: 'flex',
              alignItems: 'center',
              gap: hasIcon ? '12px' : '0px',
              fontSize: '13px',
              lineHeight: '18px',
              fontWeight: 500,
              pointerEvents: 'none',
              userSelect: 'none',
              WebkitUserSelect: 'none',
              boxSizing: 'border-box',
              wordBreak: 'break-word',
            }}
          >
            {type === 'copy' && (
              <ToastLottieIcon src="./toast_copy.tgs" size={32} loop={false} />
            )}
            {type === 'developer' && (
              <div
                style={{
                  width: 32,
                  height: 32,
                  color: DEV_BADGE_COLOR,
                  flexShrink: 0,
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                }}
              >
                <OrbitaBadgeIcon size={28} color={DEV_BADGE_COLOR} />
              </div>
            )}
            {type === 'image' && (
              <div
                style={{
                  width: 24,
                  height: 24,
                  borderRadius: '50%',
                  backgroundColor: 'var(--accent-color, #7C3AED)',
                  color: '#ffffff',
                  flexShrink: 0,
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                }}
              >
                <Check size={14} strokeWidth={2.5} />
              </div>
            )}
            <span style={{ flex: '1 1 auto', minWidth: 0 }}>{message}</span>
          </motion.div>
        </div>
      )}
    </AnimatePresence>
  );
};

export const CenterToast: React.FC = () => {
  const { t } = useTranslation();
  const isOpen = useToastStore((s) => s.isOpen);
  const message = useToastStore((s) => s.message);
  const type = useToastStore((s) => s.type);
  const devNickname = useToastStore((s) => s.devNickname);
  const toastId = useToastStore((s) => s.toastId);

  const resolvedMessage =
    type === 'developer'
      ? t('common.dev_toast', { nickname: devNickname || 'Пользователь' })
      : message;

  return (
    <TelegramToastView
      isOpen={isOpen}
      toastKey={toastId}
      message={resolvedMessage}
      type={type}
      zIndex={999999}
    />
  );
};
