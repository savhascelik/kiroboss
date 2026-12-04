import * as THREE from 'three';

const SAMPLES = 40;
const LIFE = 0.42;

const VERTEX = /* glsl */ `
attribute float aAlpha;
attribute float aSide;
varying float vAlpha;
varying float vSide;
void main() {
  vAlpha = aAlpha;
  vSide = aSide;
  gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
}`;

const FRAGMENT = /* glsl */ `
uniform vec3 uColor;
varying float vAlpha;
varying float vSide;
void main() {
  float edge = 1.0 - vSide * vSide;
  float a = vAlpha * edge;
  gl_FragColor = vec4(uColor * (0.6 + 0.8 * edge), a);
}`;

interface Sample {
  p: THREE.Vector3;
  t: number;
  w: number;
}

/** Camera-facing light ribbon left behind a moving hero. */
export class Trail {
  readonly mesh: THREE.Mesh;
  private readonly samples: Sample[] = [];
  private readonly pos = new Float32Array(SAMPLES * 2 * 3);
  private readonly alpha = new Float32Array(SAMPLES * 2);
  private readonly dir = new THREE.Vector3();
  private readonly side = new THREE.Vector3();
  private readonly view = new THREE.Vector3();

  constructor(scene: THREE.Scene, color: THREE.ColorRepresentation) {
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(this.pos, 3).setUsage(THREE.DynamicDrawUsage));
    geo.setAttribute('aAlpha', new THREE.BufferAttribute(this.alpha, 1).setUsage(THREE.DynamicDrawUsage));
    const sideAttr = new Float32Array(SAMPLES * 2);
    const index: number[] = [];
    for (let i = 0; i < SAMPLES; i++) {
      sideAttr[i * 2] = -1;
      sideAttr[i * 2 + 1] = 1;
      if (i < SAMPLES - 1) {
        const a = i * 2;
        index.push(a, a + 1, a + 2, a + 1, a + 3, a + 2);
      }
    }
    geo.setAttribute('aSide', new THREE.BufferAttribute(sideAttr, 1));
    geo.setIndex(index);
    const mat = new THREE.ShaderMaterial({
      vertexShader: VERTEX,
      fragmentShader: FRAGMENT,
      uniforms: { uColor: { value: new THREE.Color(color) } },
      transparent: true,
      depthWrite: false,
      side: THREE.DoubleSide,
      blending: THREE.AdditiveBlending,
    });
    this.mesh = new THREE.Mesh(geo, mat);
    this.mesh.frustumCulled = false;
    this.mesh.renderOrder = 15;
    scene.add(this.mesh);
  }

  push(point: THREE.Vector3, now: number, width: number): void {
    const last = this.samples[0];
    if (last && last.p.distanceToSquared(point) < 0.0025) {
      last.t = Math.max(last.t, now - 0.05);
      return;
    }
    this.samples.unshift({ p: point.clone(), t: now, w: width });
    if (this.samples.length > SAMPLES) this.samples.length = SAMPLES;
  }

  update(camera: THREE.Camera, now: number): void {
    while (this.samples.length > 0 && now - this.samples[this.samples.length - 1]!.t > LIFE) this.samples.pop();
    const n = this.samples.length;
    for (let i = 0; i < SAMPLES; i++) {
      const s = this.samples[Math.min(i, n - 1)];
      if (!s || i >= n || n < 2) {
        // Collapse unused vertices onto the tail so no stale triangle stretches across the scene.
        const p = s ? s.p : this.view.set(0, -100, 0);
        this.pos.set([p.x, p.y, p.z, p.x, p.y, p.z], i * 6);
        this.alpha[i * 2] = this.alpha[i * 2 + 1] = 0;
        continue;
      }
      const next = this.samples[Math.min(i + 1, n - 1)]!;
      const prev = this.samples[Math.max(i - 1, 0)]!;
      this.dir.subVectors(prev.p, next.p);
      if (this.dir.lengthSq() < 1e-6) this.dir.set(0, 0, 1);
      this.view.subVectors(camera.position, s.p);
      this.side.crossVectors(this.dir, this.view).normalize();
      const age = Math.min(1, (now - s.t) / LIFE);
      const taper = (1 - i / (n - 1)) * (1 - age);
      const w = s.w * taper;
      this.pos.set([s.p.x - this.side.x * w, s.p.y - this.side.y * w, s.p.z - this.side.z * w], i * 6);
      this.pos.set([s.p.x + this.side.x * w, s.p.y + this.side.y * w, s.p.z + this.side.z * w], i * 6 + 3);
      this.alpha[i * 2] = this.alpha[i * 2 + 1] = taper * 0.55;
    }
    const geo = this.mesh.geometry;
    geo.getAttribute('position').needsUpdate = true;
    geo.getAttribute('aAlpha').needsUpdate = true;
  }

  dispose(): void {
    this.mesh.removeFromParent();
    this.mesh.geometry.dispose();
    (this.mesh.material as THREE.Material).dispose();
  }
}
