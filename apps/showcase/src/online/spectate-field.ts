import { GameEngine, type World } from '@kiro-boss/game-engine';
import type { KiroEvent, OnlineColor, PlayerState, ToolCategory, WatchPulse, WatchServerMessage } from '@kiro-boss/protocol';

type PlayerPacket = Extract<WatchServerMessage, { t: 'watch.player' }>;
/** A tool name per category, only so the local engine files each pulse under the same category. */
const CATEGORY_TOOL: Readonly<Record<ToolCategory, string>> = {
  write: 'fs_write',
  read: 'read_file',
  shell: 'execute_pwsh',
  web: 'web_fetch',
  mcp: 'mcp_tool',
  workflow: 'send_message',
  other: 'tool',
};
const WATCH_PEER = 'pwatchspirit';
/** The local session the spectated spirit plays. Peer spirits use the `peer:` session prefix. */
const SESSION = `peer:${WATCH_PEER}`;
/** Pulses of one packet are spread over this many seconds (the packet period). */
const SPREAD = 0.5;

/**
 * A spectated player's field, rebuilt in this browser from their seed and the
 * relayed pulses alone (category and test outcome). The same seed and pulses
 * always grow the same field. Nothing here is worth Code: every event is unscored.
 */
export class SpectatorField {
  readonly engine: GameEngine;
  readonly handle: string;
  readonly seed: number;
  color: OnlineColor;
  state: PlayerState;
  rank: number | null;
  /** Pulses seen since the view opened. */
  pulses = 0;
  lastTest: 'pass' | 'fail' | null = null;
  private queue: Array<{ at: number; pulse: WatchPulse }> = [];
  private clock = 0;
  private working = false;
  constructor(first: PlayerPacket) {
    this.handle = first.handle;
    this.seed = first.seed;
    this.color = first.color;
    this.state = first.state;
    this.rank = first.rank;
    this.engine = new GameEngine(first.seed >>> 0);
    // The first event creates the field's hero; spiritJoin then gives it the player's color and @handle.
    this.engine.push(this.event('UserPromptSubmit'));
    this.engine.peer({ type: 'spiritJoin', peerId: WATCH_PEER, handle: first.handle, color: first.color, style: 'lance' });
    this.working = true;
    this.engine.runFor(0.5);
    this.setState(first.state);
    this.take(first);
  }
  get world(): World {
    return this.engine.world;
  }
  /** Applies a later packet for the same player. */
  apply(packet: PlayerPacket): void {
    if (packet.handle !== this.handle) return;
    this.color = packet.color;
    this.rank = packet.rank;
    this.setState(packet.state);
    this.take(packet);
  }
  update(dt: number): void {
    this.clock += dt;
    while (this.queue.length > 0 && this.queue[0]!.at <= this.clock) this.play(this.queue.shift()!.pulse);
    this.engine.advance(dt);
  }
  private take(packet: PlayerPacket): void {
    const n = packet.events.length;
    packet.events.forEach((pulse, i) => this.queue.push({ at: this.clock + (SPREAD * i) / Math.max(1, n), pulse }));
  }
  private play(pulse: WatchPulse): void {
    this.pulses += 1;
    if (pulse.test) this.lastTest = pulse.test;
    if (!this.working) this.setWorking(true);
    const extra: Partial<KiroEvent> = { toolName: CATEGORY_TOOL[pulse.category] };
    if (pulse.test) extra.test = pulse.test;
    this.engine.push(this.event('PostToolUse', extra));
  }
  private setState(state: PlayerState): void {
    this.state = state;
    this.setWorking(state === 'working');
  }
  private setWorking(on: boolean): void {
    if (on === this.working) return;
    this.working = on;
    this.engine.push(this.event(on ? 'UserPromptSubmit' : 'Stop'));
  }
  private event(trigger: KiroEvent['trigger'], extra: Partial<KiroEvent> = {}): KiroEvent {
    // `at` only orders events locally; it is the field's own clock, not the player's.
    return { v: 1, at: Math.round(this.clock * 1000), trigger, sessionId: SESSION, scored: false, ...extra };
  }
}
