import React, { useState, useRef, useEffect, useCallback, useMemo, memo } from 'react';
import { useTranslation } from 'react-i18next';
import { Check, ChevronRight, Contrast, Image as ImageIcon, Palette, ToggleRight, Type, X, Zap } from 'lucide-react';
import { AnimatedEmoji } from '../chat/AnimatedEmoji';
import { emojiSyncManager } from '../../services/emojiSyncManager';
import { useHorizontalScroll } from '../../utils/horizontalScroll';
import { useShallow } from 'zustand/react/shallow';
import { useChatStore } from '../../store/useChatStore';
import {
  CHAT_COLOR_PRESETS,
  DEFAULT_CHAT_COLOR,
  resolveTgBaseTheme,
  type ThemeId,
} from '../../theme';
import {
  TG_CHAT_THEMES,
  getAccentPresetsForBase,
} from '../../themes/tgWebKPresets';
import { MD3, Block, SectionHeader, M3Switch } from './SettingsShared';
import { MessageStatus } from '../MessageStatus';
import { ChatBubblePreview } from './tabs/LanguageFontTabs';
import { FontFamilyModal } from './FontFamilyModal';

export const SignalThemePicker: React.FC<{
  activeTheme?: ThemeId;
  onThemeChange?: (id: ThemeId) => void;
}> = ({ activeTheme = 'system', onThemeChange }) => {
  const { t } = useTranslation();

  const themeOptions: { id: ThemeId; label: string; icon: React.ReactNode }[] = [
    {
      id: 'dark',
      label: t('settings.theme_night', 'Ночная'),
      icon: (
        <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
          <path d="M12 3a6 6 0 0 0 9 9 9 9 0 1 1-9-9Z" />
        </svg>
      ),
    },
    {
      id: 'light',
      label: t('settings.theme_day', 'Дневная'),
      icon: (
        <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
          <circle cx="12" cy="12" r="4" />
          <path d="M12 2v2" />
          <path d="M12 20v2" />
          <path d="m4.93 4.93 1.41 1.41" />
          <path d="m17.66 17.66 1.41 1.41" />
          <path d="M2 12h2" />
          <path d="M20 12h2" />
          <path d="m6.34 17.66-1.41 1.41" />
          <path d="m19.07 4.93-1.41 1.41" />
        </svg>
      ),
    },
    {
      id: 'system',
      label: t('settings.theme_system', 'Системная'),
      icon: (
        <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
          <rect width="20" height="14" x="2" y="3" rx="2" />
          <line x1="8" x2="16" y1="21" y2="21" />
          <line x1="12" x2="12" y1="17" y2="21" />
        </svg>
      ),
    },
  ];

  return (
    <div
      style={{
        display: 'grid',
        gridTemplateColumns: 'repeat(3, 1fr)',
        gap: 10,
        padding: '4px 20px 14px',
        userSelect: 'none',
      }}
    >
      {themeOptions.map((opt) => {
        const isActive = activeTheme === opt.id;
        return (
          <button
            key={opt.id}
            onClick={() => onThemeChange?.(opt.id)}
            aria-label={opt.label}
            style={{
              all: 'unset',
              cursor: 'pointer',
              display: 'flex',
              flexDirection: 'column',
              alignItems: 'center',
              justifyContent: 'center',
              gap: 8,
              padding: '14px 8px',
              borderRadius: 14,
              backgroundColor: isActive
                ? 'color-mix(in srgb, var(--accent-color, #2c6bed) 14%, var(--surface-container, #262626))'
                : 'var(--surface-container, #262626)',
              border: isActive
                ? '2px solid var(--accent-color, #2c6bed)'
                : '2px solid var(--border-color, transparent)',
              color: isActive ? 'var(--accent-text, var(--accent-color, #2c6bed))' : 'var(--text-main)',
              transition: 'all 0.18s ease',
              boxSizing: 'border-box',
            }}
          >
            <div style={{ opacity: isActive ? 1 : 0.8 }}>{opt.icon}</div>
            <span style={{ fontSize: 13, fontWeight: isActive ? 600 : 500 }}>{opt.label}</span>
          </button>
        );
      })}
    </div>
  );
};

