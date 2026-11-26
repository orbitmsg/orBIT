import React, { useState, useEffect, useRef } from 'react';
import { motion } from 'framer-motion';
import { Loader2 } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { securityService } from '../../services/securityService';
import { orbitaKeyService } from '../../services/orbitaKeyService';
import { TelegramWallpaperLayer } from '../common/TelegramWallpaperLayer';
import type { ChatBackgroundConfig } from '../../store/useChatStore';
import type { ThemeId } from '../../theme';

interface AppLockScreenProps {
  onUnlocked: () => void;
  overrideBackground?: ChatBackgroundConfig | null;
  overrideThemePresetId?: string;
  overrideTheme?: ThemeId;
}

export const AppLockScreen: React.FC<AppLockScreenProps> = ({
  onUnlocked,
  overrideBackground,
  overrideThemePresetId,
  overrideTheme,
}) => {
  const { t } = useTranslation();
  const [password, setPassword] = useState('');
  const [isFocused, setIsFocused] = useState(false);
  const [errorMsg, setErrorMsg] = useState('');
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [isUsbMode, setIsUsbMode] = useState(false);
  const [usbError, setUsbError] = useState('');
  const [isHelloAvailable, setIsHelloAvailable] = useState(false);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    let isMounted = true;
    const checkAvailability = async () => {
      try {
        let hasCam = false;
        if (typeof navigator !== 'undefined' && navigator.mediaDevices?.enumerateDevices) {
          const devices = await navigator.mediaDevices.enumerateDevices();
          hasCam = devices.some((d) => d.kind === 'videoinput');
        }
        if (!hasCam) {
          if (isMounted) setIsHelloAvailable(false);
          return;
        }
        if (typeof window !== 'undefined' && (window as any).orbita?.checkWindowsHello) {
          const res = await (window as any).orbita.checkWindowsHello();
          if (isMounted) {
            setIsHelloAvailable(Boolean(res?.available));
          }
          return;
        }
        if (isMounted) setIsHelloAvailable(false);
      } catch {
        if (isMounted) setIsHelloAvailable(false);
      }
    };
    checkAvailability();
    return () => {
      isMounted = false;
    };
  }, []);

  const handleUnlock = async (e?: React.FormEvent) => {
    if (e) e.preventDefault();
    if (!password || isSubmitting) return;

    setIsSubmitting(true);
    setErrorMsg('');

    const isValid = await securityService.verifyPassword(password);
    setIsSubmitting(false);

    if (isValid) {
      onUnlocked();
    } else {
      setErrorMsg(t('appLock.wrong_password', 'Неверный пароль. Попробуйте еще раз.'));
      setPassword('');
      inputRef.current?.focus();
    }
  };

  const handleWindowsHello = async () => {
    if (!isHelloAvailable || isSubmitting) return;
    setIsSubmitting(true);
    setErrorMsg('');
    try {
      if (typeof window !== 'undefined' && (window as any).orbita?.verifyWindowsHello) {
        const res = await (window as any).orbita.verifyWindowsHello(
          t('appLock.enter_passcode_title', 'Введите код-пароль')
        );
        if (res?.verified) {
          onUnlocked();
          return;
        } else if (res?.status && res.status !== 'Canceled') {
          setErrorMsg(t('appLock.wrong_password', 'Неверный пароль. Попробуйте еще раз.'));
        }
      }
    } catch {
      setErrorMsg(t('common.error', 'Ошибка'));
    } finally {
      setIsSubmitting(false);
    }
  };

  useEffect(() => {
    if (!isUsbMode) return;

    let isMounted = true;
    let timer: NodeJS.Timeout | null = null;

    const checkUsb = async () => {
      if (!isMounted) return;
      try {
        const res = await orbitaKeyService.scanForUsbKey();
        if (res.found && res.keyPayload) {
          if (!isMounted) return;
          const unlocked = await orbitaKeyService.verifyAndUnlock(res.keyPayload);
          if (unlocked) {
            onUnlocked();
            return;
          } else {
            setUsbError(t('appLock.usb_mode_invalid'));
          }
        }
      } catch {}

      if (isMounted) {
        timer = setTimeout(checkUsb, 500);
      }
    };

    checkUsb();

    return () => {
      isMounted = false;
      if (timer) clearTimeout(timer);
    };
  }, [isUsbMode, t, onUnlocked]);

  const handleManualFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setUsbError('');

    const res = await orbitaKeyService.parseKeyFile(file);
    if (res.success && res.payload) {
      const unlocked = await orbitaKeyService.verifyAndUnlock(res.payload);
      if (unlocked) {
        onUnlocked();
      } else {
        setUsbError(t('appLock.usb_mode_invalid'));
      }
    } else {
      setUsbError(t('appLock.usb_mode_invalid'));
    }
    if (e.target) e.target.value = '';
  };

  const isFloating = isFocused || password.length > 0;

  return (
    <div
      className="fixed inset-0 z-[9998] flex items-center justify-center select-none overflow-hidden"
      style={{
        backgroundColor: 'var(--bg-primary, #121212)',
        color: 'var(--text-main, #ffffff)',
        fontFamily: 'var(--main-font, inherit)',
      }}
    >
      <TelegramWallpaperLayer
        overrideBackground={overrideBackground}
        overrideThemePresetId={overrideThemePresetId}
        overrideTheme={overrideTheme}
      />

      <motion.div
        initial={{ opacity: 0, y: 12, scale: 0.98 }}
        animate={{ opacity: 1, y: 0, scale: 1 }}
        exit={{ opacity: 0, scale: 0.96 }}
        transition={{ duration: 0.22, ease: [0.2, 0, 0, 1] }}
        className="flex flex-col items-center p-7 sm:p-8 max-w-[360px] w-[calc(100%-32px)] relative z-10 rounded-[22px]"
        style={{
          backgroundColor: 'var(--tg-menu-bg, var(--settings-surface, var(--bg-secondary, rgba(24, 24, 28, 0.8))))',
          backdropFilter: 'var(--tg-menu-backdrop-filter, blur(40px)) saturate(1.35)',
          WebkitBackdropFilter: 'var(--tg-menu-backdrop-filter, blur(40px)) saturate(1.35)',
          border: '1px solid var(--border-color, rgba(255, 255, 255, 0.1))',
          boxShadow: 'var(--tg-menu-shadow, 0 20px 50px rgba(0, 0, 0, 0.35))',
        }}
      >
        <h2
          className="text-xl font-bold text-center mb-6 select-none whitespace-nowrap"
          style={{ color: 'var(--text-main)' }}
        >
          {t('appLock.enter_passcode_title', 'Введите код-пароль')}
        </h2>

        {isUsbMode ? (
          <div className="w-full flex flex-col items-center gap-3 py-2">
            <p className="text-sm font-medium text-center" style={{ color: 'var(--text-main)' }}>
              {t('appLock.search_key_on_storage', 'Поиск ключа на накопителе')}
            </p>

            {usbError && (
              <p className="text-xs text-red-400 text-center font-medium">
                {usbError}
              </p>
            )}

            <input
              type="file"
              ref={fileInputRef}
              onChange={handleManualFile}
              accept=".key,.json"
              className="hidden"
            />

            <button
              type="button"
              onClick={() => fileInputRef.current?.click()}
              aria-label={t('appLock.select_manually', 'Выбрать вручную')}
              className="text-xs font-semibold cursor-pointer transition-colors hover:underline border-0 bg-transparent"
              style={{ color: 'var(--accent-text, var(--accent-color, #7C3AED))' }}
            >
              {t('appLock.select_manually', 'Выбрать вручную')}
            </button>

            <button
              type="button"
              onClick={() => {
                setIsUsbMode(false);
                setUsbError('');
              }}
              aria-label={t('appLock.back_to_passcode', 'Ввести код-пароль')}
              className="text-xs font-medium cursor-pointer transition-colors mt-2 border-0 bg-transparent"
              style={{ color: 'var(--text-dim)' }}
            >
              {t('appLock.back_to_passcode', 'Ввести код-пароль')}
            </button>
          </div>
        ) : (
          <form onSubmit={handleUnlock} className="w-full flex flex-col gap-4">
            <div className="relative w-full pt-5">
              <label
                onClick={() => inputRef.current?.focus()}
                className="absolute left-0 pointer-events-none transition-all duration-150 ease-out select-none"
                style={{
                  bottom: isFloating ? '34px' : '7px',
                  fontSize: isFloating ? '13.5px' : '15.5px',
                  fontWeight: isFloating ? 600 : 400,
                  color: isFloating
                    ? 'var(--accent-text, var(--accent-color, #7C3AED))'
                    : 'var(--text-dim, rgba(255, 255, 255, 0.5))',
                  letterSpacing: isFloating ? '0.015em' : 'normal',
                }}
              >
                {t('appLock.passcode_label', 'Код-пароль')}
              </label>
              <div className="relative flex items-center w-full">
                <input
                  ref={inputRef}
                  type="password"
                  value={password}
                  onChange={(e) => {
                    setPassword(e.target.value);
                    if (errorMsg) setErrorMsg('');
                  }}
                  onFocus={() => setIsFocused(true)}
                  onBlur={() => setIsFocused(false)}
                  autoFocus
                  className="w-full bg-transparent outline-none text-base pb-[6px] pt-4 transition-colors"
                  style={{
                    color: 'var(--text-main, #ffffff)',
                    border: 'none',
                    borderBottom: `2px solid ${
                      errorMsg
                        ? '#ef4444'
                        : isFocused
                        ? 'var(--accent-color, #7C3AED)'
                        : 'var(--border-color, rgba(255, 255, 255, 0.22))'
                    }`,
                    fontFamily: 'var(--main-font, inherit)',
                  }}
                />
              </div>
            </div>

            {errorMsg && (
              <motion.p
                initial={{ opacity: 0, y: -4 }}
                animate={{ opacity: 1, y: 0 }}
                className="text-xs text-red-400 text-center font-medium"
              >
                {errorMsg}
              </motion.p>
            )}

            <button
              type="submit"
              disabled={!password || isSubmitting}
              aria-label={t('appLock.confirm_button', 'Подтвердить')}
              className="w-full py-2.5 rounded-xl font-semibold text-sm transition-all cursor-pointer flex items-center justify-center gap-2 mt-2 border-0"
              style={{
                backgroundColor: 'var(--accent-color, #7C3AED)',
                color: 'var(--accent-on-color, #ffffff)',
                opacity: !password || isSubmitting ? 0.6 : 1,
                fontFamily: 'var(--main-font, inherit)',
              }}
            >
              {isSubmitting && <Loader2 size={16} className="animate-spin" />}
              <span>{t('appLock.confirm_button', 'Подтвердить')}</span>
            </button>

            <div className="flex flex-col items-center gap-2 mt-2 w-full">
              <button
                type="button"
                onClick={() => {
                  setIsUsbMode(true);
                  setUsbError('');
                }}
                aria-label={t('appLock.with_access_key', 'с помощью ключа доступа')}
                className="text-xs font-medium cursor-pointer transition-colors text-center border-0 bg-transparent hover:underline"
                style={{ color: 'var(--text-dim)' }}
              >
                {t('appLock.with_access_key', 'с помощью ключа доступа')}
              </button>

              <button
                type="button"
                onClick={handleWindowsHello}
                disabled={!isHelloAvailable}
                aria-label={
                  isHelloAvailable
                    ? t('appLock.with_windows_hello', 'с помощью Windows Hello')
                    : t('appLock.with_windows_hello_unavailable', 'с помощью Windows Hello (Недоступно на вашем компьютере)')
                }
                className={`text-xs font-medium transition-colors text-center border-0 bg-transparent ${
                  isHelloAvailable
                    ? 'cursor-pointer hover:underline'
                    : 'cursor-not-allowed opacity-50'
                }`}
                style={{ color: 'var(--text-dim)' }}
              >
                {isHelloAvailable
                  ? t('appLock.with_windows_hello', 'с помощью Windows Hello')
                  : t('appLock.with_windows_hello_unavailable', 'с помощью Windows Hello (Недоступно на вашем компьютере)')}
              </button>
            </div>
          </form>
        )}
      </motion.div>
    </div>
  );
};
