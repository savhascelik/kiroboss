import type { WindowEntry } from '@kiro-boss/hook-core';
import type { KiroEvent } from '@kiro-boss/protocol';
import { describe, expect, it } from 'vitest';
import { originFor, presenceWindows, tagEvent } from './tag.js';

const tool: KiroEvent = { v: 1, at: 1, trigger: 'PostToolUse', sessionId: 'sess_a', cwd: 'C:/w/app', toolName: 'read_file', credits: 9 };
const prompt: KiroEvent = { ...tool, trigger: 'UserPromptSubmit', prompt: 'go' };
const ctx = { eldest: true, ideModel: 'model-large', cliModel: 'model-mini' };
const entry = (windowId: string): WindowEntry => ({ v: 1, windowId, pid: 1, label: windowId, folders: [], startedAt: 1, heartbeatAt: 1 });

describe('tagEvent', () => {
  it('scores self events with the live IDE model weight', () => {
    expect(tagEvent(prompt, { origin: 'self' }, ctx)).toMatchObject({ origin: 'self', scored: true, model: 'model-large', credits: 2.2 });
    expect(tagEvent(tool, { origin: 'self' }, ctx).credits).toBe(0.44);
    expect(tagEvent(tool, { origin: 'self' }, { ...ctx, ideModel: 'auto' }).credits).toBe(0.2);
    expect(tagEvent(tool, { origin: 'self' }, { ...ctx, ideModel: null }).credits).toBe(0.2);
    expect(tagEvent({ ...prompt, model: 'model-mini' }, { origin: 'self' }, ctx).credits).toBe(0.4);
    expect(tagEvent({ ...tool, trigger: 'Stop' }, { origin: 'self' }, ctx).credits).toBe(0);
  });
  it('prefers the session model from the local record over the settings', () => {
    const sessionModel = (id: string) => (id === 'sess_a' ? 'model-mini' : null);
    expect(tagEvent(prompt, { origin: 'self' }, { ...ctx, sessionModel })).toMatchObject({ model: 'model-mini', credits: 0.4 });
    expect(tagEvent({ ...prompt, sessionId: 'sess_b' }, { origin: 'self' }, { ...ctx, sessionModel }).model).toBe('model-large');
    expect(tagEvent(prompt, { origin: 'cli' }, { ...ctx, sessionModel: () => 'model-large' }).model).toBe('model-large');
  });
  it('shows other windows unscored and without credits', () => {
    const t = tagEvent(prompt, { origin: 'other', windowId: 'w2' }, ctx);
    expect(t).toMatchObject({ origin: 'other', scored: false });
    expect(t.credits).toBeUndefined();
  });
  it('scores CLI sessions only in the eldest window, with the CLI model', () => {
    expect(tagEvent(prompt, { origin: 'cli' }, ctx)).toMatchObject({ origin: 'self', host: 'cli', scored: true, model: 'model-mini', credits: 0.4 });
    const younger = tagEvent(prompt, { origin: 'cli' }, { ...ctx, eldest: false });
    expect(younger).toMatchObject({ host: 'cli', scored: false });
    expect(younger.credits).toBeUndefined();
  });
  it('never mutates the stream event', () => {
    const copy = { ...tool };
    tagEvent(tool, { origin: 'other', windowId: 'w' }, ctx);
    expect(tool).toEqual(copy);
  });
});

describe('originFor and presence', () => {
  it('counts everything as self with no folder open', () => {
    expect(originFor('C:/anywhere', [], [entry('w2')])).toEqual({ origin: 'self' });
    expect(originFor(undefined, [], [])).toEqual({ origin: 'self' });
  });
  it('leaves events in another window folder to that window, even with no folder open', () => {
    const other = { ...entry('w2'), folders: ['C:/w/app'] };
    expect(originFor('C:/w/app/src', [], [other])).toEqual({ origin: 'other', windowId: 'w2' });
    expect(originFor('C:/w/app', ['C:/w/lib'], [other])).toEqual({ origin: 'other', windowId: 'w2' });
    expect(originFor('C:/w/lib/x', ['C:/w/lib'], [other])).toEqual({ origin: 'self' });
  });
  it('lists other windows until their own session shows up', () => {
    expect(presenceWindows([entry('w2'), entry('w3')], new Set(['w3']))).toEqual([{ windowId: 'w2', folder: null }]);
  });
  it('labels presence windows with a folder basename only', () => {
    const windows = presenceWindows(
      [
        { ...entry('w2'), folders: ['C:\\work\\kiro-boss', 'C:\\work\\lib'] },
        { ...entry('w3'), folders: ['/home/a/app/'] },
        { ...entry('w4'), folders: ['C:\\'] },
      ],
      new Set(),
    );
    expect(windows).toEqual([
      { windowId: 'w2', folder: 'kiro-boss' },
      { windowId: 'w3', folder: 'app' },
      { windowId: 'w4', folder: null },
    ]);
    for (const w of windows) expect(w.folder ?? '').not.toMatch(/[\\/]/);
  });
});
