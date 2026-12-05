import React, { useState, useRef, useEffect, memo, useMemo, type ReactNode } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import { ChevronDown, Check } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { useChatStore } from '../../store/useChatStore';
import { useAuthStore } from '../../store/useAuthStore';
import { Avatar } from '../common/Avatar';
import { uiSounds } from '../../utils/uiSounds';
export const QrCodeMiniIcon: React.FC<{ size?: number; color?: string }> = ({ size = 20, color = 'currentColor' }) => (
  <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" width={size} height={size}>
    <path fill={color} d="M5 11h4c1.1 0 2-.9 2-2V5c0-1.1-.9-2-2-2H5c-1.1 0-2 .9-2 2v4c0 1.1.9 2 2 2m0-6h4v4H5zm0 16h4c1.1 0 2-.9 2-2v-4c0-1.1-.9-2-2-2H5c-1.1 0-2 .9-2 2v4c0 1.1.9 2 2 2m0-6h4v4H5zm8-10v4c0 1.1.9 2 2 2h4c1.1 0 2-.9 2-2V5c0-1.1-.9-2-2-2h-4c-1.1 0-2 .9-2 2m6 4h-4V5h4zm2 11.5v-1c0-.28-.22-.5-.5-.5h-1c-.28 0-.5.22-.5.5v1c0 .28.22.5.5.5h1c.28 0 .5-.22.5-.5m-8-7v1c0 .28.22.5.5.5h1c.28 0 .5-.22.5-.5v-1c0-.28-.22-.5-.5-.5h-1c-.28 0-.5.22-.5.5m3.5 1.5h-1c-.28 0-.5.22-.5.5v1c0 .28.22.5.5.5h1c.28 0 .5-.22.5-.5v-1c0-.28-.22-.5-.5-.5M13 17.5v1c0 .28.22.5.5.5h1c.28 0 .5-.22.5-.5v-1c0-.28-.22-.5-.5-.5h-1c-.28 0-.5.22-.5.5m2.5 3.5h1c.28 0 .5-.22.5-.5v-1c0-.28-.22-.5-.5-.5h-1c-.28 0-.5.22-.5.5v1c0 .28.22.5.5.5m2-2h1c.28 0 .5-.22.5-.5v-1c0-.28-.22-.5-.5-.5h-1c-.28 0-.5.22-.5.5v1c0 .28.22.5.5.5m1-6h-1c-.28 0-.5.22-.5.5v1c0 .28.22.5.5.5h1c.28 0 .5-.22.5-.5v-1c0-.28-.22-.5-.5-.5m1 4h1c.28 0 .5-.22.5-.5v-1c0-.28-.22-.5-.5-.5h-1c-.28 0-.5.22-.5.5v1c0 .28.22.5.5.5"/>
  </svg>
);

export const MD3 = {
  bg:            'var(--settings-bg, #181818)',
  surface:       'var(--settings-surface, #212121)',
  surfaceVar:    'var(--md-surface-var, var(--surface-container-strong, #2c2c2c))',
  outline:       'var(--md-outline, var(--border-color, rgba(255,255,255,0.08)))',
  outlineMed:    'var(--md-outline-med, var(--border-color, rgba(255,255,255,0.16)))',
  onSurface:     'var(--md-on-surface, var(--text-main, #ffffff))',
  onSurfaceVar:  'var(--md-on-surface-var, var(--text-dim, #aaaaaa))',
  primary:       'var(--md-primary, var(--accent-color, #8774E1))',
  onPrimary:     'var(--md-on-primary, var(--accent-on-color, #ffffff))',
  primaryCont:   'var(--md-primary-cont, var(--surface-active, rgba(135, 116, 225, 0.16)))',
  error:         'var(--md-error, #ff595a)',
  errorCont:     'var(--md-error-cont, rgba(255,89,90,0.12))',
};

