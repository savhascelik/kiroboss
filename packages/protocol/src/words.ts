import type { ToolCategory } from './classify.js';
import type { TestOutcome } from './events.js';

/** Small thin words that hang next to a spawned pumpkin on every tool event. */
export const WHISPER_WORDS = ['write', 'read', 'shell', 'web', 'mcp', 'workflow', 'test'] as const;
export type WhisperWord = (typeof WHISPER_WORDS)[number];

/** A test outcome wins; category 'other' has no word. */
export function whisperWordFor(category: ToolCategory, test?: TestOutcome): WhisperWord | null {
  if (test !== undefined) return 'test';
  if (category === 'other') return null;
  return category;
}

export const WHISPER_SECONDS = { fadeIn: 0.5, hold: 0.9, fadeOut: 0.6 } as const;

/** Big kinetic words, only for important moments. */
export const HEADLINE_WORDS = ['BOSS', 'CRITICAL', 'COMMIT', 'FAILED', 'HARVEST', 'CLASH', 'FROZEN', 'K.O.', 'PERFECT'] as const;
export type HeadlineWord = (typeof HEADLINE_WORDS)[number];

/** At most one headline every HEADLINE_GAP_SECONDS. */
export const HEADLINE_GAP_SECONDS = 4;

export function headlineAllowed(lastAt: number, now: number): boolean {
  return now - lastAt >= HEADLINE_GAP_SECONDS;
}

export type HeadlineTone = 'frost' | 'amber';

export const HEADLINE_TONES: Readonly<Record<HeadlineWord, HeadlineTone>> = {
  BOSS: 'amber',
  CRITICAL: 'frost',
  COMMIT: 'frost',
  FAILED: 'amber',
  HARVEST: 'amber',
  CLASH: 'frost',
  FROZEN: 'frost',
  'K.O.': 'amber',
  PERFECT: 'frost',
};

export type ScreenSide = 'left' | 'right';
