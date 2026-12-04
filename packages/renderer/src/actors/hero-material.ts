import * as THREE from 'three';

export interface HeroMaterial {
  material: THREE.MeshPhysicalMaterial;
  uniforms: {
    uTime: { value: number };
    uRim: { value: THREE.Color };
    uRimStrength: { value: number };
    uWave: { value: number };
    uFlash: { value: number };
  };
}

/**
 * Pearl-like spirit material: soft clearcoat, a fresnel rim in the hero's energy color
 * and a rippling hem driven by time. Pure shader work, no textures.
 */
export function heroMaterial(body: THREE.ColorRepresentation, rim: THREE.ColorRepresentation): HeroMaterial {
  const uniforms = {
    uTime: { value: 0 },
    uRim: { value: new THREE.Color(rim) },
    uRimStrength: { value: 1 },
    uWave: { value: 1 },
    uFlash: { value: 0 },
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
      .replace('#include <common>', '#include <common>\nuniform float uTime;\nuniform float uWave;')
      .replace(
        '#include <begin_vertex>',
        `#include <begin_vertex>
        float kbHem = 1.0 - smoothstep(0.0, 0.32, position.y);
        float kbAng = atan(position.z, position.x);
        float kbRipple = sin(kbAng * 5.0 + uTime * 4.5) * 0.06 + sin(kbAng * 3.0 - uTime * 2.7) * 0.03;
        transformed.y += kbRipple * kbHem * uWave;
        transformed.xz *= 1.0 + kbRipple * kbHem * 0.8 * uWave;`,
      );
    shader.fragmentShader = shader.fragmentShader
      .replace(
        '#include <common>',
        '#include <common>\nuniform vec3 uRim;\nuniform float uRimStrength;\nuniform float uFlash;',
      )
      .replace(
        '#include <emissivemap_fragment>',
        `#include <emissivemap_fragment>
        float kbFres = pow(1.0 - clamp(abs(dot(normal, normalize(vViewPosition))), 0.0, 1.0), 2.4);
        totalEmissiveRadiance += uRim * kbFres * uRimStrength * 0.85 + vec3(uFlash);`,
      );
  };
  material.customProgramCacheKey = () => 'kiro-boss-hero';
  return { material, uniforms };
}
