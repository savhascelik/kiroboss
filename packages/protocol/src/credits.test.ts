import { describe, expect, it } from 'vitest';
import {
  CREDIT_COST,
  DEFAULT_CREDIT_BUDGET,
  efficiencyOf,
  estimateCredits,
  modelTier,
  modelWeight,
  strikeStyleForModel,
} from './index.js';

describe('model tiers and weights', () => {
  it('maps model ids to tiers', () => {
    expect(modelTier('opus-4')).toBe('heavy');
    expect(modelTier('model-large')).toBe('heavy');
    expect(modelTier('sonnet-4.5')).toBe('balanced');
    expect(modelTier('haiku-4.5')).toBe('light');
    expect(modelTier('model-lite')).toBe('light');
    expect(modelTier('auto')).toBe('auto');
    expect(modelTier('something-new')).toBe('unknown');
    expect(modelTier(null)).toBe('unknown');
    expect(modelTier(undefined)).toBe('unknown');
  });
  it('weights heavy 2.2x, balanced and auto 1x, light 0.4x', () => {
    expect(modelWeight('opus-4')).toBe(2.2);
    expect(modelWeight('sonnet-4.5')).toBe(1);
    expect(modelWeight('auto')).toBe(1);
    expect(modelWeight('haiku-4.5')).toBe(0.4);
    expect(modelWeight(null)).toBe(1);
  });
  it('keeps strike styles on top of tiers', () => {
    expect(strikeStyleForModel('opus-4')).toBe('nova');
    expect(strikeStyleForModel('auto')).toBe('lance');
    expect(strikeStyleForModel(null)).toBe('lance');
  });
});

describe('estimateCredits', () => {
  it('scales the base cost of each trigger by the model weight', () => {
    expect(DEFAULT_CREDIT_BUDGET).toBe(100);
    expect(CREDIT_COST.GitContribution).toBe(0);
    expect(estimateCredits('UserPromptSubmit', 'opus-4')).toBe(2.2);
    expect(estimateCredits('UserPromptSubmit', 'sonnet-4.5')).toBe(1);
    expect(estimateCredits('PostToolUse', 'opus-4')).toBe(0.44);
    expect(estimateCredits('PostToolUse', 'haiku-4.5')).toBe(0.08);
    expect(estimateCredits('PostToolUse', 'auto')).toBe(0.2);
    expect(estimateCredits('Stop', 'opus-4')).toBe(0);
    expect(estimateCredits('SessionStart', null)).toBe(0);
  });
});

describe('efficiencyOf', () => {
  it('is Code per 100 credits and 0 without credits', () => {
    expect(efficiencyOf(500, 50)).toBe(1000);
    expect(efficiencyOf(10, 0)).toBe(0);
  });
});
