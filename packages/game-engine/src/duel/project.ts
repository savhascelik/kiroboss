import {
  DUEL_RULES,
  styleForWeapon,
  type DuelAction,
  type DuelResult,
  type DuelSide,
  type DuelSnapshot,
  type DuelSpiritSnap,
  type WeaponFamily,
} from '@kiro-boss/protocol';
import { makeFoe, newHeroCombat } from '../actor-factory.js';
import { hashString } from '../rng.js';
import { FOES, STYLES } from '../tuning.js';
import type { Foe, Hero, HeroAction, World } from '../types.js';
import { allocId, createWorld, emit, trimFx } from '../world.js';
import { projectFx, projectResult, type FxContext } from './project-fx.js';
import type { DuelHud } from './session.js';
/** How fast drawn spirits close the gap to the latest snapshot (per second). */
const FOLLOW_RATE = 14;
/** Farther than this and the spirit jumps instead of gliding (a missed snapshot burst). */
const SNAP_DISTANCE = 6;
const ACTIONS: Record<DuelAction, HeroAction> = {
  idle: 'idle',
  run: 'run',
  dash: 'dash',
  strike: 'strike',
  frost: 'strike',
  stagger: 'stagger',
  frozen: 'stagger',
  clash: 'stagger',
  windup: 'strike',
  dodge: 'dodge',
};
const swinging = (a: DuelAction) => a === 'windup' || a === 'strike' || a === 'frost';
interface SideView {
  hero: Hero;
  /** Seconds into the current swing, or -1. */
  swing: number;
  last: DuelSpiritSnap | null;
}
function makeHero(world: World, side: DuelSide, local: boolean, opponent: DuelHud['opponent'], weapon: WeaponFamily): Hero {
  const x = side === 0 ? -DUEL_RULES.startX : DUEL_RULES.startX;
  return {
    id: allocId(world),
    sessionId: local ? 'duel:you' : 'duel:opponent',
    role: local ? 'main' : 'window',
    style: styleForWeapon(weapon),
    pos: { x, z: 0 },
    vel: { x: 0, z: 0 },
    facing: side === 0 ? Math.PI / 2 : -Math.PI / 2,
    action: 'idle',
    actionT: 0,
    dashCooldown: 0,
    targetId: null,
    empowered: 0,
    strikes: 0,
    hitDone: true,
    presence: 1,
    spirit: local ? 'pearl' : opponent.color,
    label: local ? null : opponent.ghost ? opponent.name : `@${opponent.handle}`,
    folder: null,
    peerId: null,
    combat: newHeroCombat(),
  };
}
/**
 * Projects duel snapshots into a World the field renderer can draw: the local
 * side is a pearl spirit (role main), the opponent a colored one, duel pumpkins
 * are zero-value sprouts, and duel effects become clash, charge, harvest and dash.
 */
