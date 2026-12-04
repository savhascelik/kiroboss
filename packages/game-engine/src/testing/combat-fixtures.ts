import { makeFoe, newHeroCombat } from '../actor-factory.js';
import { stepWorld } from '../step.js';
import { FOES, TICK } from '../tuning.js';
import type { Foe, FoeKind, FxEvent, Hero, World } from '../types.js';
import { allocId, createWorld } from '../world.js';

/** A running field world mid-round, as after a prompt has eased in. */
export function fieldWorld(seed = 1): World {
  const world = createWorld(seed);
  world.running = true;
  world.timeScale = 1;
  world.activeSessions = ['sess_main'];
  world.round.index = 1;
  return world;
}

export function addHero(world: World, x: number, z: number, fields: Partial<Hero> = {}): Hero {
  const hero: Hero = {
    id: allocId(world),
    sessionId: 'sess_main',
    role: 'main',
    style: 'blade',
    pos: { x, z },
    vel: { x: 0, z: 0 },
    facing: 0,
    action: 'idle',
    actionT: 0,
    dashCooldown: 0,
    targetId: null,
    empowered: 0,
    strikes: 0,
    hitDone: false,
    presence: 1,
    spirit: null,
    label: null,
    folder: null,
    peerId: null,
    combat: newHeroCombat(),
    ...fields,
  };
  world.heroes.push(hero);
  return hero;
}

export function addFoe(world: World, kind: FoeKind, x: number, z: number, fields: Partial<Foe> = {}): Foe {
  const spec = FOES[kind];
  const foe = makeFoe({
    id: allocId(world),
    kind,
    category: 'other',
    pos: { x, z },
    hp: spec.hp,
    maxHp: spec.hp,
    phase: 'active',
    phaseT: 0,
    age: 0,
    value: spec.value,
    practice: false,
    marked: false,
    attackT: 100,
    frozen: 0,
    look: 0,
    hitFlash: 0,
    roomBossId: null,
    pulsePeer: null,
    ...fields,
  });
  world.foes.push(foe);
  world.stats.pendingCode += foe.value;
  return foe;
}

/** Steps the world tick by tick, handing each new effect (with its tick) to `onFx`. */
export function runTicks(world: World, ticks: number, onFx?: (fx: FxEvent, tick: number) => void): void {
  let seen = world.fxSeq;
  for (let i = 0; i < ticks; i++) {
    stepWorld(world, TICK);
    if (!onFx) {
      seen = world.fxSeq;
      continue;
    }
    for (const record of world.fx) if (record.seq > seen) onFx(record.fx, world.tick);
    seen = world.fxSeq;
  }
}

export function sumStolen(world: World): number {
  return world.foes.reduce((sum, foe) => sum + foe.stolen, 0);
}
