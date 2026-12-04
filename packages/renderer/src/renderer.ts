import { leadHero, type World } from '@kiro-boss/game-engine';
import * as THREE from 'three';
import { createAssets, type ActorContext } from './actors/assets.js';
import { ActorSync } from './actors/actor-sync.js';
import { CameraRig, FOV } from './camera-rig.js';
import { FxDirector } from './fx/director.js';
import { FieldFx } from './fx/field-fx.js';
import { GLOW_ALPHA, STRONG_SHAKE } from './fx/feel.js';
import { OrbView } from './fx/orbs.js';
import { ParticleSystem } from './fx/particles.js';
import { StrikeFx } from './fx/strikes.js';
import { TelegraphView } from './fx/telegraph-view.js';
import { Trail } from './fx/trail.js';
import type { PerformanceProfile } from './pacing.js';
import { createPost, type Post } from './post.js';
import type { GroundPoint, RendererListener, RendererOptions } from './types.js';
import { SceneWords } from './words/scene-words.js';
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
  private readonly telegraphs: TelegraphView;
  private readonly director: FxDirector;
  private readonly fieldFx: FieldFx;
  private readonly words: SceneWords;
  private post: Post | null = null;
  /** Real seconds drawn so far. */
  private clock = 0;
  /** Scene seconds: real time slowed by the camera director's slow motion. */
  private sceneClock = 0;
  private maxPixelRatio: number;
  private readonly avoid: Avoider[] = [];
  private world: World | null = null;
  private readonly probe = new THREE.Vector3();

  constructor(private readonly canvas: HTMLCanvasElement, options: RendererOptions = {}, listener: RendererListener = {}) {
    this.gl = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' });
    this.maxPixelRatio = options.maxPixelRatio ?? 1.75;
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
    this.glow.intensity = GLOW_ALPHA;
    this.dust = new ParticleSystem(this.scene, 1600, false);
    this.strikes = new StrikeFx(this.scene);
    this.orbs = new OrbView(this.scene, this.glow);
    this.words = new SceneWords(this.scene, this.glow, this.dust);
    this.fieldFx = new FieldFx(this.glow, this.dust, listener);
    const ctx: ActorContext = {
      scene: this.scene,
      assets: createAssets(),
      glow: this.glow,
      dust: this.dust,
      makeTrail: (color) => new Trail(this.scene, color),
    };
    this.actors = new ActorSync(ctx);
    this.telegraphs = new TelegraphView(this.scene);
    this.director = new FxDirector({
      glow: this.glow,
      dust: this.dust,
      strikes: this.strikes,
      // Only strong hits move the camera; everyday strikes stay steady.
      shake: (amount) => {
        if (amount >= STRONG_SHAKE) this.rig.shake(amount);
      },
      heroColor: (id) => this.actors.heroLook(id),
      flashHero: (id, amount) => this.actors.flashHero(id, amount),
      joltFoe: (id, facing, strength) => this.actors.joltFoe(id, facing, strength),
      attackOf: (id) => this.telegraphs.attackOf(id),
      field: this.fieldFx,
      listener,
      notice: (world, fx) => {
        this.rig.notice(world, fx, this.clock);
        this.words.notice(fx);
      },
    });
    if (options.quality !== 'low') this.post = createPost(this.gl, this.scene, this.rig.camera, options.bloom ?? true);
    this.resize();
  }

  /** Re-reads the canvas size and devicePixelRatio (the view may have moved to a screen with other scaling). */
  resize(): void {
    const width = Math.max(1, this.canvas.clientWidth);
    const height = Math.max(1, this.canvas.clientHeight);
    this.gl.setPixelRatio(Math.min(window.devicePixelRatio || 1, this.maxPixelRatio));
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
    // Slow motion slows the scene's own motion; the camera and the words keep real time.
    const slow = step * this.rig.timeScale(now);
    this.sceneClock += slow;
    const scene = this.sceneClock;
    if (this.world !== world) {
      // A different World (a duel, a replay, or back to the field): rebuild the views and skip its old effects.
      if (this.world) {
        this.actors.reset();
        this.director.reset(world.fxSeq);
        this.rig.reset();
        this.words.reset();
        this.telegraphs.reset();
        this.fieldFx.reset();
      }
      this.world = world;
    }
    this.actors.sync(world, slow, scene, this.rig.camera);
    this.telegraphs.sync(world);
    this.director.consume(world);
    this.rig.update(world, step, now);
    const focus = this.rig.focus;
    this.avoid.length = 0;
    for (const hero of world.heroes) this.avoid.push({ x: hero.pos.x, z: hero.pos.z, r: 1.1 });
    for (const foe of world.foes) this.avoid.push({ x: foe.pos.x, z: foe.pos.z, r: foe.kind === 'boss' ? 3.4 : 1.4 });
    const lead = leadHero(world);
    const center = lead ? new THREE.Vector3(lead.pos.x, 0, lead.pos.z) : focus;
    this.env.update(this.rig.camera.position);
    // Midnight is eased by the engine; a duel or older world without field life stays at dusk.
    const midnight = world.field?.midnight ?? 0;
    this.env.setMidnight(midnight);
    this.atmosphere.setMidnight(midnight);
    this.ground.follow(center);
    this.field.update(center, this.avoid, slow, scene);
    this.litter.update(center);
    this.atmosphere.update(focus, now);
    this.orbs.update(world, scene);
    // Effects keep running while the world rests, so sparks settle gracefully after Stop.
    this.glow.update(slow);
    this.dust.update(slow);
    this.strikes.update(slow);
    this.fieldFx.update(slow);
    this.words.update(step, this.rig.camera);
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

  /** Shows or hides the whisper words next to new pumpkins. */
  setWhispers(on: boolean): void {
    this.words.setWhispers(on);
  }

  /** Applies a performance profile: bloom on or off and the pixel-ratio cap. */
  setPerformance(profile: PerformanceProfile): void {
    this.maxPixelRatio = profile.maxPixelRatio;
    if (this.post) this.post.setBloom(profile.bloom);
    else if (profile.bloom) this.post = createPost(this.gl, this.scene, this.rig.camera, true);
    this.resize();
  }

  /** Slow-motion factor of the current shot; callers multiply the shown local sim's dt by it. */
  get timeScale(): number {
    return this.rig.timeScale(this.clock);
  }

  dispose(): void {
    this.words.dispose();
    this.post?.dispose();
    this.gl.dispose();
  }
}
