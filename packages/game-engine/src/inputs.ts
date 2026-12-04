import { strikeStyleForModel, type KiroEvent } from '@kiro-boss/protocol';
import { applyCommand, type PlayerCommand } from './commands.js';
import { applyEvent } from './events.js';
import { applyPeer, type PeerInput } from './peers.js';
import { followsLocalModel } from './sessions.js';
import { restyle } from './show/words.js';
import type { World } from './types.js';

/** Everything that can change a world from outside. Applied at tick boundaries, so a recording replays exactly. */
export type EngineInput =
  | { kind: 'event'; event: KiroEvent }
  | { kind: 'command'; command: PlayerCommand }
  | { kind: 'peer'; input: PeerInput }
  | { kind: 'model'; model: string | null };

function applyModel(world: World, model: string | null): void {
  world.model = model;
  const style = strikeStyleForModel(model);
  for (const hero of world.heroes) if (followsLocalModel(hero)) restyle(world, hero, style);
}

export function applyInput(world: World, input: EngineInput): void {
  if (input.kind === 'event') applyEvent(world, input.event);
  else if (input.kind === 'command') applyCommand(world, input.command);
  else if (input.kind === 'peer') applyPeer(world, input.input);
  else applyModel(world, input.model);
}
