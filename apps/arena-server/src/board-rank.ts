import { coarseTime, efficiencyOf, HANDLE_PATTERN, MIN_RANKED_CREDITS, type BoardEntry } from '@kiro-boss/protocol';

export interface Totals {
  points: number;
  credits: number;
  updatedAt: number;
}
export type TotalsMap = Record<string, Totals>;

export function isTotalsMap(value: unknown): value is TotalsMap {
  if (typeof value !== 'object' || value === null || Array.isArray(value)) return false;
  return Object.entries(value).every(([handle, t]) => {
    if (!HANDLE_PATTERN.test(handle) || typeof t !== 'object' || t === null) return false;
    const r = t as Record<string, unknown>;
    return [r.points, r.credits, r.updatedAt].every((n) => typeof n === 'number' && Number.isFinite(n) && n >= 0);
  });
}

export const emptyTotals = (): TotalsMap => Object.create(null) as TotalsMap;
export const copyTotals = (map: TotalsMap): TotalsMap => Object.assign(emptyTotals(), structuredClone({ ...map }));

const round2 = (v: number) => Math.round(v * 100) / 100;

/** Ranked handles (from MIN_RANKED_CREDITS) by efficiency, then points, then the earlier update, then name. */
export function rankHandles(map: TotalsMap): string[] {
  const ranked = Object.keys(map).filter((h) => map[h]!.credits >= MIN_RANKED_CREDITS);
  return ranked.sort((a, b) => {
    const ta = map[a]!;
    const tb = map[b]!;
    return (
      efficiencyOf(tb.points, tb.credits) - efficiencyOf(ta.points, ta.credits) ||
      tb.points - ta.points ||
      ta.updatedAt - tb.updatedAt ||
      (a < b ? -1 : 1)
    );
  });
}

/** The wire entry. Public lists floor `updatedAt` to the hour; a player's own entry keeps it exact. */
export function toEntry(handle: string, t: Totals, rank: number, coarse: boolean): BoardEntry {
  return {
    rank,
    handle,
    points: t.points,
    credits: round2(t.credits),
    efficiency: round2(efficiencyOf(t.points, t.credits)),
    updatedAt: coarse ? coarseTime(t.updatedAt) : t.updatedAt,
  };
}

export function utcDay(ms: number): string {
  return new Date(ms).toISOString().slice(0, 10);
}
