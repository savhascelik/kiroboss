import type { KiroEvent } from '@kiro-boss/protocol';

/** Demo model ids, one per strike style, so every round shows a different swing. */
export const DEMO_MODELS: readonly string[] = ['model-standard', 'model-large', 'model-mini', 'auto'];

const TOOLS: Array<[string, number]> = [
  ['read_file', 24],
  ['fs_write', 16],
  ['str_replace', 10],
  ['execute_pwsh', 18],
  ['web_fetch', 6],
  ['remote_web_search', 4],
  ['mcp_docs_search', 6],
  ['run_workflow', 3],
  ['tool_load', 3],
];

interface Scheduled {
  at: number;
  event: Omit<KiroEvent, 'v' | 'at'>;
}

export interface DemoStreamOptions {
  seed?: number;
  /** Clock for the `at` field of fired events. Defaults to 0, since the engine has no clock. */
  now?: () => number;
  /** Manual model pick. When given, every round uses it instead of cycling DEMO_MODELS. */
  model?: () => string | null;
}

function rng(seed: number): () => number {
  let s = seed >>> 0;
  return () => {
    s = (Math.imul(s, 1664525) + 1013904223) >>> 0;
    return s / 4294967296;
  };
}

/**
 * Simulated Kiro activity for the showcase and demo mode: prompts, tool calls, tests,
 * commits, a second window, a CLI session and Crew raids, then a Stop and a quiet pause.
 */
export class DemoStream {
  private readonly rand: () => number;
  private readonly now: () => number;
  private readonly model: (() => string | null) | undefined;
  private queue: Scheduled[] = [];
  private clock = 0;
  private round = 0;
  auto = true;

  constructor(private readonly sink: (event: KiroEvent) => void, options: DemoStreamOptions = {}) {
    this.rand = rng(options.seed ?? 2026);
    this.now = options.now ?? (() => 0);
    this.model = options.model;
    this.planRound(0.6);
  }

  private pick(): string {
    const total = TOOLS.reduce((sum, [, w]) => sum + w, 0);
    let roll = this.rand() * total;
    for (const [name, weight] of TOOLS) {
      roll -= weight;
      if (roll <= 0) return name;
    }
    return 'read_file';
  }

  private at(delay: number, event: Scheduled['event']): void {
    this.queue.push({ at: this.clock + delay, event });
  }

  /** Lays out one full round starting `delay` seconds from now. */
  planRound(delay: number): void {
    const model = this.model ? (this.model() ?? undefined) : DEMO_MODELS[this.round % DEMO_MODELS.length];
    this.round += 1;
    let t = delay;
    this.at(t, { trigger: 'UserPromptSubmit', sessionId: 'sess_main', prompt: 'demo prompt', ...(model ? { model } : {}) });
    const tools = 14 + Math.floor(this.rand() * 12);
    for (let i = 0; i < tools; i++) {
      t += 0.45 + this.rand() * 1.3;
      const toolName = this.pick();
      const event: Scheduled['event'] = { trigger: 'PostToolUse', sessionId: 'sess_main', toolName, credits: 0.04 + this.rand() * 0.14 };
      if (toolName === 'fs_write' || toolName === 'str_replace') event.lines = Math.floor(4 + this.rand() * 110);
      if (toolName === 'execute_pwsh' && this.rand() < 0.35) event.test = this.rand() < 0.72 ? 'pass' : 'fail';
      if (event.test === 'pass' && this.rand() < 0.4) event.commit = true;
      // Every command has an outcome: a test run's own, otherwise about one in four fails.
      if (toolName === 'execute_pwsh') event.shell = event.test ?? (this.rand() < 0.25 ? 'fail' : 'pass');
      this.at(t, event);
      if (toolName === 'run_workflow') t = this.crewRaid(t);
    }
    if (this.round % 3 === 2) this.sideSession(delay + 2, 'sess_window', undefined);
    if (this.round % 4 === 3) this.sideSession(delay + 4, 'sess_cli', 'cli');
    this.at(t + 1.2, { trigger: 'Stop', sessionId: 'sess_main' });
  }

  private crewRaid(start: number): number {
    const id = `sess_crew_${this.round}`;
    let t = start + 0.6;
    this.at(t, { trigger: 'UserPromptSubmit', sessionId: id, prompt: '<workflow_prompt>demo brief', brief: true });
    for (let i = 0; i < 5; i++) {
      t += 0.5 + this.rand() * 0.8;
      this.at(t, { trigger: 'PostToolUse', sessionId: id, toolName: this.pick(), credits: 0.05 });
    }
    this.at(t + 0.8, { trigger: 'Stop', sessionId: id });
    return t + 0.4;
  }

  private sideSession(start: number, id: string, host: 'cli' | undefined): void {
    let t = start;
    this.at(t, { trigger: 'UserPromptSubmit', sessionId: id, prompt: 'side prompt', ...(host ? { host } : {}) });
    for (let i = 0; i < 6; i++) {
      t += 0.9 + this.rand() * 1.4;
      this.at(t, { trigger: 'PostToolUse', sessionId: id, toolName: this.pick(), credits: 0.06, ...(host ? { host } : {}) });
    }
    this.at(t + 1, { trigger: 'Stop', sessionId: id });
  }

  /** Sends one event now (manual controls). */
  fire(event: Scheduled['event']): void {
    this.sink({ v: 1, at: this.now(), ...event });
  }

  update(dt: number, running: boolean): void {
    this.clock += dt;
    const due = this.queue.filter((s) => s.at <= this.clock);
    if (due.length > 0) {
      this.queue = this.queue.filter((s) => s.at > this.clock);
      for (const s of due.sort((a, b) => a.at - b.at)) this.fire(s.event);
    }
    if (this.auto && this.queue.length === 0 && !running) this.planRound(5 + this.rand() * 2.5);
  }

  /** Drops everything scheduled (when the user takes manual control). */
  clear(): void {
    this.queue = [];
  }
}
