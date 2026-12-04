import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { MIN_RANKED_CREDITS } from '@kiro-boss/protocol';
import { afterEach, describe, expect, it } from 'vitest';
import { Leaderboard, SCORE_CAPS } from './leaderboard.js';
import { freshHandle, startServer, TestClient } from './test-client.js';
const dirs: string[] = [];
const tempDir = () => {
  const dir = mkdtempSync(join(tmpdir(), 'kb-board-'));
  dirs.push(dir);
  return dir;
};
afterEach(() => {
  for (const dir of dirs.splice(0)) rmSync(dir, { recursive: true, force: true });
});
describe('leaderboard rules', () => {
  it('ranks by Code per 100 credits', () => {
    const board = new Leaderboard(undefined);
    board.submit('steady', 1000, 50, 1);
    board.submit('sharp', 1500, 20, 2);
    board.submit('heavy', 5000, 400, 3);
    expect(board.top().map((e) => [e.rank, e.handle, e.efficiency])).toEqual([
      [1, 'sharp', 7500],
      [2, 'steady', 2000],
      [3, 'heavy', 1250],
    ]);
  });
  it('accepts only non-decreasing totals', () => {
    const board = new Leaderboard(undefined);
    expect(board.submit('dev-a', 500, 20, 1)).not.toBeNull();
    expect(board.submit('dev-a', 400, 25, 2)).toBeNull();
    expect(board.submit('dev-a', 600, 19, 3)).toBeNull();
    expect(board.submit('dev-a', 500, 20, 4)).not.toBeNull();
  });
  it('caps the step per submit and the efficiency', () => {
    const board = new Leaderboard(undefined);
    expect(board.submit('dev-b', SCORE_CAPS.maxPointsDelta + 1, 500, 1)).toBeNull();
    expect(board.submit('dev-b', 100, SCORE_CAPS.maxCreditsDelta + 1, 1)).toBeNull();
    expect(board.submit('dev-b', 6000, 10, 1)).toBeNull();
    expect(board.submit('dev-b', 5000, 10, 1)?.efficiency).toBe(50_000);
  });
  it('ranks a handle only from the minimum credits', () => {
    const board = new Leaderboard(undefined);
    board.submit('ranked', 100, MIN_RANKED_CREDITS, 1);
    const early = board.submit('early', 50, MIN_RANKED_CREDITS - 1, 2);
    expect(board.top().map((e) => e.handle)).toEqual(['ranked']);
    expect(early?.rank).toBe(2);
    expect(board.entry('nobody')).toBeNull();
  });
  it('persists totals across restarts', () => {
    const dir = tempDir();
    const first = new Leaderboard(dir);
    first.submit('keeper', 300, 12, 1);
    first.flush();
    const second = new Leaderboard(dir);
    expect(second.entry('keeper')).toMatchObject({ rank: 1, points: 300, credits: 12, efficiency: 2500 });
  });
});
describe('leaderboard over the wire', () => {
  it('answers submit and board requests', async () => {
    const ts = await startServer();
    const a = await TestClient.open(ts.server.port);
    a.send({ t: 'score.submit', points: 10, credits: 1 });
    expect(await a.error()).toBe('not-authenticated');
    const handle = freshHandle();
    await a.auth(handle);
    a.send({ t: 'score.submit', points: 1200, credits: 30 });
    const ok = await a.next('score.ok');
    expect(ok.entry).toMatchObject({ rank: 1, handle, points: 1200, credits: 30, efficiency: 4000 });
    a.send({ t: 'score.submit', points: 1100, credits: 31 });
    expect(await a.error()).toBe('score-rejected');
    a.send({ t: 'board.get' });
    const board = await a.next('board');
    expect(board.entries.map((e) => e.handle)).toEqual([handle]);
    expect(board.you?.handle).toBe(handle);
    expect(a.invalid).toBe(0);
    a.close();
    await ts.stop();
  });
});
