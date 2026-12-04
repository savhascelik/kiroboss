import * as THREE from 'three';
/** Label text height in world units. */
const HEIGHT = 0.3;
const FONT_PX = 30;
const FONT = `500 ${FONT_PX}px ui-sans-serif, system-ui, -apple-system, 'Segoe UI', Roboto, sans-serif`;
/** Labels are fully visible up to NEAR world units from the camera and gone at FAR. */
const NEAR = 16;
const FAR = 34;
export interface LabelOptions {
  /** Text height in world units. */
  size?: number;
  /** Peak opacity, 0..1. */
  opacity?: number;
}
function labelTexture(text: string, accent: number): { texture: THREE.CanvasTexture; aspect: number } {
  const canvas = document.createElement('canvas');
  const ctx = canvas.getContext('2d')!;
  ctx.font = FONT;
  const width = Math.ceil(ctx.measureText(text).width) + 28;
  const height = FONT_PX + 18;
  canvas.width = width;
  canvas.height = height;
  ctx.font = FONT;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.shadowColor = 'rgba(8, 6, 12, 0.75)';
  ctx.shadowBlur = 8;
  // Quiet ink, warmed a little toward the spirit's own color.
  const tint = new THREE.Color(0xf4effa).lerp(new THREE.Color(accent), 0.22);
  ctx.fillStyle = `#${tint.getHexString()}`;
  ctx.fillText(text, width / 2, height / 2 + 1);
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.generateMipmaps = false;
  texture.minFilter = THREE.LinearFilter;
  return { texture, aspect: width / height };
}
/** A plain text label near a hero (`@handle` above, folder name below), fading with distance from the camera. */
export class HeroLabel {
  readonly sprite: THREE.Sprite;
  private readonly material: THREE.SpriteMaterial;
  private readonly texture: THREE.CanvasTexture;
  private readonly at = new THREE.Vector3();
  private readonly peak: number;
  constructor(scene: THREE.Scene, readonly text: string, accent: number, options: LabelOptions = {}) {
    const { texture, aspect } = labelTexture(text, accent);
    this.texture = texture;
    this.peak = options.opacity ?? 0.9;
    this.material = new THREE.SpriteMaterial({
      map: texture,
      transparent: true,
      depthWrite: false,
      depthTest: false,
      opacity: 0,
    });
    // Kept below the bloom threshold so the text stays crisp instead of glowing.
    this.material.color.setScalar(0.8);
    this.sprite = new THREE.Sprite(this.material);
    const h = ((options.size ?? HEIGHT) * (FONT_PX + 18)) / FONT_PX;
    this.sprite.scale.set(h * aspect, h, 1);
    this.sprite.renderOrder = 30;
    scene.add(this.sprite);
  }
  update(x: number, y: number, z: number, camera: THREE.Camera, presence: number): void {
    this.at.set(x, y, z);
    this.sprite.position.copy(this.at);
    const d = camera.position.distanceTo(this.at);
    const fade = Math.min(1, Math.max(0, (FAR - d) / (FAR - NEAR)));
    this.material.opacity = this.peak * fade * Math.min(1, presence);
    this.sprite.visible = this.material.opacity > 0.01;
  }
  dispose(): void {
    this.sprite.removeFromParent();
    this.material.dispose();
    this.texture.dispose();
  }
}
