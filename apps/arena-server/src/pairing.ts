import { randomInt } from 'node:crypto';
import { PAIR_CODE_ALPHABET, PAIR_CODE_TTL_MS } from '@kiro-boss/protocol';

interface PendingCode {
  handle: string;
  expiresAt: number;
  /** Set once the owner signed the delegation for this code. */
  granted: boolean;
}

export function newPairCode(): string {
  let code = '';
  for (let i = 0; i < 8; i++) {
    if (i === 4) code += '-';
    code += PAIR_CODE_ALPHABET[randomInt(PAIR_CODE_ALPHABET.length)];
  }
  return code;
}

/**
 * One-time pairing codes (in memory only). An owner asks for a code, signs a
 * delegation for it, and the first browser that claims it before it expires
 * becomes a delegate. One live code per handle; a new one replaces it.
 */
export class PairingCodes {
  private readonly codes = new Map<string, PendingCode>();
  constructor(private readonly ttlMs = PAIR_CODE_TTL_MS) {}

  begin(handle: string, now: number): { code: string; expiresAt: number } {
    this.sweep(now);
    for (const [code, p] of this.codes) if (p.handle === handle) this.codes.delete(code);
    let code = newPairCode();
    while (this.codes.has(code)) code = newPairCode();
    const expiresAt = now + this.ttlMs;
    this.codes.set(code, { handle, expiresAt, granted: false });
    return { code, expiresAt };
  }

  /** The pending, ungranted code of `handle`, or null. */
  pending(handle: string, code: string, now: number): { expiresAt: number } | null {
    const p = this.codes.get(code);
    return p && p.handle === handle && !p.granted && p.expiresAt > now ? { expiresAt: p.expiresAt } : null;
  }

  grant(handle: string, code: string, now: number): boolean {
    const p = this.codes.get(code);
    if (!p || p.handle !== handle || p.granted || p.expiresAt <= now) return false;
    p.granted = true;
    return true;
  }

  /** A granted, live code's handle; the code is used up either way it is found. */
  claim(code: string, now: number): string | null {
    const p = this.codes.get(code);
    if (!p) return null;
    if (!p.granted) return null;
    this.codes.delete(code);
    return p.expiresAt > now ? p.handle : null;
  }

  sweep(now: number): void {
    for (const [code, p] of this.codes) if (p.expiresAt <= now) this.codes.delete(code);
  }
}
