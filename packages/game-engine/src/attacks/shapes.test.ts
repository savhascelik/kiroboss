import { describe, expect, it } from 'vitest';
import type { FoeAttack, Vec2 } from '../types.js';
import { escapeDirection, insideAttack } from './shapes.js';

function attack(fields: Partial<FoeAttack> & Pick<FoeAttack, 'shape'>): FoeAttack {
  return {
    kind: 'slam',
    t: 0,
    duration: 1,
    x: 0,
    z: 0,
    facing: 0,
    radius: 0,
    length: 0,
    halfWidth: 0,
    halfAngle: 0,
    points: [],
    ...fields,
  };
}

const circle = attack({ shape: 'circle', radius: 4 });
const cone = attack({ shape: 'cone', kind: 'sweep', radius: 5.5, halfAngle: 0.9 });
const line = attack({ shape: 'line', kind: 'roll', length: 10, halfWidth: 1.4, facing: Math.PI / 2 });
const volley = attack({ shape: 'volley', kind: 'volley', radius: 0.9, points: [{ x: 0, z: 0 }, { x: 2, z: 0 }, { x: 0, z: 2 }] });

/** Steps `p` out along the escape direction by `d`. */
function escape(a: FoeAttack, p: Vec2, d: number): Vec2 {
  const dir = escapeDirection(a, p);
  expect(Math.hypot(dir.x, dir.z)).toBeCloseTo(1, 6);
  return { x: p.x + dir.x * d, z: p.z + dir.z * d };
}

describe('attack shapes', () => {
  it('circle: inside within the radius, grown by the margin', () => {
    expect(insideAttack(circle, { x: 3.9, z: 0 })).toBe(true);
    expect(insideAttack(circle, { x: 4.3, z: 0 })).toBe(false);
    expect(insideAttack(circle, { x: 4.3, z: 0 }, 0.4)).toBe(true);
  });

  it('cone: inside within radius and half angle of the facing', () => {
    expect(insideAttack(cone, { x: 0, z: 4 })).toBe(true);
    expect(insideAttack(cone, { x: Math.sin(0.8) * 4, z: Math.cos(0.8) * 4 })).toBe(true);
    expect(insideAttack(cone, { x: Math.sin(1.1) * 4, z: Math.cos(1.1) * 4 })).toBe(false);
    expect(insideAttack(cone, { x: 0, z: 5.8 })).toBe(false);
    expect(insideAttack(cone, { x: 0, z: -2 })).toBe(false);
  });

  it('line: inside along the facing within its length and half width', () => {
    expect(insideAttack(line, { x: 5, z: 1.3 })).toBe(true);
    expect(insideAttack(line, { x: 5, z: 1.6 })).toBe(false);
    expect(insideAttack(line, { x: -0.5, z: 0 })).toBe(false);
    expect(insideAttack(line, { x: 10.5, z: 0 })).toBe(false);
    expect(insideAttack(line, { x: 9.9, z: -1 })).toBe(true);
  });

  it('volley: inside any impact circle', () => {
    expect(insideAttack(volley, { x: 2.5, z: 0 })).toBe(true);
    expect(insideAttack(volley, { x: 0.2, z: 1.6 })).toBe(true);
    expect(insideAttack(volley, { x: 2, z: 2 })).toBe(false);
  });

  it('escape directions leave each shape', () => {
    const cases: Array<[FoeAttack, Vec2, number]> = [
      [circle, { x: 1, z: 2 }, 4],
      [circle, { x: 0, z: 0 }, 4.5],
      [cone, { x: 0.5, z: 3.8 }, 3.6],
      [cone, { x: -0.3, z: 5 }, 3.6],
      [cone, { x: 2.5, z: 2.5 }, 3.6],
      [line, { x: 4, z: 0.4 }, 2],
      [line, { x: 7, z: -0.2 }, 2],
      [volley, { x: 2.3, z: 0.2 }, 1.5],
    ];
    for (const [a, p, d] of cases) {
      expect(insideAttack(a, p)).toBe(true);
      expect(insideAttack(a, escape(a, p, d))).toBe(false);
    }
  });

  it('escapes a circle radially and a line sideways', () => {
    const radial = escapeDirection(circle, { x: 0, z: 2 });
    expect(radial.z).toBeCloseTo(1, 6);
    const side = escapeDirection(line, { x: 3, z: 0.5 });
    expect(side.x).toBeCloseTo(0, 6);
    expect(side.z).toBeCloseTo(1, 6);
  });
});
