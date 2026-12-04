import { DemoStream, foeAt, GameEngine, type World } from '@kiro-boss/game-engine';
import { DEFAULT_CREDIT_BUDGET, estimateCredits, type KiroEvent } from '@kiro-boss/protocol';
import { BossRenderer, performanceFor, SoundBoard } from '@kiro-boss/renderer';
import { Dock, SIM_ACTIONS, type DockPanel } from './dock.js';
import { DuelController } from './duel-ui.js';
import { FrameLoop } from './frame-loop.js';
import { Hud } from './hud.js';
import { MODEL_OPTIONS, ModelPicker, startWhispers } from './model-picker.js';
import { OnlineMode } from './online/online-mode.js';
import { PeerSim } from './peer-sim.js';
import { RoundShow } from './round-show.js';
import { createSimulator } from './sim-actions.js';
import { startWeapon, WeaponPick } from './weapon-pick.js';
import './style.css';
import './duel.css';
import './online.css';
const canvas = document.getElementById('scene') as HTMLCanvasElement;
const stage = document.getElementById('stage') as HTMLElement;
const dockRoot = document.getElementById('dock') as HTMLElement;
const params = new URLSearchParams(location.search);
const engine = new GameEngine(Number(params.get('seed') ?? 1031));
const sound = new SoundBoard();
// The preview counts as a full tab unless `?quality=low`.
const fullTab = params.get('quality') !== 'low';
const profile = performanceFor({ fullTab, onBattery: false });
let renderer: BossRenderer;
try {
  renderer = new BossRenderer(canvas, { quality: fullTab ? 'high' : 'low', maxPixelRatio: profile.maxPixelRatio, bloom: profile.bloom }, sound);
} catch {
  stage.classList.add('no-webgl');
  stage.textContent = 'This preview needs WebGL.';
  throw new Error('WebGL is not available');
}
// Manual model picker: the hero's weapon follows it at once, and every event spends model-weighted estimated credits.
const startModel = MODEL_OPTIONS.find((o) => o.tier === params.get('model'))?.model ?? MODEL_OPTIONS[1]!.model;
const startBudget = Math.max(1, Math.round(Number(params.get('budget')) || DEFAULT_CREDIT_BUDGET));
const picker = new ModelPicker(dockRoot, { model: startModel, budget: startBudget, whispers: startWhispers(params) }, {
  onModel: (model) => engine.setModel(model),
  onBudget: () => {},
  onWhispers: (on) => renderer.setWhispers(on),
});
engine.setModel(picker.model);
renderer.setWhispers(picker.whispers);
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
const pick = new WeaponPick(stage, startWeapon(params));
const roundShow = new RoundShow(stage);
let roundWorld: World | null = null;
online = new OnlineMode({
  engine,
  duel,
  parent: dockRoot,
  cardParent: stage,
  params,
  sound,
  pick,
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
  if (roundShow.replaying) return roundShow.skip();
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
    if (e.target instanceof HTMLButtonElement) return;
    e.preventDefault();
    if (duel.active) duel.frost();
    else engine.command({ type: 'nova' });
    return;
  }
  if (e.key === 'Escape') return roundShow.replaying ? roundShow.skip() : duel.leave();
  const action = keys.get(e.key.toLowerCase());
  if (action) simulate(action);
});
new ResizeObserver(() => renderer.resize()).observe(canvas);
/** The shown local sim follows the camera's slow motion; hidden sims and server duels run on real time. */
function step(dt: number, scale = 1): void {
  const fieldShown = !duel.active && !roundShow.replaying;
  const fieldDt = fieldShown ? dt * scale : dt;
  demo.update(fieldDt, engine.world.running);
  engine.advance(fieldDt);
  peers?.update(fieldDt);
  duel.update(dt, scale);
  roundWorld = roundShow.update(engine, dt, scale, document.visibilityState === 'visible' && !duel.active);
}
// `?duel=ghost` opens a ghost duel at once with `?weapon=` (or the last pick), `?panel=online|model` a popover,
// `?t=<seconds>` fast-forwards before the first frame (snapshots), `?replay=1` replays the first round that ends in it.
if (params.get('duel') === 'ghost') online.startGhost(pick.weapon);
const openPanel = params.get('panel');
if (openPanel === 'online' || openPanel === 'model') panels[openPanel].toggle(true);
const replayFirst = params.get('replay') === '1';
if (replayFirst) roundShow.track(engine, 0);
const warmup = Math.min(600, Number(params.get('t') ?? 0) || 0);
for (let t = 0; t < warmup; t += 1 / 60) {
  if (replayFirst && engine.world.lastRound) break;
  step(1 / 60);
}
new FrameLoop(renderer, fullTab, {
  step(dt, scale) {
    step(dt, scale);
    online.tick(Date.now());
  },
  draw(dt) {
    renderer.render(duel.world ?? roundWorld ?? engine.world, dt);
    hud.update(engine.world, dt, picker.budget, picker.model);
    dock.update(engine.world, demo.auto);
    dock.setPanel('online', !online.panel.panel.hidden);
    dock.setPanel('model', !picker.panel.hidden);
  },
}).start();
