import type { GameEngine, ReplayPlayer, RoundSummary, World } from '@kiro-boss/game-engine';
/**
 * When Kiro stops: a short replay of the round's best moment (rebuilt from the
 * event sequence by the engine), then a quiet summary card. Watching is optional:
 * a click or Esc skips, the card closes itself, and both go away when Kiro runs again.
 */
const CARD_SECONDS = 8;
const int = new Intl.NumberFormat('en-US');
function node<K extends keyof HTMLElementTagNameMap>(tag: K, cls: string, parent: HTMLElement, text?: string): HTMLElementTagNameMap[K] {
  const n = document.createElement(tag);
  n.className = cls;
  if (text !== undefined) n.textContent = text;
  parent.appendChild(n);
  return n;
}
export function summaryLines(summary: RoundSummary): Array<{ label: string; value: string }> {
  const efficiency = summary.efficiency === null || !Number.isFinite(summary.efficiency) ? '–' : `${int.format(Math.round(summary.efficiency))} per 100 credits`;
  return [
    { label: 'Code this round', value: int.format(Math.round(summary.code)) },
    { label: 'Efficiency', value: efficiency },
    { label: 'Best combo', value: int.format(summary.bestCombo) },
    // Local play quality only: the grade is never sent anywhere.
    { label: 'Grade', value: summary.grade },
    { label: 'Perfect dodges', value: int.format(summary.perfectDodges) },
  ];
}
export class RoundShow {
  private readonly seen = new WeakMap<GameEngine, number>();
  private engine: GameEngine | null = null;
  private player: ReplayPlayer | null = null;
  private cardLeft = 0;
  private cardKey = '';
  /** The card waits while the view is hidden or a duel is shown. */
  private cardWaiting = false;
  private readonly tag: HTMLButtonElement;
  private readonly card: HTMLElement;
  constructor(parent: HTMLElement) {
    this.tag = node('button', 'replay-tag', parent, 'replay');
    this.tag.type = 'button';
    this.tag.title = 'Skip the replay (Esc)';
    this.tag.hidden = true;
    this.tag.addEventListener('click', () => this.skip());
    this.card = node('section', 'round-card', parent);
    this.card.hidden = true;
    this.card.setAttribute('aria-live', 'polite');
    this.card.addEventListener('click', () => (this.card.hidden = true));
  }
  get replaying(): boolean {
    return this.player !== null;
  }
  /** Starts tracking `engine` at `fromRound` (0 replays the first finished round, for `?replay=1`). */
  track(engine: GameEngine, fromRound: number): void {
    this.seen.set(engine, fromRound);
  }
  /** Call every step. `dt` is real time, `scale` the slow-motion factor. Returns the replay world to draw, or null. */
  update(engine: GameEngine, dt: number, scale: number, visible: boolean): World | null {
    if (engine !== this.engine) {
      this.close();
      this.engine = engine;
    }
    const world = engine.world;
    const last = world.lastRound;
    const seen = this.seen.get(engine);
    if (seen === undefined) this.seen.set(engine, last?.round ?? 0);
    else if (last && last.round > seen) {
      this.seen.set(engine, last.round);
      this.close();
      this.player = visible ? engine.roundReplay() : null;
      this.tag.hidden = this.player === null;
      this.cardWaiting = this.player === null;
    }
    if (world.running) {
      this.close();
      return null;
    }
    if (this.player) {
      this.player.advance(dt * scale);
      if (!this.player.done) return this.player.world;
      this.skip();
    }
    if (this.cardWaiting && visible) {
      this.cardWaiting = false;
      this.openCard();
    }
    if (!this.card.hidden && !visible) {
      this.card.hidden = true;
      this.cardWaiting = true;
    } else if (!this.card.hidden) {
      this.cardLeft -= dt;
      if (this.cardLeft <= 0) this.card.hidden = true;
      else if (last) this.fill(last);
    }
    return null;
  }
  /** Ends the replay early and shows the card. */
  skip(): void {
    if (!this.player) return;
    this.player = null;
    this.tag.hidden = true;
    this.cardWaiting = true;
  }
  private openCard(): void {
    this.cardLeft = CARD_SECONDS;
    this.cardKey = '';
    const last = this.engine?.world.lastRound;
    if (!last) return;
    this.fill(last);
    this.card.hidden = false;
  }
  /** Code and credits keep settling while the world rests (late orbs, git contribution). */
  private fill(summary: RoundSummary): void {
    const lines = summaryLines(summary);
    const key = `${summary.round}|${lines.map((l) => l.value).join('|')}`;
    if (key === this.cardKey) return;
    this.cardKey = key;
    this.card.replaceChildren();
    node('div', 'round-title', this.card, `Round ${summary.round}`);
    for (const line of lines) {
      const row = node('div', 'round-line', this.card);
      node('span', 'round-label', row, line.label);
      node('span', 'round-value', row, line.value);
    }
  }
  private close(): void {
    this.player = null;
    this.cardWaiting = false;
    this.tag.hidden = true;
    this.card.hidden = true;
  }
}
