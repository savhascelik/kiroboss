import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { ScoreFile } from './score-store.js';
import { Scoring } from './scoring.js';

let dir = '';
let file = '';
beforeEach(() => {
  dir = mkdtempSync(join(tmpdir(), 'kiro-boss-score-'));
  file = join(dir, 'kiro-boss', 'score.json');
});
afterEach(() => rmSync(dir, { recursive: true, force: true }));

describe('Scoring across windows', () => {
  it('adds the deltas of two windows into one total that only grows', () => {
    const a = new Scoring(new ScoreFile(file));
    const b = new Scoring(new ScoreFile(file));
    a.report(1, { code: 500, credits: 10 });
    b.report(1, { code: 200, credits: 4 });
    a.report(1, { code: 550, credits: 11 });
    expect(b.totals).toEqual({ points: 700, credits: 14 });
    expect(a.totals).toEqual({ points: 750, credits: 15 });
    expect(new ScoreFile(file).read().totals).toEqual({ points: 750, credits: 15 });
    expect(a.takeSubmission()).toEqual({ points: 750, credits: 15 });
    b.report(1, { code: 260, credits: 5 });
    expect(a.takeSubmission()).toEqual({ points: 810, credits: 16 });
    expect(a.takeSubmission()).toBeNull();
  });
  it('keeps totals and the sent mark after a restart', () => {
    const a = new Scoring(new ScoreFile(file));
    a.report(1, { code: 40, credits: 2 });
    a.takeSubmission();
    const again = new Scoring(new ScoreFile(file));
    expect(again.totals).toEqual({ points: 40, credits: 2 });
    expect(again.takeSubmission()).toBeNull();
    again.report(1, { code: 5, credits: 1 });
    expect(again.takeSubmission()).toEqual({ points: 45, credits: 3 });
  });
  it('holds a delta while the store is locked and writes it once free', () => {
    const now = Date.now();
    const a = new Scoring(new ScoreFile(file, () => now));
    a.report(1, { code: 10, credits: 1 });
    writeFileSync(`${file}.lock`, '');
    a.report(1, { code: 30, credits: 2 });
    expect(new ScoreFile(file).read().totals).toEqual({ points: 10, credits: 1 });
    rmSync(`${file}.lock`);
    a.flush();
    expect(new ScoreFile(file).read().totals).toEqual({ points: 30, credits: 2 });
  });
  it('breaks a lock left behind by a window that died', () => {
    const store = new ScoreFile(file, () => Date.now() + 60_000);
    const a = new Scoring(store);
    a.report(1, { code: 1, credits: 0 });
    writeFileSync(`${file}.lock`, '');
    a.report(1, { code: 3, credits: 0 });
    expect(store.read().totals.points).toBe(3);
  });
});
