import { homedir } from 'node:os';
import { join } from 'node:path';

/** Every path Kiro Boss owns under a home directory. Nothing else is ever written. */
export interface BossPaths {
  home: string;
  hooksDir: string;
  /** <home>/.kiro/hooks/kiro-boss.json */
  hookFile: string;
  /** <home>/.kiro/kiro-boss */
  dataDir: string;
  recorder: string;
  streamDir: string;
  windowsDir: string;
  gitDir: string;
  /** Shared score totals of every window: <home>/.kiro/kiro-boss/score.json */
  scoreFile: string;
}

export function bossPaths(home: string = homedir()): BossPaths {
  const hooksDir = join(home, '.kiro', 'hooks');
  const dataDir = join(home, '.kiro', 'kiro-boss');
  return {
    home,
    hooksDir,
    hookFile: join(hooksDir, 'kiro-boss.json'),
    dataDir,
    recorder: join(dataDir, 'recorder.mjs'),
    streamDir: join(dataDir, 'stream'),
    windowsDir: join(dataDir, 'windows'),
    gitDir: join(dataDir, 'git'),
    scoreFile: join(dataDir, 'score.json'),
  };
}

export function toForwardSlashes(path: string): string {
  return path.replace(/\\/g, '/');
}

/** Stream file name for a session: unsafe characters become '_', at most 80 characters, plus '.jsonl'. */
export function safeSessionFile(sessionId: string): string {
  const safe = sessionId.replace(/[^A-Za-z0-9_-]/g, '_').slice(0, 80);
  return `${safe || 'session'}.jsonl`;
}
