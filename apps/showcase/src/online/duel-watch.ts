import { createRemoteDuel, type DuelSession, type World } from '@kiro-boss/game-engine';
import { GHOST_HANDLE, type DuelResult, type DuelStartMessage, type WatchServerMessage, type WatchSide } from '@kiro-boss/protocol';

type DuelPacket = Extract<WatchServerMessage, { t: 'watch.duel' }>;
/** A placeholder peer id: spectators never address either side. */
const SPECTATOR_PEER = 'pspectator';

/**
 * A live duel seen read-only. It mirrors the server's own snapshots (the exact
 * frames the players get) and never sends input. The camera sits behind side 0;
 * both sides keep their own color and @handle.
 */
export class DuelWatch {
  readonly duelId: string;
  readonly sides: [WatchSide, WatchSide];
  private readonly session: DuelSession;
  private ended: DuelResult | null = null;
  constructor(first: DuelPacket) {
    this.duelId = first.duelId;
    this.sides = first.sides;
    const [a, b] = first.sides;
    const ghost = b.handle === GHOST_HANDLE;
    const start: DuelStartMessage = {
      t: 'duel.start',
      duelId: first.duelId,
      seed: first.seed,
      you: 0,
      opponent: ghost ? { kind: 'ghost', handle: GHOST_HANDLE, color: b.color } : { kind: 'player', peerId: SPECTATOR_PEER, handle: b.handle, color: b.color },
      weapons: first.weapons,
    };
    this.session = createRemoteDuel(start, () => {});
    // The near side is a player too, not "you": give it its own color and label.
    const near = this.session.world.heroes.find((h) => h.sessionId === 'duel:you');
    if (near) Object.assign(near, { spirit: a.color, label: `@${a.handle}` });
    this.apply(first);
  }
  get world(): World {
    return this.session.world;
  }
  get hud(): DuelSession['hud'] {
    return this.session.hud;
  }
  get weapons(): DuelSession['weapons'] {
    return this.session.weapons;
  }
  get result(): DuelResult | null {
    return this.ended ?? this.session.result;
  }
  apply(packet: DuelPacket): void {
    if (packet.duelId !== this.duelId) return;
    for (const frame of packet.frames) this.session.applySnapshot(frame);
    if (packet.result && !this.ended) {
      this.ended = packet.result;
      this.session.finish(packet.result);
    }
  }
  update(dt: number): void {
    this.session.advance(dt);
  }
}
