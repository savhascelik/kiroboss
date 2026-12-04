/** A grayscale mask: one byte per pixel, row by row. */
export interface Mask {
  width: number;
  height: number;
  data: Uint8Array;
}
export interface Point {
  x: number;
  y: number;
}
export type Loop = Point[];
/** One filled region: its outline and the holes cut into it. */
export interface ContourShape {
  outer: Loop;
  holes: Loop[];
}
/**
 * Marching-squares segments per cell case (corners tl=8, tr=4, br=2, bl=1). Edges: 0 top,
 * 1 right, 2 bottom, 3 left. The two saddles keep diagonal corners apart, so every crossing
 * point belongs to exactly two segments and the loops never touch.
 */
const SEGMENTS: ReadonlyArray<ReadonlyArray<readonly [number, number]>> = [
  [], [[3, 2]], [[2, 1]], [[3, 1]], [[0, 1]], [[0, 1], [3, 2]], [[0, 2]], [[0, 3]],
  [[0, 3]], [[0, 2]], [[0, 3], [2, 1]], [[0, 1]], [[3, 1]], [[2, 1]], [[3, 2]], [],
];
/**
 * Closed outlines of every region whose pixels are >= threshold, in mask pixel coordinates
 * (pixel centers sit on whole numbers). Pixels outside the mask count as empty.
 */