export const GLOBAL_CSS = `
  .m3-switch-root {
    position: relative; display: inline-flex;
    align-items: center; width: 52px; height: 32px;
    cursor: pointer; user-select: none;
    -webkit-tap-highlight-color: transparent !important;
    outline: none; flex-shrink: 0;
  }
  .m3-switch-root * {
    -webkit-tap-highlight-color: transparent !important;
  }
  .m3-switch-root input { position: absolute; opacity: 0; width: 0; height: 0; pointer-events: none; }

  .m3-track {
    position: absolute; inset: 0; border-radius: 9999px;
    background: var(--switch-bg, var(--surface-container-strong));
    box-shadow: inset 0 0 0 1.5px var(--switch-border, var(--border-color));
    transition: background 200ms cubic-bezier(0.2, 0, 0, 1), box-shadow 200ms cubic-bezier(0.2, 0, 0, 1);
    box-sizing: border-box; will-change: background, box-shadow;
  }
  .m3-switch-root input:checked ~ .m3-track {
    background: var(--accent-color, var(--md-primary, #c5b4e3));
    box-shadow: none;
  }

  .m3-thumb-wrap {
    position: absolute; left: 0; top: 4px;
    width: 24px; height: 24px;
    transform: translateX(4px);
    transition: transform 200ms cubic-bezier(0.2, 0, 0, 1);
    display: flex; align-items: center; justify-content: center; z-index: 1;
    will-change: transform;
  }
  .m3-switch-root input:checked ~ .m3-track ~ .m3-thumb-wrap { transform: translateX(24px); }

  .m3-thumb {
    width: 24px; height: 24px; border-radius: 50%;
    background: var(--md-on-surface-var, #cac4d0);
    transform: scale(0.6666);
    transition: transform 200ms cubic-bezier(0.2, 0, 0, 1), background 200ms cubic-bezier(0.2, 0, 0, 1);
    display: flex; align-items: center; justify-content: center;
    box-shadow: 0 1px 3px rgba(0,0,0,0.35); will-change: transform, background;
  }
  .m3-switch-root input:checked ~ .m3-track ~ .m3-thumb-wrap .m3-thumb {
    transform: scale(1); background: var(--bg-primary, #1c1b1f);
  }
  .m3-switch-root:active .m3-thumb { transform: scale(1.1666); }

  .m3-thumb svg { opacity: 0; transform: scale(0.5); transition: opacity 150ms ease, transform 150ms ease; width: 14px; height: 14px; stroke: var(--accent-color, var(--md-primary, #c5b4e3)); will-change: opacity, transform; }
  .m3-switch-root input:checked ~ .m3-track ~ .m3-thumb-wrap .m3-thumb svg { opacity: 1; transform: scale(1); }

  .m3-switch-root input:focus-visible ~ .m3-track { outline: 2px solid var(--accent-color, #c5b4e3); outline-offset: 2px; }
  .m3-switch-root input:disabled ~ * { opacity: .38; }

  input[type=range] { -webkit-appearance: none; appearance: none; background: transparent; }
  input[type=range]::-webkit-slider-thumb { -webkit-appearance: none; appearance: none; width: 20px; height: 20px; border-radius: 50%; background: var(--md-primary); cursor: pointer; box-shadow: 0 1px 4px rgba(0,0,0,.4); margin-top: -8px; }
  input[type=range]::-webkit-slider-runnable-track { height: 4px; border-radius: 2px; background: transparent; }
  input[type=range]::-moz-range-thumb { width: 20px; height: 20px; border: none; border-radius: 50%; background: var(--md-primary); cursor: pointer; }

  @keyframes spin { to { transform: rotate(360deg); } }
  @keyframes pulse-dot { 0%,100% { opacity:1 } 50% { opacity:.35 } }
  @keyframes qr-glow { 0%,100% { box-shadow: 0 0 20px var(--qr-glow-color, rgba(197,180,227,0.3)); } 50% { box-shadow: 0 0 40px var(--qr-glow-color, rgba(197,180,227,0.5)), 0 0 80px var(--qr-glow-color, rgba(197,180,227,0.15)); } }
  @keyframes badge-in { 0% { opacity:0; transform: scale(0.6) translateY(4px); } 100% { opacity:1; transform: scale(1) translateY(0); } }
  .spin { animation: spin 1s linear infinite; }
  .pulse-dot { animation: pulse-dot 2s ease-in-out infinite; }
  .qr-glow-anim { animation: qr-glow 3s ease-in-out infinite; }

  .pill-btn {
    transition: background 150ms, border-color 150ms, color 150ms;
  }
`;

