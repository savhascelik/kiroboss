import {
  BOSS_ID_PATTERN,
  strikeStyleForModel,
  toolCategory,
  type ArenaErrorReason,
  type BoardEntry,
  type ClientMessage,
  type DuelResult,
  type DuelSnapshot,
  type DuelStartMessage,
  type KiroEvent,
  type OnlineColor,
  type RoomMember,
  type ServerMessage,
  type StrikeStyle,
  type TestOutcome,
  type ToolCategory,
} from '@kiro-boss/protocol';
import type { GameEngine } from '../engine.js';
import { drainRoomHits } from '../peers.js';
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
/** Minimum gap between two activity pulses (at most 2 per second). */
export const PULSE_GAP_MS = 500;
/** Room-boss damage is reported this often. */
export const HIT_EVERY_MS = 500;
const MAX_QUEUED_PULSES = 4;
/** A local session with no event for this long no longer counts as working (it may never send Stop). */
export const IDLE_SESSION_MS = 3 * 60_000;
const MAX_HIT = 40;
/**
 * Bridges the arena wire and a local GameEngine. Remote members become locally
 * simulated spirits; this window only shares presence (working, strike style),
 * activity pulses and room-boss damage. Never code, prompts, paths or positions.
 */
export class OnlineAdapter {
  private roster: RoomMember[] = [];
  private self: string | null = null;
  private readonly spirits = new Set<string>();
  private readonly bosses = new Set<string>();
  private readonly sessions = new Map<string, number>();
  private selfHandle: string | null = null;
  private pulses: Array<{ category: ToolCategory; test?: TestOutcome }> = [];
  private sent: { working: boolean; style: StrikeStyle } | null = null;
  private lastPulse = -Infinity;
  private lastHit = -Infinity;
  constructor(readonly engine: GameEngine) {}
  get members(): readonly RoomMember[] {
    return this.roster;
  }
  get selfPeerId(): string | null {
    return this.self;
  }
  /** Handle of this connection; other connections with it (a paired browser, the extension) are the same player. */
  get handle(): string | null {
    return this.selfHandle;
  }
  private upsert(member: RoomMember): void {
    const i = this.roster.findIndex((m) => m.peerId === member.peerId);
    if (i >= 0) this.roster[i] = member;
    else this.roster.push(member);
    if (member.peerId === this.self) return;
    if (!this.spirits.has(member.peerId)) {
      this.spirits.add(member.peerId);
      this.engine.peer({ type: 'spiritJoin', peerId: member.peerId, handle: member.handle, color: member.color, style: member.style });
    } else {
      this.engine.peer({ type: 'spiritState', peerId: member.peerId, style: member.style });
    }
  }
  private drop(peerId: string): void {
    this.roster = this.roster.filter((m) => m.peerId !== peerId);
    if (this.spirits.delete(peerId)) this.engine.peer({ type: 'spiritLeave', peerId });
  }
  private membersNotice(): OnlineNotice {
    return { kind: 'members', members: [...this.roster] };
  }
  /** Field and room messages go to engine.peer(...), excluding self. */
  receive(message: ServerMessage): OnlineNotice | null {
    switch (message.t) {
      case 'welcome':
        this.self = message.peerId;
        this.selfHandle = message.handle;
        return { kind: 'welcome', peerId: message.peerId, handle: message.handle, color: message.color };
      case 'room.state': {
        const keep = new Set(message.members.map((m) => m.peerId));
        for (const m of [...this.roster]) if (!keep.has(m.peerId)) this.drop(m.peerId);
        for (const peerId of [...this.spirits]) if (!keep.has(peerId)) this.drop(peerId);
        for (const m of message.members) this.upsert(m);
        return this.membersNotice();
      }
      case 'room.member':
        this.upsert(message.member);
        return this.membersNotice();
      case 'room.left':
        this.drop(message.peerId);
        return this.membersNotice();
      case 'field.state': {
        const member = this.roster.find((m) => m.peerId === message.peerId);
        if (member) Object.assign(member, { working: message.working, style: message.style });
        if (message.peerId !== this.self && this.spirits.has(message.peerId)) {
          this.engine.peer({ type: 'spiritState', peerId: message.peerId, style: message.style });
        }
        return this.membersNotice();
      }
      case 'field.pulse':
        if (message.peerId !== this.self && this.spirits.has(message.peerId)) {
          this.engine.peer({ type: 'spiritPulse', peerId: message.peerId, category: message.category });
        }
        return null;
      case 'room.boss':
        this.bosses.add(message.bossId);
        this.engine.peer({ type: 'roomBoss', bossId: message.bossId, hp: message.hp, maxHp: message.maxHp });
        return null;
      case 'room.bossHp':
        this.engine.peer({ type: 'roomBossHp', bossId: message.bossId, hp: message.hp });
        return null;
      case 'room.bossDown':
        this.bosses.delete(message.bossId);
        this.engine.peer({ type: 'roomBossDown', bossId: message.bossId });
        return null;
      case 'duel.sent':
        return { kind: 'sent', duelId: message.duelId, to: message.to };
      case 'duel.invite':
        return { kind: 'invite', duelId: message.duelId, from: message.from };
      case 'duel.declined':
        return { kind: 'declined', duelId: message.duelId };
      case 'duel.start':
        return { kind: 'duelStart', start: message };
      case 'duel.state':
        return { kind: 'duelState', duelId: message.duelId, snapshot: message.snapshot };
      case 'duel.end':
        return { kind: 'duelEnd', duelId: message.duelId, result: message.result };
      case 'board':
        return { kind: 'board', entries: message.entries, you: message.you };
      case 'error':
        return { kind: 'error', reason: message.reason };
      case 'hello':
      case 'score.ok':
      case 'pong':
        return null;
      default:
        // Account, pairing and scoped-board messages are handled by the apps, not the field.
        return null;
    }
  }
  /**
   * Every local Kiro session counts, including those of this machine's other windows:
   * only the eldest window holds the arena link, so it speaks for all of them.
   * Scoring is separate; presence and pulses carry no Code. Prompts and Stop set the
   * working flag, PostToolUse queues a pulse.
   */
  noteLocalEvent(event: KiroEvent, nowMs: number): void {
    if (event.trigger === 'UserPromptSubmit') this.sessions.set(event.sessionId, nowMs);
    else if (event.trigger === 'Stop') this.sessions.delete(event.sessionId);
    else if (event.trigger === 'PostToolUse') {
      this.sessions.set(event.sessionId, nowMs);
      const category = toolCategory(event.toolName);
      // The test outcome travels as pass or fail only.
      this.pulses.push(event.test ? { category, test: event.test } : { category });
      if (this.pulses.length > MAX_QUEUED_PULSES) this.pulses.shift();
    }
  }
  /** field.state on change, pulses at most 2/s, field.hit every 500 ms. Nothing before welcome. */
  flush(nowMs: number): ClientMessage[] {
    if (this.self === null) return [];
    const out: ClientMessage[] = [];
    for (const [id, seen] of this.sessions) if (nowMs - seen > IDLE_SESSION_MS) this.sessions.delete(id);
    const working = this.sessions.size > 0;
    const style = strikeStyleForModel(this.engine.world.model);
    if (!this.sent || this.sent.working !== working || this.sent.style !== style) {
      this.sent = { working, style };
      out.push({ t: 'field.state', working, style });
    }
    if (this.pulses.length > 0 && nowMs - this.lastPulse >= PULSE_GAP_MS) {
      this.lastPulse = nowMs;
      out.push({ t: 'field.pulse', ...this.pulses.shift()! });
    }
    if (nowMs - this.lastHit >= HIT_EVERY_MS) {
      this.lastHit = nowMs;
      for (const { bossId, damage } of drainRoomHits(this.engine.world)) {
        if (!BOSS_ID_PATTERN.test(bossId) || !this.bosses.has(bossId)) continue;
        out.push({ t: 'field.hit', bossId, damage: Math.min(MAX_HIT, damage) });
      }
    }
    return out;
  }
  /** Disconnect: every remote spirit leaves and room bosses are dropped. */
  reset(): void {
    for (const peerId of this.spirits) this.engine.peer({ type: 'spiritLeave', peerId });
    for (const bossId of this.bosses) this.engine.peer({ type: 'roomBossDown', bossId });
    this.spirits.clear();
    this.bosses.clear();
    this.roster = [];
    this.self = null;
    this.sent = null;
    this.pulses = [];
    this.lastPulse = -Infinity;
    this.lastHit = -Infinity;
    drainRoomHits(this.engine.world);
  }
}
