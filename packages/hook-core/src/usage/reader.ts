import { closeSync, existsSync, openSync, readFileSync, readSync, readdirSync, realpathSync, statSync, type Stats } from 'node:fs';
import { homedir } from 'node:os';
import { join } from 'node:path';
import { USAGE_MARK, parseCliSession, parseSessionModel, parseUsageLine, sessionKey } from './parse.js';
/**
 * Read-only reader of the real credits Kiro records per turn on this machine:
 * `~/.kiro/sessions/<workspace-hash>/sess_<uuid>/messages.jsonl` (tailed by byte offset,
 * only usage_summary lines are decoded) and `~/.kiro/sessions/cli/<uuid>.json`.
 * Keeps only numbers and model ids; never writes, logs or sends anything.
 */
export interface SessionUsage {
  /** `sessionKey` of the session (hook id without the `sess_` prefix). */
  session: string;
  at: number;
  credits: number;
}
export interface UsageReaderOptions {
  home?: string;
  /** Files last written before this time hold no turn of interest and are skipped. */
  since: number;
  /** Bytes read per poll at most, so a long backlog never blocks the host. */
  maxBytesPerPoll?: number;
  /** Full directory rescan interval. */
  rescanMs?: number;
}
interface Tail {
  kind: 'ide' | 'cli';
  file: string;
  modelFile: string;
  offset: number;
  carry: Buffer | null;
  /** Inside a line too long to be a usage line: drop bytes up to the next newline. */
  skipping: boolean;
  mtime: number;
  size: number;
  turns: number;
  model: string | null;
  modelMtime: number;
}
const MAX_LINE = 256 * 1024;
const MAX_CLI_FILE = 32 * 1024 * 1024;
const CHUNK = 1024 * 1024;
const LOCATE_EVERY_MS = 5_000;
const MARK = Buffer.from(USAGE_MARK);
function stat(path: string): Stats | null {
  try {
    return statSync(path);
  } catch {
    return null;
  }
}
function list(dir: string): string[] {
  try {
    return readdirSync(dir);
  } catch {
    return [];
  }
}
export class SessionUsageReader {
  private readonly home: string;
  private readonly since: number;
  private readonly maxBytes: number;
  private readonly rescanMs: number;
  private root: string | null = null;
  private readonly tails = new Map<string, Tail>();
  private readonly located = new Map<string, number>();
  private lastScan = Number.NEGATIVE_INFINITY;
  constructor(options: UsageReaderOptions) {
    this.home = options.home ?? homedir();
    this.since = options.since;
    this.maxBytes = options.maxBytesPerPoll ?? 16 * 1024 * 1024;
    this.rescanMs = options.rescanMs ?? 30_000;
  }
  /** True once any local session record was found. */
  get available(): boolean {
    return this.tails.size > 0;
  }
  /** True when the session's record exists, so its real credits will arrive. */
  has(sessionId: string, now = Date.now()): boolean {
    const key = sessionKey(sessionId);
    if (this.tails.has(key)) return true;
    if (now - (this.located.get(key) ?? Number.NEGATIVE_INFINITY) < LOCATE_EVERY_MS) return false;
    this.located.set(key, now);
    const root = this.resolveRoot();
    if (!root) return false;
    for (const dir of list(root)) {
      if (dir === 'cli') this.add('cli', key, join(root, dir, `${key}.json`), null, true);
      else this.add('ide', key, join(root, dir, `sess_${key}`, 'messages.jsonl'), join(root, dir, `sess_${key}`, 'session.json'), true);
      if (this.tails.has(key)) return true;
    }
    return false;
  }
  /** The real model of the session, when its record names one. */
  modelOf(sessionId: string): string | null {
    const tail = this.has(sessionId) ? this.tails.get(sessionKey(sessionId)) : undefined;
    if (!tail) return null;
    const st = stat(tail.modelFile);
    if (!st || st.mtimeMs === tail.modelMtime) return tail.model;
    tail.modelMtime = st.mtimeMs;
    if (tail.kind === 'ide') tail.model = this.readText(tail.modelFile, MAX_LINE, parseSessionModel) ?? tail.model;
    else this.readCli(tail, []);
    return tail.model;
  }
  /** New turns since the previous poll. */
  poll(now = Date.now()): SessionUsage[] {
    if (now - this.lastScan >= this.rescanMs) this.rescan(now);
    const out: SessionUsage[] = [];
    let budget = this.maxBytes;
    for (const [key, tail] of this.tails) {
      if (budget <= 0) break;
      budget -= tail.kind === 'ide' ? this.readIde(key, tail, budget, out) : this.readCli(tail, out, key);
    }
    return out;
  }
  private resolveRoot(): string | null {
    if (this.root) return this.root;
    const root = join(this.home, '.kiro', 'sessions');
    try {
      if (existsSync(root)) this.root = realpathSync.native(root);
    } catch {
      this.root = null;
    }
    return this.root;
  }
  private rescan(now: number): void {
    this.lastScan = now;
    const root = this.resolveRoot();
    if (!root) return;
    for (const dir of list(root)) {
      const base = join(root, dir);
      if (dir === 'cli') {
        for (const name of list(base)) if (name.endsWith('.json')) this.add('cli', name.slice(0, -5), join(base, name), null, false);
        continue;
      }
      for (const name of list(base)) {
        if (name.startsWith('sess_')) this.add('ide', sessionKey(name), join(base, name, 'messages.jsonl'), join(base, name, 'session.json'), false);
      }
    }
  }
  private add(kind: Tail['kind'], key: string, file: string, modelFile: string | null, any: boolean): void {
    if (this.tails.has(key)) return;
    const st = stat(file);
    if (!st?.isFile() || (!any && st.mtimeMs < this.since)) return;
    this.tails.set(key, { kind, file, modelFile: modelFile ?? file, offset: 0, carry: null, skipping: false, mtime: -1, size: -1, turns: 0, model: null, modelMtime: -1 });
  }
  private readIde(key: string, tail: Tail, budget: number, out: SessionUsage[]): number {
    const st = stat(tail.file);
    if (!st) return 0;
    if (st.size < tail.offset) Object.assign(tail, { offset: 0, carry: null, skipping: false });
    const want = Math.min(st.size - tail.offset, budget);
    if (want <= 0) return 0;
    let fd: number;
    try {
      fd = openSync(tail.file, 'r');
    } catch {
      return 0;
    }
    let read = 0;
    try {
      const buf = Buffer.allocUnsafe(Math.min(want, CHUNK));
      while (read < want) {
        const n = readSync(fd, buf, 0, Math.min(buf.length, want - read), tail.offset);
        if (n <= 0) break;
        tail.offset += n;
        read += n;
        this.scan(key, tail, buf.subarray(0, n), st.mtimeMs, out);
      }
    } catch {
      // unreadable for now: try again on the next poll
    } finally {
      closeSync(fd);
    }
    if (tail.offset >= st.size) this.flushCarry(key, tail, st.mtimeMs, out);
    return read;
  }
  private scan(key: string, tail: Tail, chunk: Buffer, mtime: number, out: SessionUsage[]): void {
    let start = 0;
    for (let nl = chunk.indexOf(10, start); nl >= 0; nl = chunk.indexOf(10, start)) {
      const piece = chunk.subarray(start, nl);
      start = nl + 1;
      if (tail.skipping) {
        tail.skipping = false;
        tail.carry = null;
        continue;
      }
      const line = tail.carry ? Buffer.concat([tail.carry, piece]) : piece;
      tail.carry = null;
      this.take(key, line, mtime, out);
    }
    if (start >= chunk.length || tail.skipping) return;
    const rest = chunk.subarray(start);
    if ((tail.carry?.length ?? 0) + rest.length > MAX_LINE) {
      tail.carry = null;
      tail.skipping = true;
    } else {
      tail.carry = Buffer.concat(tail.carry ? [tail.carry, rest] : [rest]);
    }
  }
  /** A complete usage line at the end of the file is taken now; the rest of its line, if any, is skipped. */
  private flushCarry(key: string, tail: Tail, mtime: number, out: SessionUsage[]): void {
    if (!tail.carry || tail.carry.indexOf(MARK) < 0) return;
    const usage = parseUsageLine(tail.carry.toString('utf8'), mtime);
    if (!usage) return;
    out.push({ session: key, ...usage });
    tail.carry = null;
    tail.skipping = true;
  }
  private take(key: string, line: Buffer, mtime: number, out: SessionUsage[]): void {
    if (line.length > MAX_LINE || line.indexOf(MARK) < 0) return;
    const usage = parseUsageLine(line.toString('utf8'), mtime);
    if (usage) out.push({ session: key, ...usage });
  }
  private readCli(tail: Tail, out: SessionUsage[], key?: string): number {
    const st = stat(tail.file);
    if (!st || (st.mtimeMs === tail.mtime && st.size === tail.size)) return 0;
    tail.mtime = st.mtimeMs;
    tail.size = st.size;
    tail.modelMtime = st.mtimeMs;
    const session = this.readText(tail.file, MAX_CLI_FILE, (text) => parseCliSession(text, st.mtimeMs));
    if (!session) return st.size;
    tail.model = session.model ?? tail.model;
    if (key) for (const turn of session.turns.slice(tail.turns)) if (turn.credits > 0) out.push({ session: key, ...turn });
    // Only polls advance the turn count, so a model lookup never swallows new turns.
    if (key) tail.turns = session.turns.length;
    else tail.mtime = -1;
    return st.size;
  }
  private readText<T>(file: string, max: number, parse: (text: string) => T | null): T | null {
    try {
      const st = statSync(file);
      return st.size > max ? null : parse(readFileSync(file, 'utf8'));
    } catch {
      return null;
    }
  }
}