if (typeof document !== 'undefined' && !document.getElementById('orbita-settings-global-css')) {
  const styleEl = document.createElement('style');
  styleEl.id = 'orbita-settings-global-css';
  styleEl.textContent = GLOBAL_CSS;
  document.head.appendChild(styleEl);
}

const RANDOM_MONKEY_COLORS = [
  '#5865F2',
  '#10B981',
  '#3B82F6',
  '#F97316',
  '#EF4444',
  '#EC4899',
  '#8B5CF6',
  '#06B6D4',
  '#14B8A6',
  '#6366F1',
  '#EAB308',
  '#84CC16',
];

export const NotificationSenderAvatar = ({
  avatarUrl: propAvatarUrl,
  nickname: propNickname,
}: {
  avatarUrl?: string | null;
  nickname?: string;
} = {}) => {
  const storeAvatarUrl = useAuthStore((s) => s.avatarUrl);
  const storeNickname = useAuthStore((s) => s.nickname);

  const effectiveAvatar = propAvatarUrl !== undefined ? propAvatarUrl : storeAvatarUrl;
  const effectiveNickname = propNickname !== undefined ? propNickname : storeNickname;

  const randomBg = useMemo(() => {
    const idx = Math.floor(Math.random() * RANDOM_MONKEY_COLORS.length);
    return RANDOM_MONKEY_COLORS[idx];
  }, []);

  if (effectiveAvatar) {
    return (
      <div
        style={{
          width: '60px',
          height: '60px',
          borderRadius: '50%',
          overflow: 'hidden',
          flexShrink: 0,
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'center',
        }}
      >
        <Avatar
          src={effectiveAvatar}
          alt={effectiveNickname || 'User'}
          className="w-[60px] h-[60px] rounded-full"
          style={{ width: '60px', height: '60px', borderRadius: '50%' }}
        />
      </div>
    );
  }

  return (
    <div
      style={{
        width: '60px',
        height: '60px',
        borderRadius: '50%',
        backgroundColor: randomBg,
        flexShrink: 0,
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
        fontSize: '32px',
        userSelect: 'none',
      }}
    >
      <span role="img" aria-label="monkey" style={{ lineHeight: 1 }}>
        🐵
      </span>
    </div>
  );
};

export const TuxAvatar = NotificationSenderAvatar;

export const OrbitaLogoAvatar = () => {
  const appIcon = useChatStore((s) => s.appIcon);
  const src = appIcon === 'pride'
    ? './icons/pride.png'
    : appIcon === 'apple'
      ? './icons/apple.png'
      : './icons/256x256.png';

  return (
    <div
      style={{
        width: '60px',
        height: '60px',
        borderRadius: '50%',
        flexShrink: 0,
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
        overflow: 'hidden',
      }}
    >
      <img
        src={src}
        alt="Orbita"
        style={{
          width: '72%',
          height: '72%',
          objectFit: 'contain',
          display: 'block',
        }}
      />
    </div>
  );
};

export const TaskbarIcon = () => (
  <svg width="18" height="18" viewBox="0 0 20 20" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
    <rect x="2" y="3" width="16" height="14" rx="2" />
    <line x1="2" y1="13" x2="18" y2="13" />
    <line x1="6" y1="15" x2="8" y2="15" />
    <line x1="10" y1="15" x2="14" y2="15" />
  </svg>
);

export const TogglePill = ({
  active,
  label,
  onClick,
}: {
  active: boolean;
  label: string;
  onClick: () => void;
}) => (
  <button
    type="button"
    onClick={onClick}
    style={{
      display: 'inline-flex',
      alignItems: 'center',
      gap: '8px',
      padding: '7px 18px',
      borderRadius: '9999px',
      backgroundColor: active ? 'var(--surface-active, var(--surface-container-strong))' : 'var(--surface-container)',
      border: active ? '1px solid var(--accent-color, var(--border-color))' : '1px solid var(--border-color)',
      color: active ? 'var(--text-heading, var(--text-main))' : 'var(--text-dim)',
      fontSize: '13.5px',
      fontWeight: 500,
      cursor: 'pointer',
      userSelect: 'none',
      transition: 'all 150ms ease',
    }}
  >
    <div
      style={{
        width: '17px',
        height: '17px',
        borderRadius: '50%',
        backgroundColor: active ? 'var(--accent-color, var(--text-main))' : 'var(--surface-hover, transparent)',
        border: 'none',
        boxShadow: active ? 'none' : 'inset 0 0 0 1.5px var(--text-dim)',
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
        transition: 'all 150ms ease',
      }}
    >
      {active && (
        <svg width="11" height="11" viewBox="0 0 12 12" fill="none" stroke="var(--accent-on-color, #ffffff)" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round">
          <polyline points="2.5 6 5 8.5 9.5 3.5" />
        </svg>
      )}
    </div>
    <span>{label}</span>
  </button>
);

