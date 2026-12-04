import type { HeadlineTone } from '@kiro-boss/protocol';
import * as THREE from 'three';
import { PALETTE } from '../palette.js';
/**
 * Lit, fogged, depth-tested surfaces for the headline letters: frost words are clear ice,
 * amber words are carved pumpkin flesh. One material per tone, shared by every letter.
 */
export class LetterMaterials {
  private readonly ice = new THREE.MeshPhysicalMaterial({
    color: 0xcfe8ff,
    roughness: 0.18,
    metalness: 0,
    clearcoat: 1,
    clearcoatRoughness: 0.12,
    emissive: new THREE.Color(PALETTE.frost).multiplyScalar(0.12),
  });
  private readonly flesh = new THREE.MeshStandardMaterial({
    color: 0xe0822e,
    roughness: 0.75,
    metalness: 0,
    emissive: new THREE.Color(PALETTE.face).multiplyScalar(0.18),
  });
  get(tone: HeadlineTone): THREE.Material {
    return tone === 'amber' ? this.flesh : this.ice;
  }
  /** The color of the shards a crumbling letter sheds. */
  shardColor(tone: HeadlineTone): number {
    return tone === 'amber' ? PALETTE.chunk : PALETTE.frost;
  }
  dispose(): void {
    this.ice.dispose();
    this.flesh.dispose();
  }
}