export function traceContours(mask: Mask, threshold: number): Loop[] {
  const { width, height, data } = mask;
  const value = (x: number, y: number): number => (x >= 0 && y >= 0 && x < width && y < height ? data[y * width + x]! : 0);
  const inside = (x: number, y: number): number => (value(x, y) >= threshold ? 1 : 0);
  // Where the threshold falls between two neighbouring samples, so outlines stay smooth.
  const cross = (a: number, b: number): number => (b === a ? 0.5 : Math.min(1, Math.max(0, (threshold - a) / (b - a))));
  // Crossing points are keyed by doubled integer coordinates, shifted so -1 cells stay positive.
  const span = 2 * width + 4;
  const key = (px: number, py: number): number => (py + 2) * span + (px + 2);
  const links = new Map<number, number[]>();
  const at = new Map<number, Point>();
  const link = (a: number, b: number): void => {
    (links.get(a) ?? links.set(a, []).get(a)!).push(b);
    (links.get(b) ?? links.set(b, []).get(b)!).push(a);
  };
  const place = (k: number, x: number, y: number, horizontal: boolean): number => {
    if (!at.has(k)) {
      const t = horizontal ? cross(value(x, y), value(x + 1, y)) : cross(value(x, y), value(x, y + 1));
      at.set(k, horizontal ? { x: x + t, y } : { x, y: y + t });
    }
    return k;
  };
  for (let y = -1; y < height; y++) {
    for (let x = -1; x < width; x++) {
      const c = inside(x, y) * 8 + inside(x + 1, y) * 4 + inside(x + 1, y + 1) * 2 + inside(x, y + 1);
      const segs = SEGMENTS[c]!;
      if (segs.length === 0) continue;
      const edge = [
        place(key(2 * x + 1, 2 * y), x, y, true),
        place(key(2 * x + 2, 2 * y + 1), x + 1, y, false),
        place(key(2 * x + 1, 2 * y + 2), x, y + 1, true),
        place(key(2 * x, 2 * y + 1), x, y, false),
      ];
      for (const [a, b] of segs) link(edge[a]!, edge[b]!);
    }
  }
  const seen = new Set<number>();
  const loops: Loop[] = [];
  for (const start of links.keys()) {
    if (seen.has(start)) continue;
    const loop: Loop = [];
    let prev = -1;
    let cur = start;
    while (!seen.has(cur)) {
      seen.add(cur);
      loop.push(at.get(cur)!);
      const next = links.get(cur)!;
      const step = next[0] !== prev ? next[0]! : next[1]!;
      prev = cur;
      cur = step;
    }
    if (loop.length >= 3) loops.push(loop);
  }
  return loops;
}
function lineGap(p: Point, a: Point, b: Point): number {
  const dx = b.x - a.x;
  const dy = b.y - a.y;
  const len = Math.hypot(dx, dy);
  if (len < 1e-9) return Math.hypot(p.x - a.x, p.y - a.y);
  return Math.abs(dx * (a.y - p.y) - dy * (a.x - p.x)) / len;
}
/** Ramer-Douglas-Peucker on the open run pts[from..to]; marks the points it keeps. */
function rdp(pts: Loop, from: number, to: number, eps: number, keep: boolean[]): void {
  let worst = -1;
  let gap = eps;
  for (let i = from + 1; i < to; i++) {
    const g = lineGap(pts[i]!, pts[from]!, pts[to]!);
    if (g > gap) {
      gap = g;
      worst = i;
    }
  }
  if (worst < 0) return;
  keep[worst] = true;
  rdp(pts, from, worst, eps, keep);
  rdp(pts, worst, to, eps, keep);
}
/** Drops points closer than `eps` to the outline; corners stay. */
export function simplifyLoop(loop: Loop, eps: number): Loop {
  if (loop.length <= 4) return loop.slice();
  // Split the ring at its first point and the point farthest from it, then simplify each half.
  let far = 0;
  let best = -1;
  for (const [i, p] of loop.entries()) {
    const d = Math.hypot(p.x - loop[0]!.x, p.y - loop[0]!.y);
    if (d > best) {
      best = d;
      far = i;
    }
  }
  const ring = [...loop, loop[0]!];
  const keep = ring.map((_, i) => i === 0 || i === far || i === ring.length - 1);
  rdp(ring, 0, far, eps, keep);
  rdp(ring, far, ring.length - 1, eps, keep);
  const out = ring.filter((_, i) => keep[i] && i < ring.length - 1);
  return out.length >= 3 ? out : loop.slice();
}
/** Shoelace area; positive for loops that turn counter-clockwise in x-right, y-up terms. */
export function signedArea(loop: Loop): number {
  let sum = 0;
  for (let i = 0; i < loop.length; i++) {
    const a = loop[i]!;
    const b = loop[(i + 1) % loop.length]!;
    sum += a.x * b.y - b.x * a.y;
  }
  return sum / 2;
}
export function pointInLoop(p: Point, loop: Loop): boolean {
  let inside = false;
  for (let i = 0, j = loop.length - 1; i < loop.length; j = i++) {
    const a = loop[i]!;
    const b = loop[j]!;
    if (a.y > p.y !== b.y > p.y && p.x < ((b.x - a.x) * (p.y - a.y)) / (b.y - a.y) + a.x) inside = !inside;
  }
  return inside;
}
/**
 * Sorts loops into filled shapes with holes. A loop inside an even number of others is an
 * outline, inside an odd number a hole of the smallest outline around it. Outlines come back
 * with positive signed area, holes with negative.
 */
export function groupShapes(loops: Loop[]): ContourShape[] {
  const areas = loops.map((l) => Math.abs(signedArea(l)));
  const depth = loops.map((l, i) => loops.reduce((n, other, j) => n + (j !== i && pointInLoop(l[0]!, other) ? 1 : 0), 0));
  const oriented = (l: Loop, positive: boolean): Loop => (signedArea(l) > 0 === positive ? l.slice() : l.slice().reverse());
  const shapes: ContourShape[] = [];
  const shapeOf = new Map<number, ContourShape>();
  for (const [i, l] of loops.entries()) {
    if (depth[i]! % 2 !== 0) continue;
    const shape = { outer: oriented(l, true), holes: [] };
    shapes.push(shape);
    shapeOf.set(i, shape);
  }
  for (const [i, l] of loops.entries()) {
    if (depth[i]! % 2 === 0) continue;
    let parent = -1;
    for (const [j, other] of loops.entries()) {
      if (depth[j] !== depth[i]! - 1 || !pointInLoop(l[0]!, other)) continue;
      if (parent < 0 || areas[j]! < areas[parent]!) parent = j;
    }
    if (parent >= 0) shapeOf.get(parent)!.holes.push(oriented(l, false));
  }
  return shapes;
}
