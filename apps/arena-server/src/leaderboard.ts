import {
  BOARD_SIZE,
  efficiencyOf,
  isSeasonInfo,
  MIN_RANKED_CREDITS,
  type BoardEntry,
  type BoardScope,
  type SeasonInfo,
  type SeasonList,
} from '@kiro-boss/protocol';
import { copyTotals, emptyTotals, isTotalsMap, rankHandles, toEntry, utcDay, type TotalsMap } from './board-rank.js';
import { JsonStore } from './store.js';

/** Submission caps from the design: totals only grow, by bounded steps, at a plausible efficiency. */
export const SCORE_CAPS = { maxPointsDelta: 20_000, maxCreditsDelta: 2_000, maxEfficiency: 50_000 } as const;
export const PRESEASON: SeasonInfo = { id: 0, name: 'Preseason', startedAt: 0, endedAt: 0 };

interface BoardDoc {
  v: 2;
  season: SeasonInfo;
  /** Cumulative totals as submitted, across seasons. */
  all: TotalsMap;
  /** What each handle added this season. */
  current: TotalsMap;
  day: { date: string; totals: TotalsMap };
  /** Ended seasons, newest first. */
  archive: Array<{ season: SeasonInfo; totals: TotalsMap }>;
}
function isBoardDoc(value: unknown): value is BoardDoc {
  if (typeof value !== 'object' || value === null) return false;
  const d = value as Record<string, unknown>;
  const day = d.day as Record<string, unknown> | null;
  return (
    d.v === 2 &&
    isSeasonInfo(d.season) &&
    isTotalsMap(d.all) &&
    isTotalsMap(d.current) &&
    typeof day === 'object' && day !== null && typeof day.date === 'string' && isTotalsMap(day.totals) &&
    Array.isArray(d.archive) &&
    d.archive.every((a: Record<string, unknown>) => isSeasonInfo(a?.season) && isTotalsMap(a.totals))
  );
}

export interface LeaderboardOptions {
  /** The season to run. A stored older season is archived and this one starts empty. Default 1. */
  season?: number;
  seasonName?: string;
  now?: () => number;
}
/** Handles that may appear in public lists (not hidden, not banned). */
export type Listed = (handle: string) => boolean;
const everyone: Listed = () => true;

/**
 * Efficiency boards: all-time (cumulative totals), this season, today (UTC)
 * and the archived seasons, Preseason first among them. The 1.0.0 file (one
 * totals map) becomes the Preseason archive and Season 1 starts empty.
 */
export class Leaderboard {
  private readonly store: JsonStore<BoardDoc>;
  private readonly doc: BoardDoc;
  private readonly now: () => number;
  private cache = new Map<string, string[]>();
  /** Changes whenever any board may look different. */
  rev = 0;
  constructor(dataDir: string | undefined, options: LeaderboardOptions = {}) {
    this.now = options.now ?? Date.now;
    const id = Math.max(1, Math.floor(options.season ?? 1));
    const name = options.seasonName ?? `Season ${id}`;
    const t = this.now();
    const fresh = (): BoardDoc => ({
      v: 2,
      season: { id, name, startedAt: t, endedAt: null },
      all: emptyTotals(),
      current: emptyTotals(),
      day: { date: utcDay(t), totals: emptyTotals() },
      archive: [],
    });
    this.store = new JsonStore<BoardDoc>(dataDir, 'leaderboard.json');
    const migrate = (value: unknown): BoardDoc | null => {
      if (!isTotalsMap(value)) return null;
      const doc = fresh();
      doc.all = copyTotals(value);
      doc.archive = [{ season: { ...PRESEASON, endedAt: t }, totals: copyTotals(value) }];
      return doc;
    };
    this.doc = this.store.load(fresh(), isBoardDoc, migrate);
    for (const key of ['all', 'current'] as const) this.doc[key] = copyTotals(this.doc[key]);
    this.doc.day.totals = copyTotals(this.doc.day.totals);
    this.doc.archive = this.doc.archive.map((a) => ({ season: a.season, totals: copyTotals(a.totals) }));
    if (this.doc.season.id < id) {
      this.doc.archive.unshift({ season: { ...this.doc.season, endedAt: t }, totals: this.doc.current });
      this.doc.season = { id, name, startedAt: t, endedAt: null };
      this.doc.current = emptyTotals();
    }
    this.store.save(this.doc);
  }

  get season(): SeasonInfo {
    return { ...this.doc.season };
  }

  seasons(): SeasonList {
    return { current: this.season, archived: this.doc.archive.map((a) => ({ ...a.season })) };
  }

