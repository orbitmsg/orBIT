import React, { useState, useEffect, useRef } from 'react';
import { useTranslation } from 'react-i18next';
import {
  WebAUndoIcon,
  WebARedoIcon,
  WebACopyIcon,
  WebAPasteIcon,
  WebADeleteIcon,
  WebATextFormatIcon,
  WebANextIcon,
  WebABoldIcon,
  WebAItalicIcon,
  WebAUnderlineIcon,
  WebAStrikethroughIcon,
  WebAQuoteIcon,
  WebACodeIcon,
  WebASpoilerIcon,
  WebALinkIcon,
  WebACalendarIcon,
  WebAEraserIcon,
  WebASelectIcon,
} from '../common/WebAIcons';

export type FormattingType =
  | 'bold'
  | 'italic'
  | 'underline'
  | 'strikethrough'
  | 'quote'
  | 'monospace'
  | 'spoiler'
  | 'link'
  | 'date'
  | 'clear';

interface InputContextMenuProps {
  x: number;
  y: number;
  isOpen: boolean;
  onClose: () => void;
  onUndo: () => void;
  onRedo: () => void;
  onCut: () => void;
  onCopy: () => void;
  onPaste: () => void;
  onDelete: () => void;
  onSelectAll: () => void;
  onFormat: (type: FormattingType) => void;
  hasSelection: boolean;
  canUndo?: boolean;
  canRedo?: boolean;
}

