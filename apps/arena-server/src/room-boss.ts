import { ROOM_CAPACITY, type ServerMessage } from '@kiro-boss/protocol';
import { newId } from './peer.js';
/** Room boss rules from the design: it appears after 20 pulses with 2+ members and lives at most 90 s. */
export const ROOM_BOSS = {
  pulsesToSpawn: 20,
  minMembers: 2,
  hpPerMember: 30,
  maxHp: 240,
  maxHit: 40,
  lifeSeconds: 90,
} as const;
export interface BossRoom {
  readonly id: string;
  readonly memberIds: () => string[];
  broadcast(message: ServerMessage): void;
}
interface ActiveBoss {
  id: string;
  hp: number;
  maxHp: number;
  hitters: Set<string>;
  timer: ReturnType<typeof setTimeout>;
}
/** The shared boss of one room. The server owns its HP; clients only report damage. */
export class RoomBossState {
  private pulses = 0;
  private boss: ActiveBoss | null = null;
  constructor(
    private readonly room: BossRoom,
    private readonly lifeSeconds: number = ROOM_BOSS.lifeSeconds,
  ) {}
  /** Counts a pulse while no boss is up and spawns one when the room has earned it. */
  pulse(): void {
    if (this.boss) return;
    this.pulses += 1;
    const members = this.room.memberIds().length;
    if (this.pulses < ROOM_BOSS.pulsesToSpawn || members < ROOM_BOSS.minMembers) return;
    this.pulses = 0;
    const maxHp = Math.min(ROOM_BOSS.maxHp, ROOM_BOSS.hpPerMember * members);
    const id = newId('b');
    const timer = setTimeout(() => this.down(), this.lifeSeconds * 1000);
    timer.unref();
    this.boss = { id, hp: maxHp, maxHp, hitters: new Set(), timer };
    this.room.broadcast(this.announce()!);
  }
  /** The `room.boss` message for the live boss, for broadcasts and late joiners. */
  announce(): ServerMessage | null {
    const b = this.boss;
    return b ? { t: 'room.boss', bossId: b.id, hp: b.hp, maxHp: b.maxHp } : null;
  }
  /**
   * Applies damage a member reports. `damage` is already capped by the caller's
   * per-member budget; stale boss ids are ignored.
   */
  hit(peerId: string, bossId: string, damage: number): void {
    const b = this.boss;
    if (!b || b.id !== bossId || damage <= 0) return;
    b.hp = Math.max(0, b.hp - Math.min(ROOM_BOSS.maxHit, damage));
    b.hitters.add(peerId);
    this.room.broadcast({ t: 'room.bossHp', bossId: b.id, hp: b.hp });
    if (b.hp <= 0) this.down();
  }
  private down(): void {
    const b = this.boss;
    if (!b) return;
    clearTimeout(b.timer);
    this.boss = null;
    const present = new Set(this.room.memberIds());
    const by = [...b.hitters].filter((id) => present.has(id)).slice(0, ROOM_CAPACITY);
    this.room.broadcast({ t: 'room.bossDown', bossId: b.id, by });
  }
  dispose(): void {
    if (this.boss) clearTimeout(this.boss.timer);
    this.boss = null;
  }
}
