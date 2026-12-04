import type { KiroEvent } from './events.js';

export const TOOL_CATEGORIES = ['write', 'read', 'shell', 'web', 'workflow', 'mcp', 'other'] as const;
export type ToolCategory = (typeof TOOL_CATEGORIES)[number];

const CATEGORY_RULES: ReadonlyArray<readonly [ToolCategory, RegExp]> = [
  ['mcp', /^mcp_/i],
  ['write', /(^|_)(fs_?write|write|str_replace|replace|edit|create|append|patch|delete|rename|relocate)/i],
  ['read', /(^|_)(read|list|grep|glob|search_files|find|view|open)/i],
  ['shell', /(pwsh|powershell|bash|shell|exec|command|terminal|process)/i],
  ['web', /(web|fetch|http|browse|url)/i],
  ['workflow', /(workflow|send_message|subagent|delegate|agent)/i],
];

/** Maps a tool name to one of a few stable categories. Unknown names become "other". */
export function toolCategory(toolName: string | undefined): ToolCategory {
  if (!toolName) return 'other';
  for (const [category, pattern] of CATEGORY_RULES) {
    if (pattern.test(toolName)) return category;
  }
  return 'other';
}

/** True when a prompt is a workflow or subagent brief rather than a person's message. */
export function isBriefPrompt(prompt: string | null | undefined): boolean {
  if (!prompt) return false;
  const head = prompt.trimStart().slice(0, 200);
  return (
    head.startsWith('<workflow_prompt>') ||
    /^task\s*:/i.test(head) ||
    /^a workflow (you launched|step sent)/i.test(head)
  );
}

export type SessionRole = 'main' | 'window' | 'cli' | 'crew';

/** Role a new session takes when its first event arrives. */
export function sessionRoleFor(event: KiroEvent, hasMain: boolean): SessionRole {
  if (event.host === 'cli') return 'cli';
  if (event.origin === 'other') return 'window';
  if (event.brief === true || isBriefPrompt(event.prompt)) return 'crew';
  return hasMain ? 'window' : 'main';
}

/** Model tiers. They drive both the strike style and the credit weight. */
export type ModelTier = 'heavy' | 'balanced' | 'light' | 'auto' | 'unknown';

export function modelTier(model: string | null | undefined): ModelTier {
  if (!model) return 'unknown';
  const id = model.toLowerCase();
  if (/(opus|ultra|large|\bpro\b)/.test(id)) return 'heavy';
  if (/(sonnet|medium|standard)/.test(id)) return 'balanced';
  if (/(haiku|mini|flash|small|lite|nano)/.test(id)) return 'light';
  if (/\bauto\b/.test(id)) return 'auto';
  return 'unknown';
}

/**
 * Strike styles. The model selects the hero's strike:
 * heavy models swing a wide frost nova, balanced ones a crescent blade,
 * light ones twin quick cuts, and anything else a piercing ice lance.
 */
export const STRIKE_STYLES = ['nova', 'blade', 'swift', 'lance'] as const;
export type StrikeStyle = (typeof STRIKE_STYLES)[number];

const TIER_STYLES: Readonly<Record<ModelTier, StrikeStyle>> = {
  heavy: 'nova',
  balanced: 'blade',
  light: 'swift',
  auto: 'lance',
  unknown: 'lance',
};

export function strikeStyleForModel(model: string | null | undefined): StrikeStyle {
  return TIER_STYLES[modelTier(model)];
}
