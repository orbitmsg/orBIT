export const BASE_INVITE_URL = 'https://orbita-chess-network.alwaysdata.net/u';
export const ORBITA_PRIMARY_DOMAIN = 'https://orbitachat.vercel.app';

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

export type ParsedOrbitaLink =
  | { kind: 'user'; identifier: string; raw: string }
  | { kind: 'slug'; identifier: string; raw: string };

export function parseOrbitaLink(input: string): ParsedOrbitaLink | null {
  if (!input) return null;
  const trimmed = input.trim();
  if (isExternalNonOrbitaUrl(trimmed)) return null;

  const userMatch = trimmed.match(/(?:\/u\/|orbita:\/\/(?:u|connect)\/)([a-zA-Z0-9_-]{2,64})/i);
  if (userMatch && userMatch[1]) {
    return { kind: 'user', identifier: userMatch[1], raw: trimmed };
  }

  const queryUserMatch = trimmed.match(/[?&](?:code|id)=([a-zA-Z0-9_-]{2,64})/i);
  if (queryUserMatch && queryUserMatch[1]) {
    return { kind: 'user', identifier: queryUserMatch[1], raw: trimmed };
  }

  const slugMatch = trimmed.match(
    /^(?:https?:\/\/)?(?:[a-zA-Z0-9-]+\.)*(?:orbitachat\.vercel\.app|orbitad\.vercel\.app|orbita\.app|orbita\.chat)\/@?([a-zA-Z0-9_]{3,32})\/?(?:\?.*)?$/i
  );
  if (slugMatch && slugMatch[1]) {
    const slug = slugMatch[1].toLowerCase();
    const reserved = ['u', 'join', 'invite', 'connect', 'api', 'health'];
    if (!reserved.includes(slug)) {
      return { kind: 'slug', identifier: slug, raw: trimmed };
    }
  }

  const orbitaSchemeSlug = trimmed.match(/^orbita:\/\/@?([a-zA-Z0-9_]{3,32})\/?(?:\?.*)?$/i);
  if (orbitaSchemeSlug && orbitaSchemeSlug[1]) {
    const slug = orbitaSchemeSlug[1].toLowerCase();
    const reserved = ['u', 'join', 'invite', 'connect', 'api', 'health'];
    if (!reserved.includes(slug)) {
      return { kind: 'slug', identifier: slug, raw: trimmed };
    }
  }

  if (trimmed.startsWith('@')) {
    const cleanAt = trimmed.replace(/^@+/, '').trim().toLowerCase();
    if (/^[a-z0-9_]{3,32}$/.test(cleanAt)) {
      return { kind: 'slug', identifier: cleanAt, raw: trimmed };
    }
  }

  return null;
}

export function getInviteLink(code: string): string {
  if (!code) return '';
  const cleanCode = code.trim();
  if (!/^[0-9a-fA-F-]{36}$/.test(cleanCode) && /^[a-zA-Z0-9_]{3,32}$/.test(cleanCode)) {
    return `${ORBITA_PRIMARY_DOMAIN}/${encodeURIComponent(cleanCode)}`;
  }
  return `${BASE_INVITE_URL}/${encodeURIComponent(cleanCode)}`;
}

export function extractCodeFromInput(input: string): string {
  if (!input) return '';
  const trimmed = input.trim();
  if (isExternalNonOrbitaUrl(trimmed)) return '';

  const urlMatch = trimmed.match(/\/u\/([a-zA-Z0-9_-]{2,64})/i);
  if (urlMatch && urlMatch[1]) {
    return urlMatch[1];
  }

  const queryMatch = trimmed.match(/[?&](?:code|id)=([a-zA-Z0-9_-]{2,64})/i);
  if (queryMatch && queryMatch[1]) {
    return queryMatch[1];
  }

  const deepLinkMatch = trimmed.match(/orbita:\/\/(?:connect|u)?\/?(?:code=)?([a-zA-Z0-9_-]{2,64})/i);
  if (deepLinkMatch && deepLinkMatch[1]) {
    return deepLinkMatch[1];
  }

  return trimmed;
}
