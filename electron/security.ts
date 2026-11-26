import { app, shell } from 'electron';
import * as path from 'path';
import { URL, fileURLToPath } from 'url';

const PROD_CSP =
  "default-src 'self' https: data: blob: orbita-media:; script-src 'self' 'unsafe-inline' 'unsafe-eval' 'wasm-unsafe-eval' blob:; style-src 'self' 'unsafe-inline' https: data:; img-src 'self' https: http: data: blob: orbita-media:; media-src 'self' https: http: data: blob: orbita-media:; connect-src 'self' https: http: wss: ws: data: blob: orbita-media:; font-src 'self' data: https:; object-src 'none'; base-uri 'self'; frame-ancestors 'none'";

const DEV_CSP =
  "default-src 'self' http://127.0.0.1:5173 http://localhost:5173 https: data: blob: orbita-media:; script-src 'self' http://127.0.0.1:5173 http://localhost:5173 'unsafe-inline' 'unsafe-eval' 'wasm-unsafe-eval' blob:; style-src 'self' http://127.0.0.1:5173 http://localhost:5173 'unsafe-inline' https: data:; img-src 'self' https: http: data: blob: orbita-media:; media-src 'self' https: http: data: blob: orbita-media:; connect-src 'self' https: http: wss: ws: data: blob: orbita-media:; font-src 'self' http://127.0.0.1:5173 http://localhost:5173 data: https:; object-src 'none'; base-uri 'self'; frame-ancestors 'none'";

const CSP_RESOURCE_TYPES = new Set([
  'mainFrame',
  'subFrame',
  'worker',
  'sharedWorker',
  'serviceWorker',
]);

function openExternalSafely(rawUrl: string): void {
  if (!rawUrl || typeof rawUrl !== 'string') return;
  try {
    const parsed = new URL(rawUrl.trim());
    if (parsed.protocol === 'http:' || parsed.protocol === 'https:') {
      shell.openExternal(parsed.href).catch(() => {});
    }
  } catch {}
}

function isWithinDir(targetPath: string, baseDir: string): boolean {
  const normTarget =
    process.platform === 'win32'
      ? path.resolve(targetPath).toLowerCase()
      : path.resolve(targetPath);
  const normBase =
    process.platform === 'win32'
      ? path.resolve(baseDir).toLowerCase()
      : path.resolve(baseDir);
  return normTarget === normBase || normTarget.startsWith(normBase + path.sep);
}

function isAllowedInAppNavigation(targetUrl: string, currentUrl: string): boolean {
  let parsed: URL;
  try {
    parsed = new URL(targetUrl);
  } catch {
    return false;
  }

  if (parsed.protocol === 'http:' || parsed.protocol === 'https:') {
    const isLocalDevOrigin =
      (parsed.hostname === '127.0.0.1' || parsed.hostname === 'localhost') &&
      parsed.port === '5173';
    if (!app.isPackaged && isLocalDevOrigin) {
      return true;
    }
    if (currentUrl) {
      try {
        const currentParsed = new URL(currentUrl);
        if (
          currentParsed.origin === 'https://orbitad.vercel.app' &&
          parsed.origin === 'https://orbitad.vercel.app'
        ) {
          return true;
        }
        if (targetUrl === currentUrl) {
          return true;
        }
      } catch {}
    }
    return false;
  }

  if (parsed.protocol === 'file:') {
    if (parsed.hostname) {
      return false;
    }
    if (
      currentUrl.startsWith('file://') &&
      targetUrl.split('#')[0] === currentUrl.split('#')[0]
    ) {
      return true;
    }
    try {
      const filePath = fileURLToPath(parsed);
      const appDir = app.getAppPath();
      const parentDir = path.resolve(__dirname, '..');
      if (isWithinDir(filePath, appDir) || isWithinDir(filePath, parentDir)) {
        return true;
      }
    } catch {
      return false;
    }
    return false;
  }

  return false;
}

export function registerSecuritySession(ses: Electron.Session, isDev: boolean): void {
  if (!ses || !ses.webRequest) return;
  const csp = isDev ? DEV_CSP : PROD_CSP;

  ses.webRequest.onHeadersReceived((details, callback) => {
    if (
      details.url.startsWith('devtools://') ||
      details.url.startsWith('chrome-extension://')
    ) {
      callback({ cancel: false });
      return;
    }

    if (details.resourceType && !CSP_RESOURCE_TYPES.has(details.resourceType)) {
      callback({ cancel: false });
      return;
    }

    const headers: Record<string, string[]> = {};
    if (details.responseHeaders) {
      for (const [key, value] of Object.entries(details.responseHeaders)) {
        if (key.toLowerCase() !== 'content-security-policy') {
          headers[key] = value;
        }
      }
    }
    headers['Content-Security-Policy'] = [csp];
    callback({ responseHeaders: headers });
  });
}

export function attachNavigationGuards(win: Electron.BrowserWindow): void {
  if (!win || win.isDestroyed()) return;
  const { webContents } = win;

  const handleNavigation = (event: Electron.Event, url: string) => {
    const currentUrl = webContents.getURL() || '';
    if (!isAllowedInAppNavigation(url, currentUrl)) {
      event.preventDefault();
      openExternalSafely(url);
    }
  };

  webContents.on('will-navigate', handleNavigation);
  webContents.on('will-redirect', handleNavigation);
  webContents.on('will-attach-webview', (event) => {
    event.preventDefault();
  });
  webContents.setWindowOpenHandler(({ url }) => {
    openExternalSafely(url);
    return { action: 'deny' };
  });
}
