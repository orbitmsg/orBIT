// electron/main.ts
import {
  app,
  BrowserWindow,
  Menu,
  ipcMain,
  shell,
  nativeImage,
  Tray,
  dialog,
  screen,
  safeStorage,
  clipboard,
  session,
  protocol,
  net as electronNet,
  desktopCapturer,
  powerMonitor,
  globalShortcut,
} from 'electron';
import * as path from 'path';
import * as fs from 'fs';
import * as http from 'http';
import * as https from 'https';
import * as net from 'net';
import { URL, fileURLToPath } from 'url';
import * as os from 'os';
import * as crypto from 'crypto';
import * as sqlite3 from 'sqlite3';
import { autoUpdater } from 'electron-updater';
import { spawn, execFile } from 'child_process';
import { getLocalKey, isPinLocked, isPinSet, unlockWithPin, setupPin, removePin, setNativeModule } from './localKey';
import { DANGEROUS_EXTENSIONS, isDangerousExecutable } from './downloads';
import {
  ProxyConfigPayload,
  startLocalProxyRelay,
  stopLocalProxyRelay,
  getActiveProxyConfig,
  testProxyConnection,
  verifyProxyExitIp,
} from './proxyManager';

app.commandLine.appendSwitch('autoplay-policy', 'no-user-gesture-required');
app.commandLine.appendSwitch('js-flags', '--expose-gc --max-old-space-size=2048');
app.commandLine.appendSwitch('disable-breakpad');
app.commandLine.appendSwitch('disable-features', 'MediaRouter');
app.commandLine.appendSwitch('wm-window-animations-disabled');

protocol.registerSchemesAsPrivileged([
  {
    scheme: 'orbita-media',
    privileges: {
      standard: true,
      secure: true,
      stream: true,
      supportFetchAPI: true,
      bypassCSP: true,
      corsEnabled: true,
    },
  },
]);

const dotenv = require('dotenv');
const jsmediatags = require('jsmediatags');

// Load environment variables
const envPath = app.isPackaged
  ? path.join(process.resourcesPath, '.env')
  : path.join(__dirname, '..', '.env');
dotenv.config({ path: envPath });

const VERCEL_URL = process.env.VITE_VERCEL_URL || 'https://orbitad.vercel.app';
const {
  CLOUDINARY_API_KEY = process.env.CLOUDINARY_API_KEY || '357947577811974',
  CLOUDINARY_API_SECRET = process.env.CLOUDINARY_API_SECRET || '',
  CLOUDINARY_CLOUD_NAME = process.env.CLOUDINARY_CLOUD_NAME || 'djyohgr19',
  SYNC_SERVER_PORT = '49832',
} = process.env;

app.setPath('userData', path.join(app.getPath('appData'), 'Orbita'));
app.setName('orBIT');
if (process.platform === 'win32') {
  app.setAppUserModelId('com.saizzi.orbit');
}

app.commandLine.appendSwitch('disk-cache-size', '33554432');
app.commandLine.appendSwitch('media-cache-size', '16777216');
app.commandLine.appendSwitch('disable-gpu-process-crash-limit');
app.commandLine.appendSwitch('enable-gpu-rasterization');
app.commandLine.appendSwitch('enable-zero-copy');
app.commandLine.appendSwitch('enable-native-gpu-memory-buffers');
app.commandLine.appendSwitch('enable-smooth-scrolling');
app.commandLine.appendSwitch('ignore-gpu-blocklist');
app.commandLine.appendSwitch('enable-accelerated-video-decode');
app.commandLine.appendSwitch('enable-accelerated-video-encode');
app.commandLine.appendSwitch('enable-features', 'PurgeAndSuspend,CanvasOopRasterization,WebRtcD3D11VideoDecoder,WebRtcHardwareVideoEncoding,WebRtcD3d11DesktopCapturer,PlatformHEVCDecoderSupport');

// Load optional native module
let nativeModule: any = null;
const isPackaged = app.isPackaged;
function loadNativeAddon(filePath: string): any {
  if (filePath.endsWith('.node')) {
    return require(filePath);
  }
  const mod = { exports: {} };
  process.dlopen(mod, filePath);
  return mod.exports;
}

const candidatePaths = [
  path.join(__dirname, '..', 'index.node'),
  path.join(__dirname, '..', 'native', 'index.node'),
  path.join(__dirname, '..', 'native', 'target', 'release', 'orbita_native.dll'),
  path.join(__dirname, '..', 'native', 'target', 'release', 'orbita_native.node'),
  path.join(process.resourcesPath, 'index.node'),
  path.join(process.resourcesPath, 'index.win32-x64-msvc.node'),
  path.join(__dirname, '..', 'native', 'index.node'),
  path.join(__dirname, '..', 'native', 'index.win32-x64-msvc.node'),
  path.join(__dirname, '..', 'index.node'),
  path.join(__dirname, '..', 'index.win32-x64-msvc.node'),
];

for (const candidate of candidatePaths) {
  if (fs.existsSync(candidate)) {
    try {
      nativeModule = loadNativeAddon(candidate);
      if (nativeModule) {
        if (typeof nativeModule.readFileFast === 'function' && typeof nativeModule.rustReadFileFast !== 'function') {
          nativeModule.rustReadFileFast = nativeModule.readFileFast;
        }
        if (typeof nativeModule.rustReadFileFast === 'function' && typeof nativeModule.readFileFast !== 'function') {
          nativeModule.readFileFast = nativeModule.rustReadFileFast;
        }
      }
      setNativeModule(nativeModule);
      console.log('Native module loaded successfully from:', candidate);
      break;
    } catch (e) {
      console.error('Native module failed to load from ' + candidate + ':', e);
    }
  }
}

function fastReadFile(filePath: string): Buffer {
  if (nativeModule) {
    if (typeof nativeModule.rustReadFileFast === 'function') {
      try {
        const res = nativeModule.rustReadFileFast(filePath);
        if (res) return Buffer.isBuffer(res) ? res : Buffer.from(res);
      } catch {}
    }
    if (typeof nativeModule.readFileFast === 'function') {
      try {
        const res = nativeModule.readFileFast(filePath);
        if (res) return Buffer.isBuffer(res) ? res : Buffer.from(res);
      } catch {}
    }
  }
  return fs.readFileSync(filePath);
}

function trimAppMemory(deep = true) {
  if (typeof mainWindow !== 'undefined' && mainWindow && !mainWindow.isDestroyed()) {
    try {
      mainWindow.webContents.executeJavaScript('if (typeof window !== "undefined" && window.gc) { try { window.gc(); } catch {} }', true).catch(() => {});
    } catch {}
  }
  if (global.gc) {
    try { global.gc(); } catch {}
  }
  if (deep && process.platform === 'win32' && nativeModule) {
    try {
      const pids = app.getAppMetrics().map((m) => m.pid);
      if (typeof nativeModule.rustOptimizeMemoryAll === 'function') {
        nativeModule.rustOptimizeMemoryAll(pids);
      } else if (typeof nativeModule.trimMemory === 'function') {
        nativeModule.trimMemory();
        for (const pid of pids) {
          try { nativeModule.trimMemory(pid); } catch {}
        }
      }
    } catch {}
  }
}

// -----------------------------------------------------------------------------
// 1. Notification Manager
// -----------------------------------------------------------------------------
const NOTIF_WIDTH = 348;
const NOTIF_HEIGHT = 83;
const NOTIF_GAP = 6;
const NOTIF_MARGIN = 10;

let notifWindow: BrowserWindow | null = null;
let mainWindowRef: BrowserWindow | null = null;

function calcNotificationBounds(position: string, maxCount: number) {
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
    default: // bottom-right
      x = workX + screenWidth - NOTIF_WIDTH - NOTIF_MARGIN;
      y = workY + screenHeight - totalHeight - NOTIF_MARGIN;
      break;
  }

  return { x, y, width: NOTIF_WIDTH, height: totalHeight };
}

function getOrCreateNotificationWindow(settings: { position: string; maxCount: number }) {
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

function showCustomNotification(payload: {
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

function initNotifManager(win: BrowserWindow) {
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
      trimAppMemory(true);
    }
  });

  win.on('closed', () => {
    if (notifWindow && !notifWindow.isDestroyed()) {
      notifWindow.close();
    }
  });

  console.log('[NotifManager] Initialized');
}

function getMasterKey(): Buffer | null {
  return getLocalKey();
}

function encryptData(data: Buffer): Buffer {
  const key = getMasterKey();
  if (!key) throw new Error('Storage is locked');
  if (nativeModule && nativeModule.rustEncryptData) {
    try {
      return nativeModule.rustEncryptData(data, key.toString('hex'));
    } catch {}
  }
  const iv = crypto.randomBytes(12);
  const cipher = crypto.createCipheriv('aes-256-gcm', key, iv);
  const ciphertext = Buffer.concat([cipher.update(data), cipher.final()]);
  const authTag = cipher.getAuthTag();
  return Buffer.concat([iv, ciphertext, authTag]);
}

function decryptData(data: Buffer): Buffer | null {
  const key = getMasterKey();
  if (!key || data.length < 28) return null;
  if (nativeModule && nativeModule.rustDecryptData) {
    try {
      const dec = nativeModule.rustDecryptData(data, key.toString('hex'));
      if (dec) return dec;
    } catch {}
  }
  const iv = data.subarray(0, 12);
  const authTag = data.subarray(data.length - 16);
  const ciphertext = data.subarray(12, data.length - 16);
  const decipher = crypto.createDecipheriv('aes-256-gcm', key, iv);
  decipher.setAuthTag(authTag);
  try {
    return Buffer.concat([decipher.update(ciphertext), decipher.final()]);
  } catch {
    return null;
  }
}

// -----------------------------------------------------------------------------
// 3. SQLite Media Cache
// -----------------------------------------------------------------------------
const MEDIA_DB_NAME = 'media_cache.db';
const MAX_CACHE_SIZE = 1024 * 1024 * 1024;
let mediaDbInstance: sqlite3.Database | null = null;
const lastAccessedCache = new Map<string, number>();
const LAST_ACCESSED_TTL = 5 * 60 * 1000;

const MEDIA_CONFIG_FILE = path.join(app.getPath('userData'), 'media_folder_config.json');
let configuredMediaDir: string | null = null;
try {
  if (fs.existsSync(MEDIA_CONFIG_FILE)) {
    const raw = JSON.parse(fs.readFileSync(MEDIA_CONFIG_FILE, 'utf8'));
    if (raw && typeof raw.folder === 'string' && raw.folder.trim()) {
      configuredMediaDir = raw.folder.trim();
    }
  }
} catch {}

function setConfiguredMediaDir(dir: string | null) {
  configuredMediaDir = dir ? dir.trim() : null;
  try {
    fs.writeFileSync(MEDIA_CONFIG_FILE, JSON.stringify({ folder: configuredMediaDir }), 'utf8');
  } catch {}
}

function getMediaDbPath(): string {
  return path.join(app.getPath('userData'), MEDIA_DB_NAME);
}

function getMediaDir(): string {
  if (nativeModule && typeof nativeModule.rustCacheResolveFolder === 'function') {
    try {
      return nativeModule.rustCacheResolveFolder(configuredMediaDir);
    } catch {}
  }
  return configuredMediaDir || path.join(app.getPath('downloads'), 'orBIT');
}

async function initMediaDb(): Promise<sqlite3.Database> {
  if (mediaDbInstance) return mediaDbInstance;
  const dbPath = getMediaDbPath();
  mediaDbInstance = new sqlite3.Database(dbPath);
  mediaDbInstance.run('PRAGMA journal_mode = WAL;');
  mediaDbInstance.run('PRAGMA synchronous = OFF;');
  mediaDbInstance.run('PRAGMA wal_autocheckpoint = 2000;');
  mediaDbInstance.run('PRAGMA cache_size = -4096;');

  return new Promise((resolve, reject) => {
    mediaDbInstance!.run(
      `
      CREATE TABLE IF NOT EXISTS media_cache (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        cache_key TEXT UNIQUE NOT NULL,
        local_path TEXT NOT NULL,
        original_url TEXT NOT NULL,
        mime_type TEXT,
        file_size INTEGER,
        created_at INTEGER NOT NULL,
        last_accessed INTEGER NOT NULL,
        download_status TEXT DEFAULT 'downloaded',
        chat_id TEXT,
        message_id TEXT
      )
    `,
      (err) => {
        if (err) return reject(err);
        mediaDbInstance!.run(
          `
          CREATE INDEX IF NOT EXISTS idx_last_accessed ON media_cache(last_accessed);
          CREATE INDEX IF NOT EXISTS idx_cache_key ON media_cache(cache_key);
          CREATE INDEX IF NOT EXISTS idx_mime_type ON media_cache(mime_type);
          CREATE INDEX IF NOT EXISTS idx_chat_id ON media_cache(chat_id);
        `,
          (err2) => {
            if (err2) return reject(err2);
            mediaDbInstance!.all('PRAGMA table_info(media_cache)', (err3, cols: any[]) => {
              if (err3) return reject(err3);
              const names = cols.map((c) => c.name);
              const migrations: string[] = [];
              if (!names.includes('chat_id')) migrations.push('ALTER TABLE media_cache ADD COLUMN chat_id TEXT');
              if (!names.includes('message_id')) migrations.push('ALTER TABLE media_cache ADD COLUMN message_id TEXT');

              let idx = 0;
              const runNext = () => {
                if (idx >= migrations.length) {
                  resolve(mediaDbInstance!);
                  return;
                }
                mediaDbInstance!.run(migrations[idx++], (err4) => {
                  if (err4) reject(err4);
                  else runNext();
                });
              };
              runNext();
            });
          }
        );
      }
    );
  });
}

async function getTotalDownloadedSize(): Promise<number> {
  const db = await initMediaDb();
  return new Promise((resolve, reject) => {
    db.get('SELECT SUM(file_size) as total FROM media_cache WHERE download_status = "downloaded"', (err, row: any) => {
      if (err) reject(err);
      else resolve(row?.total || 0);
    });
  });
}

async function evictOldMediaIfNeeded(neededBytes: number): Promise<void> {
  const db = await initMediaDb();
  let currentTotal = (await getTotalDownloadedSize()) + neededBytes;

  while (currentTotal > MAX_CACHE_SIZE) {
    const oldest: any = await new Promise((resolve, reject) => {
      db.get(
        'SELECT id, local_path, file_size FROM media_cache WHERE download_status = "downloaded" ORDER BY last_accessed ASC LIMIT 1',
        (err, row) => {
          if (err) reject(err);
          else resolve(row);
        }
      );
    });
    if (!oldest) break;
    try {
      fs.unlinkSync(oldest.local_path);
    } catch { }
    await new Promise<void>((resolve, reject) => {
      db.run('DELETE FROM media_cache WHERE id = ?', oldest.id, (err) => {
        if (err) reject(err);
        else resolve();
      });
    });
    currentTotal -= oldest.file_size;
  }
}

function generateRandomDataFilename(): string {
  return crypto.randomBytes(8).toString('hex') + '.dat';
}

async function saveMediaToCache(
  cacheKey: string,
  data: Buffer,
  mimeType: string,
  chatId?: string,
  messageId?: string
): Promise<string> {
  const dbPath = getMediaDbPath();
  const masterKey = getMasterKey();
  const dir = getMediaDir();

  if (nativeModule && nativeModule.rustCacheSaveMedia && masterKey) {
    try {
      const res = nativeModule.rustCacheSaveMedia(
        dbPath,
        configuredMediaDir,
        cacheKey,
        data,
        mimeType,
        chatId || null,
        messageId || null,
        masterKey.toString('hex')
      );
      if (res && res.localPath) {
        if (res.resolvedDir && configuredMediaDir && path.resolve(res.resolvedDir) !== path.resolve(configuredMediaDir)) {
          setConfiguredMediaDir(res.resolvedDir);
        }
        return res.localPath;
      }
    } catch { }
  } else if (nativeModule && nativeModule.rustMediaSave && masterKey) {
    try {
      const dir = getMediaDir();
      const savedPath = nativeModule.rustMediaSave(
        dbPath,
        dir,
        cacheKey,
        data,
        mimeType,
        chatId || null,
        messageId || null,
        masterKey.toString('hex')
      );
      if (savedPath) return savedPath;
    } catch { }
  }

  const filename = generateRandomDataFilename();
  const localPath = path.join(dir, filename);
  const encrypted = encryptData(data);

  await fs.promises.writeFile(localPath, encrypted);
  const fileSize = encrypted.length;
  const db = await initMediaDb();

  await new Promise<void>((resolve, reject) => {
    db.run(
      `INSERT OR REPLACE INTO media_cache
      (cache_key, local_path, original_url, mime_type, file_size, created_at, last_accessed, download_status, chat_id, message_id)
      VALUES (?, ?, ?, ?, ?, ?, ?, 'downloaded', ?, ?)`,
      [cacheKey, localPath, cacheKey, mimeType, fileSize, Date.now(), Date.now(), chatId, messageId],
      (err) => {
        if (err) reject(err);
        else resolve();
      }
    );
  });

  await evictOldMediaIfNeeded(fileSize);
  return localPath;
}

async function getMediaFromCache(cacheKey: string): Promise<{ data: Buffer | null; mime: string | null }> {
  const dbPath = getMediaDbPath();
  const masterKey = getMasterKey();

  if (nativeModule && nativeModule.rustCacheGetMedia && masterKey) {
    try {
      const res = nativeModule.rustCacheGetMedia(dbPath, configuredMediaDir, cacheKey, masterKey.toString('hex'));
      if (res && res.data) {
        return { data: Buffer.from(res.data), mime: res.mime };
      }
    } catch { }
  } else if (nativeModule && nativeModule.rustMediaGet && masterKey) {
    try {
      const res = nativeModule.rustMediaGet(dbPath, cacheKey, masterKey.toString('hex'));
      if (res && res.data) {
        return { data: Buffer.from(res.data), mime: res.mime };
      }
    } catch { }
  }

  const db = await initMediaDb();
  const record: any = await new Promise((resolve, reject) => {
    db.get(
      'SELECT local_path, mime_type FROM media_cache WHERE cache_key = ? AND download_status = "downloaded"',
      cacheKey,
      (err, row) => {
        if (err) reject(err);
        else resolve(row);
      }
    );
  });

  if (!record) return { data: null, mime: null };
  let localPath = record.local_path;
  const resolvedDir = getMediaDir();
  const candidateInResolved = path.join(resolvedDir, path.basename(localPath));
  if (fs.existsSync(candidateInResolved)) {
    localPath = candidateInResolved;
  } else if (!fs.existsSync(localPath)) {
    await new Promise<void>((resolve, reject) => {
      db.run('DELETE FROM media_cache WHERE cache_key = ?', cacheKey, (err) => {
        if (err) reject(err);
        else resolve();
      });
    });
    return { data: null, mime: null };
  }

  const raw = fastReadFile(localPath);
  const decrypted = decryptData(raw);
  if (!decrypted) return { data: null, mime: null };

  const now = Date.now();
  const lastUpdate = lastAccessedCache.get(cacheKey);
  if (!lastUpdate || now - lastUpdate > LAST_ACCESSED_TTL) {
    lastAccessedCache.set(cacheKey, now);
    db.run('UPDATE media_cache SET last_accessed = ? WHERE cache_key = ?', [now, cacheKey]);
  }

  return { data: decrypted, mime: record.mime_type };
}

async function deleteMediaByChat(chatId: string): Promise<number> {
  const dbPath = getMediaDbPath();
  if (nativeModule && nativeModule.rustCacheDeleteByChat) {
    try {
      return nativeModule.rustCacheDeleteByChat(dbPath, configuredMediaDir, chatId);
    } catch { }
  }
  const db = await initMediaDb();
  const rows: any[] = await new Promise((resolve, reject) => {
    db.all('SELECT local_path FROM media_cache WHERE chat_id = ?', chatId, (err, res) => {
      if (err) reject(err);
      else resolve(res);
    });
  });

  for (const row of rows) {
    try {
      fs.unlinkSync(row.local_path);
    } catch { }
  }

  return await new Promise((resolve, reject) => {
    db.run('DELETE FROM media_cache WHERE chat_id = ?', chatId, function (err) {
      if (err) reject(err);
      else resolve(this.changes);
    });
  });
}

async function clearAllMediaCache(categories?: string[]): Promise<number> {
  const dbPath = getMediaDbPath();
  if (nativeModule && nativeModule.rustCacheClear) {
    try {
      return nativeModule.rustCacheClear(dbPath, configuredMediaDir, categories && categories.length > 0 ? categories : null);
    } catch { }
  }
  const db = await initMediaDb();
  let whereClause = '';
  if (categories && categories.length > 0 && categories.length < 5) {
    const conditions: string[] = [];
    if (categories.includes('photos')) {
      conditions.push("(mime_type LIKE 'image/%' AND mime_type NOT LIKE '%gif%')");
    }
    if (categories.includes('videos')) {
      conditions.push("mime_type LIKE 'video/%'");
    }
    if (categories.includes('voice') || categories.includes('audio')) {
      conditions.push("mime_type LIKE 'audio/%'");
    }
    if (categories.includes('gifs')) {
      conditions.push("mime_type LIKE '%gif%'");
    }
    if (categories.includes('other')) {
      conditions.push("(mime_type NOT LIKE 'image/%' AND mime_type NOT LIKE 'video/%' AND mime_type NOT LIKE 'audio/%')");
    }
    if (conditions.length > 0) {
      whereClause = ' WHERE ' + conditions.join(' OR ');
    }
  }

  const rows: any[] = await new Promise((resolve, reject) => {
    db.all('SELECT local_path FROM media_cache' + whereClause, (err, res) => {
      if (err) reject(err);
      else resolve(res || []);
    });
  });

  for (const row of rows) {
    try {
      if (row.local_path && fs.existsSync(row.local_path)) {
        fs.unlinkSync(row.local_path);
      }
    } catch { }
  }

  return await new Promise((resolve, reject) => {
    db.run('DELETE FROM media_cache' + whereClause, function (err) {
      if (err) reject(err);
      else resolve(this.changes);
    });
  });
}

async function getMediaStats(): Promise<{ count: number; totalSize: number }> {
  const db = await initMediaDb();
  const countRow: any = await new Promise((resolve, reject) => {
    db.get('SELECT COUNT(*) as count FROM media_cache', (err, row) => {
      if (err) reject(err);
      else resolve(row);
    });
  });
  const sizeRow: any = await new Promise((resolve, reject) => {
    db.get('SELECT SUM(file_size) as total FROM media_cache', (err, row) => {
      if (err) reject(err);
      else resolve(row);
    });
  });
  return { count: countRow?.count || 0, totalSize: sizeRow?.total || 0 };
}

async function evictMediaByAge(maxAgeMs: number): Promise<number> {
  const dbPath = getMediaDbPath();
  if (nativeModule && nativeModule.rustCacheEvictByAge) {
    try {
      return nativeModule.rustCacheEvictByAge(dbPath, configuredMediaDir, maxAgeMs);
    } catch { }
  }
  const db = await initMediaDb();
  const threshold = Date.now() - maxAgeMs;
  const rows: any[] = await new Promise((resolve, reject) => {
    db.all('SELECT id, local_path FROM media_cache WHERE download_status = "downloaded" AND last_accessed < ?', threshold, (err, res) => {
      if (err) reject(err);
      else resolve(res);
    });
  });

  let deleted = 0;
  for (const row of rows) {
    try {
      fs.unlinkSync(row.local_path);
    } catch { }
    await new Promise<void>((resolve, reject) => {
      db.run('DELETE FROM media_cache WHERE id = ?', row.id, (err) => {
        if (err) reject(err);
        else resolve();
      });
    });
    deleted++;
  }
  return deleted;
}

async function evictMediaToSizeLimit(limitBytes: number): Promise<number> {
  const dbPath = getMediaDbPath();
  if (nativeModule && nativeModule.rustCacheEvictToLimit) {
    try {
      return nativeModule.rustCacheEvictToLimit(dbPath, configuredMediaDir, limitBytes);
    } catch { }
  }
  const db = await initMediaDb();
  let currentTotal = await getTotalDownloadedSize();
  let evicted = 0;

  while (currentTotal > limitBytes) {
    const oldest: any = await new Promise((resolve, reject) => {
      db.get(
        'SELECT id, local_path, file_size FROM media_cache WHERE download_status = "downloaded" ORDER BY last_accessed ASC LIMIT 1',
        (err, row) => {
          if (err) reject(err);
          else resolve(row);
        }
      );
    });
    if (!oldest) break;
    try {
      fs.unlinkSync(oldest.local_path);
    } catch { }
    await new Promise<void>((resolve, reject) => {
      db.run('DELETE FROM media_cache WHERE id = ?', oldest.id, (err) => {
        if (err) reject(err);
        else resolve();
      });
    });
    currentTotal -= oldest.file_size;
    evicted++;
  }
  return evicted;
}

function registerMediaIpcHandlers() {
  initMediaDb();

  try { ipcMain.removeHandler('media:exists'); } catch { }
  try { ipcMain.removeHandler('media:get'); } catch { }
  try { ipcMain.removeHandler('media:save'); } catch { }
  try { ipcMain.removeHandler('media:clear'); } catch { }
  try { ipcMain.removeHandler('media:stats'); } catch { }
  try { ipcMain.removeHandler('media:evict'); } catch { }
  try { ipcMain.removeHandler('media:evict-by-age'); } catch { }
  try { ipcMain.removeHandler('media:evict-by-size'); } catch { }
  try { ipcMain.removeHandler('media:detailed-stats'); } catch { }
  try { ipcMain.removeHandler('media:set-limit'); } catch { }
  try { ipcMain.removeHandler('media:get-batch'); } catch { }
  try { ipcMain.removeHandler('media:delete-by-chat'); } catch { }
  try { ipcMain.removeHandler('media:chat-stats'); } catch { }
  try { ipcMain.removeHandler('system:disk-space'); } catch { }

  ipcMain.handle('media:exists', async (_event, cacheKey: string) => {
    const dbPath = getMediaDbPath();
    if (nativeModule && typeof nativeModule.rustCacheExistsMedia === 'function') {
      try {
        return Boolean(nativeModule.rustCacheExistsMedia(dbPath, configuredMediaDir, cacheKey));
      } catch {}
    }
    const db = await initMediaDb();
    return new Promise((resolve, reject) => {
      db.get('SELECT 1 FROM media_cache WHERE cache_key = ? AND download_status = "downloaded"', cacheKey, (err, row) => {
        if (err) reject(err);
        else resolve(!!row);
      });
    });
  });

  ipcMain.handle('media:get', async (_event, cacheKey: string) => {
    console.log('[Main] media:get request for cacheKey:', cacheKey);
    const res = await getMediaFromCache(cacheKey);
    console.log('[Main] media:get result for cacheKey:', cacheKey, res.data ? `Found (${res.data.length} bytes, mime: ${res.mime})` : 'Not found');
    return res.data ? { data: new Uint8Array(res.data), mime: res.mime } : null;
  });

  ipcMain.handle('media:get-batch', async (_event, items: Array<{ url: string }>) => {
    return Promise.all(
      items.map(async (item) => {
        const res = await getMediaFromCache(item.url);
        return {
          url: item.url,
          data: res.data ? new Uint8Array(res.data) : null,
          mime: res.mime,
        };
      })
    );
  });

  ipcMain.handle('media:save', async (_event, cacheKey: string, dataInput: any, mimeType: string, chatId?: string, messageId?: string) => {
    let buf: Buffer;
    if (Buffer.isBuffer(dataInput)) {
      buf = dataInput;
    } else if (dataInput instanceof Uint8Array || dataInput instanceof ArrayBuffer) {
      buf = Buffer.from(dataInput as any);
    } else if (typeof dataInput === 'string') {
      buf = Buffer.from(dataInput, 'base64');
    } else {
      return false;
    }
    console.log('[Main] media:save called:', { cacheKey, mimeType, chatId, messageId, bytes: buf.length });
    const pathSaved = await saveMediaToCache(cacheKey, buf, mimeType, chatId, messageId);
    return !!pathSaved;
  });

  ipcMain.handle('media:clear', async (_event, categories?: string[]) => ({ deleted: await clearAllMediaCache(categories) }));
  ipcMain.handle('media:stats', async () => await getMediaStats());
  ipcMain.handle('media:evict', async (_event, maxBytes?: number) => ({ deleted: await evictMediaToSizeLimit(maxBytes || MAX_CACHE_SIZE) }));
  ipcMain.handle('media:evict-by-age', async (_event, maxAgeMs: number) => ({ deleted: await evictMediaByAge(maxAgeMs) }));
  ipcMain.handle('media:evict-by-size', async (_event, targetBytes: number) => ({ deleted: await evictMediaToSizeLimit(targetBytes) }));

  ipcMain.handle('media:detailed-stats', async () => {
    const dbPath = getMediaDbPath();
    if (nativeModule && nativeModule.rustCacheGetDetailedStats) {
      try {
        const stats = nativeModule.rustCacheGetDetailedStats(dbPath);
        return {
          totalCount: stats.totalCount,
          totalSize: stats.totalSize,
          photos: stats.photos,
          stickers: stats.stickers,
          voice: stats.voice,
          videos: stats.videos,
          other: stats.other,
          byType: stats.byType,
        };
      } catch { }
    }
    const db = await initMediaDb();
    const rows: any[] = await new Promise((resolve, reject) => {
      db.all(
        'SELECT mime_type, COUNT(*) as count, SUM(file_size) as size FROM media_cache WHERE download_status = "downloaded" GROUP BY mime_type',
        (err, res) => {
          if (err) reject(err);
          else resolve(res || []);
        }
      );
    });
    const totalCount = rows.reduce((acc, r) => acc + (r.count || 0), 0);
    const totalSize = rows.reduce((acc, r) => acc + (r.size || 0), 0);
    const byType: Record<string, { count: number; size: number }> = {};
    for (const row of rows) {
      byType[row.mime_type || 'application/octet-stream'] = {
        count: row.count || 0,
        size: row.size || 0,
      };
    }
    return { rows, totalCount, totalSize, byType };
  });

  ipcMain.handle('media:chat-stats', async () => {
    const dbPath = getMediaDbPath();
    if (nativeModule && nativeModule.rustCacheGetChatStats) {
      try {
        const rows = nativeModule.rustCacheGetChatStats(dbPath);
        return rows.map((r: any) => ({
          chat_id: r.chatId,
          count: r.count,
          size: r.size,
        }));
      } catch { }
    }
    const db = await initMediaDb();
    return new Promise((resolve, reject) => {
      db.all(
        `SELECT chat_id, COUNT(*) as count, SUM(file_size) as size
         FROM media_cache
         WHERE download_status = 'downloaded' AND chat_id IS NOT NULL AND chat_id != ''
         GROUP BY chat_id
         ORDER BY size DESC`,
        (err, rows) => {
          if (err) reject(err);
          else resolve(rows || []);
        }
      );
    });
  });

  ipcMain.handle('system:disk-space', async () => {
    try {
      const mediaDir = getMediaDir();
      const root = path.parse(mediaDir).root || 'C:\\';
      const stats = fs.statfsSync(root);
      const total = stats.blocks * stats.bsize;
      const free = stats.bfree * stats.bsize;
      return { total, free, used: total - free };
    } catch {
      return { total: 0, free: 0, used: 0 };
    }
  });

  ipcMain.handle('media:set-limit', async (_event, { size }: { type?: string; size: number }) => {
    const current = await getTotalDownloadedSize();
    if (current > size) {
      return { deleted: await evictMediaToSizeLimit(size) };
    }
    return { deleted: 0 };
  });

  ipcMain.handle('media:delete-by-chat', async (_event, chatId: string) => ({ deleted: await deleteMediaByChat(chatId) }));

  ipcMain.handle('media:get-folder-info', async () => {
    const currentPath = getMediaDir();
    const defaultDir = path.join(app.getPath('downloads'), 'orBIT');
    const isDefault = !configuredMediaDir || path.resolve(currentPath) === path.resolve(defaultDir);
    const exists = fs.existsSync(currentPath);
    return { path: currentPath, isDefault, exists };
  });

  ipcMain.handle('media:pick-folder', async () => {
    if (nativeModule && nativeModule.rustCachePickDirectory) {
      try {
        const picked = await nativeModule.rustCachePickDirectory();
        if (picked) {
          setConfiguredMediaDir(picked);
          return { success: true, path: picked };
        }
      } catch { }
    }
    const res = await dialog.showOpenDialog({ properties: ['openDirectory', 'createDirectory'] });
    if (!res.canceled && res.filePaths.length > 0) {
      setConfiguredMediaDir(res.filePaths[0]);
      return { success: true, path: res.filePaths[0] };
    }
    return { success: false, path: getMediaDir() };
  });

  ipcMain.handle('media:reset-folder', async () => {
    setConfiguredMediaDir(null);
    return { success: true, path: getMediaDir() };
  });

  ipcMain.handle('media:open-folder', async () => {
    const currentPath = getMediaDir();
    if (fs.existsSync(currentPath)) {
      await shell.openPath(currentPath);
      return true;
    }
    await shell.openPath(app.getPath('downloads'));
    return false;
  });

  ipcMain.handle('system:optimize-memory', async () => {
    let pids: number[] = [];
    try {
      pids = app.getAppMetrics().map((m) => m.pid);
    } catch { }
    let trimmed = false;
    if (nativeModule && nativeModule.rustOptimizeMemoryAll) {
      try {
        trimmed = nativeModule.rustOptimizeMemoryAll(pids);
      } catch { }
    } else if (nativeModule && nativeModule.trimMemory) {
      try {
        nativeModule.trimMemory();
        for (const pid of pids) nativeModule.trimMemory(pid);
        trimmed = true;
      } catch { }
    }
    if (global.gc) {
      try { global.gc(); } catch { }
    }
    let info: any = null;
    if (nativeModule && nativeModule.rustGetProcessMemoryInfo) {
      try {
        info = nativeModule.rustGetProcessMemoryInfo();
      } catch { }
    }
    if (!info) {
      const mem = process.memoryUsage();
      info = {
        workingSetBytes: mem.rss,
        peakWorkingSetBytes: mem.rss,
        pagefileBytes: mem.heapUsed,
      };
    }
    return { success: true, trimmed, memory: info };
  });

  ipcMain.handle('system:get-memory', async () => {
    if (nativeModule && nativeModule.rustGetProcessMemoryInfo) {
      try {
        return nativeModule.rustGetProcessMemoryInfo();
      } catch { }
    }
    const mem = process.memoryUsage();
    return {
      workingSetBytes: mem.rss,
      peakWorkingSetBytes: mem.rss,
      pagefileBytes: mem.heapUsed,
    };
  });
}

