import type { FoeAttack, World } from '@kiro-boss/game-engine';
import * as THREE from 'three';
import { telegraphFill, telegraphRemaining, telegraphTransform, type TelegraphMesh } from './telegraph-shape.js';

/** Warm amber of a foe's wind-up; the last moment brightens toward the hot face color. */
const AMBER = 0xff9a4a;
const HOT = 0xffe2a0;
const BOSS_ALPHA = 0.38;
const SMALL_ALPHA = 0.2;
/** Seconds before landing during which the marker brightens. */
const LAST_MOMENT = 0.15;
const GROUND_Y = 0.03;

const VERTEX = /* glsl */ `
varying vec2 vLocal;
void main() { vLocal = position.xz; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`;

// Radial shapes fill from the center (circle) or apex (cone); a line fills from its origin end.
const FRAGMENT = /* glsl */ `
uniform vec3 uColor;
uniform float uFill;
uniform float uAlpha;
uniform float uLine;
varying vec2 vLocal;
void main() {
  float d = uLine > 0.5 ? vLocal.y + 0.5 : length(vLocal);
  float edge = uLine > 0.5 ? max(abs(vLocal.x) * 2.0, abs(vLocal.y) * 2.0) : d;
  // uAlpha is the opacity of the filled area; the unfilled area is faint, the edges brighter.
  float filled = 1.0 - smoothstep(uFill - 0.02, uFill, d);
  float front = 1.0 - smoothstep(0.0, 0.03, abs(d - uFill));
  float rim = smoothstep(0.93, 0.985, edge);
  float a = min(1.0, uAlpha * (0.3 + 0.7 * filled) + uAlpha * 1.2 * max(front, rim));
  if (a < 0.003) discard;
  gl_FragColor = vec4(uColor, a);
}`;

function markerMaterial(line: boolean): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    vertexShader: VERTEX,
    fragmentShader: FRAGMENT,
    uniforms: {
      uColor: { value: new THREE.Color(AMBER) },
      uFill: { value: 0 },
      uAlpha: { value: SMALL_ALPHA },
      uLine: { value: line ? 1 : 0 },
    },
    transparent: true,
    depthWrite: false,
    blending: THREE.NormalBlending,
    polygonOffset: true,
    polygonOffsetFactor: -2,
    polygonOffsetUnits: -2,
  });
}

/** A unit sector around local +z, flat on the ground. */
function sectorGeometry(thetaLength: number): THREE.BufferGeometry {
  const geo = new THREE.CircleGeometry(1, 40, -Math.PI / 2 - thetaLength / 2, thetaLength);
  return geo.rotateX(-Math.PI / 2);
}

