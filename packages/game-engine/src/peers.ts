import type { SpiritColor, StrikeStyle, ToolCategory } from '@kiro-boss/protocol';
import type { Hero, World } from './types.js';

/** Presence of other local windows and online peers, plus the shared room boss. */
export type PeerInput =
  | { type: 'windowJoin'; windowId: string }
  | { type: 'windowLeave'; windowId: string }
  | { type: 'spiritJoin'; peerId: string; handle: string; color: SpiritColor; style: StrikeStyle }
  | { type: 'spiritState'; peerId: string; style: StrikeStyle }
  | { type: 'spiritPulse'; peerId: string; category: ToolCategory }
  | { type: 'spiritLeave'; peerId: string }
  | { type: 'roomBoss'; bossId: string; hp: number; maxHp: number }
  | { type: 'roomBossHp'; bossId: string; hp: number }
  | { type: 'roomBossDown'; bossId: string };

/** Applies one peer input. Placeholder: the game track implements it. */
export function applyPeer(_world: World, _input: PeerInput): void {}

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
