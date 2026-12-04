import { createWorld, makeFoe, newHeroCombat, type Foe, type FxEvent, type Hero, type World } from '@kiro-boss/game-engine';
import { describe, expect, it } from 'vitest';
import { CameraDirector, SLOW_MOTION } from './director.js';
import { bossDistance, duelDistance, duelFraming, SHOT_GAP_SECONDS } from './shots.js';
function hero(id: number, x: number, z: number, peerId: string | null = null): Hero {
  return {
    id,
    sessionId: `s${id}`,
    role: id === 1 ? 'main' : 'window',
    style: 'blade',
    pos: { x, z },
    vel: { x: 0, z: 0 },
    facing: 0,
    action: 'idle',
    actionT: 0,
    dashCooldown: 0,
    targetId: null,
    empowered: 0,
    strikes: 0,
    hitDone: false,
    presence: 1,
    spirit: null,
    label: null,
    folder: null,
    peerId,
    combat: newHeroCombat(),
  };
}
function boss(id: number, x: number, z: number): Foe {
  return makeFoe({
    id, kind: 'boss', category: 'write', pos: { x, z }, hp: 40, maxHp: 40, phase: 'active', phaseT: 0, age: 0,
    value: 10, practice: false, marked: false, attackT: 1, frozen: 0, look: 1, hitFlash: 0, roomBossId: null, pulsePeer: null,
  });
}
function world(): World {
  const w = createWorld(7);
  w.heroes.push(hero(1, 0, 0), hero(2, 3, 0, 'peer-a'));
  return w;
}
function crit(heroId: number): FxEvent {
  return { type: 'strike', heroId, foeId: 9, style: 'blade', x: 0, z: 1, facing: 0, crit: true, weapon: 'crescent', technique: 'combo', combo: 0 };
}
describe('framing', () => {
  it('pulls the duel camera back as the spirits part, within 10..22', () => {
    expect(duelDistance(0)).toBe(10);
    expect(duelDistance(4)).toBeCloseTo(12.6);
    expect(duelDistance(8)).toBeGreaterThan(duelDistance(6));
    expect(duelDistance(40)).toBe(22);
    const near = duelFraming({ x: 0, z: 0 }, { x: 2, z: 0 }, 0);
    const far = duelFraming({ x: 0, z: 0 }, { x: 10, z: 0 }, 0);
    expect(far.distance).toBeGreaterThan(near.distance);
    expect(far.x).toBe(5);
  });
  it('frames a boss from farther away than the follow shot', () => {
    expect(bossDistance(0)).toBe(16);
    expect(bossDistance(100)).toBe(26);
  });
});
describe('CameraDirector slow motion', () => {
  it('plays one slow motion for two local critical hits 2 s apart', () => {
    const d = new CameraDirector();
    const w = world();
    d.notice(w, crit(1), 0);
    expect(d.timeScale(0.1)).toBe(SLOW_MOTION.critical.factor);
    d.notice(w, crit(1), 2);
    expect(d.slowMotions).toBe(1);
    expect(d.timeScale(2.1)).toBe(1);
    d.notice(w, crit(1), 8.5);
    expect(d.slowMotions).toBe(2);
  });
  it('ignores critical hits of online spirits', () => {
    const d = new CameraDirector();
    d.notice(world(), crit(2), 0);
    expect(d.slowMotions).toBe(0);
    expect(d.timeScale(0.1)).toBe(1);
  });
  it('keeps weapon clashes at least 2 s apart', () => {
    const d = new CameraDirector();
    const w = world();
    const clash: FxEvent = { type: 'weaponClash', heroId: 1, targetId: 2, x: 0, z: 0 };
    d.notice(w, clash, 0);
    d.notice(w, clash, 1);
    d.notice(w, clash, 2.5);
    expect(d.slowMotions).toBe(2);
    expect(d.timeScale(2.6)).toBe(SLOW_MOTION.clash.factor);
  });
  it('slows a local perfect dodge, keeps two 2 s apart and ignores plain and online dodges', () => {
    const d = new CameraDirector();
    const w = world();
    const dodge = (heroId: number, perfect: boolean): FxEvent => ({ type: 'dodge', heroId, x: 0, z: 0, facing: 0, perfect, player: true });
    d.notice(w, dodge(1, false), 0);
    d.notice(w, dodge(2, true), 0);
    expect(d.slowMotions).toBe(0);
    d.notice(w, dodge(1, true), 1);
    expect(d.timeScale(1.1)).toBe(SLOW_MOTION.perfect.factor);
    expect(d.timeScale(1 + SLOW_MOTION.perfect.seconds + 0.01)).toBe(1);
    d.notice(w, dodge(1, true), 2);
    expect(d.slowMotions).toBe(1);
    d.notice(w, dodge(1, true), 3.1);
    expect(d.slowMotions).toBe(2);
  });
});
describe('CameraDirector shots', () => {
  it('waits the minimum gap between shot changes', () => {
    const d = new CameraDirector();
    const w = world();
    d.reset(w, 0);
    expect(d.shot).toBe('follow');
    w.foes.push(boss(5, 8, 8));
    d.notice(w, { type: 'spawn', foeId: 5, kind: 'boss', x: 8, z: 8 }, 1);
    expect(d.update(w, 1)).toBe('follow');
    expect(d.update(w, SHOT_GAP_SECONDS + 0.1)).toBe('bossRise');
    w.foes[0]!.phase = 'dying';
    expect(d.update(w, SHOT_GAP_SECONDS + 1)).toBe('bossRise');
    expect(d.update(w, 2 * SHOT_GAP_SECONDS + 0.2)).toBe('follow');
  });
  it('cuts to duel and replay shots at once', () => {
    const d = new CameraDirector();
    const w = world();
    d.reset(w, 0);
    w.mode = 'duel';
    expect(d.update(w, 0.5)).toBe('duel');
    w.replay = { kind: 'knockout', t: 0, seconds: 1.6, speed: 0.4 };
    expect(d.update(w, 0.6)).toBe('knockout');
    w.mode = 'field';
    w.replay = { kind: 'round', t: 0, seconds: 7, speed: 1 };
    expect(d.update(w, 0.7)).toBe('roundReplay');
  });
});
