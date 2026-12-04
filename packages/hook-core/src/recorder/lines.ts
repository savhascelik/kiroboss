/** Upper bound for the lines one tool call can report. */
export const MAX_TOOL_LINES = 2000;
const TEXT_FIELDS = ['text', 'content', 'newStr', 'new_str', 'file_text', 'fileText', 'newText', 'new_text'] as const;

function countLines(text: string): number {
  if (text.length === 0) return 0;
  let count = 1;
  for (let i = text.indexOf('\n'); i !== -1; i = text.indexOf('\n', i + 1)) count += 1;
  if (text.endsWith('\n')) count -= 1;
  return count;
}

/**
 * Lines a write tool produced, counted from the known text fields of its input.
 * Only the number leaves this function; the text is never stored.
 */
export function linesFromToolInput(toolInput: unknown): number {
  if (typeof toolInput !== 'object' || toolInput === null || Array.isArray(toolInput)) return 0;
  const input = toolInput as Record<string, unknown>;
  let total = 0;
  for (const field of TEXT_FIELDS) {
    const value = input[field];
    if (typeof value === 'string') total += countLines(value);
  }
  return Math.min(MAX_TOOL_LINES, total);
}
