import { useState, useEffect, useRef, Component, ReactNode, Suspense, lazy } from 'react';
import { ThemeProvider, CssBaseline } from '@mui/material';
import { AnimatePresence, motion } from 'framer-motion';
import md3Theme, { applyThemeToRoot, resolveThemeVars } from './theme';
import { useAuthStore } from './store/useAuthStore';
import { useChatStore } from './store/useChatStore';
import { sqliteStorage } from './services/sqliteStorage';
import { MainLayout } from './components/layout/MainLayout';
import { CenterToast } from './components/common/CenterToast';
import { TitleBar, isElectronApp } from './components/layout/TitleBar';

const AppLockScreen = lazy(() => import('./components/auth/AppLockScreen').then((m) => ({ default: m.AppLockScreen })));

const WelcomeScreen = lazy(() => import('./components/auth/WelcomeScreen').then((m) => ({ default: m.WelcomeScreen })));
const NicknameScreen = lazy(() => import('./components/auth/NicknameScreen').then((m) => ({ default: m.NicknameScreen })));
import { securityService } from './services/securityService';
import { ablyService } from './services/ablyService';
import './App.css';
import './i18n';
import { useTranslation } from 'react-i18next';
import { FONT_MAP } from './store/useChatStore';
import { useConnectionStore } from './store/useConnectionStore';
import { gatewayManager } from './services/gatewayManager';
import { requestNotificationPermission } from './utils/notification';
import { initAutoBackupListener } from './services/accountBackupService';
import { accountSyncService } from './services/accountSyncService';
import { useAccountStore } from './services/accountManager';
import { appVisibility } from './utils/appVisibility';
import { initializeIdentityKeys, replenishOneTimePreKeysIfNeeded } from './lib/identityKeys';
import { optimizeAvatarUrl } from './components/common/Avatar';
import { aivenRelayService } from './services/aivenRelayService';
import { prewarmTgsAnimations } from './components/chat/TgsPlayer';
import { preloadStaticEmojiImages, resolveStaticEmojiSource } from './components/chat/AnimatedEmoji';
import { initSpriteEngine, prewarmSpriteAndWebp, SPRITE_CELL_PX } from './services/tgsSpriteCache';
import { prewarmReactionEffects } from './utils/reactionBurst';
import { initTgRippleDelegate } from './utils/tgRipple';
import { DEFAULT_QUICK_REACTIONS } from './services/reactionHistory';
import { getAnimatedEmojis, getAnimatedEmojiByChar } from './lib/animated-emojis';
import { useToastStore } from './store/useToastStore';

appVisibility.init();
initTgRippleDelegate();

class ErrorBoundary extends Component<{ fallback: ReactNode; children: ReactNode }> {
  state = { hasError: false };
  static getDerivedStateFromError() { return { hasError: true }; }
  render() {
    if (this.state.hasError) return this.props.fallback;
    return this.props.children;
  }
}

const pageVariants = {
  initial: { opacity: 0 },
  animate: { opacity: 1, transition: { duration: 0.15 } },
  exit: { opacity: 0, transition: { duration: 0.15 } },
};

const AuthFlowOverlay: React.FC<{ isElectron: boolean; isOpen: boolean }> = ({ isElectron, isOpen }) => {
  const step = useAuthStore((s) => s.step);
  const isAddingSecondAccount = useAccountStore((s) => s.isAddingSecondAccount);
  const lastStepRef = useRef(step);
  const [shouldRender, setShouldRender] = useState(isOpen);
  const [isSlidIn, setIsSlidIn] = useState(false);

  if (step !== 'main') {
    lastStepRef.current = step;
  }

  const renderedStep = step !== 'main' ? step : lastStepRef.current;
  const showWelcome = isAddingSecondAccount || renderedStep === 'welcome';
  const showNickname = !isAddingSecondAccount && renderedStep === 'nickname';

  useEffect(() => {
    let raf1: number | null = null;
    let raf2: number | null = null;
    let timer: ReturnType<typeof setTimeout> | null = null;

    if (isOpen) {
      setShouldRender(true);
      raf1 = requestAnimationFrame(() => {
        raf2 = requestAnimationFrame(() => {
          setIsSlidIn(true);
        });
      });
    } else {
      setIsSlidIn(false);
      timer = setTimeout(() => {
        setShouldRender(false);
      }, 260);
    }

    return () => {
      if (raf1) cancelAnimationFrame(raf1);
      if (raf2) cancelAnimationFrame(raf2);
      if (timer) clearTimeout(timer);
    };
  }, [isOpen]);

  if (!shouldRender && !isOpen) return null;

  return (
    <div
      style={{
        position: 'fixed',
        top: isElectron ? '30px' : '0px',
        left: 0,
        right: 0,
        bottom: 0,
        zIndex: 500,
        backgroundColor: 'var(--bg-primary, #070708)',
        transform: isSlidIn ? 'translate3d(0, 0, 0)' : 'translate3d(100%, 0, 0)',
        transition: 'transform 0.24s cubic-bezier(0.2, 0, 0, 1)',
        willChange: 'transform',
        backfaceVisibility: 'hidden',
        WebkitBackfaceVisibility: 'hidden',
        contain: 'paint layout style',
        overflow: 'hidden',
      }}
    >
      <Suspense fallback={null}>
        {showWelcome && <WelcomeScreen />}
        {showNickname && <NicknameScreen />}
      </Suspense>
    </div>
  );
};

