import { spiritForSession, type SpiritColor, type StrikeStyle, type ToolCategory } from '@kiro-boss/protocol';
import { newHeroCombat } from './actor-factory.js';
import { releaseStolen } from './attacks/theft.js';
import { harvestFoe } from './combat.js';
import { range } from './rng.js';
import { restyle } from './show/words.js';
import { spawnFoe } from './spawn.js';
import { PULSES_PER_SPIRIT } from './tuning.js';
import type { Hero, Vec2, World } from './types.js';
import { allocId, emit, leadHero } from './world.js';
/** Presence of other local windows and online peers, plus the shared room boss. */
export type PeerInput =
  /** folder: local-only workspace folder basename of that window. */
  | { type: 'windowJoin'; windowId: string; folder?: string | null }
  | { type: 'windowLeave'; windowId: string }
  | { type: 'spiritJoin'; peerId: string; handle: string; color: SpiritColor; style: StrikeStyle }
  | { type: 'spiritState'; peerId: string; style: StrikeStyle }
  | { type: 'spiritPulse'; peerId: string; category: ToolCategory }
  | { type: 'spiritLeave'; peerId: string }
  | { type: 'roomBoss'; bossId: string; hp: number; maxHp: number }
  | { type: 'roomBossHp'; bossId: string; hp: number }
  | { type: 'roomBossDown'; bossId: string };
/** Session id prefix of a resting presence hero for another open window. */
export const WINDOW_PREFIX = 'win:';
const PEER_PREFIX = 'peer:';
export function isPresenceHero(hero: Hero): boolean {
  return hero.sessionId.startsWith(WINDOW_PREFIX);
}
function near(world: World, around: Vec2 | null, min: number, max: number): Vec2 {
  const origin = around ?? leadHero(world)?.pos ?? { x: 0, z: 0 };
  const angle = range(world.rng, 0, Math.PI * 2);
  const dist = range(world.rng, min, max);
  return { x: origin.x + Math.sin(angle) * dist, z: origin.z + Math.cos(angle) * dist };
}
function addHero(world: World, sessionId: string, style: StrikeStyle, look: Pick<Hero, 'spirit' | 'label' | 'folder' | 'peerId'>): Hero {
  const existing = world.heroes.find((h) => h.sessionId === sessionId);
  if (existing) {
    if (existing.action === 'leave') existing.action = 'idle';
    Object.assign(existing, look);
    restyle(world, existing, style);
    return existing;
  }
  const hero: Hero = {
    id: allocId(world),
    sessionId,
    role: 'window',
    style,
    pos: near(world, null, 3, 4.5),
    vel: { x: 0, z: 0 },
    facing: 0,
    action: 'idle',
    actionT: 0,
    dashCooldown: 0,
    targetId: null,
    empowered: 0,
    strikes: 0,
    hitDone: false,
    // A resting world does not step heroes, so arrivals then appear at once instead of fading in.
    presence: world.timeScale > 0 ? 0 : 1,
    ...look,
    combat: newHeroCombat(),
  };
  world.heroes.push(hero);
  emit(world, { type: 'heroJoin', heroId: hero.id });
  return hero;
}
function leave(world: World, sessionId: string): void {
  const hero = world.heroes.find((h) => h.sessionId === sessionId);
  if (!hero || hero.action === 'leave') return;
  hero.action = 'leave';
  hero.actionT = 0;
  hero.targetId = null;
  emit(world, { type: 'heroLeave', heroId: hero.id });
  if (world.timeScale <= 0) world.heroes = world.heroes.filter((h) => h !== hero);
}
function pulse(world: World, peerId: string, category: ToolCategory): void {
  const hero = heroByPeer(world, peerId);
  if (!hero || hero.action === 'leave') return;
  const alive = world.foes.filter((f) => f.pulsePeer === peerId && f.phase !== 'dying').length;
  if (alive >= PULSES_PER_SPIRIT) return;
  const foe = spawnFoe(world, 'sprout', category, 0, { at: near(world, hero.pos, 1.8, 3.2), practice: true });
  if (foe) foe.pulsePeer = peerId;
}
function roomBoss(world: World, bossId: string, hp: number, maxHp: number): void {
  if (world.foes.some((f) => f.roomBossId === bossId)) return;
  const boss = spawnFoe(world, 'boss', 'other', 0, { at: near(world, null, 9, 12), practice: true });
  if (!boss) return;
  boss.roomBossId = bossId;
  boss.maxHp = Math.max(1, maxHp);
  boss.hp = Math.max(1, Math.min(boss.maxHp, hp));
}
function roomBossDown(world: World, bossId: string): void {
  delete world.roomHits[bossId];
  const boss = world.foes.find((f) => f.roomBossId === bossId && f.phase !== 'dying');
  if (!boss) return;
  const lead = leadHero(world);
  if (lead) harvestFoe(world, boss, lead);
  else {
    releaseStolen(world, boss, true);
    boss.attack = null;
    boss.phase = 'dying';
    boss.phaseT = 0;
  }
}
/** Applies one peer input. None of them can change Code: everything they grow is worth 0. */
export function applyPeer(world: World, input: PeerInput): void {
  switch (input.type) {
    case 'windowJoin': {
      const hero = addHero(world, WINDOW_PREFIX + input.windowId, 'lance', {
        spirit: spiritForSession(input.windowId),
        label: null,
        folder: input.folder ?? null,
        peerId: null,
      });
      hero.action = 'rest';
      return;
    }
    case 'windowLeave':
      return leave(world, WINDOW_PREFIX + input.windowId);
    case 'spiritJoin':
      addHero(world, PEER_PREFIX + input.peerId, input.style, {
        spirit: input.color,
        label: `@${input.handle}`,
        folder: null,
        peerId: input.peerId,
      });
      return;
    case 'spiritState': {
      const hero = heroByPeer(world, input.peerId);
      if (hero) restyle(world, hero, input.style);
      return;
    }
    case 'spiritPulse':
      return pulse(world, input.peerId, input.category);
    case 'spiritLeave':
      return leave(world, PEER_PREFIX + input.peerId);
    case 'roomBoss':
      return roomBoss(world, input.bossId, input.hp, input.maxHp);
    case 'roomBossHp': {
      const boss = world.foes.find((f) => f.roomBossId === input.bossId && f.phase !== 'dying');
      if (!boss) return;
      if (input.hp <= 0) return roomBossDown(world, input.bossId);
      if (input.hp < boss.hp) boss.hitFlash = 1;
      boss.hp = Math.min(boss.maxHp, input.hp);
      return;
    }
    case 'roomBossDown':
      return roomBossDown(world, input.bossId);
  }
}
/** Takes the collected room-boss damage as whole numbers and clears it. */
export function drainRoomHits(world: World): Array<{ bossId: string; damage: number }> {
  const hits: Array<{ bossId: string; damage: number }> = [];
  for (const [bossId, amount] of Object.entries(world.roomHits)) {
    const damage = Math.round(amount);
    if (damage > 0) hits.push({ bossId, damage });
  }
  world.roomHits = {};
  return hits;
}
export function heroByPeer(world: World, peerId: string): Hero | null {
  return world.heroes.find((h) => h.peerId === peerId) ?? null;
}
