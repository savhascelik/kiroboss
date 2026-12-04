import { HEADLINE_TONES, type HeadlineWord, type ScreenSide } from '@kiro-boss/protocol';
import * as THREE from 'three';
import { idHash } from '../world/hash.js';
import { wordTexture, type WordTexture } from './word-texture.js';
/** Headline timeline in seconds. */
export const HEADLINE_TIMING = { enter: 0.45, hold: 1.2, exit: 0.7 } as const;
const TOTAL = HEADLINE_TIMING.enter + HEADLINE_TIMING.hold + HEADLINE_TIMING.exit;
/** Word height as a share of the screen's half height. */
const HEIGHT = 0.2;
const Y = 0.46;
const GHOSTS = [
  { lag: 0.035, alpha: 0.32 },
  { lag: 0.07, alpha: 0.18 },
  { lag: 0.105, alpha: 0.09 },
];
interface Piece {
  mesh: THREE.Mesh;
  material: THREE.MeshBasicMaterial;
  vx: number;
  vy: number;
  spin: number;
}
interface Show {
  tex: WordTexture;
  side: number;
  t: number;
  width: number;
  main: THREE.Mesh;
  ghosts: THREE.Mesh[];
  pieces: Piece[];
  materials: THREE.MeshBasicMaterial[];
}
function easeOut(t: number): number {
  const x = Math.min(1, Math.max(0, t));
  return 1 - Math.pow(1 - x, 3);
}
/**
 * Big kinetic words for important moments. A headline slides in from the side of the screen
 * its event came from, trailing faint copies as motion blur, holds, then breaks into letters
 * that drift apart and fade. Drawn in screen space after the scene; one at a time.
 */
