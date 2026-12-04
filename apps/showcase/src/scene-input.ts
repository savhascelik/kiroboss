import { foeAt, leadHero, type GameEngine } from '@kiro-boss/game-engine';
import type { BossRenderer } from '@kiro-boss/renderer';
import { SIM_ACTIONS, type Dock, type SimAction } from './dock.js';
import type { DuelController } from './duel-ui.js';

export interface SceneInputDeps {
  canvas: HTMLCanvasElement;
  renderer: BossRenderer;
  engine: GameEngine;
  dock: Dock;
  duel: DuelController;
  roundShow: { readonly replaying: boolean; skip(): void };
  /** Online peer id of the colored spirit under a client point. */
  spiritAt(clientX: number, clientY: number): string | null;
  clickSpirit(peerId: string): void;
  simulate(action: SimAction): void;
}

function isTextTarget(target: EventTarget | null): boolean {
  return target instanceof HTMLInputElement;
}

/**
 * Canvas and keyboard input. Left click marks, plants or aims; right click or Shift dodges
 * (toward the pointer, or away from a monster under it); Space releases the nova or duel frost;
 * the simulator keys push example Kiro events.
 */
export function installSceneInput(d: SceneInputDeps): void {
  const { canvas, renderer, engine, duel } = d;
  let pointer: { x: number; y: number } | null = null;

  /** Dodges at the ground point under (clientX, clientY), else from the hero's own spot. */
  function dodge(clientX: number | null, clientY: number | null): void {
    if (d.roundShow.replaying) return;
    const point = clientX === null || clientY === null ? null : renderer.pick(clientX, clientY);
    const hero = leadHero(duel.active ? duel.world ?? engine.world : engine.world);
    const at = point ?? hero?.pos ?? null;
    if (!at) return;
    if (duel.active) duel.dodge(at.x, at.z);
    else engine.command({ type: 'dodge', x: at.x, z: at.z });
  }

  canvas.addEventListener('pointerdown', (e) => {
    if (e.button !== 0) return;
    if (d.roundShow.replaying) return d.roundShow.skip();
    const point = renderer.pick(e.clientX, e.clientY);
    if (duel.active) {
      if (point) duel.aim(point.x, point.z);
      return;
    }
    const peerId = d.spiritAt(e.clientX, e.clientY);
    if (peerId) return d.clickSpirit(peerId);
    if (!point) return;
    if (d.dock.pointerMode === 'seed') engine.command({ type: 'plant', x: point.x, z: point.z });
    else engine.command({ type: 'mark', x: point.x, z: point.z });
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
    if (duel.active) return;
    const point = renderer.pick(e.clientX, e.clientY);
    canvas.classList.toggle('over-spirit', d.spiritAt(e.clientX, e.clientY) !== null);
    canvas.classList.toggle('over-foe', point ? foeAt(engine.world, point.x, point.z) !== null : false);
  });
  const keys = new Map(SIM_ACTIONS.map(([action, , key]) => [key.toLowerCase(), action]));
  window.addEventListener('keydown', (e) => {
    if (e.repeat || e.ctrlKey || e.metaKey || e.altKey || isTextTarget(e.target)) return;
    const onButton = e.target instanceof HTMLButtonElement;
    if (e.key === 'Shift') {
      if (!onButton) dodge(pointer?.x ?? null, pointer?.y ?? null);
      return;
    }
    if (e.code === 'Space') {
      if (onButton) return;
      e.preventDefault();
      if (duel.active) duel.frost();
      else engine.command({ type: 'nova' });
      return;
    }
    if (e.key === 'Escape') return d.roundShow.replaying ? d.roundShow.skip() : duel.leave();
    const action = keys.get(e.key.toLowerCase());
    if (action) d.simulate(action);
  });
}
