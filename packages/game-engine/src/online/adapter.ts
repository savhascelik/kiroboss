import type {
  ArenaErrorReason,
  BoardEntry,
  ClientMessage,
  DuelResult,
  DuelSnapshot,
  DuelStartMessage,
  KiroEvent,
  OnlineColor,
  RoomMember,
  ServerMessage,
} from '@kiro-boss/protocol';
import type { GameEngine } from '../engine.js';

/** What the UI needs to know from a server message after the field took its part. */
export type OnlineNotice =
  | { kind: 'welcome'; peerId: string; handle: string; color: OnlineColor }
  | { kind: 'members'; members: RoomMember[] }
  | { kind: 'invite'; duelId: string; from: RoomMember }
  | { kind: 'sent'; duelId: string; to: string }
  | { kind: 'declined'; duelId: string }
  | { kind: 'duelStart'; start: DuelStartMessage }
  | { kind: 'duelState'; duelId: string; snapshot: DuelSnapshot }
  | { kind: 'duelEnd'; duelId: string; result: DuelResult }
  | { kind: 'board'; entries: BoardEntry[]; you: BoardEntry | null }
  | { kind: 'error'; reason: ArenaErrorReason };

/**
 * Bridges the arena wire and a local GameEngine. Placeholder: the game track
 * implements it.
 */
export class OnlineAdapter {
  constructor(readonly engine: GameEngine) {}

  get members(): readonly RoomMember[] {
    return [];
  }

  get selfPeerId(): string | null {
    return null;
  }

  /** Field and room messages go to engine.peer(...), excluding self. */
  receive(_message: ServerMessage): OnlineNotice | null {
    return null;
  }

  /** Scored PostToolUse queues a pulse; prompts and Stop set the working flag. */
  noteLocalEvent(_event: KiroEvent, _nowMs: number): void {}

  /** field.state on change, pulses at most 2/s, field.hit every 500 ms. */
  flush(_nowMs: number): ClientMessage[] {
    return [];
  }

  /** Disconnect: every remote spirit leaves and room bosses are dropped. */
  reset(): void {}
}
