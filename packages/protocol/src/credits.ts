import { modelTier, type ModelTier } from './classify.js';
import type { StreamTrigger } from './events.js';

/**
 * Model-weighted estimated credits. Hooks carry no billing data, so every prompt
 * and tool event spends a fixed base cost scaled by the active model's tier.
 */
export const DEFAULT_CREDIT_BUDGET = 100;

export const MODEL_WEIGHTS: Readonly<Record<ModelTier, number>> = {
  heavy: 2.2,
  balanced: 1,
  light: 0.4,
  auto: 1,
  unknown: 1,
};

export const CREDIT_COST: Readonly<Record<StreamTrigger, number>> = {
  SessionStart: 0,
  UserPromptSubmit: 1,
  PostToolUse: 0.2,
  Stop: 0,
  GitContribution: 0,
  CreditUsage: 0,
};

export function modelWeight(model: string | null | undefined): number {
  return MODEL_WEIGHTS[modelTier(model)];
}

/** Estimated credits for one event, rounded to 4 decimals. */
export function estimateCredits(trigger: StreamTrigger, model: string | null | undefined): number {
  return Math.round(CREDIT_COST[trigger] * modelWeight(model) * 1e4) / 1e4;
}

/** Code per 100 credits; 0 until credits were spent. */
export function efficiencyOf(points: number, credits: number): number {
  return credits > 0 ? (points / credits) * 100 : 0;
}
