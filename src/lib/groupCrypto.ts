import { HKDF } from '@stablelib/hkdf';
import { SHA256 } from '@stablelib/sha256';
import { encode as hexEncode } from '@stablelib/hex';
import { generateGroupInviteCode } from './codes';

export function generateGroupCode(): string {
  return generateGroupInviteCode();
}

export function isValidGroupCode(code: string): boolean {
  if (!code || typeof code !== 'string') return false;
  const cleaned = code.trim();
  if (cleaned.length < 8 || cleaned.length > 64) return false;
  if (/^join_[0-9A-Za-z_-]{6,32}$/.test(cleaned)) return true;
  if (cleaned.length === 54 && /^[0-9A-Za-z]{54}$/.test(cleaned)) return true;
  if (cleaned.length === 36 && /^[0-9A-Z]{36}$/i.test(cleaned)) return true;
  return /^[0-9A-Za-z_-]{8,64}$/.test(cleaned);
}

export function deriveGroupId(input: string): string {
  if (!input) return '';
  const trimmed = input.trim();
  if (trimmed.length === 36 && /^[0-9A-Z]{36}$/i.test(trimmed)) {
    return trimmed.toUpperCase();
  }
  const encoder = new TextEncoder();
  const inputBytes = encoder.encode(trimmed);
  const hash = new SHA256();
  hash.update(inputBytes);
  const digest = hash.digest();
  const hex = hexEncode(digest);
  return hex.slice(0, 36).toUpperCase();
}

export function deriveGroupKey(keySource: string): string {
  const encoder = new TextEncoder();
  const inputBytes = encoder.encode(keySource.trim());
  const salt = encoder.encode('orbita-group-salt-v1');
  const info = encoder.encode('orbita-group-e2ee-key-v1');
  const hkdf = new HKDF(SHA256, inputBytes, salt, info);
  const keyBytes = hkdf.expand(32);
  return hexEncode(keyBytes);
}

const ORBITA_HOSTS = [
  'orbitachat.vercel.app',
  'orbitad.vercel.app',
  'orbita.app',
  'orbita.chat',
  'orbita-chess-network.alwaysdata.net',
  'localhost',
  '127.0.0.1',
];

export function isOrbitaHost(hostname: string): boolean {
  const clean = hostname.trim().toLowerCase().replace(/^\[|\]$/g, '');
  if (!clean) return false;
  return ORBITA_HOSTS.some((domain) => clean === domain || clean.endsWith(`.${domain}`));
}

export function isExternalNonOrbitaUrl(input: string): boolean {
  const trimmed = input.trim();
  if (!trimmed) return false;
  if (/^(?:orbita|orbit):\/\//i.test(trimmed)) return false;
  if (/^[0-9A-Za-z_-]+$/.test(trimmed) || trimmed.startsWith('#') || trimmed.startsWith('@')) {
    return false;
  }
  const hasHttpScheme = /^https?:\/\//i.test(trimmed);
  if (/^[a-z][a-z0-9+.-]*:\/\//i.test(trimmed) && !hasHttpScheme) {
    return true;
  }
  const looksLikeDomainPath = /^(?:www\.)?[a-z0-9-]+(?:\.[a-z0-9-]+)+(?:[:/?#]|$)/i.test(trimmed);
  if (!hasHttpScheme && !looksLikeDomainPath) {
    return false;
  }
  try {
    const parsed = new URL(hasHttpScheme ? trimmed : `https://${trimmed}`);
    return !isOrbitaHost(parsed.hostname);
  } catch {
    return hasHttpScheme;
  }
}

export function extractGroupCode(input: string): string {
  if (!input) return '';
  const trimmed = input.trim();
  if (isExternalNonOrbitaUrl(trimmed)) return '';

  const hashGroupMatch = trimmed.match(/#([a-zA-Z0-9_-]{6,64})/i);
  if (hashGroupMatch && hashGroupMatch[1]) {
    return hashGroupMatch[1];
  }

  const directJoinMatch = trimmed.match(/(join_[a-zA-Z0-9_-]{6,32})/i);
  if (directJoinMatch && directJoinMatch[1]) {
    return directJoinMatch[1];
  }

  const slashMatch = trimmed.match(/(?:orbita|orbit)\/(join_[a-zA-Z0-9_-]{6,32})/i);
  if (slashMatch && slashMatch[1]) {
    return slashMatch[1];
  }

  const urlMatch = trimmed.match(/\/(?:g|group|groups|join|invite|lobby|lobbies)(?:\/(?:group|lobby))?\/([a-zA-Z0-9_-]{6,64})/i);
  if (urlMatch && urlMatch[1]) {
    return urlMatch[1];
  }

  const queryMatch = trimmed.match(/[?&](?:group|lobby|code|token)=([a-zA-Z0-9_-]{6,64})/i);
  if (queryMatch && queryMatch[1]) {
    return queryMatch[1];
  }

  const deepLinkMatch = trimmed.match(/(?:orbita|orbit):\/\/(?:group|groups|join|invite|lobby|lobbies)(?:\/(?:group|lobby))?\/([a-zA-Z0-9_-]{6,64})/i);
  if (deepLinkMatch && deepLinkMatch[1]) {
    return deepLinkMatch[1];
  }

  const deepLinkParamMatch = trimmed.match(/(?:orbita|orbit):\/\/(?:group|groups|join|invite|lobby|lobbies)(?:\/(?:group|lobby))?\?(?:code|token|group|lobby)=([a-zA-Z0-9_-]{6,64})/i);
  if (deepLinkParamMatch && deepLinkParamMatch[1]) {
    return deepLinkParamMatch[1];
  }

  if (trimmed.startsWith('#')) {
    return trimmed.slice(1);
  }

  if (/^[0-9A-Za-z_-]{6,64}$/.test(trimmed)) {
    return trimmed;
  }

  return '';
}

export function buildGroupInviteLink(
  groupCode: string,
  _name?: string,
  _creator?: string
): string {
  if (!groupCode) return '';
  const cleanCode = groupCode.trim();
  return `https://orbitachat.vercel.app/lobby/#${encodeURIComponent(cleanCode)}`;
}

export function buildLobbyInviteLink(
  lobbyCode: string,
  name?: string,
  creator?: string
): string {
  return buildGroupInviteLink(lobbyCode, name, creator);
}

export function extractGroupMetadata(input: string): {
  code: string;
  name?: string;
  creator?: string;
  avatarUrl?: string;
} {
  const code = extractGroupCode(input);
  if (!input) return { code };
  try {
    const raw = input.includes('?') ? input.split('?')[1] : '';
    if (!raw) return { code };
    const params = new URLSearchParams(raw);
    const name = params.get('name') || undefined;
    const creator = params.get('creator') || undefined;
    const avatarUrl = params.get('avatar') || undefined;
    return { code, name, creator, avatarUrl };
  } catch {
    return { code };
  }
}

export function getGroupInviteLink(
  groupCode: string,
  name?: string,
  creator?: string
): string {
  return buildGroupInviteLink(groupCode, name, creator);
}

export function getLobbyInviteLink(
  lobbyCode: string,
  name?: string,
  creator?: string
): string {
  return buildGroupInviteLink(lobbyCode, name, creator);
}