function isBufferPlaintext(buf: Buffer): boolean {
  if (!buf || buf.length < 4) return false;
  if (buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff) return true;
  if (buf[0] === 0x89 && buf[1] === 0x50 && buf[2] === 0x4e && buf[3] === 0x47) return true;
  if (buf[0] === 0x47 && buf[1] === 0x49 && buf[2] === 0x46) return true;
  if (buf.length >= 12 && buf.subarray(0, 4).toString('ascii') === 'RIFF') {
    const sub = buf.subarray(8, 12).toString('ascii');
    if (sub === 'WEBP' || sub === 'WAVE' || sub === 'AVI ') return true;
  }
  if (buf.length >= 8) {
    const box = buf.subarray(4, 8).toString('ascii');
    if (box === 'ftyp' || box === 'moov' || box === 'mdat' || box === 'wide' || box === 'free' || box === 'skip') {
      return true;
    }
  }
  if (buf.length >= 2 && buf[0] === 0x1a && buf[1] === 0x45) return true;
  if (buf.length >= 4 && buf.subarray(0, 4).toString('ascii') === 'OggS') return true;
  if (buf.length >= 3 && buf.subarray(0, 3).toString('ascii') === 'ID3') return true;
  if (buf.length >= 2 && buf[0] === 0xff && (buf[1] & 0xe0) === 0xe0) return true;
  if (buf.length >= 4 && buf.subarray(0, 4).toString('ascii') === 'fLaC') return true;
  if (buf.length >= 4 && buf.subarray(0, 4).toString('ascii') === '%PDF') return true;
  return false;
}

function detectMimeFromBuffer(buf: Buffer, fallbackUrl: string, hintFileName?: string, hintMime?: string): string {
  if (hintMime && hintMime !== 'application/octet-stream' && !hintMime.includes('undefined')) {
    if (buf.length >= 2 && buf[0] === 0x1a && buf[1] === 0x45) {
      return hintMime.startsWith('audio/') ? 'audio/webm' : 'video/webm';
    }
    return hintMime;
  }
  if (buf.length >= 2 && buf[0] === 0xff && buf[1] === 0xd8) return 'image/jpeg';
  if (buf.length >= 4) {
    if (buf[0] === 0x89 && buf[1] === 0x50 && buf[2] === 0x4e && buf[3] === 0x47) return 'image/png';
    if (buf[0] === 0x47 && buf[1] === 0x49 && buf[2] === 0x46) return 'image/gif';
    if (buf.length >= 12 && buf.subarray(0, 4).toString('ascii') === 'RIFF' && buf.subarray(8, 12).toString('ascii') === 'WEBP') return 'image/webp';
    if (buf.length >= 12 && buf.subarray(0, 4).toString('ascii') === 'RIFF' && buf.subarray(8, 12).toString('ascii') === 'WAVE') return 'audio/wav';
    if (buf.subarray(0, 4).toString('ascii') === 'fLaC') return 'audio/flac';
    if (buf.length >= 8) {
      const box = buf.subarray(4, 8).toString('ascii');
      if (box === 'ftyp' || box === 'moov' || box === 'mdat' || box === 'wide' || box === 'free' || box === 'skip') {
        const isAudio = fallbackUrl.toLowerCase().endsWith('.m4a') || hintFileName?.toLowerCase().endsWith('.m4a');
        return isAudio ? 'audio/mp4' : 'video/mp4';
      }
    }
    if (buf.subarray(0, 4).toString('ascii') === 'OggS') return 'audio/ogg';
    if (buf.subarray(0, 3).toString('ascii') === 'ID3' || (buf[0] === 0xff && (buf[1] & 0xe0) === 0xe0)) return 'audio/mpeg';
    if (buf[0] === 0x1a && buf[1] === 0x45) {
      const isAudio = fallbackUrl.toLowerCase().includes('voice_') ||
        (hintFileName && hintFileName.toLowerCase().includes('voice')) ||
        fallbackUrl.toLowerCase().endsWith('.weba') ||
        (hintFileName && hintFileName.toLowerCase().endsWith('.weba')) ||
        (hintMime && hintMime.startsWith('audio/'));
      return isAudio ? 'audio/webm' : 'video/webm';
    }
    if (buf.subarray(0, 4).toString('ascii') === '%PDF') return 'application/pdf';
  }
  const checkUrl = hintFileName || fallbackUrl;
  const ext = path.extname(checkUrl.split('?')[0]).toLowerCase();
  if (ext === '.mp4') return 'video/mp4';
  if (ext === '.webm') return 'video/webm';
  if (ext === '.weba') return 'audio/webm';
  if (ext === '.ogg' || ext === '.opus') return 'audio/ogg';
  if (ext === '.mp3') return 'audio/mpeg';
  if (ext === '.wav') return 'audio/wav';
  if (ext === '.flac') return 'audio/flac';
  if (ext === '.m4a' || ext === '.aac') return 'audio/mp4';
  if (ext === '.png') return 'image/png';
  if (ext === '.jpg' || ext === '.jpeg') return 'image/jpeg';
  if (ext === '.webp') return 'image/webp';
  if (ext === '.gif') return 'image/gif';
  if (ext === '.pdf') return 'application/pdf';
  return 'application/octet-stream';
}

function decryptMediaBuffer(rawBuf: Buffer, secretHex: string): Buffer {
  if (!secretHex || !secretHex.trim()) return rawBuf;
  const cleanHex = secretHex.trim().toLowerCase();

  if (nativeModule && nativeModule.decryptFile) {
    try {
      const dec = nativeModule.decryptFile(rawBuf, secretHex);
      if (dec && dec.length > 0) return Buffer.from(dec);
    } catch { }
  }

  if (rawBuf.length < 28) return rawBuf;
  const iv = rawBuf.subarray(0, 12);
  const authTag = rawBuf.subarray(rawBuf.length - 16);
  const ciphertext = rawBuf.subarray(12, rawBuf.length - 16);

  try {
    const rawKey = Buffer.from(cleanHex, 'hex');
    if (rawKey.length === 32) {
      const decipher = crypto.createDecipheriv('aes-256-gcm', rawKey, iv);
      decipher.setAuthTag(authTag);
      return Buffer.concat([decipher.update(ciphertext), decipher.final()]);
    }
  } catch { }

  try {
    const rawKey = Buffer.from(cleanHex, 'hex');
    const derivedKey = Buffer.from(
      crypto.hkdfSync(
        'sha256',
        rawKey,
        Buffer.from('orbita-file-key', 'utf-8'),
        Buffer.from('file-encryption', 'utf-8'),
        32
      )
    );
    const decipher = crypto.createDecipheriv('aes-256-gcm', derivedKey, iv);
    decipher.setAuthTag(authTag);
    return Buffer.concat([decipher.update(ciphertext), decipher.final()]);
  } catch {
    return rawBuf;
  }
}

function runProcessCapture(cmd: string, args: string[], timeoutMs = 25000): Promise<{ stdout: Buffer; stderr: string; code: number }> {
  return new Promise((resolve) => {
    try {
      const child = spawn(cmd, args, { windowsHide: true });
      const outChunks: Buffer[] = [];
      let errStr = '';

      child.stdout?.on('data', (c) => outChunks.push(Buffer.isBuffer(c) ? c : Buffer.from(c)));
      child.stderr?.on('data', (c) => { errStr += c.toString(); });

      const timer = setTimeout(() => {
        try { child.kill(); } catch {}
        resolve({ stdout: Buffer.concat(outChunks), stderr: errStr, code: -1 });
      }, timeoutMs);

      child.on('close', (code) => {
        clearTimeout(timer);
        resolve({ stdout: Buffer.concat(outChunks), stderr: errStr, code: code ?? 0 });
      });

      child.on('error', (err) => {
        clearTimeout(timer);
        resolve({ stdout: Buffer.concat(outChunks), stderr: err.message, code: -1 });
      });
    } catch (e: any) {
      resolve({ stdout: Buffer.alloc(0), stderr: e?.message || '', code: -1 });
    }
  });
}

function registerOrbitaMediaProtocol() {
  protocol.handle('orbita-media', async (request) => {
    try {
      const parsedUrl = new URL(request.url);
      const mediaUrl = parsedUrl.searchParams.get('url');
      const secret = parsedUrl.searchParams.get('secret') || '';
      const chatId = parsedUrl.searchParams.get('chatId') || undefined;
      const messageId = parsedUrl.searchParams.get('messageId') || undefined;
      const hintFileName = parsedUrl.searchParams.get('filename') || undefined;
      const hintMime = parsedUrl.searchParams.get('mime') || undefined;

      if (!mediaUrl) {
        return new Response('Missing URL', { status: 400 });
      }

      let item = await getMediaFromCache(mediaUrl);

      if (!item.data) {
        let rawBuf: Buffer | null = null;
        if (mediaUrl.startsWith('http://') || mediaUrl.startsWith('https://')) {
          const response = await fetch(mediaUrl);
          if (!response.ok) {
            return new Response('Not found', { status: 404 });
          }
          const arrayBuf = await response.arrayBuffer();
          rawBuf = Buffer.from(arrayBuf) as Buffer;
        } else {
          const localPath = path.resolve(mediaUrl.startsWith('file://') ? fileURLToPath(mediaUrl) : mediaUrl);
          const allowedBase1 = path.resolve(app.getPath('userData'));
          const allowedBase2 = path.resolve(app.getPath('temp'));
          const isAllowed = localPath.startsWith(allowedBase1 + path.sep) || localPath.startsWith(allowedBase2 + path.sep);
          if (!isAllowed) {
            return new Response('Forbidden', { status: 403 });
          }
          if (fs.existsSync(localPath)) {
            rawBuf = fastReadFile(localPath);
          } else {
            return new Response('Not found', { status: 404 });
          }
        }

        if (secret) {
          const dec = decryptMediaBuffer(rawBuf, secret);
          if (dec !== rawBuf) {
            rawBuf = dec;
          }
        }

        const mime = detectMimeFromBuffer(rawBuf, mediaUrl, hintFileName, hintMime);
        await saveMediaToCache(mediaUrl, rawBuf, mime, chatId, messageId);
        item = { data: rawBuf, mime };
      } else {
        if (secret && item.data) {
          const dec = decryptMediaBuffer(item.data, secret);
          if (dec !== item.data) {
            const mime = detectMimeFromBuffer(dec, mediaUrl, hintFileName, hintMime);
            await saveMediaToCache(mediaUrl, dec, mime, chatId, messageId);
            item = { data: dec, mime };
          }
        }
        if (item.data && isBufferPlaintext(item.data)) {
          const correctedMime = detectMimeFromBuffer(item.data, mediaUrl, hintFileName, hintMime);
          if (correctedMime !== 'application/octet-stream' && correctedMime !== item.mime) {
            await saveMediaToCache(mediaUrl, item.data, correctedMime, chatId, messageId);
            item.mime = correctedMime;
          }
        }
      }

      if (!item.data) {
        return new Response('Media not available', { status: 404 });
      }

      let data = item.data;
      let mimeType = item.mime || 'application/octet-stream';

      const isLikelyVideo =
        mimeType.startsWith('video/') ||
        mimeType === 'application/octet-stream' ||
        Boolean(hintFileName && /\.(mp4|mov|avi|webm|mkv|m4v)$/i.test(hintFileName)) ||
        /\.(mp4|mov|avi|webm|mkv|m4v)(\?.*)?$/i.test(mediaUrl);

      if (isLikelyVideo && (!mimeType || mimeType === 'application/octet-stream')) {
        mimeType = 'video/mp4';
      }

      const isHevcOrUnsupported =
        data.includes(Buffer.from('hvc1')) ||
        data.includes(Buffer.from('hev1')) ||
        data.includes(Buffer.from('dvh1')) ||
        data.includes(Buffer.from('dvhe')) ||
        data.includes(Buffer.from('apcn')) ||
        mimeType === 'video/quicktime' ||
        Boolean(hintFileName && /\.(mov|avi|mkv|m4v)$/i.test(hintFileName));

      if (isLikelyVideo && isHevcOrUnsupported) {
        try {
          const tempIn = path.join(app.getPath('temp'), `orbita_trans_${Date.now()}_${Math.random().toString(36).substring(2, 6)}.mp4`);
          const tempOut = path.join(app.getPath('temp'), `orbita_h264_${Date.now()}_${Math.random().toString(36).substring(2, 6)}.mp4`);
          fs.writeFileSync(tempIn, data);
          const trans = await runProcessCapture('ffmpeg', [
            '-i', tempIn,
            '-c:v', 'libx264',
            '-preset', 'ultrafast',
            '-crf', '23',
            '-pix_fmt', 'yuv420p',
            '-c:a', 'aac',
            '-movflags', '+faststart',
            '-y',
            tempOut,
          ], 60000);
          try { fs.unlinkSync(tempIn); } catch {}
          if (trans.code === 0 && fs.existsSync(tempOut)) {
            const h264Buf = fs.readFileSync(tempOut);
            try { fs.unlinkSync(tempOut); } catch {}
            if (h264Buf.length > 0) {
              data = h264Buf;
              mimeType = 'video/mp4';
              await saveMediaToCache(mediaUrl, h264Buf, 'video/mp4', chatId, messageId);
            }
          }
        } catch {}
      }

      const totalSize = data.length;

      const rangeHeader = request.headers.get('range');
      if (rangeHeader) {
        const parts = rangeHeader.replace(/bytes=/, '').split('-');
        const start = parseInt(parts[0], 10) || 0;
        let end = parts[1] ? parseInt(parts[1], 10) : totalSize - 1;
        if (isNaN(end) || end >= totalSize) end = totalSize - 1;
        const chunk = data.subarray(start, end + 1);

        return new Response(new Uint8Array(chunk), {
          status: 206,
          statusText: 'Partial Content',
          headers: {
            'Content-Type': mimeType,
            'Content-Range': `bytes ${start}-${end}/${totalSize}`,
            'Content-Length': String(chunk.length),
            'Accept-Ranges': 'bytes',
            'Cache-Control': 'no-cache',
          },
        });
      }

      return new Response(new Uint8Array(data), {
        status: 200,
        headers: {
          'Content-Type': mimeType,
          'Content-Length': String(totalSize),
          'Accept-Ranges': 'bytes',
          'Cache-Control': 'public, max-age=31536000, immutable',
        },
      });
    } catch (err) {
      console.error('[Protocol] orbita-media error:', err);
      return new Response('Internal error', { status: 500 });
    }
  });
}

// -----------------------------------------------------------------------------
// 4. Downloads Helpers
// -----------------------------------------------------------------------------
const DOWNLOADS_SUBDIR = 'orBIT';

function getDownloadsDir(): string {
  return path.join(app.getPath('downloads'), DOWNLOADS_SUBDIR);
}

function ensureDownloadsDir(): void {
  const dir = getDownloadsDir();
  if (!fs.existsSync(dir)) fs.mkdirSync(dir, { recursive: true });
}

function saveDownloadedFile(buffer: Buffer, fileName: string): string {
  const dir = getDownloadsDir();
  ensureDownloadsDir();
  let target = path.join(dir, fileName);
  let counter = 1;

  while (fs.existsSync(target)) {
    const ext = path.extname(fileName);
    const base = path.basename(fileName, ext);
    target = path.join(dir, `${base} (${counter})${ext}`);
    counter++;
  }

  fs.writeFileSync(target, buffer);
  return target;
}

