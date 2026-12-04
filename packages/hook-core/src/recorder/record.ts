import { isTrigger, toolCategory } from '@kiro-boss/protocol';
import { appendEvent, recorderPaths } from './append.js';
import { findGitRoot, spawnGitWorker } from './git.js';
import { toEvent } from './payload.js';
import { parsePayload, readStdin } from './stdin.js';

export const STDIN_TIMEOUT_MS = 3000;

/**
 * One hook event: read the payload, build a safe event, append one line.
 * At Stop inside a git repository it also starts the detached git worker.
 */
export async function recordEvent(trigger: string | undefined, recorderPath: string | undefined, at = Date.now()): Promise<void> {
  if (!isTrigger(trigger)) return;
  const payload = parsePayload(await readStdin(STDIN_TIMEOUT_MS));
  const cwd = typeof payload.cwd === 'string' && payload.cwd.length > 0 ? payload.cwd : undefined;
  const needsGit = trigger === 'Stop' || (trigger === 'PostToolUse' && toolCategory(String(payload.tool_name ?? '')) === 'write');
  const gitRoot = needsGit ? findGitRoot(cwd) : null;
  const event = toEvent(payload, { trigger, at, envSessionId: process.env.KIRO_SESSION_ID, inGit: gitRoot !== null });
  if (!event) return;
  appendEvent(recorderPaths(), event);
  if (trigger === 'Stop' && gitRoot && cwd && recorderPath) spawnGitWorker(recorderPath, event.sessionId, cwd);
}
