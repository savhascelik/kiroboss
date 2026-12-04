// Draws the store icon from one list of primitives: writes media/icon.svg and rasterizes the same list to
// media/icon.png (128x128 RGBA, 4x4 supersampling, PNG chunks encoded with node:zlib). No image inputs.
import { mkdirSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { crc32, deflateSync } from 'node:zlib';

const SIZE = 128;
const SAMPLES = 4;
const media = fileURLToPath(new URL('../apps/extension/media/', import.meta.url));

const radial = (cx, cy, r, stops) => ({ cx, cy, r, stops: stops.map(([t, color, a = 1]) => [t, color, a]) });
const ellipse = (cx, cy, rx, ry, fill, { rot = 0, opacity = 1 } = {}) => ({ kind: 'ellipse', cx, cy, rx, ry, rot, fill, opacity });
const poly = (points, fill, { opacity = 1 } = {}) => ({ kind: 'poly', points, fill, opacity });

function arc(cx, cy, r, from, to, steps) {
  const points = [];
  for (let i = 0; i <= steps; i++) {
    const a = from + ((to - from) * i) / steps;
    points.push([cx + r * Math.cos(a), cy + r * Math.sin(a)]);
  }
  return points;
}

/** Spirit silhouette: round head, straight sides, three soft tails, leaning forward as it dashes. */
function spirit(cx, cy, w, bottom, lean) {
  const points = [...arc(cx, cy, w, Math.PI, Math.PI * 2, 24)];
  points.push([cx + w * 1.04, bottom - 6]);
  const tails = 36;
  for (let i = 0; i <= tails; i++) {
    const t = i / tails;
    const x = cx + w * 1.04 - t * w * 2.08;
    points.push([x, bottom - 6 + 6 * Math.abs(Math.sin(t * Math.PI * 3))]);
  }
  return points.map(([x, y]) => [x - (y - cy) * lean, y]);
}

/** Frost blade: a narrow lance from the hilt to the tip. */
function blade(bx, by, tx, ty, width) {
  const len = Math.hypot(tx - bx, ty - by);
  const nx = (-(ty - by) / len) * width;
  const ny = ((tx - bx) / len) * width;
  return [[bx + nx, by + ny], [tx, ty], [bx - nx, by - ny], [bx - (tx - bx) * 0.05, by - (ty - by) * 0.05]];
}

const GROUND_Y = 96;
const side = Math.asin((GROUND_Y - 64) / 60);
const groundTop = [];
for (let i = 0; i <= 24; i++) {
  const t = i / 24;
  const x0 = 64 - 60 * Math.cos(side);
  groundTop.push([x0 + t * 120 * Math.cos(side), GROUND_Y - 3 * Math.sin(Math.PI * t)]);
}
const ground = [...groundTop, ...arc(64, 64, 60, side, Math.PI - side, 24)];

const SHAPES = [
  ellipse(64, 64, 60, 60, radial(64, 38, 74, [[0, '#2c2150'], [0.55, '#171127'], [1, '#0b0812']])),
  ellipse(86, 86, 44, 38, radial(86, 86, 44, [[0, '#ffb347', 0.8], [0.45, '#ff8a1f', 0.3], [1, '#ff7a00', 0]])),
  ellipse(28, 93, 5, 4, '#7a3510'),
  ellipse(112, 92, 4, 3.2, '#6a2e0e'),
  poly([[84.5, 69], [88, 69], [90.5, 62], [87.5, 61]], '#5b4a2a'),
  ellipse(86, 86, 24, 19, '#b9500f'),
  ellipse(73, 87, 11, 17, '#dc6419'),
  ellipse(99, 87, 11, 17, '#dc6419'),
  ellipse(86, 86, 12.5, 19, radial(86, 80, 21, [[0, '#ffb24c'], [1, '#e86c1c']])),
  ellipse(86, 84, 18, 13, radial(86, 84, 18, [[0, '#ffd27a', 0.55], [1, '#ffb347', 0]])),
  poly([[74, 80], [81.5, 80], [78, 73.5]], '#ffe27a'),
  poly([[90.5, 80], [98, 80], [94, 73.5]], '#ffe27a'),
  poly([[73, 84], [99, 84], [96.5, 90], [92.5, 87.6], [89.5, 91], [86, 87.6], [82.5, 91], [79.5, 87.6], [75.5, 90]], '#fff0b0'),
  poly(ground, radial(86, 90, 64, [[0, '#3c2618'], [0.5, '#23160f'], [1, '#110b09']])),
  ellipse(86, 96.5, 28, 3.2, radial(86, 96.5, 28, [[0, '#ff9a3c', 0.45], [1, '#ff9a3c', 0]])),
  ellipse(46, 97, 15, 2.6, '#05030a', { opacity: 0.55 }),
  ellipse(44, 62, 32, 38, radial(44, 60, 36, [[0, '#bfeaff', 0.32], [1, '#9fd8ff', 0]])),
  ellipse(21, 66, 12, 1.5, '#bfeaff', { opacity: 0.5 }),
  ellipse(19, 76, 9, 1.2, '#bfeaff', { opacity: 0.35 }),
  ellipse(23, 55, 8, 1.1, '#bfeaff', { opacity: 0.3 }),
  ellipse(73, 46, 8, 22, '#bfeaff', { rot: 0.56, opacity: 0.16 }),
  poly(blade(60, 69, 85, 27, 2.1), '#bfeaff'),
  poly(blade(61, 67, 84, 29, 0.8), '#f4fcff'),
  ellipse(60, 69, 4, 1.6, '#9d80ff', { rot: 0.54 }),
  poly(spirit(44, 46, 18.6, 89.6, 0.16), '#9d80ff'),
  poly(spirit(44, 46, 17, 88, 0.16), radial(39, 38, 36, [[0, '#ffffff'], [0.55, '#f3f0ff'], [1, '#c6b8f4']])),
  ellipse(37, 39, 5, 8, '#ffffff', { rot: -0.45, opacity: 0.75 }),
  ellipse(40.6, 50, 2.6, 4, '#1a1230'),
  ellipse(51.6, 50, 2.6, 4, '#1a1230'),
  ellipse(88, 26, 1.4, 1.4, '#e6f7ff'),
  ellipse(94, 36, 1, 1, '#e6f7ff', { opacity: 0.8 }),
  ellipse(79, 22, 0.9, 0.9, '#e6f7ff', { opacity: 0.7 }),
];

function hex(color) {
  const n = Number.parseInt(color.slice(1), 16);
  return [(n >> 16) / 255, ((n >> 8) & 255) / 255, (n & 255) / 255];
}

function paintAt(fill, x, y) {
  if (typeof fill === 'string') return [...hex(fill), 1];
  const t = Math.min(1, Math.hypot(x - fill.cx, y - fill.cy) / fill.r);
  const stops = fill.stops;
  let i = 0;
  while (i < stops.length - 2 && t > stops[i + 1][0]) i++;
  const [t0, c0, a0] = stops[i];
  const [t1, c1, a1] = stops[Math.min(i + 1, stops.length - 1)];
  const k = t1 > t0 ? Math.max(0, Math.min(1, (t - t0) / (t1 - t0))) : 0;
  const [r0, g0, b0] = hex(c0);
  const [r1, g1, b1] = hex(c1);
  return [r0 + (r1 - r0) * k, g0 + (g1 - g0) * k, b0 + (b1 - b0) * k, a0 + (a1 - a0) * k];
}

function inside(shape, x, y) {
  if (shape.kind === 'ellipse') {
    const dx = x - shape.cx;
    const dy = y - shape.cy;
    const c = Math.cos(shape.rot);
    const s = Math.sin(shape.rot);
    const u = (dx * c + dy * s) / shape.rx;
    const v = (-dx * s + dy * c) / shape.ry;
    return u * u + v * v <= 1;
  }
  let hit = false;
  const p = shape.points;
  for (let i = 0, j = p.length - 1; i < p.length; j = i++) {
    const [xi, yi] = p[i];
    const [xj, yj] = p[j];
    if (yi > y !== yj > y && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi) hit = !hit;
  }
  return hit;
}

function bounds(shape) {
  if (shape.kind === 'ellipse') {
    const r = Math.max(shape.rx, shape.ry);
    return [shape.cx - r, shape.cy - r, shape.cx + r, shape.cy + r];
  }
  const xs = shape.points.map((p) => p[0]);
  const ys = shape.points.map((p) => p[1]);
  return [Math.min(...xs), Math.min(...ys), Math.max(...xs), Math.max(...ys)];
}

function rasterize(shapes) {
  const boxes = shapes.map(bounds);
  const pixels = Buffer.alloc(SIZE * SIZE * 4);
  for (let py = 0; py < SIZE; py++) {
    for (let px = 0; px < SIZE; px++) {
      const sum = [0, 0, 0, 0];
      for (let sy = 0; sy < SAMPLES; sy++) {
        for (let sx = 0; sx < SAMPLES; sx++) {
          const x = px + (sx + 0.5) / SAMPLES;
          const y = py + (sy + 0.5) / SAMPLES;
          let r = 0, g = 0, b = 0, a = 0;
          shapes.forEach((shape, i) => {
            const [x0, y0, x1, y1] = boxes[i];
            if (x < x0 || x > x1 || y < y0 || y > y1 || !inside(shape, x, y)) return;
            const [cr, cg, cb, ca] = paintAt(shape.fill, x, y);
            const k = ca * shape.opacity;
            r = cr * k + r * (1 - k);
            g = cg * k + g * (1 - k);
            b = cb * k + b * (1 - k);
            a = k + a * (1 - k);
          });
          sum[0] += r; sum[1] += g; sum[2] += b; sum[3] += a;
        }
      }
      const n = SAMPLES * SAMPLES;
      const alpha = sum[3] / n;
      const o = (py * SIZE + px) * 4;
      for (let c = 0; c < 3; c++) pixels[o + c] = alpha > 0 ? Math.round(Math.min(1, sum[c] / n / alpha) * 255) : 0;
      pixels[o + 3] = Math.round(alpha * 255);
    }
  }
  return pixels;
}

function chunk(type, data) {
  const body = Buffer.concat([Buffer.from(type, 'ascii'), data]);
  const head = Buffer.alloc(4);
  head.writeUInt32BE(data.length);
  const tail = Buffer.alloc(4);
  tail.writeUInt32BE(crc32(body) >>> 0);
  return Buffer.concat([head, body, tail]);
}

function encodePng(pixels) {
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(SIZE, 0);
  ihdr.writeUInt32BE(SIZE, 4);
  ihdr.set([8, 6, 0, 0, 0], 8);
  const rows = Buffer.alloc(SIZE * (SIZE * 4 + 1));
  for (let y = 0; y < SIZE; y++) pixels.copy(rows, y * (SIZE * 4 + 1) + 1, y * SIZE * 4, (y + 1) * SIZE * 4);
  const signature = Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]);
  return Buffer.concat([signature, chunk('IHDR', ihdr), chunk('IDAT', deflateSync(rows, { level: 9 })), chunk('IEND', Buffer.alloc(0))]);
}

