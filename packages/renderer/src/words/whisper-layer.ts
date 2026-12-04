import { WHISPER_SECONDS, type WhisperWord } from '@kiro-boss/protocol';
import * as THREE from 'three';
import { engraveTexture, type EngraveTexture } from './engrave-texture.js';
import { cameraYaw } from './headline-place.js';
/** Line height of a whisper's letters in world units. */
const HEIGHT = 0.45;
/** Just above the soil, so the cut never flickers with the ground. */
const GROUND_Y = 0.025;
/** Distance from the pumpkin toward the camera, so the word lies at its foot. */
const FOOT = 0.9;
/** Width share at the first moment of the carve; it widens to the full word while fading in. */
const CARVE_FROM = 0.6;
const MAX_ALIVE = 6;
const LIFE = WHISPER_SECONDS.fadeIn + WHISPER_SECONDS.hold + WHISPER_SECONDS.fadeOut;
interface Whisper {
  mesh: THREE.Mesh;
  material: THREE.MeshBasicMaterial;
  width: number;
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
 * Small words carved into the soil at the foot of each spawned pumpkin (write, read, shell,
 * web, mcp, workflow, test). Purely visual; switched off by the player's setting.
 */
export class WhisperLayer {
  private readonly live: Whisper[] = [];
  private readonly textures = new Map<WhisperWord, EngraveTexture>();
  private readonly plane = new THREE.PlaneGeometry(1, 1);
  private on = true;
  constructor(private readonly scene: THREE.Scene) {}
  get enabled(): boolean {
    return this.on;
  }
  setEnabled(on: boolean): void {
    this.on = on;
    if (!on) this.clear();
  }
  private texture(word: WhisperWord): EngraveTexture {
    let tex = this.textures.get(word);
    if (!tex) {
      tex = engraveTexture(word);
      this.textures.set(word, tex);
    }
    return tex;
  }
  show(word: WhisperWord, x: number, z: number, camera: THREE.Camera): void {
    if (!this.on) return;
    if (this.live.length >= MAX_ALIVE) this.drop(0);
    const tex = this.texture(word);
    const material = new THREE.MeshBasicMaterial({
      map: tex.texture,
      transparent: true,
      opacity: 0,
      depthTest: true,
      depthWrite: false,
      polygonOffset: true,
      polygonOffsetFactor: -1,
      polygonOffsetUnits: -1,
    });
    const mesh = new THREE.Mesh(this.plane, material);
    const yaw = cameraYaw(camera);
    // Laid flat, then turned so the word reads upright from the camera.
    mesh.rotation.set(-Math.PI / 2, yaw, 0, 'YXZ');
    mesh.position.set(x + Math.sin(yaw) * FOOT, GROUND_Y, z + Math.cos(yaw) * FOOT);
    const height = HEIGHT * tex.span;
    const width = height * tex.aspect;
    mesh.scale.set(width * CARVE_FROM, height, 1);
    mesh.renderOrder = -2;
    this.scene.add(mesh);
    this.live.push({ mesh, material, width, t: 0 });
  }
  update(dt: number): void {
    for (let i = this.live.length - 1; i >= 0; i--) {
      const w = this.live[i]!;
      w.t += dt;
      if (w.t >= LIFE) {
        this.drop(i);
        continue;
      }
      const carve = Math.min(1, w.t / WHISPER_SECONDS.fadeIn);
      w.mesh.scale.x = w.width * (CARVE_FROM + (1 - CARVE_FROM) * carve);
      w.material.opacity = 0.85 * whisperAlpha(w.t);
    }
  }
  private drop(index: number): void {
    const [w] = this.live.splice(index, 1);
    if (!w) return;
    w.mesh.removeFromParent();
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
    this.plane.dispose();
  }
}
