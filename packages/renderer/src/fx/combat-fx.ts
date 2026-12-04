import type { FoeAttack, FxEvent, World } from '@kiro-boss/game-engine';
import { PALETTE } from '../palette.js';
import type { DirectorTargets } from './director.js';
import type { Burst } from './duel-fx.js';
import { glowCount } from './feel.js';
import { jitter, rand } from './random.js';

type Of<T extends FxEvent['type']> = Extract<FxEvent, { type: T }>;
export type CombatFx = Of<'telegraph' | 'foeAttack' | 'heroHit' | 'dodge' | 'counter' | 'steal' | 'recover'>;

const AMBER = 0xff9a4a;

/** Dust kicked up at evenly spaced points from (x, z) along `facing` for `length`. */
function dustLine(t: DirectorTargets, burst: Burst, x: number, z: number, facing: number, length: number, n: number): void {
  for (let i = 0; i <= n; i++) {
    const d = (length * i) / n;
    burst(t.dust, x + Math.sin(facing) * d, 0.1, z + Math.cos(facing) * d, 5, 2.4, PALETTE.dirt, { gravity: 9, size: 0.14, life: 0.8 });
  }
}

/** A resolving attack, drawn from the shape the foe wound up (remembered by the telegraph view). */
function playFoeAttack(t: DirectorTargets, burst: Burst, fx: Of<'foeAttack'>, attack: FoeAttack | null): void {
  const { strikes, dust } = t;
  const radius = attack?.radius ?? 1.2;
  const length = attack?.length ?? 4;
  switch (fx.kind) {
    case 'slam':
      // The slam keeps its own effect.
      break;
    case 'sweep': {
      strikes.ring(fx.x, fx.z, AMBER, radius, 0.45, 0.08, 0.5);
      const half = attack?.halfAngle ?? 0.9;
      for (let i = 0; i <= 8; i++) {
        const a = fx.facing - half + (2 * half * i) / 8;
        burst(dust, fx.x + Math.sin(a) * radius, 0.1, fx.z + Math.cos(a) * radius, 4, 2.2, PALETTE.dirt, { gravity: 9, size: 0.15, life: 0.8 });
      }
      t.shake(0.4);
      break;
    }
    case 'roll':
      dustLine(t, burst, fx.x, fx.z, fx.facing, length, 12);
      t.shake(0.45);
      break;
    case 'scythe':
      strikes.arc(fx.x, 0.55, fx.z, fx.facing, AMBER, radius / 1.35, 0);
      break;
    case 'volley':
      for (const p of attack?.points ?? [{ x: fx.x, z: fx.z }]) {
        burst(dust, p.x, 0.1, p.z, 8, 2, PALETTE.dirt, { gravity: 9, size: 0.11, life: 0.7 });
        burst(t.glow, p.x, 0.2, p.z, 5, 1.4, 0xf4ead2, { size: 0.1, life: 0.4 });
        strikes.flash(p.x, 0.25, p.z, AMBER, 0.8, 0.16);
      }
      break;
    case 'charge':
      dustLine(t, burst, fx.x, fx.z, fx.facing, length, 8);
      break;
    case 'bite':
    case 'swoop':
      burst(dust, fx.x, 0.1, fx.z, 8, 1.8, PALETTE.dirt, { gravity: 9, size: 0.11, life: 0.6 });
      break;
  }
  t.listener.onFx?.('foeAttack', { kind: fx.kind });
}

