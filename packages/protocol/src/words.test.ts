import { describe, expect, it } from 'vitest';
import { HEADLINE_GAP_SECONDS, HEADLINE_TONES, HEADLINE_WORDS, headlineAllowed, whisperWordFor } from './index.js';

describe('whisper words', () => {
  it('names the tool category', () => {
    expect(whisperWordFor('write')).toBe('write');
    expect(whisperWordFor('shell')).toBe('shell');
    expect(whisperWordFor('workflow')).toBe('workflow');
  });

  it('lets a test outcome win and keeps other silent', () => {
    expect(whisperWordFor('shell', 'pass')).toBe('test');
    expect(whisperWordFor('other', 'fail')).toBe('test');
    expect(whisperWordFor('other')).toBeNull();
  });
});

describe('headlines', () => {
  it('allows one headline every 4 seconds', () => {
    expect(HEADLINE_GAP_SECONDS).toBe(4);
    expect(headlineAllowed(0, 3.99)).toBe(false);
    expect(headlineAllowed(0, 4)).toBe(true);
    expect(headlineAllowed(-1e9, 0)).toBe(true);
  });

  it('gives every headline a tone', () => {
    for (const word of HEADLINE_WORDS) expect(['frost', 'amber']).toContain(HEADLINE_TONES[word]);
  });

  it('has a frost PERFECT word for a perfect dodge', () => {
    expect(HEADLINE_WORDS).toContain('PERFECT');
    expect(HEADLINE_TONES.PERFECT).toBe('frost');
  });
});
