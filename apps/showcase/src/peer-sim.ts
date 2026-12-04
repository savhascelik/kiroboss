import { drainRoomHits, type GameEngine } from '@kiro-boss/game-engine';
import { ONLINE_COLORS, STRIKE_STYLES, TOOL_CATEGORIES, type ToolCategory } from '@kiro-boss/protocol';
const HANDLES = ['mira', 'oren', 'sol', 'ines', 'kai', 'lune', 'tao'];
const PULSES_PER_BOSS = 14;
interface SimPeer {
  peerId: string;
  handle: string;
  next: number;
}
/**
 * `?peers=N`: a few remote spirits without any network. They pulse like online
 * developers and share a room boss whose HP this class plays the server for.
 */
export class PeerSim {
  readonly peers: SimPeer[] = [];
  private seed = 7;
  private pulses = 0;
  private boss: { id: string; hp: number; maxHp: number } | null = null;
  private bosses = 0;
  private hitClock = 0;
  constructor(private readonly engine: GameEngine, count: number) {
    const colors = ONLINE_COLORS.filter((c) => c !== 'violet');
    for (let i = 0; i < Math.min(count, HANDLES.length); i++) {
      const peer = { peerId: `psim${String(i + 1).padStart(4, '0')}`, handle: HANDLES[i]!, next: 1 + i * 0.7 };
      this.peers.push(peer);
      engine.peer({ type: 'spiritJoin', peerId: peer.peerId, handle: peer.handle, color: colors[i % colors.length]!, style: STRIKE_STYLES[i % STRIKE_STYLES.length]! });
    }
  }
  private rand(): number {
    this.seed = (Math.imul(this.seed, 1664525) + 1013904223) >>> 0;
    return this.seed / 4294967296;
  }
  handleOf(peerId: string): string | null {
    return this.peers.find((p) => p.peerId === peerId)?.handle ?? null;
  }
  update(dt: number): void {
    const world = this.engine.world;
    if (!world.running || this.peers.length === 0) return;
    for (const peer of this.peers) {
      peer.next -= dt;
      if (peer.next > 0) continue;
      peer.next = 1.8 + this.rand() * 1.6;
      const category: ToolCategory = TOOL_CATEGORIES[Math.floor(this.rand() * TOOL_CATEGORIES.length)]!;
      this.engine.peer({ type: 'spiritPulse', peerId: peer.peerId, category });
      this.pulses += 1;
    }
    if (!this.boss && this.pulses >= PULSES_PER_BOSS) {
      this.pulses = 0;
      this.bosses += 1;
      const maxHp = Math.min(240, 30 * (this.peers.length + 1));
      this.boss = { id: `bpreview${this.bosses}`, hp: maxHp, maxHp };
      this.engine.peer({ type: 'roomBoss', bossId: this.boss.id, hp: maxHp, maxHp });
    }
    this.hitClock += dt;
    if (this.hitClock < 0.5) return;
    this.hitClock = 0;
    const boss = this.boss;
    const hits = drainRoomHits(world);
    if (!boss) return;
    const local = hits.filter((h) => h.bossId === boss.id).reduce((sum, h) => sum + Math.min(40, h.damage), 0);
    // The other developers hit it on their own fields, too.
    const remote = Math.round(this.peers.length * (1 + this.rand() * 1.5));
    boss.hp = Math.max(0, boss.hp - local - remote);
    if (boss.hp > 0) this.engine.peer({ type: 'roomBossHp', bossId: boss.id, hp: boss.hp });
    else {
      this.engine.peer({ type: 'roomBossDown', bossId: boss.id });
      this.boss = null;
    }
  }
}
