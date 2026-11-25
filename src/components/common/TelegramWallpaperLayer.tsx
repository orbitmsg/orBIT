import React, { memo, useMemo } from 'react';
import { useChatStore, type ChatBackgroundConfig } from '../../store/useChatStore';
import { resolveTgBaseTheme, type ThemeId } from '../../theme';
import { TG_CHAT_THEMES, hexToRgbTuple } from '../../themes/tgWebKPresets';

const PATTERN_SVG_URL = './assets/tg-pattern.svg';

const TWALLPAPER_POSITIONS = [
  { x: 0.8, y: 0.1 },
  { x: 0.35, y: 0.25 },
  { x: 0.2, y: 0.9 },
  { x: 0.65, y: 0.75 },
];

const gradientCache = new Map<string, string>();

function buildSwirlGradientDataUrl(colors: string[]): string | null {
  if (typeof document === 'undefined' || !colors || colors.length < 2) {
    return null;
  }
  const normalized = colors.slice(0, 4);
  const key = normalized.join(',');
  const cached = gradientCache.get(key);
  if (cached) return cached;

  const size = 32;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');
  if (!ctx) return null;

  const rgb = normalized.map((hex) => hexToRgbTuple(hex));
  const imgData = ctx.createImageData(size, size);
  const pixels = imgData.data;
  let offset = 0;

  for (let y = 0; y < size; y++) {
    const directPixelY = y / size;
    const centerDistanceY = directPixelY - 0.5;
    const centerDistanceY2 = centerDistanceY * centerDistanceY;

    for (let x = 0; x < size; x++) {
      const directPixelX = x / size;
      const centerDistanceX = directPixelX - 0.5;
      const centerDistance = Math.sqrt(centerDistanceX * centerDistanceX + centerDistanceY2);

      const swirlFactor = 0.35 * centerDistance;
      const theta = swirlFactor * swirlFactor * 0.8 * 8;
      const sinTheta = Math.sin(theta);
      const cosTheta = Math.cos(theta);

      const pixelX = Math.max(0, Math.min(1, 0.5 + centerDistanceX * cosTheta - centerDistanceY * sinTheta));
      const pixelY = Math.max(0, Math.min(1, 0.5 + centerDistanceX * sinTheta + centerDistanceY * cosTheta));

      let distanceSum = 0;
      let r = 0;
      let g = 0;
      let b = 0;

      for (let i = 0; i < rgb.length; i++) {
        const dx = pixelX - TWALLPAPER_POSITIONS[i].x;
        const dy = pixelY - TWALLPAPER_POSITIONS[i].y;
        let distance = Math.max(0, 0.9 - Math.sqrt(dx * dx + dy * dy));
        distance = distance * distance * distance * distance;
        distanceSum += distance;
        r += (distance * rgb[i][0]) / 255;
        g += (distance * rgb[i][1]) / 255;
        b += (distance * rgb[i][2]) / 255;
      }

      if (distanceSum > 0) {
        pixels[offset++] = Math.round((r / distanceSum) * 255);
        pixels[offset++] = Math.round((g / distanceSum) * 255);
        pixels[offset++] = Math.round((b / distanceSum) * 255);
      } else {
        pixels[offset++] = rgb[0][0];
        pixels[offset++] = rgb[0][1];
        pixels[offset++] = rgb[0][2];
      }
      pixels[offset++] = 255;
    }
  }

  ctx.putImageData(imgData, 0, 0);
  const url = canvas.toDataURL('image/png');
  gradientCache.set(key, url);
  return url;
}

function buildMeshGradient(colors: string[], angle = 135): string {
  if (!colors || colors.length === 0) {
    return 'linear-gradient(135deg, #181818, #141416)';
  }
  if (colors.length === 1) {
    return colors[0];
  }
  const swirlUrl = buildSwirlGradientDataUrl(colors);
  if (swirlUrl) {
    return `url("${swirlUrl}") center / cover no-repeat`;
  }
  return `linear-gradient(${angle}deg, ${colors.join(', ')})`;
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
    const resolvedPatternSize = patternSize;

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
