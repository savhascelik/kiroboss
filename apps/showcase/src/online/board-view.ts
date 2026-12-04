import { MIN_RANKED_CREDITS, type BoardEntry } from '@kiro-boss/protocol';
const int = new Intl.NumberFormat('en-US');
/** Worldwide efficiency leaderboard: Code per 100 Kiro credits, read-only in this preview. */
export class BoardView {
  readonly root: HTMLElement;
  private readonly list: HTMLElement;
  private readonly empty: HTMLElement;
  private readonly you: HTMLElement;
  constructor(parent: HTMLElement) {
    this.root = document.createElement('div');
    this.root.className = 'board';
    parent.appendChild(this.root);
    const note = document.createElement('p');
    note.className = 'pop-note';
    note.textContent =
      `Ranked by Code per 100 Kiro credits (model-weighted estimates), from ${MIN_RANKED_CREDITS} credits. ` +
      'Only real hook work counts; clicks, toys and duels add nothing. This preview never submits a score.';
    this.root.appendChild(note);
    this.list = document.createElement('ol');
    this.list.className = 'board-list';
    this.root.appendChild(this.list);
    this.empty = document.createElement('p');
    this.empty.className = 'pop-empty';
    this.root.appendChild(this.empty);
    this.you = document.createElement('div');
    this.you.className = 'board-you';
    this.root.appendChild(this.you);
    this.offline();
  }
  offline(): void {
    this.list.replaceChildren();
    this.you.textContent = '';
    this.empty.hidden = false;
    this.empty.textContent = 'Sign in to see the worldwide board.';
  }
  loading(): void {
    this.empty.hidden = false;
    this.empty.textContent = 'Loading…';
  }
  show(entries: BoardEntry[], you: BoardEntry | null): void {
    this.list.replaceChildren(...entries.map((e) => this.row(e)));
    this.empty.hidden = entries.length > 0;
    this.empty.textContent = 'No ranked developers yet.';
    this.you.textContent = you ? `You: #${you.rank} · ${int.format(Math.round(you.efficiency))} per 100 credits` : '';
  }
  private row(entry: BoardEntry): HTMLElement {
    const li = document.createElement('li');
    li.className = 'board-row';
    const cells: Array<[string, string]> = [
      ['board-rank', String(entry.rank)],
      ['board-handle', `@${entry.handle}`],
      ['board-eff', int.format(Math.round(entry.efficiency))],
    ];
    for (const [cls, text] of cells) {
      const span = document.createElement('span');
      span.className = cls;
      span.textContent = text;
      li.appendChild(span);
    }
    li.title = `${int.format(entry.points)} Code over ${entry.credits.toFixed(1)} estimated credits`;
    return li;
  }
}
