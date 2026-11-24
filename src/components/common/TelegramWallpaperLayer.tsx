import React, { memo, useMemo } from 'react';
import { useChatStore, type ChatBackgroundConfig } from '../../store/useChatStore';
import { resolveTgBaseTheme, type ThemeId } from '../../theme';
import { TG_CHAT_THEMES } from '../../themes/tgWebKPresets';

const PATTERN_SVG_URL = './assets/tg-pattern.svg';

function buildMeshGradient(colors: string[], angle = 135): string {
  if (!colors || colors.length === 0) {
    return 'linear-gradient(135deg, #181818, #141416)';
  }
  if (colors.length === 1) {
    return colors[0];
  }
  if (colors.length === 2) {
    return `linear-gradient(${angle}deg, ${colors[0]} 0%, ${colors[1]} 100%)`;
  }
  const c0 = colors[0];
  const c1 = colors[1];
  const c2 = colors[2] || colors[0];
  const c3 = colors[3] || colors[1];
  return [
    `radial-gradient(at 15% 15%, ${c0} 0%, transparent 65%)`,
    `radial-gradient(at 85% 20%, ${c1} 0%, transparent 65%)`,
    `radial-gradient(at 80% 85%, ${c2} 0%, transparent 65%)`,
    `radial-gradient(at 18% 82%, ${c3} 0%, transparent 65%)`,
    `linear-gradient(${angle}deg, ${c0} 0%, ${c1} 50%, ${c3} 100%)`,
  ].join(', ');
}

export interface TelegramWallpaperLayerProps {
  overrideBackground?: ChatBackgroundConfig | null;
  overrideThemePresetId?: string;
  overrideTheme?: ThemeId;
  patternSize?: string;
  patternPosition?: string;
  className?: string;
  style?: React.CSSProperties;
}

