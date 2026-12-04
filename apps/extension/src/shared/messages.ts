/**
 * Messages between the extension host and the webview. Both sides import this
 * file and drop anything that fails its guard. No `vscode` import here.
 */
import {
  ARENA_ERROR_REASONS,
  HANDLE_PATTERN,
  PEER_ID_PATTERN,
  hasExactKeys,
  isArrayOf,
  isBool,
  isClientMessage,
  isInt,
  isKiroEvent,
  isNum,
  isOnlineColor,
  isRecord,
  isServerMessage,
  matches,
  oneOf,
  type ArenaErrorReason,
  type ClientMessage,
  type KiroEvent,
  type OnlineColor,
  type Rec,
  type ServerMessage,
} from '@kiro-boss/protocol';

export const MAX_EVENTS_PER_MESSAGE = 200;
const MAX_TEXT = 4096;
const MAX_WINDOWS = 64;
const MAX_FOLDER = 64;

export type SetupState =
  | { status: 'untrusted' }
  | { status: 'node-missing'; detail: string }
  | { status: 'needs-consent'; paths: string[] }
  | { status: 'outdated'; paths: string[] }
  | { status: 'installed'; dataDir: string }
  | { status: 'error'; detail: string };

export type OnlineState =
  | { status: 'off' }
  | { status: 'connecting'; handle: string }
  /** Signed in, but the eldest Kiro window holds the arena link and submits the shared score. */
  | { status: 'elsewhere'; handle: string }
  | { status: 'online'; handle: string; peerId: string; color: OnlineColor }
  | { status: 'error'; reason: ArenaErrorReason | 'network' };

/** Another open Kiro window. `folder` is a local-only basename label, never sent to the arena. */
export interface WindowRef {
  windowId: string;
  folder?: string | null;
}
/**
 * Kiro credits for the HUD. 'real': used this period, from Kiro's local session records on this
 * machine; 'mixed': that plus estimates still waiting for their real value; 'estimated': no local
 * records, so used is this window's model-weighted estimate.
 */
export interface CreditView {
  used: number;
  allowance: number;
  source: 'real' | 'mixed' | 'estimated';
}
export interface InitState {
  version: string;
  credits: CreditView;
  model: string | null;
  muted: boolean;
  demo: boolean;
  setup: SetupState;
  online: OnlineState;
  windows: WindowRef[];
  fullTab: boolean;
  /** `kiroBoss.whispers`: small words next to new pumpkins. */
  whispers: boolean;
}

export type HostMessage =
  | { type: 'init'; state: InitState }
  /** At most 200, tagged with origin, scored, credits and model. */
  | { type: 'events'; events: KiroEvent[] }
  | { type: 'model'; model: string | null }
  | { type: 'credits'; credits: CreditView }
  | { type: 'setup'; setup: SetupState }
  | { type: 'windows'; windows: WindowRef[] }
  | { type: 'online'; online: OnlineState }
  /** Validated with isServerMessage. */
  | { type: 'arena'; message: ServerMessage }
  | { type: 'sound'; muted: boolean }
  | { type: 'whispers'; on: boolean };

export type WebviewMessage =
  | { type: 'ready' }
  | { type: 'install' }
  | { type: 'remove' }
  | { type: 'update' }
  | { type: 'signIn'; handle: string; color: OnlineColor }
  | { type: 'signOut' }
  /** 'auth', 'score.submit' and 'pair.grant' are host-only (signed or scored there); 'pair.claim' is for browsers. All are rejected here. */
  | { type: 'arenaSend'; message: ClientMessage }
  /** World totals of this webview; bosses: bosses cut on the live field. */
  | { type: 'stats'; code: number; credits: number; bosses?: number }
  | { type: 'setMuted'; muted: boolean }
  | { type: 'setDemo'; demo: boolean }
  | { type: 'openFullTab' };

/** Client messages the webview may never ask the host to send. */
const HOST_ONLY: ReadonlySet<string> = new Set(['auth', 'score.submit', 'pair.grant', 'pair.claim']);
const isText = (v: unknown): v is string => typeof v === 'string' && v.length <= MAX_TEXT;
const isModel = (v: unknown) => v === null || (typeof v === 'string' && v.length <= 200);
const isPaths = (v: unknown) => isArrayOf(v, 16, isText);
const only = (m: Rec, ...keys: string[]) => hasExactKeys(m, ['type', ...keys]);
/** A folder basename: short, no path separators. */
const isFolderLabel = (v: unknown) => v === undefined || v === null || (typeof v === 'string' && v.length > 0 && v.length <= MAX_FOLDER && !/[\\/]/.test(v));
const isWindowRef = (v: unknown): v is WindowRef =>
  isRecord(v) &&
  hasExactKeys(v, ['windowId'], ['folder']) &&
  typeof v.windowId === 'string' &&
  v.windowId.length > 0 &&
  v.windowId.length <= 200 &&
  isFolderLabel(v.folder);