export const SignalChatColorPicker: React.FC = () => {
  const { t } = useTranslation();
  const chatColor = useChatStore((s) => s.chatColor);
  const bubbleRadius = useChatStore((s) => s.bubbleRadius);
  const setChatColor = useChatStore((s) => s.setChatColor);
  const resetChatColor = useChatStore((s) => s.resetChatColor);
  const colorInputRef = useRef<HTMLInputElement>(null);

  const handleCustomColorClick = () => {
    colorInputRef.current?.click();
  };

  const handleColorInputChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const val = e.target.value;
    if (val) {
      setChatColor(val);
    }
  };

  const isCustomActive = !CHAT_COLOR_PRESETS.some((p) => p.value === chatColor);

  return (
    <div
      style={{
        margin: '0 10px 16px',
        width: 'calc(100% - 20px)',
        backgroundColor: 'var(--surface-container, #262626)',
        borderRadius: 16,
        padding: '16px',
        display: 'flex',
        flexDirection: 'column',
        gap: 16,
        boxSizing: 'border-box',
      }}
    >
      <div
        style={{
          display: 'flex',
          flexDirection: 'column',
          gap: 10,
          padding: '14px 12px',
          backgroundColor: 'var(--bg-primary, #121212)',
          borderRadius: 12,
          border: '1px solid var(--border-color)',
        }}
      >
        <div
          className="relative flex flex-col"
          style={{
            alignSelf: 'flex-start',
            maxWidth: 'min(460px, 88%)',
            width: 'fit-content',
            minWidth: '50px',
            padding: '6.5px 12px 6.5px 11px',
            borderRadius: `var(--bubble-radius, ${bubbleRadius}px)`,
            background: 'var(--chat-bubble-incoming-bg, var(--surface-container, #282828))',
            color: 'var(--chat-bubble-incoming-text, var(--text-main))',
            fontSize: 'calc(12px * var(--text-scale, 1))',
          }}
        >
          <div
            className="select-text select-text-incoming"
            style={{
              fontSize: 'inherit',
              lineHeight: 1.3,
              wordBreak: 'break-word',
              whiteSpace: 'pre-wrap',
              width: '100%',
              position: 'relative',
            }}
          >
            <span>
              {t('settings.chat_color_preview_incoming')}{' '}
              <span className="emoji-font" style={{ fontFamily: "'Apple Color Emoji', 'Segoe UI Emoji', sans-serif" }}>
                👋
              </span>
            </span>
            <span
              aria-hidden
              className="flex-shrink-0"
              style={{
                float: 'right',
                marginLeft: '10px',
                marginRight: '-6px',
                marginBottom: '-4.5px',
                marginTop: '6px',
                display: 'inline-flex',
                alignItems: 'center',
                lineHeight: 1,
                whiteSpace: 'nowrap',
              }}
            >
              <span
                className="tabular-nums select-none"
                style={{
                  color: 'var(--text-dim)',
                  fontSize: 'calc(11px * var(--text-scale, 1))',
                  display: 'inline-flex',
                  alignItems: 'center',
                  lineHeight: 1,
                }}
              >
                20:19
              </span>
            </span>
            <div style={{ clear: 'both' }} />
          </div>
        </div>

        <div
          className="relative flex flex-col"
          style={{
            alignSelf: 'flex-end',
            maxWidth: 'min(460px, 88%)',
            width: 'fit-content',
            minWidth: '50px',
            padding: '6.5px 12px 6.5px 11px',
            borderRadius: `var(--bubble-radius, ${bubbleRadius}px)`,
            background: chatColor || DEFAULT_CHAT_COLOR,
            color: 'var(--bubble-own-text, #ffffff)',
            fontSize: 'calc(12px * var(--text-scale, 1))',
          }}
        >
          <div
            className="select-text select-text-own"
            style={{
              fontSize: 'inherit',
              lineHeight: 1.3,
              wordBreak: 'break-word',
              whiteSpace: 'pre-wrap',
              width: '100%',
              position: 'relative',
            }}
          >
            <span>
              {t('settings.chat_color_preview_outgoing')}{' '}
              <span className="emoji-font" style={{ fontFamily: "'Apple Color Emoji', 'Segoe UI Emoji', sans-serif" }}>
                ✨
              </span>
            </span>
            <span
              aria-hidden
              className="flex-shrink-0"
              style={{
                float: 'right',
                marginLeft: '10px',
                marginRight: '-9px',
                marginBottom: '-4.5px',
                marginTop: '6px',
                display: 'inline-flex',
                alignItems: 'center',
                lineHeight: 1,
                whiteSpace: 'nowrap',
              }}
            >
              <span
                className="tabular-nums select-none"
                style={{
                  color: 'color-mix(in srgb, var(--bubble-own-text, #ffffff) 82%, transparent)',
                  fontSize: 'calc(11px * var(--text-scale, 1))',
                  display: 'inline-flex',
                  alignItems: 'center',
                  lineHeight: 1,
                }}
              >
                20:20
                <span style={{ display: 'inline-flex', width: '26px', minWidth: '26px', flexShrink: 0, justifyContent: 'flex-end' }}>
                  <MessageStatus status="read" isOwn={true} color="var(--bubble-own-text, #ffffff)" />
                </span>
              </span>
            </span>
            <div style={{ clear: 'both' }} />
          </div>
        </div>
      </div>

      <div
        style={{
          display: 'grid',
          gridTemplateColumns: 'repeat(auto-fill, minmax(38px, 1fr))',
          gap: 10,
          justifyItems: 'center',
          alignItems: 'center',
        }}
      >
        {CHAT_COLOR_PRESETS.map((preset) => {
          const isSelected = chatColor === preset.value;
          return (
            <button
              key={preset.id}
              onClick={() => setChatColor(preset.value)}
              aria-label={preset.name}
              style={{
                all: 'unset',
                cursor: 'pointer',
                width: 36,
                height: 36,
                borderRadius: '50%',
                background: preset.value,
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                position: 'relative',
                boxSizing: 'border-box',
                outline: isSelected ? '2.5px solid var(--accent-color, #2c6bed)' : 'none',
                outlineOffset: 3,
                transform: isSelected ? 'scale(1.08)' : 'scale(1)',
                transition: 'transform 0.15s ease, outline 0.15s ease',
              }}
            >
              {isSelected && (
                <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="#ffffff" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round">
                  <polyline points="20 6 9 17 4 12" />
                </svg>
              )}
            </button>
          );
        })}

        <button
          onClick={handleCustomColorClick}
          aria-label={t('settings.custom_color')}
          style={{
            all: 'unset',
            cursor: 'pointer',
            width: 36,
            height: 36,
            borderRadius: '50%',
            backgroundColor: isCustomActive ? chatColor : 'var(--surface-container-strong)',
            color: isCustomActive ? 'var(--bubble-own-text, #ffffff)' : 'var(--text-main)',
            border: '1px solid var(--border-color)',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            outline: isCustomActive ? '2.5px solid var(--accent-color, #2c6bed)' : 'none',
            outlineOffset: 3,
            transform: isCustomActive ? 'scale(1.08)' : 'scale(1)',
            transition: 'transform 0.15s ease, outline 0.15s ease',
            boxSizing: 'border-box',
            boxShadow: '0 2px 6px rgba(0,0,0,0.18)',
          }}
        >
          {isCustomActive ? (
            <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="var(--bubble-own-text, #ffffff)" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round">
              <polyline points="20 6 9 17 4 12" />
            </svg>
          ) : (
            <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round">
              <line x1="12" y1="5" x2="12" y2="19" />
              <line x1="5" y1="12" x2="19" y2="12" />
            </svg>
          )}
          <input
            ref={colorInputRef}
            type="color"
            value={chatColor.startsWith('#') ? chatColor : '#2c6bed'}
            onChange={handleColorInputChange}
            style={{ display: 'none' }}
          />
        </button>
      </div>

      <div style={{ display: 'flex', justifyContent: 'center', paddingTop: 4 }}>
        <button
          onClick={resetChatColor}
          aria-label={t('settings.reset_all_chat_colors')}
          style={{
            all: 'unset',
            cursor: 'pointer',
            fontSize: 13,
            fontWeight: 500,
            color: 'var(--accent-text, var(--accent-color, #2c6bed))',
            padding: '6px 12px',
            borderRadius: 8,
            transition: 'opacity 0.15s ease',
          }}
          onMouseEnter={(e) => (e.currentTarget.style.opacity = '0.75')}
          onMouseLeave={(e) => (e.currentTarget.style.opacity = '1')}
        >
          {t('settings.reset_all_chat_colors')}
        </button>
      </div>
    </div>
  );
};


