import { describe, expect, it } from 'vitest';
import { groupShapes, signedArea, simplifyLoop, traceContours, type Mask } from './contour.js';
function mask(width: number, height: number, fill: (x: number, y: number) => boolean): Mask {
  const data = new Uint8Array(width * height);
  for (let y = 0; y < height; y++) for (let x = 0; x < width; x++) data[y * width + x] = fill(x, y) ? 255 : 0;
  return { width, height, data };
}
describe('traceContours', () => {
  it('outlines a filled rectangle with one loop of about its area', () => {
    const m = mask(40, 30, (x, y) => x >= 5 && x < 25 && y >= 4 && y < 16);
    const loops = traceContours(m, 128);
    expect(loops).toHaveLength(1);
    const shapes = groupShapes(loops);
    expect(shapes).toHaveLength(1);
    expect(Math.abs(signedArea(shapes[0]!.outer) - 20 * 12)).toBeLessThan(20 * 12 * 0.05);
  });
  it('finds one outline and one hole in a ring', () => {
    const m = mask(40, 40, (x, y) => {
      const d = Math.hypot(x - 20, y - 20);
      return d <= 14 && d >= 7;
    });
    const shapes = groupShapes(traceContours(m, 128));
    expect(shapes).toHaveLength(1);
    expect(shapes[0]!.holes).toHaveLength(1);
    expect(signedArea(shapes[0]!.outer)).toBeGreaterThan(0);
    expect(signedArea(shapes[0]!.holes[0]!)).toBeLessThan(0);
  });
  it('keeps two separate blobs as two shapes', () => {
    const m = mask(40, 20, (x, y) => y >= 4 && y < 14 && ((x >= 2 && x < 12) || (x >= 20 && x < 34)));
    const shapes = groupShapes(traceContours(m, 128));
    expect(shapes).toHaveLength(2);
    expect(shapes.every((s) => s.holes.length === 0)).toBe(true);
  });
  it('returns nothing for an empty mask', () => {
    expect(traceContours(mask(16, 16, () => false), 128)).toEqual([]);
    expect(groupShapes([])).toEqual([]);
  });
});
describe('simplifyLoop', () => {
  it('drops the straight runs and keeps the corners', () => {
    const m = mask(40, 30, (x, y) => x >= 5 && x < 25 && y >= 4 && y < 16);
    const [loop] = traceContours(m, 128);
    const simple = simplifyLoop(loop!, 0.6);
    expect(simple.length).toBeLessThan(loop!.length / 4);
    // The rectangle's corners (edges half a pixel outside the filled centers) are all still there.
    for (const [cx, cy] of [[4.5, 3.5], [24.5, 3.5], [24.5, 15.5], [4.5, 15.5]] as const) {
      const near = Math.min(...simple.map((p) => Math.hypot(p.x - cx, p.y - cy)));
      expect(near).toBeLessThan(1);
    }
  });
});
