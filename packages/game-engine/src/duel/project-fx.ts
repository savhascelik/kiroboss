import { PEAK_ATTACKS, type DuelFx, type DuelResult, type DuelSide, type DuelSnapshot, type WeaponFamily } from '@kiro-boss/protocol';
import { emitHeadline } from '../show/words.js';
import type { Hero, World } from '../types.js';
import { emit } from '../world.js';

/** What the effect mapping needs to know about a projected duel. */
export interface FxContext {
  world: World;
  heroes: [Hero, Hero];
  weapons: [WeaponFamily, WeaponFamily];
  /** Replays show only the knockout headline. */
  quiet: boolean;
}

const other = (side: DuelSide): DuelSide => (side === 0 ? 1 : 0);

function facingFrom(from: Hero, to: Hero): number {
  return Math.atan2(to.pos.x - from.pos.x, to.pos.z - from.pos.z);
}

/** Turns one duel effect into field effects and duel headlines (gated by the projection's own clock). */
export function projectFx(ctx: FxContext, fx: DuelFx, snapshot: DuelSnapshot): void {
  const { world, heroes } = ctx;
  switch (fx.kind) {
    case 'dash': {
      const hero = heroes[fx.by];
      emit(world, { type: 'dash', heroId: hero.id, x: hero.pos.x, z: hero.pos.z, facing: hero.facing });
      return;
    }
    case 'hit': {
      const from = heroes[fx.from];
      const to = heroes[other(fx.from)];
      emit(world, {
        type: 'clash',
        heroId: from.id,
        targetId: to.id,
        x: to.pos.x,
        z: to.pos.z,
        facing: facingFrom(from, to),
        damage: fx.damage,
        frost: fx.frost,
      });
      // A freezing blow that knocks out leaves the headline to K.O.
      if (fx.frost && !ctx.quiet && snapshot.spirits[other(fx.from)].hp > 0) {
        emitHeadline(world, 'FROZEN', to.pos.x, to.pos.z, world.time);
      }
      return;
    }
    case 'clash': {
      const [a, b] = heroes;
      const x = (a.pos.x + b.pos.x) / 2;
      const z = (a.pos.z + b.pos.z) / 2;
      emit(world, { type: 'weaponClash', heroId: a.id, targetId: b.id, x, z });
      if (!ctx.quiet) emitHeadline(world, 'CLASH', x, z, world.time);
      return;
    }
    case 'peak': {
      const from = heroes[fx.by];
      const to = heroes[other(fx.by)];
      const weapon = ctx.weapons[fx.by];
      emit(world, {
        type: 'peakAttack',
        heroId: from.id,
        targetId: to.id,
        weapon,
        attack: PEAK_ATTACKS[weapon].name,
        charge: fx.charge,
        hit: fx.hit,
        x: to.pos.x,
        z: to.pos.z,
        facing: facingFrom(from, to),
      });
      return;
    }
    case 'dodge': {
      const hero = heroes[fx.by];
      const { x, z } = hero.pos;
      emit(world, { type: 'dodge', heroId: hero.id, x, z, facing: hero.facing, perfect: fx.perfect, player: false });
      if (fx.perfect && !ctx.quiet) emitHeadline(world, 'PERFECT', x, z, world.time);
      return;
    }
    case 'harvest':
      // Shown through the pumpkin's own cut phase.
      return;
  }
}

/** The end of a duel: a knockout bursts at the loser and gets the K.O. headline. */
export function projectResult(ctx: FxContext, result: DuelResult): void {
  if (result.reason !== 'knockout' || result.winner === null) return;
  const winner = ctx.heroes[result.winner];
  const loser = ctx.heroes[other(result.winner)];
  emit(ctx.world, { type: 'knockout', winnerId: winner.id, loserId: loser.id, x: loser.pos.x, z: loser.pos.z });
  emitHeadline(ctx.world, 'K.O.', loser.pos.x, loser.pos.z, ctx.world.time);
}
