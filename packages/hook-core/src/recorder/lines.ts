/** Upper bound for the lines one tool call can report. */
export const MAX_TOOL_LINES = 2000;
const TEXT_FIELDS = ['text', 'content', 'newStr', 'new_str', 'file_text', 'fileText', 'newText', 'new_text'] as const;
const WHOLE_FIELDS = ['text', 'content', 'file_text', 'fileText'] as const;
const OLD_FIELDS = ['oldStr', 'old_str', 'oldText', 'old_text'] as const;
const NEW_FIELDS = ['newStr', 'new_str', 'newText', 'new_text'] as const;
function countLines(text: string): number {
  if (text.length === 0) return 0;
  let count = 1;
  for (let i = text.indexOf('\n'); i !== -1; i = text.indexOf('\n', i + 1)) count += 1;
  if (text.endsWith('\n')) count -= 1;
  return count;
}
function inputRecord(toolInput: unknown): Record<string, unknown> | null {
  return typeof toolInput === 'object' && toolInput !== null && !Array.isArray(toolInput) ? (toolInput as Record<string, unknown>) : null;
}
function firstText(input: Record<string, unknown>, fields: readonly string[]): string | undefined {
  for (const field of fields) {
    const value = input[field];
    if (typeof value === 'string') return value;
  }
  return undefined;
}
/**
 * Lines a write tool produced, counted from the known text fields of its input.
 * Only the number leaves this function; the text is never stored. Used in non-git folders.
 */
export function linesFromToolInput(toolInput: unknown): number {
  const input = inputRecord(toolInput);
  if (!input) return 0;
  let total = 0;
  for (const field of TEXT_FIELDS) {
    const value = input[field];
    if (typeof value === 'string') total += countLines(value);
  }
  return Math.min(MAX_TOOL_LINES, total);
}
function splitLines(text: string): string[] {
  if (text.length === 0) return [];
  const lines = text.split(/\r?\n/);
  if (lines[lines.length - 1] === '') lines.pop();
  return lines;
}
/**
 * Lines a replace changes, counted as git counts a diff: lines removed plus lines added
 * after the common leading and trailing lines. That is |new - old| plus each changed
 * line once on each side.
 */
export function replacedLines(oldText: string, newText: string): number {
  const a = splitLines(oldText);
  const b = splitLines(newText);
  let start = 0;
  while (start < a.length && start < b.length && a[start] === b[start]) start += 1;
  let endA = a.length;
  let endB = b.length;
  while (endA > start && endB > start && a[endA - 1] === b[endB - 1]) {
    endA -= 1;
    endB -= 1;
  }
  return endA - start + (endB - start);
}
/**
 * Live line delta of a write inside a git repository, from its input only: a replace
 * counts its changed lines, a whole-file write its line count. Only the number leaves
 * this function. The git worker trues it up at Stop.
 */
export function lineDeltaFromToolInput(toolInput: unknown): number {
  const input = inputRecord(toolInput);
  if (!input) return 0;
  const oldText = firstText(input, OLD_FIELDS);
  const newText = firstText(input, NEW_FIELDS);
  if (oldText !== undefined || newText !== undefined) return Math.min(MAX_TOOL_LINES, replacedLines(oldText ?? '', newText ?? ''));
  const whole = firstText(input, WHOLE_FIELDS);
  return whole === undefined ? 0 : Math.min(MAX_TOOL_LINES, countLines(whole));
}
