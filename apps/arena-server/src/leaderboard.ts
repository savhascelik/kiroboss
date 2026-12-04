import { BOARD_SIZE, efficiencyOf, HANDLE_PATTERN, MIN_RANKED_CREDITS, type BoardEntry } from '@kiro-boss/protocol';
import { JsonStore } from './store.js';
/** Submission caps from the design: totals only grow, by bounded steps, at a plausible efficiency. */
export const SCORE_CAPS = { maxPointsDelta: 20_000, maxCreditsDelta: 2_000, maxEfficiency: 50_000 } as const;
interface Totals {
  points: number;
  credits: number;
  updatedAt: number;
}
type TotalsMap = Record<string, Totals>;
function isTotalsMap(value: unknown): value is TotalsMap {
  if (typeof value !== 'object' || value === null || Array.isArray(value)) return false;
  return Object.entries(value).every(([handle, t]) => {
    if (!HANDLE_PATTERN.test(handle) || typeof t !== 'object' || t === null) return false;
    const r = t as Record<string, unknown>;
    return [r.points, r.credits, r.updatedAt].every((n) => typeof n === 'number' && Number.isFinite(n) && n >= 0);
  });
}
const round2 = (v: number) => Math.round(v * 100) / 100;
/**
 * Worldwide efficiency board: Code per 100 Kiro credits from cumulative totals
 * the extension host submits. Player toys never add Code, so they never reach it.
 */
export class Leaderboard {
  private readonly store: JsonStore<TotalsMap>;
  private readonly totals: TotalsMap;
  private sorted: string[] | null = null;
  constructor(dataDir: string | undefined) {
    this.store = new JsonStore<TotalsMap>(dataDir, 'leaderboard.json');
    this.totals = Object.assign(Object.create(null) as TotalsMap, this.store.load({}, isTotalsMap));
  }
  /** Accepts a new cumulative total for `handle`. Returns the entry, or null when the totals are rejected. */
  submit(handle: string, points: number, credits: number, now: number): BoardEntry | null {
    const prev = this.totals[handle] ?? { points: 0, credits: 0, updatedAt: 0 };
    if (points < prev.points || credits < prev.credits) return null;
    if (points - prev.points > SCORE_CAPS.maxPointsDelta) return null;
    if (credits - prev.credits > SCORE_CAPS.maxCreditsDelta) return null;
    // Tiny credit totals make the ratio meaningless, so the cap applies from the ranked minimum.
    if (credits >= MIN_RANKED_CREDITS && efficiencyOf(points, credits) > SCORE_CAPS.maxEfficiency) return null;
    this.totals[handle] = { points, credits, updatedAt: now };
    this.sorted = null;
    this.store.save({ ...this.totals });
    return this.entry(handle);
  }
  private ranking(): string[] {
    if (this.sorted) return this.sorted;
    const ranked = Object.keys(this.totals).filter((h) => this.totals[h]!.credits >= MIN_RANKED_CREDITS);
    ranked.sort((a, b) => {
      const ta = this.totals[a]!;
      const tb = this.totals[b]!;
      return (
        efficiencyOf(tb.points, tb.credits) - efficiencyOf(ta.points, ta.credits) ||
        tb.points - ta.points ||
        ta.updatedAt - tb.updatedAt ||
        (a < b ? -1 : 1)
      );
    });
    this.sorted = ranked;
    return ranked;
  }
  /** The entry for `handle`, or null when it never submitted. Unranked handles get the rank after the last ranked one. */
  entry(handle: string): BoardEntry | null {
    const t = this.totals[handle];
    if (!t) return null;
    const ranking = this.ranking();
    const index = ranking.indexOf(handle);
    return this.toEntry(handle, index >= 0 ? index + 1 : ranking.length + 1);
  }
  /** Top entries by efficiency, ranked handles only. */
  top(limit = BOARD_SIZE): BoardEntry[] {
    return this.ranking()
      .slice(0, limit)
      .map((handle, i) => this.toEntry(handle, i + 1));
  }
  private toEntry(handle: string, rank: number): BoardEntry {
    const t = this.totals[handle]!;
    return {
      rank,
      handle,
      points: t.points,
      credits: round2(t.credits),
      efficiency: round2(efficiencyOf(t.points, t.credits)),
      updatedAt: t.updatedAt,
    };
  }
  flush(): void {
    this.store.flush();
  }
}
