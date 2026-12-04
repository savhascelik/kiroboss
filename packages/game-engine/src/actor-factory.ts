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

/** Foe fields every spawn sets; the combat fields start empty unless given. */
export type FoeFields = Omit<Foe, 'attack' | 'attacks' | 'stolen' | 'essence'> &
  Partial<Pick<Foe, 'attack' | 'attacks' | 'stolen' | 'essence'>>;

export function makeFoe(fields: FoeFields): Foe {
  return { attack: null, attacks: 0, stolen: 0, essence: 0, ...fields };
}
