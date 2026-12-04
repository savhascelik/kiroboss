import { ONLINE_COLORS, ROOM_CAPACITY, type OnlineColor, type ServerMessage, type StrikeStyle, type ToolCategory } from '@kiro-boss/protocol';
import { memberOf, type Peer } from './peer.js';
import { RoomBossState } from './room-boss.js';
interface Room {
  readonly id: string;
  readonly members: Map<string, Peer>;
  readonly boss: RoomBossState;
}
/**
 * Shared online field rooms. Peers are placed in the first room with a free
 * seat (`field-1`, `field-2`, ...), at most ROOM_CAPACITY each, with a color
 * that is unique inside the room.
 */
export class RoomHub {
  private readonly rooms = new Map<string, Room>();
  constructor(
    private readonly bossSeconds?: number,
    /** Called with the members who helped cut a room boss. */
    private readonly onBossDown: (cutters: Peer[]) => void = () => {},
  ) {}
  private room(peer: Peer): Room | null {
    return peer.roomId ? (this.rooms.get(peer.roomId) ?? null) : null;
  }
  private create(id: string): Room {
    const members = new Map<string, Peer>();
    const room: Room = {
      id,
      members,
      boss: new RoomBossState(
        {
          id,
          memberIds: () => [...members.keys()],
          broadcast: (m) => {
            this.send(room, m);
            if (m.t === 'room.bossDown') this.onBossDown(m.by.flatMap((peerId) => members.get(peerId) ?? []));
          },
        },
        this.bossSeconds,
      ),
    };
    this.rooms.set(id, room);
    return room;
  }
  private firstFree(): Room {
    for (let n = 1; ; n++) {
      const id = `field-${n}`;
      const room = this.rooms.get(id) ?? this.create(id);
      if (room.members.size < ROOM_CAPACITY) return room;
    }
  }
  private send(room: Room, message: ServerMessage, except?: Peer): void {
    for (const member of room.members.values()) if (member !== except) member.send(message);
  }
  private pickColor(room: Room, wanted: OnlineColor): OnlineColor {
    const used = new Set([...room.members.values()].map((m) => m.color));
    if (!used.has(wanted)) return wanted;
    return ONLINE_COLORS.find((c) => !used.has(c)) ?? wanted;
  }
  /**
   * Seats `peer`, or re-sends the room state when it is already seated.
   * A `solo` peer (a hidden handle) gets a private room of its own, so no
   * room-mate ever sees its handle or color.
   */
  join(peer: Peer, solo = false): void {
    const current = this.room(peer);
    if (current) {
      peer.send({ t: 'room.state', room: current.id, members: [...current.members.values()].map(memberOf) });
      return;
    }
    const room = solo ? this.create(`solo-${peer.id}`) : this.firstFree();
    peer.color = this.pickColor(room, peer.color);
    peer.roomId = room.id;
    room.members.set(peer.id, peer);
    peer.send({ t: 'room.state', room: room.id, members: [...room.members.values()].map(memberOf) });
    this.send(room, { t: 'room.member', member: memberOf(peer) }, peer);
    const boss = room.boss.announce();
    if (boss) peer.send(boss);
  }
  /** Moves a seated peer between a shared and a private room when its visibility changed. */
  reseat(peer: Peer, solo: boolean): void {
    const room = this.room(peer);
    if (!room || room.id.startsWith('solo-') === solo) return;
    this.leave(peer);
    this.join(peer, solo);
  }
  leave(peer: Peer): void {
    const room = this.room(peer);
    peer.roomId = null;
    if (!room) return;
    room.members.delete(peer.id);
    this.send(room, { t: 'room.left', peerId: peer.id });
    if (room.members.size === 0) {
      room.boss.dispose();
      this.rooms.delete(room.id);
    }
  }
  /** Tells the whole room (including the peer) that a member changed, e.g. entered or left a duel. */
  changed(peer: Peer): void {
    const room = this.room(peer);
    if (room) this.send(room, { t: 'room.member', member: memberOf(peer) });
  }
  /** Returns false when the peer is not seated. */
  state(peer: Peer, working: boolean, style: StrikeStyle): boolean {
    const room = this.room(peer);
    if (!room) return false;
    peer.working = working;
    peer.style = style;
    this.send(room, { t: 'field.state', peerId: peer.id, working, style }, peer);
    return true;
  }
  pulse(peer: Peer, category: ToolCategory): boolean {
    const room = this.room(peer);
    if (!room) return false;
    this.send(room, { t: 'field.pulse', peerId: peer.id, category }, peer);
    room.boss.pulse();
    return true;
  }
  hit(peer: Peer, bossId: string, damage: number): boolean {
    const room = this.room(peer);
    if (!room) return false;
    room.boss.hit(peer.id, bossId, damage);
    return true;
  }
  /** The seated peer with `peerId` in the same room as `peer`, if any. */
  neighbour(peer: Peer, peerId: string): Peer | null {
    const room = this.room(peer);
    return room?.members.get(peerId) ?? null;
  }
  roomOf(peer: Peer): string | null {
    return this.room(peer)?.id ?? null;
  }
  close(): void {
    for (const room of this.rooms.values()) room.boss.dispose();
    this.rooms.clear();
  }
}
