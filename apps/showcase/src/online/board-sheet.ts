import { BOARD_SCOPES, MIN_RANKED_CREDITS, type BoardScope, type PublicBoard, type SeasonList } from '@kiro-boss/protocol';
import { button, int, node } from './dom.js';
import { openVsxLink } from './open-vsx.js';

export interface BoardSheetHandlers {
  load(scope: BoardScope): void;
  profile(handle: string): void;
  close(): void;
}
const LABELS: Record<BoardScope, string> = { all: 'All-time', season: 'This season', today: 'Today', preseason: 'Preseason' };

/**
 * The public leaderboard: tabs for all-time, this season and today (UTC), and
 * the frozen Preseason archive. Ranks count public players only. Rows open a
 * profile. The Open VSX link sits below the list.
 */
export class BoardSheet {
  readonly root: HTMLElement;
  private readonly tabs = new Map<BoardScope, HTMLButtonElement>();
  private readonly caption: HTMLElement;
  private readonly list: HTMLElement;
  private readonly empty: HTMLElement;
  private scope: BoardScope = 'season';
  constructor(parent: HTMLElement, private readonly handlers: BoardSheetHandlers) {
    this.root = node('section', 'sheet board-sheet', parent);
    this.root.setAttribute('aria-label', 'Leaderboard');
    this.root.hidden = true;
    const head = node('div', 'sheet-head', this.root);
    node('h2', 'sheet-title', head, 'Leaderboard');
    button(head, 'pop-link', 'Close', () => handlers.close());
    const tabs = node('div', 'pop-tabs', this.root);
    tabs.setAttribute('role', 'tablist');
    for (const scope of ['all', 'season', 'today', 'preseason'] as const satisfies readonly BoardScope[]) {
      const tab = button(tabs, 'pop-tab', LABELS[scope], () => this.select(scope));
      tab.setAttribute('role', 'tab');
      this.tabs.set(scope, tab);
    }
    this.caption = node('p', 'pop-note', this.root);
    this.list = node('ol', 'board-list', this.root);
    this.empty = node('p', 'pop-empty', this.root);
    node(
      'p',
      'pop-note',
      this.root,
      `Code per 100 Kiro credits, from ${MIN_RANKED_CREDITS} credits. Only real hook work from the extension counts; clicks, toys and duels add nothing.`,
    );
    openVsxLink(node('p', 'sheet-foot', this.root));
  }
  get current(): BoardScope {
    return this.scope;
  }
  open(scope: BoardScope = this.scope): void {
    this.root.hidden = false;
    this.select(scope);
  }
  close(): void {
    this.root.hidden = true;
  }
  /** Season names for the tab captions (Preseason is season 0). */
  seasons(list: SeasonList): void {
    const archived = list.archived.find((s) => s.id === 0);
    this.tabs.get('season')!.textContent = list.current.name;
    this.tabs.get('preseason')!.hidden = !archived;
  }
  select(scope: BoardScope): void {
    if (!(BOARD_SCOPES as readonly string[]).includes(scope)) return;
    this.scope = scope;
    for (const [s, tab] of this.tabs) {
      tab.classList.toggle('is-on', s === scope);
      tab.setAttribute('aria-selected', String(s === scope));
    }
    this.empty.hidden = false;
    this.empty.textContent = 'Loading…';
    this.handlers.load(scope);
  }
  /** Null: the board could not be loaded. */
  show(board: PublicBoard | null): void {
    if (board && board.scope !== this.scope) return;
    if (!board) {
      this.list.replaceChildren();
      this.caption.textContent = '';
      this.empty.textContent = 'The leaderboard is not reachable right now.';
      return;
    }
    this.caption.textContent =
      board.scope === 'today' ? `Today (UTC ${board.day ?? ''})` : board.scope === 'preseason' ? 'Archived: estimated credits, before real Kiro credits.' : board.scope === 'all' ? 'Every season together.' : `${board.season.name}, ranked fresh.`;
    this.list.replaceChildren(
      ...board.entries.map((e) => {
        const li = document.createElement('li');
        const row = button(li, 'board-row board-link', '', () => this.handlers.profile(e.handle));
        row.title = `${int.format(e.points)} Code over ${int.format(Math.round(e.credits))} credits`;
        node('span', 'board-rank', row, String(e.rank));
        node('span', 'board-handle', row, `@${e.handle}`);
        node('span', 'board-eff', row, int.format(Math.round(e.efficiency)));
        return li;
      }),
    );
    this.empty.hidden = board.entries.length > 0;
    this.empty.textContent = 'No ranked players here yet.';
  }
}
