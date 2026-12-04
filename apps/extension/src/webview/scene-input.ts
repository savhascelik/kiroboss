import { foeAt, leadHero, type GameEngine, type World } from '@kiro-boss/game-engine';
import { DUEL_RULES } from '@kiro-boss/protocol';
import type { BossRenderer, GroundPoint, SoundBoard } from '@kiro-boss/renderer';
import type { Dock } from './dock.js';
import type { DuelControl } from './duel-control.js';

/** Duel inputs must stay inside the coordinates the wire guard accepts. */
export const DUEL_AIM_LIMIT = DUEL_RULES.arenaRadius * 1.5;

/**
 * Where a dodge goes: the ground point under the pointer, else the hero's own spot (the
 * engine then dodges out of the current threat). Clamped to `limit` on both axes.
 */
export function dodgeCommand(point: GroundPoint | null, hero: { pos: GroundPoint } | null, limit = Infinity): GroundPoint | null {
  const at = point ?? hero?.pos ?? null;
  if (!at || !Number.isFinite(at.x) || !Number.isFinite(at.z)) return null;
  const clamp = (v: number) => Math.max(-limit, Math.min(limit, v));
  return { x: clamp(at.x), z: clamp(at.z) };
}

/** Keys typed into a form control are not game input. */
export function isFormTarget(target: EventTarget | null): boolean {
  return (
    typeof HTMLElement !== 'undefined' &&
    (target instanceof HTMLInputElement || target instanceof HTMLButtonElement || target instanceof HTMLSelectElement || target instanceof HTMLTextAreaElement)
  );
}

export interface SceneInputDeps {
  canvas: HTMLCanvasElement;
  renderer: BossRenderer;
  sound: SoundBoard;
  dock: Dock;
  duels: DuelControl;
  roundShow: { readonly replaying: boolean; skip(): void };
  muted(): boolean;
  shownEngine(): GameEngine;
  shownWorld(): World;
  /** The live field when online and not in demo mode: clicking a colored spirit asks it to duel. */
  onlineField(): World | null;
  requestDuel(peerId: string): void;
}

/**
 * Canvas and keyboard input. Left click marks, plants or aims; right click or Shift dodges
 * (toward the pointer, or away from a monster under it); Space releases the nova or duel frost.
 */
export function installSceneInput(d: SceneInputDeps): void {
  const { canvas, renderer } = d;
  let pointer: { x: number; y: number } | null = null;

  function dodge(clientX: number | null, clientY: number | null): void {
    if (d.roundShow.replaying) return;
    const point = clientX === null || clientY === null ? null : renderer.pick(clientX, clientY);
    if (d.duels.active) {
      const at = dodgeCommand(point, leadHero(d.duels.world ?? d.shownWorld()), DUEL_AIM_LIMIT);
      if (at) d.duels.input({ kind: 'dodge', x: at.x, z: at.z });
      return;
    }
    const engine = d.shownEngine();
    const at = dodgeCommand(point, leadHero(engine.world));
    if (at) engine.command({ type: 'dodge', x: at.x, z: at.z });
  }

  canvas.addEventListener('pointerdown', (e) => {
    if (e.button !== 0) return;
    if (!d.muted() && d.sound.enabled) d.sound.enable();
    if (d.roundShow.replaying) return d.roundShow.skip();
    if (d.duels.active) {
      const point = renderer.pick(e.clientX, e.clientY);
      if (point) d.duels.input({ kind: 'aim', x: point.x, z: point.z });
      return;
    }
    const field = d.onlineField();
    if (field) {
      const heroId = renderer.pickHero(e.clientX, e.clientY);
      const peer = heroId === null ? null : field.heroes.find((h) => h.id === heroId)?.peerId;
      if (peer) return d.requestDuel(peer);
    }
    const point = renderer.pick(e.clientX, e.clientY);
    if (!point) return;
    const type = d.dock.pointerMode === 'seed' ? 'plant' : 'mark';
    d.shownEngine().command({ type, x: point.x, z: point.z });
  });
  canvas.addEventListener('contextmenu', (e) => {
    e.preventDefault();
    pointer = { x: e.clientX, y: e.clientY };
    dodge(e.clientX, e.clientY);
  });
  canvas.addEventListener('pointerleave', () => {
    pointer = null;
  });
  canvas.addEventListener('pointermove', (e) => {
    pointer = { x: e.clientX, y: e.clientY };
    if (d.duels.active) return;
    const point = renderer.pick(e.clientX, e.clientY);
    canvas.classList.toggle('over-foe', point ? foeAt(d.shownWorld(), point.x, point.z) !== null : false);
    canvas.classList.toggle('mode-seed', d.dock.pointerMode === 'seed');
  });
  window.addEventListener('keydown', (e) => {
    if (e.repeat || isFormTarget(e.target)) return;
    if (e.key === 'Shift') {
      dodge(pointer?.x ?? null, pointer?.y ?? null);
      return;
    }
    if (e.code !== 'Space') return;
    e.preventDefault();
    if (d.duels.active) d.duels.input({ kind: 'frost' });
    else d.shownEngine().command({ type: 'nova' });
  });
}
