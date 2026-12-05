import { getVercelBaseUrl } from './gatewayManager';
import { networkManager } from './networkManager';
import { useDeviceStore } from '../store/useDeviceStore';
import { useAuthStore } from '../store/useAuthStore';
import { useChatStore } from '../store/useChatStore';
import packageJson from '../../package.json';

export interface CloudSecurityStatus {
  hasCloudPassword: boolean;
  recoveryEmail: string | null;
  recoveryEmailVerified: boolean;
  updatedAt: number | null;
}

export interface AccountDeviceSession {
  id: number;
  deviceId: string;
  deviceName: string;
  appName: string;
  appVersion: string;
  platform: string;
  location: string;
  createdAt: number;
  lastSeenAt: number;
  isCurrent: boolean;
  isPrimary: boolean;
  hoursUntilPrimary: number;
}

export interface DevicesListResponse {
  devices: AccountDeviceSession[];
  maxDevices: number;
  currentIsPrimary: boolean;
  currentHoursUntilPrimary: number;
}

export interface SeedBundlePayload {
  masterSeed: string;
  recoveryKey: string | null;
  nickname: string;
  publicId: string | null;
}

const DEVICE_ID_STORAGE_KEY = 'orbita_device_id_v1';
const SECURITY_CACHE_PREFIX = 'orbita_cloud_sec_cache_';

function bytesToHex(bytes: Uint8Array): string {
  return Array.from(bytes)
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('');
}

function hexToBytes(hex: string): Uint8Array {
  const clean = hex.replace(/[^0-9a-fA-F]/g, '');
  const len = Math.floor(clean.length / 2);
  const out = new Uint8Array(len);
  for (let i = 0; i < len; i++) {
    out[i] = parseInt(clean.slice(i * 2, i * 2 + 2), 16);
  }
  return out;
}

function bytesToBase64(bytes: Uint8Array): string {
  let binary = '';
  for (let i = 0; i < bytes.length; i++) {
    binary += String.fromCharCode(bytes[i]);
  }
  return btoa(binary);
}

function base64ToBytes(b64: string): Uint8Array {
  const binary = atob(b64);
  const out = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) {
    out[i] = binary.charCodeAt(i);
  }
  return out;
}

async function deriveAesKey(password: string, salt: Uint8Array): Promise<CryptoKey> {
  const enc = new TextEncoder();
  const baseKey = await crypto.subtle.importKey(
    'raw',
    enc.encode(password),
    { name: 'PBKDF2' },
    false,
    ['deriveKey']
  );
  return crypto.subtle.deriveKey(
    {
      name: 'PBKDF2',
      salt: salt as BufferSource,
      iterations: 100000,
      hash: 'SHA-256',
    },
    baseKey,
    { name: 'AES-GCM', length: 256 },
    false,
    ['encrypt', 'decrypt']
  );
}

export async function computeCloudAuthVerifier(password: string): Promise<string> {
  const enc = new TextEncoder();
  const digest = await crypto.subtle.digest('SHA-256', enc.encode(`orbita-cloud-auth-v1:${password}`));
  return bytesToHex(new Uint8Array(digest));
}

export async function encryptSeedBundle(password: string, payload: SeedBundlePayload): Promise<string> {
  const salt = crypto.getRandomValues(new Uint8Array(16));
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const key = await deriveAesKey(password, salt);
  const enc = new TextEncoder();
  const plainBytes = enc.encode(JSON.stringify(payload));
  const cipherBuf = await crypto.subtle.encrypt(
    { name: 'AES-GCM', iv: iv as BufferSource },
    key,
    plainBytes
  );
  return JSON.stringify({
    v: 1,
    salt: bytesToBase64(salt),
    iv: bytesToBase64(iv),
    ct: bytesToBase64(new Uint8Array(cipherBuf)),
  });
}

export async function decryptSeedBundle(password: string, bundleJson: string): Promise<SeedBundlePayload> {
  const parsed = JSON.parse(bundleJson);
  if (!parsed || parsed.v !== 1 || !parsed.salt || !parsed.iv || !parsed.ct) {
    throw new Error('INVALID_BUNDLE');
  }
  const salt = base64ToBytes(parsed.salt);
  const iv = base64ToBytes(parsed.iv);
  const ct = base64ToBytes(parsed.ct);
  const key = await deriveAesKey(password, salt);
  const plainBuf = await crypto.subtle.decrypt(
    { name: 'AES-GCM', iv: iv as BufferSource },
    key,
    ct as BufferSource
  );
  const dec = new TextDecoder();
  return JSON.parse(dec.decode(plainBuf)) as SeedBundlePayload;
}

