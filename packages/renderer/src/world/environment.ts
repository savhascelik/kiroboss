import * as THREE from 'three';
import { PALETTE } from '../palette.js';
import { FOG_DUSK, midnightLook } from './midnight-look.js';

/** Direction toward the low autumn sun (behind the field, slightly left). */
export const SUN_DIRECTION = new THREE.Vector3(-0.45, 0.22, 1).normalize();

const SKY_VERTEX = /* glsl */ `
varying vec3 vDir;
void main() {
  vDir = normalize(position);
  vec4 p = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
  gl_Position = p.xyww;
}`;

const SKY_FRAGMENT = /* glsl */ `
uniform vec3 uZenith;
uniform vec3 uHorizon;
uniform vec3 uSun;
uniform vec3 uSunDir;
varying vec3 vDir;
void main() {
  vec3 d = normalize(vDir);
  float h = clamp(d.y, -0.2, 1.0);
  vec3 col = mix(uHorizon, uZenith, smoothstep(0.0, 0.55, h));
  float sun = max(dot(d, normalize(uSunDir)), 0.0);
  col += uSun * (pow(sun, 6.0) * 0.35 + pow(sun, 60.0) * 0.4) * smoothstep(-0.1, 0.25, h + 0.1);
  col = mix(col, uHorizon, smoothstep(0.08, -0.05, h));
  gl_FragColor = vec4(col, 1.0);
  #include <colorspace_fragment>
}`;

export interface Environment {
  sky: THREE.Mesh;
  sun: THREE.DirectionalLight;
  update(focus: THREE.Vector3): void;
  /** Blends toward midnight: 0 = autumn dusk, 1 = denser fog and cool blue light. */
  setMidnight(amount: number): void;
}

export function createEnvironment(scene: THREE.Scene): Environment {
  const background = new THREE.Color(PALETTE.fog);
  const fog = new THREE.FogExp2(PALETTE.fog, FOG_DUSK);
  scene.background = background;
  scene.fog = fog;

  const sky = new THREE.Mesh(
    new THREE.SphereGeometry(300, 32, 16),
    new THREE.ShaderMaterial({
      vertexShader: SKY_VERTEX,
      fragmentShader: SKY_FRAGMENT,
      side: THREE.BackSide,
      depthWrite: false,
      fog: false,
      uniforms: {
        uZenith: { value: new THREE.Color(PALETTE.skyZenith) },
        uHorizon: { value: new THREE.Color(PALETTE.fog) },
        uSun: { value: new THREE.Color(PALETTE.sunGlow) },
        uSunDir: { value: SUN_DIRECTION.clone() },
      },
    }),
  );
  sky.renderOrder = -10;
  sky.frustumCulled = false;
  scene.add(sky);

  const hemi = new THREE.HemisphereLight(PALETTE.hemiSky, PALETTE.hemiGround, 0.95);
  scene.add(hemi);

  const sun = new THREE.DirectionalLight(PALETTE.sunLight, 2.8);
  sun.position.copy(SUN_DIRECTION).multiplyScalar(40);
  scene.add(sun);
  scene.add(sun.target);

  const moon = new THREE.DirectionalLight(PALETTE.moonLight, 0.5);
  moon.position.set(0.6, 0.8, -0.5).multiplyScalar(40);
  scene.add(moon);
  scene.add(moon.target);

  const horizon = (sky.material as THREE.ShaderMaterial).uniforms.uHorizon!.value as THREE.Color;
  const base = { sun: sun.intensity, hemi: hemi.intensity, moon: moon.intensity };
  let shown = -1;

  return {
    sky,
    sun,
    setMidnight(amount) {
      // Skip the work when nothing changed (most frames).
      if (Math.abs(amount - shown) < 0.002) return;
      shown = amount;
      const look = midnightLook(amount);
      fog.density = look.fogDensity;
      fog.color.setHex(look.fogColor);
      background.setHex(look.fogColor);
      horizon.setHex(look.fogColor);
      sun.color.setHex(look.sunColor);
      sun.intensity = base.sun * look.lightScale;
      hemi.color.setHex(look.hemiColor);
      hemi.intensity = base.hemi * look.lightScale;
      // The moon gains a little as the sun cools, so silhouettes stay readable.
      moon.intensity = base.moon * (1 + (1 - look.lightScale));
    },
    update(focus) {
      sky.position.copy(focus);
      sun.target.position.copy(focus);
      sun.position.copy(focus).addScaledVector(SUN_DIRECTION, 40);
      moon.target.position.copy(focus);
      moon.position.copy(focus).add(new THREE.Vector3(24, 32, -20));
    },
  };
}