export const BubbleSlider = ({
  value,
  onChange,
  onChangeCommitted,
  min,
  max,
  step,
  label,
  labelColor,
  valueDisplay,
  formatValue,
  valuePlacement = 'top-right',
  cssVar,
  containerStyle,
  ariaLabel,
}: {
  value: number;
  onChange?: (v: number) => void;
  onChangeCommitted?: (v: number) => void;
  min: number;
  max: number;
  step: number;
  label?: string;
  labelColor?: string;
  valueDisplay?: string;
  formatValue?: (v: number) => string;
  valuePlacement?: 'top-right' | 'right';
  cssVar?: string;
  containerStyle?: React.CSSProperties;
  ariaLabel?: string;
}) => {
  const [localVal, setLocalVal] = useState(value);
  const [isDragging, setIsDragging] = useState(false);
  const isDraggingRef = useRef(false);
  const localValRef = useRef(value);
  const rafRef = useRef<number | null>(null);
  const commitTimeoutRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    if (!isDraggingRef.current) {
      setLocalVal(value);
      localValRef.current = value;
      if (cssVar) {
        document.documentElement.style.setProperty(cssVar, `${value}px`);
      }
    }
  }, [value, cssVar]);

  useEffect(() => {
    return () => {
      if (rafRef.current) cancelAnimationFrame(rafRef.current);
      if (commitTimeoutRef.current) clearTimeout(commitTimeoutRef.current);
    };
  }, []);

  const commit = useCallback((finalVal: number) => {
    if (commitTimeoutRef.current) {
      clearTimeout(commitTimeoutRef.current);
      commitTimeoutRef.current = null;
    }
    const snappedVal = step && step > 0 ? Math.round((finalVal - min) / step) * step + min : finalVal;
    const clampedVal = Math.max(min, Math.min(max, snappedVal));
    setLocalVal(clampedVal);
    localValRef.current = clampedVal;
    if (onChangeCommitted) {
      onChangeCommitted(clampedVal);
    } else if (onChange) {
      onChange(clampedVal);
    }
  }, [min, max, step, onChange, onChangeCommitted]);

  useEffect(() => {
    const handleGlobalPointerUp = () => {
      if (isDraggingRef.current) {
        isDraggingRef.current = false;
        setIsDragging(false);
        commit(localValRef.current);
      }
    };
    window.addEventListener('pointerup', handleGlobalPointerUp);
    window.addEventListener('pointercancel', handleGlobalPointerUp);
    return () => {
      window.removeEventListener('pointerup', handleGlobalPointerUp);
      window.removeEventListener('pointercancel', handleGlobalPointerUp);
    };
  }, [commit]);

  const handleInput = (e: React.ChangeEvent<HTMLInputElement>) => {
    const nextVal = Number(e.target.value);
    setLocalVal(nextVal);
    localValRef.current = nextVal;
    if (cssVar) {
      if (rafRef.current) cancelAnimationFrame(rafRef.current);
      rafRef.current = requestAnimationFrame(() => {
        const rounded = step && step >= 1 ? Math.round(nextVal) : nextVal;
        document.documentElement.style.setProperty(cssVar, `${rounded}px`);
      });
    }
    if (onChange && onChangeCommitted) {
      onChange(nextVal);
    } else if (onChange) {
      if (commitTimeoutRef.current) clearTimeout(commitTimeoutRef.current);
      commitTimeoutRef.current = setTimeout(() => {
        onChange(nextVal);
      }, 150);
    }
  };

  const handlePointerDown = () => {
    isDraggingRef.current = true;
    setIsDragging(true);
  };

  const handlePointerUp = () => {
    if (isDraggingRef.current) {
      isDraggingRef.current = false;
      setIsDragging(false);
      if (rafRef.current) cancelAnimationFrame(rafRef.current);
      commit(localValRef.current);
    }
  };

  const fillPercent = Math.max(0, Math.min(100, ((localVal - min) / (max - min)) * 100));
  const activeVal = step && step > 0 ? Math.round((localVal - min) / step) * step + min : localVal;
  const displayedText = formatValue ? formatValue(activeVal) : (valueDisplay !== undefined ? valueDisplay : `${activeVal}`);

  const trackContent = (
    <div
      style={{
        position: 'relative',
        width: '100%',
        height: 28,
        display: 'flex',
        alignItems: 'center',
      }}
    >
      <div
        style={{
          position: 'relative',
          width: '100%',
          height: 4,
          borderRadius: 2,
          backgroundColor: MD3.outline,
        }}
      >
        <div
          style={{
            position: 'absolute',
            left: 0,
            top: 0,
            bottom: 0,
            width: `${fillPercent}%`,
            borderRadius: 2,
            backgroundColor: 'var(--accent-color, #7c54cc)',
            transition: isDragging ? 'none' : 'width 0.18s cubic-bezier(0.2, 0, 0, 1)',
            willChange: 'width',
          }}
        />
        <div
          style={{
            position: 'absolute',
            left: `${fillPercent}%`,
            top: '50%',
            transform: 'translate(-50%, -50%)',
            width: 14,
            height: 14,
            borderRadius: '50%',
            backgroundColor: 'var(--accent-color, #7c54cc)',
            boxShadow: '0 1px 4px rgba(0, 0, 0, 0.35)',
            transition: isDragging ? 'none' : 'left 0.18s cubic-bezier(0.2, 0, 0, 1)',
            willChange: 'left',
            pointerEvents: 'none',
          }}
        />
      </div>
      <input
        type="range"
        min={min}
        max={max}
        step={step || 1}
        value={localVal}
        onChange={handleInput}
        onPointerDown={handlePointerDown}
        onPointerUp={handlePointerUp}
        onPointerCancel={handlePointerUp}
        onKeyUp={handlePointerUp}
        onBlur={handlePointerUp}
        aria-label={ariaLabel || label || 'slider'}
        style={{
          position: 'absolute',
          left: 0,
          top: 0,
          width: '100%',
          height: '100%',
          opacity: 0,
          margin: 0,
          padding: 0,
          cursor: isDragging ? 'grabbing' : 'pointer',
          zIndex: 2,
        }}
      />
    </div>
  );

  if (valuePlacement === 'right') {
    return (
      <div style={{ padding: '0 20px 14px 20px', userSelect: 'none', ...containerStyle }}>
        {label && (
          <div
            style={{
              fontSize: 13,
              fontWeight: 600,
              color: labelColor || 'var(--accent-text, var(--accent-color, #9b7dd4))',
              marginBottom: 10,
            }}
          >
            {label}
          </div>
        )}
        <div style={{ display: 'flex', alignItems: 'center', gap: 14 }}>
          <div style={{ flex: 1 }}>{trackContent}</div>
          <span
            style={{
              fontSize: 13,
              fontWeight: 600,
              color: labelColor || 'var(--accent-text, var(--accent-color, #9b7dd4))',
              minWidth: 40,
              textAlign: 'right',
            }}
          >
            {displayedText}
          </span>
        </div>
      </div>
    );
  }

  return (
    <div style={{ padding: '0 20px', marginTop: 8, userSelect: 'none', ...containerStyle }}>
      {(label || (displayedText && valueDisplay !== undefined) || (displayedText && formatValue)) && (
        <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: 6 }}>
          {label && <span style={{ fontSize: 12, color: labelColor || MD3.onSurfaceVar }}>{label}</span>}
          {displayedText && (
            <span style={{ fontSize: 12, fontWeight: 600, color: MD3.onSurface }}>{displayedText}</span>
          )}
        </div>
      )}
      {trackContent}
    </div>
  );
};

