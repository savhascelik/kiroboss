import * as THREE from 'three';
import { PALETTE } from '../palette.js';
import { soilTexture } from '../textures.js';

const SIZE = 240;
const TILE = 6;

/** Value noise in world space, added to the standard material so the soil never visibly tiles. */
const NOISE_GLSL = /* glsl */ `
float kbHash(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
float kbNoise(vec2 p) {
  vec2 i = floor(p); vec2 f = fract(p);
  vec2 u = f * f * (3.0 - 2.0 * f);
  return mix(mix(kbHash(i), kbHash(i + vec2(1, 0)), u.x), mix(kbHash(i + vec2(0, 1)), kbHash(i + vec2(1, 1)), u.x), u.y);
}
float kbFbm(vec2 p) { return kbNoise(p) * 0.55 + kbNoise(p * 2.3 + 7.1) * 0.3 + kbNoise(p * 5.1 + 3.7) * 0.15; }
`;

export interface Ground {
  mesh: THREE.Mesh;
  follow(focus: THREE.Vector3): void;
}

export function createGround(scene: THREE.Scene): Ground {
  const map = soilTexture();
  map.repeat.set(SIZE / TILE, SIZE / TILE);
  const material = new THREE.MeshStandardMaterial({ color: 0xffffff, map, roughness: 0.97, metalness: 0 });
  material.onBeforeCompile = (shader) => {
    shader.uniforms.uDamp = { value: new THREE.Color(PALETTE.soilDark) };
    shader.uniforms.uDry = { value: new THREE.Color(PALETTE.straw) };
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nvarying vec2 vKbWorld;')
      .replace(
        '#include <worldpos_vertex>',
        '#include <worldpos_vertex>\nvKbWorld = (modelMatrix * vec4(transformed, 1.0)).xz;',
      );
    shader.fragmentShader = shader.fragmentShader
      .replace(
        '#include <common>',
        `#include <common>\nvarying vec2 vKbWorld;\nuniform vec3 uDamp;\nuniform vec3 uDry;\n${NOISE_GLSL}`,
      )
      .replace(
        '#include <map_fragment>',
        `#include <map_fragment>
        float kbLarge = kbFbm(vKbWorld * 0.045);
        float kbSmall = kbFbm(vKbWorld * 0.31);
        diffuseColor.rgb = mix(diffuseColor.rgb, diffuseColor.rgb * uDamp * 3.2, smoothstep(0.45, 0.8, kbLarge) * 0.7);
        diffuseColor.rgb = mix(diffuseColor.rgb, uDry * 0.75, smoothstep(0.62, 0.9, kbSmall) * 0.35);`,
      );
  };
  // The shader is identical for every ground, so let three.js cache one program.
  material.customProgramCacheKey = () => 'kiro-boss-ground';

  const mesh = new THREE.Mesh(new THREE.PlaneGeometry(SIZE, SIZE, 1, 1), material);
  mesh.rotation.x = -Math.PI / 2;
  mesh.renderOrder = -5;
  scene.add(mesh);

  return {
    mesh,
    follow(focus) {
      // Snap to whole texture tiles so the soil stays fixed in world space.
      mesh.position.set(Math.round(focus.x / TILE) * TILE, 0, Math.round(focus.z / TILE) * TILE);
    },
  };
}
