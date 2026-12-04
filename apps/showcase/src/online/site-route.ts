import { BOARD_SCOPES, DUEL_ID_PATTERN, HANDLE_PATTERN, oneOf, type BoardScope } from '@kiro-boss/protocol';

/**
 * Site pages as hash routes, so the static server needs no rewrites and the demo
 * field stays the default page:
 * `#watch/<handle>`, `#duel/<duelId>`, `#board[/<scope>]`, `#u/<handle>`.
 */
export type SiteRoute =
  | { page: 'demo' }
  | { page: 'watch'; handle: string }
  | { page: 'duel'; duelId: string }
  | { page: 'board'; scope: BoardScope }
  | { page: 'profile'; handle: string };

export function parseRoute(hash: string): SiteRoute {
  const [page, arg = ''] = hash.replace(/^#\/?/, '').split('/', 2) as [string, string?];
  if (page === 'watch' && HANDLE_PATTERN.test(arg)) return { page: 'watch', handle: arg };
  if (page === 'duel' && DUEL_ID_PATTERN.test(arg)) return { page: 'duel', duelId: arg };
  if (page === 'board') return { page: 'board', scope: oneOf(BOARD_SCOPES, arg) ? arg : 'season' };
  if (page === 'u' && HANDLE_PATTERN.test(arg)) return { page: 'profile', handle: arg };
  return { page: 'demo' };
}

export function routeHash(route: SiteRoute): string {
  switch (route.page) {
    case 'demo':
      return '';
    case 'watch':
      return `#watch/${route.handle}`;
    case 'duel':
      return `#duel/${route.duelId}`;
    case 'board':
      return route.scope === 'season' ? '#board' : `#board/${route.scope}`;
    case 'profile':
      return `#u/${route.handle}`;
  }
}