  private changed(): void {
    this.cache.clear();
    this.rev += 1;
    this.store.save(this.doc);
  }

  /** Marks the boards changed without new totals (a visibility or ban change). */
  touch(): void {
    this.rev += 1;
  }

  private add(map: TotalsMap, handle: string, points: number, credits: number, now: number): void {
    const t = map[handle] ?? { points: 0, credits: 0, updatedAt: now };
    map[handle] = { points: t.points + points, credits: t.credits + credits, updatedAt: now };
  }

  /** Accepts a new cumulative total for `handle`. Returns its season entry, or null when the totals are rejected. */
  submit(handle: string, points: number, credits: number, now: number, listed: Listed = everyone): BoardEntry | null {
    const prev = this.doc.all[handle] ?? { points: 0, credits: 0, updatedAt: 0 };
    const dp = points - prev.points;
    const dc = credits - prev.credits;
    if (dp < 0 || dc < 0 || dp > SCORE_CAPS.maxPointsDelta || dc > SCORE_CAPS.maxCreditsDelta) return null;
    const plausible = (p: number, c: number) => c < MIN_RANKED_CREDITS || efficiencyOf(p, c) <= SCORE_CAPS.maxEfficiency;
    // Tiny credit totals make the ratio meaningless, so the cap applies from the ranked minimum.
    if (!plausible(points, credits)) return null;
    const season = this.doc.current[handle] ?? { points: 0, credits: 0 };
    if (!plausible(season.points + dp, season.credits + dc)) return null;
    const date = utcDay(now);
    if (this.doc.day.date !== date) this.doc.day = { date, totals: emptyTotals() };
    this.doc.all[handle] = { points, credits, updatedAt: now };
    this.add(this.doc.current, handle, dp, dc, now);
    this.add(this.doc.day.totals, handle, dp, dc, now);
    this.changed();
    return this.entry(handle, 'season', listed);
  }

  private totals(scope: BoardScope): TotalsMap {
    switch (scope) {
      case 'all':
        return this.doc.all;
      case 'season':
        return this.doc.current;
      case 'today':
        return this.doc.day.date === utcDay(this.now()) ? this.doc.day.totals : emptyTotals();
      case 'preseason':
        return this.doc.archive.find((a) => a.season.id === 0)?.totals ?? emptyTotals();
    }
  }

  private ranking(scope: BoardScope): string[] {
    const key = scope === 'today' ? `today:${utcDay(this.now())}` : scope;
    let ranked = this.cache.get(key);
    if (!ranked) {
      ranked = rankHandles(this.totals(scope));
      this.cache.set(key, ranked);
    }
    return ranked;
  }

  /** Season info for a scope: the current season, or the Preseason archive. */
  seasonOf(scope: BoardScope): SeasonInfo {
    if (scope !== 'preseason') return this.season;
    return { ...(this.doc.archive.find((a) => a.season.id === 0)?.season ?? PRESEASON) };
  }

  /** A handle's own entry; its rank counts listed handles plus itself. Unranked handles rank after the last ranked one. */
  entry(handle: string, scope: BoardScope = 'season', listed: Listed = everyone): BoardEntry | null {
    const t = this.totals(scope)[handle];
    if (!t) return null;
    const ranking = this.ranking(scope).filter((h) => h === handle || listed(h));
    const index = ranking.indexOf(handle);
    return toEntry(handle, t, index >= 0 ? index + 1 : ranking.length + 1, false);
  }

  /** Top listed entries, ranked among listed handles, with coarse timestamps. */
  top(limit = BOARD_SIZE, scope: BoardScope = 'season', listed: Listed = everyone): BoardEntry[] {
    const totals = this.totals(scope);
    const out: BoardEntry[] = [];
    for (const handle of this.ranking(scope)) {
      if (out.length >= limit) break;
      if (listed(handle)) out.push(toEntry(handle, totals[handle]!, out.length + 1, true));
    }
    return out;
  }

  /** Ranks of every listed, ranked handle in `scope`. */
  ranks(scope: BoardScope, listed: Listed = everyone): Map<string, number> {
    const map = new Map<string, number>();
    for (const handle of this.ranking(scope)) if (listed(handle)) map.set(handle, map.size + 1);
    return map;
  }

  /** The handle passed to another owner: its live totals go (archives stay as they were). */
  forget(handle: string): void {
    for (const map of [this.doc.all, this.doc.current, this.doc.day.totals]) delete map[handle];
    this.changed();
  }

  flush(): void {
    this.store.flush();
  }

  backup(now: number): void {
    this.store.backup(now);
  }
}
