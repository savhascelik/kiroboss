import { basename } from 'node:path';
import { isBriefPrompt, toolCategory, type KiroEvent, type TestOutcome, type Trigger } from '@kiro-boss/protocol';
import { lineDeltaFromToolInput, linesFromToolInput } from './lines.js';
import { safePrompt } from './redact.js';

const TEST_COMMAND =
  /\b(vitest|jest|mocha|pytest|playwright\s+test|cargo\s+test|go\s+test|dotnet\s+test|(?:pnpm|npm|yarn|bun)(?:\s+-r)?(?:\s+run)?\s+test|pnpm\s+verify)\b/i;
const EXIT_CODE = /Exit Code:\s*(-?\d+)\s*$/i;
const PATH_FIELDS = ['path', 'file_path', 'filePath', 'file', 'target'] as const;

export interface PayloadContext {
  trigger: Trigger;
  /** Milliseconds since epoch, taken when the recorder started. */
  at: number;
  /** Session id from the environment, used when the payload has none. */
  envSessionId?: string;
  /** True when cwd is inside a git work tree: write lines are then a provisional live delta. */
  inGit: boolean;
}

function text(value: unknown, max = 4096): string | undefined {
  return typeof value === 'string' && value.length > 0 ? value.slice(0, max) : undefined;
}

function record(value: unknown): Record<string, unknown> | null {
  return typeof value === 'object' && value !== null && !Array.isArray(value) ? (value as Record<string, unknown>) : null;
}

/** Basename of the file a tool or file event touched. Never the full path. */
function fileBasename(payload: Record<string, unknown>, input: Record<string, unknown> | null): string | undefined {
  const direct = text(payload.file_path);
  const candidate = direct ?? (input ? PATH_FIELDS.map((key) => text(input[key])).find((v) => v !== undefined) : undefined);
  if (!candidate) return undefined;
  const name = basename(candidate.replace(/\\/g, '/'));
  return name.length > 0 ? name.slice(0, 120) : undefined;
}

function responseText(response: unknown): string {
  if (typeof response === 'string') return response.slice(-200);
  try {
    return JSON.stringify(response ?? '').slice(-200);
  } catch {
    return '';
  }
}

/** The exit code a tool response reports at its end, if any. */
export function exitCodeOf(response: unknown): number | undefined {
  // A JSON-encoded response ends in escaped newlines, quotes and brackets after the exit code.
  const match = EXIT_CODE.exec(responseText(response).replace(/(?:\\[nr]|["'}\]\s])+$/, ''));
  return match ? Number(match[1]) : undefined;
}

/** pass/fail when the tool call ran a test command and reported its exit code. */
export function testOutcome(input: Record<string, unknown> | null, response: unknown): TestOutcome | undefined {
  const command = input ? text(input.command) ?? text(input.cmd) : undefined;
  if (!command || !TEST_COMMAND.test(command)) return undefined;
  const code = exitCodeOf(response);
  if (code === undefined) return undefined;
  return code === 0 ? 'pass' : 'fail';
}

/** pass/fail of any shell tool call, from its exit code only. Command and output are never kept. */
export function shellOutcome(toolName: string | undefined, response: unknown): TestOutcome | undefined {
  if (toolCategory(toolName) !== 'shell') return undefined;
  const code = exitCodeOf(response);
  if (code === undefined) return undefined;
  return code === 0 ? 'pass' : 'fail';
}

/**
 * Turns a hook payload into a safe stream event. Keeps metadata only:
 * tool_input and tool_response are read for a basename, a line count, a test
 * outcome and a shell exit outcome, and never stored. Returns null when no session id is known.
 */
export function toEvent(payload: Record<string, unknown>, context: PayloadContext): KiroEvent | null {
  const sessionId = text(payload.session_id, 200) ?? text(context.envSessionId, 200);
  if (!sessionId) return null;
  const event: KiroEvent = { v: 1, at: context.at, trigger: context.trigger, sessionId };
  const cwd = text(payload.cwd);
  if (cwd) event.cwd = cwd;
  const input = record(payload.tool_input);
  if (context.trigger === 'UserPromptSubmit') {
    Object.assign(event, safePrompt(payload.prompt));
    if (typeof payload.prompt === 'string' && isBriefPrompt(payload.prompt.slice(0, 200))) event.brief = true;
  }
  if (context.trigger === 'PostToolUse') {
    const toolName = text(payload.tool_name, 120);
    if (toolName) event.toolName = toolName;
    const filePath = fileBasename(payload, input);
    if (filePath) event.filePath = filePath;
    const test = testOutcome(input, payload.tool_response);
    if (test) event.test = test;
    const shell = shellOutcome(toolName, payload.tool_response);
    if (shell) event.shell = shell;
    if (toolCategory(toolName) === 'write') {
      // In git the count is live and provisional: the git worker trues it up at Stop.
      const lines = context.inGit ? lineDeltaFromToolInput(input) : linesFromToolInput(input);
      if (lines > 0) event.lines = lines;
      if (lines > 0 && context.inGit) event.provisional = true;
    }
  } else {
    const filePath = fileBasename(payload, null);
    if (filePath) event.filePath = filePath;
  }
  return event;
}