export class DuelProjection {
  readonly world: World;
  readonly hud: DuelHud;
  private readonly sides: [SideView, SideView];
  private readonly pumpkins = new Map<number, Foe>();
  private target: DuelSnapshot | null = null;
  private readonly fxContext: FxContext;
  private ended = false;
  constructor(
    seed: number,
    you: DuelSide,
    opponent: DuelHud['opponent'],
    readonly weapons: [WeaponFamily, WeaponFamily],
    quiet = false,
  ) {
    this.world = createWorld(seed);
    this.world.running = true;
    this.world.timeScale = 1;
    this.world.mode = 'duel';
    // Look across the arena: the camera sits behind the local spirit, facing the opponent.
    this.world.march = you === 0 ? Math.PI / 2 : -Math.PI / 2;
    const a = makeHero(this.world, 0, you === 0, opponent, weapons[0]);
    const b = makeHero(this.world, 1, you === 1, opponent, weapons[1]);
    this.world.heroes.push(you === 0 ? a : b, you === 0 ? b : a);
    this.sides = [
      { hero: a, swing: -1, last: null },
      { hero: b, swing: -1, last: null },
    ];
    this.fxContext = { world: this.world, heroes: [a, b], weapons, quiet };
    this.hud = {
      countdown: DUEL_RULES.countdownSeconds,
      timeLeft: DUEL_RULES.roundSeconds,
      hp: [DUEL_RULES.maxHp, DUEL_RULES.maxHp],
      charge: [0, 0],
      you,
      opponent,
    };
  }
  heroFor(side: DuelSide): Hero {
    return this.sides[side].hero;
  }
  /** Takes the latest snapshot: HUD, pumpkins and effects now; positions glide in `step`. */
  apply(snapshot: DuelSnapshot): void {
    this.target = snapshot;
    const hud = this.hud;
    hud.countdown = snapshot.countdown;
    hud.timeLeft = snapshot.timeLeft;
    hud.hp = [snapshot.spirits[0].hp, snapshot.spirits[1].hp];
    hud.charge = [snapshot.spirits[0].charge, snapshot.spirits[1].charge];
    for (const side of [0, 1] as const) this.applySide(side, snapshot.spirits[side]);
    this.applyPumpkins(snapshot);
    for (const fx of snapshot.fx) projectFx(this.fxContext, fx, snapshot);
  }
  /** The duel's end, once: a knockout bursts at the loser with the K.O. headline. */
  applyResult(result: DuelResult): void {
    if (this.ended) return;
    this.ended = true;
    projectResult(this.fxContext, result);
  }
  /** Puts the spirits on the latest snapshot at once (a replay's first frame). */
  jump(): void {
    const target = this.target;
    if (!target) return;
    for (const side of [0, 1] as const) {
      const hero = this.sides[side].hero;
      hero.pos.x = target.spirits[side].x;
      hero.pos.z = target.spirits[side].z;
      hero.facing = target.spirits[side].facing;
    }
  }
  private applySide(side: DuelSide, snap: DuelSpiritSnap): void {
    const view = this.sides[side];
    const prev = view.last;
    // The wind-up starts the drawn swing; the strike that follows it continues the same swing.
    if (swinging(snap.action) && (!prev || !swinging(prev.action))) {
      view.swing = 0;
      view.hero.strikes += 1;
    }
    if (prev && snap.charge > prev.charge) {
      emit(this.world, { type: 'charge', heroId: view.hero.id, charge: snap.charge });
    }
    if (prev && (snap.action === 'stagger' || snap.action === 'frozen') && prev.action !== snap.action) view.hero.actionT = 0;
    view.hero.empowered = snap.charge;
    view.last = snap;
  }
  private applyPumpkins(snapshot: DuelSnapshot): void {
    const world = this.world;
    const seen = new Set<number>();
    for (const p of snapshot.pumpkins) {
      seen.add(p.id);
      let foe = this.pumpkins.get(p.id);
      if (!foe) {
        if (p.phase === 'cut') continue;
        foe = makeFoe({
          id: allocId(world),
          kind: 'sprout',
          category: 'other',
          pos: { x: p.x, z: p.z },
          hp: 1,
          maxHp: 1,
          phase: p.phase === 'rising' ? 'rising' : 'active',
          phaseT: 0,
          age: 0,
          value: 0,
          practice: false,
          marked: false,
          attackT: Infinity,
          frozen: 0,
          look: hashString(`duel-pumpkin-${p.id}`),
          hitFlash: 0,
          roomBossId: null,
          pulsePeer: null,
        });
        this.pumpkins.set(p.id, foe);
        world.foes.push(foe);
        emit(world, { type: 'spawn', foeId: foe.id, kind: 'sprout', x: p.x, z: p.z });
        continue;
      }
      if (p.phase === 'ripe' && foe.phase === 'rising') {
        foe.phase = 'active';
        foe.phaseT = 0;
      } else if (p.phase === 'cut' && foe.phase !== 'dying') {
        foe.phase = 'dying';
        foe.phaseT = 0;
        foe.hp = 0;
        emit(world, { type: 'harvest', foeId: foe.id, kind: 'sprout', x: foe.pos.x, z: foe.pos.z, value: 0 });
      }
    }
    for (const [id, foe] of this.pumpkins) {
      if (seen.has(id) || (foe.phase === 'dying' && foe.phaseT < FOES.sprout.dieTime)) continue;
      this.pumpkins.delete(id);
      world.foes = world.foes.filter((f) => f !== foe);
    }
  }
  /** Advances the drawn state by `dt` real seconds. */
  step(dt: number): void {
    const world = this.world;
    world.tick += 1;
    world.time += dt;
    const target = this.target;
    const blend = 1 - Math.exp(-FOLLOW_RATE * dt);
    for (const side of [0, 1] as const) {
      const view = this.sides[side];
      const hero = view.hero;
      const snap = target?.spirits[side];
      if (snap) {
        const ox = hero.pos.x;
        const oz = hero.pos.z;
        const far = Math.hypot(snap.x - ox, snap.z - oz) > SNAP_DISTANCE;
        hero.pos.x = far ? snap.x : ox + (snap.x - ox) * blend;
        hero.pos.z = far ? snap.z : oz + (snap.z - oz) * blend;
        hero.vel.x = dt > 0 && !far ? (hero.pos.x - ox) / dt : 0;
        hero.vel.z = dt > 0 && !far ? (hero.pos.z - oz) / dt : 0;
        hero.facing = snap.facing;
      }
      hero.actionT += dt;
      if (view.swing >= 0) {
        hero.action = 'strike';
        hero.actionT = view.swing;
        view.swing += dt;
        if (view.swing >= STYLES[hero.style].swing) view.swing = -1;
      } else if (snap) {
        hero.action = ACTIONS[snap.action];
        if (snap.action === 'frozen') hero.actionT = Math.min(hero.actionT, 0.5);
      }
    }
    for (const foe of world.foes) {
      foe.age += dt;
      foe.phaseT += dt;
      foe.hitFlash = Math.max(0, foe.hitFlash - dt * 5);
    }
    trimFx(world);
  }
}
