import linkSafetyConfig from '../config/linkSafety.json';

export type LinkSafetyLevel = 'trusted' | 'neutral' | 'dangerous';

export interface LinkSafetyResult {
  level: LinkSafetyLevel;
  hostname: string;
  normalizedUrl: string;
  parts: {
    prefix: string;
    host: string;
    suffix: string;
  };
}

const normalizeHost = (host: string): string =>
  host.trim().toLowerCase().replace(/^www\./, '').replace(/\.$/, '');

const matchesDomainList = (hostname: string, domains: string[]): boolean => {
  const cleanHost = normalizeHost(hostname);
  if (!cleanHost) return false;
  return domains.some((domain) => {
    const cleanDomain = normalizeHost(domain);
    return cleanHost === cleanDomain || cleanHost.endsWith(`.${cleanDomain}`);
  });
};

const matchesTldList = (hostname: string, tlds: string[]): boolean => {
  const cleanHost = normalizeHost(hostname);
  if (!cleanHost) return false;
  return tlds.some((tld) => {
    const normalizedTld = tld.startsWith('.') ? tld.toLowerCase() : `.${tld.toLowerCase()}`;
    return cleanHost.endsWith(normalizedTld);
  });
};

export const splitUrlParts = (rawUrl: string): { normalizedUrl: string; hostname: string; parts: { prefix: string; host: string; suffix: string } } => {
  const trimmed = (rawUrl || '').trim();
  const hasScheme = /^[a-z][a-z0-9+.-]*:\/\//i.test(trimmed);
  const normalizedUrl = hasScheme ? trimmed : `https://${trimmed}`;

  try {
    const parsed = new URL(normalizedUrl);
    const host = parsed.hostname;
    const protocolPrefix = `${parsed.protocol}//`;
    const authPrefix = parsed.username
      ? `${parsed.username}${parsed.password ? `:${parsed.password}` : ''}@`
      : '';
    const prefix = `${protocolPrefix}${authPrefix}`;
    const portSuffix = parsed.port ? `:${parsed.port}` : '';
    const suffix = `${portSuffix}${parsed.pathname === '/' && !trimmed.endsWith('/') ? '' : parsed.pathname}${parsed.search}${parsed.hash}`;
    return {
      normalizedUrl,
      hostname: host,
      parts: {
        prefix: hasScheme ? prefix : '',
        host,
        suffix,
      },
    };
  } catch {
    return {
      normalizedUrl,
      hostname: '',
      parts: {
        prefix: '',
        host: trimmed,
        suffix: '',
      },
    };
  }
};

export const evaluateLinkSafety = (rawUrl: string): LinkSafetyResult => {
  const { normalizedUrl, hostname, parts } = splitUrlParts(rawUrl);

  if (
    matchesDomainList(hostname, linkSafetyConfig.dangerousDomains) ||
    matchesTldList(hostname, linkSafetyConfig.dangerousTlds)
  ) {
    return { level: 'dangerous', hostname, normalizedUrl, parts };
  }

  if (matchesDomainList(hostname, linkSafetyConfig.trustedDomains)) {
    return { level: 'trusted', hostname, normalizedUrl, parts };
  }

  return { level: 'neutral', hostname, normalizedUrl, parts };
};