function registerDownloadsIpcHandlers() {
  ensureDownloadsDir();
  ipcMain.handle('downloads:save', async (_event, base64Data: string, fileName: string) => {
    const buf = Buffer.from(base64Data, 'base64');
    const savedPath = saveDownloadedFile(buf, fileName);
    return { path: savedPath };
  });

  ipcMain.handle('downloads:save-as', async (_event, dataOrUrl: string | Uint8Array | ArrayBuffer, fileName: string, filters?: Array<{ name: string; extensions: string[] }>) => {
    try {
      const defaultPath = path.join(app.getPath('downloads'), fileName || 'file');
      const targetWindow = mainWindow && !mainWindow.isDestroyed() ? mainWindow : undefined;
      const res = targetWindow
        ? await dialog.showSaveDialog(targetWindow, { defaultPath, filters })
        : await dialog.showSaveDialog({ defaultPath, filters });

      if (res.canceled || !res.filePath) {
        return { canceled: true };
      }
      let buf: Buffer;
      if (typeof dataOrUrl === 'string') {
        if (dataOrUrl.startsWith('http://') || dataOrUrl.startsWith('https://')) {
          const response = await fetch(dataOrUrl);
          const arrayBuf = await response.arrayBuffer();
          buf = Buffer.from(arrayBuf);
        } else {
          const cleanBase64 = dataOrUrl.replace(/^data:[^;]+;base64,/, '');
          buf = Buffer.from(cleanBase64, 'base64');
        }
      } else if (Buffer.isBuffer(dataOrUrl)) {
        buf = dataOrUrl;
      } else if (dataOrUrl instanceof ArrayBuffer) {
        buf = Buffer.from(dataOrUrl);
      } else {
        buf = Buffer.from(dataOrUrl.buffer, dataOrUrl.byteOffset, dataOrUrl.byteLength);
      }
      await fs.promises.writeFile(res.filePath, buf);
      return { success: true, path: res.filePath };
    } catch (err) {
      console.error('downloads:save-as error:', err);
      return { success: false, error: String(err) };
    }
  });

  ipcMain.handle('app:trim-memory', async () => {
    trimAppMemory(true);
    return true;
  });

  ipcMain.handle('orbita:copy-image', async (_event, base64Data: string) => {
    try {
      const cleanBase64 = base64Data.replace(/^data:image\/\w+;base64,/, '');
      const buf = Buffer.from(cleanBase64, 'base64');
      const img = nativeImage.createFromBuffer(buf);
      if (img.isEmpty()) {
        return { success: false, error: 'Empty image' };
      }
      clipboard.writeImage(img);
      return { success: true };
    } catch (err) {
      console.error('orbita:copy-image error:', err);
      return { success: false, error: String(err) };
    }
  });

  ipcMain.handle('orbita:open-file', async (_event, data: string | Uint8Array | ArrayBuffer, fileName: string) => {
    try {
      const sanitizedName = (fileName || 'file.dat').replace(/[<>:"/\\|?*]/g, '_');
      const tempDir = path.join(app.getPath('temp'), 'orBIT_Files');
      if (!fs.existsSync(tempDir)) {
        fs.mkdirSync(tempDir, { recursive: true });
      }
      const filePath = path.join(tempDir, sanitizedName);
      let buf: Buffer;
      if (typeof data === 'string') {
        const cleanBase64 = data.replace(/^data:[^;]+;base64,/, '');
        buf = Buffer.from(cleanBase64, 'base64');
      } else if (Buffer.isBuffer(data)) {
        buf = data;
      } else if (data instanceof ArrayBuffer) {
        buf = Buffer.from(data);
      } else {
        buf = Buffer.from(data.buffer, data.byteOffset, data.byteLength);
      }
      fs.writeFileSync(filePath, buf);
      const ext = path.extname(sanitizedName).toLowerCase();
      if (DANGEROUS_EXTENSIONS.has(ext) || isDangerousExecutable(filePath)) {
        shell.showItemInFolder(filePath);
        return { success: false, error: 'BLOCKED_DANGEROUS_FILE' };
      }
      const err = await shell.openPath(filePath);
      if (err) {
        return { success: false, error: err };
      }
      return { success: true, path: filePath };
    } catch (err) {
      console.error('orbita:open-file error:', err);
      return { success: false, error: String(err) };
    }
  });

  ipcMain.handle('downloads:open', async (_event, fileName?: string) => {
    const dir = getDownloadsDir();
    if (fileName) {
      const sanitized = path.basename(fileName);
      const full = path.join(dir, sanitized);
      if (fs.existsSync(full)) {
        const ext = path.extname(full).toLowerCase();
        if (DANGEROUS_EXTENSIONS.has(ext) || isDangerousExecutable(full)) {
          shell.showItemInFolder(full);
          return;
        }
        await shell.openPath(full);
      }
    } else {
      await shell.openPath(dir);
    }
  });
}

// -----------------------------------------------------------------------------
// 5. Encrypted KV Store & Message History in SQLite
// -----------------------------------------------------------------------------
const APP_DB_NAME = 'orbita.db';
const KV_TABLE = 'kv_store';
const MSG_TABLE = 'messages';
let appDbInstance: sqlite3.Database | null = null;

function getAppDbPath(): string {
  return path.join(app.getPath('userData'), APP_DB_NAME);
}

function initStorageDb(): Promise<void> {
  if (nativeModule && nativeModule.rustStorageInitDb) {
    try {
      nativeModule.rustStorageInitDb(getAppDbPath());
    } catch (e) {
      console.error('[RustStorage] rustStorageInitDb error:', e);
    }
  }

  return new Promise((resolve, reject) => {
    const dbPath = getAppDbPath();
    appDbInstance = new sqlite3.Database(dbPath);
    appDbInstance.configure('busyTimeout', 5000);
    appDbInstance.serialize(() => {
      appDbInstance!.run('PRAGMA busy_timeout = 5000;');
      appDbInstance!.run('PRAGMA journal_mode = WAL;');
      appDbInstance!.run('PRAGMA synchronous = NORMAL;');
      appDbInstance!.run('PRAGMA wal_autocheckpoint = 2000;');
      appDbInstance!.run('PRAGMA cache_size = -8192;');
      appDbInstance!.run(
        `
        CREATE TABLE IF NOT EXISTS ${KV_TABLE} (
          key TEXT PRIMARY KEY,
          value TEXT NOT NULL
        )
      `
      );
      appDbInstance!.run(
        `
        CREATE TABLE IF NOT EXISTS ${MSG_TABLE} (
          id TEXT PRIMARY KEY,
          chat_id TEXT NOT NULL,
          message_data TEXT NOT NULL,
          created_at INTEGER NOT NULL
        )
      `
      );
      appDbInstance!.run(`
        CREATE INDEX IF NOT EXISTS idx_messages_chat_id ON ${MSG_TABLE}(chat_id)
      `);
      appDbInstance!.run(
        `
        CREATE INDEX IF NOT EXISTS idx_messages_created_at ON ${MSG_TABLE}(created_at)
      `,
        (err) => {
          if (err) reject(err);
          else resolve();
        }
      );
    });
  });
}

function closeStorageDb(): Promise<void> {
  flushKvWritesSync();
  if (nativeModule && nativeModule.rustStorageCloseDb) {
    try {
      nativeModule.rustStorageCloseDb(getAppDbPath());
    } catch {}
  }
  return new Promise((resolve, reject) => {
    if (appDbInstance) {
      appDbInstance.run('PRAGMA wal_checkpoint(TRUNCATE);', () => {
        appDbInstance!.close((err) => {
          appDbInstance = null;
          if (err) reject(err);
          else resolve();
        });
      });
    } else {
      resolve();
    }
  });
}

function getDb(): sqlite3.Database {
  if (!appDbInstance) throw new Error('Storage not initialized');
  return appDbInstance;
}

function getVaultDir(): string {
  const dir = path.join(app.getPath('userData'), 'vault');
  if (!fs.existsSync(dir)) {
    try {
      fs.mkdirSync(dir, { recursive: true });
    } catch {}
  }
  return dir;
}

function writeVaultShadow(key: string, value: string) {
  try {
    const safeKey = key.replace(/[^a-zA-Z0-9_-]/g, '_');
    const filePath = path.join(getVaultDir(), `${safeKey}.enc`);
    const enc = encryptData(Buffer.from(value, 'utf8'));
    fs.writeFileSync(filePath, enc);
  } catch (err) {
    console.error(`[Storage] Failed to write vault shadow for "${key}":`, err);
  }
}

function readVaultShadow(key: string): string | null {
  try {
    const safeKey = key.replace(/[^a-zA-Z0-9_-]/g, '_');
    const filePath = path.join(getVaultDir(), `${safeKey}.enc`);
    if (fs.existsSync(filePath)) {
      const raw = fs.readFileSync(filePath);
      const dec = decryptData(raw);
      if (dec) return dec.toString('utf8');
    }
  } catch (err) {
    console.error(`[Storage] Failed to read vault shadow for "${key}":`, err);
  }
  return null;
}

function deleteVaultShadow(key: string) {
  try {
    const safeKey = key.replace(/[^a-zA-Z0-9_-]/g, '_');
    const filePath = path.join(getVaultDir(), `${safeKey}.enc`);
    if (fs.existsSync(filePath)) {
      fs.unlinkSync(filePath);
    }
  } catch {}
}

type KvWaiter = { resolve: () => void; reject: (err: unknown) => void };
const kvWriteQueue = new Map<string, { value: string; timer?: NodeJS.Timeout; waiters: KvWaiter[] }>();

function flushKvWritesSync() {
  if (kvWriteQueue.size === 0) return;

  let masterKey: Buffer | null = null;
  try {
    masterKey = getMasterKey();
  } catch (err) {
    console.error('[Storage] Cannot flush KV writes, local key unavailable:', err);
    return;
  }

  if (!masterKey) {
    console.error('[Storage] Cannot flush KV writes while storage is locked');
    return;
  }

  for (const [key, item] of Array.from(kvWriteQueue.entries())) {
    if (item.timer) {
      clearTimeout(item.timer);
      item.timer = undefined;
    }
    try {
      let wroteViaRust = false;
      if (nativeModule && nativeModule.rustStorageKvSet) {
        try {
          nativeModule.rustStorageKvSet(getAppDbPath(), key, item.value, masterKey.toString('hex'), getVaultDir());
          wroteViaRust = true;
        } catch (rustErr) {
          console.error(`[Storage] rustStorageKvSet failed during flush for "${key}":`, rustErr);
        }
      }
      if (!wroteViaRust) {
        const encrypted = encryptData(Buffer.from(item.value, 'utf8')).toString('base64');
        getDb().run(`INSERT OR REPLACE INTO ${KV_TABLE} (key, value) VALUES (?, ?)`, [key, encrypted], (dbErr) => {
          if (dbErr) {
            console.error(`[Storage] Failed to flush KV key "${key}" to SQLite:`, dbErr);
            if (!kvWriteQueue.has(key)) {
              kvWriteQueue.set(key, { value: item.value, waiters: [] });
            }
          }
        });
      }
      kvWriteQueue.delete(key);
      for (const w of item.waiters) w.resolve();
    } catch (err) {
      console.error(`[Storage] Failed to flush KV key "${key}", preserving in queue:`, err);
    }
  }

  if (nativeModule && nativeModule.rustStorageKvFlush) {
    try {
      nativeModule.rustStorageKvFlush(getAppDbPath());
    } catch (err) {
      console.error('[Storage] rustStorageKvFlush failed:', err);
    }
  }
}

function getKvValue(key: string): Promise<string | null> {
  const pending = kvWriteQueue.get(key);
  if (pending) {
    return Promise.resolve(pending.value);
  }

  let masterKey: Buffer | null = null;
  try {
    masterKey = getMasterKey();
  } catch (err) {
    return Promise.reject(err);
  }

  if (!masterKey) {
    return Promise.resolve(null);
  }

  if (nativeModule && nativeModule.rustStorageKvGet) {
    try {
      const res = nativeModule.rustStorageKvGet(getAppDbPath(), key, masterKey.toString('hex'), getVaultDir());
      if (res !== undefined && res !== null) {
        return Promise.resolve(res);
      }
    } catch (err) {
      console.error(`[Storage] rustStorageKvGet failed for "${key}":`, err);
    }
  }

  return new Promise((resolve, reject) => {
    getDb().get(`SELECT value FROM ${KV_TABLE} WHERE key = ?`, [key], (err, row: any) => {
      if (err) {
        console.error(`[Storage] SQLite read failed for KV key "${key}":`, err);
      }
      if (!err && row) {
        const raw = Buffer.from(row.value, 'base64');
        const decrypted = decryptData(raw);
        if (decrypted) {
          return resolve(decrypted.toString('utf8'));
        }
        console.error(`[Storage] Failed to decrypt KV key "${key}" from SQLite`);
      }
      const shadow = readVaultShadow(key);
      if (shadow !== null) {
        try {
          const encrypted = encryptData(Buffer.from(shadow, 'utf8')).toString('base64');
          getDb().run(`INSERT OR REPLACE INTO ${KV_TABLE} (key, value) VALUES (?, ?)`, [key, encrypted]);
        } catch {}
        return resolve(shadow);
      }
      if (err) {
        return reject(err);
      }
      if (row) {
        return reject(new Error(`Failed to decrypt KV key "${key}"`));
      }
      resolve(null);
    });
  });
}

function setKvValue(key: string, value: string): Promise<void> {
  let masterKey: Buffer | null = null;
  try {
    masterKey = getMasterKey();
  } catch (err) {
    return Promise.reject(err);
  }

  if (!masterKey) {
    return Promise.reject(new Error('Storage is locked'));
  }

  const isCritical = key.includes('auth') || key.includes('chat') || key.includes('registry') || key.includes('account');

  if (isCritical) {
    const existing = kvWriteQueue.get(key);
    const pendingWaiters = existing ? existing.waiters : [];
    if (existing && existing.timer) {
      clearTimeout(existing.timer);
    }
    kvWriteQueue.delete(key);

    if (nativeModule && nativeModule.rustStorageKvSet) {
      try {
        nativeModule.rustStorageKvSet(getAppDbPath(), key, value, masterKey.toString('hex'), getVaultDir());
        for (const w of pendingWaiters) w.resolve();
        return Promise.resolve();
      } catch (rustErr) {
        console.error(`[Storage] rustStorageKvSet failed for critical key "${key}", falling back to Node sqlite3:`, rustErr);
      }
    }

    writeVaultShadow(key, value);
    return new Promise((resolve, reject) => {
      try {
        const encrypted = encryptData(Buffer.from(value, 'utf8')).toString('base64');
        getDb().run(`INSERT OR REPLACE INTO ${KV_TABLE} (key, value) VALUES (?, ?)`, [key, encrypted], (err) => {
          if (err) {
            for (const w of pendingWaiters) w.reject(err);
            reject(err);
          } else {
            for (const w of pendingWaiters) w.resolve();
            resolve();
          }
        });
      } catch (e) {
        for (const w of pendingWaiters) w.reject(e);
        reject(e);
      }
    });
  }

  return new Promise((resolve, reject) => {
    const existing = kvWriteQueue.get(key);
    const waiters: KvWaiter[] = existing ? existing.waiters : [];
    waiters.push({ resolve, reject });
    if (existing && existing.timer) {
      clearTimeout(existing.timer);
    }

    const entry = { value, timer: undefined as NodeJS.Timeout | undefined, waiters };
    entry.timer = setTimeout(() => {
      if (kvWriteQueue.get(key) === entry) {
        kvWriteQueue.delete(key);
      }
      const finishResolve = () => {
        for (const w of entry.waiters) w.resolve();
      };
      const finishReject = (err: unknown) => {
        for (const w of entry.waiters) w.reject(err);
      };

      try {
        const currentKey = getMasterKey();
        if (!currentKey) {
          finishReject(new Error('Storage is locked'));
          return;
        }
        if (nativeModule && nativeModule.rustStorageKvSet) {
          try {
            nativeModule.rustStorageKvSet(getAppDbPath(), key, entry.value, currentKey.toString('hex'), getVaultDir());
            finishResolve();
            return;
          } catch (rustErr) {
            console.error(`[Storage] rustStorageKvSet failed for "${key}", falling back to Node sqlite3:`, rustErr);
          }
        }
        const encrypted = encryptData(Buffer.from(entry.value, 'utf8')).toString('base64');
        getDb().run(`INSERT OR REPLACE INTO ${KV_TABLE} (key, value) VALUES (?, ?)`, [key, encrypted], (err) => {
          if (err) finishReject(err);
          else finishResolve();
        });
      } catch (e) {
        finishReject(e);
      }
    }, 150);

    kvWriteQueue.set(key, entry);
  });
}

function deleteKvValue(key: string): Promise<void> {
  const existing = kvWriteQueue.get(key);
  if (existing && existing.timer) {
    clearTimeout(existing.timer);
  }
  kvWriteQueue.delete(key);

  if (nativeModule && nativeModule.rustStorageKvRemove) {
    try {
      nativeModule.rustStorageKvRemove(getAppDbPath(), key, getVaultDir());
      return Promise.resolve();
    } catch {}
  }

  deleteVaultShadow(key);
  return new Promise((resolve, reject) => {
    getDb().run(`DELETE FROM ${KV_TABLE} WHERE key = ?`, [key], (err) => {
      if (err) reject(err);
      else resolve();
    });
  });
}

function getMessages(chatId: string, limit?: number, offset?: number): Promise<any[]> {
  let masterKey: Buffer | null = null;
  try {
    masterKey = getMasterKey();
  } catch (err) {
    return Promise.reject(err);
  }
  if (!masterKey) {
    return Promise.resolve([]);
  }
  if (nativeModule && nativeModule.rustStorageGetMessages) {
    try {
      const jsonList: string[] = nativeModule.rustStorageGetMessages(
        getAppDbPath(),
        chatId,
        masterKey.toString('hex'),
        limit !== undefined ? limit : null,
        offset !== undefined ? offset : null
      );
      if (Array.isArray(jsonList)) {
        const items: any[] = [];
        for (const s of jsonList) {
          try {
            items.push(JSON.parse(s));
          } catch {}
        }
        return Promise.resolve(items);
      }
    } catch {}
  }

  return new Promise((resolve, reject) => {
    let sql: string;
    let params: any[];

    if (chatId.startsWith('account_2:::')) {
      sql = `SELECT id, message_data FROM ${MSG_TABLE} WHERE chat_id = ? ORDER BY created_at ASC`;
      params = [chatId];
    } else if (chatId.startsWith('account_1:::')) {
      const rawId = chatId.replace('account_1:::', '');
      sql = `SELECT id, message_data FROM ${MSG_TABLE} WHERE chat_id IN (?, ?) ORDER BY created_at ASC`;
      params = [chatId, rawId];
    } else {
      sql = `SELECT id, message_data FROM ${MSG_TABLE} WHERE chat_id IN (?, ?) ORDER BY created_at ASC`;
      params = [chatId, `account_1:::${chatId}`];
    }

    if (limit !== undefined) {
      sql += ' LIMIT ?';
      params.push(limit);
    }
    if (offset !== undefined) {
      sql += ' OFFSET ?';
      params.push(offset);
    }
    getDb().all(sql, params, (err, rows: any[]) => {
      if (err) return reject(err);
      const seenIds = new Set<string>();
      const items: any[] = [];
      for (const r of rows) {
        if (seenIds.has(r.id)) continue;
        seenIds.add(r.id);
        const dec = decryptData(Buffer.from(r.message_data, 'base64'));
        if (!dec) continue;
        try {
          items.push(JSON.parse(dec.toString('utf8')));
        } catch {}
      }
      resolve(items);
    });
  });
}

function addMessage(chatId: string, messageId: string, messageData: any): Promise<void> {
  let masterKey: Buffer | null = null;
  try {
    masterKey = getMasterKey();
  } catch (err) {
    return Promise.reject(err);
  }
  if (!masterKey) {
    return Promise.reject(new Error('Storage is locked'));
  }
  if (nativeModule && nativeModule.rustStorageAddMessage) {
    try {
      const json = JSON.stringify(messageData);
      const createdAt = messageData?.time || Date.now();
      nativeModule.rustStorageAddMessage(
        getAppDbPath(),
        chatId,
        messageId,
        json,
        masterKey.toString('hex'),
        createdAt
      );
      return Promise.resolve();
    } catch {}
  }

  return new Promise((resolve, reject) => {
    const json = JSON.stringify(messageData);
    const enc = encryptData(Buffer.from(json, 'utf8')).toString('base64');
    const createdAt = Date.now();
    getDb().run(
      `INSERT OR REPLACE INTO ${MSG_TABLE} (id, chat_id, message_data, created_at) VALUES (?, ?, ?, ?)`,
      [messageId, chatId, enc, createdAt],
      (err) => {
        if (err) reject(err);
        else resolve();
      }
    );
  });
}

function addMessagesBatch(chatId: string, messages: Array<{ id: string; messageData: any }>): Promise<void> {
  if (!messages || messages.length === 0) return Promise.resolve();
  let masterKey: Buffer | null = null;
  try {
    masterKey = getMasterKey();
  } catch (err) {
    return Promise.reject(err);
  }
  if (!masterKey) {
    return Promise.reject(new Error('Storage is locked'));
  }
  if (nativeModule && nativeModule.rustStorageAddMessagesBatch) {
    try {
      const json = JSON.stringify(messages);
      nativeModule.rustStorageAddMessagesBatch(
        getAppDbPath(),
        chatId,
        json,
        masterKey.toString('hex')
      );
      return Promise.resolve();
    } catch {}
  }

  return new Promise((resolve, reject) => {
    const db = getDb();
    db.serialize(() => {
      db.run('BEGIN TRANSACTION;');
      const stmt = db.prepare(`INSERT OR REPLACE INTO ${MSG_TABLE} (id, chat_id, message_data, created_at) VALUES (?, ?, ?, ?)`);
      for (const m of messages) {
        try {
          const json = JSON.stringify(m.messageData);
          const enc = encryptData(Buffer.from(json, 'utf8')).toString('base64');
          const createdAt = m.messageData?.time || Date.now();
          stmt.run([m.id, chatId, enc, createdAt]);
        } catch {}
      }
      stmt.finalize();
      db.run('COMMIT;', (err) => {
        if (err) reject(err);
        else resolve();
      });
    });
  });
}

function getAllRecentMessages(scopePrefix?: string, limitPerChat: number = 30): Promise<Record<string, any[]>> {
  let masterKey: Buffer | null = null;
  try {
    masterKey = getMasterKey();
  } catch (err) {
    return Promise.reject(err);
  }
  if (!masterKey) {
    return Promise.resolve({});
  }
  if (nativeModule && nativeModule.rustStorageGetAllRecentMessages) {
    try {
      const jsonStr: string = nativeModule.rustStorageGetAllRecentMessages(
        getAppDbPath(),
        scopePrefix || null,
        limitPerChat,
        masterKey.toString('hex')
      );
      if (jsonStr) {
        return Promise.resolve(JSON.parse(jsonStr));
      }
    } catch {}
  }

  return new Promise((resolve) => {
    const isAccount2 = scopePrefix === 'account_2';
    const sql = isAccount2
      ? `SELECT id, chat_id, message_data, created_at FROM ${MSG_TABLE} WHERE chat_id LIKE 'account_2:::%' ORDER BY created_at ASC`
      : `SELECT id, chat_id, message_data, created_at FROM ${MSG_TABLE} WHERE chat_id LIKE 'account_1:::%' OR chat_id NOT LIKE 'account_%:::%' ORDER BY created_at ASC`;

    getDb().all(sql, [], (err, rows: any[]) => {
      if (err || !rows) {
        resolve({});
        return;
      }
      const result: Record<string, any[]> = {};
      const seenIds = new Set<string>();
      for (const r of rows) {
        if (seenIds.has(r.id)) continue;
        seenIds.add(r.id);
        const dec = decryptData(Buffer.from(r.message_data, 'base64'));
        if (!dec) continue;
        try {
          const parsed = JSON.parse(dec.toString('utf8'));
          let rawChatId = r.chat_id;
          if (rawChatId.startsWith('account_1:::') || rawChatId.startsWith('account_2:::')) {
            rawChatId = rawChatId.replace(/^account_\d+:::/, '');
          }
          if (!result[rawChatId]) result[rawChatId] = [];
          result[rawChatId].push(parsed);
        } catch {}
      }
      for (const chatId of Object.keys(result)) {
        if (result[chatId].length > limitPerChat) {
          result[chatId] = result[chatId].slice(-limitPerChat);
        }
      }
      resolve(result);
    });
  });
}

function deleteMessagesByChat(chatId: string): Promise<void> {
  if (nativeModule && nativeModule.rustStorageDeleteMessages) {
    try {
      nativeModule.rustStorageDeleteMessages(getAppDbPath(), chatId);
      return Promise.resolve();
    } catch {}
  }

  return new Promise((resolve, reject) => {
    let sql: string;
    let params: any[];

    if (chatId.startsWith('account_2:::')) {
      sql = `DELETE FROM ${MSG_TABLE} WHERE chat_id = ?`;
      params = [chatId];
    } else if (chatId.startsWith('account_1:::')) {
      const rawId = chatId.replace('account_1:::', '');
      sql = `DELETE FROM ${MSG_TABLE} WHERE chat_id IN (?, ?)`;
      params = [chatId, rawId];
    } else {
      sql = `DELETE FROM ${MSG_TABLE} WHERE chat_id IN (?, ?)`;
      params = [chatId, `account_1:::${chatId}`];
    }

    getDb().run(sql, params, (err) => {
      if (err) reject(err);
      else resolve();
    });
  });
}

function deleteMessageById(id: string): Promise<void> {
  if (nativeModule && nativeModule.rustStorageDeleteMessage) {
    try {
      nativeModule.rustStorageDeleteMessage(getAppDbPath(), id);
      return Promise.resolve();
    } catch {}
  }

  return new Promise((resolve, reject) => {
    let sql: string;
    let params: any[];

    if (id.startsWith('account_2:::')) {
      sql = `DELETE FROM ${MSG_TABLE} WHERE id = ?`;
      params = [id];
    } else if (id.startsWith('account_1:::')) {
      const rawId = id.replace('account_1:::', '');
      sql = `DELETE FROM ${MSG_TABLE} WHERE id IN (?, ?)`;
      params = [id, rawId];
    } else {
      sql = `DELETE FROM ${MSG_TABLE} WHERE id IN (?, ?)`;
      params = [id, `account_1:::${id}`];
    }

    getDb().run(sql, params, (err) => {
      if (err) reject(err);
      else resolve();
    });
  });
}

function deleteMessagesByIds(ids: string[]): Promise<void> {
  const cleanIds = Array.isArray(ids) ? Array.from(new Set(ids.filter((x) => typeof x === 'string' && x.length > 0))) : [];
  if (cleanIds.length === 0) return Promise.resolve();

  const expandedIds: string[] = [];
  for (const id of cleanIds) {
    expandedIds.push(id);
    if (id.startsWith('account_1:::')) {
      expandedIds.push(id.replace('account_1:::', ''));
    } else if (!id.startsWith('account_2:::')) {
      expandedIds.push(`account_1:::${id}`);
    }
  }
  const uniqueExpanded = Array.from(new Set(expandedIds));

  if (nativeModule && nativeModule.rustStorageDeleteMessage) {
    let allNativeOk = true;
    for (const id of cleanIds) {
      try {
        nativeModule.rustStorageDeleteMessage(getAppDbPath(), id);
      } catch {
        allNativeOk = false;
        break;
      }
    }
    if (allNativeOk) return Promise.resolve();
  }

  return new Promise((resolve, reject) => {
    const db = getDb();
    const CHUNK = 400;
    db.serialize(() => {
      db.run('BEGIN TRANSACTION');
      for (let i = 0; i < uniqueExpanded.length; i += CHUNK) {
        const chunk = uniqueExpanded.slice(i, i + CHUNK);
        const placeholders = chunk.map(() => '?').join(',');
        db.run(`DELETE FROM ${MSG_TABLE} WHERE id IN (${placeholders})`, chunk);
      }
      db.run('COMMIT', (err) => {
        if (err) reject(err);
        else resolve();
      });
    });
  });
}

async function migrateFromLocalStorage(): Promise<void> {
}

function appendDebugLog(msg: string) {
  try {
    const logPath = path.join(app.getPath('userData'), 'orbita_debug.log');
    fs.appendFileSync(logPath, `[${new Date().toISOString()}] ${msg}\n`);
  } catch {}
  console.log(msg);
}

function autoSanitizeKvPayload(key: string, val: string | null): string | null {
  if (!val || val.length < 1024 * 1024 || !key.includes('orbita-chat-storage')) {
    return val;
  }
  try {
    const data = JSON.parse(val);
    const target = data.state || data;
    if (target && target.messagesByChatId) {
      let modified = false;
      for (const cId of Object.keys(target.messagesByChatId)) {
        const msgs = target.messagesByChatId[cId];
        if (Array.isArray(msgs)) {
          for (const m of msgs) {
            if (m.preview && m.preview.startsWith('data:') && m.preview.length > 2048) {
              m.preview = m.blurPreview || null;
              modified = true;
            }
            if (m.thumbnail && m.thumbnail.startsWith('data:') && m.thumbnail.length > 2048) {
              m.thumbnail = m.blurPreview || undefined;
              modified = true;
            }
            if (m.mediaUrl && m.mediaUrl.startsWith('data:') && m.mediaUrl.length > 2048) {
              m.mediaUrl = '';
              modified = true;
            }
          }
        }
      }
      if (modified) {
        const cleaned = JSON.stringify(data);
        appendDebugLog(`[Storage AutoSanitize] Cleaned key "${key}" from ${val.length} to ${cleaned.length}`);
        setKvValue(key, cleaned).catch(() => {});
        return cleaned;
      }
    }
  } catch {}
  return val;
}

function registerStorageIpcHandlers() {
  ipcMain.handle('storage:is-locked', async () => isPinLocked());
  ipcMain.handle('storage:is-pin-set', async () => isPinSet());
  ipcMain.handle('storage:unlock', async (_event, pin: string) => unlockWithPin(pin));
  ipcMain.handle('storage:set-pin', async (_event, pin: string) => setupPin(pin));
  ipcMain.handle('storage:remove-pin', async () => removePin());
  ipcMain.handle('storage:get', async (_event, key: string) => {
    try {
      let val = await getKvValue(key);
      val = autoSanitizeKvPayload(key, val);
      appendDebugLog(`[Storage IPC] GET "${key}" -> ${val ? `len ${val.length}` : 'null'}`);
      return val;
    } catch (err: any) {
      appendDebugLog(`[Storage IPC] GET "${key}" ERROR: ${err?.message || String(err)}`);
      throw err;
    }
  });
  ipcMain.handle('storage:set', async (_event, key: string, value: string) => {
    const safeValue = autoSanitizeKvPayload(key, value) || value;
    appendDebugLog(`[Storage IPC] SET "${key}" -> len ${safeValue ? safeValue.length : 0} preview: ${safeValue ? safeValue.slice(0, 120) : ''}`);
    await setKvValue(key, safeValue);
    return { ok: true };
  });
  ipcMain.handle('storage:remove', async (_event, key: string) => {
    appendDebugLog(`[Storage IPC] REMOVE "${key}"`);
    await deleteKvValue(key);
  });
  ipcMain.handle('storage:migrate', async () => {
    await migrateFromLocalStorage();
    return { success: true };
  });
  ipcMain.handle('storage:get-messages', async (_event, chatId: string, limit?: number, offset?: number) =>
    await getMessages(chatId, limit, offset)
  );
  ipcMain.handle('storage:get-all-recent-messages', async (_event, scopePrefix?: string, limitPerChat?: number) =>
    await getAllRecentMessages(scopePrefix, limitPerChat)
  );
  ipcMain.handle('storage:add-message', async (_event, chatId: string, messageId: string, messageData: any) => {
    await addMessage(chatId, messageId, messageData);
  });
  ipcMain.handle('storage:add-messages-batch', async (_event, chatId: string, messages: Array<{ id: string; messageData: any }>) => {
    await addMessagesBatch(chatId, messages);
  });
  ipcMain.handle('storage:delete-messages', async (_event, chatId: string) => {
    await deleteMessagesByChat(chatId);
  });
  ipcMain.handle('storage:delete-message', async (_event, messageId: string) => {
    await deleteMessageById(messageId);
  });
  ipcMain.handle('storage:delete-messages-by-ids', async (_event, messageIds: string[]) => {
    await deleteMessagesByIds(messageIds);
  });
  ipcMain.handle('storage:search-messages', async (_event, query: string, limit?: number) => {
    if (nativeModule && typeof nativeModule.rustSearchMessages === 'function') {
      try {
        const res = nativeModule.rustSearchMessages(getAppDbPath(), query, limit);
        return JSON.parse(res);
      } catch (e) {
        return [];
      }
    }
    return [];
  });
  ipcMain.handle('storage:search-messages-in-chat', async (_event, chatId: string, query: string, limit?: number) => {
    if (nativeModule && typeof nativeModule.rustSearchMessagesInChat === 'function') {
      try {
        const res = nativeModule.rustSearchMessagesInChat(getAppDbPath(), chatId, query, limit);
        return JSON.parse(res);
      } catch (e) {
        return [];
      }
    }
    return [];
  });
  ipcMain.handle('storage:sync-fts', async () => {
    try {
      const masterKey = getMasterKey();
      if (!masterKey || !nativeModule || typeof nativeModule.rustSearchSyncFts !== 'function') return 0;
      return nativeModule.rustSearchSyncFts(getAppDbPath(), masterKey.toString('hex'));
    } catch (e) {
      return 0;
    }
  });
  ipcMain.handle('storage:search-bm25-in-memory', async (_event, docsJson: string, query: string, limit?: number) => {
    if (nativeModule && typeof nativeModule.rustSearchBm25InMemory === 'function') {
      try {
        const res = nativeModule.rustSearchBm25InMemory(docsJson, query, limit);
        return JSON.parse(res);
      } catch (e) {
        return [];
      }
    }
    return [];
  });
}

const activeUploadRequests = new Map<string, http.ClientRequest>();
const cloudinaryHttpsAgent = new https.Agent({ keepAlive: true, keepAliveMsecs: 15000, maxSockets: 8 });

function uploadToCloudinaryWithProgress(
  filePath: string,
  uploadUrl: string,
  fields: Record<string, string>,
  fieldName: string,
  onProgress: (sent: number, total: number) => void,
  publicId?: string
): Promise<{ statusCode: number; body: string }> {
  return new Promise((resolve, reject) => {
    const fileStat = fs.statSync(filePath);
    const fileLength = fileStat.size;
    const boundary = `----OrbitaBoundary${Date.now().toString(16)}`;
    const fieldChunks: Buffer[] = [];

    for (const [k, v] of Object.entries(fields)) {
      fieldChunks.push(
        Buffer.from(
          `--${boundary}\r\nContent-Disposition: form-data; name="${k}"\r\n\r\n${v}\r\n`
        )
      );
    }

    const fileName = path.basename(filePath);
    const ext = path.extname(filePath).toLowerCase().replace('.', '');
    let mimeType = 'application/octet-stream';
    const imageMimes: Record<string, string> = {
      jpg: 'image/jpeg',
      jpeg: 'image/jpeg',
      png: 'image/png',
      gif: 'image/gif',
      webp: 'image/webp',
    };
    const videoMimes: Record<string, string> = {
      mp4: 'video/mp4',
      mov: 'video/quicktime',
      avi: 'video/x-msvideo',
      webm: 'video/webm',
    };
    const audioMimes: Record<string, string> = {
      ogg: 'audio/ogg',
      opus: 'audio/ogg',
      mp3: 'audio/mpeg',
      wav: 'audio/wav',
      flac: 'audio/flac',
      m4a: 'audio/mp4',
      aac: 'audio/aac',
    };

    if (imageMimes[ext]) mimeType = imageMimes[ext];
    else if (videoMimes[ext]) mimeType = videoMimes[ext];
    else if (audioMimes[ext]) mimeType = audioMimes[ext];

    const fileHeader = Buffer.from(
      `--${boundary}\r\nContent-Disposition: form-data; name="${fieldName}"; filename="${fileName}"\r\nContent-Type: ${mimeType}\r\n\r\n`
    );
    const fileFooter = Buffer.from(`\r\n--${boundary}--\r\n`);
    const headerBuffer = Buffer.concat([...fieldChunks, fileHeader]);
    const totalLength = headerBuffer.length + fileLength + fileFooter.length;

    const parsedUrl = new URL(uploadUrl);
    const isHttps = parsedUrl.protocol === 'https:';
    const httpLib = isHttps ? https : http;

    const reqOptions: https.RequestOptions = {
      hostname: parsedUrl.hostname,
      port: parsedUrl.port || (isHttps ? 443 : 80),
      path: parsedUrl.pathname + parsedUrl.search,
      agent: isHttps ? cloudinaryHttpsAgent : undefined,
      method: 'POST',
            headers: {
        'Content-Type': `multipart/form-data; boundary=${boundary}`,
        'Content-Length': totalLength,
      },
    };

    const req = httpLib.request(reqOptions, (res) => {
      let respBody = '';
      res.on('data', (chunk) => {
        respBody += chunk.toString();
      });
      res.on('end', () => {
        if (publicId) activeUploadRequests.delete(publicId);
        onProgress(fileLength, fileLength);
        resolve({ statusCode: res.statusCode || 200, body: respBody });
      });
    });

    req.setTimeout(60000, () => {
      cleanup();
      try { req.destroy(new Error('Upload timeout')); } catch {}
      reject(new Error('Upload timeout'));
    });

    if (publicId) activeUploadRequests.set(publicId, req);

    let isStreamDestroyed = false;
    let fileStream: fs.ReadStream | null = null;

    const cleanup = () => {
      if (publicId) activeUploadRequests.delete(publicId);
      if (fileStream && !isStreamDestroyed) {
        isStreamDestroyed = true;
        try { fileStream.destroy(); } catch {}
      }
    };

    req.on('error', (err) => {
      cleanup();
      reject(err);
    });
    req.on('close', () => {
      cleanup();
    });

    let uploadedFileBytes = 0;
    req.write(headerBuffer, () => {
      fileStream = fs.createReadStream(filePath, { highWaterMark: 65536 });

      fileStream.on('data', (chunk: Buffer) => {
        if (isStreamDestroyed) return;
        uploadedFileBytes += chunk.length;
        const ratio = Math.min(0.95, uploadedFileBytes / fileLength);
        onProgress(Math.floor(ratio * fileLength), fileLength);
        const canContinue = req.write(chunk);
        if (!canContinue) {
          fileStream?.pause();
          req.once('drain', () => {
            if (!isStreamDestroyed) fileStream?.resume();
          });
        }
      });

      fileStream.on('end', () => {
        if (isStreamDestroyed) return;
        req.write(fileFooter, () => {
          req.end();
        });
      });

      fileStream.on('error', (err) => {
        cleanup();
        try { req.destroy(err); } catch {}
        reject(err);
      });
    });
  });
}

async function cloudinaryUploadWithProgress(event: Electron.IpcMainInvokeEvent, filePath: string, publicId: string) {
  let fields: Record<string, string>;
  let uploadUrl: string;

  if (CLOUDINARY_API_KEY && CLOUDINARY_API_SECRET && CLOUDINARY_CLOUD_NAME) {
    const timestamp = Math.floor(Date.now() / 1000).toString();
    const strToSign = `public_id=${publicId}&timestamp=${timestamp}${CLOUDINARY_API_SECRET}`;
    const signature = crypto.createHash('sha1').update(strToSign).digest('hex');

    fields = {
      public_id: publicId,
      timestamp,
      api_key: CLOUDINARY_API_KEY,
      signature,
    };
    uploadUrl = `https://api.cloudinary.com/v1_1/${CLOUDINARY_CLOUD_NAME}/auto/upload`;
  } else {
    try {
      const resp = await fetch(`${VERCEL_URL}/cloudinary/sign`, {
        method: 'POST',
              headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ publicId }),
      });

      if (!resp.ok) throw new Error(`Gateway signing failed: ${resp.statusText}`);
      const signed = await resp.json();

      fields = {
        public_id: publicId,
        timestamp: signed.timestamp,
        api_key: signed.apiKey,
        signature: signed.signature,
      };
      uploadUrl = signed.uploadUrl;
    } catch (e: any) {
      console.error('[Cloudinary] Failed to get signature from worker:', e);
      return { success: false, error: `Failed to sign upload: ${e?.message || e}` };
    }
  }

  let lastErr: any = null;
  for (let attempt = 0; attempt < 3; attempt++) {
    try {
      const { statusCode, body } = await uploadToCloudinaryWithProgress(
        filePath,
        uploadUrl,
        fields,
        'file',
        (uploadedBytes, totalBytes) => {
          if (event.sender && !event.sender.isDestroyed()) {
            try {
              event.sender.send('orbita:uploadProgress', {
                publicId,
                uploadedBytes,
                totalBytes,
              });
            } catch {}
          }
        },
        publicId
      );

      let parsed: any;
      try {
        parsed = JSON.parse(body);
      } catch {
        parsed = { error: { message: body || `HTTP ${statusCode}` } };
      }

      if (statusCode === 200 && parsed.secure_url) {
        return { success: true, secure_url: parsed.secure_url, bytes: parsed.bytes };
      }
      lastErr = parsed.error?.message || `HTTP ${statusCode}`;
    } catch (err: any) {
      lastErr = err?.message || String(err);
    }
    if (attempt < 2) {
      await new Promise((r) => setTimeout(r, 600 * (attempt + 1)));
    }
  }
  return { success: false, error: String(lastErr) };
}

