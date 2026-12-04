import type { IncomingMessage } from 'node:http';

/** The site's own origin; always allowed besides same-host requests. */
export const DEFAULT_ALLOWED_ORIGINS = ['https://boss.flownie.com'] as const;

export function clientIp(req: IncomingMessage, trustProxy: boolean): string {
  if (trustProxy) {
    const header = req.headers['x-forwarded-for'];
    const first = (Array.isArray(header) ? header[0] : header)?.split(',')[0]?.trim();
    if (first) return first;
  }
  return req.socket.remoteAddress ?? 'unknown';
}

/**
 * Origin check for WebSocket upgrades and POSTs. Browsers always send
 * `Origin`; it must name this host or an allowed origin. Requests without it
 * come from non-browser clients (the extension host), which no web page can
 * ride on, so they pass.
 */
export function originAllowed(req: IncomingMessage, allowed: ReadonlySet<string>): boolean {
  const origin = req.headers.origin;
  if (origin === undefined) return true;
  if (allowed.has(origin)) return true;
  try {
    const url = new URL(origin);
    return (url.protocol === 'https:' || url.protocol === 'http:') && url.host === req.headers.host;
  } catch {
    return false;
  }
}
