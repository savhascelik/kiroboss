// Placeholder bodies for the stream reader, tail and prune. The hook track replaces them.
import type { KiroEvent } from '@kiro-boss/protocol';
import { bossPaths } from './paths.js';

export interface ReadResult {
  events: KiroEvent[];
  offset: number;
}

/** Reads whole lines from `offset`. A file shorter than `offset` restarts at 0. */
export function readFrom(_file: string, offset: number): ReadResult {
  return { events: [], offset };
}

export interface StreamTailOptions {
  onEvents(events: KiroEvent[]): void;
  home?: string;
  /** Default true for files present at start. */
  startAtEnd?: boolean;
  /** Default 1500. */
  pollMs?: number;
}

/** Tails every stream file by byte offset. */
export class StreamTail {
  readonly dir: string;

  constructor(private readonly options: StreamTailOptions) {
    this.dir = bossPaths(options.home).streamDir;
  }

  start(): void {}

  /** Re-reads now (a file watcher saw a change). */
  poke(): void {}

  stop(): void {}
}

export interface PruneOptions {
  /** Default 7. */
  maxAgeDays?: number;
  /** Default 200. */
  maxFiles?: number;
  now?: number;
}

/** Deletes old stream files of this extension only. Returns the deleted paths. */
export function pruneStream(_home?: string, _options?: PruneOptions): string[] {
  return [];
}
