import * as THREE from 'three';
import { arcGeometry } from '../geometry/hero.js';
import { softDotTexture } from '../textures.js';
import { MAX_FLASHES } from './feel.js';

const ARC_FRAGMENT = /* glsl */ `
uniform vec3 uColor;
uniform float uProgress;
uniform float uAlpha;
uniform float uRing;
varying vec2 vUv;
void main() {
  float across = 1.0 - abs(vUv.y * 2.0 - 1.0);
  float a;
  if (uRing > 0.5) {
    a = pow(across, 1.5);
  } else {
    float head = uProgress * 1.25;
    float body = smoothstep(head - 0.75, head, vUv.x) * (1.0 - smoothstep(head, head + 0.04, vUv.x));
    float thick = sin(clamp(vUv.x, 0.0, 1.0) * 3.14159);
    a = body * smoothstep(0.0, 0.25 + 0.5 * (1.0 - thick), across);
    a *= 0.4 + 0.6 * smoothstep(0.3, 1.0, vUv.y);
  }
  a *= uAlpha;
  if (a < 0.003) discard;
  gl_FragColor = vec4(uColor * (1.0 + a), a);
}`;

const ARC_VERTEX = /* glsl */ `
varying vec2 vUv;
void main() { vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`;

interface Live {
  obj: THREE.Object3D;
  t: number;
  dur: number;
  tick(p: number): void;
  pool: THREE.Object3D[];
}

function arcMaterial(): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    vertexShader: ARC_VERTEX,
    fragmentShader: ARC_FRAGMENT,
    uniforms: {
      uColor: { value: new THREE.Color() },
      uProgress: { value: 0 },
      uAlpha: { value: 1 },
      uRing: { value: 0 },
    },
    transparent: true,
    depthWrite: false,
    side: THREE.DoubleSide,
    blending: THREE.AdditiveBlending,
    toneMapped: false,
  });
}

/** Pooled strike shapes: crescent swooshes, shock rings, lances and flashes. */
export class StrikeFx {
  private readonly live: Live[] = [];
  private readonly arcGeo = arcGeometry();
  private readonly ringGeo = arcGeometry(0.94, 1, Math.PI * 2);
  private readonly lanceGeo = new THREE.OctahedronGeometry(1, 0);
  private readonly pillarGeo = new THREE.CylinderGeometry(0.04, 0.22, 1, 6).translate(0, 0.5, 0);
  private readonly dot = softDotTexture();
  private readonly pools = {
    arc: [] as THREE.Object3D[],
    ring: [] as THREE.Object3D[],
    lance: [] as THREE.Object3D[],
    flash: [] as THREE.Object3D[],
    pillar: [] as THREE.Object3D[],
  };

  constructor(private readonly scene: THREE.Scene) {}

  private take(kind: 'arc' | 'ring' | 'lance' | 'flash' | 'pillar', make: () => THREE.Object3D): THREE.Object3D {
    const obj = this.pools[kind].pop() ?? make();
    obj.visible = true;
    this.scene.add(obj);
    return obj;
  }

  private start(obj: THREE.Object3D, dur: number, pool: THREE.Object3D[], tick: (p: number) => void): void {
    this.live.push({ obj, t: 0, dur, tick, pool });
    tick(0);
  }

  arc(x: number, y: number, z: number, facing: number, color: THREE.ColorRepresentation, scale: number, tilt: number, mirror = false): void {
    const mesh = this.take('arc', () => new THREE.Mesh(this.arcGeo, arcMaterial())) as THREE.Mesh;
    const mat = mesh.material as THREE.ShaderMaterial;
    mat.uniforms.uColor!.value.set(color);
    mat.uniforms.uRing!.value = 0;
    mesh.position.set(x, y, z);
    mesh.rotation.set(0, 0, 0);
    mesh.rotateY(facing);
    mesh.rotateZ(tilt);
    mesh.scale.set(mirror ? -scale : scale, scale, scale);
    this.start(mesh, 0.26, this.pools.arc, (p) => {
      mat.uniforms.uProgress!.value = p;
      mat.uniforms.uAlpha!.value = 1 - Math.pow(p, 3);
      mesh.scale.setScalar(scale * (0.9 + 0.25 * p));
      if (mirror) mesh.scale.x *= -1;
    });
  }