export const SectionHeader = ({ title, style }: { title: string; style?: React.CSSProperties }) => (
  <div
    style={{
      fontSize: 14,
      fontWeight: 600,
      color: MD3.onSurfaceVar,
      padding: '4px 16px 8px',
      userSelect: 'none',
      letterSpacing: '0.005em',
      ...style,
    }}
  >
    {title}
  </div>
);

export const Block = ({ children, style }: { children: ReactNode; style?: React.CSSProperties }) => (
  <div
    style={{
      backgroundColor: MD3.surface,
      width: 'calc(100% - 16px)',
      margin: '0 8px',
      borderRadius: '16px',
      overflow: 'hidden',
      display: 'flex',
      flexDirection: 'column',
      padding: '8px',
      gap: '2px',
      boxSizing: 'border-box',
      boxShadow: '0 1px 2px rgba(0, 0, 0, 0.12)',
      ...style,
    }}
  >
    {children}
  </div>
);

export type TgBackdropColor = 'blue' | 'gray' | 'green' | 'orange' | 'pink' | 'purple' | 'red';

const TG_BACKDROP_COLORS: Record<TgBackdropColor, string> = {
  blue: '#2196f3',
  gray: '#78909c',
  green: '#4caf50',
  orange: '#fb8c00',
  pink: '#e91e63',
  purple: '#7e57c2',
  red: '#f44336',
};

export const TgIconBackdrop = ({
  color,
  children,
  size = 30,
  borderRadius = 10,
}: {
  color: TgBackdropColor;
  children: ReactNode;
  size?: number;
  borderRadius?: number;
}) => (
  <div
    style={{
      position: 'relative',
      isolation: 'isolate',
      display: 'flex',
      flexShrink: 0,
      alignItems: 'center',
      justifyContent: 'center',
      width: size,
      height: size,
      borderRadius,
      backgroundColor: TG_BACKDROP_COLORS[color],
      color: '#ffffff',
      overflow: 'hidden',
    }}
  >
    <div
      style={{
        pointerEvents: 'none',
        position: 'absolute',
        inset: 0,
        borderRadius: 'inherit',
        backgroundImage: 'linear-gradient(180deg, rgba(255, 255, 255, 0.16) 0%, rgba(255, 255, 255, 0) 100%)',
      }}
    />
    <span style={{ position: 'relative', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
      {children}
    </span>
  </div>
);

export const TgIslandTitle = ({ children, right }: { children: ReactNode; right?: ReactNode }) => (
  <div
    style={{
      display: 'flex',
      alignItems: 'center',
      justifyContent: 'space-between',
      padding: '0 24px',
      marginBottom: 8,
      fontSize: 14,
      fontWeight: 500,
      lineHeight: '20px',
      color: MD3.onSurfaceVar,
    }}
  >
    <span>{children}</span>
    {right}
  </div>
);

export const TgIslandDescription = ({ children }: { children: ReactNode }) => (
  <div
    style={{
      padding: '8px 24px 0',
      fontSize: 13.5,
      lineHeight: '18px',
      color: MD3.onSurfaceVar,
    }}
  >
    {children}
  </div>
);

export const TgRow = ({
  before,
  title,
  subtitle,
  after,
  onClick,
  isDestructive = false,
  isStatic = false,
  ariaLabel,
}: {
  before?: ReactNode;
  title: ReactNode;
  subtitle?: ReactNode;
  after?: ReactNode;
  onClick?: () => void;
  isDestructive?: boolean;
  isStatic?: boolean;
  ariaLabel?: string;
}) => (
  <div
    role={onClick && !isStatic ? 'button' : undefined}
    tabIndex={onClick && !isStatic ? 0 : undefined}
    aria-label={ariaLabel}
    onClick={isStatic ? undefined : onClick}
    onKeyDown={
      onClick && !isStatic
        ? (e) => {
            if (e.key === 'Enter' || e.key === ' ') {
              e.preventDefault();
              onClick();
            }
          }
        : undefined
    }
    style={{
      display: 'grid',
      gridTemplateColumns: before ? 'auto 1fr auto' : '1fr auto',
      alignItems: 'center',
      columnGap: 16,
      minHeight: 52,
      padding: before ? '8px 16px 8px 12px' : '8px 16px',
      borderRadius: 12,
      backgroundColor: 'transparent',
      cursor: onClick && !isStatic ? 'pointer' : 'default',
      transition: 'background-color 140ms ease',
      userSelect: 'none',
      boxSizing: 'border-box',
    }}
    onMouseEnter={(e) => {
      if (onClick && !isStatic) {
        e.currentTarget.style.backgroundColor = isDestructive
          ? 'rgba(255, 89, 90, 0.08)'
          : 'rgba(255, 255, 255, 0.05)';
      }
    }}
    onMouseLeave={(e) => {
      e.currentTarget.style.backgroundColor = 'transparent';
    }}
  >
    {before && <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'center' }}>{before}</div>}
    <div style={{ minWidth: 0, display: 'flex', flexDirection: 'column', gap: 2 }}>
      <div
        style={{
          fontSize: 15,
          fontWeight: 500,
          lineHeight: '20px',
          color: isDestructive ? '#ff595a' : MD3.onSurface,
          overflow: 'hidden',
          textOverflow: 'ellipsis',
          whiteSpace: 'nowrap',
        }}
      >
        {title}
      </div>
      {subtitle && (
        <div
          style={{
            fontSize: 13.5,
            lineHeight: '18px',
            color: MD3.onSurfaceVar,
          }}
        >
          {subtitle}
        </div>
      )}
    </div>
    {after && (
      <div
        style={{
          fontSize: 14,
          color: MD3.onSurfaceVar,
          display: 'flex',
          alignItems: 'center',
          gap: 6,
          flexShrink: 0,
        }}
      >
        {after}
      </div>
    )}
  </div>
);

