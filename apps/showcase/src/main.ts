import { foeAt, GameEngine } from '@kiro-boss/game-engine';
import type { KiroEvent } from '@kiro-boss/protocol';
import { BossRenderer, SoundBoard } from '@kiro-boss/renderer';
import { DemoStream } from './demo-stream.js';
import { Dock, SIM_ACTIONS, type SimAction } from './dock.js';
import { Hud } from './hud.js';
import './style.css';

const canvas = document.getElementById('scene') as HTMLCanvasElement;
const stage = document.getElementById('stage') as HTMLElement;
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

const push = (event: KiroEvent) => engine.push(event);
const demo = new DemoStream(push);
demo.auto = params.get('auto') !== '0';
if (!demo.auto) demo.clear();

const hud = new Hud(document.getElementById('hud') as HTMLElement);
let crewCount = 0;

function simulate(action: SimAction): void {
  const main = 'sess_main';
  const tool = (toolName: string, extra: Partial<KiroEvent> = {}) =>
    demo.fire({ trigger: 'PostToolUse', sessionId: main, toolName, credits: 0.1, ...extra });
  if (action !== 'auto' && demo.auto) {
    demo.auto = false;
    demo.clear();
  }
  switch (action) {
    case 'prompt': return demo.fire({ trigger: 'UserPromptSubmit', sessionId: main, prompt: 'manual prompt' });
    case 'read': return tool('read_file');
    case 'write': return tool('fs_write', { lines: 60 });
    case 'shell': return tool('execute_pwsh');
    case 'web': return tool('web_fetch');
    case 'mcp': return tool('mcp_docs_search');
    case 'pass': return tool('execute_pwsh', { test: 'pass' });
    case 'fail': return tool('execute_pwsh', { test: 'fail' });
    case 'commit': return tool('execute_pwsh', { commit: true });
    case 'crew': {
      const id = `sess_crew_manual_${++crewCount}`;
      demo.fire({ trigger: 'UserPromptSubmit', sessionId: id, prompt: '<workflow_prompt>manual', brief: true });
      return demo.fire({ trigger: 'PostToolUse', sessionId: id, toolName: 'read_file' });
    }
    case 'window': return demo.fire({ trigger: 'UserPromptSubmit', sessionId: 'sess_window', prompt: 'side' });
    case 'cli': return demo.fire({ trigger: 'UserPromptSubmit', sessionId: 'sess_cli', prompt: 'side', host: 'cli' });
    case 'stop':
      for (const id of [...engine.world.activeSessions]) demo.fire({ trigger: 'Stop', sessionId: id });
      return;
    case 'auto':
      demo.auto = !demo.auto;
      if (!demo.auto) demo.clear();
      return;
  }
}

const dock = new Dock(document.getElementById('dock') as HTMLElement, {
  onMode: (mode) => canvas.classList.toggle('mode-seed', mode === 'seed'),
  onNova: () => engine.command({ type: 'nova' }),
  onSound: () => {
    if (sound.enabled) sound.disable();
    else sound.enable();
    return sound.enabled;
  },
  onSimulate: simulate,
});

canvas.addEventListener('pointerdown', (e) => {
  const point = renderer.pick(e.clientX, e.clientY);
  if (!point) return;
  if (dock.pointerMode === 'seed') engine.command({ type: 'plant', x: point.x, z: point.z });
  else engine.command({ type: 'mark', x: point.x, z: point.z });
});
canvas.addEventListener('pointermove', (e) => {
  const point = renderer.pick(e.clientX, e.clientY);
  const over = point ? foeAt(engine.world, point.x, point.z) !== null : false;
  canvas.classList.toggle('over-foe', over);
});

const keys = new Map(SIM_ACTIONS.map(([action, , key]) => [key.toLowerCase(), action]));
window.addEventListener('keydown', (e) => {
  if (e.repeat || e.ctrlKey || e.metaKey || e.altKey) return;
  if (e.code === 'Space') {
    e.preventDefault();
    engine.command({ type: 'nova' });
    return;
  }
  const action = keys.get(e.key.toLowerCase());
  if (action) simulate(action);
});

new ResizeObserver(() => renderer.resize()).observe(canvas);

// `?t=<seconds>` fast-forwards the simulated stream before the first frame (handy for snapshots).
const warmup = Math.min(600, Number(params.get('t') ?? 0) || 0);
for (let t = 0; t < warmup; t += 1 / 60) {
  demo.update(1 / 60, engine.world.running);
  engine.advance(1 / 60);
}

let last = performance.now();
function frame(now: number): void {
  const dt = Math.min(0.1, (now - last) / 1000);
  last = now;
  demo.update(dt, engine.world.running);
  engine.advance(dt);
  renderer.render(engine.world, dt);
  hud.update(engine.world, dt);
  dock.update(engine.world, demo.auto);
  requestAnimationFrame(frame);
}
requestAnimationFrame(frame);
