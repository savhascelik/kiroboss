// Placeholder for the arena server entry point. The arena track replaces the body.
export interface RateLimits {
  [name: string]: number;
}
export interface ArenaServerOptions {
  port?: number;
  host?: string;
  staticDir?: string;
  dataDir?: string;
  trustProxy?: boolean;
  limits?: Partial<RateLimits>;
  /** Sim ticks multiplier for tests. */
  duelSpeed?: number;
}
export interface ArenaServer {
  readonly port: number;
  close(): Promise<void>;
}
export async function createArenaServer(_options: ArenaServerOptions = {}): Promise<ArenaServer> {
  throw new Error('arena server not implemented');
}
