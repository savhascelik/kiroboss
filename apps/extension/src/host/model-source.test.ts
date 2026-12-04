import { describe, expect, it } from 'vitest';
import { normalizeModel, pickIdeModel, readCliModel } from './cli-model.js';

describe('readCliModel', () => {
  it('reads the flat dotted key', () => {
    expect(readCliModel('{"chat.defaultModel":"model-large"}')).toBe('model-large');
  });
  it('reads the nested key and a BOM', () => {
    expect(readCliModel('\uFEFF{"chat":{"defaultModel":" auto "}}')).toBe('auto');
  });
  it('returns null on broken or unrelated JSON', () => {
    for (const text of ['', '{', 'null', '[]', '{"chat":{"defaultModel":3}}', '{"chat.defaultModel":""}']) {
      expect(readCliModel(text), text).toBeNull();
    }
  });
});

describe('IDE model setting', () => {
  it('prefers modelSelection and falls back to agentModelSelection', () => {
    expect(pickIdeModel('model-mini', 'model-large')).toBe('model-mini');
    expect(pickIdeModel(undefined, 'model-large')).toBe('model-large');
    expect(pickIdeModel('', null)).toBeNull();
  });
  it('accepts an object carrying an id', () => {
    expect(normalizeModel({ id: 'model-standard' })).toBe('model-standard');
    expect(normalizeModel({ other: 1 })).toBeNull();
    expect(normalizeModel('x'.repeat(201))).toBeNull();
  });
});
