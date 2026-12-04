import type { FxEvent } from '@kiro-boss/game-engine';
import type * as THREE from 'three';
import { HeadlineLayer } from './headline-layer.js';
import { screenSide } from './screen-side.js';
import { WhisperLayer } from './whisper-layer.js';
/** Both word levels: whispers in the world and headlines over the screen. */
export class SceneWords {
  private readonly whispers: WhisperLayer;
  private readonly headlines = new HeadlineLayer();
  constructor(scene: THREE.Scene) {
    this.whispers = new WhisperLayer(scene);
  }
  setWhispers(on: boolean): void {
    this.whispers.setEnabled(on);
  }
  setAspect(aspect: number): void {
    this.headlines.setAspect(aspect);
  }
  /** Every headline effect is played (the engine already keeps them 4 s apart). */
  notice(fx: FxEvent, camera: THREE.Camera): void {
    if (fx.type === 'whisper') this.whispers.show(fx.word, fx.x, fx.z);
    else if (fx.type === 'headline') this.headlines.play(fx.word, screenSide(camera, fx.x, fx.z));
  }
  /** Real seconds: words stay readable through slow motion. */
  update(dt: number): void {
    this.whispers.update(dt);
    this.headlines.update(dt);
  }
  render(gl: THREE.WebGLRenderer): void {
    this.headlines.render(gl);
  }
  /** A different World is shown: its old words go. */
  reset(): void {
    this.whispers.clear();
    this.headlines.end();
  }
  dispose(): void {
    this.whispers.dispose();
    this.headlines.dispose();
  }
}
