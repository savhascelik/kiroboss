import {
  API_PREFIX,
  isPublicBoard,
  isPublicProfile,
  isSeasonList,
  WATCH_PATH,
  type BoardScope,
  type PublicBoard,
  type PublicProfile,
  type ReportReason,
  type SeasonList,
} from '@kiro-boss/protocol';

/** Where the arena lives: the page's own host, or `?arena=ws(s)://host[:port]/ws` for local testing. */
export interface SiteEndpoints {
  ws: string;
  watch: string;
  /** HTTP origin for /api, without a trailing slash. */
  http: string;
}
export function siteEndpoints(params: URLSearchParams, page: { protocol: string; host: string }): SiteEndpoints {
  const custom = params.get('arena');
  const m = custom ? /^(wss?):\/\/([A-Za-z0-9.:-]+)(\/.*)?$/.exec(custom) : null;
  const secure = m ? m[1] === 'wss' : page.protocol === 'https:';
  const host = m ? m[2]! : page.host;
  const ws = `${secure ? 'wss' : 'ws'}://${host}`;
  return { ws: m ? custom! : `${ws}/ws`, watch: `${ws}${WATCH_PATH}`, http: `${secure ? 'https' : 'http'}://${host}` };
}

type Fetch = (url: string, init?: RequestInit) => Promise<Response>;
const MAX_BODY = 256 * 1024;

/**
 * Public read API next to the site. Every body passes its guard before the UI sees it;
 * anything else reads as "not available". The site only reads; reports are the one POST.
 */
export class SiteApi {
  constructor(private readonly http: string, private readonly fetcher: Fetch = (u, i) => fetch(u, i)) {}
  private async json(path: string): Promise<unknown> {
    try {
      const res = await this.fetcher(`${this.http}${API_PREFIX}${path}`, { headers: { accept: 'application/json' }, credentials: 'omit' });
      if (!res.ok) return null;
      const text = await res.text();
      return text.length <= MAX_BODY ? (JSON.parse(text) as unknown) : null;
    } catch {
      return null;
    }
  }
  async seasons(): Promise<SeasonList | null> {
    const v = await this.json('season');
    return isSeasonList(v) ? v : null;
  }
  async board(scope: BoardScope): Promise<PublicBoard | null> {
    const v = await this.json(`board?scope=${scope}`);
    return isPublicBoard(v) && v.scope === scope ? v : null;
  }
  /** Null for unknown, hidden and banned handles alike (the server answers the same 404). */
  async profile(handle: string): Promise<PublicProfile | null> {
    const v = await this.json(`profile/${encodeURIComponent(handle)}`);
    return isPublicProfile(v) && v.handle === handle ? v : null;
  }
  async report(handle: string, reason: ReportReason): Promise<boolean> {
    try {
      const res = await this.fetcher(`${this.http}${API_PREFIX}report`, {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        credentials: 'omit',
        body: JSON.stringify({ handle, reason }),
      });
      return res.status === 202;
    } catch {
      return false;
    }
  }
}
