import { describe, expect, it } from 'vitest';
import {
  CATEGORY_TECHNIQUES,
  comboStep,
  duelDamage,
  ghostWeapon,
  strikeStyleForModel,
  styleForWeapon,
  techniqueForCategory,
  TOOL_CATEGORIES,
  WEAPON_EDGE,
  WEAPON_FAMILIES,
  weaponEdge,
  weaponForModel,
  weaponForStyle,
  weaponMatchup,
  STRIKE_STYLES,
  isWeaponFamily,
} from './index.js';

const MODELS: Array<[string | null, string]> = [
  ['claude-opus-4', 'hammer'],
  ['claude-sonnet-4.5', 'crescent'],
  ['claude-haiku-4.5', 'daggers'],
  ['kiro-lite', 'daggers'],
  ['auto', 'lance'],
  ['some-new-model', 'lance'],
  [null, 'lance'],
];

describe('weapon selection by model', () => {
  it('maps every model tier to its weapon family', () => {
    for (const [model, weapon] of MODELS) expect(weaponForModel(model), String(model)).toBe(weapon);
  });

  it('agrees with the strike style the engine already uses', () => {
    for (const [model] of MODELS) expect(weaponForStyle(strikeStyleForModel(model))).toBe(weaponForModel(model));
  });

  it('maps styles and weapons one to one', () => {
    for (const style of STRIKE_STYLES) expect(styleForWeapon(weaponForStyle(style))).toBe(style);
    expect(new Set(STRIKE_STYLES.map(weaponForStyle)).size).toBe(WEAPON_FAMILIES.length);
  });

  it('guards weapon family names', () => {
    for (const weapon of WEAPON_FAMILIES) expect(isWeaponFamily(weapon)).toBe(true);
    for (const bad of ['sword', '', null, 3, 'Hammer']) expect(isWeaponFamily(bad)).toBe(false);
  });
});

describe('technique selection by tool category', () => {
  it('covers every category with the table', () => {
    for (const category of TOOL_CATEGORIES) {
      expect(techniqueForCategory(category)).toBe(CATEGORY_TECHNIQUES[category]);
    }
    expect(techniqueForCategory('write')).toBe('combo');
    expect(techniqueForCategory('read')).toBe('probe');
    expect(techniqueForCategory('shell')).toBe('dashCut');
    expect(techniqueForCategory('web')).toBe('throw');
    expect(techniqueForCategory('mcp')).toBe('spectral');
    expect(techniqueForCategory('workflow')).toBe('pillars');
    expect(techniqueForCategory('other')).toBe('basic');
  });

  it('steps through a three-hit combo', () => {
    expect([1, 2, 3, 4].map(comboStep)).toEqual([0, 1, 2, 0]);
    expect(comboStep(0)).toBe(0);
  });
});

describe('rock-paper-scissors', () => {
  it('reach beats speed, speed beats area, area beats reach', () => {
    expect(weaponMatchup('lance', 'daggers')).toBe(1);
    expect(weaponMatchup('daggers', 'hammer')).toBe(1);
    expect(weaponMatchup('hammer', 'lance')).toBe(1);
    expect(weaponMatchup('daggers', 'lance')).toBe(-1);
  });

  it('keeps the crescent blade neutral', () => {
    for (const other of WEAPON_FAMILIES) {
      expect(weaponMatchup('crescent', other)).toBe(0);
      expect(weaponMatchup(other, 'crescent')).toBe(0);
    }
  });

  it('is antisymmetric over all 16 pairs', () => {
    for (const a of WEAPON_FAMILIES) {
      for (const b of WEAPON_FAMILIES) expect(weaponMatchup(a, b) + weaponMatchup(b, a)).toBe(0);
    }
  });

  it('turns the matchup into a damage edge', () => {
    expect(weaponEdge('lance', 'daggers')).toBe(WEAPON_EDGE.advantage);
    expect(weaponEdge('daggers', 'lance')).toBe(WEAPON_EDGE.disadvantage);
    expect(weaponEdge('hammer', 'hammer')).toBe(1);
    expect(weaponEdge('crescent', 'lance')).toBe(1);
    expect(duelDamage(6, 'lance', 'daggers')).toBe(7.2);
    expect(duelDamage(6, 'daggers', 'lance')).toBe(5.1);
    expect(duelDamage(6, 'crescent', 'hammer')).toBe(6);
  });
});

describe('ghost weapon', () => {
  it('is stable per seed and uses every family', () => {
    expect(ghostWeapon(1234)).toBe(ghostWeapon(1234));
    const seen = new Set<string>();
    for (let seed = 0; seed < 1000; seed++) seen.add(ghostWeapon(seed));
    expect([...seen].sort()).toEqual([...WEAPON_FAMILIES].sort());
  });
});
