import { GHOST_HANDLE } from './duel.js';
import { HANDLE_PATTERN } from './messages.js';

/**
 * Handle rules shared by the server (authoritative) and the sign-in forms
 * (early feedback). Handles are ASCII only, so look-alike Unicode never
 * passes; ASCII look-alikes (digits for letters, rn for m, doubled letters,
 * separators) are folded to a skeleton before the word checks.
 */
export type HandleProblem = 'invalid' | 'lookalike' | 'reserved' | 'profanity';

const FOLD: Readonly<Record<string, string>> = { '0': 'o', '1': 'i', l: 'i', '3': 'e', '4': 'a', '5': 's', '7': 't', '8': 'b', '9': 'g' };

/** Lower case, separators removed, look-alikes folded. */
function folded(text: string): string {
  const s = text.toLowerCase().replace(/[-_\s.]/g, '').replace(/rn/g, 'm').replace(/vv/g, 'w');
  return [...s].map((c) => FOLD[c] ?? c).join('');
}

/** The folded form with repeated letters collapsed (`kiiro`, `k1ro` and `kir0` all become `kiro`). */
export function handleSkeleton(handle: string): string {
  return folded(handle).replace(/(.)\1+/g, '$1');
}

/** Impersonation-prone words: blocked anywhere in the skeleton. */
const RESERVED_PARTS = ['admin', 'staff', 'official', 'moderator', 'support', 'flownie', 'kiro', 'system', 'security', 'openvsx', 'duelchampion'];
/** Blocked when the whole handle (or one separated part) is exactly this. */
const RESERVED_EXACT = ['root', 'owner', 'mod', 'mods', 'server', 'bot', 'ghost', 'null', 'undefined', 'anonymous', 'everyone', 'help', 'api', 'www', 'boss'];

/** A small built-in list, ROT13-encoded so the source stays readable. */
const rot13 = (s: string) => s.replace(/[a-z]/g, (c) => String.fromCharCode(((c.charCodeAt(0) - 97 + 13) % 26) + 97));
const PROFANE_PARTS = [
  'shpx', 'fuvg', 'phag', 'ovgpu', 'jubre', 'fyhg', 'avttre', 'avttn', 'snttbg', 'ergneq', 'cbea', 'anmv', 'uvgyre',
  'nffubyr', 'onfgneq', 'chffl', 'qvpxurnq', 'pbpxfhpx', 'zbgureshpx', 'jnaxre',
].map(rot13);
const PROFANE_EXACT = ['nff', 'qvpx', 'pbpx', 'snt', 'encr', 'xvxr', 'fcvp', 'gjng', 'jnax', 'gvgf', 'cvff'].map(rot13);

const RESERVED_PART_SKELETONS = RESERVED_PARTS.map(handleSkeleton);
const RESERVED_EXACT_FOLDED = new Set([...RESERVED_EXACT, GHOST_HANDLE].map(folded));
const PROFANE_PART_SKELETONS = PROFANE_PARTS.map(handleSkeleton);
const PROFANE_EXACT_FOLDED = new Set(PROFANE_EXACT.map(folded));

/** Why a handle may not be claimed, or null when it may. */
export function handleProblem(handle: string): HandleProblem | null {
  if (typeof handle !== 'string') return 'invalid';
  if (/[^\x20-\x7e]/.test(handle)) return 'lookalike';
  if (!HANDLE_PATTERN.test(handle)) return 'invalid';
  const whole = handleSkeleton(handle);
  // Short words match whole parts only; all-digit parts (years, counters) are left alone.
  const parts = [handle, ...handle.split(/[-_]/)].filter((p) => p && !/^\d+$/.test(p)).map(folded);
  if (RESERVED_PART_SKELETONS.some((w) => whole.includes(w))) return 'reserved';
  if (parts.some((p) => RESERVED_EXACT_FOLDED.has(p))) return 'reserved';
  if (PROFANE_PART_SKELETONS.some((w) => whole.includes(w))) return 'profanity';
  if (parts.some((p) => PROFANE_EXACT_FOLDED.has(p))) return 'profanity';
  return null;
}