export const InputContextMenu: React.FC<InputContextMenuProps> = ({
  x,
  y,
  isOpen,
  onClose,
  onUndo,
  onRedo,
  onCut,
  onCopy,
  onPaste,
  onDelete,
  onSelectAll,
  onFormat,
  hasSelection,
}) => {
  const { t } = useTranslation();
  const [isFormattingHovered, setIsFormattingHovered] = useState(false);
  const menuRef = useRef<HTMLDivElement>(null);
  const formattingItemRef = useRef<HTMLDivElement>(null);
  const [menuPos, setMenuPos] = useState({ left: x, top: y });
  const [subMenuPos, setSubMenuPos] = useState<{ left: number; top: number }>({ left: 0, top: 0 });

  useEffect(() => {
    if (!isOpen) return;

    const windowWidth = window.innerWidth;

    let posX = x;
    const menuWidth = 220;
    const menuHeight = 290;

    let posY = y - menuHeight - 6;

    if (posX + menuWidth > windowWidth - 10) {
      posX = Math.max(10, windowWidth - menuWidth - 10);
    }
    if (posX < 10) {
      posX = 10;
    }

    if (posY < 10) {
      posY = Math.max(10, y + 6);
    }

    setMenuPos({ left: posX, top: posY });
  }, [x, y, isOpen]);

  useEffect(() => {
    if (isFormattingHovered && formattingItemRef.current) {
      const rect = formattingItemRef.current.getBoundingClientRect();
      const windowWidth = window.innerWidth;
      const windowHeight = window.innerHeight;
      const subMenuWidth = 240;
      const subMenuHeight = 310;

      let subX = rect.right - 2;
      if (subX + subMenuWidth > windowWidth - 10) {
        subX = rect.left - subMenuWidth + 2;
      }

      let subY = rect.bottom - subMenuHeight;
      if (subY + subMenuHeight > windowHeight - 10) {
        subY = Math.max(10, windowHeight - subMenuHeight - 10);
      }
      if (subY < 10) {
        subY = 10;
      }

      setSubMenuPos({ left: subX, top: subY });
    }
  }, [isFormattingHovered]);

  useEffect(() => {
    if (!isOpen) return;

    const handleClickOutside = (e: MouseEvent) => {
      if (menuRef.current && !menuRef.current.contains(e.target as Node)) {
        onClose();
      }
    };

    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        onClose();
      }
    };

    document.addEventListener('mousedown', handleClickOutside);
    document.addEventListener('keydown', handleKeyDown);
    return () => {
      document.removeEventListener('mousedown', handleClickOutside);
      document.removeEventListener('keydown', handleKeyDown);
    };
  }, [isOpen, onClose]);

  if (!isOpen) return null;

  const MenuItem = ({
    label,
    icon,
    onClick,
    disabled = false,
    danger = false,
    keepOpen = false,
  }: {
    label: string;
    icon?: React.ReactNode;
    onClick: () => void;
    disabled?: boolean;
    danger?: boolean;
    keepOpen?: boolean;
  }) => (
    <button
      type="button"
      disabled={disabled}
      onClick={() => {
        if (!disabled) {
          onClick();
          if (!keepOpen) {
            onClose();
          }
        }
      }}
      style={{
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'flex-start',
        gap: '14px',
        width: 'calc(100% - 8px)',
        height: '32px',
        padding: '4px 12px',
        margin: '0 4px',
        fontSize: '14px',
        lineHeight: '14px',
        fontWeight: 500,
        color: disabled
          ? 'var(--text-dim, rgba(255,255,255,0.3))'
          : danger
          ? '#ff595a'
          : 'var(--text-main, #f1f5f9)',
        background: 'none',
        border: 'none',
        borderRadius: '12px',
        cursor: disabled ? 'default' : 'pointer',
        textAlign: 'left',
        transition: 'background-color 0.12s ease',
        userSelect: 'none',
        boxSizing: 'border-box',
      }}
      onMouseEnter={(e) => {
        if (!disabled) {
          e.currentTarget.style.backgroundColor = danger
            ? 'rgba(255, 89, 90, 0.12)'
            : 'var(--tg-menu-item-hover, rgba(255, 255, 255, 0.08))';
        }
      }}
      onMouseLeave={(e) => {
        if (!disabled) {
          e.currentTarget.style.backgroundColor = 'transparent';
        }
      }}
    >
      {icon && (
        <span style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', width: '20px', height: '20px', flexShrink: 0 }}>
          {icon}
        </span>
      )}
      <span className="whitespace-nowrap">{label}</span>
    </button>
  );

  const Separator = () => (
    <div
      style={{
        height: '1px',
        backgroundColor: 'rgba(255, 255, 255, 0.08)',
        margin: '4px 8px',
      }}
    />
  );

  return (
    <div
      ref={menuRef}
      style={{
        position: 'fixed',
        left: `${menuPos.left}px`,
        top: `${menuPos.top}px`,
        zIndex: 9999,
        minWidth: '210px',
        backgroundColor: 'var(--tg-menu-bg, rgba(33, 33, 33, 0.78))',
        backdropFilter: 'var(--tg-menu-backdrop-filter, blur(50px)) saturate(1.4)',
        WebkitBackdropFilter: 'var(--tg-menu-backdrop-filter, blur(50px)) saturate(1.4)',
        borderRadius: '16px',
        border: 'none',
        boxShadow: 'var(--tg-menu-shadow, 0 8px 28px rgba(0, 0, 0, 0.44))',
        padding: '4px 0',
        display: 'flex',
        flexDirection: 'column',
        fontFamily: 'inherit',
      }}
    >
      <MenuItem label={t('inputContextMenu.undo')} icon={<WebAUndoIcon size={18} />} onClick={onUndo} />
      <MenuItem label={t('inputContextMenu.redo')} icon={<WebARedoIcon size={18} />} onClick={onRedo} />

      <Separator />

      <MenuItem label={t('inputContextMenu.cut')} icon={<WebAEraserIcon size={18} />} onClick={onCut} disabled={!hasSelection} />
      <MenuItem label={t('inputContextMenu.copy')} icon={<WebACopyIcon size={18} />} onClick={onCopy} disabled={!hasSelection} />
      <MenuItem label={t('inputContextMenu.paste')} icon={<WebAPasteIcon size={18} />} onClick={onPaste} />
      <MenuItem label={t('inputContextMenu.delete')} icon={<WebADeleteIcon size={18} />} onClick={onDelete} disabled={!hasSelection} danger />

      <Separator />

      <div
        ref={formattingItemRef}
        style={{ position: 'relative', width: '100%' }}
        onMouseEnter={() => setIsFormattingHovered(true)}
        onMouseLeave={() => setIsFormattingHovered(false)}
      >
        <div
          style={{
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            width: 'calc(100% - 8px)',
            height: '32px',
            padding: '4px 12px',
            margin: '0 4px',
            fontSize: '14px',
            lineHeight: '14px',
            fontWeight: 500,
            color: 'var(--text-main, #f1f5f9)',
            backgroundColor: isFormattingHovered ? 'var(--tg-menu-item-hover, rgba(255, 255, 255, 0.08))' : 'transparent',
            borderRadius: '12px',
            cursor: 'pointer',
            userSelect: 'none',
            transition: 'background-color 0.12s ease',
            boxSizing: 'border-box',
          }}
          onClick={() => setIsFormattingHovered(!isFormattingHovered)}
        >
          <span style={{ display: 'flex', alignItems: 'center', gap: '14px' }}>
            <span style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', width: '20px', height: '20px', flexShrink: 0 }}>
              <WebATextFormatIcon size={18} />
            </span>
            <span>{t('inputContextMenu.formatting')}</span>
          </span>
          <WebANextIcon size={16} style={{ color: 'var(--text-dim, rgba(255,255,255,0.45))' }} />
        </div>

        {isFormattingHovered && (
          <div
            style={{
              position: 'fixed',
              left: `${subMenuPos.left}px`,
              top: `${subMenuPos.top}px`,
              zIndex: 10000,
              minWidth: '210px',
              backgroundColor: 'var(--tg-menu-bg, rgba(33, 33, 33, 0.78))',
              backdropFilter: 'var(--tg-menu-backdrop-filter, blur(50px)) saturate(1.4)',
              WebkitBackdropFilter: 'var(--tg-menu-backdrop-filter, blur(50px)) saturate(1.4)',
              borderRadius: '16px',
              border: 'none',
              boxShadow: 'var(--tg-menu-shadow, 0 8px 28px rgba(0, 0, 0, 0.44))',
              padding: '4px 0',
              display: 'flex',
              flexDirection: 'column',
            }}
            onMouseEnter={() => setIsFormattingHovered(true)}
            onMouseLeave={() => setIsFormattingHovered(false)}
          >
            <MenuItem label={t('inputContextMenu.bold')} icon={<WebABoldIcon size={18} />} onClick={() => onFormat('bold')} keepOpen={true} />
            <MenuItem label={t('inputContextMenu.italic')} icon={<WebAItalicIcon size={18} />} onClick={() => onFormat('italic')} keepOpen={true} />
            <MenuItem label={t('inputContextMenu.underline')} icon={<WebAUnderlineIcon size={18} />} onClick={() => onFormat('underline')} keepOpen={true} />
            <MenuItem label={t('inputContextMenu.strikethrough')} icon={<WebAStrikethroughIcon size={18} />} onClick={() => onFormat('strikethrough')} keepOpen={true} />
            <MenuItem label={t('inputContextMenu.quote')} icon={<WebAQuoteIcon size={18} />} onClick={() => onFormat('quote')} keepOpen={true} />
            <MenuItem label={t('inputContextMenu.monospace')} icon={<WebACodeIcon size={18} />} onClick={() => onFormat('monospace')} keepOpen={true} />
            <MenuItem label={t('inputContextMenu.spoiler')} icon={<WebASpoilerIcon size={18} />} onClick={() => onFormat('spoiler')} keepOpen={true} />

            <Separator />

            <MenuItem label={t('inputContextMenu.add_link')} icon={<WebALinkIcon size={18} />} onClick={() => onFormat('link')} />
            <MenuItem label={t('inputContextMenu.date')} icon={<WebACalendarIcon size={18} />} onClick={() => onFormat('date')} keepOpen={true} />

            <Separator />

            <MenuItem label={t('inputContextMenu.clear_formatting')} icon={<WebAEraserIcon size={18} />} onClick={() => onFormat('clear')} keepOpen={true} />
          </div>
        )}
      </div>

      <Separator />

      <MenuItem label={t('inputContextMenu.select_all')} icon={<WebASelectIcon size={18} />} onClick={onSelectAll} keepOpen={true} />
    </div>
  );
};