const num = (v) => String(Math.round(v * 100) / 100);

function toSvg(shapes) {
  const defs = [];
  const body = shapes.map((shape, i) => {
    let fill = shape.fill;
    if (typeof fill !== 'string') {
      if (shape.kind === 'ellipse' && shape.rot) throw new Error('Rotated shapes take solid fills only.');
      const stops = fill.stops.map(([t, c, a]) => `<stop offset="${num(t)}" stop-color="${c}"${a < 1 ? ` stop-opacity="${num(a)}"` : ''}/>`);
      defs.push(`<radialGradient id="g${i}" gradientUnits="userSpaceOnUse" cx="${num(fill.cx)}" cy="${num(fill.cy)}" r="${num(fill.r)}">${stops.join('')}</radialGradient>`);
      fill = `url(#g${i})`;
    }
    const opacity = shape.opacity < 1 ? ` opacity="${num(shape.opacity)}"` : '';
    if (shape.kind === 'ellipse') {
      const rot = shape.rot ? ` transform="rotate(${num((shape.rot * 180) / Math.PI)} ${num(shape.cx)} ${num(shape.cy)})"` : '';
      return `<ellipse cx="${num(shape.cx)}" cy="${num(shape.cy)}" rx="${num(shape.rx)}" ry="${num(shape.ry)}" fill="${fill}"${opacity}${rot}/>`;
    }
    const points = shape.points.map(([x, y]) => `${num(x)},${num(y)}`).join(' ');
    return `<polygon points="${points}" fill="${fill}" fill-rule="evenodd"${opacity}/>`;
  });
  return [
    `<svg xmlns="http://www.w3.org/2000/svg" width="${SIZE}" height="${SIZE}" viewBox="0 0 ${SIZE} ${SIZE}">`,
    `<defs>${defs.join('')}</defs>`,
    ...body,
    '</svg>',
    '',
  ].join('\n');
}

mkdirSync(media, { recursive: true });
writeFileSync(resolve(media, 'icon.svg'), toSvg(SHAPES), 'utf8');
writeFileSync(resolve(media, 'icon.png'), encodePng(rasterize(SHAPES)));
console.log(`icon.svg and icon.png (${SIZE}x${SIZE}) written to ${media}`);
