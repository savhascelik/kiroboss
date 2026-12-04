import { mkdirSync, readdirSync, readFileSync, realpathSync, renameSync, rmSync, watch, writeFileSync, type FSWatcher } from 'node:fs';
import { join } from 'node:path';
import { bossPaths } from './paths.js';

export interface WindowEntry {
  v: 1;
  windowId: string;
  pid: number;
  label: string;
  folders: string[];
  startedAt: number;
  heartbeatAt: number;
}
export const WINDOW_HEARTBEAT_MS = 10_000;
export const WINDOW_STALE_MS = 35_000;
export function isWindowEntry(value: unknown): value is WindowEntry {
  if (typeof value !== 'object' || value === null) return false;
  const v = value as Record<string, unknown>;
  return (
    v.v === 1 &&
    typeof v.windowId === 'string' &&
    typeof v.pid === 'number' &&
    typeof v.label === 'string' &&
    Array.isArray(v.folders) &&
    v.folders.every((f) => typeof f === 'string') &&
    typeof v.startedAt === 'number' &&
    typeof v.heartbeatAt === 'number'
  );
}
export interface WindowRegistryOptions {
  windowId: string;
  label: string;
  folders: string[];
  onChange(others: WindowEntry[]): void;
  home?: string;
  now?: () => number;
  pid?: number;
}

/** File name of a window entry: unsafe characters become '_', at most 80 characters. */
export function windowFileName(windowId: string): string {
  return `${windowId.replace(/[^A-Za-z0-9_-]/g, '_').slice(0, 80) || 'window'}.json`;
}

/** True unless the process is known to be gone. */
function pidAlive(pid: number): boolean {
  if (!Number.isInteger(pid) || pid <= 0) return false;
  if (pid === process.pid) return true;
  try {
    process.kill(pid, 0);
    return true;
  } catch (error) {
    return (error as NodeJS.ErrnoException).code === 'EPERM';
  }
}

function signature(entries: readonly WindowEntry[]): string {
  return JSON.stringify(entries.map((e) => [e.windowId, e.label, e.folders, e.startedAt]));
}

/** Registers this window in <home>/.kiro/kiro-boss/windows/ and watches the others. */
export class WindowRegistry {
  readonly dir: string;
  private readonly now: () => number;
  private readonly pid: number;
  private readonly file: string;
  private startedAt = 0;
  private watcher: FSWatcher | null = null;
  private timer: ReturnType<typeof setInterval> | null = null;
  private lastGood = new Map<string, WindowEntry>();
  private reported: string | null = null;
  private running = false;
  constructor(private readonly options: WindowRegistryOptions) {
    this.dir = bossPaths(options.home).windowsDir;
    this.now = options.now ?? Date.now;
    this.pid = options.pid ?? process.pid;
    this.file = windowFileName(options.windowId);
  }
  start(): void {
    if (this.running) return;
    this.running = true;
    this.startedAt = this.now();
    this.heartbeat();
    let watchDir = this.dir;
    try {
      watchDir = realpathSync.native(this.dir);
    } catch {
      // keep the plain path
    }
    try {
      this.watcher = watch(watchDir, () => this.refresh());
      this.watcher.on('error', () => this.closeWatcher());
    } catch {
      this.watcher = null;
    }
    this.timer = setInterval(() => {
      this.heartbeat();
      this.refresh();
    }, WINDOW_HEARTBEAT_MS);
    this.timer.unref?.();
    this.refresh(true);
  }
  /** Live entries of other windows, oldest first. */
  others(): WindowEntry[] {
    const now = this.now();
    const live: WindowEntry[] = [];
    for (const entry of this.readAll()) {
      if (entry.windowId === this.options.windowId) continue;
      if (now - entry.heartbeatAt > WINDOW_STALE_MS || !pidAlive(entry.pid)) continue;
      live.push(entry);
    }
    return live.sort((a, b) => a.startedAt - b.startedAt || a.windowId.localeCompare(b.windowId));
  }
  /** True when this window started first among the live ones. */
  isEldest(): boolean {
    const own = this.running ? this.startedAt : this.now();
    return this.others().every((o) => own < o.startedAt || (own === o.startedAt && this.options.windowId < o.windowId));
  }
  /** Re-reads the folder and reports a changed set of other windows. */
  refresh(force = false): void {
    if (!this.running) return;
    const others = this.others();
    const next = signature(others);
    if (!force && next === this.reported) return;
    this.reported = next;
    try {
      this.options.onChange(others);
    } catch {
      // a consumer error must not stop the registry
    }
  }
  stop(): void {
    if (!this.running) return;
    this.running = false;
    this.closeWatcher();
    if (this.timer) clearInterval(this.timer);
    this.timer = null;
    rmSync(join(this.dir, this.file), { force: true });
  }
  private entry(): WindowEntry {
    const { windowId, label, folders } = this.options;
    return { v: 1, windowId, pid: this.pid, label, folders: [...folders], startedAt: this.startedAt, heartbeatAt: this.now() };
  }
  private heartbeat(): void {
    const target = join(this.dir, this.file);
    const text = `${JSON.stringify(this.entry())}\n`;
    try {
      mkdirSync(this.dir, { recursive: true });
      const tmp = `${target}.${this.pid}.tmp`;
      writeFileSync(tmp, text, 'utf8');
      try {
        renameSync(tmp, target);
      } catch {
        // a reader holds the file open (Windows): write in place instead
        rmSync(tmp, { force: true });
        writeFileSync(target, text, 'utf8');
      }
    } catch {
      // the next heartbeat tries again
    }
  }
  /** Parses every entry; a file caught mid-write keeps its last good value. */
  private readAll(): WindowEntry[] {
    let names: string[] = [];
    try {
      names = readdirSync(this.dir).filter((n) => n.endsWith('.json'));
    } catch {
      return [];
    }
    const seen = new Map<string, WindowEntry>();
    for (const name of names) {
      try {
        const value: unknown = JSON.parse(readFileSync(join(this.dir, name), 'utf8'));
        if (isWindowEntry(value)) seen.set(name, value);
      } catch {
        const previous = this.lastGood.get(name);
        if (previous) seen.set(name, previous);
      }
    }
    this.lastGood = seen;
    return [...seen.values()];
  }
  private closeWatcher(): void {
    try {
      this.watcher?.close();
    } catch {
      // already closed
    }
    this.watcher = null;
  }
}
