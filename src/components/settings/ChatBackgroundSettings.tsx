import React, { useRef, useState } from 'react';
import { motion } from 'framer-motion';
import { useTranslation } from 'react-i18next';
import { Upload, Palette, RotateCcw, Check } from 'lucide-react';
import { useChatStore } from '../../store/useChatStore';
import { resolveTgBaseTheme } from '../../theme';
import {
  TG_SOLID_COLORS,
  TG_WALLPAPER_PRESETS,
  blendHexColors,
  getTintedWallpaperColorsForAccent,
} from '../../themes/tgWebKPresets';
import { MD3, Block, M3Switch, SectionHeader } from './SettingsShared';

export const ChatBackgroundSettings: React.FC = () => {
  const { t } = useTranslation();
  const chatBackground = useChatStore((s) => s.chatBackground);
  const setChatBackground = useChatStore((s) => s.setChatBackground);
  const currentTheme = useChatStore((s) => s.currentTheme);
  const chatColor = useChatStore((s) => s.chatColor);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const colorInputRef = useRef<HTMLInputElement>(null);
  const [showColorPicker, setShowColorPicker] = useState(false);

  const baseTheme = resolveTgBaseTheme(currentTheme);
  const isTinted = baseTheme === 'tinted';
  const isImageWallpaper = chatBackground?.type === 'image';

  const applySolidColor = (hex: string) => {
    let finalHex = hex;
    if (isTinted) {
      const targetColors = getTintedWallpaperColorsForAccent(chatColor || '#3685FA');
      finalHex = blendHexColors(targetColors[0], hex, 0.82);
    }
    setChatBackground({
      type: 'color',
      value: finalHex,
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

  const handleReset = () => {
    setChatBackground(null);
    setShowColorPicker(false);
  };

  return (
    <motion.div
      initial={{ opacity: 0 }}
      animate={{ opacity: 1 }}
      transition={{ duration: 0.18 }}
      style={{ display: 'flex', flexDirection: 'column', gap: 14, paddingBottom: 32 }}
    >
      <Block>
        <button
          type="button"
          onClick={() => fileInputRef.current?.click()}
          aria-label={t('settings.upload_wallpaper', 'Загрузить обои')}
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
            color: 'var(--accent-text, var(--accent-color, #8774E1))',
            fontSize: 14.5,
            fontWeight: 500,
            textAlign: 'left',
            transition: 'background-color 140ms ease',
          }}
          onMouseEnter={(e) => (e.currentTarget.style.backgroundColor = 'var(--surface-hover)')}
          onMouseLeave={(e) => (e.currentTarget.style.backgroundColor = 'transparent')}
        >
          <Upload size={19} />
          <span>{t('settings.upload_wallpaper', 'Загрузить обои')}</span>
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
          aria-label={t('settings.set_color', 'Установить цвет')}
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
            color: 'var(--accent-text, var(--accent-color, #8774E1))',
            fontSize: 14.5,
            fontWeight: 500,
            textAlign: 'left',
            transition: 'background-color 140ms ease',
          }}
          onMouseEnter={(e) => (e.currentTarget.style.backgroundColor = 'var(--surface-hover)')}
          onMouseLeave={(e) => (e.currentTarget.style.backgroundColor = 'transparent')}
        >
          <Palette size={19} />
          <span>{t('settings.set_color', 'Установить цвет')}</span>
        </button>

        <button
          type="button"
          onClick={handleReset}
          aria-label={t('settings.reset_wallpaper', 'Сбросить настройки')}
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
            color: 'var(--accent-text, var(--accent-color, #8774E1))',
            fontSize: 14.5,
            fontWeight: 500,
            textAlign: 'left',
            transition: 'background-color 140ms ease',
          }}
          onMouseEnter={(e) => (e.currentTarget.style.backgroundColor = 'var(--surface-hover)')}
          onMouseLeave={(e) => (e.currentTarget.style.backgroundColor = 'transparent')}
        >
          <RotateCcw size={19} />
          <span>{t('settings.reset_wallpaper', 'Сбросить настройки')}</span>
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
                const isSelected = chatBackground?.type === 'color' && chatBackground.value.toLowerCase() === hex.toLowerCase();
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
                      border: isSelected ? '2.5px solid var(--accent-color, #8774E1)' : '1px solid var(--border-color)',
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
                style={{ display: 'none' }}
              />
            </button>
          </Block>
        </div>
      )}

      <div>
        <SectionHeader title={t('settings.wallpaper_gallery', 'Готовые фоны')} />
        <div
          style={{
            display: 'grid',
            gridTemplateColumns: 'repeat(3, 1fr)',
            gap: 8,
            padding: '0 8px',
          }}
        >
          {TG_WALLPAPER_PRESETS.map((wp) => {
            const gradientValue =
              wp.colors.length > 1
                ? `linear-gradient(${wp.angle ?? 135}deg, ${wp.colors.join(', ')})`
                : wp.colors[0];
            const isSelected = chatBackground?.type === 'gradient' && chatBackground.value === gradientValue;
            return (
              <button
                key={wp.id}
                type="button"
                onClick={() =>
                  setChatBackground({
                    type: 'gradient',
                    value: gradientValue,
                    blur: false,
                  })
                }
                aria-label={wp.id}
                aria-pressed={isSelected}
                style={{
                  position: 'relative',
                  width: '100%',
                  aspectRatio: '3 / 4',
                  borderRadius: 12,
                  background: gradientValue,
                  border: isSelected ? '2.5px solid var(--accent-color, #8774E1)' : '1px solid var(--border-color)',
                  cursor: 'pointer',
                  overflow: 'hidden',
                  outline: 'none',
                  padding: 0,
                }}
              >
                {isSelected && (
                  <div
                    style={{
                      position: 'absolute',
                      top: 8,
                      right: 8,
                      width: 24,
                      height: 24,
                      borderRadius: '50%',
                      backgroundColor: 'var(--accent-color, #8774E1)',
                      color: '#ffffff',
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'center',
                      boxShadow: '0 2px 6px rgba(0,0,0,0.35)',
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
