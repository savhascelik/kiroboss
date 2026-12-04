import { createReadStream, statSync } from 'node:fs';
import type { IncomingMessage, ServerResponse } from 'node:http';
import { extname, join, normalize, resolve, sep } from 'node:path';
/** The public WebSocket origin the site connects to (arena and spectator channel). */
export const DEFAULT_PUBLIC_WS = 'wss://boss.flownie.com';
/**
 * The site policy: scripts only from this origin (no inline script, no eval),
 * network only to this origin and the public WebSocket endpoint.
 */
export function siteCsp(publicWs = DEFAULT_PUBLIC_WS): string {
  return (
    "default-src 'none'; img-src 'self' data: blob:; media-src 'self' data: blob:; font-src 'self'; " +
    `style-src 'self' 'unsafe-inline'; script-src 'self'; connect-src 'self' ${publicWs}; ` +
    "object-src 'none'; base-uri 'none'; form-action 'none'; frame-ancestors 'none'"
  );
}
export const SHOWCASE_CSP = siteCsp();
const TYPES: Readonly<Record<string, string>> = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.mjs': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.map': 'application/json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.ico': 'image/x-icon',
  '.webmanifest': 'application/manifest+json',
  '.txt': 'text/plain; charset=utf-8',
};
export function securityHeaders(csp: string): Record<string, string> {
  return { 'Content-Security-Policy': csp, 'X-Content-Type-Options': 'nosniff', 'Referrer-Policy': 'no-referrer' };
}
function plain(res: ServerResponse, headers: Record<string, string>, status: number, body: string, head: boolean): void {
  res.writeHead(status, { ...headers, 'Content-Type': 'text/plain; charset=utf-8', 'Cache-Control': 'no-store' });
  res.end(head ? undefined : body);
}
/** Maps a URL path to a file inside `root`, or null when it escapes the root or cannot be decoded. */
export function resolveStaticPath(root: string, urlPath: string): string | null {
  let decoded: string;
  try {
    decoded = decodeURIComponent(urlPath);
  } catch {
    return null;
  }
  if (decoded.includes('\0')) return null;
  const relative = normalize(decoded === '/' || decoded === '' ? '/index.html' : decoded);
  const base = resolve(root);
  const file = resolve(join(base, relative));
  return file.startsWith(base + sep) ? file : null;
}
/**
 * Serves the built showcase from `root`. GET and HEAD only; `/healthz` answers
 * `ok`. Anything outside the root, missing or not a file is a 404.
 */
export function createStaticHandler(root: string, csp = SHOWCASE_CSP) {
  const BASE_HEADERS = securityHeaders(csp);
  return (req: IncomingMessage, res: ServerResponse): void => {
    const head = req.method === 'HEAD';
    if (req.method !== 'GET' && !head) {
      res.setHeader('Allow', 'GET, HEAD');
      return plain(res, BASE_HEADERS, 405, 'method not allowed', head);
    }
    const rawPath = (req.url ?? '/').split('?')[0]!.split('#')[0]!;
    if (rawPath === '/healthz') return plain(res, BASE_HEADERS, 200, 'ok', head);
    const file = resolveStaticPath(root, rawPath);
    let size = -1;
    try {
      if (file) {
        const info = statSync(file);
        if (info.isFile()) size = info.size;
      }
    } catch {
      size = -1;
    }
    if (!file || size < 0) return plain(res, BASE_HEADERS, 404, 'not found', head);
    const immutable = rawPath.startsWith('/assets/');
    res.writeHead(200, {
      ...BASE_HEADERS,
      'Content-Type': TYPES[extname(file).toLowerCase()] ?? 'application/octet-stream',
      'Content-Length': size,
      'Cache-Control': immutable ? 'public, max-age=31536000, immutable' : 'no-cache',
    });
    if (head) return void res.end();
    const stream = createReadStream(file);
    stream.on('error', () => res.destroy());
    stream.pipe(res);
  };
}