/** Code-colored motes flying from the hit hero into the thief. */
function playSteal(t: DirectorTargets, world: World, fx: Of<'steal'>): void {
  const hero = world.heroes.find((h) => h.id === fx.heroId);
  const fromX = hero?.pos.x ?? fx.x;
  const fromZ = hero?.pos.z ?? fx.z;
  const n = Math.min(12, Math.ceil(fx.value / 3));
  for (let i = 0; i < n; i++) {
    const life = 0.45 + rand() * 0.2;
    t.glow.emit({
      x: fromX + jitter(0.3),
      y: 0.7 + rand() * 0.4,
      z: fromZ + jitter(0.3),
      vx: (fx.x - fromX) / life,
      vy: 0.3,
      vz: (fx.z - fromZ) / life,
      life,
      size: 0.14,
      grow: 0.4,
      color: i % 3 === 0 ? PALETTE.codeCore : PALETTE.code,
      drag: 0,
    });
  }
  t.listener.onFx?.('steal', { value: fx.value });
}

/** Turns the engine's combat effects into marks, puffs and flashes. */
export function playCombatFx(t: DirectorTargets, burst: Burst, world: World, fx: CombatFx): void {
  const { glow, dust, strikes } = t;
  switch (fx.type) {
    case 'telegraph':
      strikes.flash(fx.x, 0.15, fx.z, AMBER, 0.9, 0.3);
      t.listener.onFx?.('telegraph', { kind: fx.kind });
      return;
    case 'foeAttack':
      return playFoeAttack(t, burst, fx, t.attackOf(fx.foeId));
    case 'heroHit':
      burst(dust, fx.x, 0.15, fx.z, 14, 2.6, PALETTE.dirt, { gravity: 9, size: 0.13, life: 0.8 });
      t.flashHero(fx.heroId, 0.9);
      if (fx.daze >= 1) t.shake(0.35);
      t.listener.onFx?.('heroHit', { value: fx.daze });
      return;
    case 'dodge': {
      const rim = t.heroColor(fx.heroId)?.rim ?? PALETTE.frost;
      burst(glow, fx.x, 0.5, fx.z, 8, 1.8, rim, { size: 0.11, life: 0.35 });
      if (fx.perfect) {
        strikes.ring(fx.x, fx.z, PALETTE.frost, 2.2, 0.5, 0.06, 0.8);
        strikes.flash(fx.x, 0.8, fx.z, PALETTE.frost, 2.2, 0.3);
        t.flashHero(fx.heroId, 1);
      }
      t.listener.onFx?.('dodge', { perfect: fx.perfect });
      return;
    }
    case 'counter': {
      const hero = world.heroes.find((h) => h.id === fx.heroId);
      const hx = hero?.pos.x ?? fx.x;
      const hz = hero?.pos.z ?? fx.z;
      strikes.lance(hx, 0.9, hz, Math.atan2(fx.x - hx, fx.z - hz), PALETTE.frost, Math.hypot(fx.x - hx, fx.z - hz) + 0.4, 0.06, 0.3);
      strikes.flash(fx.x, 0.9, fx.z, PALETTE.frost, 2.4, 0.35);
      burst(glow, fx.x, 0.8, fx.z, 16, 4, PALETTE.frostDeep, { size: 0.1 });
      t.listener.onFx?.('counter', {});
      return;
    }
    case 'steal':
      return playSteal(t, world, fx);
    case 'recover': {
      strikes.flash(fx.x, 0.8, fx.z, PALETTE.code, 1.6 + Math.min(2, fx.value / 20), 0.35);
      for (let i = 0, n = glowCount(Math.min(30, 8 + fx.value)); i < n; i++) {
        const a = rand() * Math.PI * 2;
        glow.emit({ x: fx.x, y: 0.8, z: fx.z, vx: Math.sin(a) * 2.5, vy: 1 + rand() * 2, vz: Math.cos(a) * 2.5, life: 0.7, size: 0.13, grow: 0.3, color: PALETTE.code, drag: 2 });
      }
      if (fx.flee) {
        const hero = world.heroes.find((h) => h.id === fx.heroId);
        const away = hero ? Math.atan2(fx.x - hero.pos.x, fx.z - hero.pos.z) : 0;
        t.joltFoe(fx.foeId, away, 1.4);
      }
      t.listener.onFx?.('recover', { value: fx.value });
      return;
    }
  }
}
