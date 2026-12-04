import { crewOverflow, leadHero, type World } from '@kiro-boss/game-engine';
import type * as THREE from 'three';
import { HeroLabel } from './label.js';

/** Text of the quiet note for Crew sessions without a spirit of their own; null when there are none. */
export function crewCountText(world: World): string | null {
  const extra = crewOverflow(world);
  return extra > 0 ? `+${extra} Crew` : null;
}

/** A small "+N Crew" note on the ground beside the lead hero, in its rim color. */
export class CrewCount {
  private label: HeroLabel | null = null;
  constructor(private readonly scene: THREE.Scene) {}
  update(world: World, camera: THREE.Camera, rim: number | null): void {
    const lead = leadHero(world);
    const text = lead && rim !== null ? crewCountText(world) : null;
    if ((this.label?.text ?? null) !== text) {
      this.label?.dispose();
      this.label = text ? new HeroLabel(this.scene, text, rim ?? 0xffffff, { size: 0.18, opacity: 0.5 }) : null;
    }
    if (this.label && lead) this.label.update(lead.pos.x + 0.9, 0.08, lead.pos.z - 0.5, camera, lead.presence);
  }
  dispose(): void {
    this.label?.dispose();
    this.label = null;
  }
}