export const SettingsRow = ({
  label,
  right,
  onClick,
  icon,
}: {
  label: string;
  right?: ReactNode;
  onClick?: () => void;
  icon?: ReactNode;
}) => (
  <div
    onClick={onClick}
    style={{
      display: 'flex',
      alignItems: 'center',
      justifyContent: 'space-between',
      padding: '11px 12px',
      minHeight: '46px',
      borderRadius: '10px',
      margin: 0,
      cursor: onClick ? 'pointer' : 'default',
      transition: 'background 150ms',
      backgroundColor: 'transparent',
      boxSizing: 'border-box',
      userSelect: 'none',
    }}
    onMouseEnter={e => onClick && ((e.currentTarget as HTMLElement).style.backgroundColor = 'var(--surface-hover)')}
    onMouseLeave={e => onClick && ((e.currentTarget as HTMLElement).style.backgroundColor = 'transparent')}
  >
    <div style={{ display: 'flex', alignItems: 'center', gap: 18, flex: 1, minWidth: 0 }}>
      {icon && (
        <div style={{
          width: 24,
          height: 24,
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'center',
          color: MD3.onSurface,
          opacity: 0.78,
          flexShrink: 0,
          backgroundColor: 'transparent',
        }}>
          {icon}
        </div>
      )}
      <p style={{ fontSize: 15, fontWeight: 400, color: MD3.onSurface, margin: 0, lineHeight: 1.35 }}>{label}</p>
    </div>
    {right}
  </div>
);

