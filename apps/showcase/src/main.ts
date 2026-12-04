import { DemoStream, GameEngine, type World } from '@kiro-boss/game-engine';
import { DEFAULT_CREDIT_BUDGET, estimateCredits, type KiroEvent } from '@kiro-boss/protocol';
import { BossRenderer, performanceFor, SoundBoard } from '@kiro-boss/renderer';
import { Dock, type DockPanel } from './dock.js';
import { DuelController } from './duel-ui.js';
import { FrameLoop } from './frame-loop.js';
import { Hud } from './hud.js';
import { installLinks } from './install-link.js';
import { MODEL_OPTIONS, ModelPicker, startWhispers } from './model-picker.js';
import { OnlineMode } from './online/online-mode.js';
import { siteEndpoints } from './online/site-api.js';
import { SiteMode } from './online/site-mode.js';
import { PeerSim } from './peer-sim.js';
import { RoundShow } from './round-show.js';
import { installSceneInput } from './scene-input.js';
import { createSimulator } from './sim-actions.js';
import { startWeapon, WeaponPick } from './weapon-pick.js';
import './style.css';
import './duel.css';
import './online.css';
import './online/site.css';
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
// Visitor pages: Online now, spectating, leaderboard and profiles (read-only).
const site = new SiteMode(stage, siteEndpoints(params, location));
installLinks(stage, online.panel.panel, () => site.openBoard());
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
installSceneInput({
  canvas,
  renderer,
  engine,
  dock,
  duel,
  roundShow,
  spiritAt(x, y) {
    const id = renderer.pickHero(x, y);
    return engine.world.heroes.find((h) => h.id === id)?.peerId ?? null;
  },
  clickSpirit: (peerId) => online.clickSpirit(peerId),
  simulate,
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
  site.update(dt);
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
    renderer.render(site.world ?? duel.world ?? roundWorld ?? engine.world, dt);
    hud.update(engine.world, dt, picker.budget, picker.model);
    dock.update(engine.world, demo.auto);
    dock.setPanel('online', !online.panel.panel.hidden);
    dock.setPanel('model', !picker.panel.hidden);
  },
}).start();
