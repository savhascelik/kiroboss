import { randomInt } from 'node:crypto';
import {
  coarseTime,
  DELEGATION_TTL_MS,
  HANDLE_CHANGE_COOLDOWN_MS,
  HANDLE_PATTERN,
  handleProblem,
  MAX_DELEGATES,
  PUBLIC_KEY_PATTERN,
  type DelegateInfo,
} from '@kiro-boss/protocol';
import { JsonStore } from './store.js';

interface Delegate {
  id: string;
  key: string;
  createdAt: number;
  expiresAt: number;
}
interface HandleRecord {
  /** The owner key (the extension). */
  key: string;
  /** When the owner key took this handle. */
  since: number;
  /** When the owner moved to another handle; the old one stays reserved for the cooldown. */
  released: number | null;
  delegates: Delegate[];
}
interface HandleDoc {
  v: 2;
  handles: Record<string, HandleRecord>;
}

const isKey = (v: unknown): v is string => typeof v === 'string' && PUBLIC_KEY_PATTERN.test(v);
const isTime = (v: unknown) => typeof v === 'number' && Number.isFinite(v) && v >= 0;
function isRecordOf(value: unknown): value is HandleRecord {
  if (typeof value !== 'object' || value === null) return false;
  const r = value as Record<string, unknown>;
  return (
    isKey(r.key) &&
    isTime(r.since) &&
    (r.released === null || isTime(r.released)) &&
    Array.isArray(r.delegates) &&
    r.delegates.every((d: Record<string, unknown>) => typeof d?.id === 'string' && isKey(d.key) && isTime(d.createdAt) && isTime(d.expiresAt))
  );
}
function isHandleDoc(value: unknown): value is HandleDoc {
  if (typeof value !== 'object' || value === null) return false;
  const doc = value as Record<string, unknown>;
  if (doc.v !== 2 || typeof doc.handles !== 'object' || doc.handles === null) return false;
  return Object.entries(doc.handles).every(([h, r]) => HANDLE_PATTERN.test(h) && isRecordOf(r));
}
/** 1.0.0 format: `{ handle: publicKey }`. Old bindings may change handle at once. */
function migrateV1(value: unknown): HandleDoc | null {
  if (typeof value !== 'object' || value === null || Array.isArray(value)) return null;
  const handles: Record<string, HandleRecord> = Object.create(null);
  for (const [h, k] of Object.entries(value)) {
    if (!HANDLE_PATTERN.test(h) || !isKey(k)) return null;
    handles[h] = { key: k, since: 0, released: null, delegates: [] };
  }
  return { v: 2, handles };
}

export type ClaimResult = 'owner' | 'delegate' | 'handle-taken' | 'handle-rejected' | 'handle-cooldown';

function delegateId(): string {
  let body = '';
  for (let i = 0; i < 12; i++) body += randomInt(36).toString(36);
  return `k${body}`;
}

/**
 * Binds handles to owner keys, with paired browser keys (delegates) per
 * handle. Every claim runs the handle rules; a key may move to a new handle
 * once per cooldown, and the old handle stays reserved for the same period.
 */
export class HandleRegistry {
  private readonly store: JsonStore<HandleDoc>;
  private readonly handles: Record<string, HandleRecord>;
  constructor(
    dataDir: string | undefined,
    /** Called when a handle passes to a different owner key, so its old stats can be dropped. */
    private readonly onRebind: (handle: string) => void = () => {},
  ) {
    this.store = new JsonStore<HandleDoc>(dataDir, 'handles.json');
    const doc = this.store.load({ v: 2, handles: {} }, isHandleDoc, migrateV1);
    this.handles = Object.assign(Object.create(null) as Record<string, HandleRecord>, doc.handles);
  }

  private persist(): void {
    this.store.save({ v: 2, handles: { ...this.handles } });
  }

  private ownedBy(key: string): string | null {
    for (const [h, r] of Object.entries(this.handles)) if (r.key === key && r.released === null) return h;
    return null;
  }

  claim(handle: string, key: string, now: number): ClaimResult {
    if (handleProblem(handle)) return 'handle-rejected';
    const rec = this.handles[handle];
    const reserved = rec && (rec.released === null || now - rec.released < HANDLE_CHANGE_COOLDOWN_MS);
    if (rec && rec.released === null) {
      if (rec.key === key) return 'owner';
      return rec.delegates.some((d) => d.key === key && d.expiresAt > now) ? 'delegate' : 'handle-taken';
    }
    if (reserved && rec.key !== key) return 'handle-taken';
    const current = this.ownedBy(key);
    if (current) {
      if (now - this.handles[current]!.since < HANDLE_CHANGE_COOLDOWN_MS) return 'handle-cooldown';
      this.handles[current] = { ...this.handles[current]!, released: now, delegates: [] };
    }
    if (rec && rec.key !== key) this.onRebind(handle);
    this.handles[handle] = { key, since: now, released: null, delegates: [] };
    this.persist();
    return 'owner';
  }

  /** True when `key` currently owns `handle` or is one of its live delegates. */
  holds(handle: string, key: string, now: number): boolean {
    const rec = this.handles[handle];
    if (!rec || rec.released !== null) return false;
    return rec.key === key || rec.delegates.some((d) => d.key === key && d.expiresAt > now);
  }

  ownerKey(handle: string): string | null {
    const rec = this.handles[handle];
    return rec && rec.released === null ? rec.key : null;
  }

  /** Adds a browser key as a delegate of `handle`. Drops expired ones and, beyond MAX_DELEGATES, the oldest. */
  addDelegate(handle: string, key: string, now: number): DelegateInfo | null {
    const rec = this.handles[handle];
    if (!rec || rec.released !== null || rec.key === key) return null;
    const kept = rec.delegates.filter((d) => d.expiresAt > now && d.key !== key);
    const delegate: Delegate = { id: delegateId(), key, createdAt: now, expiresAt: now + DELEGATION_TTL_MS };
    rec.delegates = [...kept, delegate].slice(-MAX_DELEGATES);
    this.persist();
    return this.info(delegate);
  }

  private info(d: Delegate): DelegateInfo {
    return { id: d.id, createdAt: coarseTime(d.createdAt), expiresAt: d.expiresAt };
  }

  delegates(handle: string, now: number): DelegateInfo[] {
    const rec = this.handles[handle];
    return rec ? rec.delegates.filter((d) => d.expiresAt > now).map((d) => this.info(d)) : [];
  }

  /** Removes one delegate (or all). Returns the revoked keys. */
  revoke(handle: string, id: string): string[] {
    const rec = this.handles[handle];
    if (!rec) return [];
    const gone = rec.delegates.filter((d) => id === 'all' || d.id === id);
    if (gone.length === 0) return [];
    rec.delegates = rec.delegates.filter((d) => !gone.includes(d));
    this.persist();
    return gone.map((d) => d.key);
  }

  /** When the owner key bound the handle (0 for handles from before Phase B). */
  since(handle: string): number {
    return this.handles[handle]?.since ?? 0;
  }

  flush(): void {
    this.store.flush();
  }

  backup(now: number): void {
    this.store.backup(now);
  }
}