export const M3Switch = memo(({
  checked, onChange, disabled,
}: { checked: boolean; onChange: () => void; disabled?: boolean }) => {
  const md3Switches = useChatStore((s) => s.md3Switches);

  if (md3Switches) {
    return (
      <label
        className="m3-switch-root"
        onClick={(e) => e.stopPropagation()}
        style={{ cursor: disabled ? 'not-allowed' : 'pointer' }}
      >
        <input
          type="checkbox"
          checked={checked}
          disabled={disabled}
          onChange={() => {
            if (disabled) return;
            if (!checked) {
              uiSounds.playSwitchOn();
            } else {
              uiSounds.playSwitchOff();
            }
            onChange();
          }}
        />
        <span className="m3-track" />
        <span className="m3-thumb-wrap">
          <span className="m3-thumb">
            <Check size={14} strokeWidth={3} />
          </span>
        </span>
      </label>
    );
  }

  return (
    <div
      onClick={(e) => {
        e.preventDefault();
        e.stopPropagation();
        if (!disabled) {
          if (!checked) {
            uiSounds.playSwitchOn();
          } else {
            uiSounds.playSwitchOff();
          }
          onChange();
        }
      }}
      style={{
        width: '34px',
        height: '14px',
        borderRadius: '8px',
        backgroundColor: checked ? 'var(--accent-color, #8774E1)' : 'var(--md-on-surface-var, #707579)',
        opacity: disabled ? 0.38 : checked ? 1 : 0.72,
        position: 'relative',
        cursor: disabled ? 'not-allowed' : 'pointer',
        transition: 'background-color 150ms ease, opacity 150ms ease',
        flexShrink: 0,
        boxSizing: 'border-box',
        marginRight: '2px',
      }}
    >
      <div
        style={{
          position: 'absolute',
          top: '-3px',
          left: 0,
          width: '20px',
          height: '20px',
          borderRadius: '50%',
          border: `2px solid ${checked ? 'var(--accent-color, #8774E1)' : 'var(--md-on-surface-var, #707579)'}`,
          backgroundColor: 'var(--settings-surface, #212121)',
          transform: checked ? 'translateX(16px)' : 'translateX(-2px)',
          transition: 'transform 180ms cubic-bezier(0.2, 0, 0, 1), border-color 150ms ease',
          boxSizing: 'border-box',
        }}
      />
    </div>
  );
});

export const MenuItem = ({
  icon, label, onClick, rightElement, badge,
}: {
  icon: ReactNode; label: string;
  onClick: () => void; rightElement?: ReactNode; badge?: ReactNode;
}) => (
  <div
    onClick={onClick}
    style={{
      display: 'flex',
      alignItems: 'center',
      gap: 16,
      padding: '12px 14px',
      borderRadius: '10px',
      margin: '2px 6px',
      cursor: 'pointer',
      transition: 'background 150ms',
      backgroundColor: 'transparent',
      boxSizing: 'border-box',
      userSelect: 'none',
    }}
    onMouseEnter={e => (e.currentTarget.style.backgroundColor = 'var(--surface-hover)')}
    onMouseLeave={e => (e.currentTarget.style.backgroundColor = 'transparent')}
  >
    <div style={{ width: 20, height: 20, display: 'flex', alignItems: 'center', justifyContent: 'center', color: MD3.onSurface, flexShrink: 0, backgroundColor: 'transparent' }}>
      {icon}
    </div>
    <div style={{ flex: 1, minWidth: 0 }}>
      <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
        <p style={{ fontSize: 14, fontWeight: 500, color: MD3.onSurface, margin: 0 }}>{label}</p>
        {badge}
      </div>
    </div>
    {rightElement}
  </div>
);





export const PreferencesGroup = ({
  title,
  children,
}: {
  title: string;
  children: ReactNode;
}) => (
  <div style={{ marginBottom: 24, width: '100%' }}>
    <div style={{
      fontSize: 12,
      fontWeight: 600,
      color: MD3.onSurfaceVar,
      padding: '0 20px',
      marginBottom: 8,
    }}>
      {title}
    </div>
    <Block style={{ padding: '0 16px' }}>
      {children}
    </Block>
  </div>
);

export const PreferenceSwitch = ({
  label,
  description,
  checked,
  onChange,
}: {
  label: string;
  description?: string;
  checked: boolean;
  onChange: () => void;
}) => (
  <div style={{
    display: 'flex',
    alignItems: 'center',
    justifyContent: 'space-between',
    padding: '16px 0',
    gap: 12,
  }}>
    <div style={{ flex: 1, minWidth: 0 }}>
      <div style={{ fontSize: 14, fontWeight: 600, color: MD3.onSurface }}>{label}</div>
      {description && <div style={{ fontSize: 12, color: MD3.onSurfaceVar, marginTop: 2 }}>{description}</div>}
    </div>
    <M3Switch checked={checked} onChange={onChange} />
  </div>
);

