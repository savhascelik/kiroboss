import { DemoStream, foeAt, GameEngine } from '@kiro-boss/game-engine';
import { DEFAULT_CREDIT_BUDGET, estimateCredits, type KiroEvent } from '@kiro-boss/protocol';
import { BossRenderer, SoundBoard } from '@kiro-boss/renderer';
import { Dock, SIM_ACTIONS, type DockPanel } from './dock.js';
import { DuelController } from './duel-ui.js';
import { Hud } from './hud.js';
import { MODEL_OPTIONS, ModelPicker } from './model-picker.js';
import { OnlineMode } from './online/online-mode.js';
import { PeerSim } from './peer-sim.js';
import { createSimulator } from './sim-actions.js';
import './style.css';
import './duel.css';
import './online.css';
const canvas = document.getElementById('scene') as HTMLCanvasElement;
const stage = document.getElementById('stage') as HTMLElement;
const dockRoot = document.getElementById('dock') as HTMLElement;
const params = new URLSearchParams(location.search);
const engine = new GameEngine(Number(params.get('seed') ?? 1031));
const sound = new SoundBoard();
let renderer: BossRenderer;
try {
  renderer = new BossRenderer(canvas, { quality: params.get('quality') === 'low' ? 'low' : 'high' }, sound);
} catch {
  stage.classList.add('no-webgl');
  stage.textContent = 'This preview needs WebGL.';
  throw new Error('WebGL is not available');
}
// Manual model picker: the hero's strike follows it at once, and every event spends model-weighted estimated credits.
const startModel = MODEL_OPTIONS.find((o) => o.tier === params.get('model'))?.model ?? MODEL_OPTIONS[1]!.model;
const startBudget = Math.max(1, Math.round(Number(params.get('budget')) || DEFAULT_CREDIT_BUDGET));
const picker = new ModelPicker(dockRoot, { model: startModel, budget: startBudget }, {
  onModel: (model) => engine.setModel(model),
  onBudget: () => {},
});
engine.setModel(picker.model);
let online: OnlineMode;
const push = (event: KiroEvent) => {
  const estimated: KiroEvent = { ...event, credits: estimateCredits(event.trigger, picker.model) };
  engine.push(estimated);
  online.noteLocalEvent(estimated);
};
const demo = new DemoStream(push, { now: () => Date.now(), model: () => picker.model });
demo.auto = params.get('auto') !== '0';
if (!demo.auto) demo.clear();
const hud = new Hud(document.getElementById('hud') as HTMLElement);
const simulate = createSimulator(demo, engine);
const peerCount = Math.max(0, Math.min(7, Math.floor(Number(params.get('peers')) || 0)));
const peers = peerCount > 0 ? new PeerSim(engine, peerCount) : null;
let duelSeed = Number(params.get('duelSeed') ?? 0) || (Date.now() & 0x7fffffff);
const duel = new DuelController(stage, {
  sound,
  forfeit: (duelId) => online.forfeit(duelId),
  onChange: (active) => stage.classList.toggle('in-duel', active),
});
online = new OnlineMode({
  engine,
  duel,
  parent: dockRoot,
  cardParent: stage,
  params,
  sound,
  ghostSeed: () => duelSeed++,
  simHandle: (peerId) => peers?.handleOf(peerId) ?? null,
});
const panels: Record<DockPanel, { toggle(open?: boolean): boolean }> = { online: online.panel, model: picker };
const dock = new Dock(dockRoot, {
  onMode: (mode) => canvas.classList.toggle('mode-seed', mode === 'seed'),
  onNova: () => engine.command({ type: 'nova' }),
  onSound: () => {
    if (sound.enabled) sound.disable();
    else sound.enable();
    return sound.enabled;
  },
  onSimulate: simulate,
  onDuel: () => online.ghostDuel(),
  onPanel: (panel) => {
    const open = panels[panel].toggle();
    for (const [other, p] of Object.entries(panels)) if (other !== panel && open) p.toggle(false);
    return open;
  },
});
function spiritAt(x: number, y: number): string | null {
  const id = renderer.pickHero(x, y);
  return engine.world.heroes.find((h) => h.id === id)?.peerId ?? null;
}
canvas.addEventListener('pointerdown', (e) => {
  const point = renderer.pick(e.clientX, e.clientY);
  if (duel.active) {
    if (point) duel.aim(point.x, point.z);
    return;
  }
  const peerId = spiritAt(e.clientX, e.clientY);
  if (peerId) return online.clickSpirit(peerId);
  if (!point) return;
  if (dock.pointerMode === 'seed') engine.command({ type: 'plant', x: point.x, z: point.z });
  else engine.command({ type: 'mark', x: point.x, z: point.z });
});
canvas.addEventListener('pointermove', (e) => {
  if (duel.active) return;
  const point = renderer.pick(e.clientX, e.clientY);
  canvas.classList.toggle('over-spirit', spiritAt(e.clientX, e.clientY) !== null);
  canvas.classList.toggle('over-foe', point ? foeAt(engine.world, point.x, point.z) !== null : false);
});
const keys = new Map(SIM_ACTIONS.map(([action, , key]) => [key.toLowerCase(), action]));
window.addEventListener('keydown', (e) => {
  if (e.repeat || e.ctrlKey || e.metaKey || e.altKey || e.target instanceof HTMLInputElement) return;
  if (e.code === 'Space') {
    e.preventDefault();
    if (duel.active) duel.frost();
    else engine.command({ type: 'nova' });
    return;
  }
  if (e.key === 'Escape') return duel.leave();
  const action = keys.get(e.key.toLowerCase());
  if (action) simulate(action);
});
new ResizeObserver(() => renderer.resize()).observe(canvas);
function step(dt: number): void {
  demo.update(dt, engine.world.running);
  engine.advance(dt);
  peers?.update(dt);
  duel.update(dt);
}
// `?duel=ghost` opens a ghost duel at once, `?panel=online|model` a popover; `?t=<seconds>` fast-forwards before the first frame (snapshots).
if (params.get('duel') === 'ghost') duel.startGhost(duelSeed++);
const openPanel = params.get('panel');
if (openPanel === 'online' || openPanel === 'model') panels[openPanel].toggle(true);
const warmup = Math.min(600, Number(params.get('t') ?? 0) || 0);
for (let t = 0; t < warmup; t += 1 / 60) step(1 / 60);
let last = performance.now();
function frame(now: number): void {
  const dt = Math.min(0.1, (now - last) / 1000);
  last = now;
  step(dt);
  online.tick(Date.now());
  renderer.render(duel.world ?? engine.world, dt);
  hud.update(engine.world, dt, picker.budget, picker.model);
  dock.update(engine.world, demo.auto);
  dock.setPanel('online', !online.panel.panel.hidden);
  dock.setPanel('model', !picker.panel.hidden);
  requestAnimationFrame(frame);
}
requestAnimationFrame(frame);