const isWindows = (v: unknown) => isArrayOf(v, MAX_WINDOWS, isWindowRef);

export function isSetupState(value: unknown): value is SetupState {
  if (!isRecord(value)) return false;
  const keys = (...k: string[]) => hasExactKeys(value, ['status', ...k]);
  switch (value.status) {
    case 'untrusted':
      return keys();
    case 'node-missing':
    case 'error':
      return keys('detail') && isText(value.detail);
    case 'needs-consent':
    case 'outdated':
      return keys('paths') && isPaths(value.paths);
    case 'installed':
      return keys('dataDir') && isText(value.dataDir);
    default:
      return false;
  }
}

export function isOnlineState(value: unknown): value is OnlineState {
  if (!isRecord(value)) return false;
  const keys = (...k: string[]) => hasExactKeys(value, ['status', ...k]);
  switch (value.status) {
    case 'off':
      return keys();
    case 'connecting':
    case 'elsewhere':
      return keys('handle') && matches(value.handle, HANDLE_PATTERN);
    case 'online':
      return keys('handle', 'peerId', 'color') && matches(value.handle, HANDLE_PATTERN) && matches(value.peerId, PEER_ID_PATTERN) && isOnlineColor(value.color);
    case 'error':
      return keys('reason') && (value.reason === 'network' || oneOf(ARENA_ERROR_REASONS, value.reason));
    default:
      return false;
  }
}

export function isCreditView(value: unknown): value is CreditView {
  return (
    isRecord(value) &&
    hasExactKeys(value, ['used', 'allowance', 'source']) &&
    isNum(value.used, 0, 1e9) &&
    isNum(value.allowance, 1, 1e9) &&
    oneOf(['real', 'mixed', 'estimated'] as const, value.source)
  );
}

function isInitState(value: unknown): value is InitState {
  return (
    isRecord(value) &&
    hasExactKeys(value, ['version', 'credits', 'model', 'muted', 'demo', 'setup', 'online', 'windows', 'fullTab', 'whispers']) &&
    isText(value.version) &&
    isCreditView(value.credits) &&
    isModel(value.model) &&
    isBool(value.muted) &&
    isBool(value.demo) &&
    isSetupState(value.setup) &&
    isOnlineState(value.online) &&
    isWindows(value.windows) &&
    isBool(value.fullTab) &&
    isBool(value.whispers)
  );
}

export function isHostMessage(value: unknown): value is HostMessage {
  if (!isRecord(value)) return false;
  const m = value;
  switch (m.type) {
    case 'init':
      return only(m, 'state') && isInitState(m.state);
    case 'events':
      return only(m, 'events') && isArrayOf(m.events, MAX_EVENTS_PER_MESSAGE, isKiroEvent);
    case 'model':
      return only(m, 'model') && isModel(m.model);
    case 'credits':
      return only(m, 'credits') && isCreditView(m.credits);
    case 'setup':
      return only(m, 'setup') && isSetupState(m.setup);
    case 'windows':
      return only(m, 'windows') && isWindows(m.windows);
    case 'online':
      return only(m, 'online') && isOnlineState(m.online);
    case 'arena':
      return only(m, 'message') && isServerMessage(m.message);
    case 'sound':
      return only(m, 'muted') && isBool(m.muted);
    case 'whispers':
      return only(m, 'on') && isBool(m.on);
    default:
      return false;
  }
}

export function isWebviewMessage(value: unknown): value is WebviewMessage {
  if (!isRecord(value)) return false;
  const m = value;
  switch (m.type) {
    case 'ready':
    case 'install':
    case 'remove':
    case 'update':
    case 'signOut':
    case 'openFullTab':
      return only(m);
    case 'signIn':
      return only(m, 'handle', 'color') && matches(m.handle, HANDLE_PATTERN) && isOnlineColor(m.color);
    case 'arenaSend':
      return (
        only(m, 'message') &&
        isClientMessage(m.message) &&
        !HOST_ONLY.has(m.message.t)
      );
    case 'stats':
      return (
        hasExactKeys(m, ['type', 'code', 'credits'], ['bosses']) &&
        isNum(m.code, 0, 1e12) &&
        isNum(m.credits, 0, 1e12) &&
        (m.bosses === undefined || isInt(m.bosses, 0, 1e7))
      );
    case 'setMuted':
      return only(m, 'muted') && isBool(m.muted);
    case 'setDemo':
      return only(m, 'demo') && isBool(m.demo);
    default:
      return false;
  }
}