export function getOrCreateDeviceId(): string {
  if (typeof window === 'undefined') return 'desktop-ssr';
  try {
    const existing = localStorage.getItem(DEVICE_ID_STORAGE_KEY);
    if (existing && existing.length >= 8) return existing;
    const arr = new Uint8Array(16);
    crypto.getRandomValues(arr);
    const created = `orb-${bytesToHex(arr)}`;
    localStorage.setItem(DEVICE_ID_STORAGE_KEY, created);
    return created;
  } catch {
    return `orb-${Date.now().toString(36)}`;
  }
}

function detectPrettyOsFallback(): string {
  if (typeof navigator === 'undefined') return 'Desktop';
  const ua = navigator.userAgent || '';
  if (/Windows NT 10\.0/i.test(ua)) return 'Windows 10';
  if (/Windows/i.test(ua)) return 'Windows';
  if (/Macintosh|Mac OS X/i.test(ua)) return 'macOS';
  if (/Android/i.test(ua)) return 'Android';
  if (/iPhone|iPad|iPod/i.test(ua)) return 'iOS';
  if (/Linux/i.test(ua)) return 'Linux';
  const plat = (navigator.platform || '').trim();
  if (plat === 'Win32' || plat === 'Win64') return 'Windows';
  return plat || 'Desktop';
}

export async function resolveCurrentDeviceMeta() {
  let dev = useDeviceStore.getState();
  if (!dev.osPrettyName && typeof window !== 'undefined' && (window as any).orbita?.getOsInfo) {
    try {
      const osInfo = await (window as any).orbita.getOsInfo();
      if (osInfo?.prettyName) {
        useDeviceStore.getState().setDeviceInfo({
          platform: osInfo.platform || 'desktop',
          osPrettyName: osInfo.prettyName,
          loading: false,
        });
        dev = useDeviceStore.getState();
      }
    } catch {}
  }
  const deviceName = (dev.osPrettyName || '').trim() || detectPrettyOsFallback();
  const appVersion = dev.appVersion || packageJson.version || '2.3.2';
  const platform = dev.platform || (typeof navigator !== 'undefined' && /Win/i.test(navigator.userAgent) ? 'win32' : 'desktop');
  const location = dev.geo ? [dev.geo.city, dev.geo.country].filter(Boolean).join(', ') : '';
  return {
    deviceId: getOrCreateDeviceId(),
    deviceName,
    appName: 'orBIT Desktop',
    appVersion,
    platform,
    location,
  };
}

export function getCurrentDeviceMeta() {
  const dev = useDeviceStore.getState();
  const deviceName = (dev.osPrettyName || '').trim() || detectPrettyOsFallback();
  const appVersion = dev.appVersion || packageJson.version || '2.3.2';
  const platform = dev.platform || 'desktop';
  const location = dev.geo ? [dev.geo.city, dev.geo.country].filter(Boolean).join(', ') : '';
  return {
    deviceId: getOrCreateDeviceId(),
    deviceName,
    appName: 'orBIT Desktop',
    appVersion,
    platform,
    location,
  };
}

function readCachedStatus(authUserId: string): CloudSecurityStatus | null {
  try {
    const raw = localStorage.getItem(`${SECURITY_CACHE_PREFIX}${authUserId}`);
    if (!raw) return null;
    return JSON.parse(raw) as CloudSecurityStatus;
  } catch {
    return null;
  }
}

function writeCachedStatus(authUserId: string, status: CloudSecurityStatus) {
  try {
    localStorage.setItem(`${SECURITY_CACHE_PREFIX}${authUserId}`, JSON.stringify(status));
  } catch {}
}

class CloudSecurityService {
  getCachedStatus(authUserId?: string | null): CloudSecurityStatus {
    const uid = authUserId || useAuthStore.getState().userId;
    if (!uid) {
      return { hasCloudPassword: false, recoveryEmail: null, recoveryEmailVerified: false, updatedAt: null };
    }
    return readCachedStatus(uid) || {
      hasCloudPassword: false,
      recoveryEmail: null,
      recoveryEmailVerified: false,
      updatedAt: null,
    };
  }

