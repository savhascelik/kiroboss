import { foeAt, GameEngine, OnlineAdapter, type World } from '@kiro-boss/game-engine';
import { BossRenderer, SoundBoard } from '@kiro-boss/renderer';
import type { HostMessage, OnlineState, WindowRef } from '../shared/messages.js';
import { handleNotice } from './arena.js';
import { DemoField } from './demo.js';
import { Dock } from './dock.js';
import { DuelControl } from './duel-control.js';
import { DuelHudView } from './duel-hud.js';
import { FrameLoop, startProfile } from './frame-loop.js';
import { lastWeapon, onHostMessage, rememberWeapon, send } from './host-link.js';
import { Hud } from './hud.js';
import { OnlinePanel } from './online-panel.js';
import { RoundShow } from './round-show.js';
import { SetupCard } from './setup-card.js';
import { StatsReporter } from './stats.js';
import { WeaponPick } from './weapon-pick.js';
import './style.css';
const $ = (id: string) => document.getElementById(id) as HTMLElement;
const canvas = $('scene') as HTMLCanvasElement;
const fullTab = document.body.classList.contains('full-tab');
const params = new URLSearchParams(location.search);
const live = new GameEngine(1031);
const adapter = new OnlineAdapter(live);
const demo = new DemoField(2026);
const sound = new SoundBoard();
const profile = startProfile(fullTab);
let renderer: BossRenderer;
try {
  renderer = new BossRenderer(canvas, { quality: fullTab ? 'high' : 'low', maxPixelRatio: profile.maxPixelRatio, bloom: profile.bloom }, sound);
} catch {
  $('stage').classList.add('no-webgl');
  $('stage').textContent = 'Kiro Boss needs WebGL.';
  throw new Error('WebGL is not available');
}
let demoOn = false;
let muted = true;
let online: OnlineState = { status: 'off' };
/** Other windows on the field, with their local-only folder label. */
const windows = new Map<string, string | null>();
const hud = new Hud($('hud'));
const overlay = $('overlay');
const setupCard = new SetupCard(overlay, {
  onInstall: () => send({ type: 'install' }),
  onUpdate: () => send({ type: 'update' }),
});
const pick = new WeaponPick(overlay, lastWeapon(), rememberWeapon);
const panel = new OnlinePanel(overlay, {
  onSignIn: (handle, color) => send({ type: 'signIn', handle, color }),
  onSignOut: () => send({ type: 'signOut' }),
  onDuel: (to) => requestDuel(to),
  onGhost: () => startGhost(),
  onBoard: () => send({ type: 'arenaSend', message: { t: 'board.get' } }),
  onRemoveHook: () => send({ type: 'remove' }),
  onSetupHook: () => setupCard.open(),
});
const duelView = new DuelHudView($('duel'), overlay, () => duels.leave());
const duels = new DuelControl(duelView, sound);
const roundShow = new RoundShow($('stage'), overlay);
let roundWorld: World | null = null;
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
/** Every duel starts with the weapon choice; on the field the active model keeps choosing. */
function startGhost(): void {
  if (duels.active) return;
  pick.show('Duel the Ghost', (weapon) => {
    if (duels.active) return;
    if (online.status === 'online') send({ type: 'arenaSend', message: { t: 'duel.bot', weapon } });
    else duels.startGhost((Date.now() & 0x7fffffff) >>> 0, weapon);
  });
}
function requestDuel(to: string): void {
  if (duels.active) return;
  pick.show('Choose your weapon', (weapon) => {
    send({ type: 'arenaSend', message: { t: 'duel.request', to, weapon } });
    panel.setNote('Duel request sent.');
  });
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
const shownWorld = (): World => duels.world ?? roundWorld ?? shownEngine().world;
/** Joins new windows and re-joins one whose folder label changed. */
function setWindows(next: readonly WindowRef[]): void {
  const want = new Map(next.map((w) => [w.windowId, w.folder ?? null] as const));
  for (const [id, folder] of windows) {
    if (want.get(id) === folder) continue;
    live.peer({ type: 'windowLeave', windowId: id });
    windows.delete(id);
  }
  for (const [id, folder] of want) {
    if (windows.has(id)) continue;
    live.peer({ type: 'windowJoin', windowId: id, folder });
    windows.set(id, folder);
  }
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
      renderer.setWhispers(s.whispers);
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
      if (notice) handleNotice(notice, { panel, duels, duelView, sound, pick });
      return;
    }
    case 'sound':
      setMuted(message.muted);
      return;
    case 'whispers':
      renderer.setWhispers(message.on);
      return;
  }
}
onHostMessage(receive);
canvas.addEventListener('pointerdown', (e) => {
  if (!muted && sound.enabled) sound.enable();
  if (roundShow.replaying) return roundShow.skip();
  if (duels.active) {
    const point = renderer.pick(e.clientX, e.clientY);
    if (point) duels.input({ kind: 'aim', x: point.x, z: point.z });
    return;
  }
  if (!demoOn && online.status === 'online') {
    const heroId = renderer.pickHero(e.clientX, e.clientY);
    const peer = heroId === null ? null : live.world.heroes.find((h) => h.id === heroId)?.peerId;
    if (peer) return requestDuel(peer);
  }
  const point = renderer.pick(e.clientX, e.clientY);
  if (!point) return;
  const type = dock.pointerMode === 'seed' ? 'plant' : 'mark';
  shownEngine().command({ type, x: point.x, z: point.z });
});
canvas.addEventListener('pointermove', (e) => {
  if (duels.active) return;
  const point = renderer.pick(e.clientX, e.clientY);
  canvas.classList.toggle('over-foe', point ? foeAt(shownWorld(), point.x, point.z) !== null : false);
  canvas.classList.toggle('mode-seed', dock.pointerMode === 'seed');
});
window.addEventListener('keydown', (e) => {
  if (e.code !== 'Space' || e.repeat || e.target instanceof HTMLInputElement || e.target instanceof HTMLButtonElement) return;
  e.preventDefault();
  if (duels.active) duels.input({ kind: 'frost' });
  else shownEngine().command({ type: 'nova' });
});
new ResizeObserver(() => renderer.resize()).observe(canvas);
const warmup = Math.min(120, Number(params.get('t') ?? 0) || 0);
if (warmup > 0) demo.warmup(warmup);
new FrameLoop(renderer, fullTab, {
  // The shown local sim follows the camera's slow motion; hidden sims and server duels run on real time.
  step(dt, scale) {
    const fieldShown = !duels.active && !roundShow.replaying;
    live.advance(fieldShown && !demoOn ? dt * scale : dt);
    if (demoOn) demo.update(fieldShown ? dt * scale : dt);
    duels.update(dt, scale);
    roundWorld = roundShow.update(shownEngine(), dt, scale, document.visibilityState === 'visible' && !duels.active);
    if (online.status === 'online') {
      for (const message of adapter.flush(Date.now())) send({ type: 'arenaSend', message });
    }
    stats.update(performance.now());
  },
  draw(dt) {
    const field = shownEngine().world;
    renderer.render(shownWorld(), dt);
    hud.hidden = duels.active !== null;
    hud.update(duels.world ?? field, dt);
    dock.update(field);
  },
}).start();
send({ type: 'ready' });
