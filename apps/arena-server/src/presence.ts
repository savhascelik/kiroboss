import type { OnlineColor, PlayerState } from '@kiro-boss/protocol';
import { newSeed, type Peer } from './peer.js';

interface Online {
  peers: Set<Peer>;
  /** Spectator field seed, fixed while the handle stays online. */
  seed: number;
}

/**
 * Authenticated sockets grouped by handle. One handle may have several
 * sockets (the extension and a paired browser); the public state merges them:
 * in a duel beats working beats resting.
 */
export class Presence {
  private readonly online = new Map<string, Online>();

  add(peer: Peer): void {
    if (!peer.handle) return;
    let entry = this.online.get(peer.handle);
    if (!entry) {
      entry = { peers: new Set(), seed: newSeed() };
      this.online.set(peer.handle, entry);
    }
    entry.peers.add(peer);
  }

  remove(peer: Peer): void {
    if (!peer.handle) return;
    const entry = this.online.get(peer.handle);
    if (!entry) return;
    entry.peers.delete(peer);
    if (entry.peers.size === 0) this.online.delete(peer.handle);
  }

  handles(): string[] {
    return [...this.online.keys()];
  }

  peers(handle: string): Peer[] {
    return [...(this.online.get(handle)?.peers ?? [])];
  }

  seed(handle: string): number | null {
    return this.online.get(handle)?.seed ?? null;
  }

  state(handle: string): PlayerState | null {
    const peers = this.peers(handle);
    if (peers.length === 0) return null;
    if (peers.some((p) => p.duelId !== null)) return 'duel';
    return peers.some((p) => p.working) ? 'working' : 'resting';
  }

  duelOf(handle: string): string | null {
    return this.peers(handle).find((p) => p.duelId !== null)?.duelId ?? null;
  }

  /** The color of the newest socket. */
  color(handle: string): OnlineColor | null {
    const peers = this.peers(handle);
    return peers.length > 0 ? peers[peers.length - 1]!.color : null;
  }
}
