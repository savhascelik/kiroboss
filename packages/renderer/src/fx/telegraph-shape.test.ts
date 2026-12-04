import type { FoeAttack } from '@kiro-boss/game-engine';
import { describe, expect, it } from 'vitest';
import { telegraphFill, telegraphRemaining, telegraphTransform } from './telegraph-shape.js';

function attack(fields: Partial<FoeAttack>): FoeAttack {
  return {
    kind: 'slam', shape: 'circle', t: 0, duration: 1, x: 2, z: 3, facing: 0.7,
    radius: 4, length: 0, halfWidth: 0, halfAngle: 0, points: [], ...fields,
  };
}

describe('telegraphTransform', () => {
  it('places a circle at its center with its radius', () => {
    const [part, ...rest] = telegraphTransform(attack({}));
    expect(rest).toHaveLength(0);
    expect(part).toMatchObject({ mesh: 'disc', x: 2, z: 3, scaleX: 4, scaleZ: 4 });
    expect(part!.thetaLength).toBeCloseTo(Math.PI * 2);
  });
  it('turns a cone to its facing and opens it to twice the half angle', () => {
    const [part] = telegraphTransform(attack({ kind: 'sweep', shape: 'cone', radius: 5.5, halfAngle: 0.9, facing: -1.2 }));
    expect(part).toMatchObject({ mesh: 'cone', x: 2, z: 3, scaleX: 5.5 });
    expect(part!.yaw).toBe(-1.2);
    expect(part!.thetaLength).toBeCloseTo(1.8);
  });
  it('centers a line at half its length along the facing', () => {
    const facing = Math.PI / 2;
    const [part] = telegraphTransform(attack({ kind: 'roll', shape: 'line', length: 10, halfWidth: 1.4, facing, x: 0, z: 0 }));
    expect(part!.mesh).toBe('line');
    expect(part!.x).toBeCloseTo(5);
    expect(part!.z).toBeCloseTo(0);
    expect(part!.yaw).toBe(facing);
    expect(part!.scaleX).toBeCloseTo(2.8);
    expect(part!.scaleZ).toBe(10);
  });
  it('draws one disc per volley point', () => {
    const points = [{ x: 1, z: 1 }, { x: -1, z: 2 }, { x: 0, z: -3 }];
    const parts = telegraphTransform(attack({ kind: 'volley', shape: 'volley', radius: 0.9, points }));
    expect(parts.map((p) => [p.x, p.z])).toEqual(points.map((p) => [p.x, p.z]));
    expect(parts.every((p) => p.mesh === 'disc' && p.scaleX === 0.9)).toBe(true);
  });
});

describe('telegraphFill', () => {
  it('is the wind-up share, clamped to 0..1', () => {
    expect(telegraphFill(attack({ t: 0.25, duration: 1 }))).toBeCloseTo(0.25);
    expect(telegraphFill(attack({ t: -0.5 }))).toBe(0);
    expect(telegraphFill(attack({ t: 3 }))).toBe(1);
    expect(telegraphFill(attack({ t: 0, duration: 0 }))).toBe(1);
    expect(telegraphRemaining(attack({ t: 0.9, duration: 1.1 }))).toBeCloseTo(0.2);
  });
});
