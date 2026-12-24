/** Return the trimmed fleet API base URL; server-side ownership proxy routes to the owning node. */
export function nodeApiBaseURL(
  fleetBase: string,
  _nodeId?: string | null,
): string {
  return (fleetBase || '').trim().replace(/\/+$/, '');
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