function App() {
  const { t } = useTranslation();
  const isElectron = isElectronApp();
  const [isHydrated, setIsHydrated] = useState(() => useAuthStore.persist.hasHydrated() && useChatStore.persist.hasHydrated());
  const [isAccountInitialized, setIsAccountInitialized] = useState(false);
  const [isAppLocked, setIsAppLocked] = useState(() => securityService.isPasswordSet());
  const startupChainRef = useRef<Promise<void>>(Promise.resolve());

  useEffect(() => {
    document.documentElement.style.setProperty('--titlebar-height', isElectron ? '30px' : '0px');
  }, [isElectron]);

  useEffect(() => {
    if (typeof window !== 'undefined' && (window as any).orbita?.setSplashStatus) {
      (window as any).orbita.setSplashStatus('Initializing data').catch(() => {});
    }
    if (typeof window !== 'undefined' && window.orbita?.getGhostMode) {
      window.orbita.getGhostMode().then((enabled: boolean) => {
        if (typeof enabled === 'boolean' && useChatStore.getState().ghostModeEnabled !== enabled) {
          useChatStore.getState().setGhostModeEnabled(enabled);
        }
      }).catch(() => {});
    }
    if (typeof window !== 'undefined' && window.orbita?.onGhostModeChanged) {
      return window.orbita.onGhostModeChanged((enabled: boolean) => {
        if (useChatStore.getState().ghostModeEnabled !== enabled) {
          useChatStore.getState().setGhostModeEnabled(enabled);
        }
      });
    }
  }, []);

  useEffect(() => {
    if (isHydrated) return;
    const checkHydration = () => {
      if (useAuthStore.persist.hasHydrated() && useChatStore.persist.hasHydrated()) {
        setIsHydrated(true);
      }
    };
    checkHydration();
    const unsubAuth = useAuthStore.persist.onFinishHydration(checkHydration);
    const unsubChat = useChatStore.persist.onFinishHydration(checkHydration);

    return () => {
      unsubAuth();
      unsubChat();
    };
  }, [isHydrated]);

  const lowPerfMode = useChatStore((s) => s.lowPerfMode);
  useEffect(() => {
    document.body.classList.toggle('low-perf', lowPerfMode);
  }, [lowPerfMode]);

  useEffect(() => {
    if (!isHydrated) return;
    let cancelled = false;
    const applyHardwareProfile = async () => {
      if (!window.orbita?.getHardwareScore) return;
      const store = useChatStore.getState();
      if (store.performanceProfileSet) return;
      try {
        const result = await window.orbita.getHardwareScore();
        if (cancelled) return;
        store.setPerformanceProfileSet(true);
        if (result.score === 'weak') {
          store.setLowPerfMode(true);
          store.setAutoplayVideoAvatars(false);
          store.setChatElementAnimations(false);
          store.setEmojiAutoplayChat(false);
          store.setEmojiAutoplayReactions(false);
          store.setEmojiAutoplayPicker(false);
          store.setStickersAutoplayChat(false);
          store.setStickersAutoplayPanel(false);
          store.setChatAutoPlayVideos(false);
          useToastStore
            .getState()
            .showToast(
              t('performance.weak_hardware_toast', 'Обнаружено слабое железо. Анимации отключены для плавной работы.'),
              'text',
              undefined,
              4000
            );
        }
      } catch {}
    };
    applyHardwareProfile();
    return () => {
      cancelled = true;
    };
  }, [isHydrated, t]);

  const appReadyNotifiedRef = useRef(false);
  useEffect(() => {
    if (!isAppLocked && (!isHydrated || !isAccountInitialized)) return;
    if (appReadyNotifiedRef.current) return;
    appReadyNotifiedRef.current = true;

    const orbita = (window as any).orbita;

    const preloadAvatarsAndReady = async () => {
      try {
        const authState = useAuthStore.getState();

        if (!isAppLocked && authState.step === 'main') {
          if (orbita?.setSplashStatus) {
            orbita.setSplashStatus('Loading chats and contacts').catch(() => {});
          }
          gatewayManager.selectFastestGateway(false).catch(() => {});
        }

        if (orbita?.setSplashStatus) {
          orbita.setSplashStatus('Loading avatars and profiles').catch(() => {});
        }

        const myAvatar = useAuthStore.getState().avatarUrl;
        const chatAvatars = useChatStore.getState().chats.slice(0, 16).map((c) => c.avatarUrl).filter(Boolean) as string[];
        const topAvatars = Array.from(new Set([myAvatar, ...chatAvatars].filter(Boolean) as string[])).slice(0, 16);
        const bgUserAvatars = Object.values(useChatStore.getState().usersById || {}).map((u: any) => u.avatarUrl).filter(Boolean) as string[];

        const preloadImg = (rawUrl: string): Promise<void> => {
          return new Promise((resolve) => {
            const clean = optimizeAvatarUrl(rawUrl, 128);
            if (!clean) return resolve();
            const img = new Image();
            img.decoding = 'async';
            let done = false;
            const finish = () => {
              if (done) return;
              done = true;
              if ('decode' in img) {
                img.decode().then(resolve).catch(resolve);
              } else {
                resolve();
              }
            };
            img.onload = finish;
            img.onerror = () => resolve();
            img.src = clean;
            if (img.complete) finish();
          });
        };

        if (topAvatars.length > 0) {
          await Promise.race([
            Promise.allSettled(topAvatars.map(preloadImg)),
            new Promise((res) => setTimeout(res, 400)),
          ]);
        }

        const extraAvatars = Array.from(new Set(bgUserAvatars.filter((u) => !topAvatars.includes(u)))).slice(0, 32);
        if (extraAvatars.length > 0) {
          setTimeout(() => {
            void Promise.allSettled(extraAvatars.map(preloadImg));
          }, 1200);
        }
      } catch {}

      try {
        if (orbita?.setSplashStatus) {
          await orbita.setSplashStatus('Starting').catch(() => {});
        }
      } catch {}

      if (orbita?.notifyAppReady) {
        orbita.notifyAppReady();
      }

      try {
        initSpriteEngine();
        const scheduleWarmup = () => {
          prewarmReactionEffects();
          const quickTgs: string[] = [];
          const quickWebp: string[] = [];
          const spriteWarmup: Array<{ tgsUrl?: string; webpUrl?: string }> = [];
          for (const ch of DEFAULT_QUICK_REACTIONS) {
            const item = getAnimatedEmojiByChar(ch);
            const tgsUrl = item ? (item.path || `/stickers/RestrictedEmoji_tgs/${item.file}`) : undefined;
            const webpUrl = resolveStaticEmojiSource(item?.path, item?.file, item?.id, ch);
            if (tgsUrl) quickTgs.push(tgsUrl);
            if (webpUrl) quickWebp.push(webpUrl);
            if (tgsUrl || webpUrl) spriteWarmup.push({ tgsUrl, webpUrl });
          }
          const topEmojis = getAnimatedEmojis().slice(0, 20);
          const topEmojiUrls = topEmojis
            .slice(0, 12)
            .map((item) => item.path || `/stickers/RestrictedEmoji_tgs/${item.file}`);
          for (const item of topEmojis) {
            const tgsUrl = item.path || `/stickers/RestrictedEmoji_tgs/${item.file}`;
            const webpUrl = resolveStaticEmojiSource(tgsUrl, item.file, item.id, item.char);
            spriteWarmup.push({ tgsUrl, webpUrl });
          }
          const prewarmList = Array.from(new Set([...quickTgs, ...topEmojiUrls]));
          if (prewarmList.length > 0) {
            prewarmTgsAnimations(prewarmList);
          }
          const topStaticUrls = topEmojis
            .map((item) => resolveStaticEmojiSource(item.path, item.file, item.id, item.char))
            .filter((u): u is string => Boolean(u));
          const combinedWebp = Array.from(new Set([...quickWebp, ...topStaticUrls]));
          if (combinedWebp.length > 0) {
            preloadStaticEmojiImages(combinedWebp);
          }
          if (spriteWarmup.length > 0) {
            prewarmSpriteAndWebp(spriteWarmup, SPRITE_CELL_PX);
          }
        };
        setTimeout(() => {
          if (typeof requestIdleCallback !== 'undefined') {
            requestIdleCallback(scheduleWarmup, { timeout: 3000 });
          } else {
            scheduleWarmup();
          }
        }, 2500);
      } catch {}
    };

    preloadAvatarsAndReady();
  }, [isHydrated, isAccountInitialized, isAppLocked]);

  const step = useAuthStore((state) => state.step);
  const activeAccountId = useAccountStore((state) => state.activeAccountId);
  const isAddingSecondAccount = useAccountStore((state) => state.isAddingSecondAccount);
  const accounts = useAccountStore((state) => state.accounts);
  
  const nickname = useAuthStore((state) => state.nickname);
  const avatarUrl = useAuthStore((state) => state.avatarUrl);

  useEffect(() => {
    try {
      if (nickname) {
        sqliteStorage.set('orbita_lock_user_profile', JSON.stringify({ nickname, avatarUrl })).catch(() => {});
      }
    } catch {}
  }, [nickname, avatarUrl]);

  const registeredAccountId = accounts.find((a) => a.id === activeAccountId && a.isRegistered)?.id || 'account_1';
  const hasRegisteredAccount = Boolean(
    isHydrated && isAccountInitialized && (accounts.some((a) => a.isRegistered) || step === 'main')
  );

  const hydrateAndInitAccounts = () => {
    startupChainRef.current = startupChainRef.current.catch(() => {}).then(async () => {
      try {
        await Promise.all([
          Promise.resolve(useAuthStore.persist.rehydrate()),
          Promise.resolve(useChatStore.persist.rehydrate()),
        ]);
      } catch {}
      setIsHydrated(true);
      try {
        await useAccountStore.getState().init();
      } catch {}
      setIsAccountInitialized(true);
    });
    return startupChainRef.current;
  };

  useEffect(() => {
    initAutoBackupListener();
  }, []);

  useEffect(() => {
    if (typeof window !== 'undefined' && window.orbita) {
      if (window.orbita.getDownloadedUpdate) {
        window.orbita.getDownloadedUpdate().then((res) => {
          if (res?.downloaded) {
            useChatStore.getState().setDownloadedUpdateVersion(res.version || 'new');
          }
        }).catch(() => {});
      }
      if (window.orbita.onUpdateStatus) {
        const unsub = window.orbita.onUpdateStatus((data: any) => {
          if (data?.status === 'downloaded') {
            useChatStore.getState().setDownloadedUpdateVersion(data.version || 'new');
          }
        });
        return unsub;
      }
    }
  }, []);

  useEffect(() => {
    if (isHydrated && isAccountInitialized && step === 'main' && !isAppLocked) {
      accountSyncService.init();
      
      const activeId = useAuthStore.getState().userId;
      if (activeId) {
        initializeIdentityKeys(activeId)
          .then(() => replenishOneTimePreKeysIfNeeded(activeId))
          .catch(console.error);
      }
    }
  }, [isHydrated, isAccountInitialized, step, isAppLocked]);

  const currentTheme = useChatStore((state) => state.currentTheme);
  const setProxyActive = useChatStore((state) => state.setProxyActive);
  const fontFamily = useChatStore((state) => state.fontFamily);
  const textScaleRaw = useChatStore((state) => state.textScale);
  const textScale = Number.isFinite(textScaleRaw) && textScaleRaw > 0 ? textScaleRaw : 100;
  const { i18n } = useTranslation();
  const setLanguage = useChatStore((state) => state.setLanguage);
  const language = useChatStore((state) => state.language);
  const appIcon = useChatStore((state) => state.appIcon);
  const notificationIcon = useChatStore((state) => state.notificationIcon);
  const showInSystemTray = useChatStore((state) => state.showInSystemTray);
  const autoLaunch = useChatStore((state) => state.autoLaunch);
  const setShowInSystemTray = useChatStore((state) => state.setShowInSystemTray);
  const setAutoLaunch = useChatStore((state) => state.setAutoLaunch);

  const handleUnlockApp = async () => {
    setIsAccountInitialized(false);
    setIsAppLocked(false);
    await hydrateAndInitAccounts();
  };

  useEffect(() => {
    const handleLock = () => {
      setIsAppLocked(true);
    };
    window.addEventListener('orbita:lock-app', handleLock);
    return () => window.removeEventListener('orbita:lock-app', handleLock);
  }, []);

  useEffect(() => {
    securityService.cleanUnencryptedLocalStorage();
    securityService.isStorageLocked().then(async (locked) => {
      if (locked) {
        setIsAppLocked(true);
      } else {
        setIsAppLocked(false);
        await hydrateAndInitAccounts();
      }
    }).catch(async () => {
      await hydrateAndInitAccounts();
    });
  }, []);

  useEffect(() => {
    console.log('[App] Requesting notification permission...');
    requestNotificationPermission()
      .then((granted) => {
        console.log('[App] Notification permission result:', granted);
      })
      .catch((err) => {
        console.error('[App] Error requesting notification permission:', err);
      });

    useConnectionStore.getState().initConnection();
    gatewayManager.selectFastestGateway().catch(() => {});
  }, []);

  const chatColor = useChatStore((state) => state.chatColor);
  const chatBackground = useChatStore((state) => state.chatBackground);
  const themeTintId = useChatStore((state) => state.themeTintId);
  const tgThemePresetId = useChatStore((state) => state.tgThemePresetId);
  const increaseContrast = useChatStore((state) => state.increaseContrast);

  const [resolvedSnapshot, setResolvedSnapshot] = useState<any>(() => {
    try {
      const raw = localStorage.getItem('orbita_lock_appearance');
      if (raw) return JSON.parse(raw);
      const chatRaw = localStorage.getItem('orbita-chat-storage');
      if (chatRaw) {
        const parsed = JSON.parse(chatRaw);
        if (parsed?.state) {
          const st = parsed.state;
          return {
            currentTheme: st.currentTheme,
            chatColor: st.chatColor,
            themeTintId: st.themeTintId,
            tgThemePresetId: st.tgThemePresetId,
            increaseContrast: st.increaseContrast,
            chatBackground: st.chatBackground,
          };
        }
      }
      return null;
    } catch {
      return null;
    }
  });

  useEffect(() => {
    if (!isHydrated) return;
    try {
      const resolved = resolveThemeVars(currentTheme, chatColor, themeTintId, tgThemePresetId, increaseContrast);
      const snapshot = {
        currentTheme,
        chatColor,
        themeTintId,
        tgThemePresetId,
        increaseContrast,
        chatBackground,
        vars: resolved.vars,
      };
      setResolvedSnapshot(snapshot);
      const serialized = JSON.stringify(snapshot);
      localStorage.setItem('orbita_lock_appearance', serialized);
      sqliteStorage.set('orbita_lock_appearance', serialized).catch(() => {});
    } catch {}
  }, [isHydrated, currentTheme, chatColor, themeTintId, tgThemePresetId, increaseContrast, chatBackground]);

  useEffect(() => {
    if (isHydrated) return;
    let active = true;
    const applySnapshotAppearance = (snap: any) => {
      if (!snap || !active) return;
      if (snap.currentTheme || snap.chatColor || snap.tgThemePresetId) {
        applyThemeToRoot(
          snap.currentTheme || 'night',
          snap.chatColor || '#8774E1',
          snap.themeTintId,
          snap.tgThemePresetId || '',
          Boolean(snap.increaseContrast)
        );
      } else if (snap.vars && typeof snap.vars === 'object') {
        const root = document.documentElement;
        Object.entries(snap.vars).forEach(([k, v]) => {
          if (typeof v === 'string') root.style.setProperty(k, v);
        });
      }
    };

    if (resolvedSnapshot) {
      applySnapshotAppearance(resolvedSnapshot);
    }

    (async () => {
      try {
        const rawLock = await sqliteStorage.get('orbita_lock_appearance');
        if (rawLock && active) {
          const parsed = JSON.parse(rawLock);
          setResolvedSnapshot(parsed);
          applySnapshotAppearance(parsed);
          return;
        }
      } catch {}

      try {
        const rawChat = await sqliteStorage.get('orbita-chat-storage');
        if (rawChat && active) {
          const parsed = JSON.parse(rawChat);
          const st = parsed?.state || parsed;
          if (st && (st.currentTheme || st.chatBackground || st.chatColor || st.tgThemePresetId)) {
            const snap = {
              currentTheme: st.currentTheme,
              chatColor: st.chatColor,
              themeTintId: st.themeTintId,
              tgThemePresetId: st.tgThemePresetId,
              increaseContrast: st.increaseContrast,
              chatBackground: st.chatBackground,
            };
            setResolvedSnapshot(snap);
            applySnapshotAppearance(snap);
            return;
          }
        }
      } catch {}

      if (window.orbita?.getCurrentTheme && active) {
        try {
          const res: any = await window.orbita.getCurrentTheme();
          if (res?.themeVars && active) {
            const snap = { currentTheme: res.themeId || 'night', vars: res.themeVars };
            setResolvedSnapshot((prev: any) => prev || snap);
            applySnapshotAppearance(snap);
          }
        } catch {}
      }
    })();

    return () => {
      active = false;
    };
  }, [isHydrated]);
  const timeFormat = useChatStore((state) => state.timeFormat);
  const showSeconds = useChatStore((state) => state.showSeconds);
  const f11FullscreenEnabled = useChatStore((state) => state.f11FullscreenEnabled);
  const maskDataOnScreenshot = useChatStore((state) => state.maskDataOnScreenshot);

  useEffect(() => {
    if (!isHydrated) return;
    window.orbita?.setF11FullscreenEnabled?.(f11FullscreenEnabled).catch(() => {});
  }, [f11FullscreenEnabled, isHydrated]);

  useEffect(() => {
    if (!isHydrated) return;
    window.orbita?.setMaskDataOnScreenshot?.(maskDataOnScreenshot).catch(() => {});
  }, [maskDataOnScreenshot, isHydrated]);

  useEffect(() => {
    const unsubMask = window.orbita?.onScreenshotMask?.((masked: boolean) => {
      useChatStore.getState().setScreenshotMaskActive(masked);
      if (masked) {
        requestAnimationFrame(() => {
          requestAnimationFrame(() => {
            window.orbita?.notifyScreenshotMaskReady?.();
          });
        });
      }
    });
    const unsubCaptured = window.orbita?.onScreenshotCaptured?.(({ masked }: { masked: boolean }) => {
      useToastStore
        .getState()
        .showToast(
          masked
            ? t('settings.screenshot_copied_masked', 'Скриншот с маскировкой скопирован в буфер обмена')
            : t('settings.screenshot_copied', 'Скриншот скопирован в буфер обмена'),
          'image'
        );
    });
    return () => {
      unsubMask?.();
      unsubCaptured?.();
    };
  }, [t]);

  useEffect(() => {
    document.documentElement.dataset.timeFormat = timeFormat;
    document.documentElement.dataset.showSeconds = showSeconds ? '1' : '0';
  }, [timeFormat, showSeconds]);

  useEffect(() => {
    if (!isHydrated) return;
    if (typeof window !== 'undefined' && window.orbita?.setThemeForElectron) {
      try {
        const resolved = resolveThemeVars(currentTheme, chatColor, themeTintId, tgThemePresetId, increaseContrast);
        window.orbita.setThemeForElectron(resolved.resolvedMode, resolved.vars);
      } catch (err) {}
    }
  }, [isHydrated, currentTheme, chatColor, themeTintId, tgThemePresetId, increaseContrast]);

  useEffect(() => {
    if (!isHydrated) return;
    if (typeof window !== 'undefined' && window.orbita?.setAppIcon) {
      try {
        window.orbita.setAppIcon(appIcon);
        console.log('[App] App icon sent to Electron:', appIcon);
      } catch (err) {
        console.warn('[App] Could not send app icon to Electron:', err);
      }
    }
  }, [appIcon, isHydrated]);

  useEffect(() => {
    if (!isHydrated) return;
    if (typeof window !== 'undefined' && window.orbita?.setNotificationIcon) {
      try {
        window.orbita.setNotificationIcon(notificationIcon);
        console.log('[App] Notification icon sent to Electron:', notificationIcon);
      } catch (err) {
        console.warn('[App] Could not send notification icon to Electron:', err);
      }
    }
  }, [notificationIcon, isHydrated]);

  useEffect(() => {
    if (typeof window !== 'undefined' && window.orbita?.setShowInSystemTray) {
      window.orbita.setShowInSystemTray(showInSystemTray).catch((err) => {
        console.warn('[App] Could not sync tray setting:', err);
      });
    }
  }, [showInSystemTray]);

  useEffect(() => {
    if (typeof window !== 'undefined' && window.orbita?.setAutoLaunch) {
      window.orbita.setAutoLaunch(autoLaunch).catch((err) => {
        console.warn('[App] Could not sync auto-launch setting:', err);
      });
    }
  }, [autoLaunch]);

  useEffect(() => {
    const blockMiddleClickOutsideChat = (e: MouseEvent) => {
      if (e.button === 1) {
        const target = e.target as HTMLElement | null;
        if (!target || !target.closest('.chat-list-scrollbar')) {
          e.preventDefault();
        }
      }
    };
    window.addEventListener('auxclick', blockMiddleClickOutsideChat, true);
    window.addEventListener('mousedown', blockMiddleClickOutsideChat, true);
    return () => {
      window.removeEventListener('auxclick', blockMiddleClickOutsideChat, true);
      window.removeEventListener('mousedown', blockMiddleClickOutsideChat, true);
    };
  }, []);

  useEffect(() => {
    const syncSystemIntegration = async () => {
      try {
        if (typeof window !== 'undefined' && window.orbita?.getAutoLaunchState) {
          const currentAutoLaunch = await window.orbita.getAutoLaunchState();
          if (typeof currentAutoLaunch === 'boolean' && currentAutoLaunch !== autoLaunch) {
            setAutoLaunch(currentAutoLaunch);
          }
        }

        if (typeof window !== 'undefined' && window.orbita?.getShowInSystemTray) {
          const currentTraySetting = await window.orbita.getShowInSystemTray();
          if (typeof currentTraySetting === 'boolean' && currentTraySetting !== showInSystemTray) {
            setShowInSystemTray(currentTraySetting);
          }
        }
      } catch (err) {
        console.warn('[App] Could not sync system integration state:', err);
      }
    };

    syncSystemIntegration();
  }, []);



  useEffect(() => {
    if (language) {
      i18n.changeLanguage(language);
      try { localStorage.setItem('orbita_app_language', language); } catch {}
      if (window.orbita?.setCurrentLanguage) {
        window.orbita.setCurrentLanguage(language);
      }
    }
  }, [language, i18n]);

  useEffect(() => {
    if (!isHydrated) return;
    if (language !== null) {
      console.log('[App] Язык уже выбран:', language);
      return;
    }
    const systemLang = navigator.language || 'en';
    let lang: 'ru' | 'en' | 'zh' | 'de' | 'fr' = 'en';
    if (systemLang.startsWith('ru')) lang = 'ru';
    else if (systemLang.startsWith('zh')) lang = 'zh';
    else if (systemLang.startsWith('de')) lang = 'de';
    else if (systemLang.startsWith('fr')) lang = 'fr';
    else lang = 'en';
    console.log('[App] Системный язык определен как:', lang);
    setLanguage(lang);
    i18n.changeLanguage(lang);
  }, [setLanguage, i18n, language, isHydrated]);

  useEffect(() => {
    if (!isHydrated) return;
    applyThemeToRoot(currentTheme, chatColor, themeTintId, tgThemePresetId, increaseContrast);
  }, [isHydrated, currentTheme, chatColor, themeTintId, tgThemePresetId, increaseContrast]);

  useEffect(() => {
    if (!isHydrated) return;
    const conn = useConnectionStore.getState();
    const active = conn.proxies.find((p) => p.id === conn.activeProxyId) || null;
    if (conn.connectionStatus === 'connected' && conn.proxyEnabled && active) {
      setProxyActive(true, {
        protocol: active.type.toUpperCase(),
        address: active.host,
        port: active.port,
      });
    } else if (conn.connectionStatus !== 'connecting') {
      setProxyActive(false, null);
    }
  }, [isHydrated, setProxyActive]);

  useEffect(() => {
    const applyFont = (fontName: string) => {
      if (!fontName) return;
      const root = document.documentElement;
      const fontVal = (FONT_MAP as Record<string, string>)[fontName] || FONT_MAP['system'];
      root.style.setProperty('--main-font', fontVal);
      root.style.fontFamily = fontVal;
      document.body.style.fontFamily = fontVal;
      try {
        localStorage.setItem('orbita_font_family', fontName);
      } catch {}
      if (fontName !== 'system' && typeof document !== 'undefined' && document.fonts) {
        document.fonts.load(`14px "${fontName}"`, 'Orbita 123 abc абв ABC АБВ').catch(() => {});
        document.fonts.load(`700 14px "${fontName}"`, 'Orbita 123 abc абв ABC АБВ').catch(() => {});
      }
    };

    let localFont = '';
    try {
      localFont = localStorage.getItem('orbita_font_family') || '';
    } catch {}

    const storeFont = fontFamily && fontFamily !== 'system' ? fontFamily : '';

    if (storeFont) {
      applyFont(storeFont);
    } else if (localFont && localFont !== 'system') {
      applyFont(localFont);
    }

    if (typeof window !== 'undefined' && (window as any).orbita?.getCurrentFont) {
      (window as any).orbita.getCurrentFont().then((electronFont: string) => {
        if (electronFont && electronFont !== 'system' && !storeFont) {
          applyFont(electronFont);
          useChatStore.getState().setFontFamily(electronFont as any);
        }
      }).catch(() => {});
    }

    Promise.all([
      sqliteStorage.get('orbita_font_family').catch(() => null),
      sqliteStorage.get('selected-font-family').catch(() => null),
      sqliteStorage.get('orbita-chat-storage').catch(() => null),
    ]).then(([saved, selected, rawStorage]) => {
      let storageFont = '';
      if (rawStorage) {
        try {
          const parsed = JSON.parse(rawStorage);
          if (parsed?.state?.fontFamily && parsed.state.fontFamily !== 'system') {
            storageFont = parsed.state.fontFamily;
          }
        } catch {}
      }

      const best =
        storeFont ||
        (saved && saved !== 'system' ? saved : '') ||
        (selected && selected !== 'system' ? selected : '') ||
        storageFont ||
        (localFont && localFont !== 'system' ? localFont : '');

      if (best) {
        applyFont(best);
        if (!storeFont) {
          useChatStore.getState().setFontFamily(best as any);
        }
        try {
          if (typeof window !== 'undefined' && (window as any).orbita?.setFontForElectron) {
            (window as any).orbita.setFontForElectron(best);
          }
        } catch {}
      }
    }).catch(() => {});

    if (fontFamily) {
      sqliteStorage.set('orbita_font_family', fontFamily).catch(() => {});
      try {
        if (typeof window !== 'undefined' && (window as any).orbita?.setFontForElectron) {
          (window as any).orbita.setFontForElectron(fontFamily);
        }
      } catch {}
    }
  }, [fontFamily]);

  useEffect(() => {
    const root = document.documentElement;
    const scale = Number.isFinite(textScale) && textScale > 0 ? textScale : 100;
    root.style.setProperty('--text-scale', String(scale / 100));
    root.style.removeProperty('font-size');
  }, [textScale]);

  const myCode = useChatStore((state) => state.myCode);
  const userId = useAuthStore((state) => state.userId);
  const numericId = useAuthStore((state) => state.numericId);

  useEffect(() => {
    const primaryId = myCode || userId || numericId;
    const allIds = Array.from(new Set([myCode, userId, numericId].filter(Boolean))) as string[];
    if (step === 'main' && primaryId) {
      ablyService.connect(primaryId).then(() => {
        allIds.forEach((id) => ablyService.setOnline(id));
      }).catch((error) => {
        console.error('[App] Failed to connect to Ably:', error);
      });
      aivenRelayService.startPresenceHeartbeat(primaryId);
    }
    return () => {
      allIds.forEach((id) => {
        ablyService.setOffline(id);
      });
      if (primaryId) {
        aivenRelayService.stopPresenceHeartbeat(primaryId, true);
      }
      ablyService.disconnect();
    };
  }, [step, userId, myCode, numericId]);

  useEffect(() => {
    const handleUnload = () => {
      const primaryId = myCode || userId || numericId;
      const allIds = Array.from(new Set([myCode, userId, numericId].filter(Boolean))) as string[];
      allIds.forEach((id) => {
        ablyService.setOffline(id);
      });
      if (primaryId) {
        aivenRelayService.stopPresenceHeartbeat(primaryId, true);
      }
      ablyService.disconnect();
    };

    window.addEventListener('beforeunload', handleUnload);
    window.addEventListener('pagehide', handleUnload);

    return () => {
      window.removeEventListener('beforeunload', handleUnload);
      window.removeEventListener('pagehide', handleUnload);
    };
  }, [myCode, userId, numericId, nickname]);

  useEffect(() => {
    if (isAppLocked) {
      document.title = 'orBIT';
      (window as any).orbita?.setWindowTitle?.('orBIT');
    }
  }, [isAppLocked]);

  if (!isHydrated) {
    return (
      <ThemeProvider theme={md3Theme}>
        <CssBaseline />
        <div className="h-screen w-screen bg-[var(--bg-primary,#070708)]" style={{ paddingTop: isElectron ? '30px' : '0px', boxSizing: 'border-box' }}>
          {isElectron && (
            <div style={{ position: 'fixed', top: 0, left: 0, right: 0, zIndex: 9999999 }}>
              <TitleBar hideTitle={isAppLocked} />
            </div>
          )}
          {isAppLocked && (
            <Suspense fallback={null}>
              <AppLockScreen
                onUnlocked={handleUnlockApp}
                overrideBackground={resolvedSnapshot?.chatBackground ?? null}
                overrideThemePresetId={resolvedSnapshot?.tgThemePresetId ?? ''}
                overrideTheme={resolvedSnapshot?.currentTheme}
              />
            </Suspense>
          )}
        </div>
      </ThemeProvider>
    );
  }

  return (
    <ThemeProvider theme={md3Theme}>
      <CssBaseline />
      <div className="h-screen w-screen overflow-hidden bg-[var(--bg-primary,#070708)]" style={{ paddingTop: isElectron ? '30px' : '0px', boxSizing: 'border-box' }}>
        {isElectron && (
          <div style={{ position: 'fixed', top: 0, left: 0, right: 0, zIndex: 9999999 }}>
            <TitleBar hideTitle={isAppLocked} />
          </div>
        )}
        <CenterToast />

        {isAppLocked && (
          <Suspense fallback={null}>
            <AppLockScreen
              onUnlocked={handleUnlockApp}
              overrideBackground={isHydrated ? chatBackground : (resolvedSnapshot?.chatBackground ?? null)}
              overrideThemePresetId={isHydrated ? tgThemePresetId : (resolvedSnapshot?.tgThemePresetId ?? '')}
              overrideTheme={isHydrated ? currentTheme : resolvedSnapshot?.currentTheme}
            />
          </Suspense>
        )}

        <ErrorBoundary fallback={
          <div className="flex items-center justify-center h-full text-red-400" style={{ height: isElectron ? 'calc(100vh - 30px)' : '100vh' }}>
            <div className="text-center p-6 border border-red-500/30 rounded-xl bg-red-500/10">
              <h2 className="text-xl font-bold mb-2">Произошла ошибка</h2>
              <p className="text-sm opacity-70">Попробуй перезагрузить приложение</p>
            </div>
          </div>
        }>
          <div className="h-full w-full overflow-hidden relative">
            {!isHydrated || !isAccountInitialized ? null : hasRegisteredAccount ? (
              <>
                <MainLayout key={registeredAccountId} />
                <AuthFlowOverlay isElectron={isElectron} isOpen={step !== 'main' || isAddingSecondAccount} />
              </>
            ) : (
              <AnimatePresence mode="wait">
                <motion.div
                  key={step}
                  variants={pageVariants}
                  initial="initial"
                  animate="animate"
                  exit="exit"
                  style={{ height: '100%', position: 'relative', zIndex: 1 }}
                >
                  <Suspense fallback={null}>
                    {step === 'welcome' && <WelcomeScreen />}
                    {step === 'nickname' && <NicknameScreen />}
                  </Suspense>
                </motion.div>
              </AnimatePresence>
            )}
          </div>
        </ErrorBoundary>
      </div>
    </ThemeProvider>
  );
}

export default App;