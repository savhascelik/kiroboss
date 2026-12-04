// Placeholder bodies for the window registry. The hook track replaces them.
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

/** Registers this window in <home>/.kiro/kiro-boss/windows/ and watches the others. */
export class WindowRegistry {
  readonly dir: string;

  constructor(private readonly options: WindowRegistryOptions) {
    this.dir = bossPaths(options.home).windowsDir;
  }

  start(): void {}

  /** Live entries of other windows. */
  others(): WindowEntry[] {
    return [];
  }

  /** True when this window started first among the live ones. */
  isEldest(): boolean {
    return true;
  }

  stop(): void {}
}
