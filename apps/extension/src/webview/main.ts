import { foeAt, GameEngine, OnlineAdapter, type World } from '@kiro-boss/game-engine';
import { BossRenderer, SoundBoard } from '@kiro-boss/renderer';
import type { HostMessage, OnlineState } from '../shared/messages.js';
import { handleNotice } from './arena.js';
import { DemoField } from './demo.js';
import { Dock } from './dock.js';
import { DuelControl } from './duel-control.js';
import { DuelHudView } from './duel-hud.js';
import { onHostMessage, send } from './host-link.js';
import { Hud } from './hud.js';
import { OnlinePanel } from './online-panel.js';
import { SetupCard } from './setup-card.js';
import { StatsReporter } from './stats.js';
import './style.css';
const $ = (id: string) => document.getElementById(id) as HTMLElement;
const canvas = $('scene') as HTMLCanvasElement;
const fullTab = document.body.classList.contains('full-tab');
const params = new URLSearchParams(location.search);
const live = new GameEngine(1031);
const adapter = new OnlineAdapter(live);
const demo = new DemoField(2026);
const sound = new SoundBoard();
let renderer: BossRenderer;
try {
  renderer = new BossRenderer(canvas, { quality: fullTab ? 'high' : 'low', maxPixelRatio: fullTab ? 2 : 1.5 }, sound);
} catch {
  $('stage').classList.add('no-webgl');
  $('stage').textContent = 'Kiro Boss needs WebGL.';
  throw new Error('WebGL is not available');
}
let demoOn = false;
let muted = true;
let online: OnlineState = { status: 'off' };
const windows = new Set<string>();
const hud = new Hud($('hud'));
const overlay = $('overlay');
const setupCard = new SetupCard(overlay, {
  onInstall: () => send({ type: 'install' }),
  onUpdate: () => send({ type: 'update' }),
});
const panel = new OnlinePanel(overlay, {
  onSignIn: (handle, color) => send({ type: 'signIn', handle, color }),
  onSignOut: () => send({ type: 'signOut' }),
  onDuel: (to) => send({ type: 'arenaSend', message: { t: 'duel.request', to } }),
  onGhost: () => startGhost(),
  onBoard: () => send({ type: 'arenaSend', message: { t: 'board.get' } }),
  onRemoveHook: () => send({ type: 'remove' }),
  onSetupHook: () => setupCard.open(),
});
const duelView = new DuelHudView($('duel'), overlay, () => duels.leave());
const duels = new DuelControl(duelView, sound);
const stats = new StatsReporter(live);
function setMuted(next: boolean): void {
  muted = next;
  if (muted) sound.disable();
  else sound.enable();
  dock.setMuted(muted);
}
function setDemo(next: boolean): void {
  demoOn = next;
  hud.demo = next;
  dock.setDemo(next, demo.tierId);
}
function startGhost(): void {
  if (duels.active) return;
  if (online.status === 'online') send({ type: 'arenaSend', message: { t: 'duel.bot' } });
  else duels.startGhost((Date.now() & 0x7fffffff) >>> 0);
}
const dock = new Dock($('dock'), fullTab, {
  onNova: () => shownEngine().command({ type: 'nova' }),
  onSound: () => {
    setMuted(!muted);
    send({ type: 'setMuted', muted });
  },
  onDemo: () => {
    setDemo(!demoOn);
    send({ type: 'setDemo', demo: demoOn });
  },
  onTier: (id) => demo.setTier(id),
  onGhost: startGhost,
  onOnline: () => dock.setOnlineOpen(panel.toggle()),
  onFullTab: () => send({ type: 'openFullTab' }),
});
const shownEngine = (): GameEngine => (demoOn ? demo.engine : live);
const shownWorld = (): World => duels.active?.world ?? shownEngine().world;
function setWindows(next: ReadonlyArray<{ windowId: string }>): void {
  const ids = new Set(next.map((w) => w.windowId));
  for (const id of windows) if (!ids.has(id)) live.peer({ type: 'windowLeave', windowId: id });
  for (const id of ids) if (!windows.has(id)) live.peer({ type: 'windowJoin', windowId: id });
  windows.clear();
  for (const id of ids) windows.add(id);
}
function setOnline(next: OnlineState): void {
  online = next;
  panel.setOnline(next);
  if (next.status !== 'online') {
    adapter.reset();
    duels.dropRemote();
  }
}
function receive(message: HostMessage): void {
  switch (message.type) {
    case 'init': {
      const s = message.state;
      hud.budget = s.budget;
      hud.model = s.model;
      live.setModel(s.model);
      setMuted(s.muted);
      setDemo(s.demo);
      setupCard.set(s.setup);
      panel.setSetup(s.setup);
      setOnline(s.online);
      setWindows(s.windows);
      return;
    }
    case 'events':
      for (const event of message.events) {
        live.push(event);
        adapter.noteLocalEvent(event, Date.now());
      }
      return;
    case 'model':
      hud.model = message.model;
      live.setModel(message.model);
      return;
    case 'budget':
      hud.budget = message.credits;
      return;
    case 'setup':
      setupCard.set(message.setup);
      panel.setSetup(message.setup);
      return;
    case 'windows':
      setWindows(message.windows);
      return;
    case 'online':
      setOnline(message.online);
      return;
    case 'arena': {
      const notice = adapter.receive(message.message);
      if (notice) handleNotice(notice, { panel, duels, duelView, sound });
      return;
    }
    case 'sound':
      setMuted(message.muted);
      return;
  }
}
onHostMessage(receive);
canvas.addEventListener('pointerdown', (e) => {
  if (!muted && sound.enabled) sound.enable();
  const duel = duels.active;
  if (duel) {
    const point = renderer.pick(e.clientX, e.clientY);
    if (point) duels.input({ kind: 'aim', x: point.x, z: point.z });
    return;
  }
  if (!demoOn && online.status === 'online') {
    const heroId = renderer.pickHero(e.clientX, e.clientY);
    const peer = heroId === null ? null : live.world.heroes.find((h) => h.id === heroId)?.peerId;
    if (peer) {
      send({ type: 'arenaSend', message: { t: 'duel.request', to: peer } });
      panel.setNote('Duel request sent.');
      return;
    }
  }
  const point = renderer.pick(e.clientX, e.clientY);
  if (!point) return;
  const type = dock.pointerMode === 'seed' ? 'plant' : 'mark';
  shownEngine().command({ type, x: point.x, z: point.z });
});
canvas.addEventListener('pointermove', (e) => {
  if (duels.active) return;
  const point = renderer.pick(e.clientX, e.clientY);
  const world = shownWorld();
  canvas.classList.toggle('over-foe', point ? foeAt(world, point.x, point.z) !== null : false);
  canvas.classList.toggle('mode-seed', dock.pointerMode === 'seed');
});
window.addEventListener('keydown', (e) => {
  if (e.code !== 'Space' || e.repeat || e.target instanceof HTMLInputElement) return;
  e.preventDefault();
  if (duels.active) duels.input({ kind: 'frost' });
  else shownEngine().command({ type: 'nova' });
});
new ResizeObserver(() => renderer.resize()).observe(canvas);
const warmup = Math.min(120, Number(params.get('t') ?? 0) || 0);
if (warmup > 0) demo.warmup(warmup);
let last = performance.now();
function frame(now: number): void {
  const dt = Math.min(0.1, (now - last) / 1000);
  last = now;
  live.advance(dt);
  if (demoOn) demo.update(dt);
  duels.update(dt);
  const world = shownWorld();
  renderer.render(world, dt);
  hud.hidden = duels.active !== null;
  hud.update(world, dt);
  dock.update(world);
  if (online.status === 'online') {
    for (const message of adapter.flush(Date.now())) send({ type: 'arenaSend', message });
  }
  stats.update(now);
  requestAnimationFrame(frame);
}
requestAnimationFrame(frame);
send({ type: 'ready' });
