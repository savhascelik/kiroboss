import { classifyOrigin, type OriginClass, type WindowEntry } from '@kiro-boss/hook-core';
import { estimateCredits, folderLabel, type KiroEvent } from '@kiro-boss/protocol';
import type { WindowRef } from '../shared/messages.js';
/**
 * Origin tagging. Every window reads the one global stream folder, so each event
 * is tagged before the webview sees it: only this window's own sessions (and CLI
 * sessions in the eldest window) are scored. Pure: no `vscode` import.
 */
export interface TagContext {
  /** True when this window started first among the live ones. */
  eldest: boolean;
  /** Live model of this IDE window. */
  ideModel: string | null;
  /** `chat.defaultModel` of the CLI settings. */
  cliModel: string | null;
  /** The session's real model from Kiro's local record; preferred over the settings. */
  sessionModel?: (sessionId: string) => string | null;
}
/**
 * Where an event came from. With no folder open, everything counts as this window's
 * except events inside another open window's folder, which that window scores.
 */
export function originFor(cwd: string | undefined, ownFolders: readonly string[], others: readonly WindowEntry[]): OriginClass {
  return classifyOrigin(cwd, ownFolders, others);
}
function withoutScoring(event: KiroEvent): KiroEvent {
  const copy = { ...event };
  delete copy.credits;
  return copy;
}
/** Sets origin, scored, host, model and model-weighted estimated credits. */
export function tagEvent(event: KiroEvent, where: OriginClass, ctx: TagContext): KiroEvent {
  if (where.origin === 'other') {
    return { ...withoutScoring(event), origin: 'other', scored: false };
  }
  if (where.origin === 'cli') {
    const model = event.model ?? ctx.sessionModel?.(event.sessionId) ?? ctx.cliModel ?? undefined;
    const base: KiroEvent = { ...withoutScoring(event), origin: 'self', host: 'cli', scored: ctx.eldest };
    if (model) base.model = model;
    if (ctx.eldest) base.credits = estimateCredits(event.trigger, model);
    return base;
  }
  const model = event.model ?? ctx.sessionModel?.(event.sessionId) ?? ctx.ideModel ?? undefined;
  const tagged: KiroEvent = { ...event, origin: 'self', scored: true, credits: estimateCredits(event.trigger, model) };
  if (model) tagged.model = model;
  return tagged;
}
/**
 * Windows shown as resting presence heroes: live others without a session of their own on the field.
 * `folder` is the basename of the first workspace folder, a local-only label (never sent to the arena).
 */
export function presenceWindows(others: readonly WindowEntry[], withSession: ReadonlySet<string>): WindowRef[] {
  return others.filter((o) => !withSession.has(o.windowId)).map((o) => ({ windowId: o.windowId, folder: folderLabel(o.folders[0]) ?? null }));
}
