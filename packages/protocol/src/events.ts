/**
 * Stream event schema (v1). One JSON object per line in
 * ~/.kiro/kiro-boss/stream/<session>.jsonl, written by the recorder.
 *
 * Readers ignore unknown fields and skip lines that do not parse.
 */

export const STREAM_VERSION = 1;

export const TRIGGERS = ['SessionStart', 'UserPromptSubmit', 'PostToolUse', 'Stop'] as const;
export type Trigger = (typeof TRIGGERS)[number];

export type TestOutcome = 'pass' | 'fail';
export type SessionHost = 'ide' | 'cli';

export interface KiroEvent {
  v: 1;
  /** Milliseconds since epoch, taken when the recorder started. */
  at: number;
  trigger: Trigger;
  sessionId: string;
  cwd?: string;
  /** Redacted prompt text (UserPromptSubmit only). */
  prompt?: string | null;
  promptRedactionFailed?: boolean;
  /** True when the prompt looks like a workflow or subagent brief. */
  brief?: boolean;
  toolName?: string;
  /** Basename only. */
  filePath?: string;
  test?: TestOutcome;
  /** Lines written by a write tool, counted by the recorder (content never stored). */
  lines?: number;
  /** True when a shell call was a successful commit. */
  commit?: boolean;
  /** Model id, when a source for it is known. */
  model?: string;
  /** Kiro credits attributed to this event, when a source for it is known. */
  credits?: number;
  host?: SessionHost;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function optional(value: unknown, type: 'string' | 'number' | 'boolean'): boolean {
  return value === undefined || typeof value === type;
}

export function isTrigger(value: unknown): value is Trigger {
  return typeof value === 'string' && (TRIGGERS as readonly string[]).includes(value);
}

export function isKiroEvent(value: unknown): value is KiroEvent {
  if (!isRecord(value)) return false;
  if (value.v !== STREAM_VERSION) return false;
  if (typeof value.at !== 'number' || !Number.isFinite(value.at)) return false;
  if (!isTrigger(value.trigger)) return false;
  if (typeof value.sessionId !== 'string' || value.sessionId.length === 0) return false;
  if (value.prompt !== undefined && value.prompt !== null && typeof value.prompt !== 'string') {
    return false;
  }
  if (value.test !== undefined && value.test !== 'pass' && value.test !== 'fail') return false;
  if (value.host !== undefined && value.host !== 'ide' && value.host !== 'cli') return false;
  if (value.lines !== undefined && !(typeof value.lines === 'number' && value.lines >= 0)) {
    return false;
  }
  if (value.credits !== undefined && !(typeof value.credits === 'number' && value.credits >= 0)) {
    return false;
  }
  return (
    optional(value.cwd, 'string') &&
    optional(value.toolName, 'string') &&
    optional(value.filePath, 'string') &&
    optional(value.model, 'string') &&
    optional(value.brief, 'boolean') &&
    optional(value.commit, 'boolean') &&
    optional(value.promptRedactionFailed, 'boolean')
  );
}

/** Parses one stream line. Returns null for anything that is not a valid v1 event. */
export function parseEventLine(line: string): KiroEvent | null {
  const text = line.trim();
  if (text.length === 0) return null;
  try {
    const value: unknown = JSON.parse(text);
    return isKiroEvent(value) ? value : null;
  } catch {
    return null;
  }
}