ipcMain.handle('orbita:cancel-upload', async (_event, publicId?: string) => {
  if (publicId && activeUploadRequests.has(publicId)) {
    const req = activeUploadRequests.get(publicId);
    if (req) {
      req.destroy();
      activeUploadRequests.delete(publicId);
    }
  } else {
    for (const [, req] of activeUploadRequests.entries()) {
      try { req.destroy(); } catch {}
    }
    activeUploadRequests.clear();
  }
  return { success: true };
});

// -----------------------------------------------------------------------------
// 7. General Utility Handlers
// -----------------------------------------------------------------------------
ipcMain.handle('orbita:pickFile', async (_event, extensions?: string[]) => {
  try {
    const filters =
      extensions && extensions.length > 0
        ? [{ name: 'Files', extensions: extensions.map((e) => e.replace(/^\./, '')) }]
        : [{ name: 'All Files', extensions: ['*'] }];
    const res = await dialog.showOpenDialog({
      properties: ['openFile', 'multiSelections'],
      filters,
    });
    return res.canceled || !res.filePaths || res.filePaths.length === 0 ? null : res.filePaths;
  } catch (err) {
    console.error('orbita:pickFile error:', err);
    if (nativeModule) {
      try {
        const file = await nativeModule.pickFile(extensions);
        return file ? [file] : null;
      } catch { }
    }
    return null;
  }
});

ipcMain.handle('orbita:selectDirectory', async () => {
  try {
    const res = await dialog.showOpenDialog({
      properties: ['openDirectory', 'createDirectory'],
    });
    return res.canceled || !res.filePaths || res.filePaths.length === 0 ? null : res.filePaths[0];
  } catch (err) {
    return null;
  }
});

ipcMain.handle('orbita:openFolder', async (_event, folderPath: string) => {
  try {
    if (folderPath && typeof folderPath === 'string' && fs.existsSync(folderPath)) {
      const stat = fs.statSync(folderPath);
      if (stat.isDirectory()) {
        await shell.openPath(folderPath);
        return true;
      }
    }
  } catch (err) {}
  return false;
});

ipcMain.handle('orbita:saveBackupFile', async (_event, folderPath: string, fileName: string, data: Uint8Array | ArrayBuffer) => {
  try {
    const defaultBackupsDir = path.join(app.getPath('userData'), 'backups');
    const safeName = path.basename(fileName || 'backup.dat');
    const targetFolder = folderPath && folderPath.trim() !== '' ? path.resolve(folderPath) : defaultBackupsDir;

    if (!fs.existsSync(targetFolder)) {
      await fs.promises.mkdir(targetFolder, { recursive: true });
    }

    const fullPath = path.join(targetFolder, safeName);
    const buf = Buffer.isBuffer(data) ? data : Buffer.from(data as any);
    await fs.promises.writeFile(fullPath, buf);

    if (path.resolve(targetFolder) !== path.resolve(defaultBackupsDir)) {
      if (!fs.existsSync(defaultBackupsDir)) {
        await fs.promises.mkdir(defaultBackupsDir, { recursive: true });
      }
      await fs.promises.writeFile(path.join(defaultBackupsDir, fileName), buf);
    }

    try {
      const files = await fs.promises.readdir(defaultBackupsDir);
      const backupFiles = files
        .filter((f) => f.endsWith('.orbita'))
        .map((f) => ({
          name: f,
          path: path.join(defaultBackupsDir, f),
          time: fs.statSync(path.join(defaultBackupsDir, f)).mtimeMs,
        }))
        .sort((a, b) => b.time - a.time);

      if (backupFiles.length > 50) {
        for (let i = 50; i < backupFiles.length; i++) {
          await fs.promises.unlink(backupFiles[i].path).catch(() => {});
        }
      }
    } catch {}

    return { success: true, fullPath };
  } catch (err: any) {
    return { success: false, error: err?.message || 'Failed' };
  }
});

function getPotentialUsbDriveRoots(): string[] {
  const roots: string[] = [];
  if (process.platform === 'win32') {
    for (let i = 68; i <= 90; i++) {
      const letter = String.fromCharCode(i);
      const rootPath = `${letter}:\\`;
      try {
        if (fs.existsSync(rootPath)) {
          roots.push(rootPath);
        }
      } catch {}
    }
    try {
      if (fs.existsSync('C:\\')) {
        roots.push('C:\\');
      }
    } catch {}
  } else if (process.platform === 'darwin') {
    const vol = '/Volumes';
    try {
      if (fs.existsSync(vol)) {
        const dirs = fs.readdirSync(vol);
        for (const d of dirs) {
          roots.push(path.join(vol, d));
        }
      }
    } catch {}
  } else {
    const user = process.env.USER || '';
    const candidates = ['/media', '/run/media', '/mnt'];
    for (const c of candidates) {
      try {
        if (fs.existsSync(c)) {
          const list = fs.readdirSync(c);
          for (const item of list) {
            const sub = path.join(c, item);
            try {
              if (fs.statSync(sub).isDirectory()) {
                roots.push(sub);
                if (item === user) {
                  const userDirs = fs.readdirSync(sub);
                  for (const ud of userDirs) {
                    roots.push(path.join(sub, ud));
                  }
                }
              }
            } catch {}
          }
        }
      } catch {}
    }
  }
  return roots;
}

ipcMain.handle('orbita:scanUsbKey', async (_event, preferredDrive?: string) => {
  try {
    const rawRoots = getPotentialUsbDriveRoots();
    const orderedRoots: string[] = [];
    if (preferredDrive && typeof preferredDrive === 'string') {
      const cleanPref = preferredDrive.trim();
      if (cleanPref) {
        orderedRoots.push(cleanPref);
      }
    }
    for (const r of rawRoots) {
      if (!orderedRoots.includes(r)) {
        orderedRoots.push(r);
      }
    }

    const candidates: Array<{ keyData: Buffer; path: string; drive: string }> = [];
    for (const root of orderedRoots) {
      const keyFile = path.join(root, 'orbita.key');
      try {
        if (fs.existsSync(keyFile)) {
          const content = fs.readFileSync(keyFile);
          candidates.push({ keyData: content, path: keyFile, drive: root });
        }
      } catch {}
    }

    if (candidates.length > 0) {
      return {
        found: true,
        candidates,
        keyData: candidates[0].keyData,
        path: candidates[0].path,
        drive: candidates[0].drive,
      };
    }
    return { found: false, candidates: [] };
  } catch (err: any) {
    return { found: false, candidates: [], error: err?.message };
  }
});

ipcMain.handle('orbita:getRemovableDrives', async () => {
  try {
    const roots = getPotentialUsbDriveRoots();
    return roots.map((r) => ({
      path: r,
      label: path.basename(r) || r,
    }));
  } catch {
    return [];
  }
});

ipcMain.handle('orbita:writeUsbKey', async (_event, targetDir: string, keyData: any) => {
  try {
    if (!targetDir || !keyData) return { success: false, error: 'invalid_arguments' };
    if (!fs.existsSync(targetDir)) {
      await fs.promises.mkdir(targetDir, { recursive: true });
    }
    const fullPath = path.join(targetDir, 'orbita.key');
    const buf = typeof keyData === 'string' ? Buffer.from(keyData, 'utf8') : Buffer.from(keyData);
    await fs.promises.writeFile(fullPath, buf);
    return { success: true, path: fullPath };
  } catch (err: any) {
    return { success: false, error: err?.message };
  }
});

ipcMain.handle('orbita:readKeyFile', async (_event, filePath: string) => {
  try {
    if (!filePath || !fs.existsSync(filePath)) return null;
    const lower = filePath.toLowerCase();
    if (!lower.endsWith('.key') && path.basename(lower) !== 'orbita.key') {
      return null;
    }
    return await fs.promises.readFile(filePath);
  } catch {
    return null;
  }
});

// -----------------------------------------------------------------------------
// 7.1 Native Rust Cryptography Handlers (Hardware-Accelerated)
// -----------------------------------------------------------------------------
ipcMain.handle('orbita:rustEncryptFile', async (_event, dataBuffer: Uint8Array | ArrayBuffer, sharedSecretHex: string) => {
  if (nativeModule && nativeModule.encryptFile) {
    try {
      const buf = Buffer.isBuffer(dataBuffer) ? dataBuffer : Buffer.from(dataBuffer as any);
      return nativeModule.encryptFile(buf, sharedSecretHex);
    } catch (e) {
      console.error('[RustCrypto] encryptFile failed:', e);
      return null;
    }
  }
  return null;
});

ipcMain.handle('orbita:rustDecryptFile', async (_event, dataBuffer: Uint8Array | ArrayBuffer, sharedSecretHex: string) => {
  if (nativeModule && nativeModule.decryptFile) {
    try {
      const buf = Buffer.isBuffer(dataBuffer) ? dataBuffer : Buffer.from(dataBuffer as any);
      return nativeModule.decryptFile(buf, sharedSecretHex);
    } catch (e) {
      return null;
    }
  }
  return null;
});

ipcMain.handle('orbita:rustDeriveSharedSecret', async (_event, myPrivateKeyHex: string, otherPublicKeyHex: string) => {
  if (nativeModule && nativeModule.deriveSharedSecret) {
    try {
      return nativeModule.deriveSharedSecret(myPrivateKeyHex, otherPublicKeyHex);
    } catch (e) {
      console.error('[RustCrypto] deriveSharedSecret failed:', e);
      return null;
    }
  }
  return null;
});

ipcMain.handle('orbita:rustDeriveRootKey', async (_event, sharedSecretHex: string) => {
  if (nativeModule && nativeModule.deriveRootKey) {
    try {
      return nativeModule.deriveRootKey(sharedSecretHex);
    } catch (e) {
      console.error('[RustCrypto] deriveRootKey failed:', e);
      return null;
    }
  }
  return null;
});

ipcMain.handle('orbita:rustGenerateKeyPair', async () => {
  if (nativeModule && nativeModule.generateKeyPair) {
    try {
      return nativeModule.generateKeyPair();
    } catch (e) {
      console.error('[RustCrypto] generateKeyPair failed:', e);
      return null;
    }
  }
  return null;
});

ipcMain.handle('orbita:rustDerivePublicKey', async (_event, privateKeyHex: string) => {
  if (nativeModule && nativeModule.derivePublicKey) {
    try {
      return nativeModule.derivePublicKey(privateKeyHex);
    } catch (e) {
      console.error('[RustCrypto] derivePublicKey failed:', e);
      return null;
    }
  }
  return null;
});

ipcMain.handle('orbita:rustEncryptMessage', async (_event, key: Uint8Array, plaintext: Uint8Array, nonce?: Uint8Array, associatedData?: Uint8Array) => {
  if (nativeModule && nativeModule.encryptMessageAesGcm) {
    try {
      return nativeModule.encryptMessageAesGcm(
        Buffer.from(key),
        Buffer.from(plaintext),
        nonce ? Buffer.from(nonce) : null,
        associatedData ? Buffer.from(associatedData) : null
      );
    } catch (e) {
      console.error('[RustCrypto] encryptMessage failed:', e);
      return null;
    }
  }
  return null;
});

ipcMain.handle('orbita:rustDecryptMessage', async (_event, key: Uint8Array, ciphertext: Uint8Array, nonce: Uint8Array, tag: Uint8Array, associatedData?: Uint8Array) => {
  if (nativeModule && nativeModule.decryptMessageAesGcm) {
    try {
      return nativeModule.decryptMessageAesGcm(
        Buffer.from(key),
        Buffer.from(ciphertext),
        Buffer.from(nonce),
        Buffer.from(tag),
        associatedData ? Buffer.from(associatedData) : null
      );
    } catch (e) {
      console.error('[RustCrypto] decryptMessage failed:', e);
      return null;
    }
  }
  return null;
});

ipcMain.handle('orbita:rustGetDirectChatId', async (_event, userAUuid: string, userBUuid: string) => {
  if (nativeModule && nativeModule.getDirectChatId) {
    try {
      return nativeModule.getDirectChatId(userAUuid, userBUuid);
    } catch {
      return null;
    }
  }
  return null;
});

ipcMain.handle('orbita:rustDeriveChannelKey', async (_event, channelId: string) => {
  if (nativeModule && nativeModule.deriveChannelKey) {
    try {
      return nativeModule.deriveChannelKey(channelId);
    } catch {
      return null;
    }
  }
  return null;
});

ipcMain.handle('orbita:rustDeriveTicketKey', async (_event, ticketNumber: string) => {
  if (nativeModule && nativeModule.deriveTicketKey) {
    try {
      return nativeModule.deriveTicketKey(ticketNumber);
    } catch {
      return null;
    }
  }
  return null;
});

ipcMain.handle('orbita:rustProcessAudioWaveform', async (_event, dataBuffer: Uint8Array | ArrayBuffer, numBars: number) => {
  if (nativeModule && nativeModule.processAudioWaveform) {
    try {
      const buf = Buffer.isBuffer(dataBuffer) ? dataBuffer : Buffer.from(dataBuffer as any);
      return nativeModule.processAudioWaveform(buf, numBars);
    } catch (e) {
      console.error('[RustEngine] processAudioWaveform failed:', e);
      return null;
    }
  }
  return null;
});

ipcMain.handle('orbita:rustResizeImage', async (_event, dataBuffer: Uint8Array | ArrayBuffer, maxWidth: number, maxHeight: number, quality?: number) => {
  if (nativeModule && nativeModule.resizeImage) {
    try {
      const buf = Buffer.isBuffer(dataBuffer) ? dataBuffer : Buffer.from(dataBuffer as any);
      return nativeModule.resizeImage(buf, maxWidth, maxHeight, quality);
    } catch (e) {
      console.error('[RustEngine] resizeImage failed:', e);
      return null;
    }
  }
  return null;
});

ipcMain.handle('orbita:rustFastTextSearch', async (_event, haystack: string[], query: string) => {
  if (nativeModule && nativeModule.fastTextSearch) {
    try {
      return nativeModule.fastTextSearch(haystack, query);
    } catch (e) {
      console.error('[RustEngine] fastTextSearch failed:', e);
      return null;
    }
  }
  return null;
});

ipcMain.handle('native:compress-image', async (_event, dataBuffer: Uint8Array | ArrayBuffer, maxWidth: number, maxHeight: number, quality?: number, format?: string) => {
  if (nativeModule && typeof nativeModule.compressImageNative === 'function') {
    try {
      const buf = Buffer.isBuffer(dataBuffer) ? dataBuffer : Buffer.from(dataBuffer as any);
      return nativeModule.compressImageNative(buf, maxWidth, maxHeight, quality, format);
    } catch (e) {
      return null;
    }
  }
  return null;
});
ipcMain.handle('native:generate-blur-preview', async (_event, dataBuffer: Uint8Array | ArrayBuffer, thumbSize?: number) => {
  if (nativeModule && typeof nativeModule.generateBlurPreview === 'function') {
    try {
      const buf = Buffer.isBuffer(dataBuffer) ? dataBuffer : Buffer.from(dataBuffer as any);
      return nativeModule.generateBlurPreview(buf, thumbSize);
    } catch (e) {
      return null;
    }
  }
  return null;
});
ipcMain.handle('native:encrypt-file-stream', async (_event, sourcePath: string, targetPath: string, keyHex: string) => {
  if (nativeModule && typeof nativeModule.rustEncryptFileStream === 'function') {
    try {
      return nativeModule.rustEncryptFileStream(sourcePath, targetPath, keyHex);
    } catch (e) {
      return false;
    }
  }
  return false;
});
ipcMain.handle('native:decrypt-file-stream', async (_event, sourcePath: string, targetPath: string, keyHex: string) => {
  if (nativeModule && typeof nativeModule.rustDecryptFileStream === 'function') {
    try {
      return nativeModule.rustDecryptFileStream(sourcePath, targetPath, keyHex);
    } catch (e) {
      return false;
    }
  }
  return false;
});

ipcMain.handle('orbita:rustReadFileFast', async (_event, filePath: string) => {
  try {
    if (!filePath || typeof filePath !== 'string') return null;
    const resolved = path.resolve(filePath);
    const allowedBase1 = path.resolve(app.getPath('userData'));
    const allowedBase2 = path.resolve(app.getPath('temp'));
    const allowedBase3 = path.resolve(os.tmpdir());
    const isAllowed =
      resolved.startsWith(allowedBase1 + path.sep) ||
      resolved.startsWith(allowedBase2 + path.sep) ||
      resolved.startsWith(allowedBase3 + path.sep);
    if (!isAllowed) {
      return null;
    }
    if (fs.existsSync(resolved)) {
      return fastReadFile(resolved);
    }
  } catch (err) {
    console.error('[Electron] fastReadFile failed:', err);
  }
  return null;
});

ipcMain.handle('orbita:writeTempFile', async (_event, data: any, extension?: string) => {
  try {
    const ext = extension ? `.${extension}` : '';
    const tempPath = path.join(os.tmpdir(), `orbita_enc_${Date.now()}_${Math.random().toString(36).substr(2, 6)}${ext}`);
    let buf: Buffer;
    if (Buffer.isBuffer(data)) {
      buf = data;
    } else if (data instanceof Uint8Array || data instanceof ArrayBuffer) {
      buf = Buffer.from(data as any);
    } else if (typeof data === 'string') {
      buf = Buffer.from(data, 'base64');
    } else {
      return null;
    }
    await fs.promises.writeFile(tempPath, buf);
    return tempPath;
  } catch (err) {
    console.error('Failed to write temp file:', err);
    return null;
  }
});

ipcMain.handle('orbita:readClipboardImage', async () => {
  try {
    const img = clipboard.readImage();
    if (img && !img.isEmpty()) {
      return img.toDataURL();
    }
  } catch (err) {
    console.error('Failed to read clipboard image:', err);
  }
  return null;
});

ipcMain.handle('orbita:deleteTempFile', async (_event, filePath: string) => {
  try {
    if (!filePath || typeof filePath !== 'string') return;
    const resolved = path.resolve(filePath);
    const temp1 = path.resolve(app.getPath('temp'));
    const temp2 = path.resolve(os.tmpdir());
    if (resolved.startsWith(temp1 + path.sep) || resolved.startsWith(temp2 + path.sep)) {
      if (fs.existsSync(resolved)) {
        fs.unlinkSync(resolved);
      }
    }
  } catch { }
});

ipcMain.handle('orbita:upload', async (event, { filePath, publicId }: { filePath: string; publicId: string }) => {
  return await cloudinaryUploadWithProgress(event, filePath, publicId);
});

ipcMain.handle('orbita:destroyCloudinaryMedia', async (_event, publicId: string, resourceType: string = 'image') => {
  if (!publicId) return { success: false };
  try {
    if (CLOUDINARY_API_KEY && CLOUDINARY_API_SECRET && CLOUDINARY_CLOUD_NAME) {
      const timestamp = Math.floor(Date.now() / 1000).toString();
      const strToSign = `public_id=${publicId}&timestamp=${timestamp}${CLOUDINARY_API_SECRET}`;
      const signature = crypto.createHash('sha1').update(strToSign).digest('hex');

      const formData = new URLSearchParams();
      formData.append('public_id', publicId);
      formData.append('api_key', CLOUDINARY_API_KEY);
      formData.append('timestamp', timestamp);
      formData.append('signature', signature);

      const rTypes = ['image', 'video', 'raw'];
      for (const rt of rTypes) {
        fetch(`https://api.cloudinary.com/v1_1/${CLOUDINARY_CLOUD_NAME}/${rt}/destroy`, {
          method: 'POST',
                body: formData,
        }).catch(() => {});
      }
      return { success: true };
    } else {
      fetch(`${VERCEL_URL}/cloudinary/destroy`, {
        method: 'POST',
              headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ public_id: publicId, resourceType }),
      }).catch(() => {});
      return { success: true };
    }
  } catch (e) {
    return { success: false, error: String(e) };
  }
});

ipcMain.handle('orbita:readFileAsDataURL', async (_event, filePath: string) => {
  try {
    if (!filePath || typeof filePath !== 'string' || !fs.existsSync(filePath)) return null;
    const resolved = path.resolve(filePath);
    const lower = resolved.toLowerCase();
    const disallowedExts = ['.env', '.key', '.enc', '.db', '.sqlite', '.sqlite3', '.node', '.exe', '.bat', '.cmd', '.ps1', '.vbs', '.reg'];
    if (disallowedExts.some((ext) => lower.endsWith(ext)) || lower.includes(path.sep + '.ssh' + path.sep) || lower.includes(path.sep + '.aws' + path.sep)) {
      return null;
    }
    const buf = fs.readFileSync(resolved);
    const ext = path.extname(resolved).toLowerCase().replace('.', '');
    let mime = 'application/octet-stream';
    if (['mp4', 'mov', 'avi', 'webm', 'mkv', 'm4v'].includes(ext)) {
      mime = `video/${ext === 'mov' ? 'quicktime' : ext}`;
    } else if (['jpg', 'jpeg'].includes(ext)) mime = 'image/jpeg';
    else if (ext === 'png') mime = 'image/png';
    else if (ext === 'gif') mime = 'image/gif';
    else if (ext === 'webp') mime = 'image/webp';
    else if (['mp3', 'wav', 'flac', 'aac', 'ogg', 'm4a', 'opus', 'wma'].includes(ext)) {
      mime = ext === 'mp3' ? 'audio/mpeg' : `audio/${ext}`;
    } else if (ext === 'pdf') mime = 'application/pdf';

    return `data:${mime};base64,${buf.toString('base64')}`;
  } catch (err) {
    console.error('Failed to read file for preview:', err);
    return null;
  }
});

ipcMain.handle('orbita:getFileSize', async (_event, filePath: string) => {
  try {
    return (await fs.promises.stat(filePath)).size;
  } catch (err) {
    console.error('Failed to get file size:', err);
    return 0;
  }
});

ipcMain.handle('orbita:getAudioMetadata', async (_event, filePath: string) => {
  const defaultTitle = path.basename(filePath, path.extname(filePath));
  let fileSize = 0;
  try {
    if (fs.existsSync(filePath)) {
      fileSize = fs.statSync(filePath).size;
    }
  } catch {}

  try {
    const mm = await import('music-metadata');
    const metadata = await mm.parseFile(filePath);
    const title = metadata.common.title || defaultTitle;
    const artist = metadata.common.artist || null;
    const duration = Math.round(metadata.format.duration || 0);
    let cover: string | null = null;
    const pic = metadata.common.picture && metadata.common.picture[0];
    if (pic && pic.data && pic.format) {
      const base64 = Buffer.from(pic.data).toString('base64');
      cover = `data:${pic.format};base64,${base64}`;
    }
    return { success: true, title, artist, duration, size: fileSize, cover };
  } catch {}

  return new Promise((resolve) => {
    jsmediatags.read(filePath, {
      onSuccess: (tag: any) => {
        const { tags } = tag;
        const title = tags.title || defaultTitle;
        const artist = tags.artist || null;
        const duration = tags.duration || 0;
        let cover: string | null = null;
        const picture = tags.picture;
        if (picture && picture.data && picture.format) {
          const base64 = Buffer.from(picture.data).toString('base64');
          cover = `data:${picture.format};base64,${base64}`;
        }
        resolve({ success: true, title, artist, duration, size: fileSize, cover });
      },
      onError: () => {
        resolve({
          success: false,
          title: defaultTitle,
          artist: null,
          duration: 0,
          size: fileSize,
          cover: null,
        });
      },
    });
  });
});

ipcMain.handle('orbita:getVideoMetadata', async (_event, filePath: string) => {
  if (!filePath || !fs.existsSync(filePath)) return {};
  try {
    let width: number | undefined;
    let height: number | undefined;
    let duration: number | undefined;
    let codec: string | undefined;

    const probeRes = await runProcessCapture('ffprobe', [
      '-v', 'error',
      '-select_streams', 'v:0',
      '-show_entries', 'stream=width,height,codec_name,duration:format=duration',
      '-of', 'json',
      filePath,
    ], 10000);

    if (probeRes.code === 0 && probeRes.stdout.length > 0) {
      try {
        const parsed = JSON.parse(probeRes.stdout.toString('utf8'));
        const vStream = parsed.streams?.[0];
        if (vStream) {
          width = vStream.width;
          height = vStream.height;
          codec = vStream.codec_name;
          if (vStream.duration) {
            duration = parseFloat(vStream.duration);
          }
        }
        if (!duration && parsed.format?.duration) {
          duration = parseFloat(parsed.format.duration);
        }
      } catch {}
    }

    const seekPos = (duration && duration > 0.6) ? '00:00:00.500' : '00:00:00.000';
    const thumbRes = await runProcessCapture('ffmpeg', [
      '-ss', seekPos,
      '-i', filePath,
      '-vframes', '1',
      '-vf', 'scale=min(1280\\,iw):-2',
      '-q:v', '3',
      '-f', 'image2pipe',
      '-c:v', 'mjpeg',
      '-',
    ], 10000);

    let preview: string | undefined;
    if (thumbRes.stdout.length > 0) {
      preview = `data:image/jpeg;base64,${thumbRes.stdout.toString('base64')}`;
    }

    const blurRes = await runProcessCapture('ffmpeg', [
      '-ss', seekPos,
      '-i', filePath,
      '-vframes', '1',
      '-vf', 'scale=64:-2,boxblur=2:1',
      '-q:v', '8',
      '-f', 'image2pipe',
      '-c:v', 'mjpeg',
      '-',
    ], 5000);

    let blurPreview: string | undefined;
    if (blurRes.stdout.length > 0) {
      blurPreview = `data:image/jpeg;base64,${blurRes.stdout.toString('base64')}`;
    }

    return {
      width,
      height,
      duration: duration && isFinite(duration) ? duration : undefined,
      codec,
      preview,
      blurPreview,
    };
  } catch {
    return {};
  }
});

ipcMain.handle('orbita:prepareVideoForUpload', async (_event, filePath: string) => {
  if (!filePath || !fs.existsSync(filePath)) {
    return { preparedPath: filePath, transcoded: false, mime: 'video/mp4' };
  }

  try {
    const ext = path.extname(filePath).toLowerCase();
    const originalSize = fs.statSync(filePath).size;
    let codecName = '';
    let pixFmt = '';

    let durationSec = 30;
    const probe = await runProcessCapture('ffprobe', [
      '-v', 'error',
      '-show_entries', 'stream=codec_type,codec_name,pix_fmt,profile,channels:format=duration',
      '-of', 'json',
      filePath,
    ], 8000);

    let isAudioPlayable = true;
    let hasAudio = false;
    if (probe.code === 0 && probe.stdout.length > 0) {
      try {
        const parsed = JSON.parse(probe.stdout.toString('utf8'));
        if (parsed.format && parsed.format.duration) {
          const d = parseFloat(parsed.format.duration);
          if (d > 0 && isFinite(d)) durationSec = d;
        }
        const streams: any[] = parsed.streams || [];
        const vStream = streams.find((s) => s.codec_type === 'video');
        if (vStream) {
          codecName = (vStream.codec_name || '').toLowerCase();
          pixFmt = (vStream.pix_fmt || '').toLowerCase();
        }
        const aStream = streams.find((s) => s.codec_type === 'audio');
        if (aStream) {
          hasAudio = true;
          const aCodec = (aStream.codec_name || '').toLowerCase();
          const profile = (aStream.profile || '').toLowerCase();
          const channels = Number(aStream.channels) || 2;
          const isHeAac = profile.includes('he') || aCodec.includes('he');
          isAudioPlayable = (aCodec === 'aac' || aCodec === 'mp3') && !isHeAac && channels <= 2;
        }
      } catch {}
    }

    const isDirectPlayable =
      (ext === '.mp4' || ext === '.webm') &&
      (!codecName || ['h264', 'avc1', 'vp8', 'vp9', 'av01', 'av1'].includes(codecName)) &&
      (pixFmt === 'yuv420p' || !pixFmt) &&
      (!hasAudio || isAudioPlayable) &&
      originalSize <= 50 * 1024 * 1024;

    if (isDirectPlayable) {
      return { preparedPath: filePath, transcoded: false, mime: ext === '.webm' ? 'video/webm' : 'video/mp4' };
    }

    const tempDir = app.getPath('temp');
    const outPath = path.join(tempDir, `orbita_upload_${Date.now()}_${Math.random().toString(36).substring(2, 8)}.mp4`);

    if (ext === '.gif' || codecName === 'gif') {
      const gifConv = await runProcessCapture('ffmpeg', [
        '-i', filePath,
        '-an',
        '-c:v', 'libx264',
        '-preset', 'veryfast',
        '-crf', '24',
        '-threads', '0',
        '-vf', 'scale=min(640\\,iw):min(640\\,ih):force_original_aspect_ratio=decrease,scale=trunc(iw/2)*2:trunc(ih/2)*2',
        '-pix_fmt', 'yuv420p',
        '-movflags', '+faststart',
        '-y',
        outPath,
      ], 60000);
      if (gifConv.code === 0 && fs.existsSync(outPath) && fs.statSync(outPath).size > 0) {
        return { preparedPath: outPath, transcoded: true, mime: 'video/mp4' };
      }
      try { fs.unlinkSync(outPath); } catch {}
    }

    const targetBits = 7.8 * 8 * 1024 * 1024;
    const targetVideoKbps = Math.max(250, Math.min(2200, Math.floor((targetBits / durationSec - 96000) / 1000)));

    const conv = await runProcessCapture('ffmpeg', [
      '-i', filePath,
      '-c:v', 'libx264',
      '-preset', 'ultrafast',
      '-threads', '0',
      '-b:v', `${targetVideoKbps}k`,
      '-maxrate', `${Math.round(targetVideoKbps * 1.25)}k`,
      '-bufsize', `${Math.round(targetVideoKbps * 2)}k`,
      '-vf', 'scale=min(1280\\,iw):min(720\\,ih):force_original_aspect_ratio=decrease,scale=trunc(iw/2)*2:trunc(ih/2)*2',
      '-pix_fmt', 'yuv420p',
      '-c:a', 'aac',
      '-b:a', '96k',
      '-ar', '44100',
      '-movflags', '+faststart',
      '-y',
      outPath,
    ], 60000);

    if (conv.code === 0 && fs.existsSync(outPath)) {
      const outSize = fs.statSync(outPath).size;
      if (outSize <= 9.3 * 1024 * 1024 && outSize > 0) {
        return { preparedPath: outPath, transcoded: true, mime: 'video/mp4' };
      }
      const outPathSmall = path.join(tempDir, `orbita_upload_small_${Date.now()}_${Math.random().toString(36).substring(2, 8)}.mp4`);
      const conv2 = await runProcessCapture('ffmpeg', [
        '-i', outPath,
        '-c:v', 'libx264',
        '-preset', 'ultrafast',
        '-threads', '0',
        '-b:v', '550k',
        '-maxrate', '700k',
        '-bufsize', '1000k',
        '-vf', 'scale=min(854\\,iw):min(480\\,ih):force_original_aspect_ratio=decrease,scale=trunc(iw/2)*2:trunc(ih/2)*2',
        '-pix_fmt', 'yuv420p',
        '-c:a', 'aac',
        '-b:a', '64k',
        '-ar', '44100',
        '-movflags', '+faststart',
        '-y',
        outPathSmall,
      ], 60000);
      try { fs.unlinkSync(outPath); } catch {}
      if (conv2.code === 0 && fs.existsSync(outPathSmall) && fs.statSync(outPathSmall).size > 0) {
        return { preparedPath: outPathSmall, transcoded: true, mime: 'video/mp4' };
      }
    }
  } catch {}

  return { preparedPath: filePath, transcoded: false, mime: 'video/mp4' };
});

