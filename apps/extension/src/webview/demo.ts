import { DEMO_MODELS, DemoStream, GameEngine } from '@kiro-boss/game-engine';
import { estimateCredits, type KiroEvent } from '@kiro-boss/protocol';
/**
 * Demo mode: a separate simulated world with a manual model picker. Its Code never
 * reaches the host totals or the leaderboard; only the live world reports stats.
 */
export interface DemoTier {
  id: string;
  label: string;
  model: string;
}
const pickModel = (pattern: RegExp, fallback: string) => DEMO_MODELS.find((m) => pattern.test(m)) ?? fallback;
export const DEMO_TIERS: readonly DemoTier[] = [
  { id: 'heavy', label: 'Heavy model · 2.2x', model: pickModel(/large/, 'model-large') },
  { id: 'balanced', label: 'Balanced model · 1.0x', model: pickModel(/standard/, 'model-standard') },
  { id: 'light', label: 'Light model · 0.4x', model: pickModel(/mini/, 'model-mini') },
  { id: 'auto', label: 'Auto · 1.0x', model: pickModel(/^auto$/, 'auto') },
];
export class DemoField {
  readonly engine: GameEngine;
  private readonly stream: DemoStream;
  private tier: DemoTier = DEMO_TIERS[1]!;
  constructor(seed: number) {
    this.engine = new GameEngine(seed);
    this.engine.setModel(this.tier.model);
    const sink = (event: KiroEvent) => {
      const model = event.model ?? this.tier.model;
      this.engine.push({ ...event, credits: estimateCredits(event.trigger, model) });
    };
    this.stream = new DemoStream(sink, { seed, now: () => Date.now(), model: () => this.tier.model });
  }
  get tierId(): string {
    return this.tier.id;
  }
  setTier(id: string): void {
    const next = DEMO_TIERS.find((t) => t.id === id);
    if (!next || next === this.tier) return;
    this.tier = next;
    this.engine.setModel(next.model);
  }
  update(dt: number): void {
    this.stream.update(dt, this.engine.world.running);
    this.engine.advance(dt);
  }
  /** Fast-forward for snapshots (`?t=<seconds>` in the preview). */
  warmup(seconds: number): void {
    for (let t = 0; t < seconds; t += 1 / 60) this.update(1 / 60);
  }
}
