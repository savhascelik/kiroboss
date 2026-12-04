import type { ClientMessage, KiroEvent, RoomMember } from '@kiro-boss/protocol';
import { describe, expect, it } from 'vitest';
import { GameEngine } from '../engine.js';
import { IDLE_SESSION_MS, OnlineAdapter } from './adapter.js';
const member = (peerId: string, handle: string, color: RoomMember['color']): RoomMember => ({
  peerId,
  handle,
  color,
  working: false,
  style: 'blade',
  inDuel: false,
});
const ME = member('pself0001', 'me-dev', 'amber');
function joined(): { engine: GameEngine; adapter: OnlineAdapter } {
  const engine = new GameEngine(1);
  const adapter = new OnlineAdapter(engine);
  adapter.receive({ t: 'welcome', peerId: ME.peerId, handle: ME.handle, color: ME.color });
  adapter.receive({ t: 'room.state', room: 'field-1', members: [ME, member('pmira0001', 'mira', 'emerald'), member('psol00001', 'sol', 'crimson')] });
  engine.runFor(0.1);
  return { engine, adapter };
}
const tool = (toolName: string): KiroEvent => ({ v: 1, at: 1, trigger: 'PostToolUse', sessionId: 's1', toolName });
const kinds = (out: ClientMessage[], t: ClientMessage['t']) => out.filter((m) => m.t === t);
describe('OnlineAdapter', () => {
  it('turns room.state into spirits for other members only', () => {
    const { engine, adapter } = joined();
    expect(adapter.selfPeerId).toBe(ME.peerId);
    expect(adapter.members).toHaveLength(3);
    const peers = engine.world.heroes.map((h) => h.peerId).sort();
    expect(peers).toEqual(['pmira0001', 'psol00001']);
    expect(engine.world.heroes.find((h) => h.peerId === 'pmira0001')).toMatchObject({ spirit: 'emerald', label: '@mira' });
    adapter.receive({ t: 'room.state', room: 'field-1', members: [ME, member('pmira0001', 'mira', 'emerald')] });
    engine.runFor(3);
    expect(engine.world.heroes.map((h) => h.peerId)).toEqual(['pmira0001']);
  });
  it('sends nothing before welcome', () => {
    const adapter = new OnlineAdapter(new GameEngine(1));
    adapter.noteLocalEvent(tool('read_file'), 0);
    expect(adapter.flush(0)).toEqual([]);
  });
  it('sends field.state only on change', () => {
    const { adapter } = joined();
    expect(kinds(adapter.flush(0), 'field.state')).toEqual([{ t: 'field.state', working: false, style: 'lance' }]);
    expect(kinds(adapter.flush(100), 'field.state')).toHaveLength(0);
    adapter.noteLocalEvent({ v: 1, at: 1, trigger: 'UserPromptSubmit', sessionId: 's1', prompt: 'x' }, 150);
    expect(kinds(adapter.flush(200), 'field.state')).toEqual([{ t: 'field.state', working: true, style: 'lance' }]);
    adapter.noteLocalEvent({ v: 1, at: 2, trigger: 'Stop', sessionId: 's1' }, 250);
    expect(kinds(adapter.flush(300), 'field.state')).toEqual([{ t: 'field.state', working: false, style: 'lance' }]);
  });
  it('rate-limits pulses to 2 per second', () => {
    const { adapter } = joined();
    for (let i = 0; i < 6; i++) adapter.noteLocalEvent(tool('fs_write'), 0);
    let pulses: ClientMessage[] = [];
    for (let now = 0; now < 1000; now += 50) pulses = pulses.concat(kinds(adapter.flush(now), 'field.pulse'));
    expect(pulses).toHaveLength(2);
    expect(pulses[0]).toEqual({ t: 'field.pulse', category: 'write' });
  });
  it('speaks for the other local windows: their sessions make this link working', () => {
    const { adapter } = joined();
    adapter.flush(0);
    adapter.noteLocalEvent({ ...tool('read_file'), sessionId: 'win2', scored: false, origin: 'other' }, 100);
    const out = adapter.flush(600);
    expect(kinds(out, 'field.state')).toEqual([{ t: 'field.state', working: true, style: 'lance' }]);
    expect(kinds(out, 'field.pulse')).toEqual([{ t: 'field.pulse', category: 'read' }]);
  });
  it('stops counting a session that went quiet without a Stop', () => {
    const { adapter } = joined();
    adapter.noteLocalEvent({ v: 1, at: 1, trigger: 'UserPromptSubmit', sessionId: 'crew', prompt: 'x' }, 0);
    expect(kinds(adapter.flush(10), 'field.state')).toEqual([{ t: 'field.state', working: true, style: 'lance' }]);
    expect(kinds(adapter.flush(IDLE_SESSION_MS + 20), 'field.state')).toEqual([{ t: 'field.state', working: false, style: 'lance' }]);
  });
  it('forwards remote pulses and field.state into the engine, never its own', () => {
    const { engine, adapter } = joined();
    engine.push({ v: 1, at: 1, trigger: 'UserPromptSubmit', sessionId: 'local', prompt: 'x' });
    adapter.receive({ t: 'field.pulse', peerId: 'pmira0001', category: 'read' });
    adapter.receive({ t: 'field.pulse', peerId: ME.peerId, category: 'read' });
    adapter.receive({ t: 'field.state', peerId: 'pmira0001', working: true, style: 'nova' });
    engine.runFor(0.1);
    expect(engine.world.foes.filter((f) => f.pulsePeer === 'pmira0001')).toHaveLength(1);
    expect(engine.world.foes.some((f) => f.pulsePeer === ME.peerId)).toBe(false);
    expect(engine.world.heroes.find((h) => h.peerId === 'pmira0001')?.style).toBe('nova');
    expect(adapter.members.find((m) => m.peerId === 'pmira0001')?.working).toBe(true);
  });
  it('emits field.hit from collected room-boss damage every 500 ms', () => {
    const { engine, adapter } = joined();
    adapter.receive({ t: 'room.boss', bossId: 'broom0001', hp: 90, maxHp: 90 });
    engine.runFor(0.1);
    adapter.flush(0);
    engine.world.roomHits['broom0001'] = 57;
    expect(kinds(adapter.flush(200), 'field.hit')).toHaveLength(0);
    expect(kinds(adapter.flush(500), 'field.hit')).toEqual([{ t: 'field.hit', bossId: 'broom0001', damage: 40 }]);
    expect(engine.world.roomHits).toEqual({});
  });
  it('maps duel and board messages to notices', () => {
    const { adapter } = joined();
    expect(adapter.receive({ t: 'duel.invite', duelId: 'dinv00001', from: member('pmira0001', 'mira', 'emerald') })?.kind).toBe('invite');
    const start = { t: 'duel.start' as const, duelId: 'dinv00001', seed: 4, you: 0 as const, opponent: { kind: 'ghost' as const, handle: 'duel-champion-ghost' as const, color: 'violet' as const } };
    expect(adapter.receive(start)).toEqual({ kind: 'duelStart', start });
    expect(adapter.receive({ t: 'board', entries: [], you: null })).toEqual({ kind: 'board', entries: [], you: null });
    expect(adapter.receive({ t: 'pong' })).toBeNull();
  });
  it('reset removes every remote spirit and room boss', () => {
    const { engine, adapter } = joined();
    adapter.receive({ t: 'room.boss', bossId: 'broom0002', hp: 60, maxHp: 60 });
    engine.runFor(0.1);
    adapter.reset();
    engine.runFor(4);
    expect(engine.world.heroes.filter((h) => h.peerId !== null)).toHaveLength(0);
    expect(engine.world.foes.some((f) => f.roomBossId !== null && f.phase !== 'dying')).toBe(false);
    expect(adapter.selfPeerId).toBeNull();
    expect(adapter.members).toHaveLength(0);
    expect(adapter.flush(10_000)).toEqual([]);
  });
});
