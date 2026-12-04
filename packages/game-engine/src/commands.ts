import { canDodge, startDodge, threatFor } from './ai/dodge.js';
import { escapeDirection } from './attacks/shapes.js';
import { damageFoe } from './combat.js';
import { spawnFoe } from './spawn.js';
import { FOES, NOVA_COOLDOWN, NOVA_FREEZE, NOVA_RADIUS } from './tuning.js';
import type { Foe, World } from './types.js';
import { distance, emit, leadHero } from './world.js';

/**
 * Player commands. They change what happens on screen and in which order,
 * never how much Code the real work is worth.
 */
export type PlayerCommand =
  | { type: 'mark'; x: number; z: number }
  | { type: 'nova' }
  | { type: 'plant'; x: number; z: number }
  | { type: 'dodge'; x: number; z: number };

export const MAX_PRACTICE = 6;

export function foeAt(world: World, x: number, z: number, slack = 1.2): Foe | null {
  let best: Foe | null = null;
  let bestGap = slack;
  for (const foe of world.foes) {
    if (foe.phase === 'dying') continue;
    const gap = distance(foe.pos, { x, z }) - FOES[foe.kind].radius;
    if (gap < bestGap) {
      bestGap = gap;
      best = foe;
    }
  }
  return best;
}

function mark(world: World, x: number, z: number): boolean {
  const foe = foeAt(world, x, z);
  if (!foe || foe.kind === 'grave') return false;
  for (const other of world.foes) other.marked = false;
  foe.marked = true;
  const lead = leadHero(world);
  if (lead && lead.action !== 'strike') lead.targetId = foe.id;
  return true;
}

function nova(world: World): boolean {
  const lead = leadHero(world);
  if (!lead || world.novaCooldown > 0) return false;
  world.novaCooldown = NOVA_COOLDOWN;
  emit(world, { type: 'nova', x: lead.pos.x, z: lead.pos.z });
  for (const foe of world.foes) {
    if (foe.kind === 'grave' || distance(foe.pos, lead.pos) > NOVA_RADIUS) continue;
    foe.frozen = NOVA_FREEZE;
    if (foe.kind !== 'boss') damageFoe(world, foe, 1, lead);
  }
  return true;
}

function plant(world: World, x: number, z: number): boolean {
  if (world.foes.filter((f) => f.practice && f.pulsePeer === null && f.roomBossId === null && f.phase !== 'dying').length >= MAX_PRACTICE) return false;
  if (foeAt(world, x, z, 0.6)) return false;
  emit(world, { type: 'seed', x, z });
  return spawnFoe(world, 'sprout', 'other', 0, { at: { x, z }, practice: true }) !== null;
}

/**
 * The lead hero dodges: away from a foe under the cursor, toward the point, or (a click on the
 * hero itself) out of the current threat, backwards when there is none.
 */
function dodge(world: World, x: number, z: number): boolean {
  const lead = leadHero(world);
  if (!lead || !world.running || !canDodge(lead)) return false;
  const foe = foeAt(world, x, z, 1.2);
  let dx = x - lead.pos.x;
  let dz = z - lead.pos.z;
  if (foe) {
    dx = lead.pos.x - foe.pos.x;
    dz = lead.pos.z - foe.pos.z;
  } else if (Math.hypot(dx, dz) <= 0.3) {
    const threat = threatFor(world, lead);
    const dir = threat ? escapeDirection(threat.attack, lead.pos) : { x: 0, z: 0 };
    dx = dir.x;
    dz = dir.z;
  }
  startDodge(world, lead, dx, dz, true);
  return true;
}

/** Applies a player command. Returns false when it had no effect. */
export function applyCommand(world: World, command: PlayerCommand): boolean {
  switch (command.type) {
    case 'mark':
      return mark(world, command.x, command.z);
    case 'nova':
      return nova(world);
    case 'plant':
      return plant(world, command.x, command.z);
    case 'dodge':
      return dodge(world, command.x, command.z);
  }
}
