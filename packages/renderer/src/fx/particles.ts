import * as THREE from 'three';

export interface Emit {
  x: number;
  y: number;
  z: number;
  vx?: number;
  vy?: number;
  vz?: number;
  life: number;
  size: number;
  /** Size multiplier at the end of life. */
  grow?: number;
  color: THREE.ColorRepresentation;
  gravity?: number;
  drag?: number;
}

const VERTEX = /* glsl */ `
attribute float aSize;
attribute float aAlpha;
attribute vec3 aColor;
varying float vAlpha;
varying vec3 vColor;
uniform float uScale;
void main() {
  vAlpha = aAlpha;
  vColor = aColor;
  vec4 mv = modelViewMatrix * vec4(position, 1.0);
  gl_PointSize = aSize * uScale / max(0.1, -mv.z);
  gl_Position = projectionMatrix * mv;
}`;

const FRAGMENT = /* glsl */ `
varying float vAlpha;
varying vec3 vColor;
uniform float uHard;
uniform float uIntensity;
void main() {
  vec2 p = gl_PointCoord - 0.5;
  float d = length(p) * 2.0;
  float soft = pow(max(0.0, 1.0 - d), 1.6);
  float hard = 1.0 - smoothstep(0.75, 1.0, d);
  float a = mix(soft, hard, uHard) * vAlpha * uIntensity;
  if (a < 0.003) discard;
  gl_FragColor = vec4(vColor, a);
}`;

/** CPU-simulated point particles, one draw call per system. */
export class ParticleSystem {
  readonly points: THREE.Points;
  private readonly max: number;
  private readonly pos: Float32Array;
  private readonly vel: Float32Array;
  private readonly col: Float32Array;
  private readonly size: Float32Array;
  private readonly alpha: Float32Array;
  private readonly life: Float32Array;
  private readonly maxLife: Float32Array;
  private readonly base: Float32Array;
  private readonly grow: Float32Array;
  private readonly grav: Float32Array;
  private readonly drag: Float32Array;
  private cursor = 0;
  private readonly material: THREE.ShaderMaterial;
  private readonly tmp = new THREE.Color();

  constructor(scene: THREE.Scene, max: number, additive: boolean) {
    this.max = max;
    this.pos = new Float32Array(max * 3);
    this.vel = new Float32Array(max * 3);
    this.col = new Float32Array(max * 3);
    this.size = new Float32Array(max);
    this.alpha = new Float32Array(max);
    this.life = new Float32Array(max);
    this.maxLife = new Float32Array(max).fill(1);
    this.base = new Float32Array(max);
    this.grow = new Float32Array(max);
    this.grav = new Float32Array(max);
    this.drag = new Float32Array(max);
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(this.pos, 3).setUsage(THREE.DynamicDrawUsage));
    geo.setAttribute('aColor', new THREE.BufferAttribute(this.col, 3).setUsage(THREE.DynamicDrawUsage));
    geo.setAttribute('aSize', new THREE.BufferAttribute(this.size, 1).setUsage(THREE.DynamicDrawUsage));
    geo.setAttribute('aAlpha', new THREE.BufferAttribute(this.alpha, 1).setUsage(THREE.DynamicDrawUsage));
    this.material = new THREE.ShaderMaterial({
      vertexShader: VERTEX,
      fragmentShader: FRAGMENT,
      uniforms: { uScale: { value: 300 }, uHard: { value: additive ? 0 : 0.85 }, uIntensity: { value: 1 } },
      transparent: true,
      depthWrite: false,
      blending: additive ? THREE.AdditiveBlending : THREE.NormalBlending,
    });
    this.points = new THREE.Points(geo, this.material);
    this.points.frustumCulled = false;
    this.points.renderOrder = additive ? 20 : 10;
    scene.add(this.points);
  }

  /** Makes `size` a world-space diameter for the given drawing-buffer height and vertical fov. */
  setViewport(heightPx: number, fovDeg: number): void {
    this.material.uniforms.uScale!.value = (heightPx * 0.5) / Math.tan((fovDeg * Math.PI) / 360);
  }

  /** Multiplier on every particle's opacity. */
  get intensity(): number {
    return this.material.uniforms.uIntensity!.value as number;
  }
  set intensity(value: number) {
    this.material.uniforms.uIntensity!.value = value;
  }

  emit(e: Emit): void {
    const i = this.cursor;
    this.cursor = (this.cursor + 1) % this.max;
    this.pos.set([e.x, e.y, e.z], i * 3);
    this.vel.set([e.vx ?? 0, e.vy ?? 0, e.vz ?? 0], i * 3);
    this.tmp.set(e.color);
    this.col.set([this.tmp.r, this.tmp.g, this.tmp.b], i * 3);
    this.life[i] = e.life;
    this.maxLife[i] = e.life;
    this.base[i] = e.size;
    this.grow[i] = e.grow ?? 1;
    this.grav[i] = e.gravity ?? 0;
    this.drag[i] = e.drag ?? 0;
  }

  update(dt: number): void {
    for (let i = 0; i < this.max; i++) {
      if (this.life[i]! <= 0) {
        this.alpha[i] = 0;
        continue;
      }
      const life = (this.life[i] = this.life[i]! - dt);
      const t = 1 - Math.max(0, life) / this.maxLife[i]!;
      const k = Math.exp(-this.drag[i]! * dt);
      const j = i * 3;
      this.vel[j] = this.vel[j]! * k;
      this.vel[j + 1] = this.vel[j + 1]! * k - this.grav[i]! * dt;
      this.vel[j + 2] = this.vel[j + 2]! * k;
      this.pos[j] = this.pos[j]! + this.vel[j]! * dt;
      this.pos[j + 1] = Math.max(0.02, this.pos[j + 1]! + this.vel[j + 1]! * dt);
      this.pos[j + 2] = this.pos[j + 2]! + this.vel[j + 2]! * dt;
      this.size[i] = this.base[i]! * (1 + (this.grow[i]! - 1) * t);
      this.alpha[i] = life > 0 ? Math.min(1, (1 - t) * 1.6) * Math.min(1, t * 12 + 0.2) : 0;
    }
    const geo = this.points.geometry;
    for (const name of ['position', 'aColor', 'aSize', 'aAlpha']) geo.getAttribute(name).needsUpdate = true;
  }
}