export const TelegramWallpaperLayer: React.FC<TelegramWallpaperLayerProps> = memo(
  ({
    overrideBackground,
    overrideThemePresetId,
    overrideTheme,
    patternSize = '460px auto',
    patternPosition = 'center center',
    className = 'absolute inset-0 z-0 pointer-events-none overflow-hidden',
    style,
  }) => {
    const storeBg = useChatStore((s) => s.chatBackground);
    const storePresetId = useChatStore((s) => s.tgThemePresetId);
    const storeTheme = useChatStore((s) => s.currentTheme);
    const increaseContrast = useChatStore((s) => s.increaseContrast);

    const activeBg = overrideBackground !== undefined ? overrideBackground : storeBg;
    const activePresetId =
      overrideThemePresetId !== undefined ? overrideThemePresetId : storePresetId;
    const resolvedBase = resolveTgBaseTheme(overrideTheme ?? storeTheme);
    const isTinted = resolvedBase === 'tinted';
    const isLightBase = resolvedBase === 'day' || resolvedBase === 'light';

    const resolvedLayer = useMemo(() => {
      if (activeBg?.type === 'image' && activeBg.value) {
        return {
          mode: 'image' as const,
          imageUrl: activeBg.value,
          blur: Boolean(activeBg.blur),
          intensity: typeof activeBg.intensity === 'number' ? activeBg.intensity : 100,
        };
      }

      if (activeBg?.type === 'color' && activeBg.value) {
        const usePattern = activeBg.pattern !== false;
        const isDarkSurface = activeBg.dark ?? !isLightBase;
        const intensity = typeof activeBg.intensity === 'number' ? activeBg.intensity : 60;
        return {
          mode: 'solid' as const,
          color: activeBg.value,
          usePattern,
          patternUrl: activeBg.patternUrl || PATTERN_SVG_URL,
          isDarkSurface,
          intensity,
        };
      }

      const preset = activePresetId
        ? TG_CHAT_THEMES.find((p) => p.id === activePresetId)
        : undefined;
      const presetVariant = preset
        ? isLightBase
          ? preset.day
          : preset.night
        : undefined;

      if (activeBg?.type === 'gradient') {
        const colors = activeBg.colors && activeBg.colors.length > 0 ? activeBg.colors : undefined;
        const gradientCss = colors
          ? buildMeshGradient(colors, activeBg.angle ?? 135)
          : activeBg.value;
        const isDark = activeBg.dark ?? !isLightBase;
        const usePattern = activeBg.pattern !== false;
        const intensity = typeof activeBg.intensity === 'number' ? activeBg.intensity : 72;
        return {
          mode: 'pattern-gradient' as const,
          gradientCss,
          isDark,
          usePattern,
          patternUrl: activeBg.patternUrl || PATTERN_SVG_URL,
          intensity,
        };
      }

      if (presetVariant && presetVariant.wallpaperColors.length > 0) {
        return {
          mode: 'pattern-gradient' as const,
          gradientCss: buildMeshGradient(presetVariant.wallpaperColors, 135),
          isDark: !isLightBase,
          usePattern: true,
          patternUrl: preset?.patternUrl || PATTERN_SVG_URL,
          intensity:
            typeof activeBg?.intensity === 'number'
              ? activeBg.intensity
              : Math.round((presetVariant.patternOpacity ?? 0.55) * 100),
        };
      }

      const defaultColors =
        resolvedBase === 'day'
          ? ['#dbddbb', '#6ba587', '#d5d88d', '#88b884']
          : resolvedBase === 'light'
          ? ['#b1e0fa', '#82b0d8', '#a0d8e8', '#e5f0f8']
          : resolvedBase === 'tinted'
          ? ['#1e3557', '#182036', '#1c4352', '#16263a']
          : ['#fec496', '#dd6cb9', '#962fbf', '#4f5bd5'];

      const defaultIntensity =
        typeof activeBg?.intensity === 'number'
          ? activeBg.intensity
          : isLightBase
          ? 42
          : isTinted
          ? 40
          : 55;

      return {
        mode: 'pattern-gradient' as const,
        gradientCss: buildMeshGradient(defaultColors, 135),
        isDark: !isLightBase,
        usePattern: true,
        patternUrl: PATTERN_SVG_URL,
        intensity: defaultIntensity,
      };
    }, [activeBg, activePresetId, isLightBase, isTinted, resolvedBase]);

    const normalizedOpacity = Math.max(0, Math.min(1, resolvedLayer.intensity / 100));
    const effectivePatternUrl =
      resolvedLayer.mode === 'image' ? PATTERN_SVG_URL : resolvedLayer.patternUrl;
    const isCustomPattern = effectivePatternUrl !== PATTERN_SVG_URL;
    const resolvedPatternSize = (() => {
      if (!isCustomPattern) return patternSize;
      const numeric = parseFloat(patternSize);
      if (!Number.isFinite(numeric)) return '260px auto';
      return `${Math.round(numeric * 0.58)}px auto`;
    })();

    if (resolvedLayer.mode === 'image') {
      return (
        <div
          aria-hidden="true"
          className={className}
          style={{
            backgroundColor: '#000000',
            ...style,
          }}
        >
          <div
            style={{
              position: 'absolute',
              inset: 0,
              backgroundImage: `url(${resolvedLayer.imageUrl})`,
              backgroundSize: 'cover',
              backgroundPosition: 'center',
              filter: resolvedLayer.blur ? 'blur(18px)' : undefined,
              transform: resolvedLayer.blur ? 'scale(1.08)' : undefined,
            }}
          />
          {!isLightBase && (
            <div
              style={{
                position: 'absolute',
                inset: 0,
                backgroundColor: `rgba(0, 0, 0, ${0.22 * normalizedOpacity})`,
              }}
            />
          )}
        </div>
      );
    }

    if (resolvedLayer.mode === 'solid') {
      return (
        <div
          aria-hidden="true"
          className={className}
          style={{
            backgroundColor: resolvedLayer.color,
            ...style,
          }}
        >
          {resolvedLayer.usePattern && (
            <div
              style={{
                position: 'absolute',
                inset: 0,
                backgroundImage: `url("${effectivePatternUrl}")`,
                backgroundRepeat: 'repeat',
                backgroundSize: resolvedPatternSize,
                backgroundPosition: patternPosition,
                filter: resolvedLayer.isDarkSurface ? 'invert(1)' : undefined,
                mixBlendMode: resolvedLayer.isDarkSurface ? 'soft-light' : 'multiply',
                opacity: resolvedLayer.isDarkSurface
                  ? Math.max(0.06, normalizedOpacity * 0.45)
                  : Math.max(0.05, normalizedOpacity * 0.25),
              }}
            />
          )}
        </div>
      );
    }

    if (resolvedLayer.isDark && !isTinted) {
      const darkBase = increaseContrast ? '#141418' : '#08080a';
      return (
        <div
          aria-hidden="true"
          className={className}
          style={{
            backgroundColor: darkBase,
            ...style,
          }}
        >
          {resolvedLayer.usePattern ? (
            <div
              style={{
                position: 'absolute',
                inset: 0,
                background: resolvedLayer.gradientCss,
                opacity: Math.max(0.08, normalizedOpacity),
                WebkitMaskImage: `url("${effectivePatternUrl}")`,
                maskImage: `url("${effectivePatternUrl}")`,
                WebkitMaskRepeat: 'repeat',
                maskRepeat: 'repeat',
                WebkitMaskSize: resolvedPatternSize,
                maskSize: resolvedPatternSize,
                WebkitMaskPosition: patternPosition,
                maskPosition: patternPosition,
              }}
            />
          ) : (
            <div
              style={{
                position: 'absolute',
                inset: 0,
                background: resolvedLayer.gradientCss,
                opacity: Math.max(0.15, normalizedOpacity),
              }}
            />
          )}
        </div>
      );
    }

    return (
      <div
        aria-hidden="true"
        className={className}
        style={{
          background: resolvedLayer.gradientCss,
          ...style,
        }}
      >
        {resolvedLayer.usePattern && (
          <div
            style={{
              position: 'absolute',
              inset: 0,
              backgroundImage: `url("${effectivePatternUrl}")`,
              backgroundRepeat: 'repeat',
              backgroundSize: resolvedPatternSize,
              backgroundPosition: patternPosition,
              filter: isTinted || resolvedLayer.isDark ? 'invert(1)' : undefined,
              mixBlendMode: isTinted || resolvedLayer.isDark ? 'soft-light' : 'overlay',
              opacity: isTinted
                ? Math.max(0.08, normalizedOpacity * 0.55)
                : Math.max(0.08, normalizedOpacity * 0.65),
            }}
          />
        )}
      </div>
    );
  }
);