async function transcodeVideoBuffer(data: Buffer): Promise<Buffer | null> {
  const tempDir = app.getPath('temp');
  const tempIn = path.join(tempDir, `orbita_repair_in_${Date.now()}_${Math.random().toString(36).substring(2, 8)}.mp4`);
  const tempOut = path.join(tempDir, `orbita_repair_out_${Date.now()}_${Math.random().toString(36).substring(2, 8)}.mp4`);

  try {
    fs.writeFileSync(tempIn, data);
    let conv = await runProcessCapture('ffmpeg', [
      '-y',
      '-i', tempIn,
      '-c:v', 'copy',
      '-c:a', 'aac',
      '-movflags', '+faststart',
      tempOut,
    ], 30000);

    if (conv.code !== 0 || !fs.existsSync(tempOut) || fs.statSync(tempOut).size === 0) {
      if (fs.existsSync(tempOut)) {
        try { fs.unlinkSync(tempOut); } catch {}
      }
      conv = await runProcessCapture('ffmpeg', [
        '-y',
        '-i', tempIn,
        '-c:v', 'libx264',
        '-preset', 'veryfast',
        '-crf', '24',
        '-pix_fmt', 'yuv420p',
        '-c:a', 'aac',
        '-b:a', '128k',
        '-ar', '44100',
        '-movflags', '+faststart',
        tempOut,
      ], 60000);
    }

    if (conv.code === 0 && fs.existsSync(tempOut)) {
      const resultBuf = fs.readFileSync(tempOut);
      return resultBuf.length > 0 ? resultBuf : null;
    }
    return null;
  } catch {
    return null;
  } finally {
    if (fs.existsSync(tempIn)) {
      try { fs.unlinkSync(tempIn); } catch {}
    }
    if (fs.existsSync(tempOut)) {
      try { fs.unlinkSync(tempOut); } catch {}
    }
  }
}

ipcMain.handle('orbita:repair-video-media', async (_event, mediaUrl: string) => {
  if (!mediaUrl) return { success: false };
  try {
    const item = await getMediaFromCache(mediaUrl);
    if (!item.data) return { success: false };
    const repaired = await transcodeVideoBuffer(item.data);
    if (!repaired) return { success: false };
    await saveMediaToCache(mediaUrl, repaired, 'video/mp4');
    return { success: true, data: new Uint8Array(repaired), mime: 'video/mp4' };
  } catch {
    return { success: false };
  }
});

ipcMain.handle('orbita:convertAnimatedAvatar', async (_event, params: {
  dataUrl?: string;
  filePath?: string;
  crop?: { xRatio?: number; yRatio?: number; wRatio?: number; hRatio?: number; rotation?: number; flipX?: boolean };
}) => {
  const tempDir = app.getPath('temp');
  const stamp = `${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
  let tempIn: string | null = null;
  const tempOut = path.join(tempDir, `orbita_anim_avatar_${stamp}.mp4`);

  try {
    let inputPath = params?.filePath || '';
    if (!inputPath && params?.dataUrl) {
      const commaIdx = params.dataUrl.indexOf(',');
      const header = params.dataUrl.slice(0, commaIdx).toLowerCase();
      const b64 = commaIdx !== -1 ? params.dataUrl.slice(commaIdx + 1) : params.dataUrl;
      const ext = header.includes('gif') ? 'gif' : header.includes('webm') ? 'webm' : header.includes('quicktime') ? 'mov' : 'mp4';
      tempIn = path.join(tempDir, `orbita_anim_avatar_in_${stamp}.${ext}`);
      fs.writeFileSync(tempIn, Buffer.from(b64, 'base64'));
      inputPath = tempIn;
    }
    if (!inputPath || !fs.existsSync(inputPath)) {
      return { success: false, error: 'Missing input file' };
    }

    const filters: string[] = [];
    const rot = Number(params?.crop?.rotation || 0) % 360;
    if (rot === 90) filters.push('transpose=1');
    else if (rot === 180) filters.push('transpose=1,transpose=1');
    else if (rot === 270) filters.push('transpose=2');
    if (params?.crop?.flipX) filters.push('hflip');

    const wR = Number(params?.crop?.wRatio);
    const hR = Number(params?.crop?.hRatio);
    const xR = Number(params?.crop?.xRatio);
    const yR = Number(params?.crop?.yRatio);
    if (Number.isFinite(wR) && Number.isFinite(hR) && wR > 0 && hR > 0 && wR <= 1 && hR <= 1) {
      const safeX = Number.isFinite(xR) ? Math.max(0, Math.min(1 - wR, xR)) : 0;
      const safeY = Number.isFinite(yR) ? Math.max(0, Math.min(1 - hR, yR)) : 0;
      filters.push(`crop=max(2\\,floor(iw*${wR.toFixed(6)}/2)*2):max(2\\,floor(ih*${hR.toFixed(6)}/2)*2):floor(iw*${safeX.toFixed(6)}):floor(ih*${safeY.toFixed(6)})`);
    } else {
      filters.push('crop=min(iw\\,ih):min(iw\\,ih):(iw-min(iw\\,ih))/2:(ih-min(iw\\,ih))/2');
    }
    filters.push('scale=384:384:flags=lanczos');
    filters.push('fps=fps=30:round=up');

    const conv = await runProcessCapture('ffmpeg', [
      '-y',
      '-i', inputPath,
      '-t', '10',
      '-an',
      '-vf', filters.join(','),
      '-c:v', 'libx264',
      '-preset', 'fast',
      '-crf', '23',
      '-maxrate', '1400k',
      '-bufsize', '2000k',
      '-pix_fmt', 'yuv420p',
      '-movflags', '+faststart',
      tempOut,
    ], 60000);

    if (conv.code !== 0 || !fs.existsSync(tempOut) || fs.statSync(tempOut).size === 0) {
      return { success: false, error: conv.stderr?.toString('utf8') || 'ffmpeg failed' };
    }

    const outBuf = fs.readFileSync(tempOut);
    if (outBuf.length > 2.9 * 1024 * 1024) {
      const tempOutSmall = path.join(tempDir, `orbita_anim_avatar_small_${stamp}.mp4`);
      const conv2 = await runProcessCapture('ffmpeg', [
        '-y',
        '-i', tempOut,
        '-t', '8',
        '-an',
        '-vf', 'scale=320:320',
        '-c:v', 'libx264',
        '-preset', 'fast',
        '-crf', '27',
        '-maxrate', '900k',
        '-bufsize', '1200k',
        '-pix_fmt', 'yuv420p',
        '-movflags', '+faststart',
        tempOutSmall,
      ], 60000);
      if (conv2.code === 0 && fs.existsSync(tempOutSmall)) {
        const smallBuf = fs.readFileSync(tempOutSmall);
        try { fs.unlinkSync(tempOutSmall); } catch {}
        return {
          success: true,
          dataUrl: `data:video/mp4;base64,${smallBuf.toString('base64')}`,
          mime: 'video/mp4',
          size: smallBuf.length,
        };
      }
    }

    return {
      success: true,
      dataUrl: `data:video/mp4;base64,${outBuf.toString('base64')}`,
      mime: 'video/mp4',
      size: outBuf.length,
    };
  } catch (err: any) {
    return { success: false, error: err?.message || String(err) };
  } finally {
    if (tempIn && fs.existsSync(tempIn)) {
      try { fs.unlinkSync(tempIn); } catch {}
    }
    if (fs.existsSync(tempOut)) {
      try { fs.unlinkSync(tempOut); } catch {}
    }
  }
});

ipcMain.handle('orbita:convertVideoToCircle', async (_event, params: {
  filePath?: string;
  dataBase64?: string;
  extension?: string;
  startSec?: number;
  maxDurationSec?: number;
}) => {
  const tempDir = app.getPath('temp');
  const stamp = `${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
  let tempIn: string | null = null;
  const outPath = path.join(tempDir, `orbita_circle_${stamp}.mp4`);
  const thumbPath = path.join(tempDir, `orbita_circle_thumb_${stamp}.jpg`);
  const blurPath = path.join(tempDir, `orbita_circle_blur_${stamp}.jpg`);

  try {
    let inputPath = params?.filePath || '';
    if (!inputPath && params?.dataBase64) {
      const cleanB64 = params.dataBase64.includes(',') ? params.dataBase64.split(',')[1] : params.dataBase64;
      const ext = (params.extension || 'webm').replace(/^\./, '');
      tempIn = path.join(tempDir, `orbita_circle_in_${stamp}.${ext}`);
      fs.writeFileSync(tempIn, Buffer.from(cleanB64, 'base64'));
      inputPath = tempIn;
    }
    if (!inputPath || !fs.existsSync(inputPath)) {
      return { success: false, error: 'Missing video file' };
    }

    const startSec = Math.max(0, Number(params?.startSec) || 0);
    const maxDur = Math.max(1, Math.min(60, Number(params?.maxDurationSec) || 60));

    let duration = 0;
    let hasAudio = false;
    const probe = await runProcessCapture('ffprobe', [
      '-v', 'error',
      '-show_entries', 'stream=codec_type:format=duration',
      '-of', 'json',
      inputPath,
    ], 8000);
    if (probe.code === 0 && probe.stdout.length > 0) {
      try {
        const parsed = JSON.parse(probe.stdout.toString('utf8'));
        const streams: any[] = parsed.streams || [];
        hasAudio = streams.some((s) => s.codec_type === 'audio');
        const d = parseFloat(parsed.format?.duration || '0');
        if (Number.isFinite(d) && d > 0) {
          duration = Math.min(maxDur, Math.max(1, Math.round(d - startSec)));
        }
      } catch {}
    }

    const ffmpegArgs: string[] = ['-y'];
    if (startSec > 0) ffmpegArgs.push('-ss', String(startSec));
    ffmpegArgs.push(
      '-i', inputPath,
      '-t', String(maxDur),
      '-vf', 'crop=min(iw\\,ih):min(iw\\,ih):(iw-min(iw\\,ih))/2:(ih-min(iw\\,ih))/2,scale=384:384:flags=lanczos,fps=fps=30:round=up',
      '-c:v', 'libx264',
      '-preset', 'veryfast',
      '-g', '30',
      '-keyint_min', '15',
      '-crf', '24',
      '-maxrate', '1100k',
      '-bufsize', '1800k',
      '-pix_fmt', 'yuv420p'
    );
    if (hasAudio) {
      ffmpegArgs.push('-c:a', 'aac', '-b:a', '96k', '-ar', '44100', '-ac', '1');
    } else {
      ffmpegArgs.push('-an');
    }
    ffmpegArgs.push('-movflags', '+faststart', outPath);

    const conv = await runProcessCapture('ffmpeg', ffmpegArgs, 90000);
    if (conv.code !== 0 || !fs.existsSync(outPath) || fs.statSync(outPath).size === 0) {
      return { success: false, error: conv.stderr?.toString('utf8') || 'ffmpeg convert failed' };
    }

    const outProbe = await runProcessCapture('ffprobe', [
      '-v', 'error',
      '-show_entries', 'format=duration',
      '-of', 'json',
      outPath,
    ], 5000);
    if (outProbe.code === 0 && outProbe.stdout.length > 0) {
      try {
        const p2 = JSON.parse(outProbe.stdout.toString('utf8'));
        const d2 = parseFloat(p2.format?.duration || '0');
        if (Number.isFinite(d2) && d2 > 0) duration = Math.max(1, Math.round(d2));
      } catch {}
    }

    await runProcessCapture('ffmpeg', [
      '-y', '-i', outPath, '-vframes', '1', '-q:v', '4', thumbPath,
    ], 8000).catch(() => {});
    await runProcessCapture('ffmpeg', [
      '-y', '-i', outPath, '-vframes', '1', '-vf', 'scale=16:16', '-q:v', '6', blurPath,
    ], 8000).catch(() => {});

    let thumbnail: string | null = null;
    let blurPreview: string | null = null;
    if (fs.existsSync(thumbPath)) {
      thumbnail = `data:image/jpeg;base64,${fs.readFileSync(thumbPath).toString('base64')}`;
      try { fs.unlinkSync(thumbPath); } catch {}
    }
    if (fs.existsSync(blurPath)) {
      blurPreview = `data:image/jpeg;base64,${fs.readFileSync(blurPath).toString('base64')}`;
      try { fs.unlinkSync(blurPath); } catch {}
    }

    const size = fs.statSync(outPath).size;
    return {
      success: true,
      filePath: outPath,
      duration: duration || 1,
      width: 384,
      height: 384,
      size,
      mime: 'video/mp4',
      thumbnail,
      blurPreview: blurPreview || thumbnail,
    };
  } catch (err: any) {
    return { success: false, error: err?.message || String(err) };
  } finally {
    if (tempIn && fs.existsSync(tempIn)) {
      try { fs.unlinkSync(tempIn); } catch {}
    }
  }
});

ipcMain.handle('orbita:openExternal', async (_event, url: string) => {
  if (url.startsWith('http://') || url.startsWith('https://')) {
    shell.openExternal(url);
  } else {
    console.warn('Attempted to open unsafe link:', url);
  }
});

function isSafeNetworkUrl(targetUrl: string): boolean {
  try {
    const parsed = new URL(targetUrl);
    if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
      return false;
    }
    const host = parsed.hostname.toLowerCase();
    if (
      host === 'localhost' ||
      host === '127.0.0.1' ||
      host === '0.0.0.0' ||
      host === '::1' ||
      host === '[::1]' ||
      host.endsWith('.local') ||
      host.endsWith('.internal')
    ) {
      return false;
    }
    if (
      host.startsWith('10.') ||
      host.startsWith('192.168.') ||
      host.startsWith('169.254.') ||
      /^172\.(1[6-9]|2[0-9]|3[0-1])\./.test(host)
    ) {
      return false;
    }
    return true;
  } catch {
    return false;
  }
}

async function fetchWithRedirects(targetUrl: string): Promise<string> {
  if (!isSafeNetworkUrl(targetUrl)) {
    throw new Error('Blocked: URL target is not permitted');
  }
  const controller = new AbortController();
  const timeoutId = setTimeout(() => controller.abort(), 6000);
  try {
    const res = await electronNet.fetch(targetUrl, {
      signal: controller.signal,
      redirect: 'follow',
      headers: {
        'User-Agent':
          'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/128.0.0.0 Safari/537.36 (compatible; Googlebot/2.1; Twitterbot/1.0; TelegramBot)',
        Accept: 'text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8',
        'Accept-Language': 'ru-RU,ru;q=0.9,en-US;q=0.8,en;q=0.7',
      },
    });
    clearTimeout(timeoutId);
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    return await res.text();
  } catch (e) {
    clearTimeout(timeoutId);
    throw e;
  }
}

ipcMain.handle('orbita:fetchUrl', async (_event, url: string) => await fetchWithRedirects(url));

ipcMain.handle('orbita:fetchLinkPreview', async (_event, url: string) => {
  if (!url || typeof url !== 'string') return null;
  const lower = url.toLowerCase();
  if (
    lower.includes('orbitachat.vercel.app') ||
    lower.includes('orbitad.vercel.app') ||
    lower.includes('orbita.workers.dev') ||
    lower.includes('/groups/#') ||
    lower.includes('/groups/') ||
    lower.includes('localhost') ||
    lower.includes('127.0.0.1')
  ) {
    return null;
  }
  if (nativeModule && typeof nativeModule.rustFetchLinkPreview === 'function') {
    try {
      const res = await nativeModule.rustFetchLinkPreview(url);
      if (res && (res.image || (res.description && res.description.length > 10))) {
        return {
          url: res.url || url,
          title: res.title || '',
          description: res.description || '',
          image: res.image || '',
          siteName: res.site_name || '',
        };
      }
      return null;
    } catch {
      return null;
    }
  }
  return null;
});

// -----------------------------------------------------------------------------
// 8. Theme, Icons, and System Tray
// -----------------------------------------------------------------------------
let currentThemeId = 'orbita';
let currentThemeVars: Record<string, string> = {};
let mainWindow: BrowserWindow | null = null;
let mediaWindow: BrowserWindow | null = null;
let splashWindow: BrowserWindow | null = null;
let trayInstance: Tray | null = null;
let showInTraySetting = true;
let isQuitting = false;
let currentWebRtcPolicy: 'default' | 'disable_non_proxied_udp' = 'default';

ipcMain.handle('orbita:get-current-theme', () => ({
  themeId: currentThemeId,
  themeVars: currentThemeVars,
}));

ipcMain.on('orbita:set-current-theme', (_event, { themeId, themeVars }) => {
  currentThemeId = themeId;
  currentThemeVars = themeVars || {};
  saveWindowSettings();
  updateSplashTheme();
  if (callWindow && !callWindow.isDestroyed()) {
    callWindow.webContents.send('orbita:theme-changed', { themeId, themeVars });
  }
  if (mediaWindow && !mediaWindow.isDestroyed()) {
    mediaWindow.webContents.send('orbita:theme-changed', { themeId, themeVars });
  }
});

let currentFontFamily = 'system';

const FONT_MAP: Record<string, string> = {
  'system': "system-ui, -apple-system, BlinkMacSystemFont, 'Segoe UI Variable Text', 'Segoe UI', Roboto, sans-serif",
  'Segoe UI': "'Segoe UI', 'Segoe', system-ui, sans-serif",
  'Segoe UI Black': "'Segoe UI Black', 'Segoe UI', system-ui, sans-serif",
  'Inter': "'Inter', system-ui, sans-serif",
  'Roboto': "'Roboto', sans-serif",
  'Open Sans': "'Open Sans', sans-serif",
  'Lato': "'Lato', sans-serif",
  'Montserrat': "'Montserrat', sans-serif",
  'Poppins': "'Poppins', sans-serif",
  'Nunito': "'Nunito', sans-serif",
  'Rubik': "'Rubik', sans-serif",
  'Fira Sans': "'Fira Sans', sans-serif",
  'Ubuntu': "'Ubuntu', sans-serif",
  'Manrope': "'Manrope', sans-serif",
  'Arial': "Arial, Helvetica, sans-serif",
  'Arial Black': "'Arial Black', 'Arial Bold', sans-serif",
  'Trebuchet MS': "'Trebuchet MS', sans-serif",
  'Verdana': "Verdana, Geneva, sans-serif",
  'Tahoma': "Tahoma, Geneva, sans-serif",
  'Georgia': "Georgia, serif",
  'Times New Roman': "'Times New Roman', Times, serif",
  'Merriweather': "'Merriweather', Georgia, serif",
  'Playfair Display': "'Playfair Display', Georgia, serif",
  'Fira Code': "'Fira Code', monospace",
  'JetBrains Mono': "'JetBrains Mono', monospace",
  'Consolas': "Consolas, 'Courier New', monospace",
  'Courier New': "'Courier New', Courier, monospace",
  'Comic Sans MS': "'Comic Sans MS', 'Comic Sans', cursive",
  'Caveat': "'Caveat', cursive",
  'Pacifico': "'Pacifico', cursive",
};

ipcMain.on('orbita:set-current-font', (_event, font: string) => {
  currentFontFamily = font;
  saveWindowSettings();
  setKvValue('selected-font-family', font).catch(() => {});
  try {
    const p = path.join(app.getPath('userData'), 'orbita_open_font.json');
    fs.writeFileSync(p, JSON.stringify({ fontFamily: font }), 'utf8');
  } catch {}
  if (callWindow && !callWindow.isDestroyed()) {
    callWindow.webContents.send('orbita:font-changed', font);
  }
  if (mediaWindow && !mediaWindow.isDestroyed()) {
    mediaWindow.webContents.send('orbita:font-changed', font);
  }
});

ipcMain.handle('orbita:get-current-font', () => currentFontFamily);

let currentLanguage = 'ru';

ipcMain.handle('orbita:get-current-language', () => currentLanguage);

ipcMain.on('orbita:set-current-language', (_event, lang: string) => {
  if (!lang) return;
  currentLanguage = lang;
  saveWindowSettings();
  setKvValue('selected-language', lang).catch(() => {});
  if (callWindow && !callWindow.isDestroyed()) {
    callWindow.webContents.send('orbita:language-changed', lang);
  }
  if (mediaWindow && !mediaWindow.isDestroyed()) {
    mediaWindow.webContents.send('orbita:language-changed', lang);
  }
});

ipcMain.handle('orbita:check-windows-hello', async () => {
  if (process.platform !== 'win32') {
    return { available: false, reason: 'unsupported_platform' };
  }
  return new Promise((resolve) => {
    const script = `Add-Type -AssemblyName System.Runtime.WindowsRuntime
$asTaskGeneric = ([System.WindowsRuntimeSystemExtensions].GetMethods() | ? { $_.Name -eq 'AsTask' -and $_.GetParameters().Count -eq 1 -and $_.GetParameters()[0].ParameterType.Name -eq 'IAsyncOperation\`1' })[0]
$op = [Windows.Security.Credentials.UI.UserConsentVerifier,Windows.Security.Credentials.UI,ContentType=WindowsRuntime]::CheckAvailabilityAsync()
$netTask = $asTaskGeneric.MakeGenericMethod([Windows.Security.Credentials.UI.UserConsentVerifierAvailability]).Invoke($null, @($op))
$netTask.Wait(-1) | Out-Null
[Console]::WriteLine("STATUS:" + $netTask.Result.ToString())`;
    const b64 = Buffer.from(script, 'utf16le').toString('base64');
    execFile('powershell', ['-NoProfile', '-ExecutionPolicy', 'Bypass', '-EncodedCommand', b64], { timeout: 5000 }, (err, stdout) => {
      if (err) {
        resolve({ available: false, reason: 'error' });
        return;
      }
      const match = stdout.match(/STATUS:([A-Za-z0-9_]+)/);
      const status = match ? match[1].trim() : '';
      resolve({ available: status === 'Available', status });
    });
  });
});

