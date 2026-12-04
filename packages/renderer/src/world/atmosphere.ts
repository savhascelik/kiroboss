import * as THREE from 'three';
import { PALETTE } from '../palette.js';
import { seeded, softDotTexture } from '../textures.js';
import { midnightLook, mixColor } from './midnight-look.js';

const MOTES = 200;
const EMBER = 0xffc58a;
const BOX = 36;

/** Slow embers drifting through the air around the focus. Pure decoration. */
export class Atmosphere {
  private readonly motes: THREE.Points;
  private readonly seeds: Float32Array;
  private readonly positions: Float32Array;

  constructor(scene: THREE.Scene) {
    const rnd = seeded(5);
    this.positions = new Float32Array(MOTES * 3);
    this.seeds = new Float32Array(MOTES * 3);
    for (let i = 0; i < MOTES; i++) {
      this.seeds[i * 3] = rnd() * BOX;
      this.seeds[i * 3 + 1] = rnd();
      this.seeds[i * 3 + 2] = rnd() * BOX;
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(this.positions, 3));
    this.motes = new THREE.Points(
      geo,
      new THREE.PointsMaterial({
        map: softDotTexture(),
        color: EMBER,
        size: 0.12,
        transparent: true,
        opacity: 0.7,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
        sizeAttenuation: true,
      }),
    );
    this.motes.frustumCulled = false;
    scene.add(this.motes);
  }

  /** Embers dim and cool toward midnight. */
  setMidnight(amount: number): void {
    const look = midnightLook(amount);
    const mat = this.motes.material as THREE.PointsMaterial;
    mat.opacity = look.emberOpacity;
    mat.color.setHex(mixColor(EMBER, PALETTE.essence, Math.min(1, Math.max(0, amount)) * 0.5));
  }

  update(focus: THREE.Vector3, time: number): void {
    const wrap = (v: number, c: number) => c - BOX / 2 + ((((v - c + BOX / 2) % BOX) + BOX) % BOX);
    for (let i = 0; i < MOTES; i++) {
      const sx = this.seeds[i * 3]!;
      const sy = this.seeds[i * 3 + 1]!;
      const sz = this.seeds[i * 3 + 2]!;
      const x = sx + time * 0.25 + Math.sin(time * 0.3 + sy * 20) * 0.6;
      const z = sz + time * 0.12;
      this.positions[i * 3] = wrap(x, focus.x);
      this.positions[i * 3 + 1] = 0.3 + ((sy * 4 + Math.sin(time * 0.5 + sy * 9) * 0.3 + time * 0.05) % 4);
      this.positions[i * 3 + 2] = wrap(z, focus.z);
    }
    this.motes.geometry.getAttribute('position').needsUpdate = true;
  }
}