/** A flat strip from local z 0 to 1 that arcs up to height 1 in the middle (volley seed paths). */
function ribbonGeometry(): THREE.BufferGeometry {
  const seg = 16;
  const pos: number[] = [];
  const index: number[] = [];
  for (let i = 0; i <= seg; i++) {
    const t = i / seg;
    const y = 4 * t * (1 - t);
    pos.push(-0.5, y, t, 0.5, y, t);
    if (i < seg) index.push(i * 2, i * 2 + 1, i * 2 + 2, i * 2 + 1, i * 2 + 3, i * 2 + 2);
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  geo.setIndex(index);
  return geo;
}

/**
 * Ground markers for foe attacks being wound up. Every frame it reads `foe.attack` from the
 * snapshot and lays pooled meshes on the soil that fill as the wind-up runs.
 */
export class TelegraphView {
  private readonly disc = sectorGeometry(Math.PI * 2);
  private readonly line = new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2);
  private readonly ribbon = ribbonGeometry();
  private readonly cones = new Map<string, THREE.BufferGeometry>();
  private readonly pools: Record<TelegraphMesh, THREE.Mesh[]> = { disc: [], cone: [], line: [] };
  private readonly ribbons: THREE.Mesh[] = [];
  /** The last attack seen per foe, so a resolving attack's shape is still known. */
  private readonly seen = new Map<number, FoeAttack>();
  private readonly color = new THREE.Color();

  constructor(private readonly scene: THREE.Scene) {}

  /** The attack this foe wound up most recently (it may have just resolved). */
  attackOf(foeId: number): FoeAttack | null {
    return this.seen.get(foeId) ?? null;
  }

  private geometry(kind: TelegraphMesh, thetaLength: number): THREE.BufferGeometry {
    if (kind === 'disc') return this.disc;
    if (kind === 'line') return this.line;
    const key = thetaLength.toFixed(3);
    let geo = this.cones.get(key);
    if (!geo) {
      geo = sectorGeometry(thetaLength);
      this.cones.set(key, geo);
    }
    return geo;
  }

  private take(kind: TelegraphMesh, used: number): THREE.Mesh {
    const pool = this.pools[kind];
    let mesh = pool[used];
    if (!mesh) {
      mesh = new THREE.Mesh(this.disc, markerMaterial(kind === 'line'));
      mesh.renderOrder = -1;
      this.scene.add(mesh);
      pool.push(mesh);
    }
    mesh.visible = true;
    return mesh;
  }

  private takeRibbon(used: number): THREE.Mesh {
    let mesh = this.ribbons[used];
    if (!mesh) {
      const mat = new THREE.MeshBasicMaterial({ color: AMBER, transparent: true, depthWrite: false, side: THREE.DoubleSide, toneMapped: false });
      mesh = new THREE.Mesh(this.ribbon, mat);
      this.scene.add(mesh);
      this.ribbons.push(mesh);
    }
    mesh.visible = true;
    return mesh;
  }

  sync(world: World): void {
    const used: Record<TelegraphMesh, number> = { disc: 0, cone: 0, line: 0 };
    let ribbons = 0;
    const alive = new Set<number>();
    for (const foe of world.foes) {
      alive.add(foe.id);
      const attack = foe.attack;
      if (!attack || foe.phase === 'dying') continue;
      this.seen.set(foe.id, attack);
      const fill = telegraphFill(attack);
      const last = telegraphRemaining(attack) <= LAST_MOMENT;
      const alpha = (foe.kind === 'boss' ? BOSS_ALPHA : SMALL_ALPHA) * (last ? 1.7 : 0.7 + 0.3 * fill);
      this.color.set(last ? HOT : AMBER);
      for (const part of telegraphTransform(attack)) {
        const mesh = this.take(part.mesh, used[part.mesh]++);
        mesh.geometry = this.geometry(part.mesh, part.thetaLength);
        mesh.position.set(part.x, GROUND_Y, part.z);
        mesh.rotation.set(0, part.yaw, 0);
        mesh.scale.set(part.scaleX, 1, part.scaleZ);
        const u = (mesh.material as THREE.ShaderMaterial).uniforms;
        u.uFill!.value = fill;
        u.uAlpha!.value = alpha;
        (u.uColor!.value as THREE.Color).copy(this.color);
        if (attack.shape !== 'volley') continue;
        // A faint arc from the spitter to each impact point.
        const dx = part.x - foe.pos.x;
        const dz = part.z - foe.pos.z;
        const ribbon = this.takeRibbon(ribbons++);
        ribbon.position.set(foe.pos.x, 0.5, foe.pos.z);
        ribbon.rotation.set(0, Math.atan2(dx, dz), 0);
        ribbon.scale.set(0.08, 1.4, Math.hypot(dx, dz));
        (ribbon.material as THREE.MeshBasicMaterial).opacity = 0.12 + 0.2 * fill;
      }
    }
    for (const id of this.seen.keys()) if (!alive.has(id)) this.seen.delete(id);
    for (const kind of ['disc', 'cone', 'line'] as const) {
      const pool = this.pools[kind];
      for (let i = used[kind]; i < pool.length; i++) pool[i]!.visible = false;
    }
    for (let i = ribbons; i < this.ribbons.length; i++) this.ribbons[i]!.visible = false;
  }

  /** A different World is shown: forget remembered attacks. */
  reset(): void {
    this.seen.clear();
  }
}
