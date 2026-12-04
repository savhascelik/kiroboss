import { describe, expect, it } from 'vitest';
import { lineDeltaFromToolInput, linesFromToolInput, MAX_TOOL_LINES, replacedLines } from './lines.js';

describe('live line delta', () => {
  it('counts a replace as git does: removed plus added lines after common ends', () => {
    expect(replacedLines('a\nb\nc\n', 'a\nB\nc\n')).toBe(2);
    expect(replacedLines('a\nc\n', 'a\nb1\nb2\nc\n')).toBe(2);
    expect(replacedLines('a\nb\nc\n', 'a\n')).toBe(2);
    expect(replacedLines('same\r\nlines', 'same\nlines\n')).toBe(0);
    expect(replacedLines('', '')).toBe(0);
  });

  it('uses the replace fields first, then a whole-file text', () => {
    expect(lineDeltaFromToolInput({ path: 'a.ts', oldStr: 'x\n', newStr: 'y\nz\n' })).toBe(3);
    expect(lineDeltaFromToolInput({ old_str: 'gone\n' })).toBe(1);
    expect(lineDeltaFromToolInput({ path: 'a.ts', text: '1\n2\n3' })).toBe(3);
    expect(lineDeltaFromToolInput({ text: 'n\n'.repeat(MAX_TOOL_LINES + 5) })).toBe(MAX_TOOL_LINES);
    for (const bad of [null, undefined, 'text', 3, ['a'], { text: 1 }, {}]) expect(lineDeltaFromToolInput(bad)).toBe(0);
  });

  it('keeps the non-git count unchanged', () => {
    expect(linesFromToolInput({ oldStr: 'x\ny\n', newStr: 'a\nb\nc\n' })).toBe(3);
    expect(linesFromToolInput({ text: 'a\nb\n' })).toBe(2);
  });
});
