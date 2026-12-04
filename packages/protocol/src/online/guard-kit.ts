/**
 * Building blocks for the wire guards. Every message is checked against an exact
 * key allow-list, and no key that could carry code, prompts or paths may appear
 * anywhere in it.
 */
export const FORBIDDEN_WIRE_KEYS: readonly string[] = [
  'code', 'prompt', 'path', 'filepath', 'file_path', 'file', 'cwd', 'dir', 'folder',
  'toolinput', 'tool_input', 'toolresponse', 'tool_response', 'content', 'diff', 'source', 'text', 'patch',
  'filename', 'file_name', 'foldername', 'folder_name', 'directory', 'workspace', 'workspacefolder', 'workspace_folder',
  'repo', 'repository', 'command', 'cmd', 'commandline', 'command_line', 'args', 'argv', 'script',
  'stdout', 'stderr', 'output', 'body', 'message', 'comment', 'note', 'query', 'url', 'uri',
];

const FORBIDDEN = new Set(FORBIDDEN_WIRE_KEYS);

/** Deep, case-insensitive search for forbidden keys. Anything nested deeper than `depth` counts as forbidden. */
export function hasForbiddenKey(value: unknown, depth = 6): boolean {
  if (typeof value !== 'object' || value === null) return false;
  if (depth <= 0) return true;
  if (Array.isArray(value)) return value.some((item) => hasForbiddenKey(item, depth - 1));
  for (const [key, child] of Object.entries(value)) {
    if (FORBIDDEN.has(key.toLowerCase())) return true;
    if (hasForbiddenKey(child, depth - 1)) return true;
  }
  return false;
}

export type Rec = Record<string, unknown>;

export function isRecord(value: unknown): value is Rec {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

/** True when `value` has every required key and no key outside required + optional. */
export function hasExactKeys(value: Rec, required: readonly string[], optional: readonly string[] = []): boolean {
  for (const key of required) if (!Object.hasOwn(value, key)) return false;
  for (const key of Object.keys(value)) {
    if (!required.includes(key) && !optional.includes(key)) return false;
  }
  return true;
}

export function isNum(value: unknown, min: number, max: number): value is number {
  return typeof value === 'number' && Number.isFinite(value) && value >= min && value <= max;
}

export function isInt(value: unknown, min: number, max: number): value is number {
  return Number.isInteger(value) && (value as number) >= min && (value as number) <= max;
}

export function isBool(value: unknown): value is boolean {
  return typeof value === 'boolean';
}

export function matches(value: unknown, pattern: RegExp): value is string {
  return typeof value === 'string' && pattern.test(value);
}

export function oneOf<T extends string | number>(list: readonly T[], value: unknown): value is T {
  return (list as readonly unknown[]).includes(value);
}

export function isArrayOf<T>(value: unknown, max: number, guard: (item: unknown) => item is T): value is T[] {
  return Array.isArray(value) && value.length <= max && value.every((item) => guard(item));
}
