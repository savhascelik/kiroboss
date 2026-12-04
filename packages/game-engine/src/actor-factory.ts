import type { Foe, HeroCombat } from './types.js';

/** Fresh combat state of a hero: no dodge, no daze, a full combo ahead. */
export function newHeroCombat(): HeroCombat {
  return {
    dodgeT: 0,
    dodgeCd: 0,
    dirX: 0,
    dirZ: 0,
    daze: 0,
    comboLeft: 0,
    disengageT: 0,
    orbitSide: 1,
    perfect: false,
  };
}

type Defaulted = 'attack' | 'attacks' | 'stolen' | 'essence' | 'source' | 'ownerId';

/** Foe fields every spawn sets; the combat and field fields start empty unless given. */
export type FoeFields = Omit<Foe, Defaulted> & Partial<Pick<Foe, Defaulted>>;

export function makeFoe(fields: FoeFields): Foe {
  return { attack: null, attacks: 0, stolen: 0, essence: 0, source: 'event', ownerId: 0, ...fields };
}
