import React, { useState, useEffect, useLayoutEffect, useRef } from 'react';
import { createPortal } from 'react-dom';
import { useTranslation } from 'react-i18next';
import { Scissors } from 'lucide-react';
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
  isEditorEmpty?: boolean;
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
  isEditorEmpty = false,
  canUndo = false,
  canRedo = false,
}) => {
  const { t } = useTranslation();
  const [isFormattingOpen, setIsFormattingOpen] = useState(false);
  const menuRef = useRef<HTMLDivElement>(null);
  const subMenuRef = useRef<HTMLDivElement>(null);
  const formattingItemRef = useRef<HTMLDivElement>(null);
  const closeSubTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const [menuPos, setMenuPos] = useState({ left: x, top: y });
  const [subMenuPos, setSubMenuPos] = useState({ left: x + 220, top: y });

  const clearCloseSubTimer = () => {
    if (closeSubTimerRef.current) {
      clearTimeout(closeSubTimerRef.current);
      closeSubTimerRef.current = null;
    }
  };

  useEffect(() => {
    if (!isOpen) {
      clearCloseSubTimer();
      setIsFormattingOpen(false);
    }
  }, [isOpen]);

  useLayoutEffect(() => {
    if (!isOpen) return;
    const vw = window.innerWidth;
    const vh = window.innerHeight;
    const rect = menuRef.current?.getBoundingClientRect();
    const width = rect?.width || 228;
    const height = rect?.height || 292;

    let posX = x;
    if (posX + width > vw - 8) {
      posX = Math.max(8, vw - width - 8);
    }
    if (posX < 8) posX = 8;

    let posY = y - height - 4;
    if (posY < 8) {
      posY = y + 4;
      if (posY + height > vh - 8) {
        posY = Math.max(8, vh - height - 8);
      }
    }

    setMenuPos({ left: posX, top: posY });
  }, [x, y, isOpen]);

  useLayoutEffect(() => {
    if (!isOpen || !isFormattingOpen || !formattingItemRef.current) return;
    const itemRect = formattingItemRef.current.getBoundingClientRect();
    const subRect = subMenuRef.current?.getBoundingClientRect();
    const subWidth = subRect?.width || 272;
    const subHeight = subRect?.height || 348;
    const vw = window.innerWidth;
    const vh = window.innerHeight;

    let subX = itemRect.right - 2;
    if (subX + subWidth > vw - 8) {
      subX = Math.max(8, itemRect.left - subWidth + 2);
    }

    let subY = itemRect.bottom - subHeight;
    if (subY < 8) {
      subY = Math.min(itemRect.top, vh - subHeight - 8);
    }
    if (subY + subHeight > vh - 8) {
      subY = Math.max(8, vh - subHeight - 8);
    }

    setSubMenuPos({ left: subX, top: subY });
  }, [isOpen, isFormattingOpen, menuPos.left, menuPos.top]);

  useEffect(() => {
    if (!isOpen) return;

    const handlePointerDownOutside = (e: MouseEvent) => {
      const target = e.target as Node | null;
      if (!target) return;
      const insideMain = Boolean(menuRef.current?.contains(target));
      const insideSub = Boolean(subMenuRef.current?.contains(target));
      if (!insideMain && !insideSub) {
        onClose();
      }
    };

    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        e.stopPropagation();
        if (isFormattingOpen) {
          setIsFormattingOpen(false);
        } else {
          onClose();
        }
      }
    };

    document.addEventListener('mousedown', handlePointerDownOutside, true);
    document.addEventListener('keydown', handleKeyDown, true);
    return () => {
      document.removeEventListener('mousedown', handlePointerDownOutside, true);
      document.removeEventListener('keydown', handleKeyDown, true);
    };
  }, [isOpen, isFormattingOpen, onClose]);

  if (!isOpen || typeof document === 'undefined') return null;

  const openSubMenu = () => {
    clearCloseSubTimer();
    setIsFormattingOpen(true);
  };

  const scheduleCloseSubMenu = () => {
    clearCloseSubTimer();
    closeSubTimerRef.current = setTimeout(() => {
      setIsFormattingOpen(false);
    }, 170);
  };

  const surfaceStyle: React.CSSProperties = {
    position: 'fixed',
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
    userSelect: 'none',
    WebkitUserSelect: 'none',
  };

  const MenuItem = ({
    label,
    shortcut,
    icon,
    onClick,
    disabled = false,
    danger = false,
    keepOpen = false,
  }: {
    label: string;
    shortcut?: string;
    icon?: React.ReactNode;
    onClick: () => void;
    disabled?: boolean;
    danger?: boolean;
    keepOpen?: boolean;
  }) => (
    <button
      type="button"
      tabIndex={-1}
      disabled={disabled}
      onMouseDown={(e) => {
        e.preventDefault();
        e.stopPropagation();
      }}
      onClick={(e) => {
        e.preventDefault();
        e.stopPropagation();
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
        justifyContent: 'space-between',
        gap: '16px',
        width: 'calc(100% - 8px)',
        height: '32px',
        padding: '4px 12px',
        margin: '0 4px',
        fontSize: '13.5px',
        lineHeight: '14px',
        fontWeight: 500,
        color: disabled
          ? 'var(--text-dim, rgba(255,255,255,0.28))'
          : danger
          ? '#ff595a'
          : 'var(--text-main, #f1f5f9)',
        opacity: disabled ? 0.5 : 1,
        background: 'none',
        border: 'none',
        borderRadius: '10px',
        cursor: disabled ? 'default' : 'pointer',
        textAlign: 'left',
        transition: 'background-color 0.1s ease',
        userSelect: 'none',
        boxSizing: 'border-box',
      }}
      onMouseEnter={(e) => {
        if (!disabled) {
          e.currentTarget.style.backgroundColor = danger
            ? 'rgba(255, 89, 90, 0.14)'
            : 'var(--tg-menu-item-hover, rgba(255, 255, 255, 0.09))';
        }
      }}
      onMouseLeave={(e) => {
        e.currentTarget.style.backgroundColor = 'transparent';
      }}
    >
      <span style={{ display: 'flex', alignItems: 'center', gap: '12px', minWidth: 0 }}>
        {icon && (
          <span style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', width: '18px', height: '18px', flexShrink: 0 }}>
            {icon}
          </span>
        )}
        <span className="whitespace-nowrap">{label}</span>
      </span>
      {shortcut && (
        <span
          className="whitespace-nowrap"
          style={{
            fontSize: '11.5px',
            fontWeight: 400,
            color: 'var(--text-dim, rgba(255, 255, 255, 0.42))',
            marginLeft: '10px',
            flexShrink: 0,
          }}
        >
          {shortcut}
        </span>
      )}
    </button>
  );

  const Separator = () => (
    <div
      style={{
        height: '1px',
        backgroundColor: 'rgba(255, 255, 255, 0.08)',
        margin: '4px 10px',
      }}
    />
  );

  return createPortal(
    <>
      <div
        ref={menuRef}
        className="orbita-context-menu select-none"
        onMouseDown={(e) => {
          e.preventDefault();
          e.stopPropagation();
        }}
        onContextMenu={(e) => {
          e.preventDefault();
          e.stopPropagation();
        }}
        style={{
          ...surfaceStyle,
          left: `${menuPos.left}px`,
          top: `${menuPos.top}px`,
          zIndex: 99998,
          minWidth: '228px',
        }}
      >
        <MenuItem
          label={t('inputContextMenu.undo')}
          shortcut="Ctrl+Z"
          icon={<WebAUndoIcon size={18} />}
          onClick={onUndo}
          disabled={!canUndo}
        />
        <MenuItem
          label={t('inputContextMenu.redo')}
          shortcut="Ctrl+Shift+Z"
          icon={<WebARedoIcon size={18} />}
          onClick={onRedo}
          disabled={!canRedo}
        />

        <Separator />

        <MenuItem
          label={t('inputContextMenu.cut')}
          shortcut="Ctrl+X"
          icon={<Scissors size={16} />}
          onClick={onCut}
          disabled={!hasSelection}
        />
        <MenuItem
          label={t('inputContextMenu.copy')}
          shortcut="Ctrl+C"
          icon={<WebACopyIcon size={18} />}
          onClick={onCopy}
          disabled={!hasSelection}
        />
        <MenuItem
          label={t('inputContextMenu.paste')}
          shortcut="Ctrl+V"
          icon={<WebAPasteIcon size={18} />}
          onClick={onPaste}
        />
        <MenuItem
          label={t('inputContextMenu.delete')}
          icon={<WebADeleteIcon size={18} />}
          onClick={onDelete}
          disabled={!hasSelection}
          danger
        />

        <Separator />

        <div
          ref={formattingItemRef}
          style={{ width: '100%' }}
          onMouseEnter={openSubMenu}
          onMouseLeave={scheduleCloseSubMenu}
        >
          <button
            type="button"
            tabIndex={-1}
            onMouseDown={(e) => {
              e.preventDefault();
              e.stopPropagation();
            }}
            onClick={(e) => {
              e.preventDefault();
              e.stopPropagation();
              clearCloseSubTimer();
              setIsFormattingOpen((prev) => !prev);
            }}
            style={{
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'space-between',
              width: 'calc(100% - 8px)',
              height: '32px',
              padding: '4px 12px',
              margin: '0 4px',
              fontSize: '13.5px',
              lineHeight: '14px',
              fontWeight: 500,
              color: 'var(--text-main, #f1f5f9)',
              backgroundColor: isFormattingOpen ? 'var(--tg-menu-item-hover, rgba(255, 255, 255, 0.09))' : 'transparent',
              border: 'none',
              borderRadius: '10px',
              cursor: 'pointer',
              userSelect: 'none',
              transition: 'background-color 0.1s ease',
              boxSizing: 'border-box',
            }}
          >
            <span style={{ display: 'flex', alignItems: 'center', gap: '12px' }}>
              <span style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', width: '18px', height: '18px', flexShrink: 0 }}>
                <WebATextFormatIcon size={18} />
              </span>
              <span className="whitespace-nowrap">{t('inputContextMenu.formatting')}</span>
            </span>
            <WebANextIcon size={16} style={{ color: 'var(--text-dim, rgba(255,255,255,0.45))', flexShrink: 0 }} />
          </button>
        </div>

        <Separator />

        <MenuItem
          label={t('inputContextMenu.select_all')}
          shortcut="Ctrl+A"
          icon={<WebASelectIcon size={18} />}
          onClick={onSelectAll}
          disabled={isEditorEmpty}
        />
      </div>

      {isFormattingOpen && (
        <div
          ref={subMenuRef}
          className="orbita-context-menu select-none"
          onMouseEnter={openSubMenu}
          onMouseLeave={scheduleCloseSubMenu}
          onMouseDown={(e) => {
            e.preventDefault();
            e.stopPropagation();
          }}
          onContextMenu={(e) => {
            e.preventDefault();
            e.stopPropagation();
          }}
          style={{
            ...surfaceStyle,
            left: `${subMenuPos.left}px`,
            top: `${subMenuPos.top}px`,
            zIndex: 99999,
            minWidth: '264px',
          }}
        >
          <MenuItem
            label={t('inputContextMenu.bold')}
            shortcut="Ctrl+B"
            icon={<WebABoldIcon size={18} />}
            onClick={() => onFormat('bold')}
            keepOpen={true}
          />
          <MenuItem
            label={t('inputContextMenu.italic')}
            shortcut="Ctrl+I"
            icon={<WebAItalicIcon size={18} />}
            onClick={() => onFormat('italic')}
            keepOpen={true}
          />
          <MenuItem
            label={t('inputContextMenu.underline')}
            shortcut="Ctrl+U"
            icon={<WebAUnderlineIcon size={18} />}
            onClick={() => onFormat('underline')}
            keepOpen={true}
          />
          <MenuItem
            label={t('inputContextMenu.strikethrough')}
            shortcut="Ctrl+Shift+X"
            icon={<WebAStrikethroughIcon size={18} />}
            onClick={() => onFormat('strikethrough')}
            keepOpen={true}
          />
          <MenuItem
            label={t('inputContextMenu.monospace')}
            shortcut="Ctrl+Shift+M"
            icon={<WebACodeIcon size={18} />}
            onClick={() => onFormat('monospace')}
            keepOpen={true}
          />
          <MenuItem
            label={t('inputContextMenu.spoiler')}
            shortcut="Ctrl+Shift+P"
            icon={<WebASpoilerIcon size={18} />}
            onClick={() => onFormat('spoiler')}
            keepOpen={true}
          />
          <MenuItem
            label={t('inputContextMenu.quote')}
            shortcut="Ctrl+Shift+."
            icon={<WebAQuoteIcon size={18} />}
            onClick={() => onFormat('quote')}
            keepOpen={true}
          />

          <Separator />

          <MenuItem
            label={t('inputContextMenu.add_link')}
            shortcut="Ctrl+K"
            icon={<WebALinkIcon size={18} />}
            onClick={() => onFormat('link')}
          />
          <MenuItem
            label={t('inputContextMenu.date')}
            icon={<WebACalendarIcon size={18} />}
            onClick={() => onFormat('date')}
            keepOpen={true}
          />

          <Separator />

          <MenuItem
            label={t('inputContextMenu.clear_formatting')}
            shortcut="Ctrl+Shift+N"
            icon={<WebAEraserIcon size={18} />}
            onClick={() => onFormat('clear')}
            keepOpen={true}
          />
        </div>
      )}
    </>,
    document.body
  );
};
