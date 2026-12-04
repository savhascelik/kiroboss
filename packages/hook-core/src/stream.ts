import { closeSync, mkdirSync, openSync, readdirSync, readSync, realpathSync, rmSync, statSync, watch, type FSWatcher } from 'node:fs';
import { join } from 'node:path';
import { parseEventLine, type KiroEvent } from '@kiro-boss/protocol';
import { bossPaths } from './paths.js';

/** Bytes read from one file per call; the rest follows on the next read. */
const MAX_READ_BYTES = 4 * 1024 * 1024;
const STREAM_FILE = /\.jsonl$/;

export interface ReadResult {
  events: KiroEvent[];
  offset: number;
}
/** Reads whole lines from `offset`. A file shorter than `offset` restarts at 0. */
export function readFrom(file: string, offset: number): ReadResult {
  let fd: number | null = null;
  try {
    const size = statSync(file).size;
    let start = size < offset ? 0 : offset;
    if (size === start) return { events: [], offset: start };
    const length = Math.min(size - start, MAX_READ_BYTES);
    const buffer = Buffer.alloc(length);
    fd = openSync(file, 'r');
    const read = readSync(fd, buffer, 0, length, start);
    const end = buffer.subarray(0, read).lastIndexOf(10);
    if (end === -1) {
      // A single line larger than the read window can never complete: skip it.
      return { events: [], offset: read === MAX_READ_BYTES ? start + read : start };
    }
    const events: KiroEvent[] = [];
    for (const line of buffer.toString('utf8', 0, end).split('\n')) {
      const event = parseEventLine(line);
      if (event) events.push(event);
    }
    start += end + 1;
    return { events, offset: start };
  } catch (error) {
    const missing = (error as NodeJS.ErrnoException).code === 'ENOENT';
    return { events: [], offset: missing ? 0 : offset };
  } finally {
    if (fd !== null) closeSync(fd);
  }
}

export interface StreamTailOptions {
  onEvents(events: KiroEvent[]): void;
  home?: string;
  /** Default true for files present at start. */
  startAtEnd?: boolean;
  /** Default 1500. */
  pollMs?: number;
}

function listStreamFiles(dir: string): string[] {
  try {
    return readdirSync(dir).filter((name) => STREAM_FILE.test(name));
  } catch {
    return [];
  }
}

/**
 * Tails every stream file by byte offset. A folder watcher (on the native real path)
 * triggers reads at once; a poll timer covers missed or unsupported watch events.
 */
export class StreamTail {
  readonly dir: string;
  private readonly offsets = new Map<string, number>();
  private watcher: FSWatcher | null = null;
  private timer: ReturnType<typeof setInterval> | null = null;
  private watchDir: string;
  private running = false;
  constructor(private readonly options: StreamTailOptions) {
    this.dir = bossPaths(options.home).streamDir;
    this.watchDir = this.dir;
  }
  start(): void {
    if (this.running) return;
    this.running = true;
    try {
      mkdirSync(this.dir, { recursive: true });
      this.watchDir = realpathSync.native(this.dir);
    } catch {
      this.watchDir = this.dir;
    }
    const atEnd = this.options.startAtEnd ?? true;
    for (const name of listStreamFiles(this.watchDir)) {
      let size = 0;
      try {
        size = statSync(join(this.watchDir, name)).size;
      } catch {
        continue;
      }
      this.offsets.set(name, atEnd ? size : 0);
    }
    try {
      this.watcher = watch(this.watchDir, () => this.poke());
      this.watcher.on('error', () => this.closeWatcher());
    } catch {
      this.watcher = null;
    }
    this.timer = setInterval(() => this.poke(), this.options.pollMs ?? 1500);
    this.timer.unref?.();
    this.poke();
  }
  /** Re-reads now (a file watcher saw a change). */
  poke(): void {
    if (!this.running) return;
    const names = listStreamFiles(this.watchDir);
    const present = new Set(names);
    for (const name of [...this.offsets.keys()]) if (!present.has(name)) this.offsets.delete(name);
    const events: KiroEvent[] = [];
    for (const name of names) {
      const result = readFrom(join(this.watchDir, name), this.offsets.get(name) ?? 0);
      this.offsets.set(name, result.offset);
      events.push(...result.events);
    }
    if (events.length === 0) return;
    events.sort((a, b) => a.at - b.at);
    try {
      this.options.onEvents(events);
    } catch {
      // a consumer error must not stop the tail
    }
  }
  stop(): void {
    this.running = false;
    this.closeWatcher();
    if (this.timer) clearInterval(this.timer);
    this.timer = null;
    this.offsets.clear();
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

export interface PruneOptions {
  /** Default 7. */
  maxAgeDays?: number;
  /** Default 200. */
  maxFiles?: number;
  now?: number;
}
/** Deletes old stream files of this extension only. Returns the deleted paths. */
export function pruneStream(home?: string, options: PruneOptions = {}): string[] {
  const dir = bossPaths(home).streamDir;
  const now = options.now ?? Date.now();
  const cutoff = now - (options.maxAgeDays ?? 7) * 86_400_000;
  const maxFiles = options.maxFiles ?? 200;
  const files: Array<{ path: string; mtime: number }> = [];
  for (const name of listStreamFiles(dir)) {
    const path = join(dir, name);
    try {
      const info = statSync(path);
      if (info.isFile()) files.push({ path, mtime: info.mtimeMs });
    } catch {
      // vanished meanwhile
    }
  }
  files.sort((a, b) => b.mtime - a.mtime);
  const doomed = files.filter((file, index) => file.mtime < cutoff || index >= maxFiles);
  const deleted: string[] = [];
  for (const file of doomed) {
    try {
      rmSync(file.path, { force: true });
      deleted.push(file.path);
    } catch {
      // in use; try again next activation
    }
  }
  return deleted;
}
