import React, { useRef, useState } from 'react';
import { motion } from 'framer-motion';
import { useTranslation } from 'react-i18next';
import { Upload, Palette, RotateCcw, Check } from 'lucide-react';
import { useChatStore } from '../../store/useChatStore';
import { resolveTgBaseTheme } from '../../theme';
import {
  TG_SOLID_COLORS,
  TG_WALLPAPER_PRESETS,
  TG_PATTERN_OPTIONS,
  TG_IMAGE_WALLPAPERS,
  blendHexColors,
  getTintedWallpaperColorsForAccent,
} from '../../themes/tgWebKPresets';
import { MD3, Block, M3Switch, SectionHeader } from './SettingsShared';
import { BubbleSlider } from './AppearanceSettings';
import { TelegramWallpaperLayer } from '../common/TelegramWallpaperLayer';
import { useHorizontalScroll } from '../../utils/horizontalScroll';

const PATTERN_PREVIEW_POSITIONS = [
  '12% 18%',
  '64% 12%',
  '28% 72%',
  '82% 45%',
  '45% 24%',
  '16% 86%',
  '74% 78%',
  '38% 54%',
  '90% 15%',
  '20% 42%',
  '56% 88%',
  '8% 64%',
];

export const ChatBackgroundSettings: React.FC = () => {
  const { t, i18n } = useTranslation();
  const isRu = (i18n.language || '').toLowerCase().startsWith('ru');
  const chatBackground = useChatStore((s) => s.chatBackground);
  const setChatBackground = useChatStore((s) => s.setChatBackground);
  const currentTheme = useChatStore((s) => s.currentTheme);
  const chatColor = useChatStore((s) => s.chatColor);
  const tgThemePresetId = useChatStore((s) => s.tgThemePresetId);
  const setTgThemePresetId = useChatStore((s) => s.setTgThemePresetId);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const colorInputRef = useRef<HTMLInputElement>(null);
  const patternStripRef = useRef<HTMLDivElement>(null);
  const patternScrollHandlers = useHorizontalScroll(patternStripRef, []);
  const [showColorPicker, setShowColorPicker] = useState(false);

  const baseTheme = resolveTgBaseTheme(currentTheme);
  const isTinted = baseTheme === 'tinted';
  const isLightBase = baseTheme === 'day' || baseTheme === 'light';
  const isImageWallpaper = chatBackground?.type === 'image';
  const currentIntensity =
    typeof chatBackground?.intensity === 'number'
      ? chatBackground.intensity
      : isLightBase
      ? 45
      : 72;

  const activePatternUrl = chatBackground?.patternUrl || './assets/tg-pattern.svg';

  const applyPatternUrl = (url: string) => {
    if (chatBackground && chatBackground.type !== 'image') {
      setChatBackground({
        ...chatBackground,
        pattern: true,
        patternUrl: url,
      });
      return;
    }
    const colors = isLightBase
      ? ['#dbddbb', '#6ba587', '#d5d88d', '#88b884']
      : isTinted
      ? getTintedWallpaperColorsForAccent(chatColor || '#3685FA')
      : ['#4f5bd5', '#962fbf', '#dd6cb9', '#fec496'];
    const gradientValue = `linear-gradient(135deg, ${colors.join(', ')})`;
    setChatBackground({
      type: 'gradient',
      value: gradientValue,
      colors,
      pattern: true,
      patternUrl: url,
      dark: !isLightBase,
      intensity: currentIntensity,
      blur: false,
      angle: 135,
    });
  };

  const applySolidColor = (hex: string) => {
    let finalHex = hex;
    if (isTinted) {
      const targetColors = getTintedWallpaperColorsForAccent(chatColor || '#3685FA');
      finalHex = blendHexColors(targetColors[0], hex, 0.82);
    }
    setChatBackground({
      type: 'color',
      value: finalHex,
      pattern: true,
      dark: !isLightBase,
      intensity: currentIntensity,
      blur: false,
    });
  };

  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      const result = reader.result as string;
      if (result) {
        setChatBackground({
          type: 'image',
          value: result,
          intensity: currentIntensity,
          blur: Boolean(chatBackground?.blur),
        });
      }
    };
    reader.readAsDataURL(file);
    e.target.value = '';
  };

  const handleToggleBlur = () => {
    if (!chatBackground || chatBackground.type !== 'image') return;
    setChatBackground({
      ...chatBackground,
      blur: !chatBackground.blur,
    });
  };

  const handleIntensityChange = (nextIntensity: number) => {
    if (chatBackground) {
      setChatBackground({
        ...chatBackground,
        intensity: nextIntensity,
      });
    } else {
      setChatBackground({
        type: 'default',
        value: '',
        pattern: true,
        dark: !isLightBase,
        intensity: nextIntensity,
        blur: false,
      });
    }
  };

  const handleReset = () => {
    setChatBackground(null);
    if (tgThemePresetId) {
      setTgThemePresetId('');
    }
    setShowColorPicker(false);
  };

  return (
    <motion.div
      initial={{ opacity: 0 }}
      animate={{ opacity: 1 }}
      transition={{ duration: 0.18 }}
      style={{ display: 'flex', flexDirection: 'column', gap: 14, paddingBottom: 32 }}
    >
      <Block style={{ padding: '4px 0 6px' }}>
        <button
          type="button"
          onClick={() => fileInputRef.current?.click()}
          aria-label={t('settings.upload_wallpaper', 'Загрузить изображение')}
          style={{
            display: 'flex',
            alignItems: 'center',
            gap: 14,
            padding: '11px 16px',
            margin: '1px 6px',
            width: 'calc(100% - 12px)',
            borderRadius: 12,
            backgroundColor: 'transparent',
            border: 'none',
            outline: 'none',
            cursor: 'pointer',
            color: MD3.onSurface,
            fontSize: 14.5,
            fontWeight: 500,
            textAlign: 'left',
            transition: 'background-color 140ms ease',
          }}
          onMouseEnter={(e) => (e.currentTarget.style.backgroundColor = 'var(--surface-hover)')}
          onMouseLeave={(e) => (e.currentTarget.style.backgroundColor = 'transparent')}
        >
          <Upload size={19} color={MD3.onSurfaceVar} />
          <span>{t('settings.upload_wallpaper', 'Загрузить изображение')}</span>
          <input
            ref={fileInputRef}
            type="file"
            accept="image/png,image/jpeg,image/webp"
            onChange={handleFileChange}
            style={{ display: 'none' }}
          />
        </button>

        <button
          type="button"
          onClick={() => setShowColorPicker((v) => !v)}
          aria-label={t('settings.set_color', 'Задать цвет')}
          style={{
            display: 'flex',
            alignItems: 'center',
            gap: 14,
            padding: '11px 16px',
            margin: '1px 6px',
            width: 'calc(100% - 12px)',
            borderRadius: 12,
            backgroundColor: 'transparent',
            border: 'none',
            outline: 'none',
            cursor: 'pointer',
            color: MD3.onSurface,
            fontSize: 14.5,
            fontWeight: 500,
            textAlign: 'left',
            transition: 'background-color 140ms ease',
          }}
          onMouseEnter={(e) => (e.currentTarget.style.backgroundColor = 'var(--surface-hover)')}
          onMouseLeave={(e) => (e.currentTarget.style.backgroundColor = 'transparent')}
        >
          <Palette size={19} color={MD3.onSurfaceVar} />
          <span>{t('settings.set_color', 'Задать цвет')}</span>
        </button>

        <button
          type="button"
          onClick={handleReset}
          aria-label={t('settings.reset_wallpaper', 'Восстановить по умолчанию')}
          style={{
            display: 'flex',
            alignItems: 'center',
            gap: 14,
            padding: '11px 16px',
            margin: '1px 6px',
            width: 'calc(100% - 12px)',
            borderRadius: 12,
            backgroundColor: 'transparent',
            border: 'none',
            outline: 'none',
            cursor: 'pointer',
            color: MD3.onSurface,
            fontSize: 14.5,
            fontWeight: 500,
            textAlign: 'left',
            transition: 'background-color 140ms ease',
          }}
          onMouseEnter={(e) => (e.currentTarget.style.backgroundColor = 'var(--surface-hover)')}
          onMouseLeave={(e) => (e.currentTarget.style.backgroundColor = 'transparent')}
        >
          <RotateCcw size={19} color={MD3.onSurfaceVar} />
          <span>{t('settings.reset_wallpaper', 'Восстановить по умолчанию')}</span>
        </button>

        <div
          style={{
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            padding: '10px 16px',
            margin: '1px 6px',
            opacity: isImageWallpaper ? 1 : 0.45,
          }}
        >
          <span style={{ fontSize: 14.5, fontWeight: 500, color: MD3.onSurface }}>
            {t('settings.wallpaper_blur', 'Размытие')}
          </span>
          <M3Switch
            checked={Boolean(isImageWallpaper && chatBackground?.blur)}
            onChange={handleToggleBlur}
            disabled={!isImageWallpaper}
          />
        </div>

        <div style={{ paddingTop: 4 }}>
          <BubbleSlider
            label={t('settings.pattern_intensity', 'Яркость узора')}
            labelColor={MD3.onSurface}
            value={currentIntensity}
            onChange={handleIntensityChange}
            onChangeCommitted={handleIntensityChange}
            min={0}
            max={100}
            step={1}
            valuePlacement="right"
            formatValue={(v) => `${v}`}
            ariaLabel={t('settings.pattern_intensity', 'Яркость узора')}
          />
        </div>
      </Block>

      {showColorPicker && (
        <div>
          <SectionHeader title={t('settings.solid_colors', 'Однотонный фон')} />
          <Block style={{ padding: '14px' }}>
            <div
              style={{
                display: 'grid',
                gridTemplateColumns: 'repeat(4, 1fr)',
                gap: 8,
                marginBottom: 12,
              }}
            >
              {TG_SOLID_COLORS.map((hex) => {
                const isSelected =
                  chatBackground?.type === 'color' &&
                  chatBackground.value.toLowerCase() === hex.toLowerCase();
                return (
                  <button
                    key={hex}
                    type="button"
                    onClick={() => applySolidColor(hex)}
                    aria-label={hex}
                    style={{
                      height: 52,
                      borderRadius: 10,
                      backgroundColor: hex,
                      border: isSelected
                        ? '2.5px solid var(--accent-color, #8774E1)'
                        : '1px solid var(--border-color)',
                      cursor: 'pointer',
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'center',
                      outline: 'none',
                    }}
                  >
                    {isSelected && <Check size={18} color="#ffffff" strokeWidth={3} />}
                  </button>
                );
              })}
            </div>
            <button
              type="button"
              onClick={() => colorInputRef.current?.click()}
              aria-label={t('settings.custom_color', 'Свой цвет')}
              style={{
                width: '100%',
                padding: '9px 14px',
                borderRadius: 10,
                backgroundColor: 'var(--surface-container-soft)',
                border: '1px solid var(--border-color)',
                color: MD3.onSurface,
                fontSize: 13.5,
                fontWeight: 500,
                cursor: 'pointer',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                gap: 8,
              }}
            >
              <Palette size={16} />
              <span>{t('settings.custom_color', 'Свой цвет')}</span>
              <input
                ref={colorInputRef}
                type="color"
                value={chatBackground?.type === 'color' ? chatBackground.value : '#1e3557'}
                onChange={(e) => applySolidColor(e.target.value)}
                aria-label={t('settings.custom_color', 'Свой цвет')}
                style={{ display: 'none' }}
              />
            </button>
          </Block>
        </div>
      )}

      <div>
        <SectionHeader title={t('settings.patterns_section_title', 'Узор Telegram')} />
        <Block style={{ padding: '10px 0 8px' }}>
          <div
            ref={patternStripRef}
            className="no-scrollbar"
            {...patternScrollHandlers}
            style={{
              display: 'flex',
              gap: 8,
              overflowX: 'auto',
              touchAction: 'pan-x',
              padding: '2px 14px 4px',
            }}
          >
            {TG_PATTERN_OPTIONS.map((pat) => {
              const isSelected = activePatternUrl === pat.url && chatBackground?.type !== 'image';
              const label = isRu ? pat.labelRu : pat.labelEn;
              const previewColors = isLightBase
                ? ['#dbddbb', '#6ba587', '#d5d88d', '#88b884']
                : ['#4f5bd5', '#962fbf', '#dd6cb9', '#fec496'];
              return (
                <button
                  key={pat.id}
                  type="button"
                  onClick={() => applyPatternUrl(pat.url)}
                  aria-label={label}
                  aria-pressed={isSelected}
                  style={{
                    all: 'unset',
                    cursor: 'pointer',
                    display: 'flex',
                    flexDirection: 'column',
                    alignItems: 'center',
                    gap: 5,
                    flexShrink: 0,
                  }}
                >
                  <div
                    style={{
                      position: 'relative',
                      width: 68,
                      height: 82,
                      borderRadius: 12,
                      overflow: 'hidden',
                      border: isSelected
                        ? '2.5px solid var(--accent-color, #8774E1)'
                        : '1px solid var(--border-color)',
                      backgroundColor: '#09090b',
                    }}
                  >
                    <TelegramWallpaperLayer
                      overrideBackground={{
                        type: 'gradient',
                        value: `linear-gradient(135deg, ${previewColors.join(', ')})`,
                        colors: previewColors,
                        pattern: true,
                        patternUrl: pat.url,
                        dark: !isLightBase,
                        intensity: currentIntensity,
                        blur: false,
                        angle: 135,
                      }}
                      patternSize="160px auto"
                    />
                    {isSelected && (
                      <div
                        style={{
                          position: 'absolute',
                          top: 5,
                          right: 5,
                          zIndex: 2,
                          width: 18,
                          height: 18,
                          borderRadius: '50%',
                          backgroundColor: 'var(--accent-color, #8774E1)',
                          color: '#ffffff',
                          display: 'flex',
                          alignItems: 'center',
                          justifyContent: 'center',
                        }}
                      >
                        <Check size={11} strokeWidth={3} />
                      </div>
                    )}
                  </div>
                  <span
                    style={{
                      fontSize: 11,
                      fontWeight: isSelected ? 600 : 500,
                      color: isSelected ? 'var(--accent-text, var(--accent-color, #8774E1))' : MD3.onSurfaceVar,
                      whiteSpace: 'nowrap',
                    }}
                  >
                    {label}
                  </span>
                </button>
              );
            })}
          </div>
        </Block>
      </div>

      <div>
        <SectionHeader title={t('settings.photo_wallpapers_section_title', 'Обои Telegram')} />
        <div
          style={{
            display: 'grid',
            gridTemplateColumns: 'repeat(3, 1fr)',
            gap: 6,
            padding: '0 8px',
            marginBottom: 4,
          }}
        >
          {TG_IMAGE_WALLPAPERS.map((imgWp) => {
            const isSelected = chatBackground?.type === 'image' && chatBackground.value === imgWp.url;
            const label = isRu ? imgWp.labelRu : imgWp.labelEn;
            return (
              <button
                key={imgWp.id}
                type="button"
                onClick={() =>
                  setChatBackground({
                    type: 'image',
                    value: imgWp.url,
                    intensity: currentIntensity,
                    blur: Boolean(chatBackground?.blur),
                  })
                }
                aria-label={label}
                aria-pressed={isSelected}
                style={{
                  position: 'relative',
                  width: '100%',
                  aspectRatio: '3 / 4',
                  borderRadius: 10,
                  border: isSelected
                    ? '2.5px solid var(--accent-color, #8774E1)'
                    : '1px solid var(--border-color)',
                  cursor: 'pointer',
                  overflow: 'hidden',
                  outline: 'none',
                  padding: 0,
                  backgroundColor: '#09090b',
                }}
              >
                <TelegramWallpaperLayer
                  overrideBackground={{
                    type: 'image',
                    value: imgWp.url,
                    intensity: currentIntensity,
                    blur: isSelected ? Boolean(chatBackground?.blur) : false,
                  }}
                />
                {isSelected && (
                  <div
                    style={{
                      position: 'absolute',
                      top: 8,
                      right: 8,
                      zIndex: 2,
                      width: 24,
                      height: 24,
                      borderRadius: '50%',
                      backgroundColor: 'var(--accent-color, #8774E1)',
                      color: '#ffffff',
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'center',
                      boxShadow: '0 2px 6px rgba(0,0,0,0.4)',
                    }}
                  >
                    <Check size={14} strokeWidth={3} />
                  </div>
                )}
              </button>
            );
          })}
        </div>
      </div>

      <div>
        <SectionHeader title={t('settings.wallpapers_section_title', 'Цвета, градиенты и узоры')} />
        <div
          style={{
            display: 'grid',
            gridTemplateColumns: 'repeat(3, 1fr)',
            gap: 6,
            padding: '0 8px',
          }}
        >
          {TG_WALLPAPER_PRESETS.map((wp, idx) => {
            const gradientValue =
              wp.colors.length > 1
                ? `linear-gradient(${wp.angle ?? 135}deg, ${wp.colors.join(', ')})`
                : wp.colors[0];
            const isSelected =
              chatBackground?.type === 'gradient' && chatBackground.value === gradientValue;
            const wpIntensity = Math.round((wp.patternOpacity ?? 0.72) * 100);
            const tileBgConfig = {
              type: 'gradient' as const,
              value: gradientValue,
              colors: wp.colors,
              pattern: true,
              patternUrl: wp.patternUrl,
              dark: wp.dark ?? true,
              intensity: wpIntensity,
              blur: false,
              angle: wp.angle ?? 135,
            };

            return (
              <button
                key={wp.id}
                type="button"
                onClick={() =>
                  setChatBackground({
                    type: 'gradient',
                    value: gradientValue,
                    colors: wp.colors,
                    pattern: true,
                    patternUrl: wp.patternUrl,
                    dark: wp.dark ?? true,
                    intensity: isSelected ? currentIntensity : wpIntensity,
                    blur: false,
                    angle: wp.angle ?? 135,
                  })
                }
                aria-label={wp.id}
                aria-pressed={isSelected}
                style={{
                  position: 'relative',
                  width: '100%',
                  aspectRatio: '3 / 4',
                  borderRadius: 10,
                  border: isSelected
                    ? '2.5px solid var(--accent-color, #8774E1)'
                    : '1px solid var(--border-color)',
                  cursor: 'pointer',
                  overflow: 'hidden',
                  outline: 'none',
                  padding: 0,
                  backgroundColor: '#09090b',
                }}
              >
                <TelegramWallpaperLayer
                  overrideBackground={tileBgConfig}
                  patternSize="260px auto"
                  patternPosition={PATTERN_PREVIEW_POSITIONS[idx % PATTERN_PREVIEW_POSITIONS.length]}
                />
                {isSelected && (
                  <div
                    style={{
                      position: 'absolute',
                      top: 8,
                      right: 8,
                      zIndex: 2,
                      width: 24,
                      height: 24,
                      borderRadius: '50%',
                      backgroundColor: 'var(--accent-color, #8774E1)',
                      color: '#ffffff',
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'center',
                      boxShadow: '0 2px 6px rgba(0,0,0,0.4)',
                    }}
                  >
                    <Check size={14} strokeWidth={3} />
                  </div>
                )}
              </button>
            );
          })}
        </div>
      </div>
    </motion.div>
  );
};
