import type { FxEvent, World } from '@kiro-boss/game-engine';
import { PALETTE } from '../palette.js';
import { idHash } from '../world/hash.js';
import type { DirectorTargets } from './director.js';
import type { Burst } from './duel-fx.js';
import { weaponSwing } from './weapon-fx.js';
type Of<T extends FxEvent['type']> = Extract<FxEvent, { type: T }>;
/**
 * A landed strike: the weapon family's mark, then the technique the tool category picked
 * (combo finisher, probe, dash-through cut, thrown weapon, spectral twin, ice pillars).
 */
export function playStrike(t: DirectorTargets, burst: Burst, world: World, fx: Of<'strike'>): void {
  const { strikes, glow } = t;
  const hero = world.heroes.find((h) => h.id === fx.heroId);
  const color = t.heroColor(fx.heroId)?.blade ?? PALETTE.frost;
  const hx = hero?.pos.x ?? fx.x;
  const hz = hero?.pos.z ?? fx.z;
  const dx = Math.sin(fx.facing);
  const dz = Math.cos(fx.facing);
  weaponSwing(t, burst, fx, hx, hz, color);
  // The struck pumpkin is knocked back along the swing; heavy hits push harder.
  t.joltFoe(fx.foeId, fx.facing, fx.crit || fx.combo === 2 ? 1.6 : 1);
  switch (fx.technique) {
    case 'combo':
      if (fx.combo >= 2) {
        // The finisher: a bright ring and a short shake close the three-hit combo.
        strikes.ring(fx.x, fx.z, color, 2.4, 0.4, 0.08, 0.8);
        strikes.flash(fx.x, 1, fx.z, 0xffffff, 2, 0.25);
        burst(glow, fx.x, 0.8, fx.z, 18, 5, color, { size: 0.1 });
        t.shake(0.2);
      }
      break;
    case 'probe':
      strikes.lance(hx, 0.95, hz, fx.facing, 0xffffff, Math.hypot(fx.x - hx, fx.z - hz) + 0.4, 0.025, 0.14);
      strikes.flash(fx.x, 0.95, fx.z, PALETTE.frost, 0.7, 0.12);
      break;
    case 'dashCut': {
      // One line slash through the target, with fading afterimages along the cut.
      const back = 1.2;
      const len = Math.hypot(fx.x - hx, fx.z - hz) + back + 1.6;
      strikes.lance(hx - dx * back, 0.75, hz - dz * back, fx.facing, 0xffffff, len, 0.045, 0.32);
      for (let i = 0; i < 4; i++) {
        const d = (len * i) / 4 - back;
        strikes.flash(hx + dx * d, 0.75, hz + dz * d, color, 0.9 - i * 0.15, 0.18 + i * 0.07);
      }
      break;
    }
    case 'throw': {
      // Sparkles mark the flight path out to the target and back.
      const len = Math.hypot(fx.x - hx, fx.z - hz);
      for (let i = 1; i <= 6; i++) {
        const d = (len * i) / 6;
        glow.emit({ x: hx + dx * d, y: 0.85, z: hz + dz * d, vy: 0.4, life: 0.5, size: 0.1, grow: 0.3, color, drag: 2 });
      }
      strikes.ring(fx.x, fx.z, color, 1.2, 0.3, 0.9, 0.5);
      break;
    }
    case 'spectral':
      // The spectral twin's own swing, mirrored and paler.
      strikes.arc(hx, 1.0, hz, fx.facing, 0xe8f4ff, 1.65, fx.combo % 2 === 1 ? -0.35 : 0.35, fx.combo % 2 === 0);
      strikes.flash(fx.x, 1.1, fx.z, 0xe8f4ff, 1.2, 0.3);
      break;
    case 'pillars': {
      // Ice pillars rise around the target and call the Crew with a rim flash.
      const n = 3 + Math.floor(idHash(fx.foeId, 3) * 3);
      for (let i = 0; i < n; i++) {
        const a = fx.facing + (i / n) * Math.PI * 2 + idHash(fx.foeId, 10 + i) * 0.5;
        const r = 1.1 + idHash(fx.foeId, 20 + i) * 0.5;
        strikes.pillar(fx.x + Math.sin(a) * r, fx.z + Math.cos(a) * r, i % 2 ? PALETTE.frostDeep : PALETTE.frost, 1.4 + idHash(fx.foeId, 30 + i) * 0.9, 1.1, i * 0.06);
      }
      for (const crew of world.heroes) if (crew.role === 'crew') t.flashHero(crew.id, 0.9);
      t.shake(0.1);
      break;
    }
    case 'basic':
      break;
  }
  strikes.flash(fx.x, 0.9, fx.z, fx.crit ? 0xffffff : color, fx.crit ? 2.2 : 1.1);
  burst(glow, fx.x, 0.9, fx.z, fx.crit ? 30 : 12, fx.crit ? 6 : 4, PALETTE.frost, { size: 0.09 });
  if (fx.crit) {
    strikes.ring(fx.x, fx.z, 0xffffff, 1.6, 0.25, 0.9, 0.35);
    t.shake(0.3);
  }
  t.listener.onFx?.('strike', { style: fx.style, crit: fx.crit, weapon: fx.weapon, technique: fx.technique });
}
