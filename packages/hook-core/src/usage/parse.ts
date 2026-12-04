/**
 * Parsers for Kiro's local session records. The format is undocumented and may change,
 * so every field is checked and anything unexpected yields null. Only numbers (credits,
 * a timestamp) and a model id ever leave these functions; prompts, replies, titles and
 * every other field are dropped with the parsed object.
 */
export interface UsageTurn {
  /** Milliseconds since epoch when the turn ended. */
  at: number;
  /** Real credits of the turn. */
  credits: number;
}
/** Marker of a per-turn usage line in `messages.jsonl`; only lines that contain it are parsed. */
export const USAGE_MARK = '"usage_summary"';
const MAX_CREDITS = 1e6;
const MODEL_PATTERN = /^[A-Za-z0-9][A-Za-z0-9._:/ -]{0,99}$/;
type Rec = Record<string, unknown>;
const isRecord = (v: unknown): v is Rec => typeof v === 'object' && v !== null && !Array.isArray(v);
const round6 = (n: number) => Math.round(n * 1e6) / 1e6;
function parse(text: string): unknown {
  try {
    return JSON.parse(text);
  } catch {
    return null;
  }
}
/** Sum of the entries whose unit is "credit"; null when there is none. */
function creditSum(list: unknown, key: 'usage' | 'value'): number | null {
  if (!Array.isArray(list)) return null;
  let sum = 0;
  let any = false;
  for (const item of list) {
    if (!isRecord(item) || item.unit !== 'credit') continue;
    const value = item[key];
    if (typeof value !== 'number' || !Number.isFinite(value) || value < 0 || value > MAX_CREDITS) continue;
    sum += value;
    any = true;
  }
  return any ? round6(sum) : null;
}
function timeOf(value: unknown, fallback: number): number {
  const at = typeof value === 'string' ? Date.parse(value) : typeof value === 'number' ? value : Number.NaN;
  return Number.isFinite(at) && at > 0 ? at : fallback;
}
/** A model id, or null for anything that does not look like one. */
export function modelText(value: unknown): string | null {
  return typeof value === 'string' && MODEL_PATTERN.test(value) ? value : null;
}
/** One `messages.jsonl` line of an IDE session: a usage_summary turn, or null. */
export function parseUsageLine(line: string, fallbackAt: number): UsageTurn | null {
  if (!line.includes(USAGE_MARK)) return null;
  const value = parse(line);
  if (!isRecord(value) || !isRecord(value.payload) || value.payload.type !== 'usage_summary') return null;
  const credits = creditSum(value.payload.promptTurnSummaries, 'usage');
  return credits === null ? null : { at: timeOf(value.timestamp, fallbackAt), credits };
}
/** `modelId` of an IDE session's `session.json`. */
export function parseSessionModel(text: string): string | null {
  const value = parse(text);
  return isRecord(value) ? modelText(value.modelId) : null;
}
export interface CliSession {
  /** Every turn in order; a turn without credit usage counts 0. */
  turns: UsageTurn[];
  model: string | null;
}
/** A CLI session file (`sessions/cli/<id>.json`): the metering of each turn and the model. */
export function parseCliSession(text: string, fallbackAt: number): CliSession | null {
  const value = parse(text);
  if (!isRecord(value) || !isRecord(value.session_state)) return null;
  const state = value.session_state;
  const meta = isRecord(state.conversation_metadata) ? state.conversation_metadata : null;
  const list = meta && Array.isArray(meta.user_turn_metadatas) ? meta.user_turn_metadatas : [];
  const turns: UsageTurn[] = [];
  let lastModel: string | null = null;
  for (const turn of list) {
    if (!isRecord(turn)) {
      turns.push({ at: fallbackAt, credits: 0 });
      continue;
    }
    turns.push({ at: timeOf(turn.end_timestamp, fallbackAt), credits: creditSum(turn.metering_usage, 'value') ?? 0 });
    lastModel = modelText(turn.model) ?? lastModel;
  }
  const rts = isRecord(state.rts_model_state) ? state.rts_model_state : null;
  const info = rts && isRecord(rts.model_info) ? rts.model_info : null;
  return { turns, model: modelText(info?.model_id) ?? lastModel };
}
/** Session key shared by hook ids (`sess_<uuid>`) and CLI file names (`<uuid>`). */
export function sessionKey(sessionId: string): string {
  return sessionId.replace(/^sess_/, '');
}
