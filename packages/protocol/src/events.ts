/**
 * Stream event schema (v1). One JSON object per line in
 * ~/.kiro/kiro-boss/stream/<session>.jsonl, written by the recorder.
 *
 * Readers ignore unknown fields and skip lines that do not parse.
 */

export const STREAM_VERSION = 1;

export const TRIGGERS = ['SessionStart', 'UserPromptSubmit', 'PostToolUse', 'Stop'] as const;
export type Trigger = (typeof TRIGGERS)[number];
/**
 * Hook triggers, the line the background git worker appends after a Stop, and the real
 * credits of a finished turn (added by the extension host only, never read from a stream file).
 */
export const STREAM_TRIGGERS = [...TRIGGERS, 'GitContribution', 'CreditUsage'] as const;
export type StreamTrigger = (typeof STREAM_TRIGGERS)[number];

export type TestOutcome = 'pass' | 'fail';
export type SessionHost = 'ide' | 'cli';
export type EventOrigin = 'self' | 'other';

export interface KiroEvent {
  v: 1;
  /** Milliseconds since epoch, taken when the recorder started. */
  at: number;
  trigger: StreamTrigger;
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
  /**
   * Pass or fail of a shell command, read from its exit code only. The command
   * text and its output are never stored.
   */
  shell?: TestOutcome;
  /**
   * Lines written: counted from a write tool's input, or the line delta of a
   * GitContribution. Content is never stored.
   */
  lines?: number;
  /**
   * True when `lines` of a write is a live count inside a git repository: the
   * session's next GitContribution trues it up to the real diff.
   */
  provisional?: boolean;
  /** GitContribution only: the worker's first run in this repository, no git truth yet. */
  baseline?: boolean;
  /** True when a shell call was a successful commit (demo and showcase). */
  commit?: boolean;
  /** Commits since the previous contribution (GitContribution only). */
  commits?: number;
  /** Model id, when a source for it is known. */
  model?: string;
  /** Model-weighted estimated credits of this event; on CreditUsage the real credits of the turn. */
  credits?: number;
  /** CreditUsage only: the estimated credits of the turn that the real value replaces. */
  replaces?: number;
  host?: SessionHost;
  /** Set by the extension host, never by the recorder. */
  origin?: EventOrigin;
  /** False: shown, but adds no Code and no credits. Defaults to true. */
  scored?: boolean;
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
export function isStreamTrigger(value: unknown): value is StreamTrigger {
  return typeof value === 'string' && (STREAM_TRIGGERS as readonly string[]).includes(value);
}

export function isKiroEvent(value: unknown): value is KiroEvent {
  if (!isRecord(value)) return false;
  if (value.v !== STREAM_VERSION) return false;
  if (typeof value.at !== 'number' || !Number.isFinite(value.at)) return false;
  if (!isStreamTrigger(value.trigger)) return false;
  if (typeof value.sessionId !== 'string' || value.sessionId.length === 0) return false;
  if (value.prompt !== undefined && value.prompt !== null && typeof value.prompt !== 'string') {
    return false;
  }
  if (value.test !== undefined && value.test !== 'pass' && value.test !== 'fail') return false;
  if (value.shell !== undefined && value.shell !== 'pass' && value.shell !== 'fail') return false;
  if (value.host !== undefined && value.host !== 'ide' && value.host !== 'cli') return false;
  if (value.lines !== undefined && !(typeof value.lines === 'number' && value.lines >= 0)) {
    return false;
  }
  if (value.credits !== undefined && !(typeof value.credits === 'number' && value.credits >= 0)) {
    return false;
  }
  if (value.replaces !== undefined && !(typeof value.replaces === 'number' && Number.isFinite(value.replaces) && value.replaces >= 0)) {
    return false;
  }
  if (value.commits !== undefined && !(Number.isInteger(value.commits) && (value.commits as number) >= 0)) {
    return false;
  }
  if (value.origin !== undefined && value.origin !== 'self' && value.origin !== 'other') return false;
  return (
    optional(value.scored, 'boolean') &&
    optional(value.cwd, 'string') &&
    optional(value.toolName, 'string') &&
    optional(value.filePath, 'string') &&
    optional(value.model, 'string') &&
    optional(value.brief, 'boolean') &&
    optional(value.commit, 'boolean') &&
    optional(value.provisional, 'boolean') &&
    optional(value.baseline, 'boolean') &&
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