ipcMain.handle('orbita:verify-windows-hello', async (_event, message?: string) => {
  if (process.platform !== 'win32') {
    return { verified: false, status: 'unsupported_platform' };
  }
  return new Promise((resolve) => {
    const promptMsg = (message || 'Вход в Orbita').replace(/["`$]/g, '');
    const script = `Add-Type -AssemblyName System.Runtime.WindowsRuntime
$asTaskGeneric = ([System.WindowsRuntimeSystemExtensions].GetMethods() | ? { $_.Name -eq 'AsTask' -and $_.GetParameters().Count -eq 1 -and $_.GetParameters()[0].ParameterType.Name -eq 'IAsyncOperation\`1' })[0]
$op = [Windows.Security.Credentials.UI.UserConsentVerifier,Windows.Security.Credentials.UI,ContentType=WindowsRuntime]::RequestVerificationAsync("${promptMsg}")
$netTask = $asTaskGeneric.MakeGenericMethod([Windows.Security.Credentials.UI.UserConsentVerificationResult]).Invoke($null, @($op))
$netTask.Wait(-1) | Out-Null
[Console]::WriteLine("RESULT:" + $netTask.Result.ToString())`;
    const b64 = Buffer.from(script, 'utf16le').toString('base64');
    execFile('powershell', ['-NoProfile', '-ExecutionPolicy', 'Bypass', '-EncodedCommand', b64], { timeout: 60000 }, (err, stdout) => {
      if (err) {
        resolve({ verified: false, status: 'error' });
        return;
      }
      const match = stdout.match(/RESULT:([A-Za-z0-9_]+)/);
      const result = match ? match[1].trim() : '';
      resolve({ verified: result === 'Verified', status: result });
    });
  });
});



let currentAppIconName = 'icon';
let currentNotifIconName = 'icon';

function resolveIconFile(fileName: string): string | undefined {
  const candidates = isPackaged
    ? [
      path.join(app.getAppPath(), 'dist', 'icons', fileName),
      path.join(process.resourcesPath, 'dist', 'icons', fileName),
      path.join(process.resourcesPath, 'icons', fileName),
      path.join(app.getAppPath(), 'dist', fileName),
      path.join(process.resourcesPath, 'dist', fileName),
      path.join(process.resourcesPath, fileName),
    ]
    : [
      path.join(__dirname, '../public/icons', fileName),
      path.join(__dirname, '../dist/icons', fileName),
      path.join(__dirname, '../public', fileName),
      path.join(__dirname, '../dist', fileName),
    ];

  for (const c of candidates) {
    if (fs.existsSync(c)) {
      return c;
    }
  }
}

function resolveIconPath(iconName: string, ext: string): string | undefined {
  const name = iconName || currentAppIconName || 'icon';
  return resolveIconFile(`${name}.${ext}`) || resolveIconFile(ext === 'ico' ? 'icon.ico' : '256x256.png');
}

function loadNativeAppIcon(iconName?: string): Electron.NativeImage | undefined {
  try {
    const normalized = iconName === 'default' ? 'orbita1' : iconName;
    const list: string[] = [];
    if (normalized) {
      if (process.platform === 'win32') {
        list.push(`${normalized}.png`, `${normalized}.ico`);
      } else if (process.platform === 'darwin') {
        list.push(`${normalized}.icns`, `${normalized}.png`);
      } else {
        list.push(`${normalized}.png`, `${normalized}.ico`);
      }
    }
    if (process.platform === 'win32') {
      list.push('256x256.png', '512x512.png', '1024x1024.png', 'orbita1.png', 'icon.ico', 'orbita1.ico');
    } else if (process.platform === 'darwin') {
      list.push('icon.icns', '1024x1024.png', '512x512.png', 'icon.ico', 'orbita1.png');
    } else {
      list.push('512x512.png', '256x256.png', '1024x1024.png', 'icon.ico', 'orbita1.png');
    }

    for (const name of list) {
      const resolved = resolveIconFile(name);
      if (resolved) {
        const img = nativeImage.createFromPath(resolved);
        if (img && !img.isEmpty()) {
          return img;
        }
      }
    }
  } catch (err: any) {
    console.warn('[Icon] Error:', err.message);
  }
}

function getNotificationIconBase64(iconName?: string): string | null {
  try {
    const rawName = iconName === 'default' ? 'orbita1' : iconName;
    const candidates = rawName
      ? [`${rawName}.png`, 'orbita1.png', '256x256.png', '128x128.png', '64x64.png']
      : ['orbita1.png', '256x256.png', '128x128.png', '64x64.png'];

    for (const name of candidates) {
      const resolved = resolveIconFile(name);
      if (resolved && resolved.endsWith('.png')) {
        const base64 = fs.readFileSync(resolved).toString('base64');
        return `data:image/png;base64,${base64}`;
      }
    }
    return null;
  } catch (err) {
    console.warn('[Icon] Error generating base64 for notification:', err);
    return null;
  }
}

function loadTrayIcon(): Electron.NativeImage | undefined {
  try {
    if (process.platform === 'win32') {
      let scale = 1;
      try {
        scale = screen ? screen.getPrimaryDisplay()?.scaleFactor || 1 : 1;
      } catch {}

      const candidateNames: string[] = [];
      if (scale >= 1.75) {
        candidateNames.push('tray-32.png', 'tray@2x.png', '32x32.png');
      } else if (scale >= 1.35) {
        candidateNames.push('tray-24.png', '24x24.png');
      } else if (scale >= 1.15) {
        candidateNames.push('tray-20.png', '24x24.png');
      } else {
        candidateNames.push('tray-16.png', 'tray.png', '16x16.png');
      }
      candidateNames.push('tray.png', '16x16.png', '32x32.png', 'icon.ico');

      for (const name of candidateNames) {
        const resolved = resolveIconFile(name);
        if (resolved) {
          const img = nativeImage.createFromPath(resolved);
          if (img && !img.isEmpty()) return img;
        }
      }
    }

    const trayCandidates = ['tray.png', '32x32.png', '16x16.png', '24x24.png', 'icon.ico', '256x256.png'];
    for (const name of trayCandidates) {
      const resolved = resolveIconFile(name);
      if (resolved) {
        const img = nativeImage.createFromPath(resolved);
        if (img && !img.isEmpty()) return img;
      }
    }
  } catch (err: any) {
    console.warn('[TrayIcon] Error loading static tray icon:', err.message);
  }
}

function showMainWindow() {
  if (!mainWindow || mainWindow.isDestroyed()) {
    createMainWindow();
    return;
  }
  if (mainWindow.isMinimized()) mainWindow.restore();
  if (!mainWindow.isVisible()) mainWindow.show();
  mainWindow.show();
  mainWindow.focus();
}

function destroyTray() {
  if (trayInstance) {
    trayInstance.removeAllListeners();
    trayInstance.destroy();
    trayInstance = null;
  }
}

function parseColorToBgr(colorStr: string, defaultBgr: number): number {
  if (!colorStr) return defaultBgr;
  const s = colorStr.trim();
  if (s.startsWith('#')) {
    let hex = s.slice(1);
    if (hex.length === 3) {
      hex = hex.split('').map((c) => c + c).join('');
    }
    if (hex.length === 6 || hex.length === 8) {
      const r = parseInt(hex.slice(0, 2), 16);
      const g = parseInt(hex.slice(2, 4), 16);
      const b = parseInt(hex.slice(4, 6), 16);
      return (b << 16) | (g << 8) | r;
    }
  } else if (s.startsWith('rgb')) {
    const match = s.match(/rgba?\s*\(\s*(\d+)\s*,\s*(\d+)\s*,\s*(\d+)/i);
    if (match) {
      const r = parseInt(match[1], 10);
      const g = parseInt(match[2], 10);
      const b = parseInt(match[3], 10);
      return (b << 16) | (g << 8) | r;
    }
  }
  return defaultBgr;
}

const TRAY_LOCALES: Record<string, {
  open: string;
  restart: string;
  streamerOn: string;
  streamerOff: string;
  ghostOn: string;
  ghostOff: string;
  quit: string;
}> = {
  ru: {
    open: 'Открыть orBIT',
    restart: 'Перезапустить orBIT',
    streamerOn: 'Включить режим стримера',
    streamerOff: 'Выключить режим стримера',
    ghostOn: 'Включить призрачный режим',
    ghostOff: 'Выключить призрачный режим',
    quit: 'Закрыть orBIT',
  },
  en: {
    open: 'Open orBIT',
    restart: 'Restart orBIT',
    streamerOn: 'Enable Streamer Mode',
    streamerOff: 'Disable Streamer Mode',
    ghostOn: 'Enable Ghost Mode',
    ghostOff: 'Disable Ghost Mode',
    quit: 'Quit orBIT',
  },
};

function getValidIcoPath(iconName?: string): string {
  const name = iconName || currentAppIconName || 'icon';
  const targetDir = path.join(app.getPath('userData'), 'icons');
  const targetIco = path.join(targetDir, `${name}.ico`);

  try {
    if (!fs.existsSync(targetDir)) {
      fs.mkdirSync(targetDir, { recursive: true });
    }
  } catch {}

  const resolved = resolveIconPath(name, 'ico') || resolveIconFile(`${name}.ico`);
  if (resolved && fs.existsSync(resolved)) {
    try {
      const data = fs.readFileSync(resolved);
      fs.writeFileSync(targetIco, data);
      return path.resolve(targetIco);
    } catch {
      return path.resolve(resolved);
    }
  }

  const defaultResolved = resolveIconPath('icon', 'ico') || resolveIconFile('icon.ico');
  if (defaultResolved && fs.existsSync(defaultResolved)) {
    try {
      const data = fs.readFileSync(defaultResolved);
      fs.writeFileSync(targetIco, data);
      return path.resolve(targetIco);
    } catch {
      return path.resolve(defaultResolved);
    }
  }

  if (fs.existsSync(targetIco)) {
    return path.resolve(targetIco);
  }

  if (app.isPackaged) {
    return process.execPath;
  }
  const devIco = path.resolve(__dirname, '../public/icons/icon.ico');
  if (fs.existsSync(devIco)) return devIco;
  const devFavicon = path.resolve(__dirname, '../public/favicon.ico');
  if (fs.existsSync(devFavicon)) return devFavicon;
  return process.execPath;
}

let lastUpdatedShortcutIcon = '';
function updateWindowsShortcutsAndTaskbar(iconName: string): void {
  if (process.platform !== 'win32') return;
  if (lastUpdatedShortcutIcon === iconName) return;
  lastUpdatedShortcutIcon = iconName;
  try {
    const icoPath = getValidIcoPath(iconName);
    if (!icoPath || !fs.existsSync(icoPath)) return;
    const absIcoPath = path.resolve(icoPath);
    const appId = 'com.saizzi.orbit';

    const shortcutDirs = [
      path.join(app.getPath('appData'), 'Microsoft', 'Internet Explorer', 'Quick Launch', 'User Pinned', 'TaskBar'),
      path.join(app.getPath('appData'), 'Microsoft', 'Windows', 'Start Menu', 'Programs'),
      path.join(process.env.ProgramData || 'C:\\ProgramData', 'Microsoft', 'Windows', 'Start Menu', 'Programs'),
    ];

    const updateLnk = (lnkPath: string) => {
      try {
        shell.writeShortcutLink(lnkPath, 'update', {
          icon: absIcoPath,
          iconIndex: 0,
          appUserModelId: appId,
        });
      } catch {}
    };

    for (const dir of shortcutDirs) {
      if (!fs.existsSync(dir)) continue;
      try {
        const entries = fs.readdirSync(dir, { withFileTypes: true });
        for (const entry of entries) {
          if (entry.isDirectory()) {
            const subDir = path.join(dir, entry.name);
            try {
              const subFiles = fs.readdirSync(subDir);
              for (const subFile of subFiles) {
                if (subFile.toLowerCase().endsWith('.lnk') && subFile.toLowerCase().includes('orbit')) {
                  updateLnk(path.join(subDir, subFile));
                }
              }
            } catch {}
          } else if (entry.isFile() && entry.name.toLowerCase().endsWith('.lnk') && entry.name.toLowerCase().includes('orbit')) {
            updateLnk(path.join(dir, entry.name));
          }
        }
      } catch {}
    }
  } catch {}
}

function showTrayContextMenu() {
  if (!trayInstance) return;
  loadWindowSettings();
  try {
    const openFontPath = path.join(app.getPath('userData'), 'orbita_open_font.json');
    if (fs.existsSync(openFontPath)) {
      const parsed = JSON.parse(fs.readFileSync(openFontPath, 'utf8'));
      if (parsed?.fontFamily && parsed.fontFamily !== 'system') {
        currentFontFamily = parsed.fontFamily;
      }
    }
  } catch {}
  if (currentFontFamily === 'system' || !currentFontFamily) {
    try {
      const masterKey = getMasterKey();
      if (masterKey && nativeModule && nativeModule.rustStorageKvGet) {
        const saved = nativeModule.rustStorageKvGet(getAppDbPath(), 'selected-font-family', masterKey.toString('hex'), getVaultDir())
          || nativeModule.rustStorageKvGet(getAppDbPath(), 'orbita_font_family', masterKey.toString('hex'), getVaultDir());
        if (saved && saved !== 'system') {
          currentFontFamily = saved;
        }
      }
    } catch {}
  }
  const bounds = trayInstance.getBounds();
  const t = (currentLanguage && currentLanguage.startsWith('en')) ? TRAY_LOCALES.en : TRAY_LOCALES.ru;
  const items = [
    t.open,
    t.restart,
    screenProtectionSetting ? t.streamerOff : t.streamerOn,
    ghostModeSetting ? t.ghostOff : t.ghostOn,
    t.quit,
  ];

  const bgStr = currentThemeVars['--settings-surface'] || currentThemeVars['--md-surface'] || currentThemeVars['--surface-container'] || '#121212';
  const hoverStr = currentThemeVars['--surface-container-strong'] || currentThemeVars['--settings-surface-var'] || currentThemeVars['--md-surface-var'] || '#1e1e21';
  const textStr = currentThemeVars['--text-main'] || '#ffffff';

  const bgColor = parseColorToBgr(bgStr, 0x00121212);
  const hoverColor = parseColorToBgr(hoverStr, 0x00211e1e);
  const textColor = parseColorToBgr(textStr, 0x00ffffff);

  let rawFont = currentFontFamily || 'Segoe UI';
  if (rawFont === 'system') rawFont = 'Segoe UI';
  let fontName = rawFont.replace(/['"]/g, '').split(',')[0].trim();
  if (!fontName) {
    fontName = 'Segoe UI';
  }

  const handleSelection = (selectedIndex: number) => {
    if (selectedIndex === 0) {
      showMainWindow();
    } else if (selectedIndex === 1) {
      flushKvWritesSync();
      app.relaunch();
      isQuitting = true;
      app.exit(0);
    } else if (selectedIndex === 2) {
      screenProtectionSetting = !screenProtectionSetting;
      saveWindowSettings();
      if (mainWindow && !mainWindow.isDestroyed()) {
        mainWindow.setContentProtection(screenProtectionSetting);
        mainWindow.webContents.send('orbita:screen-protection-changed', screenProtectionSetting);
      }
      if (callWindow && !callWindow.isDestroyed()) {
        callWindow.setContentProtection(screenProtectionSetting);
      }
      if (mediaWindow && !mediaWindow.isDestroyed()) {
        mediaWindow.setContentProtection(screenProtectionSetting);
      }
    } else if (selectedIndex === 3) {
      ghostModeSetting = !ghostModeSetting;
      saveWindowSettings();
      if (mainWindow && !mainWindow.isDestroyed()) {
        mainWindow.webContents.send('orbita:ghost-mode-changed', ghostModeSetting);
      }
    } else if (selectedIndex === 4) {
      isQuitting = true;
      flushKvWritesSync();
      app.quit();
    }
  };

  if (nativeModule && typeof nativeModule.showNativeTrayMenu === 'function') {
    try {
      const selectedIndex = nativeModule.showNativeTrayMenu(
        Math.round(bounds.x),
        Math.round(bounds.y),
        Math.round(bounds.width),
        Math.round(bounds.height),
        items,
        bgColor,
        textColor,
        hoverColor,
        0,
        fontName
      );
      handleSelection(selectedIndex);
      return;
    } catch (err) {
      console.warn('[TrayMenu] Native tray menu error, falling back:', err);
    }
  }

  const menu = Menu.buildFromTemplate([
    { label: items[0], click: () => handleSelection(0) },
    { label: items[1], click: () => handleSelection(1) },
    { label: items[2], click: () => handleSelection(2) },
    { label: items[3], click: () => handleSelection(3) },
    { label: items[4], click: () => handleSelection(4) },
  ]);
  trayInstance.popUpContextMenu(menu);
}

let displayMetricsListenerAttached = false;

function setupTray() {
  if (trayInstance || !showInTraySetting) return;
  const icon = loadTrayIcon();
  if (icon) {
    trayInstance = new Tray(icon);
    trayInstance.setToolTip('orBIT');
    trayInstance.setIgnoreDoubleClickEvents(true);
    trayInstance.on('click', () => showTrayContextMenu());
    trayInstance.on('right-click', () => showTrayContextMenu());
    if (!displayMetricsListenerAttached && screen) {
      displayMetricsListenerAttached = true;
      screen.on('display-metrics-changed', () => updateTrayIcon());
    }
  }
}

function updateTrayIcon() {
  if (!trayInstance) return;
  const icon = loadTrayIcon();
  if (icon && !icon.isEmpty()) {
    trayInstance.setImage(icon);
  }
}

let activeAppliedAppIcon = '';

function applyWindowTaskbarIcon(win: BrowserWindow | null, iconName: string) {
  if (!win || win.isDestroyed()) return;
  const effectiveName = !iconName || iconName === 'default' || iconName === 'icon' ? 'orbita1' : iconName;
  const icoPath = getValidIcoPath(effectiveName);
  const absIcoPath = icoPath ? path.resolve(icoPath) : '';
  const icon = loadNativeAppIcon(effectiveName);

  if (process.platform === 'win32') {
    if (nativeModule?.rustSetWindowIcon && absIcoPath) {
      try {
        nativeModule.rustSetWindowIcon(win.getNativeWindowHandle(), absIcoPath);
      } catch {}
    }
    if (icon && !icon.isEmpty()) {
      win.setIcon(icon);
    }
    try {
      const targetAppId = effectiveName === 'orbita1' ? 'com.saizzi.orbit' : `com.saizzi.orbit.${effectiveName}`;
      const relaunchCommand = app.isPackaged
        ? `"${process.execPath}"`
        : `"${process.execPath}" "${path.resolve(__dirname, '..')}"`;
      win.setAppDetails({
        appId: targetAppId,
        appIconPath: absIcoPath || undefined,
        appIconIndex: 0,
        relaunchCommand,
        relaunchDisplayName: 'orBIT',
      });
    } catch {}
  } else if (icon && !icon.isEmpty()) {
    win.setIcon(icon);
  }
}

ipcMain.on('orbita:set-app-icon', (_event, iconName: string) => {
  if (!iconName) return;
  const effectiveName = iconName === 'default' ? 'orbita1' : iconName;
  if (activeAppliedAppIcon === effectiveName && mainWindow && !mainWindow.isDestroyed()) {
    return;
  }
  activeAppliedAppIcon = effectiveName;
  currentAppIconName = effectiveName;
  currentNotifIconName = effectiveName;
  saveWindowSettings();

  if (mainWindow && !mainWindow.isDestroyed()) {
    applyWindowTaskbarIcon(mainWindow, effectiveName);
  }
  if (callWindow && !callWindow.isDestroyed()) {
    applyWindowTaskbarIcon(callWindow, effectiveName);
  }
});

ipcMain.on('orbita:set-notification-icon', (_event, iconName: string) => {
  const effectiveName = iconName === 'default' ? 'orbita1' : iconName;
  currentNotifIconName = effectiveName;
});

ipcMain.handle('orbita:get-current-icons', () => ({
  appIcon: currentAppIconName || 'icon',
  notificationIcon: currentNotifIconName || 'icon',
}));

ipcMain.handle('orbita:set-show-in-system-tray', (_event, show: boolean) => {
  showInTraySetting = !!show;
  saveWindowSettings();
  if (showInTraySetting) setupTray();
  else destroyTray();
  return showInTraySetting;
});

ipcMain.handle('orbita:get-show-in-system-tray', () => {
  loadWindowSettings();
  return showInTraySetting;
});

ipcMain.handle('orbita:set-auto-launch', (_event, enable: boolean) => {
  if (typeof app.setLoginItemSettings === 'function' && process.platform === 'win32') {
    app.setLoginItemSettings({
      openAtLogin: !!enable,
      path: app.getPath('exe'),
    });
  }
  return !!enable;
});

ipcMain.handle('orbita:get-auto-launch-state', () => {
  if (typeof app.getLoginItemSettings === 'function' && process.platform === 'win32') {
    return !!app.getLoginItemSettings().openAtLogin;
  }
  return false;
});

const WINDOW_SETTINGS_FILE = path.join(app.getPath('userData'), 'orbita_window_settings.json');

function loadWindowSettings() {
  try {
    if (fs.existsSync(WINDOW_SETTINGS_FILE)) {
      const data = JSON.parse(fs.readFileSync(WINDOW_SETTINGS_FILE, 'utf8'));
      if (data && typeof data === 'object') {
        if (typeof data.screenProtection === 'boolean') screenProtectionSetting = data.screenProtection;
        if (typeof data.ghostMode === 'boolean') ghostModeSetting = data.ghostMode;
        if (typeof data.hideMenuBar === 'boolean') hideMenuBarSetting = data.hideMenuBar;
        if (typeof data.showInTray === 'boolean') showInTraySetting = data.showInTray;
        if (typeof data.f11FullscreenEnabled === 'boolean') f11FullscreenEnabledSetting = data.f11FullscreenEnabled;
        if (typeof data.maskDataOnScreenshot === 'boolean') maskDataOnScreenshotSetting = data.maskDataOnScreenshot;
        if (typeof data.fontFamily === 'string' && data.fontFamily) currentFontFamily = data.fontFamily;
        if (data.themeVars && typeof data.themeVars === 'object') currentThemeVars = data.themeVars;
        if (typeof data.themeId === 'string') currentThemeId = data.themeId;
        if (typeof data.language === 'string') currentLanguage = data.language;
        if (typeof data.appIcon === 'string') {
          currentAppIconName = data.appIcon;
        }
      }
    }
  } catch {}
}

function saveWindowSettings() {
  try {
    const data = {
      screenProtection: screenProtectionSetting,
      ghostMode: ghostModeSetting,
      hideMenuBar: hideMenuBarSetting,
      showInTray: showInTraySetting,
      f11FullscreenEnabled: f11FullscreenEnabledSetting,
      maskDataOnScreenshot: maskDataOnScreenshotSetting,
      fontFamily: currentFontFamily,
      themeVars: currentThemeVars,
      themeId: currentThemeId,
      language: currentLanguage,
      appIcon: currentAppIconName,
    };
    fs.writeFileSync(WINDOW_SETTINGS_FILE, JSON.stringify(data), 'utf8');
  } catch {}
}

let screenProtectionSetting = false;
let ghostModeSetting = false;
let f11FullscreenEnabledSetting = false;
let maskDataOnScreenshotSetting = false;
let isCapturingScreenshot = false;
let lastScreenshotTriggerAt = 0;

async function captureAppScreenshotToClipboard() {
  const now = Date.now();
  if (isCapturingScreenshot || now - lastScreenshotTriggerAt < 350) return false;
  if (!mainWindow || mainWindow.isDestroyed()) return false;
  isCapturingScreenshot = true;
  lastScreenshotTriggerAt = now;
  try {
    if (maskDataOnScreenshotSetting) {
      await new Promise<void>((resolve) => {
        let settled = false;
        const done = () => {
          if (settled) return;
          settled = true;
          clearTimeout(timer);
          ipcMain.removeListener('orbita:screenshot-mask-ready', done);
          resolve();
        };
        const timer = setTimeout(done, 180);
        ipcMain.once('orbita:screenshot-mask-ready', done);
        mainWindow?.webContents.send('orbita:screenshot-mask', true);
      });
    }
    const image = await mainWindow.webContents.capturePage();
    if (!image.isEmpty()) {
      clipboard.writeImage(image);
    }
    return true;
  } catch (err) {
    console.error('[Screenshot] Capture failed:', err);
    return false;
  } finally {
    if (mainWindow && !mainWindow.isDestroyed()) {
      if (maskDataOnScreenshotSetting) {
        mainWindow.webContents.send('orbita:screenshot-mask', false);
      }
      mainWindow.webContents.send('orbita:screenshot-captured', { masked: maskDataOnScreenshotSetting });
    }
    isCapturingScreenshot = false;
  }
}

ipcMain.handle('orbita:set-f11-fullscreen-enabled', (_event, enabled: boolean) => {
  f11FullscreenEnabledSetting = !!enabled;
  saveWindowSettings();
  return f11FullscreenEnabledSetting;
});

ipcMain.handle('orbita:set-mask-data-on-screenshot', (_event, enabled: boolean) => {
  maskDataOnScreenshotSetting = !!enabled;
  saveWindowSettings();
  return maskDataOnScreenshotSetting;
});

ipcMain.handle('orbita:capture-screenshot', () => {
  return captureAppScreenshotToClipboard();
});

ipcMain.handle('orbita:set-screen-protection', (_event, enabled: boolean) => {
  const nextVal = !!enabled;
  if (screenProtectionSetting === nextVal) return screenProtectionSetting;
  screenProtectionSetting = nextVal;
  saveWindowSettings();
  if (mainWindow && !mainWindow.isDestroyed()) {
    mainWindow.setContentProtection(screenProtectionSetting);
    mainWindow.webContents.send('orbita:screen-protection-changed', screenProtectionSetting);
  }
  if (callWindow && !callWindow.isDestroyed()) {
    callWindow.setContentProtection(screenProtectionSetting);
  }
  if (mediaWindow && !mediaWindow.isDestroyed()) {
    mediaWindow.setContentProtection(screenProtectionSetting);
  }
  return screenProtectionSetting;
});

ipcMain.handle('orbita:get-screen-protection', () => {
  loadWindowSettings();
  return screenProtectionSetting;
});

ipcMain.handle('orbita:set-ghost-mode', (_event, enabled: boolean) => {
  const nextVal = !!enabled;
  if (ghostModeSetting === nextVal) return ghostModeSetting;
  ghostModeSetting = nextVal;
  saveWindowSettings();
  if (mainWindow && !mainWindow.isDestroyed()) {
    mainWindow.webContents.send('orbita:ghost-mode-changed', ghostModeSetting);
  }
  return ghostModeSetting;
});

ipcMain.handle('orbita:get-ghost-mode', () => {
  loadWindowSettings();
  return ghostModeSetting;
});

let hideMenuBarSetting = false;

ipcMain.handle('orbita:set-hide-menu-bar', (_event, hide: boolean) => {
  hideMenuBarSetting = !!hide;
  saveWindowSettings();
  if (mainWindow && !mainWindow.isDestroyed()) {
    mainWindow.setAutoHideMenuBar(hideMenuBarSetting);
    mainWindow.setMenuBarVisibility(!hideMenuBarSetting);
  }
  return hideMenuBarSetting;
});

ipcMain.handle('orbita:get-hide-menu-bar', () => {
  loadWindowSettings();
  return hideMenuBarSetting;
});

ipcMain.on('orbita:tray-menu-action', (_event, action: string) => {
  if (action === 'open') {
    showMainWindow();
  } else if (action === 'quit') {
    isQuitting = true;
    flushKvWritesSync();
    app.quit();
  }
});

ipcMain.handle('orbita:is-window-visible', () => !!(mainWindow && !mainWindow.isDestroyed() && mainWindow.isVisible()));

ipcMain.handle('orbita:show-window', () => {
  if (mainWindow && !mainWindow.isDestroyed()) {
    if (mainWindow.isMinimized()) mainWindow.restore();
    if (!mainWindow.isVisible()) mainWindow.show();
    mainWindow.show();
    mainWindow.focus();
    mainWindow.moveTop();
    mainWindow.setAlwaysOnTop(true);
    mainWindow.setAlwaysOnTop(false);
  }
});

ipcMain.handle('orbita:hide-window', () => {
  if (mainWindow && !mainWindow.isDestroyed()) {
    mainWindow.hide();
  }
});

let callWindow: BrowserWindow | null = null;
let currentCallStateCache: any = null;
const CALL_BOUNDS_FILE = path.join(app.getPath('userData'), 'call_window_bounds.json');

function getSavedCallWindowBounds(): { width: number; height: number; x?: number; y?: number } {
  try {
    if (fs.existsSync(CALL_BOUNDS_FILE)) {
      const data = JSON.parse(fs.readFileSync(CALL_BOUNDS_FILE, 'utf8'));
      if (data && typeof data.width === 'number' && typeof data.height === 'number') {
        const display = screen.getPrimaryDisplay();
        const { width: screenW, height: screenH } = display.workAreaSize;
        const width = Math.max(340, Math.min(data.width, screenW));
        const height = Math.max(480, Math.min(data.height, screenH));
        const x = typeof data.x === 'number' ? data.x : undefined;
        const y = typeof data.y === 'number' ? data.y : undefined;
        return { width, height, x, y };
      }
    }
  } catch { }
  return { width: 440, height: 640 };
}

let callBoundsSaveTimeout: NodeJS.Timeout | null = null;
function saveCallWindowBounds(win: BrowserWindow) {
  if (callBoundsSaveTimeout) clearTimeout(callBoundsSaveTimeout);
  callBoundsSaveTimeout = setTimeout(() => {
    try {
      if (!win || win.isDestroyed() || win.isMaximized() || win.isMinimized() || win.isFullScreen()) return;
      const bounds = win.getBounds();
      fs.promises.writeFile(CALL_BOUNDS_FILE, JSON.stringify(bounds), 'utf8').catch(() => {});
    } catch { }
  }, 400);
}

function buildCallUrlQuery(payload?: any): string {
  const params = new URLSearchParams();
  params.set('view', 'call');
  if (payload) {
    const otherName = payload.activeCall?.otherName || payload.incomingCall?.otherName || payload.incomingCall?.from || payload.activeCall?.chatId;
    if (otherName) params.set('name', otherName);
    const otherAvatar = payload.activeCall?.otherAvatar || payload.incomingCall?.otherAvatar;
    if (otherAvatar) params.set('avatar', otherAvatar);
    if (payload.callState) params.set('state', payload.callState);
    if (payload.activeCall?.direction) params.set('direction', payload.activeCall.direction);
    if (payload.activeCall?.callType) params.set('type', payload.activeCall.callType);
    if (payload.activeCall?.chatId) params.set('chatId', payload.activeCall.chatId);
    const chatType = payload.activeCall?.chatType || (payload.activeCall?.roomName?.startsWith('group-call-') ? 'group' : 'private');
    if (chatType) params.set('chatType', chatType);
    if (payload.activeCall?.roomName) params.set('roomName', payload.activeCall.roomName);
    const secret = payload.activeCall?.verificationSecret;
    if (secret) params.set('secret', secret);
    const salt = payload.activeCall?.verificationSalt || payload.incomingCall?.verificationSalt;
    if (salt) params.set('salt', salt);
    const emojis = payload.activeCall?.verificationEmojis;
    if (Array.isArray(emojis) && emojis.length === 4) {
      params.set('emojis', emojis.join(','));
    }
    if (payload.incomingCall) {
      if (payload.incomingCall.chatId && !params.has('chatId')) params.set('chatId', payload.incomingCall.chatId);
      if (payload.incomingCall.roomName && !params.has('roomName')) params.set('roomName', payload.incomingCall.roomName);
      if (payload.incomingCall.callType && !params.has('type')) params.set('type', payload.incomingCall.callType);
      if (!params.has('direction')) params.set('direction', 'incoming');
    }
    if (payload.myNickname) params.set('myNickname', payload.myNickname);
  }
  if (currentFontFamily) params.set('font', currentFontFamily);
  if (currentLanguage) params.set('lang', currentLanguage);
  return params.toString();
}

function initOrGetCallWindow(initialPayload?: any): BrowserWindow {
  if (initialPayload) {
    currentCallStateCache = initialPayload;
  }

  if (callWindow && !callWindow.isDestroyed()) {
    return callWindow;
  }

  const icon = loadNativeAppIcon();
  const bounds = getSavedCallWindowBounds();

  callWindow = new BrowserWindow({
    width: bounds.width,
    height: bounds.height,
    x: bounds.x,
    y: bounds.y,
    minWidth: 340,
    minHeight: 480,
    resizable: true,
    frame: false,
    titleBarStyle: 'hidden',
    backgroundColor: '#14111d',
    alwaysOnTop: false,
    webPreferences: {
      nodeIntegration: false,
      contextIsolation: true,
      sandbox: false,
      preload: path.join(__dirname, 'preload.cjs'),
      backgroundThrottling: false,
      devTools: !app.isPackaged,
    },
    title: 'orBIT Call',
    show: false,
    icon: icon && !icon.isEmpty() ? icon : undefined,
  });

  Menu.setApplicationMenu(null);
  callWindow.webContents.setWebRTCIPHandlingPolicy(currentWebRtcPolicy);
  if (screenProtectionSetting) {
    callWindow.setContentProtection(true);
  }

  callWindow.on('close', () => {
    currentCallStateCache = null;
    if (mainWindow && !mainWindow.isDestroyed()) {
      mainWindow.webContents.send('orbita:call-action', { type: 'endCall', payload: { remainingRemotes: 0 } });
    }
  });

  callWindow.on('resize', () => {
    if (callWindow && !callWindow.isDestroyed()) {
      saveCallWindowBounds(callWindow);
      callWindow.webContents.send('window:state-changed', callWindow.isMaximized());
    }
  });

  callWindow.on('move', () => {
    if (callWindow && !callWindow.isDestroyed()) {
      saveCallWindowBounds(callWindow);
    }
  });

  callWindow.on('maximize', () => {
    if (callWindow && !callWindow.isDestroyed()) {
      callWindow.webContents.send('window:state-changed', true);
    }
  });

  callWindow.on('unmaximize', () => {
    if (callWindow && !callWindow.isDestroyed()) {
      callWindow.webContents.send('window:state-changed', false);
    }
  });

  callWindow.on('minimize', () => {
    if (callWindow && !callWindow.isDestroyed()) {
      callWindow.webContents.send('orbita:call-visibility-changed', false);
    }
  });

  callWindow.on('restore', () => {
    if (callWindow && !callWindow.isDestroyed()) {
      callWindow.webContents.send('orbita:call-visibility-changed', true);
    }
  });

  callWindow.on('hide', () => {
    if (callWindow && !callWindow.isDestroyed()) {
      callWindow.webContents.send('orbita:call-visibility-changed', false);
    }
  });

  callWindow.on('show', () => {
    if (callWindow && !callWindow.isDestroyed()) {
      callWindow.webContents.send('orbita:call-visibility-changed', true);
    }
  });

  callWindow.on('closed', () => {
    callWindow = null;
    currentCallStateCache = null;
    trimAppMemory();
  });

  const queryStr = buildCallUrlQuery(initialPayload || currentCallStateCache);

  callWindow.webContents.on('will-navigate', (event, url) => {
    const currentUrl = callWindow?.webContents.getURL() || '';
    if (url !== currentUrl && !url.startsWith('http://127.0.0.1:5173') && !url.startsWith('file://')) {
      event.preventDefault();
      if (url.startsWith('http://') || url.startsWith('https://')) {
        shell.openExternal(url);
      }
    }
  });

  callWindow.webContents.setWindowOpenHandler(({ url }) => {
    if (url.startsWith('http://') || url.startsWith('https://')) {
      shell.openExternal(url);
    }
    return { action: 'deny' };
  });

  if (isPackaged) {
    callWindow.loadFile(path.join(__dirname, '../dist/call.html'), { search: queryStr });
  } else {
    callWindow.loadURL(`http://127.0.0.1:5173/call.html?${queryStr}`);
  }

  return callWindow;
}

function createOrShowCallWindow(initialPayload?: any): BrowserWindow {
  if (initialPayload) {
    currentCallStateCache = initialPayload;
  }

  const win = initOrGetCallWindow(initialPayload);

  if (currentCallStateCache && !win.isDestroyed()) {
    win.webContents.send('orbita:call-state', currentCallStateCache);
  }

  if (win.isMinimized()) win.restore();
  if (!win.isVisible()) {
    win.show();
  }
  win.focus();

  if (currentCallStateCache && !win.isDestroyed() && win.webContents.isLoading()) {
    win.webContents.once('did-finish-load', () => {
      if (currentCallStateCache && !win.isDestroyed()) {
        win.webContents.send('orbita:call-state', currentCallStateCache);
      }
    });
  }

  return win;
}

ipcMain.handle('orbita:open-call-window', (_event, payload?: any) => {
  createOrShowCallWindow(payload);
  return { success: true };
});

ipcMain.handle('orbita:close-call-window', () => {
  if (callWindow && !callWindow.isDestroyed()) {
    currentCallStateCache = null;
    callWindow.destroy();
    callWindow = null;
  }
  trimAppMemory();
  return { success: true };
});

ipcMain.on('orbita:send-call-state', (_event, state: any) => {
  currentCallStateCache = state;
  if (callWindow && !callWindow.isDestroyed()) {
    callWindow.webContents.send('orbita:call-state', state);
  }
});

ipcMain.handle('orbita:get-call-state', () => {
  return currentCallStateCache;
});

ipcMain.on('orbita:send-call-action', (event, action: any) => {
  if (mainWindow && !mainWindow.isDestroyed() && event.sender !== mainWindow.webContents) {
    mainWindow.webContents.send('orbita:call-action', action);
  }
  if (callWindow && !callWindow.isDestroyed() && event.sender !== callWindow.webContents) {
    callWindow.webContents.send('orbita:call-action', action);
  }
});

let currentMediaPayloadCache: any = null;
const MEDIA_BOUNDS_FILE = path.join(app.getPath('userData'), 'media_window_bounds.json');
let lastMediaNormalBounds: { width: number; height: number; x?: number; y?: number } | null = null;

function getSavedMediaWindowState(): { width: number; height: number; x?: number; y?: number; isMaximized: boolean } {
  try {
    if (fs.existsSync(MEDIA_BOUNDS_FILE)) {
      const data = JSON.parse(fs.readFileSync(MEDIA_BOUNDS_FILE, 'utf8'));
      if (data && typeof data === 'object') {
        const isMaximized = data.isMaximized === undefined ? false : Boolean(data.isMaximized);
        const display = mainWindow && !mainWindow.isDestroyed()
          ? screen.getDisplayMatching(mainWindow.getBounds())
          : screen.getPrimaryDisplay();
        const { width: screenW, height: screenH } = display.workAreaSize;
        const width = typeof data.width === 'number' ? Math.max(480, Math.min(data.width, screenW)) : Math.round(screenW * 0.85);
        const height = typeof data.height === 'number' ? Math.max(360, Math.min(data.height, screenH)) : Math.round(screenH * 0.85);
        const x = typeof data.x === 'number' && data.x > -1000 && data.x < display.bounds.x + display.bounds.width - 50 ? data.x : undefined;
        const y = typeof data.y === 'number' && data.y > -1000 && data.y < display.bounds.y + display.bounds.height - 50 ? data.y : undefined;
        return { width, height, x, y, isMaximized };
      }
    }
  } catch { }
  return { width: 1200, height: 800, isMaximized: true };
}

let mediaBoundsSaveTimeout: NodeJS.Timeout | null = null;
function saveMediaWindowState(win: BrowserWindow, sync = false) {
  if (!win || win.isDestroyed()) return;
  try {
    const isMax = win.isMaximized();
    if (!isMax && !win.isMinimized() && !win.isFullScreen()) {
      const b = win.getBounds();
      if (b.width > 200 && b.height > 200 && b.x > -10000 && b.y > -10000) {
        lastMediaNormalBounds = { width: b.width, height: b.height, x: b.x, y: b.y };
      }
    }
    const stateToSave = {
      ...(lastMediaNormalBounds || {}),
      isMaximized: isMax,
    };
    if (sync) {
      if (mediaBoundsSaveTimeout) clearTimeout(mediaBoundsSaveTimeout);
      fs.writeFileSync(MEDIA_BOUNDS_FILE, JSON.stringify(stateToSave), 'utf8');
    } else {
      if (mediaBoundsSaveTimeout) clearTimeout(mediaBoundsSaveTimeout);
      mediaBoundsSaveTimeout = setTimeout(() => {
        try {
          fs.promises.writeFile(MEDIA_BOUNDS_FILE, JSON.stringify(stateToSave), 'utf8').catch(() => {});
        } catch { }
      }, 200);
    }
  } catch { }
}

function initOrGetMediaWindow(initialPayload?: any): BrowserWindow {
  if (initialPayload) {
    currentMediaPayloadCache = initialPayload;
  }

  if (mediaWindow && !mediaWindow.isDestroyed()) {
    return mediaWindow;
  }

  const icon = loadNativeAppIcon();
  const state = getSavedMediaWindowState();
  if (state.width && state.height) {
    lastMediaNormalBounds = { width: state.width, height: state.height, x: state.x, y: state.y };
  }
  const display = mainWindow && !mainWindow.isDestroyed()
    ? screen.getDisplayMatching(mainWindow.getBounds())
    : screen.getPrimaryDisplay();
  const x = state.x ?? Math.round(display.workArea.x + (display.workArea.width - state.width) / 2);
  const y = state.y ?? Math.round(display.workArea.y + (display.workArea.height - state.height) / 2);

  mediaWindow = new BrowserWindow({
    x,
    y,
    width: state.width,
    height: state.height,
    minWidth: 480,
    minHeight: 360,
    resizable: true,
    frame: false,
    backgroundColor: '#121418',
    hasShadow: true,
    titleBarStyle: 'hidden',
    autoHideMenuBar: true,
    alwaysOnTop: false,
    webPreferences: {
      nodeIntegration: false,
      contextIsolation: true,
      sandbox: false,
      preload: path.join(__dirname, 'preload.cjs'),
      backgroundThrottling: false,
      devTools: !app.isPackaged,
    },
    title: currentLanguage === 'ru' ? 'Медиаплеер' : 'Media Player',
    show: false,
    icon: loadNativeAppIcon(currentAppIconName) || (icon && !icon.isEmpty() ? icon : undefined),
  });

  if (process.platform === 'win32') {
    const icoPath = getValidIcoPath(currentAppIconName);
    if (icoPath) {
      if (nativeModule?.rustSetWindowIcon) {
        try {
          nativeModule.rustSetWindowIcon(mediaWindow.getNativeWindowHandle(), icoPath);
        } catch {}
      }
      try {
        mediaWindow.setAppDetails({
          appId: 'com.saizzi.orbit',
          appIconPath: icoPath,
          appIconIndex: 0,
        });
      } catch {}
    }
  }

  if (nativeModule?.rustDisableWindowTransitions) {
    try {
      nativeModule.rustDisableWindowTransitions(mediaWindow.getNativeWindowHandle());
    } catch {}
  }

  Menu.setApplicationMenu(null);
  mediaWindow.webContents.setWebRTCIPHandlingPolicy(currentWebRtcPolicy);
  if (screenProtectionSetting) {
    mediaWindow.setContentProtection(true);
  }

  mediaWindow.webContents.on('console-message', (_event, level, message, line, sourceId) => {
    appendDebugLog(`[MediaWindow:${level}] ${message} (${sourceId}:${line})`);
  });

  mediaWindow.webContents.on('before-input-event', (event, input) => {
    if (input.type === 'keyDown') {
      if (input.key === 'F11' && f11FullscreenEnabledSetting) {
        event.preventDefault();
        if (mediaWindow && !mediaWindow.isDestroyed()) {
          mediaWindow.setFullScreen(!mediaWindow.isFullScreen());
        }
        return;
      }
      if (input.key === 'F12' || (input.control && input.shift && input.key.toLowerCase() === 'i')) {
        event.preventDefault();
        if (!app.isPackaged) {
          mediaWindow?.webContents.toggleDevTools();
        }
      }
    }
  });

  mediaWindow.on('close', (e) => {
    if (!isQuitting) {
      e.preventDefault();
      saveMediaWindowState(mediaWindow, true);
      currentMediaPayloadCache = null;
      try {
        mediaWindow.webContents.send('orbita:media-payload', null);
      } catch {}
      mediaWindow.hide();
    } else {
      if (mediaWindow && !mediaWindow.isDestroyed()) {
        saveMediaWindowState(mediaWindow, true);
      }
      currentMediaPayloadCache = null;
      mediaWindow = null;
    }
  });

  mediaWindow.on('resize', () => {
    if (mediaWindow && !mediaWindow.isDestroyed()) {
      saveMediaWindowState(mediaWindow);
      mediaWindow.webContents.send('window:state-changed', mediaWindow.isMaximized());
    }
  });

  mediaWindow.on('move', () => {
    if (mediaWindow && !mediaWindow.isDestroyed()) {
      saveMediaWindowState(mediaWindow);
    }
  });

  mediaWindow.on('maximize', () => {
    if (mediaWindow && !mediaWindow.isDestroyed()) {
      saveMediaWindowState(mediaWindow);
      mediaWindow.webContents.send('window:state-changed', true);
    }
  });

  mediaWindow.on('unmaximize', () => {
    if (mediaWindow && !mediaWindow.isDestroyed()) {
      saveMediaWindowState(mediaWindow);
      mediaWindow.webContents.send('window:state-changed', false);
    }
  });

  mediaWindow.on('closed', () => {
    mediaWindow = null;
    currentMediaPayloadCache = null;
    trimAppMemory();
  });

  const isMaxParam = state.isMaximized ? '1' : '0';

  mediaWindow.webContents.on('will-navigate', (event, url) => {
    const currentUrl = mediaWindow?.webContents.getURL() || '';
    if (url !== currentUrl && !url.startsWith('http://127.0.0.1:5173') && !url.startsWith('file://')) {
      event.preventDefault();
      if (url.startsWith('http://') || url.startsWith('https://')) {
        shell.openExternal(url);
      }
    }
  });

  mediaWindow.webContents.setWindowOpenHandler(({ url }) => {
    if (url.startsWith('http://') || url.startsWith('https://')) {
      shell.openExternal(url);
    }
    return { action: 'deny' };
  });

  if (isPackaged) {
    mediaWindow.loadFile(path.join(__dirname, '../dist/media.html'), { query: { maximized: isMaxParam, lang: currentLanguage } });
  } else {
    mediaWindow.loadURL(`http://127.0.0.1:5173/media.html?maximized=${isMaxParam}&lang=${currentLanguage}`);
  }

  return mediaWindow;
}

let mediaWindowReadyTimeout: ReturnType<typeof setTimeout> | null = null;

function showMediaWindowNow() {
  if (mediaWindowReadyTimeout) {
    clearTimeout(mediaWindowReadyTimeout);
    mediaWindowReadyTimeout = null;
  }
  if (mediaWindow && !mediaWindow.isDestroyed()) {
    if (mediaWindow.isMinimized()) mediaWindow.restore();
    if (!mediaWindow.isVisible()) mediaWindow.show();
    mediaWindow.focus();
  }
}

function createOrShowMediaWindow(initialPayload?: any): BrowserWindow {
  if (initialPayload) {
    currentMediaPayloadCache = initialPayload;
  }

  const isExisting = Boolean(mediaWindow && !mediaWindow.isDestroyed());
  const win = initOrGetMediaWindow(initialPayload);
  const state = getSavedMediaWindowState();

  if (nativeModule?.rustDisableWindowTransitions) {
    try {
      nativeModule.rustDisableWindowTransitions(win.getNativeWindowHandle());
    } catch {}
  }

  if (state.isMaximized) {
    if (!win.isMaximized()) {
      win.maximize();
    }
  } else {
    if (win.isMaximized()) {
      win.unmaximize();
    }
    if (lastMediaNormalBounds && typeof lastMediaNormalBounds.width === 'number' && typeof lastMediaNormalBounds.height === 'number') {
      try {
        win.setBounds(lastMediaNormalBounds);
      } catch {}
    }
  }

  if (mediaWindowReadyTimeout) {
    clearTimeout(mediaWindowReadyTimeout);
    mediaWindowReadyTimeout = null;
  }

  if (isExisting && !win.webContents.isLoading()) {
    if (currentMediaPayloadCache && !win.isDestroyed()) {
      win.webContents.send('orbita:media-payload', currentMediaPayloadCache);
    }
    if (win.isVisible()) {
      win.focus();
    } else {
      mediaWindowReadyTimeout = setTimeout(showMediaWindowNow, 380);
    }
  } else {
    win.webContents.once('did-finish-load', () => {
      if (win && !win.isDestroyed()) {
        if (currentMediaPayloadCache) {
          win.webContents.send('orbita:media-payload', currentMediaPayloadCache);
        }
        if (!win.isVisible()) {
          mediaWindowReadyTimeout = setTimeout(showMediaWindowNow, 450);
        }
      }
    });
  }

  return win;
}

ipcMain.handle('orbita:open-media-window', (_event, payload?: any) => {
  createOrShowMediaWindow(payload);
  return { success: true };
});

ipcMain.handle('orbita:media-window-ready', () => {
  showMediaWindowNow();
  return { success: true };
});

ipcMain.handle('orbita:close-media-window', () => {
  if (mediaWindowReadyTimeout) {
    clearTimeout(mediaWindowReadyTimeout);
    mediaWindowReadyTimeout = null;
  }
  if (mediaWindow && !mediaWindow.isDestroyed()) {
    saveMediaWindowState(mediaWindow, true);
    currentMediaPayloadCache = null;
    try {
      mediaWindow.webContents.send('orbita:media-payload', null);
    } catch {}
    mediaWindow.hide();
  }
  return { success: true };
});

ipcMain.handle('orbita:get-media-payload', () => {
  return currentMediaPayloadCache;
});

ipcMain.on('orbita:send-media-action', (_event, action: any) => {
  if (mainWindow && !mainWindow.isDestroyed()) {
    mainWindow.webContents.send('orbita:media-action', action);
  }
});

ipcMain.handle('orbita:get-desktop-sources', async (_event, opts?: { types?: Array<'screen' | 'window'>; thumbnailWidth?: number; thumbnailHeight?: number; fetchWindowIcons?: boolean }) => {
  const sources = await desktopCapturer.getSources({
    types: opts?.types || ['screen', 'window'],
    thumbnailSize: {
      width: opts?.thumbnailWidth || 360,
      height: opts?.thumbnailHeight || 202,
    },
    fetchWindowIcons: opts?.fetchWindowIcons !== false,
  });

  return sources.map((s) => ({
    id: s.id,
    name: s.name,
    thumbnail: s.thumbnail.toDataURL(),
    appIcon: s.appIcon ? s.appIcon.toDataURL() : null,
    display_id: s.display_id,
  }));
});

ipcMain.handle('window:minimize', (event) => {
  const win = BrowserWindow.fromWebContents(event.sender) || mainWindow;
  if (win && !win.isDestroyed()) win.minimize();
});

ipcMain.handle('window:maximize', (event) => {
  const win = BrowserWindow.fromWebContents(event.sender) || mainWindow;
  if (win && !win.isDestroyed()) {
    if (win.isMaximized()) win.unmaximize();
    else win.maximize();
  }
});

ipcMain.handle('window:close', (event) => {
  const win = BrowserWindow.fromWebContents(event.sender) || mainWindow;
  if (win && !win.isDestroyed()) {
    if (callWindow && win === callWindow) {
      const state = currentCallStateCache?.callState;
      const isCallActive = state === 'ringing' || state === 'connecting' || state === 'connected' || !!currentCallStateCache?.incomingCall;
      if (isCallActive) {
        win.minimize();
      } else {
        if (mainWindow && !mainWindow.isDestroyed()) {
          mainWindow.webContents.send('orbita:call-action', { type: 'cancelCall' });
        }
        currentCallStateCache = null;
        callWindow.destroy();
        callWindow = null;
        trimAppMemory();
      }
    } else if (mediaWindow && win === mediaWindow) {
      saveMediaWindowState(mediaWindow, true);
      currentMediaPayloadCache = null;
      try {
        mediaWindow.webContents.send('orbita:media-payload', null);
      } catch {}
      mediaWindow.hide();
    } else if (win === mainWindow) {
      if (showInTraySetting) {
        mainWindow.hide();
      } else {
        flushKvWritesSync();
        app.quit();
      }
    } else {
      win.close();
    }
  }
});

ipcMain.handle('window:isMaximized', (event) => {
  const win = BrowserWindow.fromWebContents(event.sender) || mainWindow;
  if (!win || win.isDestroyed()) return false;
  if (mediaWindow && win === mediaWindow) {
    const display = screen.getDisplayMatching(win.getBounds());
    const bounds = win.getBounds();
    return win.isMaximized() || (bounds.width >= display.bounds.width && bounds.height >= display.bounds.height);
  }
  return win.isMaximized();
});

ipcMain.handle('window:isFullScreen', (event) => {
  const win = BrowserWindow.fromWebContents(event.sender) || mainWindow;
  return win && !win.isDestroyed() ? win.isFullScreen() : false;
});

ipcMain.handle('window:setFullScreen', (event, flag?: boolean) => {
  const win = BrowserWindow.fromWebContents(event.sender) || mainWindow;
  if (win && !win.isDestroyed()) {
    if (typeof flag === 'boolean') win.setFullScreen(flag);
    else win.setFullScreen(!win.isFullScreen());
  }
});

ipcMain.on('window:double-click', (event) => {
  const win = BrowserWindow.fromWebContents(event.sender) || mainWindow;
  if (win && !win.isDestroyed()) {
    if (win.isMaximized()) win.unmaximize();
    else win.maximize();
  }
});

ipcMain.on('window:set-title', (event, rawTitle: string) => {
  const win = BrowserWindow.fromWebContents(event.sender);
  if (win && !win.isDestroyed()) {
    const nextTitle = typeof rawTitle === 'string' && rawTitle.trim() ? rawTitle.trim() : 'orBIT';
    win.setTitle(nextTitle);
  }
});

ipcMain.handle('app:relaunch', () => {
  try {
    isQuitting = true;
    app.relaunch();
    app.exit(0);
    return { success: true };
  } catch (err) {
    if (mainWindow && !mainWindow.isDestroyed()) {
      mainWindow.reload();
    }
    return { success: false, error: String(err) };
  }
});

// -----------------------------------------------------------------------------
// 9. Sync Server
// -----------------------------------------------------------------------------
let syncServer: http.Server | null = null;
const syncPort = Number(SYNC_SERVER_PORT) || 49832;
let syncServerUrl = '';

function getLocalIp(): string {
  const nets = os.networkInterfaces();
  for (const name of Object.keys(nets)) {
    const list = nets[name];
    if (list) {
      for (const net of list) {
        if (net.family === 'IPv4' && !net.internal && net.address !== '127.0.0.1') {
          return net.address;
        }
      }
    }
  }
  return '127.0.0.1';
}

function startSyncServer(): Promise<{ url: string; port: number }> {
  return new Promise((resolve, reject) => {
    if (syncServer) stopSyncServer();
    const localIp = getLocalIp();

    syncServer = http.createServer((req, res) => {
      if (req.url === '/sync' || req.url === '/') {
        const page = `
<!DOCTYPE html>
<html lang="ru">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <title>ОРБИТА — Синхронизация</title>
  <style>
    * { margin: 0; padding: 0; box-sizing: border-box; }
    body {
      background: #0D0B14; color: #ffffff;
      font-family: -apple-system, 'Segoe UI', Roboto, sans-serif;
      display: flex; align-items: center; justify-content: center;
      min-height: 100vh; padding: 20px;
    }
    .card {
      background: #161224; border: 1px solid rgba(93,63,211,0.3);
      border-radius: 24px; padding: 48px 40px; max-width: 520px;
      width: 100%; text-align: center; box-shadow: 0 16px 64px rgba(0,0,0,0.6);
    }
    h1 {
      font-size: 28px; font-weight: 800; letter-spacing: 0.06em;
      background: linear-gradient(135deg, #5D3FD3, #7C5CF0);
      -webkit-background-clip: text; -webkit-text-fill-color: transparent;
      margin-bottom: 12px;
    }
    p { font-size: 16px; color: #b0a8c8; line-height: 1.6; margin-bottom: 8px; }
    .status-badge {
      display: inline-block; background: rgba(93,63,211,0.2); color: #a88cf0;
      font-size: 13px; font-weight: 600; padding: 6px 18px; border-radius: 999px;
      margin-top: 16px; border: 1px solid rgba(93,63,211,0.25);
    }
  </style>
</head>
<body>
  <div class="card">
    <h1>Функция в разработке</h1>
    <p>Пожалуйста, ожидайте и следите за новостями!</p>
    <div class="status-badge">● Сервер синхронизации активен</div>
  </div>
</body>
</html>`;
        res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' });
        res.end(page);
      } else {
        res.writeHead(404);
        res.end('Not Found');
      }
    });

    syncServer.listen(syncPort, '127.0.0.1', () => {
      syncServerUrl = `http://127.0.0.1:${syncPort}/sync`;
      resolve({ url: syncServerUrl, port: syncPort });
    });

    syncServer.on('error', (err) => {
      console.error('[Sync] Server error:', err);
      reject(err);
    });
  });
}

function stopSyncServer() {
  if (syncServer) {
    syncServer.close(() => console.log('[Sync] Server stopped'));
    syncServer = null;
    syncServerUrl = '';
  }
}

ipcMain.handle('sync:start-server', async () => await startSyncServer());
ipcMain.handle('sync:stop-server', () => {
  stopSyncServer();
  return { success: true };
});
ipcMain.handle('sync:get-url', () => syncServerUrl);
ipcMain.handle('sync:get-local-ip', () => getLocalIp());

ipcMain.handle('orbita:get-platform', () => process.platform);
ipcMain.handle('orbita:get-app-version', () => require('../package.json').version);
ipcMain.handle('orbita:get-os-info', () => {
  const platform = process.platform;
  const release = os.release();
  let prettyName: string = platform;

  if (platform === 'win32') {
    const parts = release.split('.');
    const major = parseInt(parts[0], 10);
    const minor = parseInt(parts[1], 10);
    const build = parseInt(parts[2], 10);
    if (major === 10 && minor === 0) {
      prettyName = build >= 22000 ? 'Windows 11' : 'Windows 10';
    } else if (major === 6 && minor === 3) prettyName = 'Windows 8.1';
    else if (major === 6 && minor === 2) prettyName = 'Windows 8';
    else if (major === 6 && minor === 1) prettyName = 'Windows 7';
    else prettyName = `Windows ${major}.${minor}`;
  } else if (platform === 'darwin') prettyName = 'macOS';
  else if (platform === 'linux') prettyName = 'Linux';

  return { platform, release, prettyName };
});

// -----------------------------------------------------------------------------
// 11. Main Window
// -----------------------------------------------------------------------------
function createSplashWindow() {
  const icon = loadNativeAppIcon();
  const icoPath = resolveIconFile('icon.ico');
  splashWindow = new BrowserWindow({
    width: 300,
    height: 350,
    title: 'orBIT',
    frame: false,
    transparent: true,
    resizable: false,
    maximizable: false,
    minimizable: false,
    center: true,
    alwaysOnTop: true,
    skipTaskbar: true,
    backgroundColor: '#00000000',
    hasShadow: true,
    show: false,
    webPreferences: {
      nodeIntegration: false,
      contextIsolation: true,
      preload: path.join(__dirname, 'preload.cjs'),
      devTools: false,
    },
    icon: icon && !icon.isEmpty() ? icon : undefined,
  });

  if (icon && !icon.isEmpty()) {
    splashWindow.setIcon(icon);
  }

  if (isPackaged) {
    splashWindow.loadFile(path.join(__dirname, '../dist/splash.html'));
  } else {
    splashWindow.loadURL('http://127.0.0.1:5173/splash.html');
  }

  splashWindow.on('close', () => {
    if (!mainWindow || !mainWindow.isVisible()) {
      app.quit();
    }
  });

  splashWindow.on('closed', () => {
    splashWindow = null;
  });

  splashWindow.once('ready-to-show', () => {
    if (splashWindow && !splashWindow.isDestroyed()) {
      splashWindow.center();
      splashWindow.show();
    }
  });
}

function updateSplashFont(fontName: string) {
  if (splashWindow && !splashWindow.isDestroyed()) {
    const fontCss = FONT_MAP[fontName] || FONT_MAP['system'];
    splashWindow.webContents
      .executeJavaScript(`if (typeof window !== 'undefined' && typeof window.setFont === 'function') { window.setFont(${JSON.stringify(fontCss)}); }`)
      .catch(() => {});
  }
}

function updateSplashTheme() {
  if (!splashWindow || splashWindow.isDestroyed()) return;
  const v = currentThemeVars || {};
  const payload = {
    bg: v['--settings-surface'] || v['--bg-primary'] || v['--bg-secondary'] || '#121212',
    border: v['--border-color'] || v['--settings-outline'] || 'rgba(255, 255, 255, 0.08)',
    accent: v['--accent-color'] || '#917bbd',
    accentLight: v['--accent-light'] || v['--accent-color'] || '#a894d1',
    accentDark: v['--accent-dark'] || v['--accent-color'] || '#755f9f',
    accentText: v['--accent-text'] || v['--accent-color'] || v['--text-main'] || '#917bbd',
    text: v['--text-main'] || '#ffffff',
    block: v['--accent-text'] || v['--text-main'] || '#ffffff',
    lang: currentLanguage || 'ru',
  };
  splashWindow.webContents
    .executeJavaScript(`if (typeof window !== 'undefined' && typeof window.setTheme === 'function') { window.setTheme(${JSON.stringify(payload)}); }`)
    .catch(() => {});
}

function updateSplashStatus(text: string) {
  if (splashWindow && !splashWindow.isDestroyed()) {
    splashWindow.webContents
      .executeJavaScript(`if (typeof window !== 'undefined' && typeof window.setStatus === 'function') { window.setStatus(${JSON.stringify(text)}); }`)
      .catch(() => {});
  }
}

function createMainWindow() {
  loadWindowSettings();
  mainWindow = new BrowserWindow({
    width: 1200,
    height: 800,
    minWidth: 360,
    minHeight: 600,
    frame: false,
    titleBarStyle: 'hidden',
    webPreferences: {
      nodeIntegration: false,
      contextIsolation: true,
      sandbox: false,
      preload: path.join(__dirname, 'preload.cjs'),
      backgroundThrottling: true,
      devTools: !app.isPackaged,
    },
    title: 'orBIT',
    backgroundColor: '#000000',
    autoHideMenuBar: true,
    show: false,
    icon: loadNativeAppIcon(currentAppIconName),
  });

  applyWindowTaskbarIcon(mainWindow, currentAppIconName);

  Menu.setApplicationMenu(null);
  mainWindow.webContents.setWebRTCIPHandlingPolicy(currentWebRtcPolicy);
  if (screenProtectionSetting) {
    mainWindow.setContentProtection(true);
  }
  mainWindow.setAutoHideMenuBar(hideMenuBarSetting);
  mainWindow.setMenuBarVisibility(!hideMenuBarSetting);

  mainWindow.webContents.on('console-message', (_event, level, message, line, sourceId) => {
    appendDebugLog(`[Renderer:${level}] ${message} (${sourceId}:${line})`);
  });

  mainWindow.webContents.on('render-process-gone', (_event, details) => {
    appendDebugLog(`[Renderer Crash] render-process-gone: ${JSON.stringify(details)}`);
    console.error('[Renderer Crash] render-process-gone:', details);
    if (details.reason !== 'clean-exit') {
      mainWindow?.webContents.reload();
    }
  });

  mainWindow.on('unresponsive', () => {
    appendDebugLog('[Renderer Unresponsive]');
    console.warn('[Renderer Unresponsive]');
  });

  mainWindow.once('ready-to-show', () => {
    if (!splashWindow || splashWindow.isDestroyed()) {
      mainWindow?.show();
      mainWindow?.webContents.send('window:state-changed', mainWindow.isMaximized());
    }
    trimAppMemory(true);
  });

  mainWindow.webContents.on('before-input-event', (event, input) => {
    if (input.type === 'keyDown') {
      if (input.key === 'F11' && f11FullscreenEnabledSetting) {
        event.preventDefault();
        if (mainWindow && !mainWindow.isDestroyed()) {
          mainWindow.setFullScreen(!mainWindow.isFullScreen());
        }
        return;
      }
      if (input.meta && input.alt && (input.code === 'KeyO' || input.key.toLowerCase() === 'o')) {
        event.preventDefault();
        captureAppScreenshotToClipboard();
        return;
      }
      if (input.key === 'F12' || (input.control && input.shift && input.key.toLowerCase() === 'i')) {
        event.preventDefault();
        if (!app.isPackaged) {
          mainWindow?.webContents.toggleDevTools();
        }
      }
    }
  });

  mainWindow.on('maximize', () => mainWindow?.webContents.send('window:state-changed', true));
  mainWindow.on('unmaximize', () => mainWindow?.webContents.send('window:state-changed', false));
  mainWindow.on('minimize', () => {
    if (mainWindow && !mainWindow.isDestroyed()) {
      mainWindow.webContents.send('orbita:app-visibility-changed', false);
    }
  });
  mainWindow.on('restore', () => {
    if (mainWindow && !mainWindow.isDestroyed()) {
      mainWindow.webContents.send('orbita:app-visibility-changed', true);
    }
  });
  mainWindow.on('hide', () => {
    if (mainWindow && !mainWindow.isDestroyed()) {
      mainWindow.webContents.send('orbita:app-visibility-changed', false);
    }
  });
  mainWindow.on('show', () => {
    if (mainWindow && !mainWindow.isDestroyed()) {
      mainWindow.webContents.send('orbita:app-visibility-changed', true);
    }
  });
  mainWindow.on('focus', () => {
    if (mainWindow && !mainWindow.isDestroyed()) {
      mainWindow.webContents.send('orbita:app-focus-changed', true);
    }
  });
  mainWindow.on('blur', () => {
    if (mainWindow && !mainWindow.isDestroyed()) {
      mainWindow.webContents.send('orbita:app-focus-changed', false);
    }
    setTimeout(() => {
      if (mainWindow && !mainWindow.isDestroyed() && !mainWindow.isFocused()) {
        trimAppMemory(true);
      }
    }, 2500);
  });

  initNotifManager(mainWindow);

  let lastNotifClickTime = 0;
  ipcMain.on('notif-window:clicked', (_event, data: any) => {
    const now = Date.now();
    if (now - lastNotifClickTime < 300) return;
    lastNotifClickTime = now;
    if (notifWindow && !notifWindow.isDestroyed()) {
      notifWindow.webContents.send('notif:clear-all');
      notifWindow.hide();
    }
    if (mainWindow && !mainWindow.isDestroyed()) {
      if (mainWindow.isMinimized()) {
        mainWindow.restore();
      }
      if (!mainWindow.isVisible()) {
        mainWindow.show();
      }
      mainWindow.show();
      mainWindow.setAlwaysOnTop(true);
      mainWindow.focus();
      mainWindow.setAlwaysOnTop(false);
      const targetChatId = typeof data === 'string' ? data : data?.chatId;
      if (targetChatId) {
        mainWindow.webContents.send('notification:open-chat', targetChatId);
      }
    }
  });

  mainWindow.webContents.on('will-navigate', (event, url) => {
    const currentUrl = mainWindow?.webContents.getURL() || '';
    if (url !== currentUrl && !url.startsWith('http://127.0.0.1:5173') && !url.startsWith('file://')) {
      event.preventDefault();
      if (url.startsWith('http://') || url.startsWith('https://')) {
        shell.openExternal(url);
      }
    }
  });

  mainWindow.webContents.setWindowOpenHandler(({ url }) => {
    if (url.startsWith('http://') || url.startsWith('https://')) {
      shell.openExternal(url);
    }
    return { action: 'deny' };
  });

  if (isPackaged) {
    mainWindow.loadFile(path.join(__dirname, '../dist/index.html'));
  } else {
    mainWindow.loadURL('http://127.0.0.1:5173');
  }

  mainWindow.webContents.once('did-finish-load', () => {
    setTimeout(() => {
      if (!mediaWindow || mediaWindow.isDestroyed()) {
        initOrGetMediaWindow();
      }
    }, 1500);
  });

  mainWindow.on('minimize', () => {
    try {
      mainWindow.webContents.setBackgroundThrottling(true);
    } catch { }
    try {
      session.defaultSession.clearCache().catch(() => {});
    } catch { }
    trimAppMemory(true);
  });

  mainWindow.on('restore', () => {
    try {
      mainWindow.webContents.setBackgroundThrottling(false);
    } catch { }
  });

  mainWindow.on('hide', () => {
    try {
      mainWindow.webContents.setBackgroundThrottling(true);
    } catch { }
    try {
      session.defaultSession.clearCache().catch(() => {});
    } catch { }
    trimAppMemory(true);
  });

  mainWindow.on('show', () => {
    try {
      mainWindow.webContents.setBackgroundThrottling(false);
    } catch { }
  });

  mainWindow.on('close', (e) => {
    flushKvWritesSync();
    if (!isQuitting && showInTraySetting && mainWindow && !mainWindow.isDestroyed()) {
      e.preventDefault();
      mainWindow.hide();
      if (callWindow && !callWindow.isDestroyed() && !currentCallStateCache) {
        callWindow.destroy();
        callWindow = null;
      }
      if (mediaWindow && !mediaWindow.isDestroyed()) {
        try {
          mediaWindow.destroy();
        } catch {}
        mediaWindow = null;
      }
      trimAppMemory();
    }
  });

  mainWindow.on('closed', () => {
    mainWindow = null;
  });
}

let autoDownloadEnabled = true;

function sendUpdaterStatus(payload: {
  status: 'checking' | 'available' | 'not-available' | 'downloading' | 'downloaded' | 'error' | 'dev-mode';
  version?: string;
  percent?: number;
  transferred?: number;
  total?: number;
  bytesPerSecond?: number;
  error?: string;
  releaseNotes?: string;
}) {
  if (mainWindow && !mainWindow.isDestroyed()) {
    mainWindow.webContents.send('orbita:updateStatus', payload);
  }
}

let latestGitHubRelease: {
  version: string;
  releaseNotes?: string;
  downloadUrl?: string;
  fileName?: string;
} | null = null;
let downloadedInstallerPath: string | null = null;
let isDownloadingUpdate = false;

function compareVersions(v1: string, v2: string): number {
  const p1 = v1.replace(/^v/, '').split('.').map((n) => parseInt(n, 10) || 0);
  const p2 = v2.replace(/^v/, '').split('.').map((n) => parseInt(n, 10) || 0);
  const maxLen = Math.max(p1.length, p2.length);
  for (let i = 0; i < maxLen; i++) {
    const a = p1[i] || 0;
    const b = p2[i] || 0;
    if (a > b) return 1;
    if (a < b) return -1;
  }
  return 0;
}

async function fetchLatestGitHubRelease(): Promise<{
  hasUpdate: boolean;
  version: string;
  releaseNotes?: string;
  downloadUrl?: string;
  fileName?: string;
}> {
  const currentVersion = app.getVersion();

  try {
    const res = await electronNet.fetch('https://api.github.com/repos/orbitachat/orbita-desktop/releases/latest', {
      headers: {
        'User-Agent': `orBIT/${currentVersion}`,
        'Accept': 'application/vnd.github.v3+json',
      },
      signal: AbortSignal.timeout(8000),
    });
    if (res.ok) {
      const data: any = await res.json();
      const remoteTag = (data?.tag_name || '').replace(/^v/, '');
      if (remoteTag) {
        const exeAsset = Array.isArray(data?.assets)
          ? data.assets.find((a: any) => typeof a?.name === 'string' && a.name.endsWith('.exe'))
          : null;

        latestGitHubRelease = {
          version: remoteTag,
          releaseNotes: typeof data?.body === 'string' ? data.body : undefined,
          downloadUrl: exeAsset?.browser_download_url || `https://github.com/orbitachat/orbita-desktop/releases/download/v${remoteTag}/setup_${remoteTag}.exe`,
          fileName: exeAsset?.name || `setup_${remoteTag}.exe`,
        };

        const hasUpdate = compareVersions(remoteTag, currentVersion) > 0;
        return {
          hasUpdate,
          version: remoteTag,
          releaseNotes: latestGitHubRelease.releaseNotes,
          downloadUrl: latestGitHubRelease.downloadUrl,
          fileName: latestGitHubRelease.fileName,
        };
      }
    }
  } catch {}

  try {
    const webRes = await electronNet.fetch('https://github.com/orbitachat/orbita-desktop/releases/latest', {
      headers: {
        'User-Agent': `orBIT/${currentVersion}`,
      },
      redirect: 'follow',
      signal: AbortSignal.timeout(10000),
    });
    const finalUrl = webRes.url || '';
    const match = finalUrl.match(/\/tag\/v?([0-9]+\.[0-9]+(?:\.[0-9]+)?)/);
    let remoteTag = match ? match[1] : null;
    if (!remoteTag && webRes.ok) {
      const html = await webRes.text();
      const htmlMatch = html.match(/\/releases\/tag\/v?([0-9]+\.[0-9]+(?:\.[0-9]+)?)/);
      remoteTag = htmlMatch ? htmlMatch[1] : null;
    }
    if (remoteTag) {
      latestGitHubRelease = {
        version: remoteTag,
        downloadUrl: `https://github.com/orbitachat/orbita-desktop/releases/download/v${remoteTag}/setup_${remoteTag}.exe`,
        fileName: `setup_${remoteTag}.exe`,
      };
      const hasUpdate = compareVersions(remoteTag, currentVersion) > 0;
      return {
        hasUpdate,
        version: remoteTag,
        downloadUrl: latestGitHubRelease.downloadUrl,
        fileName: latestGitHubRelease.fileName,
      };
    }
  } catch {}

  try {
    const rawRes = await electronNet.fetch('https://raw.githubusercontent.com/orbitachat/orbita-desktop/main/package.json', {
      headers: {
        'User-Agent': `orBIT/${currentVersion}`,
      },
      signal: AbortSignal.timeout(8000),
    });
    if (rawRes.ok) {
      const pkgData: any = await rawRes.json();
      const remoteTag = typeof pkgData?.version === 'string' ? pkgData.version.trim() : null;
      if (remoteTag) {
        latestGitHubRelease = {
          version: remoteTag,
          downloadUrl: `https://github.com/orbitachat/orbita-desktop/releases/download/v${remoteTag}/setup_${remoteTag}.exe`,
          fileName: `setup_${remoteTag}.exe`,
        };
        const hasUpdate = compareVersions(remoteTag, currentVersion) > 0;
        return {
          hasUpdate,
          version: remoteTag,
          downloadUrl: latestGitHubRelease.downloadUrl,
          fileName: latestGitHubRelease.fileName,
        };
      }
    }
  } catch {}

  throw new Error('Check updates failed');
}

async function downloadUpdateAsset(url: string, fileName: string): Promise<string> {
  if (!url || typeof url !== 'string' || !url.startsWith('https://github.com/orbitachat/orbita-desktop/releases/download/')) {
    throw new Error('Blocked: Untrusted update source URL');
  }
  const safeFileName = path.basename(fileName || 'orbita_update.exe');
  if (!safeFileName.toLowerCase().endsWith('.exe')) {
    throw new Error('Blocked: Invalid update package extension');
  }
  const targetDir = app.getPath('temp');
  const targetPath = path.join(targetDir, safeFileName);
  const response = await electronNet.fetch(url, {
    headers: {
      'User-Agent': `orBIT/${app.getVersion()}`,
    },
    redirect: 'follow',
  });
  if (!response.ok || !response.body) {
    throw new Error(`Download failed: ${response.status}`);
  }
  const contentLength = Number(response.headers.get('content-length') || '0');
  let receivedBytes = 0;
  let lastTime = Date.now();
  let lastBytes = 0;

  const fileStream = fs.createWriteStream(targetPath);
  const reader = response.body.getReader();

  while (true) {
    const { done, value } = await reader.read();
    if (done) break;
    if (value) {
      fileStream.write(Buffer.from(value));
      receivedBytes += value.length;
      const now = Date.now();
      const elapsed = (now - lastTime) / 1000;
      if (elapsed >= 0.5 || receivedBytes === contentLength) {
        const bytesPerSec = elapsed > 0 ? Math.round((receivedBytes - lastBytes) / elapsed) : 0;
        const percent = contentLength > 0 ? Math.round((receivedBytes / contentLength) * 100) : 0;
        sendUpdaterStatus({
          status: 'downloading',
          percent,
          transferred: receivedBytes,
          total: contentLength,
          bytesPerSecond: bytesPerSec,
        });
        lastTime = now;
        lastBytes = receivedBytes;
      }
    }
  }

  await new Promise<void>((resolve, reject) => {
    fileStream.end((err?: Error | null) => {
      if (err) reject(err);
      else resolve();
    });
  });

  return targetPath;
}

function setupAutoUpdater() {
  autoUpdater.autoDownload = false;
  autoUpdater.autoInstallOnAppQuit = true;

  const startManualDownload = async () => {
    if (isDownloadingUpdate) return;
    if (!latestGitHubRelease?.downloadUrl) {
      sendUpdaterStatus({ status: 'error', error: 'No download URL' });
      return;
    }
    isDownloadingUpdate = true;
    try {
      sendUpdaterStatus({ status: 'downloading', percent: 0 });
      const savedPath = await downloadUpdateAsset(
        latestGitHubRelease.downloadUrl,
        latestGitHubRelease.fileName || `setup_${latestGitHubRelease.version}.exe`
      );
      downloadedInstallerPath = savedPath;
      sendUpdaterStatus({
        status: 'downloaded',
        version: latestGitHubRelease.version,
      });
    } catch (err: any) {
      sendUpdaterStatus({ status: 'error', error: err?.message || String(err) });
    } finally {
      isDownloadingUpdate = false;
    }
  };

  ipcMain.handle('orbita:checkForUpdates', async () => {
    try {
      sendUpdaterStatus({ status: 'checking' });
      const releaseInfo = await fetchLatestGitHubRelease();
      if (releaseInfo.hasUpdate) {
        sendUpdaterStatus({
          status: 'available',
          version: releaseInfo.version,
          releaseNotes: releaseInfo.releaseNotes,
        });
        if (autoDownloadEnabled && app.isPackaged && releaseInfo.downloadUrl) {
          void startManualDownload();
        }
        return { status: 'available', version: releaseInfo.version };
      } else {
        sendUpdaterStatus({
          status: 'not-available',
          version: app.getVersion(),
        });
        return { status: 'not-available', currentVersion: app.getVersion() };
      }
    } catch (err: any) {
      sendUpdaterStatus({ status: 'error', error: err?.message || String(err) });
      return { status: 'error', error: err?.message || String(err) };
    }
  });

  ipcMain.handle('orbita:downloadUpdate', async () => {
    if (!app.isPackaged) {
      sendUpdaterStatus({ status: 'dev-mode' });
      return { status: 'dev-mode' };
    }
    await startManualDownload();
    return { status: 'ok' };
  });

  ipcMain.handle('orbita:quitAndInstallUpdate', () => {
    if (downloadedInstallerPath && fs.existsSync(downloadedInstallerPath)) {
      spawn(downloadedInstallerPath, [], { detached: true, stdio: 'ignore' }).unref();
      app.quit();
    } else {
      autoUpdater.quitAndInstall(false, true);
    }
  });

  ipcMain.handle('orbita:setAutoDownloadUpdates', (_event, enabled: boolean) => {
    autoDownloadEnabled = enabled;
    return true;
  });

  ipcMain.handle('orbita:getAppVersion', () => {
    return app.getVersion();
  });

  ipcMain.handle('orbita:getDownloadedUpdate', () => {
    if (downloadedInstallerPath && fs.existsSync(downloadedInstallerPath)) {
      return { downloaded: true, version: latestGitHubRelease?.version || null };
    }
    return { downloaded: false, version: null };
  });

  if (app.isPackaged) {
    setTimeout(() => {
      fetchLatestGitHubRelease()
        .then((info) => {
          if (info.hasUpdate) {
            sendUpdaterStatus({
              status: 'available',
              version: info.version,
              releaseNotes: info.releaseNotes,
            });
            if (autoDownloadEnabled && info.downloadUrl) {
              void startManualDownload();
            }
          }
        })
        .catch(() => {});
    }, 7000);
  }
}

let appIdentityRegistered = false;
function registerWindowsAppIdentity(): void {
  if (process.platform !== 'win32' || appIdentityRegistered) return;
  appIdentityRegistered = true;
  try {
    const targetIco = getValidIcoPath(currentAppIconName);
    const programsPath = path.join(app.getPath('appData'), 'Microsoft', 'Windows', 'Start Menu', 'Programs');
    const appId = 'com.saizzi.orbit';

    const shortcutDetails = {
      target: process.execPath,
      args: app.isPackaged ? '' : `"${path.resolve(__dirname, '..')}"`,
      description: 'orBIT',
      appUserModelId: appId,
      icon: targetIco,
      iconIndex: 0,
      cwd: app.isPackaged ? path.dirname(process.execPath) : path.resolve(__dirname, '..'),
    };

    const orbitLnk = path.join(programsPath, 'orBIT.lnk');
    if (!fs.existsSync(orbitLnk)) {
      shell.writeShortcutLink(orbitLnk, 'create', shortcutDetails);
    }

    const oldLinks = [
      path.join(programsPath, 'Orbita.lnk'),
      path.join(programsPath, 'Orbita Desktop.lnk'),
    ];
    for (const oldLink of oldLinks) {
      if (fs.existsSync(oldLink)) {
        try {
          fs.unlinkSync(oldLink);
        } catch {}
      }
    }
  } catch {}
}

app.whenReady().then(async () => {
  loadWindowSettings();
  activeAppliedAppIcon = currentAppIconName || 'orbita1';
  registerWindowsAppIdentity();
  if (!app.requestSingleInstanceLock()) {
    app.quit();
    return;
  }

  setInterval(() => {
    trimAppMemory(true);
  }, 20000);

  if (process.defaultApp) {
    if (process.argv.length >= 2) {
      app.setAsDefaultProtocolClient('orbita', process.execPath, [path.resolve(process.argv[1])]);
    }
  } else {
    app.setAsDefaultProtocolClient('orbita');
  }

  app.on('second-instance', (_event, commandLine) => {
    if (splashWindow && !splashWindow.isDestroyed()) {
      splashWindow.focus();
    }
    if (mainWindow) {
      if (mainWindow.isMinimized()) mainWindow.restore();
      if (!mainWindow.isVisible()) mainWindow.show();
      mainWindow.focus();

      const deepLink = commandLine.find((arg) => arg.startsWith('orbita://'));
      if (deepLink) {
        try {
          const parsed = new URL(deepLink);
          if (parsed.protocol === 'orbita:') {
            mainWindow.webContents.send('deep-link', deepLink);
          }
        } catch {}
      }
    }
  });

  app.on('open-url', (_event, url) => {
    if (mainWindow && url.startsWith('orbita://')) {
      mainWindow.webContents.send('deep-link', url);
    }
  });

  const isTrustedWebContents = (wc: Electron.WebContents | null) => {
    if (!wc) return false;
    const url = wc.getURL();
    if (!url) return true;
    if (
      url.startsWith('file://') ||
      url.startsWith('http://127.0.0.1:5173') ||
      url.startsWith('http://localhost:5173') ||
      url.startsWith('https://orbitad.vercel.app')
    ) {
      return true;
    }
    return false;
  };

  session.defaultSession.setPermissionRequestHandler((webContents, permission, callback) => {
    if (!isTrustedWebContents(webContents)) {
      return callback(false);
    }
    if (['media', 'notifications', 'fullscreen'].includes(permission)) {
      return callback(true);
    }
    callback(false);
  });
  session.defaultSession.setPermissionCheckHandler((webContents, permission) => {
    if (!isTrustedWebContents(webContents)) {
      return false;
    }
    if (['media', 'notifications', 'fullscreen'].includes(permission)) {
      return true;
    }
    return false;
  });

  if (app.configureHostResolver) {
    app.configureHostResolver({
      enableBuiltInResolver: true,
      secureDnsMode: 'automatic',
      secureDnsServers: [
        'https://dns.google/dns-query',
        'https://dns.adguard-dns.com/dns-query',
        'https://dns.yandex.ru/dns-query',
        'https://dns.quad9.net/dns-query',
        'https://cloudflare-dns.com/dns-query',
      ],
    });
  }

  try {
    getMasterKey();
  } catch (err) {
    console.error('[LocalKey] Master key initialization failed:', err);
  }
  registerOrbitaMediaProtocol();
  registerMediaIpcHandlers();
  registerDownloadsIpcHandlers();
  await initStorageDb();
  registerStorageIpcHandlers();

function resolveStickerDiskPath(rawPath: string): string {
  if (!rawPath) return '';
  let clean = rawPath.replace(/^file:\/\/\/?/, '').replace(/^\/+/, '').replace(/^\.\//, '');
  try {
    clean = decodeURIComponent(clean);
  } catch {}
  if (path.isAbsolute(clean) && fs.existsSync(clean)) {
    return clean;
  }
  const cwd = process.cwd();
  const appPath = app.getAppPath();
  const baseName = path.basename(clean);
  const candidates = [
    path.join(cwd, 'public', clean),
    path.join(cwd, clean),
    path.join(cwd, 'public', 'stickers', 'RestrictedEmoji_tgs', baseName),
    path.join(cwd, 'public', 'stickers', 'RestrictedEmoji_static', baseName),
    path.join(cwd, 'dist', 'stickers', 'RestrictedEmoji_tgs', baseName),
    path.join(cwd, 'dist', 'stickers', 'RestrictedEmoji_static', baseName),
    path.join(appPath, 'public', clean),
    path.join(appPath, 'dist', clean),
    path.join(appPath, clean),
    path.join(appPath, 'public', 'stickers', 'RestrictedEmoji_tgs', baseName),
    path.join(appPath, 'dist', 'stickers', 'RestrictedEmoji_tgs', baseName),
    path.join(process.resourcesPath, 'public', clean),
    path.join(process.resourcesPath, 'dist', clean),
    path.join(__dirname, '../public', clean),
    path.join(__dirname, '../dist', clean),
    path.join(__dirname, '../public', 'stickers', 'RestrictedEmoji_tgs', baseName),
    path.join(__dirname, '../dist', 'stickers', 'RestrictedEmoji_tgs', baseName),
  ];
  for (const cand of candidates) {
    if (fs.existsSync(cand)) return cand;
  }
  return clean;
}

  ipcMain.handle('orbita:loadWasm', async () => {
    try {
      const candidates = [
        path.join(process.cwd(), 'public', 'tlottie.wasm'),
        path.join(process.cwd(), 'dist', 'tlottie.wasm'),
        path.join(app.getAppPath(), 'public', 'tlottie.wasm'),
        path.join(app.getAppPath(), 'dist', 'tlottie.wasm'),
        path.join(process.resourcesPath, 'public', 'tlottie.wasm'),
        path.join(process.resourcesPath, 'dist', 'tlottie.wasm'),
        path.join(__dirname, '../public', 'tlottie.wasm'),
        path.join(__dirname, '../dist', 'tlottie.wasm'),
      ];
      for (const cand of candidates) {
        if (fs.existsSync(cand)) {
          const fileBuf = fs.readFileSync(cand);
          return fileBuf.buffer.slice(fileBuf.byteOffset, fileBuf.byteOffset + fileBuf.byteLength);
        }
      }
    } catch {}
    return null;
  });

  ipcMain.handle('orbita:loadTgs', async (_event, filePath: string) => {
    try {
      const resolved = resolveStickerDiskPath(filePath);
      if (nativeModule && typeof nativeModule.rustLoadTgsFile === 'function') {
        return nativeModule.rustLoadTgsFile(resolved);
      }
      const buf = fs.readFileSync(resolved);
      return buf.toString('utf8');
    } catch (e: any) {
      throw new Error(`loadTgs failed: ${e?.message || String(e)}`);
    }
  });

  ipcMain.handle('orbita:batchLoadTgs', async (_event, filePaths: string[]) => {
    try {
      if (nativeModule && typeof nativeModule.rustBatchLoadTgs === 'function') {
        const resolvedList = filePaths.map(resolveStickerDiskPath).filter((p) => fs.existsSync(p));
        return nativeModule.rustBatchLoadTgs(resolvedList);
      }
      return 0;
    } catch {
      return 0;
    }
  });

  try {
    const openFontPath = path.join(app.getPath('userData'), 'orbita_open_font.json');
    if (fs.existsSync(openFontPath)) {
      const parsed = JSON.parse(fs.readFileSync(openFontPath, 'utf8'));
      if (parsed?.fontFamily && parsed.fontFamily !== 'system') {
        currentFontFamily = parsed.fontFamily;
      }
    }
  } catch {}

  try {
    const savedFont = (await getKvValue('selected-font-family')) || (await getKvValue('orbita_font_family'));
    if (savedFont && savedFont !== 'system') {
      currentFontFamily = savedFont;
    } else {
      const rawStorage = await getKvValue('orbita-chat-storage');
      if (rawStorage) {
        const parsed = JSON.parse(rawStorage);
        if (parsed?.state?.fontFamily && parsed.state.fontFamily !== 'system') {
          currentFontFamily = parsed.state.fontFamily;
        }
        if (parsed?.state?.language) {
          currentLanguage = parsed.state.language;
        }
      }
    }
    if (currentFontFamily && currentFontFamily !== 'system') {
      const openFontPath = path.join(app.getPath('userData'), 'orbita_open_font.json');
      fs.writeFileSync(openFontPath, JSON.stringify({ fontFamily: currentFontFamily }), 'utf8');
    }
  } catch {}

  const statusChecking = 'Checking for updates';
  const statusLoading = 'Loading components';
  const statusPreparing = 'Preparing interface';
  const statusStarting = 'Starting';

  try {
    const flag = await getKvValue('migrated_from_localstorage');
    if (!flag) console.log('[Storage] Migration flag not set, will be performed by renderer');
  } catch (e) {
    console.error('[Storage] Error checking migration flag:', e);
  }

  createSplashWindow();

  if (splashWindow && !splashWindow.isDestroyed()) {
    splashWindow.webContents.once('did-finish-load', () => {
      updateSplashTheme();
      updateSplashFont(currentFontFamily);
      updateSplashStatus(statusLoading);
    });
  }

  updateSplashTheme();
  updateSplashFont(currentFontFamily);
  updateSplashStatus(statusLoading);
  fetchLatestGitHubRelease().catch(() => {});

  createMainWindow();
  try {
    globalShortcut.register('Super+Alt+O', () => {
      captureAppScreenshotToClipboard();
    });
  } catch (err) {
    console.warn('[Screenshot] Global shortcut registration failed:', err);
  }
  try {
    initOrGetMediaWindow();
  } catch {}
  setupTray();
  setupAutoUpdater();
  powerMonitor.on('resume', () => {
    if (mainWindow && !mainWindow.isDestroyed()) {
      mainWindow.webContents.send('orbita:system-resume');
    }
  });
  powerMonitor.on('unlock-screen', () => {
    if (mainWindow && !mainWindow.isDestroyed()) {
      mainWindow.webContents.send('orbita:system-resume');
    }
  });

  let lastNetworkFingerprint = '';
  const checkNetworkInterfaces = () => {
    try {
      const nets = os.networkInterfaces();
      const parts: string[] = [];
      for (const name of Object.keys(nets).sort()) {
        const list = nets[name];
        if (list) {
          for (const net of list) {
            if (!net.internal) {
              parts.push(`${name}:${net.address}`);
            }
          }
        }
      }
      const currentFingerprint = parts.join('|');
      if (lastNetworkFingerprint && currentFingerprint !== lastNetworkFingerprint) {
        if (mainWindow && !mainWindow.isDestroyed()) {
          mainWindow.webContents.send('orbita:network-change');
        }
      }
      lastNetworkFingerprint = currentFingerprint;
    } catch {}
  };
  setInterval(checkNetworkInterfaces, 1500);

  let appReadyHandled = false;
  const finishStartup = () => {
    if (appReadyHandled) return;
    appReadyHandled = true;
    updateSplashStatus(statusStarting);
    if (mainWindow && !mainWindow.isDestroyed()) {
      const icon = loadNativeAppIcon(currentAppIconName);
      if (icon && !icon.isEmpty()) {
        mainWindow.setIcon(icon);
      }
      mainWindow.show();
      mainWindow.focus();
      if (process.platform === 'win32' && nativeModule?.rustSetWindowIcon) {
        const icoPath = getValidIcoPath(currentAppIconName);
        if (icoPath) {
          try {
            nativeModule.rustSetWindowIcon(mainWindow.getNativeWindowHandle(), icoPath);
          } catch {}
        }
      }
      mainWindow.webContents.send('window:state-changed', mainWindow.isMaximized());
    }
    if (splashWindow && !splashWindow.isDestroyed()) {
      splashWindow.destroy();
      splashWindow = null;
    }
    try {
      initOrGetMediaWindow();
    } catch {}
  };

  ipcMain.handle('orbita:set-splash-status', (_event, text: string) => {
    if (typeof text === 'string') {
      updateSplashStatus(text);
    }
    return true;
  });

  ipcMain.once('orbita:app-ready', finishStartup);
  setTimeout(finishStartup, 8000);
});

app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') app.quit();
});

app.on('activate', () => {
  if (BrowserWindow.getAllWindows().length === 0) createMainWindow();
});

app.on('before-quit', () => {
  isQuitting = true;
  flushKvWritesSync();
  if (splashWindow && !splashWindow.isDestroyed()) {
    splashWindow.destroy();
    splashWindow = null;
  }
  if (callWindow && !callWindow.isDestroyed()) {
    callWindow.destroy();
    callWindow = null;
  }
  if (mediaWindow && !mediaWindow.isDestroyed()) {
    mediaWindow.destroy();
    mediaWindow = null;
  }
  destroyTray();
  stopLocalProxyRelay().catch(() => {});
});

app.on('will-quit', () => {
  try {
    globalShortcut.unregisterAll();
  } catch {}
  stopSyncServer();
  closeStorageDb().catch((e) => console.error('[Storage] Error closing DB:', e));
});

ipcMain.on('orbita:show-custom-notification', (_event, payload: any) => {
  console.log('[NotifManager] show:', payload.title);
  const colors = {
    accent: payload.colors?.accent || currentThemeVars['--accent-color'] || '#9b7dd4',
    accentLight: payload.colors?.accentLight || currentThemeVars['--accent-light'] || '#b89fee',
    bg: payload.colors?.bg || currentThemeVars['--bg-secondary'] || currentThemeVars['--surface-container'] || '#1b1727',
    text: payload.colors?.text || currentThemeVars['--text-main'] || '#ffffff',
    textDim: payload.colors?.textDim || currentThemeVars['--text-dim'] || '#9f96b3',
    border: currentThemeVars['--border-color'] || 'transparent',
  };
  const effectiveIconName = payload.appIcon || currentNotifIconName || currentAppIconName || 'orbita1';
  const iconData = getNotificationIconBase64(effectiveIconName);
  showCustomNotification({
    title: payload.title,
    body: payload.body,
    chatId: payload.chatId,
    isGroup: payload.isGroup,
    settings: {
      position: payload.position || 'bottom-right',
      theme: payload.theme || 'dark',
      hideContent: payload.hideContent || false,
      maxCount: payload.maxCount || 3,
      soundEnabled: payload.soundEnabled ?? true,
      volume: payload.volume ?? 100,
      flashTaskbar: payload.flashTaskbar ?? true,
    },
    colors,
    fontFamily: payload.fontFamily,
    iconData,
    avatarUrl: payload.avatarUrl,
    hideAllText: payload.hideAllText,
    hideAvatar: payload.hideAvatar,
  });
});

function applyWebRtcIpPolicy(policy: 'default' | 'disable_non_proxied_udp') {
  currentWebRtcPolicy = policy;
  for (const win of BrowserWindow.getAllWindows()) {
    if (!win.isDestroyed()) {
      win.webContents.setWebRTCIPHandlingPolicy(policy);
    }
  }
}

ipcMain.handle('orbita:setProxy', async (_event, config: ProxyConfigPayload) => {
  try {
    const { port: localPort } = await startLocalProxyRelay(config);
    const proxyRules = `http=127.0.0.1:${localPort};https=127.0.0.1:${localPort};socks=127.0.0.1:${localPort}`;
    const proxyBypassRules = config.proxyCalls === false
      ? '*.livekit.cloud;*.turn.livekit.cloud;orbitad.vercel.app;<local>'
      : '<local>';

    await session.defaultSession.setProxy({
      proxyRules,
      proxyBypassRules,
    });
    await session.defaultSession.closeAllConnections();
    applyWebRtcIpPolicy(config.proxyCalls === false ? 'default' : 'disable_non_proxied_udp');

    return { success: true, localPort };
  } catch (err: any) {
    await stopLocalProxyRelay().catch(() => {});
    return { success: false, error: err?.message || 'Failed to set proxy' };
  }
});

ipcMain.handle('orbita:clearProxy', async () => {
  try {
    await stopLocalProxyRelay();
    await session.defaultSession.setProxy({
      proxyRules: '',
      proxyBypassRules: '',
    });
    await session.defaultSession.closeAllConnections();
    applyWebRtcIpPolicy('default');
    return { success: true };
  } catch (err: any) {
    return { success: false, error: err?.message || 'Failed to clear proxy' };
  }
});

ipcMain.handle('orbita:setKillSwitchIsolation', async (_event, isolate: boolean) => {
  try {
    if (isolate) {
      await stopLocalProxyRelay();
      await session.defaultSession.setProxy({
        proxyRules: 'http://127.0.0.1:0',
        proxyBypassRules: '',
      });
      await session.defaultSession.closeAllConnections();
      applyWebRtcIpPolicy('disable_non_proxied_udp');
    } else if (!getActiveProxyConfig()) {
      await session.defaultSession.setProxy({
        proxyRules: '',
        proxyBypassRules: '',
      });
      await session.defaultSession.closeAllConnections();
      applyWebRtcIpPolicy('default');
    }
    return { success: true };
  } catch (err: any) {
    return { success: false, error: err?.message || 'Kill switch error' };
  }
});

ipcMain.handle(
  'orbita:checkProxyPing',
  async (_event, configOrHost: ProxyConfigPayload | string, portOrTimeout?: number, timeoutMs?: number) => {
    if (typeof configOrHost === 'object' && configOrHost !== null) {
      const timeout = typeof portOrTimeout === 'number' ? portOrTimeout : (typeof timeoutMs === 'number' ? timeoutMs : 5000);
      return testProxyConnection(configOrHost, timeout);
    }
    const host = String(configOrHost || '');
    const port = Number(portOrTimeout || 0);
    const timeout = typeof timeoutMs === 'number' ? timeoutMs : 5000;
    const socksResult = await testProxyConnection({ host, port, type: 'socks5' }, timeout);
    if (socksResult.success) {
      return socksResult;
    }
    const httpResult = await testProxyConnection({ host, port, type: 'http' }, timeout);
    if (httpResult.success) {
      return httpResult;
    }
    return socksResult;
  }
);

ipcMain.handle('orbita:verifyProxyConnection', async (_event, config?: ProxyConfigPayload) => {
  const targetConfig = config && config.host ? config : getActiveProxyConfig();
  if (!targetConfig) {
    return { success: false, error: 'No active proxy configured' };
  }
  return verifyProxyExitIp(targetConfig, 8000);
});

