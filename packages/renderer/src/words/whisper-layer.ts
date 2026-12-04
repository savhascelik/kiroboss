import { WHISPER_SECONDS, type WhisperWord } from '@kiro-boss/protocol';
import * as THREE from 'three';
import { wordTexture, type WordTexture } from './word-texture.js';
/** Height of a whisper in world units. */
const HEIGHT = 0.34;
const MAX_ALIVE = 6;
const LIFE = WHISPER_SECONDS.fadeIn + WHISPER_SECONDS.hold + WHISPER_SECONDS.fadeOut;
interface Whisper {
  sprite: THREE.Sprite;
  material: THREE.SpriteMaterial;
  t: number;
}
/** Opacity of a whisper `t` seconds after it appeared: fade in, hold, fade out. */
export function whisperAlpha(t: number): number {
  const { fadeIn, hold, fadeOut } = WHISPER_SECONDS;
  if (t < 0 || t >= LIFE) return 0;
  if (t < fadeIn) return t / fadeIn;
  if (t < fadeIn + hold) return 1;
  return 1 - (t - fadeIn - hold) / fadeOut;
}
/**
 * Small thin words that hang in the world next to each spawned pumpkin (write, read, shell,
 * web, mcp, workflow, test). Purely visual; switched off by the player's setting.
 */
export class WhisperLayer {
  private readonly live: Whisper[] = [];
  private readonly textures = new Map<WhisperWord, WordTexture>();
  private on = true;
  constructor(private readonly scene: THREE.Scene) {}
  get enabled(): boolean {
    return this.on;
  }
  setEnabled(on: boolean): void {
    this.on = on;
    if (!on) this.clear();
  }
  private texture(word: WhisperWord): WordTexture {
    let tex = this.textures.get(word);
    if (!tex) {
      tex = wordTexture(word, 'frost', { px: 44, spacing: 0.28, weight: 300 });
      this.textures.set(word, tex);
    }
    return tex;
  }
  show(word: WhisperWord, x: number, z: number): void {
    if (!this.on) return;
    if (this.live.length >= MAX_ALIVE) this.drop(0);
    const tex = this.texture(word);
    const material = new THREE.SpriteMaterial({ map: tex.texture, transparent: true, depthWrite: false, depthTest: false, opacity: 0 });
    // Below the bloom threshold: the glow is already painted into the word.
    material.color.setScalar(0.85);
    const sprite = new THREE.Sprite(material);
    const h = HEIGHT * 1.9;
    sprite.scale.set(h * tex.aspect, h, 1);
    sprite.position.set(x, 1.6, z);
    sprite.renderOrder = 31;
    this.scene.add(sprite);
    this.live.push({ sprite, material, t: 0 });
  }
  update(dt: number): void {
    for (let i = this.live.length - 1; i >= 0; i--) {
      const w = this.live[i]!;
      w.t += dt;
      if (w.t >= LIFE) {
        this.drop(i);
        continue;
      }
      w.material.opacity = 0.85 * whisperAlpha(w.t);
      w.sprite.position.y += dt * 0.12;
    }
  }
  private drop(index: number): void {
    const [w] = this.live.splice(index, 1);
    if (!w) return;
    w.sprite.removeFromParent();
    w.material.dispose();
  }
  /** Removes every word (a different World is shown, or whispers were switched off). */
  clear(): void {
    while (this.live.length > 0) this.drop(this.live.length - 1);
  }
  dispose(): void {
    this.clear();
    for (const tex of this.textures.values()) tex.texture.dispose();
    this.textures.clear();
  }
}
