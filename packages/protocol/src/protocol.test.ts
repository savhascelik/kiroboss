import { describe, expect, it } from 'vitest';
import {
  isBriefPrompt,
  parseEventLine,
  sessionRoleFor,
  strikeStyleForModel,
  toolCategory,
  type KiroEvent,
} from './index.js';

const base: KiroEvent = { v: 1, at: 1, trigger: 'PostToolUse', sessionId: 'sess_a' };

describe('parseEventLine', () => {
  it('accepts a valid event and keeps unknown fields out of the way', () => {
    const line = JSON.stringify({ ...base, toolName: 'fs_write', extra: { a: 1 } });
    expect(parseEventLine(line)?.toolName).toBe('fs_write');
  });

  it('rejects broken JSON, wrong versions and unknown triggers', () => {
    expect(parseEventLine('{oops')).toBeNull();
    expect(parseEventLine(JSON.stringify({ ...base, v: 2 }))).toBeNull();
    expect(parseEventLine(JSON.stringify({ ...base, trigger: 'PreToolUse' }))).toBeNull();
    expect(parseEventLine(JSON.stringify({ ...base, test: 'maybe' }))).toBeNull();
    expect(parseEventLine(JSON.stringify({ ...base, lines: -3 }))).toBeNull();
    expect(parseEventLine('   ')).toBeNull();
  });

  it('parses GitContribution lines, origin and scored', () => {
    const git = parseEventLine(JSON.stringify({ ...base, trigger: 'GitContribution', lines: 30, commits: 1 }));
    expect(git?.trigger).toBe('GitContribution');
    expect(git?.commits).toBe(1);
    const tagged = parseEventLine(JSON.stringify({ ...base, origin: 'other', scored: false }));
    expect(tagged?.origin).toBe('other');
    expect(tagged?.scored).toBe(false);
    expect(parseEventLine(JSON.stringify({ ...base, commits: -1 }))).toBeNull();
    expect(parseEventLine(JSON.stringify({ ...base, commits: 1.5 }))).toBeNull();
    expect(parseEventLine(JSON.stringify({ ...base, origin: 'elsewhere' }))).toBeNull();
    expect(parseEventLine(JSON.stringify({ ...base, scored: 'yes' }))).toBeNull();
  });

  it('accepts a shell pass/fail outcome and rejects other values', () => {
    expect(parseEventLine(JSON.stringify({ ...base, shell: 'pass' }))?.shell).toBe('pass');
    expect(parseEventLine(JSON.stringify({ ...base, shell: 'fail' }))?.shell).toBe('fail');
    expect(parseEventLine(JSON.stringify({ ...base, shell: 'maybe' }))).toBeNull();
    expect(parseEventLine(JSON.stringify({ ...base, shell: 1 }))).toBeNull();
    expect(parseEventLine(JSON.stringify({ ...base, shell: null }))).toBeNull();
  });
});

describe('toolCategory', () => {
  it.each([
    ['fs_write', 'write'],
    ['str_replace', 'write'],
    ['read_file', 'read'],
    ['execute_pwsh', 'shell'],
    ['web_fetch', 'web'],
    ['remote_web_search', 'web'],
    ['run_workflow', 'workflow'],
    ['send_message', 'workflow'],
    ['mcp_github_create_issue', 'mcp'],
    ['tool_load', 'other'],
  ] as const)('%s -> %s', (name, category) => {
    expect(toolCategory(name)).toBe(category);
  });

  it('falls back to other', () => {
    expect(toolCategory(undefined)).toBe('other');
  });
});

describe('sessions and briefs', () => {
  it('detects workflow briefs', () => {
    expect(isBriefPrompt('<workflow_prompt>do it')).toBe(true);
    expect(isBriefPrompt('Task: build the field')).toBe(true);
    expect(isBriefPrompt('please fix the bug')).toBe(false);
  });

  it('assigns roles', () => {
    expect(sessionRoleFor(base, false)).toBe('main');
    expect(sessionRoleFor(base, true)).toBe('window');
    expect(sessionRoleFor({ ...base, host: 'cli' }, false)).toBe('cli');
    expect(sessionRoleFor({ ...base, prompt: 'Task: x' }, true)).toBe('crew');
    expect(sessionRoleFor({ ...base, origin: 'other' }, false)).toBe('window');
    expect(sessionRoleFor({ ...base, origin: 'other', prompt: 'Task: x' }, true)).toBe('window');
  });
});

describe('strikeStyleForModel', () => {
  it('maps model tiers to strike styles', () => {
    expect(strikeStyleForModel('opus-4')).toBe('nova');
    expect(strikeStyleForModel('sonnet-4.5')).toBe('blade');
    expect(strikeStyleForModel('haiku-4.5')).toBe('swift');
    expect(strikeStyleForModel('model-large')).toBe('nova');
    expect(strikeStyleForModel('auto')).toBe('lance');
    expect(strikeStyleForModel(undefined)).toBe('lance');
  });
});