  async fetchStatus(authUserId?: string): Promise<CloudSecurityStatus> {
    const uid = authUserId || useAuthStore.getState().userId;
    if (!uid) {
      return { hasCloudPassword: false, recoveryEmail: null, recoveryEmailVerified: false, updatedAt: null };
    }
    const base = getVercelBaseUrl();
    const res = await networkManager.safeFetch(
      `${base}/security/status?authUserId=${encodeURIComponent(uid)}`,
      { method: 'GET' },
      8000,
      1
    );
    if (!res.ok) {
      throw new Error(`HTTP_${res.status}`);
    }
    const data = (await res.json()) as CloudSecurityStatus;
    writeCachedStatus(uid, data);
    return data;
  }

  async setCloudPassword(newPassword: string, currentPassword?: string): Promise<void> {
    const authState = useAuthStore.getState();
    const chatState = useChatStore.getState();
    const authUserId = authState.userId;
    const masterSeed = authState.masterSeed || '';
    if (!authUserId || !masterSeed) {
      throw new Error('MISSING_ACCOUNT_DATA');
    }

    const publicId = chatState.myCode || authState.numericId || null;
    const bundlePayload: SeedBundlePayload = {
      masterSeed,
      recoveryKey: authState.recoveryKey || null,
      nickname: authState.nickname || '',
      publicId,
    };

    const newVerifier = await computeCloudAuthVerifier(newPassword);
    const currentVerifier = currentPassword ? await computeCloudAuthVerifier(currentPassword) : undefined;
    const encryptedSeedBundle = await encryptSeedBundle(newPassword, bundlePayload);

    const base = getVercelBaseUrl();
    const res = await networkManager.safeFetch(
      `${base}/security/cloud-password`,
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          authUserId,
          publicId,
          action: 'set',
          currentVerifier,
          newVerifier,
          encryptedSeedBundle,
        }),
      },
      10000,
      1
    );

    if (!res.ok) {
      const errData = await res.json().catch(() => ({}));
      throw new Error(errData?.error || `HTTP_${res.status}`);
    }

    const cached = this.getCachedStatus(authUserId);
    writeCachedStatus(authUserId, {
      ...cached,
      hasCloudPassword: true,
      updatedAt: Date.now(),
    });
  }

  async removeCloudPassword(currentPassword: string): Promise<void> {
    const authUserId = useAuthStore.getState().userId;
    if (!authUserId) throw new Error('MISSING_ACCOUNT_DATA');
    const currentVerifier = await computeCloudAuthVerifier(currentPassword);
    const base = getVercelBaseUrl();
    const res = await networkManager.safeFetch(
      `${base}/security/cloud-password`,
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          authUserId,
          action: 'remove',
          currentVerifier,
        }),
      },
      10000,
      1
    );
    if (!res.ok) {
      const errData = await res.json().catch(() => ({}));
      throw new Error(errData?.error || `HTTP_${res.status}`);
    }
    const cached = this.getCachedStatus(authUserId);
    writeCachedStatus(authUserId, {
      ...cached,
      hasCloudPassword: false,
      updatedAt: Date.now(),
    });
  }

  async setRecoveryEmail(email: string | null): Promise<void> {
    const authState = useAuthStore.getState();
    const chatState = useChatStore.getState();
    const authUserId = authState.userId;
    if (!authUserId) throw new Error('MISSING_ACCOUNT_DATA');
    const publicId = chatState.myCode || authState.numericId || null;
    const base = getVercelBaseUrl();
    const res = await networkManager.safeFetch(
      `${base}/security/recovery-email`,
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          authUserId,
          publicId,
          email: email ? email.trim() : null,
        }),
      },
      8000,
      1
    );
    if (!res.ok) {
      const errData = await res.json().catch(() => ({}));
      throw new Error(errData?.error || `HTTP_${res.status}`);
    }
    const data = await res.json();
    const cached = this.getCachedStatus(authUserId);
    writeCachedStatus(authUserId, {
      ...cached,
      recoveryEmail: data.recoveryEmail || null,
      recoveryEmailVerified: Boolean(data.recoveryEmailVerified),
      updatedAt: Date.now(),
    });
  }

  async loginWithCloudPassword(identifier: string, password: string): Promise<{
    authUserId: string;
    publicId: string | null;
    nickname: string;
    bundle: SeedBundlePayload;
    recoveryEmail: string | null;
  }> {
    const verifier = await computeCloudAuthVerifier(password);
    const meta = await resolveCurrentDeviceMeta();
    const base = getVercelBaseUrl();
    const res = await networkManager.safeFetch(
      `${base}/security/login`,
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          identifier: identifier.trim(),
          verifier,
          ...meta,
        }),
      },
      12000,
      0
    );

    if (!res.ok) {
      const errData = await res.json().catch(() => ({}));
      throw new Error(errData?.error || `HTTP_${res.status}`);
    }

    const data = await res.json();
    const bundle = await decryptSeedBundle(password, data.encryptedSeedBundle);
    writeCachedStatus(data.authUserId, {
      hasCloudPassword: true,
      recoveryEmail: data.recoveryEmail || null,
      recoveryEmailVerified: false,
      updatedAt: Date.now(),
    });

    return {
      authUserId: data.authUserId,
      publicId: data.publicId || bundle.publicId || null,
      nickname: data.nickname || bundle.nickname || '',
      bundle,
      recoveryEmail: data.recoveryEmail || null,
    };
  }

  async fetchDevices(): Promise<DevicesListResponse> {
    const authUserId = useAuthStore.getState().userId;
    if (!authUserId) {
      return { devices: [], maxDevices: 3, currentIsPrimary: false, currentHoursUntilPrimary: 96 };
    }
    const meta = getCurrentDeviceMeta();
    const base = getVercelBaseUrl();
    const res = await networkManager.safeFetch(
      `${base}/devices?authUserId=${encodeURIComponent(authUserId)}&deviceId=${encodeURIComponent(meta.deviceId)}`,
      { method: 'GET' },
      8000,
      1
    );
    if (!res.ok) {
      const errData = await res.json().catch(() => ({}));
      throw new Error(errData?.error || `HTTP_${res.status}`);
    }
    return (await res.json()) as DevicesListResponse;
  }

  async heartbeatDevice(): Promise<{ revoked: boolean }> {
    const authState = useAuthStore.getState();
    if (!authState.userId || authState.step !== 'main') {
      return { revoked: false };
    }
    const meta = await resolveCurrentDeviceMeta();
    const base = getVercelBaseUrl();
    const res = await networkManager.safeFetch(
      `${base}/devices/heartbeat`,
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          authUserId: authState.userId,
          ...meta,
        }),
      },
      8000,
      0
    );
    if (!res.ok) {
      const errData = await res.json().catch(() => ({}));
      if (errData?.error === 'DEVICE_LIMIT_REACHED') {
        return { revoked: false };
      }
      throw new Error(errData?.error || `HTTP_${res.status}`);
    }
    const data = await res.json();
    return { revoked: Boolean(data?.revoked) };
  }

  async terminateDevice(targetDeviceId: string): Promise<void> {
    const authUserId = useAuthStore.getState().userId;
    if (!authUserId) throw new Error('MISSING_AUTH');
    const meta = getCurrentDeviceMeta();
    if (targetDeviceId === meta.deviceId) {
      throw new Error('CANNOT_TERMINATE_SELF');
    }
    const base = getVercelBaseUrl();
    const res = await networkManager.safeFetch(
      `${base}/devices/terminate`,
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          authUserId,
          currentDeviceId: meta.deviceId,
          targetDeviceId,
          terminateAllOthers: false,
        }),
      },
      8000,
      1
    );
    if (!res.ok) {
      const errData = await res.json().catch(() => ({}));
      throw new Error(errData?.error || `HTTP_${res.status}`);
    }
  }

  async terminateAllOtherDevices(): Promise<void> {
    const authUserId = useAuthStore.getState().userId;
    if (!authUserId) throw new Error('MISSING_AUTH');
    const meta = getCurrentDeviceMeta();
    const base = getVercelBaseUrl();
    const res = await networkManager.safeFetch(
      `${base}/devices/terminate`,
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          authUserId,
          currentDeviceId: meta.deviceId,
          terminateAllOthers: true,
        }),
      },
      8000,
      1
    );
    if (!res.ok) {
      const errData = await res.json().catch(() => ({}));
      throw new Error(errData?.error || `HTTP_${res.status}`);
    }
  }

  async logoutCurrentDevice(): Promise<void> {
    const authUserId = useAuthStore.getState().userId;
    if (!authUserId) return;
    const deviceId = getOrCreateDeviceId();
    const base = getVercelBaseUrl();
    await networkManager.safeFetch(
      `${base}/devices/logout`,
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ authUserId, deviceId }),
      },
      5000,
      0
    ).catch(() => {});
  }
}

export const cloudSecurityService = new CloudSecurityService();
export { hexToBytes };
