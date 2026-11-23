import React, { useState, useEffect, useRef } from 'react';
import { motion } from 'framer-motion';
import { Loader2 } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { securityService } from '../../services/securityService';
import { orbitaKeyService } from '../../services/orbitaKeyService';
import { OrbitIcon } from '../common/OrbitBrand';

interface AppLockScreenProps {
  onUnlocked: () => void;
}

export const AppLockScreen: React.FC<AppLockScreenProps> = ({ onUnlocked }) => {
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
      className="fixed inset-0 z-[9998] flex items-center justify-center select-none"
      style={{
        backgroundColor: 'var(--bg-primary, #121212)',
        color: 'var(--text-main, #ffffff)',
        fontFamily: 'var(--main-font, inherit)',
      }}
    >
      <motion.div
        initial={{ opacity: 0, y: 15 }}
        animate={{ opacity: 1, y: 0 }}
        exit={{ opacity: 0, scale: 0.95 }}
        transition={{ duration: 0.2 }}
        className="flex flex-col items-center p-8 max-w-md w-full relative z-10"
      >
        <OrbitIcon size={110} className="mb-6 drop-shadow-md" />

        <h2 className="text-xl font-bold text-[var(--text-main)] text-center mb-6 select-none whitespace-nowrap">
          {t('appLock.enter_passcode_title', 'Введите код-пароль')}
        </h2>

        {isUsbMode ? (
          <div className="w-full max-w-[300px] flex flex-col items-center gap-3 py-2">
            <p className="text-sm font-medium text-[var(--text-main)] text-center">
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
              className="text-xs font-semibold cursor-pointer transition-colors text-[var(--accent-color, #7C3AED)] hover:underline"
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
              className="text-xs font-medium cursor-pointer text-[var(--text-dim)] hover:text-[var(--text-main)] transition-colors mt-2"
            >
              {t('appLock.back_to_passcode', 'Ввести код-пароль')}
            </button>
          </div>
        ) : (
          <form onSubmit={handleUnlock} className="w-full max-w-[300px] flex flex-col gap-4">
            <div className="relative w-full pt-6">
              <label
                onClick={() => inputRef.current?.focus()}
                className="absolute left-0 pointer-events-none transition-all duration-150 ease-out select-none"
                style={{
                  bottom: isFloating ? '32px' : '5px',
                  fontSize: isFloating ? '15px' : '16px',
                  fontWeight: isFloating ? 600 : 400,
                  color: isFloating
                    ? 'var(--accent-color, #7C3AED)'
                    : 'var(--text-dim, rgba(255, 255, 255, 0.45))',
                  letterSpacing: isFloating ? '0.02em' : 'normal',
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
                  className="w-full bg-transparent outline-none text-base pb-[5px] pt-4 text-[var(--text-main, #ffffff)] transition-colors"
                  style={{
                    border: 'none',
                    borderBottom: `2px solid ${
                      errorMsg
                        ? '#ef4444'
                        : isFocused
                        ? 'var(--accent-color, #7C3AED)'
                        : 'var(--border-color, rgba(255, 255, 255, 0.18))'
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
              className="w-full py-2.5 rounded-lg font-semibold text-sm transition-all cursor-pointer flex items-center justify-center gap-2 mt-2"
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

            <div className="flex flex-col items-center gap-2 mt-4 w-full">
              <button
                type="button"
                onClick={() => {
                  setIsUsbMode(true);
                  setUsbError('');
                }}
                aria-label={t('appLock.with_access_key', 'с помощью ключа доступа')}
                className="text-xs font-medium cursor-pointer text-[var(--text-dim)] hover:text-[var(--text-main)] transition-colors text-center"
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
                className={`text-xs font-medium transition-colors text-center ${
                  isHelloAvailable
                    ? 'cursor-pointer text-[var(--text-dim)] hover:text-[var(--text-main)]'
                    : 'cursor-not-allowed opacity-50 text-[var(--text-dim)]'
                }`}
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