export class HeadlineLayer {
  private readonly scene = new THREE.Scene();
  private readonly camera = new THREE.OrthographicCamera(-1, 1, 1, -1, -10, 10);
  private readonly plane = new THREE.PlaneGeometry(1, 1);
  private readonly textures = new Map<HeadlineWord, WordTexture>();
  private aspect = 1;
  private show: Show | null = null;
  private count = 0;
  setAspect(aspect: number): void {
    this.aspect = Math.max(0.3, aspect);
    this.camera.left = -this.aspect;
    this.camera.right = this.aspect;
    this.camera.updateProjectionMatrix();
  }
  get active(): boolean {
    return this.show !== null;
  }
  private texture(word: HeadlineWord): WordTexture {
    let tex = this.textures.get(word);
    if (!tex) {
      tex = wordTexture(word, HEADLINE_TONES[word], { px: 120, spacing: 0.32, weight: 200 });
      this.textures.set(word, tex);
    }
    return tex;
  }
  private mesh(map: THREE.Texture, opacity: number, list: THREE.MeshBasicMaterial[]): THREE.Mesh {
    const material = new THREE.MeshBasicMaterial({ map, transparent: true, opacity, depthTest: false, depthWrite: false, toneMapped: false });
    list.push(material);
    const mesh = new THREE.Mesh(this.plane, material);
    this.scene.add(mesh);
    return mesh;
  }
  play(word: HeadlineWord, side: ScreenSide): void {
    this.end();
    const tex = this.texture(word);
    const materials: THREE.MeshBasicMaterial[] = [];
    const height = HEIGHT;
    const width = Math.min(height * tex.aspect, this.aspect * 1.7);
    const scaleH = width / tex.aspect;
    const main = this.mesh(tex.texture, 0, materials);
    main.scale.set(width, scaleH, 1);
    const ghosts = GHOSTS.map(() => {
      const ghost = this.mesh(tex.texture, 0, materials);
      ghost.scale.set(width * 1.04, scaleH, 1);
      return ghost;
    });
    this.count += 1;
    this.show = { tex, side: side === 'left' ? -1 : 1, t: 0, width, main, ghosts, pieces: [], materials };
  }
  /** Where the word's center sits `t` seconds into its entrance. */
  private enterX(show: Show, t: number): number {
    const from = show.side * (this.aspect + show.width / 2 + 0.05);
    const to = show.side * Math.max(0, Math.min(this.aspect * 0.18, this.aspect - show.width / 2 - 0.06));
    return from + (to - from) * easeOut(t / HEADLINE_TIMING.enter);
  }
  /** Splits the word into letter pieces that drift away from where it rested. */
  private shatter(show: Show, x: number): void {
    const tex = show.tex;
    const map = tex.texture;
    const h = show.main.scale.y;
    for (const [i, letter] of tex.letters.entries()) {
      const piece = map.clone();
      piece.offset.x = letter.u0;
      piece.repeat.x = letter.u1 - letter.u0;
      piece.needsUpdate = true;
      const mesh = this.mesh(piece, 0.95, show.materials);
      const w = (letter.u1 - letter.u0) * show.width;
      mesh.scale.set(w, h, 1);
      mesh.position.set(x - show.width / 2 + ((letter.u0 + letter.u1) / 2) * show.width, Y, 0);
      const r = idHash(this.count * 31 + i, 5);
      show.pieces.push({
        mesh,
        material: mesh.material as THREE.MeshBasicMaterial,
        vx: -show.side * (0.12 + r * 0.25) + (i - tex.letters.length / 2) * 0.04,
        vy: (idHash(this.count * 17 + i, 9) - 0.4) * 0.35,
        spin: (r - 0.5) * 1.6,
      });
    }
    show.main.visible = false;
  }
  update(dt: number): void {
    const show = this.show;
    if (!show) return;
    const before = show.t;
    show.t += dt;
    const { enter, hold } = HEADLINE_TIMING;
    const mainMat = show.main.material as THREE.MeshBasicMaterial;
    if (show.t < enter + hold) {
      const rest = this.enterX(show, enter);
      const drift = show.t > enter ? -show.side * 0.03 * (show.t - enter) : 0;
      const x = show.t < enter ? this.enterX(show, show.t) : rest + drift;
      show.main.position.set(x, Y, 0);
      mainMat.opacity = 0.95 * Math.min(1, show.t / 0.12);
      show.ghosts.forEach((ghost, i) => {
        const g = GHOSTS[i]!;
        ghost.position.set(this.enterX(show, Math.max(0, show.t - g.lag)), Y, 0);
        (ghost.material as THREE.MeshBasicMaterial).opacity = show.t < enter ? g.alpha * (1 - show.t / enter) : 0;
      });
      return;
    }
    if (before < enter + hold) {
      for (const ghost of show.ghosts) ghost.visible = false;
      this.shatter(show, show.main.position.x);
    }
    const p = Math.min(1, (show.t - enter - hold) / HEADLINE_TIMING.exit);
    for (const piece of show.pieces) {
      piece.mesh.position.x += piece.vx * dt;
      piece.mesh.position.y += piece.vy * dt;
      piece.mesh.rotation.z += piece.spin * dt;
      piece.mesh.scale.multiplyScalar(1 + dt * 0.25);
      piece.material.opacity = 0.95 * (1 - p) * (1 - p);
    }
    if (show.t >= TOTAL) this.end();
  }
  render(gl: THREE.WebGLRenderer): void {
    if (!this.show) return;
    const auto = gl.autoClear;
    gl.autoClear = false;
    gl.clearDepth();
    gl.render(this.scene, this.camera);
    gl.autoClear = auto;
  }
  /** Ends the current headline at once. */
  end(): void {
    const show = this.show;
    if (!show) return;
    for (const mesh of [show.main, ...show.ghosts, ...show.pieces.map((p) => p.mesh)]) mesh.removeFromParent();
    for (const piece of show.pieces) piece.material.map?.dispose();
    for (const material of show.materials) material.dispose();
    this.show = null;
  }
  dispose(): void {
    this.end();
    for (const tex of this.textures.values()) tex.texture.dispose();
    this.textures.clear();
    this.plane.dispose();
  }
}
