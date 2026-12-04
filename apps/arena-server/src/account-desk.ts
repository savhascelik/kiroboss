import {
  AUTH_CHALLENGE_MS,
  authPayload,
  authPayloadV2,
  delegationPayload,
  pairClaimPayload,
  type ArenaErrorReason,
  type ClientMessage,
} from '@kiro-boss/protocol';
import type { BanList } from './bans.js';
import { verifyEd25519 } from './auth.js';
import type { HandleRegistry } from './handle-registry.js';
import type { PairingCodes } from './pairing.js';
import type { Peer } from './peer.js';
import type { Presence } from './presence.js';
import type { Profiles } from './profiles.js';
import type { IpLimits } from './rate-limit.js';
import type { ReplayGuard } from './replay.js';

type Of<T extends ClientMessage['t']> = Extract<ClientMessage, { t: T }>;
type Outcome = ArenaErrorReason | null;

export interface AccountDeskDeps {
  handles: HandleRegistry;
  bans: BanList;
  replay: ReplayGuard;
  codes: PairingCodes;
  profiles: Profiles;
  presence: Presence;
  ipLimits: IpLimits;
  now: () => number;
  /** A socket authenticated, or a handle's public state changed. */
  changed(handle: string): void;
}

/** Signed-message check: fresh timestamp, unused nonce, valid signature. The nonce is spent only when all pass. */
function checkSigned(replay: ReplayGuard, m: { nonce: string; ts: number; signature: string }, key: string, payload: string): Outcome {
  const verdict = replay.check(m.nonce, m.ts);
  if (verdict !== 'ok') return verdict;
  if (!verifyEd25519(key, payload, m.signature)) return 'auth-failed';
  replay.remember(m.nonce, m.ts);
  return null;
}

/** Identity: auth (v1 and v2), visibility and browser pairing. */
export class AccountDesk {
  constructor(private readonly deps: AccountDeskDeps) {}

  auth(peer: Peer, m: Of<'auth'>): Outcome {
    const { handles, bans, replay, ipLimits, profiles, presence, now } = this.deps;
    if (peer.handle) return 'bad-message';
    peer.legacy = m.v === 1;
    if (!ipLimits.allowAuth(peer.ip)) {
      peer.rateLimited();
      return null;
    }
    const t = now();
    // The server challenge is single-use per socket and goes stale after AUTH_CHALLENGE_MS.
    if (t - peer.helloAt > AUTH_CHALLENGE_MS) return 'stale';
    const failed =
      m.v === 1
        ? verifyEd25519(m.publicKey, authPayload(peer.nonce, m.handle), m.signature) ? null : 'auth-failed'
        : checkSigned(replay, m, m.publicKey, authPayloadV2(peer.nonce, m.nonce, m.ts, m.handle));
    if (failed) return failed;
    if (bans.isBanned(m.handle, m.publicKey)) return 'banned';
    const claim = handles.claim(m.handle, m.publicKey, t);
    if (claim !== 'owner' && claim !== 'delegate') return claim;
    if (bans.isBanned(null, handles.ownerKey(m.handle))) return 'banned';
    peer.handle = m.handle;
    peer.publicKey = m.publicKey;
    peer.role = claim;
    peer.color = m.color;
    profiles.seen(m.handle, m.color, t);
    presence.add(peer);
    peer.send({ t: 'welcome', peerId: peer.id, handle: m.handle, color: m.color });
    this.sendAccount(peer);
    this.deps.changed(m.handle);
    return null;
  }

  private sendAccount(peer: Peer): void {
    const handle = peer.handle!;
    peer.send({ t: 'account', handle, role: peer.role ?? 'owner', visibility: this.deps.profiles.visibility(handle) });
  }

  visibility(peer: Peer, m: Of<'visibility.set'>): Outcome {
    const handle = peer.handle!;
    this.deps.profiles.setVisibility(handle, m.visibility, this.deps.now());
    for (const p of this.deps.presence.peers(handle)) this.sendAccount(p);
    this.deps.changed(handle);
    return null;
  }

  begin(peer: Peer): Outcome {
    if (peer.role !== 'owner') return 'not-allowed';
    const { code, expiresAt } = this.deps.codes.begin(peer.handle!, this.deps.now());
    peer.send({ t: 'pair.code', pairCode: code, expiresAt });
    return null;
  }

  /** The owner signs the delegation for its pending code; only then can a browser claim it. */
  grant(peer: Peer, m: Of<'pair.grant'>): Outcome {
    const { codes, replay, now } = this.deps;
    if (peer.role !== 'owner' || !peer.publicKey) return 'not-allowed';
    const handle = peer.handle!;
    const pending = codes.pending(handle, m.pairCode, now());
    if (!pending) return 'pair-invalid';
    const failed = checkSigned(replay, m, peer.publicKey, delegationPayload(handle, m.pairCode, pending.expiresAt, m.nonce, m.ts));
    if (failed) return failed;
    if (!codes.grant(handle, m.pairCode, now())) return 'pair-invalid';
    peer.send({ t: 'pair.granted', pairCode: m.pairCode, expiresAt: pending.expiresAt });
    return null;
  }

  /** A browser (any socket, usually unauthenticated) claims a granted code with its own key. */
  claim(peer: Peer, m: Of<'pair.claim'>): Outcome {
    const { codes, replay, handles, bans, presence, ipLimits, now } = this.deps;
    if (!ipLimits.allowAuth(peer.ip)) {
      peer.rateLimited();
      return null;
    }
    const failed = checkSigned(replay, m, m.publicKey, pairClaimPayload(m.pairCode, m.publicKey, m.nonce, m.ts));
    if (failed) return failed;
    const handle = codes.claim(m.pairCode, now());
    if (!handle || bans.isBanned(handle, m.publicKey)) return 'pair-invalid';
    const delegate = handles.addDelegate(handle, m.publicKey, now());
    if (!delegate) return 'pair-invalid';
    peer.send({ t: 'pair.ok', handle, expiresAt: delegate.expiresAt });
    for (const p of presence.peers(handle)) if (p.role === 'owner') p.send({ t: 'pair.linked', delegate });
    return null;
  }

  list(peer: Peer): Outcome {
    if (peer.role !== 'owner') return 'not-allowed';
    peer.send({ t: 'pair.delegates', delegates: this.deps.handles.delegates(peer.handle!, this.deps.now()) });
    return null;
  }

  /** Revokes one delegate or all; their open sockets are closed. */
  revoke(peer: Peer, m: Of<'pair.revoke'>): Outcome {
    const { handles, presence } = this.deps;
    if (peer.role !== 'owner') return 'not-allowed';
    const handle = peer.handle!;
    const keys = new Set(handles.revoke(handle, m.id));
    for (const p of presence.peers(handle)) {
      if (p.role !== 'delegate' || !p.publicKey || !keys.has(p.publicKey)) continue;
      p.send({ t: 'error', reason: 'revoked' });
      p.close(4001, 'revoked');
    }
    return this.list(peer);
  }
}
