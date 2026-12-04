import { HANDLE_PATTERN, isOnlineColor, type OnlineColor, type Visibility } from '@kiro-boss/protocol';
import { JsonStore } from './store.js';

/** Bosses a single submit may add to the cumulative local count. */
export const MAX_BOSSES_DELTA = 50;

export interface ProfileRecord {
  color: OnlineColor;
  visibility: Visibility;
  /** Room bosses this handle helped cut online. */
  roomBosses: number;
  /** Cumulative bosses cut on the player's own field, as last submitted. */
  localBosses: number;
  won: number;
  lost: number;
  drawn: number;
  firstSeen: number;
}
type ProfileMap = Record<string, ProfileRecord>;

const COUNTS = ['roomBosses', 'localBosses', 'won', 'lost', 'drawn', 'firstSeen'] as const;
function isProfileMap(value: unknown): value is ProfileMap {
  if (typeof value !== 'object' || value === null || Array.isArray(value)) return false;
  return Object.entries(value).every(([h, p]) => {
    if (!HANDLE_PATTERN.test(h) || typeof p !== 'object' || p === null) return false;
    const r = p as Record<string, unknown>;
    return (
      isOnlineColor(r.color) &&
      (r.visibility === 'public' || r.visibility === 'hidden') &&
      COUNTS.every((k) => Number.isInteger(r[k]) && (r[k] as number) >= 0)
    );
  });
}

/** Per-handle public profile data and the visibility switch. Visibility defaults to public. */
export class Profiles {
  private readonly store: JsonStore<ProfileMap>;
  private readonly map: ProfileMap;
  constructor(dataDir: string | undefined) {
    this.store = new JsonStore<ProfileMap>(dataDir, 'profiles.json');
    this.map = Object.assign(Object.create(null) as ProfileMap, this.store.load({}, isProfileMap));
  }

  private persist(): void {
    this.store.save({ ...this.map });
  }

  get(handle: string): ProfileRecord | null {
    return this.map[handle] ?? null;
  }

  private ensure(handle: string, now: number): ProfileRecord {
    let p = this.map[handle];
    if (!p) {
      p = { color: 'amber', visibility: 'public', roomBosses: 0, localBosses: 0, won: 0, lost: 0, drawn: 0, firstSeen: now };
      this.map[handle] = p;
    }
    return p;
  }

  /** A session authenticated: remembers its color. */
  seen(handle: string, color: OnlineColor, now: number): ProfileRecord {
    const fresh = !this.map[handle];
    const p = this.ensure(handle, now);
    if (fresh || p.color !== color) {
      p.color = color;
      this.persist();
    }
    return p;
  }

  visibility(handle: string): Visibility {
    return this.map[handle]?.visibility ?? 'public';
  }

  setVisibility(handle: string, visibility: Visibility, now: number): void {
    this.ensure(handle, now).visibility = visibility;
    this.persist();
  }

  roomBossCut(handle: string, now: number): void {
    this.ensure(handle, now).roomBosses += 1;
    this.persist();
  }

  /** Accepts a non-decreasing cumulative local boss count within MAX_BOSSES_DELTA of the last. */
  localBosses(handle: string, total: number, now: number): boolean {
    const p = this.ensure(handle, now);
    if (total < p.localBosses || total - p.localBosses > MAX_BOSSES_DELTA) return false;
    if (total !== p.localBosses) {
      p.localBosses = total;
      this.persist();
    }
    return true;
  }

  duel(handle: string, outcome: 'won' | 'lost' | 'drawn', now: number): void {
    this.ensure(handle, now)[outcome] += 1;
    this.persist();
  }

  /** The handle passed to another owner: its old profile goes. */
  forget(handle: string): void {
    if (!this.map[handle]) return;
    delete this.map[handle];
    this.persist();
  }

  flush(): void {
    this.store.flush();
  }

  backup(now: number): void {
    this.store.backup(now);
  }
}
