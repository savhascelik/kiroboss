import {
  DUEL_RULES,
  GHOST_COLOR,
  GHOST_HANDLE,
  GHOST_NAME,
  type DuelInput,
  type DuelResult,
  type DuelSide,
  type DuelSnapshot,
  type DuelStartMessage,
  type OnlineColor,
} from '@kiro-boss/protocol';
import type { World } from '../types.js';
import { createWorld } from '../world.js';

export interface DuelHud {
  countdown: number;
  timeLeft: number;
  hp: [number, number];
  charge: [number, number];
  you: DuelSide;
  opponent: { handle: string; name: string; color: OnlineColor; ghost: boolean };
}

/** A running duel as the field view sees it: a World to draw plus a small HUD. */
export interface DuelSession {
  readonly duelId: string;
  readonly world: World;
  readonly hud: DuelHud;
  readonly result: DuelResult | null;
  input(input: DuelInput): void;
  advance(dt: number): void;
  /** Remote duels only; a no-op for local ones. */
  applySnapshot(snapshot: DuelSnapshot): void;
  /** Remote end message. */
  finish(result: DuelResult): void;
}

/** Placeholder session: a fresh world and a full-HP HUD. The game track replaces it. */
function placeholder(duelId: string, seed: number, you: DuelSide, opponent: DuelHud['opponent']): DuelSession {
  let result: DuelResult | null = null;
  return {
    duelId,
    world: createWorld(seed),
    hud: {
      countdown: DUEL_RULES.countdownSeconds,
      timeLeft: DUEL_RULES.roundSeconds,
      hp: [DUEL_RULES.maxHp, DUEL_RULES.maxHp],
      charge: [0, 0],
      you,
      opponent,
    },
    get result() {
      return result;
    },
    input() {},
    advance() {},
    applySnapshot() {},
    finish(r: DuelResult) {
      result = r;
    },
  };
}

/** Local duel against the Duel Champion Ghost (side 1), with zero wait and zero network. */
export function createGhostDuel(seed: number): DuelSession {
  return placeholder(`dlocal${seed >>> 0}`, seed, 0, { handle: GHOST_HANDLE, name: GHOST_NAME, color: GHOST_COLOR, ghost: true });
}

/** Mirrors a server-run duel: applies snapshots and sends this side's inputs. */
export function createRemoteDuel(start: DuelStartMessage, _send: (input: DuelInput) => void): DuelSession {
  const o = start.opponent;
  const ghost = o.kind === 'ghost';
  return placeholder(start.duelId, start.seed, start.you, {
    handle: o.handle,
    name: ghost ? GHOST_NAME : o.handle,
    color: o.color,
    ghost,
  });
}
