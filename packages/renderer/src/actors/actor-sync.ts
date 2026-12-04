import { leadHero, type Foe, type Hero, type World } from '@kiro-boss/game-engine';
import { comboStep, techniqueForCategory } from '@kiro-boss/protocol';
import type * as THREE from 'three';
import type { ActorContext, FoeActor } from './assets.js';
import { CrewCount } from './crew-count.js';
import { CrowView } from './crow-view.js';
import { FoeView } from './foe-view.js';
import { GraveView } from './grave-view.js';
import { ScarecrowView } from './scarecrow-view.js';
import { HeroView, type StrikeCue } from './hero-view.js';
/**
 * The technique a hero is swinging with: the tool category of the foe it targets picks it,
 * and the combo step counts this swing (the strike count rises when the hit lands).
 */
export function strikeCue(world: World, hero: Hero): StrikeCue {
  const foe = hero.targetId === null ? undefined : world.foes.find((f) => f.id === hero.targetId);
  const target = foe?.pos ?? (hero.targetId === null ? undefined : world.heroes.find((h) => h.id === hero.targetId)?.pos);
  return {
    technique: foe ? techniqueForCategory(foe.category) : 'basic',
    combo: comboStep(hero.hitDone ? hero.strikes : hero.strikes + 1),
    targetDistance: target ? Math.hypot(target.x - hero.pos.x, target.z - hero.pos.z) : 2,
  };
}
/** The view for a foe's kind: graves, scarecrows and crows have their own; pumpkins and spitters share FoeView. */
function foeView(ctx: ActorContext, foe: Foe): FoeActor {
  switch (foe.kind) {
    case 'grave':
      return new GraveView(ctx, foe);
    case 'scarecrow':
      return new ScarecrowView(ctx, foe);
    case 'crow':
      return new CrowView(ctx, foe);
    default:
      return new FoeView(ctx, foe);
  }
}
/** Keeps one view per hero and foe, creating and disposing them as the world changes. */
export class ActorSync {
  private readonly heroes = new Map<number, HeroView>();
  private readonly foes = new Map<number, FoeActor>();
  private readonly crewCount: CrewCount;
  constructor(private readonly ctx: ActorContext) {
    this.crewCount = new CrewCount(ctx.scene);
  }
  heroLook(id: number): { blade: number; rim: number } | null {
    const view = this.heroes.get(id);
    return view ? { blade: view.look.blade, rim: view.look.rim } : null;
  }
  flashHero(id: number, amount: number): void {
    this.heroes.get(id)?.flash(amount);
  }
  /** Knocks a foe's view back along the strike's facing. */
  joltFoe(id: number, facing: number, strength: number): void {
    this.foes.get(id)?.hit(Math.sin(facing), Math.cos(facing), strength);
  }
  /** Drops every view (a different World is about to be drawn). */
  reset(): void {
    for (const view of this.heroes.values()) view.dispose();
    for (const view of this.foes.values()) view.dispose();
    this.heroes.clear();
    this.foes.clear();
    this.crewCount.dispose();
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
      view.update(hero, strikeCue(world, hero), dt, now, camera, world.running);
    }
    for (const [id, view] of this.heroes) {
      if (!seenHeroes.has(id)) {
        view.dispose();
        this.heroes.delete(id);
      }
    }
    const lead = leadHero(world);
    this.crewCount.update(world, camera, lead ? (this.heroLook(lead.id)?.rim ?? null) : null);
    const seenFoes = new Set<number>();
    for (const foe of world.foes) {
      seenFoes.add(foe.id);
      let view = this.foes.get(foe.id);
      if (!view) {
        view = foeView(this.ctx, foe);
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