export interface OrbitaSelectOption {
  value: string;
  label: string;
}

export const OrbitaSelect = ({
  value,
  options,
  onChange,
  ariaLabel,
  minWidth = 160,
  width = 'auto',
}: {
  value: string;
  options: OrbitaSelectOption[];
  onChange: (value: string) => void;
  ariaLabel?: string;
  minWidth?: number | string;
  width?: number | string;
}) => {
  const [isOpen, setIsOpen] = useState(false);
  const containerRef = useRef<HTMLDivElement>(null);

  const selectedOption = options.find((opt) => opt.value === value) || options[0];

  useEffect(() => {
    if (!isOpen) return;

    const handleOutsideClick = (e: MouseEvent) => {
      if (containerRef.current && !containerRef.current.contains(e.target as Node)) {
        setIsOpen(false);
      }
    };

    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setIsOpen(false);
      }
    };

    document.addEventListener('mousedown', handleOutsideClick);
    document.addEventListener('keydown', handleKeyDown);
    return () => {
      document.removeEventListener('mousedown', handleOutsideClick);
      document.removeEventListener('keydown', handleKeyDown);
    };
  }, [isOpen]);

  return (
    <div
      ref={containerRef}
      style={{
        position: 'relative',
        width,
        minWidth,
        userSelect: 'none',
      }}
    >
      <button
        type="button"
        onClick={() => {
          if (!isOpen) {
            uiSounds.playTick();
          } else {
            uiSounds.playPop();
          }
          setIsOpen(!isOpen);
        }}
        aria-label={ariaLabel || selectedOption?.label}
        aria-haspopup="listbox"
        aria-expanded={isOpen}
        style={{
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
          width: '100%',
          backgroundColor: MD3.surfaceVar,
          color: MD3.onSurface,
          border: 'none',
          borderRadius: 10,
          padding: '9px 14px',
          fontSize: 13.5,
          fontWeight: 600,
          cursor: 'pointer',
          outline: 'none',
          boxSizing: 'border-box',
          transition: 'background-color 0.15s ease',
          boxShadow: 'none',
        }}
        onMouseEnter={(e) => {
          e.currentTarget.style.backgroundColor = 'var(--surface-hover)';
        }}
        onMouseLeave={(e) => {
          e.currentTarget.style.backgroundColor = MD3.surfaceVar;
        }}
      >
        <span
          style={{
            overflow: 'hidden',
            textOverflow: 'ellipsis',
            whiteSpace: 'nowrap',
            marginRight: 8,
            textAlign: 'left',
          }}
        >
          {selectedOption?.label}
        </span>
        <ChevronDown
          size={16}
          style={{
            color: MD3.onSurfaceVar,
            transform: isOpen ? 'rotate(180deg)' : 'rotate(0deg)',
            transition: 'transform 0.2s ease',
            flexShrink: 0,
          }}
        />
      </button>

      <AnimatePresence>
        {isOpen && (
          <motion.div
            initial={{ opacity: 0, scale: 0.96, y: -4 }}
            animate={{ opacity: 1, scale: 1, y: 0 }}
            exit={{ opacity: 0, scale: 0.96, y: -4 }}
            transition={{ duration: 0.12, ease: 'easeOut' }}
            role="listbox"
            aria-label={ariaLabel}
            className="custom-chat-scrollbar"
            style={{
              position: 'absolute',
              top: 'calc(100% + 6px)',
              right: 0,
              width: width === '100%' ? '100%' : 'max-content',
              minWidth: '100%',
              maxWidth: 320,
              maxHeight: 164,
              overflowY: 'auto',
              backgroundColor: 'var(--md-surface-var, var(--surface-container))',
              border: '1px solid var(--border-color)',
              borderRadius: 10,
              boxShadow: '0 12px 32px rgba(0, 0, 0, 0.35)',
              display: 'flex',
              flexDirection: 'column',
              gap: 4,
              padding: 6,
              zIndex: 1000,
              boxSizing: 'border-box',
            }}
          >
            {options.map((opt) => {
              const isSelected = opt.value === value;
              return (
                <div
                  key={opt.value}
                  role="option"
                  aria-selected={isSelected}
                  onClick={() => {
                    uiSounds.playSwitchOn();
                    onChange(opt.value);
                    setIsOpen(false);
                  }}
                  style={{
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'space-between',
                    padding: '8px 10px',
                    borderRadius: 10,
                    fontSize: 13,
                    fontWeight: isSelected ? 600 : 400,
                    color: isSelected ? 'var(--accent-on-color, #ffffff)' : MD3.onSurface,
                    backgroundColor: isSelected ? 'var(--accent-color, #7C3AED)' : 'transparent',
                    cursor: 'pointer',
                    transition: 'background-color 0.12s ease',
                    gap: 8,
                    flexShrink: 0,
                  }}
                  onMouseEnter={(e) => {
                    if (!isSelected) {
                      e.currentTarget.style.backgroundColor = 'var(--surface-hover)';
                    }
                  }}
                  onMouseLeave={(e) => {
                    if (!isSelected) {
                      e.currentTarget.style.backgroundColor = 'transparent';
                    }
                  }}
                >
                  <span
                    style={{
                      overflow: 'hidden',
                      textOverflow: 'ellipsis',
                      whiteSpace: 'nowrap',
                      flex: 1,
                    }}
                  >
                    {opt.label}
                  </span>
                  {isSelected && (
                    <Check
                      size={15}
                      style={{
                        color: 'var(--accent-on-color, #ffffff)',
                        flexShrink: 0,
                      }}
                    />
                  )}
                </div>
              );
            })}
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
};

export const DeviceSelect = ({
  label,
  value,
  devices,
  defaultLabel,
  onChange,
}: {
  label: string;
  value: string;
  devices: MediaDeviceInfo[];
  defaultLabel: string;
  onChange: (deviceId: string) => void;
}) => {
  const options = [
    { value: '', label: defaultLabel },
    ...devices.map((device, idx) => ({
      value: device.deviceId,
      label: device.label || `${label} ${idx + 1}`,
    })),
  ];

  return (
    <div style={{ padding: '14px 0' }}>
      <div style={{ fontSize: 12, fontWeight: 600, color: MD3.onSurfaceVar, marginBottom: 8 }}>
        {label}
      </div>
      <OrbitaSelect
        value={value}
        options={options}
        onChange={onChange}
        ariaLabel={label}
        width="100%"
      />
    </div>
  );
};

export const HotkeySwitch = ({
  enterLabel,
  shiftEnterLabel,
  sendOnEnter,
  onChange,
}: {
  enterLabel: string;
  shiftEnterLabel: string;
  sendOnEnter: boolean;
  onChange: (value: boolean) => void;
}) => {
  const { t } = useTranslation();
  return (
    <div style={{
      display: 'flex',
      flexDirection: 'column',
      padding: '16px 0',
      gap: 8,
    }}>
      <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
        <div style={{
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
          gap: 12,
        }}>
          <div style={{ flex: 1 }}>
            <div style={{ fontSize: 14, color: MD3.onSurface }}>{enterLabel}</div>
            <div style={{ fontSize: 12, color: MD3.onSurfaceVar }}>{t('settings.preferences_enter_desc')}</div>
          </div>
          <M3Switch checked={sendOnEnter} onChange={() => onChange(true)} />
        </div>
        <div style={{
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
          gap: 12,
        }}>
          <div style={{ flex: 1 }}>
            <div style={{ fontSize: 14, color: MD3.onSurface }}>{shiftEnterLabel}</div>
            <div style={{ fontSize: 12, color: MD3.onSurfaceVar }}>{t('settings.preferences_shift_enter_desc')}</div>
          </div>
          <M3Switch checked={!sendOnEnter} onChange={() => onChange(false)} />
        </div>
      </div>
    </div>
  );
};

export type TabId = 'main' | 'myAccount' | 'security' | 'connection' | 'chats' | 'chatBackground' | 'calls' | 'font' | 'dataMemory' | 'energy' | 'notifications' | 'language' | 'preferences' | 'password' | 'qrCode' | 'backup' | 'cloudBackup' | 'pcBackup' | 'orbitaKey' | 'folders' | 'devices' | 'cloudPassword' | 'recoveryEmail' | 'seedPhrase';
