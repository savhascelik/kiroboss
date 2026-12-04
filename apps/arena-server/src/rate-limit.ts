/** Limits the server enforces. Every value can be overridden through `ArenaServerOptions.limits`. */
export interface RateLimits {
  /** Messages per second per socket, and the burst on top. */
  messagesPerSecond: number;
  messageBurst: number;
  /** `field.pulse` and `field.hit` messages per second per member. */
  pulsesPerSecond: number;
  hitsPerSecond: number;
  /** Room boss damage a member may deal per second. */
  hitDamagePerSecond: number;
  /** Minimum seconds between `duel.request` and between `score.submit` messages. 0 disables. */
  duelRequestSeconds: number;
  scoreSubmitSeconds: number;
  /** `auth` attempts per minute per IP. */
  authPerMinute: number;
  /** Open sockets per IP. */
  socketsPerIp: number;
  /** Limit violations inside `strikeWindowSeconds` that close the socket with 1008. */
  strikesToClose: number;
  strikeWindowSeconds: number;
  /** Spectator sockets per IP and in total (0 disables the total cap). */
  watchSocketsPerIp: number;
  watchSockets: number;
  /** Spectator frames per second and burst; going over closes the socket. */
  watchMessagesPerSecond: number;
  watchMessageBurst: number;
  /** Public HTTP API requests per IP per minute, and reports per IP per hour. */
  apiPerMinute: number;
  reportsPerHour: number;
}
export const DEFAULT_LIMITS: Readonly<RateLimits> = {
  messagesPerSecond: 20,
  messageBurst: 40,
  pulsesPerSecond: 4,
  hitsPerSecond: 4,
  hitDamagePerSecond: 60,
  duelRequestSeconds: 5,
  scoreSubmitSeconds: 10,
  authPerMinute: 5,
  socketsPerIp: 4,
  strikesToClose: 3,
  strikeWindowSeconds: 10,
  watchSocketsPerIp: 6,
  watchSockets: 2000,
  watchMessagesPerSecond: 4,
  watchMessageBurst: 8,
  apiPerMinute: 60,
  reportsPerHour: 6,
};
export function resolveLimits(overrides: Partial<RateLimits> = {}): RateLimits {
  const limits = { ...DEFAULT_LIMITS };
  for (const key of Object.keys(DEFAULT_LIMITS) as Array<keyof RateLimits>) {
    const value = overrides[key];
    if (typeof value === 'number' && Number.isFinite(value) && value >= 0) limits[key] = value;
  }
  return limits;
}
export type Clock = () => number;
/** Classic token bucket. `rate` tokens per second refill up to `capacity`. A rate of 0 means unlimited. */
export class TokenBucket {
  private tokens: number;
  private last: number;
  constructor(
    private readonly rate: number,
    private readonly capacity: number,
    private readonly now: Clock,
  ) {
    this.tokens = capacity;
    this.last = now();
  }
  private refill(): void {
    const t = this.now();
    this.tokens = Math.min(this.capacity, this.tokens + ((t - this.last) / 1000) * this.rate);
    this.last = t;
  }
  /** Takes `amount` tokens when available. */
  take(amount = 1): boolean {
    if (this.rate <= 0) return true;
    this.refill();
    if (this.tokens < amount) return false;
    this.tokens -= amount;
    return true;
  }
  /** Takes as many tokens as are available, up to `amount`, and returns how many it took. */
  takeUpTo(amount: number): number {
    if (this.rate <= 0) return amount;
    this.refill();
    const taken = Math.max(0, Math.min(amount, Math.floor(this.tokens)));
    this.tokens -= taken;
    return taken;
  }
}
/** A bucket that allows one action every `seconds`. */
export function intervalBucket(seconds: number, now: Clock): TokenBucket {
  return new TokenBucket(seconds > 0 ? 1 / seconds : 0, 1, now);
}
/** Per-socket limits. */
export class PeerLimits {
  readonly messages: TokenBucket;
  readonly pulses: TokenBucket;
  readonly hits: TokenBucket;
  readonly hitDamage: TokenBucket;
  readonly duelRequests: TokenBucket;
  readonly scores: TokenBucket;
  private strikes: number[] = [];
  constructor(
    private readonly limits: RateLimits,
    private readonly now: Clock,
  ) {
    this.messages = new TokenBucket(limits.messagesPerSecond, limits.messageBurst, now);
    this.pulses = new TokenBucket(limits.pulsesPerSecond, limits.pulsesPerSecond, now);
    this.hits = new TokenBucket(limits.hitsPerSecond, limits.hitsPerSecond, now);
    this.hitDamage = new TokenBucket(limits.hitDamagePerSecond, limits.hitDamagePerSecond, now);
    this.duelRequests = intervalBucket(limits.duelRequestSeconds, now);
    this.scores = intervalBucket(limits.scoreSubmitSeconds, now);
  }
  /** Records one violation. Returns true when the socket must be closed. */
  strike(): boolean {
    const t = this.now();
    const windowMs = this.limits.strikeWindowSeconds * 1000;
    this.strikes = this.strikes.filter((at) => t - at < windowMs);
    this.strikes.push(t);
    return this.limits.strikesToClose > 0 && this.strikes.length >= this.limits.strikesToClose;
  }
}
/** One token bucket per IP, forgotten after `idleMs` without use. */
export class IpBuckets {
  private readonly buckets = new Map<string, { bucket: TokenBucket; at: number }>();
  constructor(
    private readonly perSecond: number,
    private readonly capacity: number,
    private readonly now: Clock,
    private readonly idleMs = 3600_000,
  ) {}

  take(ip: string): boolean {
    let entry = this.buckets.get(ip);
    if (!entry) {
      if (this.buckets.size > 50_000) this.sweep();
      entry = { bucket: new TokenBucket(this.perSecond, this.capacity, this.now), at: 0 };
      this.buckets.set(ip, entry);
    }
    entry.at = this.now();
    return entry.bucket.take();
  }

  sweep(): void {
    const t = this.now();
    for (const [ip, entry] of this.buckets) if (t - entry.at > this.idleMs) this.buckets.delete(ip);
  }
}

/** Per-IP socket count and auth attempts. */
export class IpLimits {
  private readonly sockets = new Map<string, number>();
  private readonly auth = new Map<string, { bucket: TokenBucket; at: number }>();
  constructor(
    private readonly limits: RateLimits,
    private readonly now: Clock,
  ) {}
  /** Reserves a socket slot for `ip`. Returns false when the IP is at its cap. */
  open(ip: string): boolean {
    const count = this.sockets.get(ip) ?? 0;
    if (this.limits.socketsPerIp > 0 && count >= this.limits.socketsPerIp) return false;
    this.sockets.set(ip, count + 1);
    return true;
  }
  close(ip: string): void {
    const count = (this.sockets.get(ip) ?? 1) - 1;
    if (count <= 0) this.sockets.delete(ip);
    else this.sockets.set(ip, count);
  }
  allowAuth(ip: string): boolean {
    let entry = this.auth.get(ip);
    if (!entry) {
      entry = { bucket: new TokenBucket(this.limits.authPerMinute / 60, this.limits.authPerMinute, this.now), at: 0 };
      this.auth.set(ip, entry);
    }
    entry.at = this.now();
    return entry.bucket.take();
  }
  /** Drops auth buckets unused for a minute (they have refilled by then), so the map stays small. */
  sweep(): void {
    const t = this.now();
    for (const [ip, entry] of this.auth) if (t - entry.at > 60_000) this.auth.delete(ip);
  }
}
