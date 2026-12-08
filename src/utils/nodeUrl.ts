/** Build https://{nodeId}-{apiBaseDomain}[/api…] from the fleet base URL. */
export function nodeApiBaseURL(
  fleetBase: string,
  nodeId?: string | null,
): string {
  const raw = (fleetBase || '').trim();
  const handle = (nodeId || '').trim().toLowerCase();
  if (!raw || !handle) return raw;

  const withProto = /^https?:\/\//i.test(raw) ? raw : `https://${raw}`;
  let u: URL;
  try {
    u = new URL(withProto);
  } catch {
    return raw;
  }

  // A bare IP host cannot take a {handle}- subdomain; keep it as-is.
  if (isIpLiteral(u.hostname)) return raw;

  const domain = apiBaseDomainFromHost(u.hostname);
  u.hostname = `${handle}-${domain}`;
  const path = u.pathname === '/' ? '' : u.pathname.replace(/\/+$/, '');
  return `${u.origin}${path}${u.search}`;
}

/** True for IPv4 or bracketed/literal IPv6 hostnames. */
export function isIpLiteral(hostname: string): boolean {
  const host = hostname
    .trim()
    .toLowerCase()
    .replace(/^\[|\]$/g, '');
  if (/^\d{1,3}(\.\d{1,3}){3}$/.test(host)) return true;
  // IPv6 literals always contain at least one colon and only hex/digits/colons.
  return host.includes(':') && /^[0-9a-f:]+$/.test(host);
}

export function apiBaseDomainFromHost(hostname: string): string {
  const host = hostname.trim().toLowerCase().split(':')[0];
  const m = host.match(/^[a-z0-9]{10}-(.+)$/);
  return m ? m[1] : host;
}
