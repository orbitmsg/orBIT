import { app, BrowserWindow, screen, ipcMain } from 'electron';
import * as path from 'path';
import * as fs from 'fs';

const NOTIF_WIDTH = 348;
const NOTIF_HEIGHT = 83;
const NOTIF_GAP = 6;
const NOTIF_MARGIN = 10;

let notifWindow: BrowserWindow | null = null;
let mainWindowRef: BrowserWindow | null = null;

export function getNotifWindow(): BrowserWindow | null {
  return notifWindow;
}

export function calcNotificationBounds(position: string, maxCount: number) {
  const display = screen.getPrimaryDisplay();
  const { width: screenWidth, height: screenHeight } = display.workAreaSize;
  const { x: workX, y: workY } = display.workArea;

  const count = Math.max(1, maxCount);
  const totalHeight = count * NOTIF_HEIGHT + count * NOTIF_GAP + 36;

  let x: number;
  let y: number;

  switch (position) {
    case 'top-left':
      x = workX + NOTIF_MARGIN;
      y = workY + NOTIF_MARGIN;
      break;
    case 'top-center':
      x = workX + Math.round((screenWidth - NOTIF_WIDTH) / 2);
      y = workY + NOTIF_MARGIN;
      break;
    case 'top-right':
      x = workX + screenWidth - NOTIF_WIDTH - NOTIF_MARGIN;
      y = workY + NOTIF_MARGIN;
      break;
    case 'bottom-left':
      x = workX + NOTIF_MARGIN;
      y = workY + screenHeight - totalHeight - NOTIF_MARGIN;
      break;
    default:
      x = workX + screenWidth - NOTIF_WIDTH - NOTIF_MARGIN;
      y = workY + screenHeight - totalHeight - NOTIF_MARGIN;
      break;
  }

  return { x, y, width: NOTIF_WIDTH, height: totalHeight };
}

export function getOrCreateNotificationWindow(settings: { position: string; maxCount: number }) {
  const bounds = calcNotificationBounds(settings.position, settings.maxCount);

  if (notifWindow && !notifWindow.isDestroyed()) {
    notifWindow.setBounds(bounds);
    return notifWindow;
  }

  notifWindow = new BrowserWindow({
    ...bounds,
    frame: false,
    transparent: true,
    resizable: false,
    movable: false,
    minimizable: false,
    maximizable: false,
    skipTaskbar: true,
    alwaysOnTop: true,
    hasShadow: false,
    roundedCorners: false,
    webPreferences: {
      nodeIntegration: false,
      contextIsolation: true,
      preload: path.join(__dirname, 'preload.cjs'),
      backgroundThrottling: true,
    },
    show: false,
  });

  let notifHtml = path.join(__dirname, '../public/notification-window.html');
  if (!fs.existsSync(notifHtml)) notifHtml = path.join(__dirname, '../dist/notification-window.html');
  if (!fs.existsSync(notifHtml)) notifHtml = path.join(app.getAppPath(), 'public/notification-window.html');
  if (!fs.existsSync(notifHtml)) notifHtml = path.join(app.getAppPath(), 'dist/notification-window.html');

  console.log('[NotifManager] Loading notification window from:', notifHtml);
  notifWindow.loadFile(notifHtml);

  notifWindow.on('closed', () => {
    notifWindow = null;
  });

  notifWindow.webContents.on('ipc-message', (event, channel, ...args) => {
    const data = args[0];
    if (channel === 'notif-window:clicked') {
      ipcMain.emit('notif-window:clicked', event, data);
    }
    if (channel === 'notif-window:all-closed') {
      if (notifWindow && !notifWindow.isDestroyed()) {
        notifWindow.destroy();
        notifWindow = null;
      }
    }
  });

  return notifWindow;
}

export function showCustomNotification(payload: {
  title: string;
  body: string;
  chatId?: string;
  settings: any;
  colors?: any;
  fontFamily?: string;
  iconData?: string | null;
  avatarUrl?: string;
  hideAllText?: string;
  isGroup?: boolean;
  hideAvatar?: boolean;
}) {
  const { title, body, chatId, settings, colors, fontFamily, iconData, avatarUrl, hideAllText, isGroup, hideAvatar } = payload;
  console.log('[NotifManager] showCustomNotification called:', { title, body, position: settings.position });

  if (mainWindowRef && !mainWindowRef.isDestroyed() && !mainWindowRef.isFocused() && settings.flashTaskbar) {
    mainWindowRef.flashFrame(true);
  }

  const win = getOrCreateNotificationWindow(settings);
  const send = () => {
    win.showInactive();
    win.webContents.send('notif:icon-data', iconData || '');
    win.webContents.send('notif:show', {
      title,
      body,
      chatId,
      position: settings.position,
      theme: settings.theme,
      hideContent: settings.hideContent,
      maxCount: settings.maxCount,
      colors,
      fontFamily,
      soundEnabled: settings.soundEnabled,
      volume: settings.volume ?? 100,
      avatarUrl: avatarUrl || null,
      hideAllText: hideAllText || 'Скрыть все',
      isGroup: Boolean(isGroup),
      iconData: iconData || null,
      hideAvatar: Boolean(hideAvatar),
    });
  };

  if (win.webContents.isLoading()) {
    win.webContents.once('did-finish-load', send);
  } else {
    send();
  }
}

export function initNotifManager(win: BrowserWindow, onClearNotifications?: () => void) {
  mainWindowRef = win;
  mainWindowRef.on('focus', () => {
    if (mainWindowRef && !mainWindowRef.isDestroyed()) {
      mainWindowRef.flashFrame(false);
    }
  });

  ipcMain.on('orbita:clear-notifications', () => {
    if (notifWindow && !notifWindow.isDestroyed()) {
      notifWindow.destroy();
      notifWindow = null;
      if (onClearNotifications) {
        onClearNotifications();
      }
    }
  });

  win.on('closed', () => {
    if (notifWindow && !notifWindow.isDestroyed()) {
      notifWindow.close();
    }
  });

  console.log('[NotifManager] Initialized');
}
