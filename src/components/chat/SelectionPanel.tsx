import React from 'react';
import { Trash, Forward } from 'lucide-react';
import { useTranslation } from 'react-i18next';

interface SelectionPanelProps {
  selectedCount: number;
  onDelete?: () => void;
  onForward?: () => void;
  onCancel: () => void;
  height: number;
}

export const SelectionPanel: React.FC<SelectionPanelProps> = ({
  selectedCount,
  onDelete,
  onForward,
  onCancel,
  height,
}) => {
  const { t } = useTranslation();

  return (
    <div
      className="tg-glass-surface"
      style={{
        position: 'absolute',
        top: 0,
        left: 0,
        right: 0,
        zIndex: 20,
        height: `${height}px`,
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
        padding: '0 16px',
        backgroundColor: 'var(--tg-menu-bg, rgba(33, 33, 33, 0.72))',
        backdropFilter: 'var(--tg-menu-backdrop-filter, blur(50px)) saturate(1.4)',
        WebkitBackdropFilter: 'var(--tg-menu-backdrop-filter, blur(50px)) saturate(1.4)',
        borderBottom: '1px solid var(--border-color, rgba(255, 255, 255, 0.08))',
        pointerEvents: 'auto',
      }}
    >
      <div
        style={{
          width: '100%',
          maxWidth: '720px',
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
        }}
      >
        <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
          {onDelete && (
            <button
              onClick={onDelete}
              aria-label={t('common.delete')}
              className="tg-btn-primary"
              style={{
                display: 'flex',
                alignItems: 'center',
                gap: '6px',
                borderRadius: '10px',
                padding: '6px 14px',
                fontSize: '13px',
              }}
            >
              <Trash size={16} />
              {t('common.delete')} {selectedCount > 0 ? selectedCount : ''}
            </button>
          )}

          {onForward && (
            <button
              onClick={onForward}
              aria-label={t('common.forward')}
              className="tg-btn-menu-item"
              style={{
                display: 'flex',
                alignItems: 'center',
                gap: '6px',
                backgroundColor: 'var(--surface-container-soft, rgba(255, 255, 255, 0.1))',
                color: 'var(--text-main)',
                border: 'none',
                borderRadius: '10px',
                padding: '6px 14px',
                fontSize: '13px',
                fontWeight: 600,
                cursor: 'pointer',
              }}
            >
              <Forward size={16} />
              {t('common.forward')} {selectedCount > 0 ? selectedCount : ''}
            </button>
          )}
        </div>

        <div style={{ fontSize: '14px', fontWeight: 500, color: 'var(--text-main)' }}>
          {t('chatWindow.selected_count', { count: selectedCount }) ||
            `Выбрано: ${selectedCount}`}
        </div>

        <button
          onClick={onCancel}
          className="tg-btn-menu-item"
          style={{
            backgroundColor: 'transparent',
            border: 'none',
            color: 'var(--text-main)',
            fontSize: '14px',
            fontWeight: 500,
            cursor: 'pointer',
            padding: '8px 12px',
            borderRadius: '10px',
          }}
        >
          {t('common.cancel')}
        </button>
      </div>
    </div>
  );
};