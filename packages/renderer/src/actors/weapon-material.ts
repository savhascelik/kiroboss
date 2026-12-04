import * as THREE from 'three';
export interface WeaponMaterial {
  material: THREE.MeshPhysicalMaterial;
  uniforms: {
    uTime: { value: number };
    uRim: { value: THREE.Color };
    uRimStrength: { value: number };
    uCore: { value: THREE.Color };
    uGlow: { value: number };
  };
}
/**
 * The weapon in the spirit's own pearl: the hero's surface with a fresnel rim, a band of rim
 * light flowing from the grip to the tip, and a frost core glowing through the middle.
 * Every weapon geometry runs along +y from its grip, so position.y is the length along the blade.
 */
export function weaponMaterial(body: THREE.ColorRepresentation, rim: THREE.ColorRepresentation, core: THREE.ColorRepresentation): WeaponMaterial {
  const uniforms = {
    uTime: { value: 0 },
    uRim: { value: new THREE.Color(rim) },
    uRimStrength: { value: 1 },
    uCore: { value: new THREE.Color(core) },
    uGlow: { value: 1 },
  };
  const material = new THREE.MeshPhysicalMaterial({
    color: body,
    roughness: 0.32,
    metalness: 0,
    clearcoat: 0.7,
    clearcoatRoughness: 0.25,
    sheen: 0.25,
    sheenColor: new THREE.Color(rim).lerp(new THREE.Color(0xffffff), 0.8),
    sheenRoughness: 0.5,
    emissive: new THREE.Color(body).multiplyScalar(0.16),
  });
  material.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, uniforms);
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nvarying float vKbY;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvKbY = position.y;');
    shader.fragmentShader = shader.fragmentShader
      .replace(
        '#include <common>',
        '#include <common>\nvarying float vKbY;\nuniform float uTime;\nuniform vec3 uRim;\nuniform float uRimStrength;\nuniform vec3 uCore;\nuniform float uGlow;',
      )
      .replace(
        '#include <emissivemap_fragment>',
        `#include <emissivemap_fragment>
        float kbFres = pow(1.0 - clamp(abs(dot(normal, normalize(vViewPosition))), 0.0, 1.0), 2.4);
        float kbHead = mod(uTime * 2.2, 2.2) - 0.3;
        float kbBand = smoothstep(kbHead - 0.4, kbHead, vKbY) * (1.0 - smoothstep(kbHead, kbHead + 0.06, vKbY));
        totalEmissiveRadiance += uRim * (kbFres * 0.85 + kbBand * 0.45) * uRimStrength;
        totalEmissiveRadiance += uCore * pow(1.0 - kbFres, 3.0) * 0.6 * uGlow;`,
      );
  };
  material.customProgramCacheKey = () => 'kiro-boss-weapon';
  return { material, uniforms };
}
