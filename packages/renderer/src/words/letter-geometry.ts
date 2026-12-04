import * as THREE from 'three';
import { groupShapes, simplifyLoop, traceContours, type Loop } from './contour.js';
import { glyphMask } from './glyph-mask.js';
/** Coverage at or above this counts as ink. */
const THRESHOLD = 128;
/** Outline simplification in mask pixels. */
const SIMPLIFY = 0.6;
const EXTRUDE: THREE.ExtrudeGeometryOptions = {
  depth: 0.32,
  bevelEnabled: true,
  bevelThickness: 0.05,
  bevelSize: 0.035,
  bevelSegments: 2,
  curveSegments: 1,
};
export interface Letter {
  /** Cap height 1, baseline at y = 0, centered on its advance, depth centered on z = 0. */
  geometry: THREE.BufferGeometry;
  /** Advance width in cap heights. */
  advance: number;
}
/**
 * Solid letters for world-space headlines: each glyph is rasterized, its outline traced and
 * extruded with a soft bevel. Built once per character and shared by every headline.
 */
export class LetterGeometries {
  private readonly cache = new Map<string, Letter>();
  get(char: string): Letter {
    let letter = this.cache.get(char);
    if (!letter) {
      letter = buildLetter(char);
      this.cache.set(char, letter);
    }
    return letter;
  }
  dispose(): void {
    for (const letter of this.cache.values()) letter.geometry.dispose();
    this.cache.clear();
  }
}
function buildLetter(char: string): Letter {
  const glyph = glyphMask(char);
  const scale = 1 / Math.max(1, glyph.capHeight);
  const center = glyph.left + glyph.advance / 2;
  // Mask rows grow downward; letter space grows upward from the baseline.
  const toVec = (loop: Loop): THREE.Vector2[] =>
    simplifyLoop(loop, SIMPLIFY).map((p) => new THREE.Vector2((p.x - center) * scale, (glyph.baseline - p.y) * scale));
  const shapes = groupShapes(traceContours(glyph.mask, THRESHOLD)).map((s) => {
    const shape = new THREE.Shape(toVec(s.outer));
    for (const hole of s.holes) shape.holes.push(new THREE.Path(toVec(hole)));
    return shape;
  });
  const geometry = shapes.length > 0 ? new THREE.ExtrudeGeometry(shapes, EXTRUDE) : new THREE.BufferGeometry();
  geometry.translate(0, 0, -(EXTRUDE.depth ?? 0) / 2);
  geometry.computeBoundingSphere();
  return { geometry, advance: glyph.advance * scale };
}
