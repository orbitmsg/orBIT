import React, { useEffect, useMemo, useState } from 'react';
import { createPortal } from 'react-dom';
import { useTranslation } from 'react-i18next';
import { Search, X } from 'lucide-react';
import { FONT_MAP, resolveFontFamilyCss } from '../../store/useChatStore';
import { sqliteStorage } from '../../services/sqliteStorage';

interface FontFamilyModalProps {
  isOpen: boolean;
  currentFont: string;
  onClose: () => void;
  onSave: (fontName: string) => void;
}

let cachedModalFonts: string[] | null = null;

export const FontFamilyModal: React.FC<FontFamilyModalProps> = ({
  isOpen,
  currentFont,
  onClose,
  onSave,
}) => {
  const { t } = useTranslation();
  const [draftFont, setDraftFont] = useState<string>(currentFont || 'default');
  const [searchQuery, setSearchQuery] = useState('');
  const [systemFonts, setSystemFonts] = useState<string[]>(() => cachedModalFonts || []);

  useEffect(() => {
    if (!isOpen) return;
    setDraftFont(currentFont || 'default');
    setSearchQuery('');
  }, [isOpen, currentFont]);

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

  return createPortal(
    <div
      role="dialog"
      aria-modal="true"
      aria-label={modalTitle}
      onClick={onClose}
      style={{
        position: 'fixed',
        inset: 0,
        zIndex: 9999,
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
        backgroundColor: 'rgba(0, 0, 0, 0.56)',
        backdropFilter: 'blur(2px)',
        padding: 16,
      }}
    >
      <div
        onClick={(e) => e.stopPropagation()}
        style={{
          width: 'min(348px, 92vw)',
          maxHeight: 'min(620px, 86vh)',
          backgroundColor: 'var(--bg-secondary, #1b1726)',
          color: 'var(--text-primary, #ffffff)',
          borderRadius: 12,
          border: '1px solid var(--border-color, rgba(255, 255, 255, 0.08))',
          boxShadow: '0 20px 52px rgba(0, 0, 0, 0.6)',
          display: 'flex',
          flexDirection: 'column',
          overflow: 'hidden',
        }}
      >
        <div style={{ padding: '18px 22px 12px' }}>
          <div
            style={{
              fontSize: 17,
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

        <div style={{ padding: '4px 22px 16px' }}>
          <div style={{ position: 'relative', display: 'flex', alignItems: 'flex-end' }}>
            <svg
              width="10"
              height="16"
              viewBox="0 0 10 16"
              style={{
                position: 'absolute',
                left: -7,
                bottom: 0,
                color: 'var(--bubble-in-bg, rgba(255, 255, 255, 0.08))',
                pointerEvents: 'none',
              }}
            >
              <path d="M10 0v16H0c5-1 8.5-5.5 10-16z" fill="currentColor" />
            </svg>
            <div
              style={{
                width: '100%',
                backgroundColor: 'var(--bubble-in-bg, rgba(255, 255, 255, 0.08))',
                borderRadius: '12px 12px 12px 2px',
                padding: '9px 12px 10px',
                fontFamily: previewFontCss,
              }}
            >
              <div
                style={{
                  backgroundColor: 'color-mix(in srgb, var(--accent-color, #8774E1) 18%, transparent)',
                  borderLeft: '3px solid var(--accent-color, #8774E1)',
                  borderRadius: 6,
                  padding: '5px 9px',
                  marginBottom: 7,
                }}
              >
                <div
                  style={{
                    fontSize: 13,
                    fontWeight: 600,
                    color: 'var(--accent-text, var(--accent-color, #a799f0))',
                    lineHeight: 1.3,
                  }}
                >
                  {t('settings.font_preview_author', 'Боб Харрис')}
                </div>
                <div
                  style={{
                    fontSize: 13,
                    fontWeight: 400,
                    color: 'var(--text-primary, #ffffff)',
                    lineHeight: 1.35,
                  }}
                >
                  {t('settings.font_preview_quote', 'Это же очевидно!')}
                </div>
              </div>
              <div
                style={{
                  fontSize: 14,
                  fontWeight: 400,
                  color: 'var(--text-primary, #ffffff)',
                  lineHeight: 1.35,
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
            gap: 12,
            padding: '10px 22px',
            borderTop: '1px solid var(--border-color, rgba(255, 255, 255, 0.08))',
            borderBottom: '1px solid var(--border-color, rgba(255, 255, 255, 0.08))',
          }}
        >
          <Search
            size={17}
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
            padding: '6px 0',
            minHeight: 180,
            maxHeight: 310,
          }}
        >
          {items.length === 0 ? (
            <div
              style={{
                padding: '28px 22px',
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
                    gap: 16,
                    padding: '9px 22px',
                    background: 'transparent',
                    border: 'none',
                    cursor: 'pointer',
                    textAlign: 'left',
                    contain: 'layout style',
                  }}
                >
                  <span
                    style={{
                      width: 20,
                      height: 20,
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
                          width: 10,
                          height: 10,
                          borderRadius: '50%',
                          backgroundColor: 'var(--accent-color, #8774E1)',
                        }}
                      />
                    )}
                  </span>
                  <span
                    style={{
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
            padding: '10px 16px 14px',
            borderTop: '1px solid var(--border-color, rgba(255, 255, 255, 0.06))',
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
    </div>,
    document.body
  );
};
