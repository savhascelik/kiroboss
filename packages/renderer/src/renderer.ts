import { leadHero, type World } from '@kiro-boss/game-engine';
import * as THREE from 'three';
import { createAssets, type ActorContext } from './actors/assets.js';
import { ActorSync } from './actors/actor-sync.js';
import { CameraRig, FOV } from './camera-rig.js';
import { FxDirector } from './fx/director.js';
import { OrbView } from './fx/orbs.js';
import { ParticleSystem } from './fx/particles.js';
import { StrikeFx } from './fx/strikes.js';
import { Trail } from './fx/trail.js';
import type { PerformanceProfile } from './pacing.js';
import { createPost, type Post } from './post.js';
import type { GroundPoint, RendererListener, RendererOptions } from './types.js';
import { Atmosphere } from './world/atmosphere.js';
import { createEnvironment, type Environment } from './world/environment.js';
import { PumpkinField, type Avoider } from './world/field.js';
import { createGround, type Ground } from './world/ground.js';
import { FieldLitter } from './world/litter.js';

/**
 * Draws a game-engine World. It never changes the world: everything it shows is
 * derived from the snapshot, the effect log and stable hashes of entity ids.
 */
export class BossRenderer {
  private readonly gl: THREE.WebGLRenderer;
  private readonly scene = new THREE.Scene();
  private readonly rig: CameraRig;
  private readonly env: Environment;
  private readonly ground: Ground;
  private readonly field: PumpkinField;
  private readonly litter: FieldLitter;
  private readonly atmosphere: Atmosphere;
  private readonly glow: ParticleSystem;
  private readonly dust: ParticleSystem;
  private readonly strikes: StrikeFx;
  private readonly orbs: OrbView;
  private readonly actors: ActorSync;
  private readonly director: FxDirector;
  private post: Post | null = null;
  private clock = 0;
  private readonly avoid: Avoider[] = [];
  private world: World | null = null;
  private readonly probe = new THREE.Vector3();
  private whispers = true;
  private performance: PerformanceProfile | null = null;

  constructor(private readonly canvas: HTMLCanvasElement, options: RendererOptions = {}, listener: RendererListener = {}) {
    this.gl = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' });
    this.gl.setPixelRatio(Math.min(window.devicePixelRatio || 1, options.maxPixelRatio ?? 1.75));
    this.gl.toneMapping = THREE.ACESFilmicToneMapping;
    this.gl.toneMappingExposure = 1.15;
    this.gl.outputColorSpace = THREE.SRGBColorSpace;

    this.rig = new CameraRig(1);
    this.env = createEnvironment(this.scene);
    this.ground = createGround(this.scene);
    this.field = new PumpkinField(this.scene);
    this.litter = new FieldLitter(this.scene);
    this.atmosphere = new Atmosphere(this.scene);
    this.glow = new ParticleSystem(this.scene, 2400, true);
    this.dust = new ParticleSystem(this.scene, 1600, false);
    this.strikes = new StrikeFx(this.scene);
    this.orbs = new OrbView(this.scene, this.glow);

    const ctx: ActorContext = {
      scene: this.scene,
      assets: createAssets(),
      glow: this.glow,
      dust: this.dust,
      makeTrail: (color) => new Trail(this.scene, color),
    };
    this.actors = new ActorSync(ctx);
    this.director = new FxDirector({
      glow: this.glow,
      dust: this.dust,
      strikes: this.strikes,
      shake: (amount) => this.rig.shake(amount),
      heroColor: (id) => this.actors.heroLook(id),
      flashHero: (id, amount) => this.actors.flashHero(id, amount),
      listener,
    });
    if (options.quality !== 'low') this.post = createPost(this.gl, this.scene, this.rig.camera);
    this.resize();
  }

  resize(): void {
    const width = Math.max(1, this.canvas.clientWidth);
    const height = Math.max(1, this.canvas.clientHeight);
    this.gl.setSize(width, height, false);
    this.rig.setAspect(width / height);
    this.post?.setSize(width, height);
    const px = height * this.gl.getPixelRatio();
    this.glow.setViewport(px, FOV);
    this.dust.setViewport(px, FOV);
  }

  /** Draws one frame. `dt` is real seconds since the previous frame. */
  render(world: World, dt: number): void {
    const step = Math.min(dt, 0.1);
    this.clock += step;
    const now = this.clock;

    if (this.world !== world) {
      // A different World (a duel starting or ending): rebuild the views and skip its old effects.
      if (this.world) {
        this.actors.reset();
        this.director.reset(world.fxSeq);
        this.rig.reset();
      }
      this.world = world;
    }
    this.actors.sync(world, step, now, this.rig.camera);
    this.director.consume(world);
    this.rig.update(world, step, now);
    const focus = this.rig.focus;

    this.avoid.length = 0;
    for (const hero of world.heroes) this.avoid.push({ x: hero.pos.x, z: hero.pos.z, r: 1.1 });
    for (const foe of world.foes) this.avoid.push({ x: foe.pos.x, z: foe.pos.z, r: foe.kind === 'boss' ? 3.4 : 1.4 });
    const lead = leadHero(world);
    const center = lead ? new THREE.Vector3(lead.pos.x, 0, lead.pos.z) : focus;

    this.env.update(this.rig.camera.position);
    this.ground.follow(center);
    this.field.update(center, this.avoid, step, now);
    this.litter.update(center);
    this.atmosphere.update(focus, now);
    this.orbs.update(world, now);
    // Effects keep real time, so a paused world still lets sparks settle gracefully.
    this.glow.update(step);
    this.dust.update(step);
    this.strikes.update(step);

    if (this.post) this.post.render(now);
    else this.gl.render(this.scene, this.rig.camera);
  }

  /** Ground point under a client-space pointer position, for player commands. */
  pick(clientX: number, clientY: number): GroundPoint | null {
    const rect = this.canvas.getBoundingClientRect();
    const x = ((clientX - rect.left) / rect.width) * 2 - 1;
    const y = -((clientY - rect.top) / rect.height) * 2 + 1;
    return this.rig.groundAt(x, y);
  }

  /** Id of the hero whose chest point is within 28 CSS px of the pointer, nearest first. */
  pickHero(clientX: number, clientY: number): number | null {
    const world = this.world;
    if (!world) return null;
    const rect = this.canvas.getBoundingClientRect();
    let best: number | null = null;
    let bestGap = 28;
    for (const hero of world.heroes) {
      if (hero.action === 'leave') continue;
      this.probe.set(hero.pos.x, 0.9, hero.pos.z).project(this.rig.camera);
      if (this.probe.z > 1 || this.probe.z < -1) continue;
      const sx = rect.left + ((this.probe.x + 1) / 2) * rect.width;
      const sy = rect.top + ((1 - this.probe.y) / 2) * rect.height;
      const gap = Math.hypot(sx - clientX, sy - clientY);
      if (gap < bestGap) {
        bestGap = gap;
        best = hero.id;
      }
    }
    return best;
  }
  /** Shows or hides the whisper words. */
  setWhispers(on: boolean): void {
    this.whispers = on;
  }

  setPerformance(profile: PerformanceProfile): void {
    this.performance = profile;
  }

  /** Slow-motion factor of the current shot; callers multiply the shown sim's dt by it. */
  get timeScale(): number {
    return 1;
  }

  dispose(): void {
    this.post?.dispose();
    this.gl.dispose();
  }
}