  ring(x: number, z: number, color: THREE.ColorRepresentation, radius: number, dur: number, y = 0.06, strength = 0.6): void {
    const mesh = this.take('ring', () => new THREE.Mesh(this.ringGeo, arcMaterial())) as THREE.Mesh;
    const mat = mesh.material as THREE.ShaderMaterial;
    mat.uniforms.uColor!.value.set(color);
    mat.uniforms.uRing!.value = 1;
    mesh.position.set(x, y, z);
    mesh.rotation.set(0, 0, 0);
    this.start(mesh, dur, this.pools.ring, (p) => {
      const e = 1 - Math.pow(1 - p, 3);
      mesh.scale.set(radius * (0.15 + 0.85 * e), 1, radius * (0.15 + 0.85 * e));
      mat.uniforms.uAlpha!.value = strength * (1 - p) * (1 - p);
    });
  }

  /** A thin light line shooting out from (x, z) along `facing`: thrusts, cuts, beams and ground cracks. */
  lance(x: number, y: number, z: number, facing: number, color: THREE.ColorRepresentation, length: number, width = 0.07, dur = 0.24): void {
    const mesh = this.take('lance', () => {
      const mat = new THREE.MeshBasicMaterial({ transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: false });
      return new THREE.Mesh(this.lanceGeo, mat);
    }) as THREE.Mesh;
    const mat = mesh.material as THREE.MeshBasicMaterial;
    mat.color.set(color).multiplyScalar(1.8);
    mesh.position.set(x, y, z);
    mesh.rotation.set(0, facing, 0);
    this.start(mesh, dur, this.pools.lance, (p) => {
      const reach = length * Math.min(1, p * 4);
      mesh.scale.set(width * (1 - p), width * (1 - p), reach / 2);
      mesh.position.set(x + Math.sin(facing) * reach * 0.5, y, z + Math.cos(facing) * reach * 0.5);
      mat.opacity = 1 - p;
    });
  }
  /** An ice pillar rising out of the soil, holding, then sinking back. `delay` is seconds. */
  pillar(x: number, z: number, color: THREE.ColorRepresentation, height: number, dur = 1.1, delay = 0): void {
    const mesh = this.take('pillar', () => {
      const mat = new THREE.MeshBasicMaterial({ transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: false });
      return new THREE.Mesh(this.pillarGeo, mat);
    }) as THREE.Mesh;
    const mat = mesh.material as THREE.MeshBasicMaterial;
    mat.color.set(color).multiplyScalar(1.2);
    mesh.position.set(x, 0, z);
    mesh.rotation.set(0, x * 3.1 + z * 1.7, 0);
    const total = dur + delay;
    this.start(mesh, total, this.pools.pillar, (p) => {
      const t = Math.max(0, (p * total - delay) / dur);
      const rise = t < 0.22 ? 1 - Math.pow(1 - t / 0.22, 3) : t > 0.75 ? 1 - (t - 0.75) / 0.25 : 1;
      mesh.scale.set(1, Math.max(0.001, height * rise), 1);
      mat.opacity = t <= 0 ? 0 : 0.75 * Math.min(1, rise * 1.5);
    });
  }

  flash(x: number, y: number, z: number, color: THREE.ColorRepresentation, size: number, dur = 0.2): void {
    const sprite = this.take('flash', () => {
      const mat = new THREE.SpriteMaterial({ map: this.dot, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: false });
      return new THREE.Sprite(mat);
    }) as THREE.Sprite;
    sprite.material.color.set(color).multiplyScalar(0.9);
    sprite.position.set(x, y, z);
    this.capFlashes();
    this.start(sprite, dur, this.pools.flash, (p) => {
      sprite.scale.setScalar(size * (0.6 + 0.8 * p));
      sprite.material.opacity = 1 - p;
    });
  }

  /** Keeps room for one more flash: drops the oldest while MAX_FLASHES are alive. */
  private capFlashes(): void {
    let alive = 0;
    for (const fx of this.live) if (fx.pool === this.pools.flash) alive += 1;
    for (let i = 0; i < this.live.length && alive >= MAX_FLASHES; ) {
      if (this.live[i]!.pool === this.pools.flash) {
        this.finish(i);
        alive -= 1;
      } else i += 1;
    }
  }

  private finish(index: number): void {
    const fx = this.live[index]!;
    fx.obj.visible = false;
    fx.obj.removeFromParent();
    fx.pool.push(fx.obj);
    this.live.splice(index, 1);
  }

  update(dt: number): void {
    for (let i = this.live.length - 1; i >= 0; i--) {
      const fx = this.live[i]!;
      fx.t += dt;
      const p = Math.min(1, fx.t / fx.dur);
      fx.tick(p);
      if (p >= 1) this.finish(i);
    }
  }
}