export const BubbleRadiusControl = () => {
  const bubbleRadius = useChatStore((s) => s.bubbleRadius);
  const setBubbleRadius = useChatStore((s) => s.setBubbleRadius);
  return (
    <BubbleSlider
      value={bubbleRadius}
      onChangeCommitted={setBubbleRadius}
      min={4}
      max={16}
      step={1}
      cssVar="--bubble-radius"
    />
  );
};

export interface ChatSettingsTabProps {
  fontOptions?: { value: string; label: string }[];
  onOpenBackground?: () => void;
  onOpenEnergy?: () => void;
}

const RadioCircle: React.FC<{ checked: boolean }> = ({ checked }) => (
  <span
    aria-hidden="true"
    style={{
      width: 20,
      height: 20,
      borderRadius: '50%',
      border: `2px solid ${checked ? 'var(--accent-color, #8774E1)' : 'var(--text-dim, #717579)'}`,
      display: 'inline-flex',
      alignItems: 'center',
      justifyContent: 'center',
      flexShrink: 0,
      transition: 'border-color 150ms ease',
    }}
  >
    {checked && (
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
);

const TgOptionRow: React.FC<{
  label: string;
  subtitle?: string;
  icon?: React.ReactNode;
  iconBg?: string;
  right?: React.ReactNode;
  onClick?: () => void;
}> = ({ label, subtitle, icon, iconBg, right, onClick }) => (
  <div
    onClick={onClick}
    role={onClick ? 'button' : undefined}
    tabIndex={onClick ? 0 : undefined}
    onKeyDown={(e) => {
      if (onClick && (e.key === 'Enter' || e.key === ' ')) {
        e.preventDefault();
        onClick();
      }
    }}
    style={{
      display: 'flex',
      alignItems: 'center',
      justifyContent: 'space-between',
      padding: '10px 14px',
      borderRadius: 12,
      margin: onClick ? '2px 6px' : 0,
      cursor: onClick ? 'pointer' : 'default',
      transition: 'background-color 140ms ease',
      userSelect: 'none',
      gap: 14,
      boxSizing: 'border-box',
    }}
    onMouseEnter={(e) => {
      if (onClick) e.currentTarget.style.backgroundColor = 'var(--surface-hover)';
    }}
    onMouseLeave={(e) => {
      if (onClick) e.currentTarget.style.backgroundColor = 'transparent';
    }}
  >
    <div style={{ display: 'flex', alignItems: 'center', gap: 14, flex: 1, minWidth: 0 }}>
      {icon && (
        <div
          style={{
            width: iconBg && iconBg !== 'transparent' ? 30 : 22,
            height: iconBg && iconBg !== 'transparent' ? 30 : 22,
            borderRadius: iconBg && iconBg !== 'transparent' ? 8 : 0,
            backgroundColor: iconBg && iconBg !== 'transparent' ? iconBg : 'transparent',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            flexShrink: 0,
          }}
        >
          {icon}
        </div>
      )}
      <div style={{ flex: 1, minWidth: 0 }}>
        <div style={{ fontSize: 14.5, fontWeight: 500, color: MD3.onSurface, lineHeight: 1.35 }}>
          {label}
        </div>
        {subtitle && (
          <div style={{ fontSize: 12.5, color: MD3.onSurfaceVar, lineHeight: 1.35, marginTop: 2 }}>
            {subtitle}
          </div>
        )}
      </div>
    </div>
    {right}
  </div>
);

const buildPresetTileGradient = (colors?: string[]) => {
  if (!colors || colors.length === 0) return 'var(--bg-primary, #141416)';
  if (colors.length === 1) return colors[0];
  return `linear-gradient(135deg, ${colors.join(', ')})`;
};

export const ChatSettingsTab: React.FC<ChatSettingsTabProps> = memo(({
  onOpenBackground,
  onOpenEnergy,
}) => {
  const { t, i18n } = useTranslation();
  const [isFontModalOpen, setIsFontModalOpen] = useState(false);
  const fontRowRef = useRef<HTMLDivElement>(null);
  const settingsPortalContainer = fontRowRef.current?.closest('[data-settings-root="true"]') as HTMLElement | null;
  const {
    currentTheme,
    setTheme,
    themeTintId,
    chatColor,
    setChatColor,
    resetChatColor,
    tgThemePresetId,
    setTgThemePresetId,
    setChatBackground,
    increaseContrast,
    setIncreaseContrast,
    md3Switches,
    setMd3Switches,
    fontFamily,
    setFontFamily,
    textScale,
    setTextScale,
    bubbleRadius,
    setBubbleRadius,
    appIcon,
    setAppIcon,
    sendOnEnter,
    setSendOnEnter,
    distanceUnit,
    setDistanceUnit,
    timeFormat,
    setTimeFormat,
    chatElementAnimations,
    emojiAutoplayChat,
  } = useChatStore(
    useShallow((s) => ({
      currentTheme: s.currentTheme,
      setTheme: s.setTheme,
      themeTintId: s.themeTintId,
      chatColor: s.chatColor,
      setChatColor: s.setChatColor,
      resetChatColor: s.resetChatColor,
      tgThemePresetId: s.tgThemePresetId,
      setTgThemePresetId: s.setTgThemePresetId,
      setChatBackground: s.setChatBackground,
      increaseContrast: s.increaseContrast,
      setIncreaseContrast: s.setIncreaseContrast,
      md3Switches: s.md3Switches,
      setMd3Switches: s.setMd3Switches,
      fontFamily: s.fontFamily,
      setFontFamily: s.setFontFamily,
      textScale: s.textScale,
      setTextScale: s.setTextScale,
      bubbleRadius: s.bubbleRadius,
      setBubbleRadius: s.setBubbleRadius,
      appIcon: s.appIcon,
      setAppIcon: s.setAppIcon,
      sendOnEnter: s.sendOnEnter,
      setSendOnEnter: s.setSendOnEnter,
      distanceUnit: s.distanceUnit,
      setDistanceUnit: s.setDistanceUnit,
      timeFormat: s.timeFormat,
      setTimeFormat: s.setTimeFormat,
      chatElementAnimations: s.chatElementAnimations,
      emojiAutoplayChat: s.emojiAutoplayChat,
    }))
  );

  const colorInputRef = useRef<HTMLInputElement>(null);
  const themeStripRef = useRef<HTMLDivElement>(null);
  const themeStripScrollHandlers = useHorizontalScroll(themeStripRef, []);
  const resolvedBase = resolveTgBaseTheme(currentTheme);
  const presetVariantKey: 'day' | 'night' =
    resolvedBase === 'day' || resolvedBase === 'light' ? 'day' : 'night';
  const accentPresets = useMemo(() => getAccentPresetsForBase(resolvedBase), [resolvedBase]);
  const isRu = (i18n.language || '').toLowerCase().startsWith('ru');
  const liveTimeNow = useMemo(() => Date.now(), [isRu]);

  const textSizePx = useMemo(
    () => Math.max(12, Math.min(20, Math.round((textScale / 100) * 16))),
    [textScale]
  );

  const handleTextSizeChange = useCallback(
    (px: number) => {
      const nextScale = Math.round((px / 16) * 100);
      setTextScale(nextScale);
    },
    [setTextScale]
  );

  const defaultAccentForBase =
    resolvedBase === 'day'
      ? '#3390ec'
      : resolvedBase === 'light'
      ? '#2D7ED5'
      : resolvedBase === 'tinted'
      ? '#3685FA'
      : '#8774E1';

  const isDefaultAccent =
    !tgThemePresetId &&
    (!chatColor || chatColor.toLowerCase() === defaultAccentForBase.toLowerCase());

  const isCustomColor =
    Boolean(chatColor) &&
    !isDefaultAccent &&
    !accentPresets.some((p) => p.accentColor.toLowerCase() === chatColor.toLowerCase());

  const currentFontLabel = useMemo(() => {
    if (!fontFamily || fontFamily === 'default') {
      return t('settings.font_default', 'По умолчанию');
    }
    if (fontFamily === 'system') {
      return t('settings.font_system', 'Системный шрифт');
    }
    return fontFamily;
  }, [fontFamily, t]);

  const handleCustomColorChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const val = e.target.value;
    if (val) {
      setTgThemePresetId('');
      setChatColor(val);
    }
  };

  const handleSelectAccentPreset = (hex: string) => {
    setTgThemePresetId('');
    setChatColor(hex);
  };

  const handleSelectTgPreset = (presetId: string) => {
    setChatBackground(null);
    setTgThemePresetId(presetId);
    if (presetId) {
      emojiSyncManager.replayAll(`theme-tile-${presetId}`);
    }
  };

  const handleSelectBaseTheme = (nextTheme: ThemeId) => {
    setChatBackground(null);
    setTgThemePresetId('');
    setTheme(nextTheme);
    if (nextTheme === 'day') {
      setChatColor('#3390ec');
    } else if (nextTheme === 'light') {
      setChatColor('#2D7ED5');
    } else if (nextTheme === 'tinted') {
      setChatColor('#3685FA');
    } else if (nextTheme === 'night' || nextTheme === 'dark') {
      setChatColor('#8774E1');
    } else {
      resetChatColor();
    }
  };

  const isPowerSavingReduced = chatElementAnimations === false && !emojiAutoplayChat;

  const themeVariants: { id: ThemeId; label: string }[] = [
    { id: 'day', label: t('settings.theme_day', 'Дневная') },
    { id: 'night', label: t('settings.theme_night', 'Ночная') },
    { id: 'light', label: t('settings.theme_light_variant', 'Светлая') },
    { id: 'tinted', label: t('settings.theme_tinted', 'Оттеночная') },
    { id: 'system', label: t('settings.theme_system_default', 'Системная') },
  ];

  const appIcons = useMemo(
    () => [
      {
        id: 'orbita1' as const,
        name: t('settings.app_icon_main', 'Основная'),
        src: './icons/256x256.png',
      },
      {
        id: 'pride' as const,
        name: t('settings.app_icon_pride', 'Гордость'),
        src: './icons/pride.png',
      },
      {
        id: 'apple' as const,
        name: t('settings.app_icon_apple', 'Яблоко'),
        src: './icons/apple.png',
      },
    ],
    [t]
  );

  const timeExample12 = useMemo(() => {
    try {
      return new Date(liveTimeNow).toLocaleTimeString(isRu ? 'ru-RU' : 'en-US', {
        hour: 'numeric',
        minute: '2-digit',
        hour12: true,
      });
    } catch {
      return '8:20 PM';
    }
  }, [liveTimeNow, isRu]);

  const timeExample24 = useMemo(() => {
    try {
      return new Date(liveTimeNow).toLocaleTimeString(isRu ? 'ru-RU' : 'en-US', {
        hour: '2-digit',
        minute: '2-digit',
        hour12: false,
      });
    } catch {
      return '20:20';
    }
  }, [liveTimeNow, isRu]);

  return (
    <div
      style={{
        display: 'flex',
        flexDirection: 'column',
        gap: 16,
        padding: '0 0 32px',
      }}
    >
      <Block style={{ padding: '12px' }}>
        <ChatBubblePreview
          fontFamily={fontFamily}
          textScale={textScale}
          bubbleRadius={bubbleRadius}
          chatColor={chatColor}
          currentTheme={currentTheme}
          themeTintId={themeTintId}
        />
      </Block>

      <div>
        <SectionHeader title={t('settings.general_settings_section', 'Настройки')} />
        <Block style={{ padding: '12px 0 4px', gap: 2 }}>
          <BubbleSlider
            label={t('settings.message_text_size', 'Размер текста сообщений')}
            value={textSizePx}
            onChange={(px) => {
              const s = Math.round((px / 16) * 100);
              document.documentElement.style.setProperty('--text-scale', String(s / 100));
            }}
            onChangeCommitted={handleTextSizeChange}
            min={12}
            max={20}
            step={1}
            valuePlacement="right"
            formatValue={(v) => `${v}`}
            ariaLabel={t('settings.message_text_size', 'Размер текста сообщений')}
          />

          {onOpenBackground && (
            <TgOptionRow
              icon={<ImageIcon size={20} style={{ color: MD3.onSurface, opacity: 0.78 }} />}
              label={t('settings.chat_background', 'Обои для чатов')}
              onClick={onOpenBackground}
              right={<ChevronRight size={18} color={MD3.onSurfaceVar} />}
            />
          )}

          <TgOptionRow
            icon={<Contrast size={20} style={{ color: MD3.onSurface, opacity: 0.78 }} />}
            label={t('settings.increase_contrast', 'Повышенный контраст')}
            subtitle={t(
              'settings.increase_contrast_info',
              'Делает фон чата немного светлее, а пузырьки — контрастнее.'
            )}
            onClick={() => setIncreaseContrast(!increaseContrast)}
            right={
              <M3Switch
                checked={increaseContrast}
                onChange={() => setIncreaseContrast(!increaseContrast)}
              />
            }
          />

          <TgOptionRow
            icon={<ToggleRight size={20} style={{ color: MD3.onSurface, opacity: 0.78 }} />}
            label={t('settings.md3_switches', 'Стиль переключателей MD3')}
            subtitle={t('settings.md3_switches_desc', 'Использовать переключатели в стиле Material Design 3')}
            onClick={() => setMd3Switches(!md3Switches)}
            right={
              <M3Switch
                checked={md3Switches}
                onChange={() => setMd3Switches(!md3Switches)}
              />
            }
          />

          {onOpenEnergy && (
            <TgOptionRow
              icon={<Zap size={20} style={{ color: MD3.onSurface, opacity: 0.78 }} />}
              label={t('settings.power_saving', 'Энергосбережение')}
              onClick={onOpenEnergy}
              right={
                <div style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}>
                  <span style={{ fontSize: 13, color: MD3.onSurfaceVar }}>
                    {isPowerSavingReduced
                      ? t('settings.power_saving_on', 'Вкл.')
                      : t('settings.power_saving_off', 'Выкл.')}
                  </span>
                  <ChevronRight size={18} color={MD3.onSurfaceVar} />
                </div>
              }
            />
          )}
        </Block>
      </div>

      <div>
        <SectionHeader title={t('settings.color_theme_section', 'Цветовая тема')} />
        <Block style={{ padding: '12px 0 8px', gap: 8 }}>
          <div
            ref={themeStripRef}
            className="no-scrollbar"
            {...themeStripScrollHandlers}
            style={{
              display: 'flex',
              gap: 10,
              overflowX: 'auto',
              touchAction: 'pan-x',
              padding: '4px 16px 8px',
            }}
          >
            {TG_CHAT_THEMES.map((preset) => {
              const isResetTile = preset.id === '';
              const isSelected = tgThemePresetId === preset.id;
              const palette = preset[presetVariantKey];
              const ownGradient =
                palette.messageColors.length > 1
                  ? `linear-gradient(135deg, ${palette.messageColors[0]} 0%, ${palette.messageColors[1]} 100%)`
                  : palette.messageColors[0] || palette.accentColor;
              const incomingBubbleBg =
                presetVariantKey === 'day'
                  ? 'rgba(255, 255, 255, 0.92)'
                  : 'rgba(33, 33, 33, 0.88)';
              return (
                <button
                  key={preset.id || 'default'}
                  type="button"
                  onClick={() => handleSelectTgPreset(preset.id)}
                  aria-label={isRu ? preset.nameRu : preset.nameEn}
                  aria-pressed={isSelected}
                  style={{
                    all: 'unset',
                    cursor: 'pointer',
                    display: 'flex',
                    flexDirection: 'column',
                    alignItems: 'center',
                    gap: 6,
                    flexShrink: 0,
                    padding: 2,
                    borderRadius: 14,
                    border: isSelected
                      ? '2px solid var(--accent-color, #8774E1)'
                      : '2px solid transparent',
                    transition: 'border-color 150ms ease, transform 150ms ease',
                    contentVisibility: 'auto',
                    containIntrinsicSize: '76px 96px',
                  }}
                >
                  {isResetTile ? (
                    <div
                      style={{
                        width: 72,
                        height: 92,
                        borderRadius: 12,
                        backgroundColor: 'var(--bg-primary, #141416)',
                        border: '1px solid var(--border-color)',
                        display: 'flex',
                        alignItems: 'center',
                        justifyContent: 'center',
                        color: MD3.onSurfaceVar,
                      }}
                    >
                      <X size={20} strokeWidth={1.8} />
                    </div>
                  ) : (
                    <div
                      style={{
                        position: 'relative',
                        width: 72,
                        height: 92,
                        borderRadius: 12,
                        overflow: 'hidden',
                        border: '1px solid var(--border-color)',
                        background: buildPresetTileGradient(palette.wallpaperColors),
                        display: 'flex',
                        flexDirection: 'column',
                        justifyContent: 'space-between',
                        padding: '10px 7px 6px',
                        boxSizing: 'border-box',
                        contain: 'layout paint style',
                      }}
                    >
                      <div
                        style={{
                          position: 'relative',
                          zIndex: 1,
                          display: 'flex',
                          flexDirection: 'column',
                          gap: 6,
                        }}
                      >
                        <div
                          style={{
                            alignSelf: 'flex-end',
                            width: 34,
                            height: 12,
                            borderRadius: 6,
                            background: ownGradient,
                          }}
                        />
                        <div
                          style={{
                            alignSelf: 'flex-start',
                            width: 32,
                            height: 12,
                            borderRadius: 6,
                            backgroundColor: incomingBubbleBg,
                          }}
                        />
                      </div>
                      <div
                        style={{
                          position: 'relative',
                          zIndex: 1,
                          display: 'flex',
                          alignItems: 'center',
                          justifyContent: 'center',
                          height: 28,
                          userSelect: 'none',
                        }}
                      >
                        <AnimatedEmoji
                          emoji={preset.emoticon}
                          size={28}
                          autoplay={isSelected}
                          loop={false}
                          syncId={`theme-tile-${preset.id}`}
                        />
                      </div>
                    </div>
                  )}
                </button>
              );
            })}
          </div>

          <div style={{ display: 'flex', flexDirection: 'column' }}>
            {themeVariants.map((variant) => {
              const isSelected =
                !tgThemePresetId &&
                (currentTheme === variant.id ||
                  (variant.id === 'night' && currentTheme === 'dark'));
              return (
                <TgOptionRow
                  key={variant.id}
                  label={variant.label}
                  onClick={() => handleSelectBaseTheme(variant.id)}
                  icon={<RadioCircle checked={isSelected} />}
                />
              );
            })}
          </div>

          <div
            style={{
              height: 1,
              backgroundColor: 'var(--border-color)',
              margin: '4px 16px',
            }}
          />

          <div style={{ padding: '6px 16px 8px', display: 'flex', flexDirection: 'column', gap: 10 }}>
            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
              <span style={{ fontSize: 13.5, fontWeight: 500, color: MD3.onSurface }}>
                {t('settings.accent_color', 'Акцентный цвет')}
              </span>
              {!isDefaultAccent && (
                <button
                  type="button"
                  onClick={() => {
                    setTgThemePresetId('');
                    resetChatColor();
                  }}
                  aria-label={t('settings.reset_accent_color', 'Сбросить')}
                  style={{
                    all: 'unset',
                    cursor: 'pointer',
                    fontSize: 12.5,
                    fontWeight: 500,
                    color: 'var(--accent-text, var(--accent-color, #8774E1))',
                  }}
                >
                  {t('settings.reset_accent_color', 'Сбросить')}
                </button>
              )}
            </div>

            <div
              style={{
                display: 'flex',
                alignItems: 'center',
                flexWrap: 'wrap',
                gap: 10,
              }}
            >
              {resolvedBase !== 'tinted' && (
                <button
                  type="button"
                  onClick={() => handleSelectAccentPreset(defaultAccentForBase)}
                  aria-label={t('settings.default', 'По умолчанию')}
                  aria-pressed={isDefaultAccent}
                  style={{
                    all: 'unset',
                    cursor: 'pointer',
                    width: 28,
                    height: 28,
                    borderRadius: '50%',
                    backgroundColor: defaultAccentForBase,
                    border: '2px solid var(--border-color)',
                    outline: isDefaultAccent ? `2px solid ${defaultAccentForBase}` : 'none',
                    outlineOffset: 2,
                    display: 'inline-flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                    boxSizing: 'border-box',
                  }}
                >
                  {isDefaultAccent && <Check size={14} strokeWidth={3} color="#ffffff" />}
                </button>
              )}

              {accentPresets.map((presetItem) => {
                const hex = presetItem.accentColor;
                const isSelected =
                  !tgThemePresetId &&
                  !isDefaultAccent &&
                  chatColor?.toLowerCase() === hex.toLowerCase();
                return (
                  <button
                    key={presetItem.id}
                    type="button"
                    onClick={() => handleSelectAccentPreset(hex)}
                    aria-label={hex}
                    aria-pressed={isSelected}
                    style={{
                      all: 'unset',
                      cursor: 'pointer',
                      width: 28,
                      height: 28,
                      borderRadius: '50%',
                      backgroundColor: hex,
                      border: '1px solid rgba(255,255,255,0.16)',
                      outline: isSelected ? `2px solid ${hex}` : 'none',
                      outlineOffset: 2,
                      display: 'inline-flex',
                      alignItems: 'center',
                      justifyContent: 'center',
                      boxSizing: 'border-box',
                      transition: 'transform 120ms ease',
                      transform: isSelected ? 'scale(1.08)' : 'scale(1)',
                    }}
                  >
                    {isSelected && <Check size={14} strokeWidth={3} color="#ffffff" />}
                  </button>
                );
              })}

              <button
                type="button"
                onClick={() => colorInputRef.current?.click()}
                aria-label={t('settings.custom_color', 'Свой цвет')}
                aria-pressed={isCustomColor}
                style={{
                  all: 'unset',
                  cursor: 'pointer',
                  width: 28,
                  height: 28,
                  borderRadius: '50%',
                  background: isCustomColor
                    ? chatColor
                    : 'conic-gradient(from 0deg, #ff3b30, #ffcc00, #34c759, #007aff, #af52de, #ff3b30)',
                  border: '1.5px solid var(--border-color)',
                  outline: isCustomColor ? `2px solid ${chatColor}` : 'none',
                  outlineOffset: 2,
                  display: 'inline-flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  boxSizing: 'border-box',
                }}
              >
                {isCustomColor ? (
                  <Check size={14} strokeWidth={3} color="#ffffff" />
                ) : (
                  <Palette size={13} color="#ffffff" />
                )}
                <input
                  ref={colorInputRef}
                  type="color"
                  value={chatColor && chatColor.startsWith('#') ? chatColor : defaultAccentForBase}
                  onChange={handleCustomColorChange}
                  aria-label={t('settings.custom_color', 'Свой цвет')}
                  style={{ display: 'none' }}
                />
              </button>
            </div>
          </div>
        </Block>
      </div>

      <div>
        <SectionHeader title={t('settings.keyboard_section', 'Клавиатура')} />
        <Block>
          <TgOptionRow
            label={t('settings.send_with_enter', 'Отправка по Enter')}
            subtitle={t('settings.send_with_enter_sub', 'Shift+Enter — новая строка')}
            icon={<RadioCircle checked={sendOnEnter} />}
            onClick={() => setSendOnEnter(true)}
          />
          <TgOptionRow
            label={t('settings.send_with_ctrl_enter', 'Отправка по Ctrl+Enter')}
            subtitle={t('settings.send_with_ctrl_enter_sub', 'Enter — новая строка')}
            icon={<RadioCircle checked={!sendOnEnter} />}
            onClick={() => setSendOnEnter(false)}
          />
        </Block>
      </div>

      <div>
        <SectionHeader title={t('settings.distance_units', 'Единицы измерения')} />
        <Block>
          <TgOptionRow
            label={t('settings.kilometers', 'Километры')}
            icon={<RadioCircle checked={distanceUnit === 'kilometers'} />}
            onClick={() => setDistanceUnit('kilometers')}
          />
          <TgOptionRow
            label={t('settings.miles', 'Мили')}
            icon={<RadioCircle checked={distanceUnit === 'miles'} />}
            onClick={() => setDistanceUnit('miles')}
          />
        </Block>
      </div>

      <div>
        <SectionHeader title={t('settings.time_format', 'Формат времени')} />
        <Block>
          <TgOptionRow
            label={t('settings.time_format_12h', '12-часовой')}
            subtitle={timeExample12}
            icon={<RadioCircle checked={timeFormat === 'h12'} />}
            onClick={() => setTimeFormat('h12')}
          />
          <TgOptionRow
            label={t('settings.time_format_24h', '24-часовой')}
            subtitle={timeExample24}
            icon={<RadioCircle checked={timeFormat === 'h23'} />}
            onClick={() => setTimeFormat('h23')}
          />
        </Block>
      </div>

      <div>
        <SectionHeader title={t('settings.keyboard_section', 'Клавиатура и отправка')} />
        <Block>
          <TgOptionRow
            label={t('settings.preferences_send_enter', 'Отправлять по Enter')}
            subtitle={t('settings.preferences_enter_desc', 'Отправлять сообщение по нажатию Enter')}
            icon={<RadioCircle checked={sendOnEnter} />}
            onClick={() => setSendOnEnter(true)}
          />
          <TgOptionRow
            label={t('settings.preferences_send_shift_enter', 'Отправлять по Shift+Enter')}
            subtitle={t('settings.preferences_shift_enter_desc', 'Enter переносит строку, Shift+Enter отправляет')}
            icon={<RadioCircle checked={!sendOnEnter} />}
            onClick={() => setSendOnEnter(false)}
          />
        </Block>
      </div>

      <div>
        <SectionHeader title={t('settings.bubble_and_icon_section', 'Оформление пузырьков и иконка')} />
        <Block style={{ padding: '14px 0 8px', gap: 10 }}>
          <BubbleSlider
            label={t('settings.bubble_radius', 'Скругление сообщений')}
            value={bubbleRadius}
            onChange={setBubbleRadius}
            onChangeCommitted={setBubbleRadius}
            min={4}
            max={16}
            step={1}
            valuePlacement="right"
            formatValue={(v) => `${v}px`}
            cssVar="--bubble-radius"
            ariaLabel={t('settings.bubble_radius', 'Скругление сообщений')}
          />

          <div
            style={{
              display: 'grid',
              gridTemplateColumns: 'repeat(3, 1fr)',
              gap: 8,
              padding: '0 14px 8px',
            }}
          >
            {appIcons.map((item) => {
              const isActive =
                (item.id === 'orbita1' && (!appIcon || appIcon === 'orbita1' || appIcon === 'default')) ||
                appIcon === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => setAppIcon(item.id)}
                  aria-label={item.name}
                  aria-pressed={isActive}
                  style={{
                    all: 'unset',
                    boxSizing: 'border-box',
                    cursor: 'pointer',
                    display: 'flex',
                    flexDirection: 'column',
                    alignItems: 'center',
                    justifyContent: 'center',
                    gap: 8,
                    padding: '10px 8px',
                    borderRadius: 12,
                    userSelect: 'none',
                    backgroundColor: isActive
                      ? 'var(--surface-active, color-mix(in srgb, var(--accent-color, #8774E1) 15%, var(--surface-container-strong)))'
                      : 'var(--surface-container-soft)',
                    border: isActive
                      ? '2px solid var(--accent-color, #8774E1)'
                      : '2px solid var(--border-color)',
                    color: isActive ? 'var(--text-heading, var(--text-main))' : MD3.onSurface,
                    transition: 'background-color 150ms ease, border-color 150ms ease',
                  }}
                >
                  <div
                    style={{
                      position: 'relative',
                      width: 44,
                      height: 44,
                      borderRadius: 12,
                      overflow: 'hidden',
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'center',
                    }}
                  >
                    <img
                      src={item.src}
                      alt={item.name}
                      style={{
                        width: '100%',
                        height: '100%',
                        objectFit: 'contain',
                        pointerEvents: 'none',
                      }}
                    />
                    {isActive && (
                      <div
                        style={{
                          position: 'absolute',
                          inset: 0,
                          display: 'flex',
                          alignItems: 'center',
                          justifyContent: 'center',
                          backgroundColor: 'rgba(0, 0, 0, 0.32)',
                          borderRadius: 12,
                        }}
                      >
                        <Check size={16} strokeWidth={3} color="#ffffff" />
                      </div>
                    )}
                  </div>
                  <span
                    style={{
                      fontSize: 12,
                      fontWeight: isActive ? 600 : 500,
                      color: isActive ? 'var(--accent-text, var(--accent-color, #8774E1))' : MD3.onSurface,
                    }}
                  >
                    {item.name}
                  </span>
                </button>
              );
            })}
          </div>
        </Block>
      </div>

      <div ref={fontRowRef}>
        <SectionHeader title={t('settings.fonts_title', 'Шрифт сообщений')} />
        <Block style={{ padding: '4px 0' }}>
          <TgOptionRow
            icon={<Type size={20} style={{ color: MD3.onSurface, opacity: 0.78 }} />}
            label={t('settings.font_family', 'Семейство шрифтов')}
            onClick={() => setIsFontModalOpen(true)}
            right={
              <span
                style={{
                  fontSize: 13.5,
                  fontWeight: 500,
                  color: 'var(--accent-text, var(--accent-color, #8774E1))',
                }}
              >
                {currentFontLabel}
              </span>
            }
          />
        </Block>
      </div>
      <FontFamilyModal
        isOpen={isFontModalOpen}
        currentFont={fontFamily}
        portalContainer={settingsPortalContainer}
        onClose={() => setIsFontModalOpen(false)}
        onSave={(nextFont) => setFontFamily(nextFont)}
      />
    </div>
  );
});
