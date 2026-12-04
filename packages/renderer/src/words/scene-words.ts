import type { FxEvent } from '@kiro-boss/game-engine';
import type * as THREE from 'three';
import type { ParticleSystem } from '../fx/particles.js';
import { screenSide } from './screen-side.js';
import { WhisperLayer } from './whisper-layer.js';
import { WorldHeadline } from './world-headline.js';
type WordFx = Extract<FxEvent, { type: 'whisper' | 'headline' }>;
/** Both word levels, both in the world: whispers carved in the soil, headlines standing in the field. */
export class SceneWords {
  private readonly whispers: WhisperLayer;
  private readonly headlines: WorldHeadline;
  /** Words seen this frame, placed once the camera has moved to this frame's framing. */
  private readonly pending: WordFx[] = [];
  constructor(scene: THREE.Scene, glow: ParticleSystem, dust: ParticleSystem) {
    this.whispers = new WhisperLayer(scene);
    this.headlines = new WorldHeadline(scene, glow, dust);
  }
  setWhispers(on: boolean): void {
    this.whispers.setEnabled(on);
  }
  /** Every headline effect is played (the engine already keeps them 4 s apart). */
  notice(fx: FxEvent): void {
    if (fx.type === 'whisper' || fx.type === 'headline') this.pending.push(fx);
  }
  /** Real seconds: words stay readable through slow motion. `camera` is this frame's, already placed. */
  update(dt: number, camera: THREE.Camera): void {
    for (const fx of this.pending) {
      if (fx.type === 'whisper') this.whispers.show(fx.word, fx.x, fx.z, camera);
      else this.headlines.play(fx.word, fx.x, fx.z, camera, screenSide(camera, fx.x, fx.z) === 'left' ? -1 : 1);
    }
    this.pending.length = 0;
    this.whispers.update(dt);
    this.headlines.update(dt);
  }
  /** A different World is shown: its old words go. */
  reset(): void {
    this.pending.length = 0;
    this.whispers.clear();
    this.headlines.end();
  }
  dispose(): void {
    this.whispers.dispose();
    this.headlines.dispose();
  }
}
