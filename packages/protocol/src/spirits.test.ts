import { describe, expect, it } from 'vitest';
import { FOLDER_LABEL_MAX, folderLabel, isOnlineColor, sessionHash, spiritForSession } from './index.js';

describe('per-session spirit colors', () => {
  it('is stable across calls', () => {
    for (const id of ['sess_a', 'win:42', 'cli-7', 'crew-1']) {
      expect(spiritForSession(id)).toBe(spiritForSession(id));
    }
    expect(sessionHash('abc')).toBe(sessionHash('abc'));
    expect(sessionHash('abc')).toBeGreaterThanOrEqual(0);
  });

  it('never gives pearl to another session', () => {
    const ids = ['', 'sess_main', 'çalışma-ğüşİ', '会话-一', 'surrogate-\u{1D11E}'];
    for (let i = 0; i < 5000; i++) ids.push(`session-${i}-${(i * 7919) % 104729}`);
    for (const id of ids) {
      const color = spiritForSession(id);
      expect(color).not.toBe('pearl');
      expect(isOnlineColor(color)).toBe(true);
    }
  });

  it('spreads sessions over the palette', () => {
    const colors = new Set<string>();
    for (let i = 0; i < 200; i++) colors.add(spiritForSession(`window-${i}`));
    expect(colors.size).toBeGreaterThanOrEqual(6);
  });
});

describe('folder labels', () => {
  it('takes the basename of a folder path', () => {
    expect(folderLabel('C:\\work\\kiro-boss')).toBe('kiro-boss');
    expect(folderLabel('/home/a/app/')).toBe('app');
  });

  it('returns null for empty paths and drive roots', () => {
    expect(folderLabel('')).toBeNull();
    expect(folderLabel(null)).toBeNull();
    expect(folderLabel(undefined)).toBeNull();
    expect(folderLabel('C:\\')).toBeNull();
    expect(folderLabel('/')).toBeNull();
  });

  it('cuts long names with an ellipsis', () => {
    const name = 'a'.repeat(40);
    const label = folderLabel(`D:\\projects\\${name}`);
    expect(label).toHaveLength(FOLDER_LABEL_MAX);
    expect(label).toBe(`${'a'.repeat(FOLDER_LABEL_MAX - 1)}…`);
  });
});
