import React, { useEffect, useMemo, useState } from 'react';
import { createPortal } from 'react-dom';
import { useTranslation } from 'react-i18next';
import { Search, X } from 'lucide-react';
import { FONT_MAP, resolveFontFamilyCss, useChatStore } from '../../store/useChatStore';
import { sqliteStorage } from '../../services/sqliteStorage';

interface FontFamilyModalProps {
  isOpen: boolean;
  currentFont: string;
  portalContainer?: HTMLElement | null;
  onClose: () => void;
  onSave: (fontName: string) => void;
}

let cachedModalFonts: string[] | null = null;

export const FontFamilyModal: React.FC<FontFamilyModalProps> = ({
  isOpen,
  currentFont,
  portalContainer,
  onClose,
  onSave,
}) => {
  const { t } = useTranslation();
  const bubbleRadius = useChatStore((s) => s.bubbleRadius);
  const [draftFont, setDraftFont] = useState<string>(currentFont || 'default');
  const [searchQuery, setSearchQuery] = useState('');
  const [systemFonts, setSystemFonts] = useState<string[]>(() => cachedModalFonts || []);

  useEffect(() => {
    if (!isOpen) return;
    setDraftFont(currentFont || 'default');
    setSearchQuery('');
  }, [isOpen, currentFont]);

  useEffect(() => {
    if (!isOpen || !draftFont || draftFont === 'default' || draftFont === 'system') return;
    if (typeof document !== 'undefined' && document.fonts) {
      document.fonts.load(`14px "${draftFont}"`, 'Orbita 123 abc абв ABC АБВ').catch(() => {});
      document.fonts.load(`600 14px "${draftFont}"`, 'Orbita 123 abc абв ABC АБВ').catch(() => {});
    }
  }, [isOpen, draftFont]);

  useEffect(() => {
    if (!isOpen) return;
    if (cachedModalFonts && cachedModalFonts.length > 0) {
      setSystemFonts(cachedModalFonts);
      return;
    }
    let cancelled = false;
    const loadFonts = async () => {
      const merged = new Set<string>(
        Object.keys(FONT_MAP).filter((key) => key !== 'default' && key !== 'system')
      );
      try {
        const electronFonts = await window.orbita?.getSystemFonts?.();
        if (Array.isArray(electronFonts)) {
          for (const name of electronFonts) {
            if (typeof name === 'string' && name.trim()) {
              merged.add(name.trim());
            }
          }
        }
      } catch {}
      if (merged.size <= 35 && typeof (window as any).queryLocalFonts === 'function') {
        try {
          const localFonts = await (window as any).queryLocalFonts();
          if (Array.isArray(localFonts)) {
            for (const f of localFonts) {
              if (f?.family) merged.add(String(f.family).trim());
            }
          }
        } catch {}
      }
      const sorted = Array.from(merged).sort((a, b) =>
        a.localeCompare(b, undefined, { sensitivity: 'base' })
      );
      cachedModalFonts = sorted;
      if (!cancelled) {
        setSystemFonts(sorted);
      }
    };
    loadFonts();
    return () => {
      cancelled = true;
    };
  }, [isOpen]);

  useEffect(() => {
    if (!isOpen) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.stopPropagation();
        onClose();
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [isOpen, onClose]);

  const items = useMemo(() => {
    const baseItems = [
      { value: 'default', label: t('settings.font_default', 'По умолчанию') },
      { value: 'system', label: t('settings.font_system', 'Системный шрифт') },
      ...systemFonts.map((name) => ({ value: name, label: name })),
    ];
    const q = searchQuery.trim().toLowerCase();
    if (!q) return baseItems;
    return baseItems.filter(
      (item) => item.label.toLowerCase().includes(q) || item.value.toLowerCase().includes(q)
    );
  }, [systemFonts, searchQuery, t]);

  const handleConfirm = async () => {
    const target = draftFont || 'default';
    const fontVal = resolveFontFamilyCss(target);
    try {
      localStorage.setItem('orbita_font_family', target);
      const root = document.documentElement;
      root.style.setProperty('--main-font', fontVal);
      root.style.fontFamily = fontVal;
      document.body.style.fontFamily = fontVal;
    } catch {}
    try {
      if (typeof window !== 'undefined' && (window as any).orbita?.setFontForElectron) {
        (window as any).orbita.setFontForElectron(target);
      }
    } catch {}
    try {
      await sqliteStorage.set('orbita_font_family', target);
    } catch {}
    onSave(target);
    onClose();
  };

  if (!isOpen) return null;

  const previewFontCss = resolveFontFamilyCss(draftFont);
  const modalTitle = t('settings.choose_font_family', 'Выберите семейство шрифтов');
  const resolvedPortal = portalContainer || (typeof document !== 'undefined' ? document.body : null);
  const isScopedToSettings = Boolean(portalContainer);

  const modalNode = (
    <div
      role="dialog"
      aria-modal="true"
      aria-label={modalTitle}
      onClick={onClose}
      style={{
        position: isScopedToSettings ? 'absolute' : 'fixed',
        inset: 0,
        zIndex: isScopedToSettings ? 60 : 9999,
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
        backgroundColor: 'rgba(0, 0, 0, 0.52)',
        padding: 12,
      }}
    >
      <div
        onClick={(e) => e.stopPropagation()}
        style={{
          width: isScopedToSettings ? 'min(340px, 100%)' : 'min(348px, 92vw)',
          maxHeight: isScopedToSettings ? 'calc(100% - 16px)' : 'min(620px, 86vh)',
          backgroundColor: 'var(--bg-secondary, #1b1726)',
          color: 'var(--text-primary, #ffffff)',
          borderRadius: 14,
          boxShadow: '0 20px 52px rgba(0, 0, 0, 0.6)',
          display: 'flex',
          flexDirection: 'column',
          overflow: 'hidden',
        }}
      >
        <div style={{ padding: '16px 20px 10px' }}>
          <div
            style={{
              fontSize: 16.5,
              fontWeight: 600,
              color: 'var(--text-primary, #ffffff)',
              whiteSpace: 'nowrap',
              overflow: 'hidden',
              textOverflow: 'ellipsis',
            }}
          >
            {modalTitle}
          </div>
        </div>

        <div style={{ padding: '2px 18px 10px' }}>
          <div
            style={{
              backgroundColor: 'var(--bg-primary, #100e17)',
              borderRadius: 12,
              padding: '12px 12px',
            }}
          >
            <div
              data-bubble="true"
              className="w-full relative flex flex-col font-picker-item"
              style={{
                ['--item-font' as any]: previewFontCss,
                fontFamily: previewFontCss,
                padding: '6.5px 12px 6.5px 11px',
                borderRadius: `${bubbleRadius ?? 16}px`,
                boxSizing: 'border-box',
                background: 'var(--chat-bubble-incoming-bg, var(--surface-container, #252330))',
                color: 'var(--chat-bubble-incoming-text, var(--text-main))',
                fontSize: '14px',
              }}
            >
            <div className="flex flex-col min-w-0 mb-1" style={{ gap: '4px' }}>
              <div
                className="flex w-full items-start gap-2"
                style={{
                  padding: '5px 10px',
                  backgroundColor: 'color-mix(in srgb, var(--accent-color) 12%, transparent)',
                  borderRadius: '0 6px 6px 0',
                  borderLeft: '3px solid var(--accent-text, var(--accent-color))',
                }}
              >
                <div className="flex-1 min-w-0">
                  <p
                    className="truncate font-semibold font-picker-item"
                    style={{
                      ['--item-font' as any]: previewFontCss,
                      fontFamily: previewFontCss,
                      color: 'var(--accent-text, var(--accent-color))',
                      fontSize: '12.5px',
                      lineHeight: '1.2',
                      margin: 0,
                    }}
                  >
                    {t('settings.font_preview_author', 'Боб Харрис')}
                  </p>
                  <p
                    className="truncate font-picker-item"
                    style={{
                      ['--item-font' as any]: previewFontCss,
                      fontFamily: previewFontCss,
                      color: 'var(--chat-bubble-incoming-text, var(--text-main))',
                      fontSize: '13px',
                      lineHeight: '1.35',
                      marginTop: '2px',
                      marginBottom: 0,
                    }}
                  >
                    {t('settings.font_preview_quote', 'Это же очевидно!')}
                  </p>
                </div>
              </div>
            </div>

            <div
              className="font-picker-item"
              style={{
                ['--item-font' as any]: previewFontCss,
                fontFamily: previewFontCss,
                fontSize: '14px',
                lineHeight: '1.38',
                color: 'var(--chat-bubble-incoming-text, var(--text-main))',
              }}
            >
              {t('settings.font_preview_text', 'Чем ворон похож на письменный стол?')}
            </div>
          </div>
          </div>
        </div>

        <div
          style={{
            display: 'flex',
            alignItems: 'center',
            gap: 10,
            padding: '8px 20px',
          }}
        >
          <Search
            size={16}
            style={{ color: 'var(--text-secondary, rgba(255, 255, 255, 0.5))', flexShrink: 0 }}
          />
          <input
            type="text"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder={t('common.search', 'Поиск')}
            aria-label={t('common.search', 'Поиск')}
            autoFocus
            style={{
              flex: 1,
              background: 'transparent',
              border: 'none',
              outline: 'none',
              color: 'var(--text-primary, #ffffff)',
              fontSize: 14,
              padding: 0,
            }}
          />
          {searchQuery && (
            <button
              type="button"
              onClick={() => setSearchQuery('')}
              aria-label={t('common.clear', 'Очистить')}
              style={{
                background: 'transparent',
                border: 'none',
                padding: 2,
                cursor: 'pointer',
                color: 'var(--text-secondary, rgba(255, 255, 255, 0.5))',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
              }}
            >
              <X size={15} />
            </button>
          )}
        </div>

        <div
          role="radiogroup"
          aria-label={modalTitle}
          style={{
            flex: 1,
            overflowY: 'auto',
            padding: '4px 0',
            minHeight: 160,
            maxHeight: 300,
          }}
        >
          {items.length === 0 ? (
            <div
              style={{
                padding: '28px 20px',
                textAlign: 'center',
                fontSize: 13.5,
                color: 'var(--text-secondary, rgba(255, 255, 255, 0.5))',
              }}
            >
              {t('common.nothing_found', 'Ничего не найдено')}
            </div>
          ) : (
            items.map((item) => {
              const isSelected = draftFont === item.value;
              const itemFontCss = resolveFontFamilyCss(item.value);
              return (
                <button
                  key={item.value}
                  type="button"
                  role="radio"
                  aria-checked={isSelected}
                  aria-label={item.label}
                  onClick={() => setDraftFont(item.value)}
                  style={{
                    width: '100%',
                    display: 'flex',
                    alignItems: 'center',
                    gap: 14,
                    padding: '8.5px 20px',
                    background: 'transparent',
                    border: 'none',
                    cursor: 'pointer',
                    textAlign: 'left',
                    contain: 'layout style',
                  }}
                >
                  <span
                    style={{
                      width: 19,
                      height: 19,
                      borderRadius: '50%',
                      border: `2px solid ${
                        isSelected
                          ? 'var(--accent-color, #8774E1)'
                          : 'var(--text-secondary, rgba(255, 255, 255, 0.45))'
                      }`,
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'center',
                      flexShrink: 0,
                      transition: 'border-color 0.15s ease',
                    }}
                  >
                    {isSelected && (
                      <span
                        style={{
                          width: 9.5,
                          height: 9.5,
                          borderRadius: '50%',
                          backgroundColor: 'var(--accent-color, #8774E1)',
                        }}
                      />
                    )}
                  </span>
                  <span
                    className="font-picker-item"
                    style={{
                      ['--item-font' as any]: itemFontCss,
                      fontFamily: itemFontCss,
                      fontSize: 14.5,
                      fontWeight: isSelected ? 700 : 400,
                      color: 'var(--text-primary, #ffffff)',
                      whiteSpace: 'nowrap',
                      overflow: 'hidden',
                      textOverflow: 'ellipsis',
                      lineHeight: 1.35,
                    }}
                  >
                    {item.label}
                  </span>
                </button>
              );
            })
          )}
        </div>

        <div
          style={{
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'flex-end',
            gap: 6,
            padding: '10px 14px 12px',
          }}
        >
          <button
            type="button"
            onClick={onClose}
            aria-label={t('common.cancel', 'Отмена')}
            style={{
              background: 'transparent',
              border: 'none',
              borderRadius: 8,
              padding: '8px 14px',
              fontSize: 14,
              fontWeight: 600,
              color: 'var(--accent-text, var(--accent-color, #8774E1))',
              cursor: 'pointer',
            }}
          >
            {t('common.cancel', 'Отмена')}
          </button>
          <button
            type="button"
            onClick={handleConfirm}
            aria-label={t('common.save', 'Сохранить')}
            style={{
              background: 'transparent',
              border: 'none',
              borderRadius: 8,
              padding: '8px 14px',
              fontSize: 14,
              fontWeight: 600,
              color: 'var(--accent-text, var(--accent-color, #8774E1))',
              cursor: 'pointer',
            }}
          >
            {t('common.save', 'Сохранить')}
          </button>
        </div>
      </div>
    </div>
  );

  return resolvedPortal ? createPortal(modalNode, resolvedPortal) : modalNode;
};
