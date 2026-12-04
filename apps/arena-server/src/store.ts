import { mkdirSync, readFileSync, renameSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
/**
 * One JSON document on disk. Writes are debounced and atomic (tmp file, then
 * rename). Without a data dir the store keeps everything in memory.
 */
export class JsonStore<T> {
  private readonly file: string | null;
  private timer: ReturnType<typeof setTimeout> | null = null;
  private pending: T | null = null;
  constructor(
    dataDir: string | undefined,
    name: string,
    private readonly debounceMs = 1000,
  ) {
    this.file = dataDir ? join(dataDir, name) : null;
    if (dataDir) mkdirSync(dataDir, { recursive: true });
  }
  /** Reads the document. Returns `fallback` when the file is missing or broken. */
  load(fallback: T, guard: (value: unknown) => value is T): T {
    if (!this.file) return fallback;
    try {
      const value: unknown = JSON.parse(readFileSync(this.file, 'utf8'));
      return guard(value) ? value : fallback;
    } catch {
      return fallback;
    }
  }
  /** Schedules a write of `data`. A later call within the debounce window replaces it. */
  save(data: T): void {
    if (!this.file) return;
    this.pending = data;
    if (this.timer) return;
    this.timer = setTimeout(() => this.flush(), this.debounceMs);
    this.timer.unref();
  }
  /** Writes any pending document now. */
  flush(): void {
    if (this.timer) clearTimeout(this.timer);
    this.timer = null;
    if (!this.file || this.pending === null) return;
    const data = this.pending;
    this.pending = null;
    const tmp = `${this.file}.${process.pid}.tmp`;
    try {
      writeFileSync(tmp, JSON.stringify(data), 'utf8');
      renameSync(tmp, this.file);
    } catch {
      // A failed write keeps the in-memory state; the next change retries.
    }
  }
}
