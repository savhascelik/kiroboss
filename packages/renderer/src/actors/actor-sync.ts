import { leadHero, type World } from '@kiro-boss/game-engine';
import type * as THREE from 'three';
import type { ActorContext } from './assets.js';
import { FoeView } from './foe-view.js';
import { HeroView } from './hero-view.js';

/** Keeps one view per hero and foe, creating and disposing them as the world changes. */
export class ActorSync {
  private readonly heroes = new Map<number, HeroView>();
  private readonly foes = new Map<number, FoeView>();

  constructor(private readonly ctx: ActorContext) {}

  heroLook(id: number): { blade: number; rim: number } | null {
    const view = this.heroes.get(id);
    return view ? { blade: view.look.blade, rim: view.look.rim } : null;
  }

  flashHero(id: number, amount: number): void {
    this.heroes.get(id)?.flash(amount);
  }

  /** Drops every view (a different World is about to be drawn). */
  reset(): void {
    for (const view of this.heroes.values()) view.dispose();
    for (const view of this.foes.values()) view.dispose();
    this.heroes.clear();
    this.foes.clear();
  }
  sync(world: World, dt: number, now: number, camera: THREE.Camera): void {
    const seenHeroes = new Set<number>();
    for (const hero of world.heroes) {
      seenHeroes.add(hero.id);
      let view = this.heroes.get(hero.id);
      if (!view) {
        view = new HeroView(this.ctx, hero);
        this.heroes.set(hero.id, view);
      }
      view.update(hero, dt, now, camera, world.running);
    }
    for (const [id, view] of this.heroes) {
      if (!seenHeroes.has(id)) {
        view.dispose();
        this.heroes.delete(id);
      }
    }

    const lead = leadHero(world);
    const seenFoes = new Set<number>();
    for (const foe of world.foes) {
      seenFoes.add(foe.id);
      let view = this.foes.get(foe.id);
      if (!view) {
        view = new FoeView(this.ctx, foe);
        this.foes.set(foe.id, view);
      }
      let target = lead ? lead.pos : null;
      let best = Infinity;
      for (const hero of world.heroes) {
        const d = Math.hypot(hero.pos.x - foe.pos.x, hero.pos.z - foe.pos.z);
        if (d < best) {
          best = d;
          target = hero.pos;
        }
      }
      view.update(foe, dt, now, target);
    }
    for (const [id, view] of this.foes) {
      if (!seenFoes.has(id)) {
        view.dispose();
        this.foes.delete(id);
      }
    }
  }
}
