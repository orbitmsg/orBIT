import React from 'react';
import { useTranslation } from 'react-i18next';
import {
  WebACloseIcon,
  WebADownloadIcon,
  WebACopyIcon,
  WebAForwardIcon,
  WebADeleteIcon,
} from '../common/WebAIcons';

interface SelectionPanelProps {
  selectedCount: number;
  isMobileView?: boolean;
  canDownload?: boolean;
  canCopy?: boolean;
  onDownload?: () => void;
  onCopy?: () => void;
  onDelete?: () => void;
  onForward?: () => void;
  onCancel: () => void;
}

const formatSelectedMessagesLabel = (count: number, lang: string, fallback: string): string => {
  if (lang.startsWith('ru')) {
    const mod10 = count % 10;
    const mod100 = count % 100;
    if (mod10 === 1 && mod100 !== 11) return `${count} сообщение`;
    if (mod10 >= 2 && mod10 <= 4 && (mod100 < 10 || mod100 >= 20)) return `${count} сообщения`;
    return `${count} сообщений`;
  }
  if (lang.startsWith('en')) {
    return count === 1 ? '1 message' : `${count} messages`;
  }
  return fallback;
};

export const SelectionPanel: React.FC<SelectionPanelProps> = ({
  selectedCount,
  isMobileView = false,
  canDownload = false,
  canCopy = true,
  onDownload,
  onCopy,
  onDelete,
  onForward,
  onCancel,
}) => {
  const { t, i18n } = useTranslation();
  const countLabel = formatSelectedMessagesLabel(
    selectedCount,
    i18n.language || 'ru',
    t('chatWindow.selected_count', { count: selectedCount }) || `${selectedCount}`
  );

  return (
    <div
      style={{
        position: 'absolute',
        top: 0,
        left: 0,
        right: 0,
        zIndex: 25,
        padding: isMobileView ? 0 : '8px 16px 0 16px',
        pointerEvents: 'none',
        boxSizing: 'border-box',
      }}
    >
      <div
        className="flex items-center justify-between w-full select-none"
        style={{
          maxWidth: isMobileView ? '100%' : '720px',
          width: '100%',
          height: '48px',
          minHeight: '48px',
          margin: '0 auto',
          padding: isMobileView ? '6px 12px' : '4px 10px 4px 6px',
          borderRadius: isMobileView ? '0' : '9999px',
          backgroundColor: 'var(--tg-menu-bg, rgba(33, 33, 33, 0.72))',
          backdropFilter: 'var(--tg-menu-backdrop-filter, blur(50px)) saturate(1.4)',
          WebkitBackdropFilter: 'var(--tg-menu-backdrop-filter, blur(50px)) saturate(1.4)',
          boxShadow: 'var(--tg-menu-shadow, 0 8px 28px rgba(0, 0, 0, 0.35))',
          border: 'none',
          boxSizing: 'border-box',
          pointerEvents: 'auto',
        }}
      >
        <div className="flex items-center gap-2 min-w-0">
          <button
            type="button"
            onClick={onCancel}
            aria-label={t('common.cancel', 'Отмена')}
            className="tg-btn-icon w-9 h-9 flex-shrink-0"
          >
            <WebACloseIcon size={20} />
          </button>
          <span
            className="font-semibold text-[15px] truncate select-none"
            style={{ color: 'var(--text-heading, var(--text-main))' }}
          >
            {countLabel}
          </span>
        </div>

        <div className="flex items-center gap-0.5 flex-shrink-0">
          {canDownload && onDownload && (
            <button
              type="button"
              onClick={onDownload}
              aria-label={t('chatWindow.download', 'Загрузка')}
              className="tg-btn-icon w-9 h-9"
            >
              <WebADownloadIcon size={20} />
            </button>
          )}

          {canCopy && onCopy && (
            <button
              type="button"
              onClick={onCopy}
              aria-label={t('common.copy', 'Копировать')}
              className="tg-btn-icon w-9 h-9"
            >
              <WebACopyIcon size={20} />
            </button>
          )}

          {onForward && (
            <button
              type="button"
              onClick={onForward}
              aria-label={t('common.forward', 'Переслать')}
              className="tg-btn-icon w-9 h-9"
            >
              <WebAForwardIcon size={20} />
            </button>
          )}

          {onDelete && (
            <button
              type="button"
              onClick={onDelete}
              aria-label={t('common.delete', 'Удалить')}
              className="tg-btn-icon w-9 h-9"
              style={{ color: '#ff595a' }}
              onMouseEnter={(e) => {
                e.currentTarget.style.backgroundColor = 'rgba(255, 89, 90, 0.14)';
              }}
              onMouseLeave={(e) => {
                e.currentTarget.style.backgroundColor = 'transparent';
              }}
            >
              <WebADeleteIcon size={20} />
            </button>
          )}
        </div>
      </div>
    </div>
  );
};
