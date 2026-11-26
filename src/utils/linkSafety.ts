export interface UrlDisplayParts {
  prefix: string;
  host: string;
  suffix: string;
}

export const splitUrlParts = (
  rawUrl: string
): { normalizedUrl: string; hostname: string; parts: UrlDisplayParts } => {
  const trimmed = (rawUrl || '').trim();
  const hasScheme = /^[a-z][a-z0-9+.-]*:\/\//i.test(trimmed);
  const normalizedUrl = hasScheme ? trimmed : `https://${trimmed}`;

  try {
    const parsed = new URL(normalizedUrl);
    const fullHost = parsed.hostname;
    const protocolPrefix = `${parsed.protocol}//`;
    const authPrefix = parsed.username
      ? `${parsed.username}${parsed.password ? `:${parsed.password}` : ''}@`
      : '';
    const wwwPrefix = fullHost.toLowerCase().startsWith('www.') ? fullHost.slice(0, 4) : '';
    const boldHost = wwwPrefix ? fullHost.slice(4) : fullHost;
    const prefix = `${hasScheme ? `${protocolPrefix}${authPrefix}` : ''}${wwwPrefix}`;
    const portSuffix = parsed.port ? `:${parsed.port}` : '';
    const pathnameSuffix = parsed.pathname === '/' && !trimmed.endsWith('/') ? '' : parsed.pathname;
    const suffix = `${portSuffix}${pathnameSuffix}${parsed.search}${parsed.hash}`;
    return {
      normalizedUrl,
      hostname: fullHost,
      parts: {
        prefix,
        host: boldHost,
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
