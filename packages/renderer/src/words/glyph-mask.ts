import type { Mask } from './contour.js';
import { WORD_FONT_STACK } from './word-texture.js';
/** Glyphs are drawn this large, then halved, so the traced outline stays smooth. */
const PX = 160;
const WEIGHT = 700;
const DOWNSAMPLE = 2;
export interface GlyphMask {
  /** Alpha coverage, averaged over 2 x 2 canvas pixels. */
  mask: Mask;
  /** Horizontal advance of the character, in mask pixels. */
  advance: number;
  /** Mask row of the baseline. */
  baseline: number;
  /** Height of a capital letter above the baseline, in mask pixels. */
  capHeight: number;
  /** Mask column where the character's advance starts. */
  left: number;
}
/** Rasterizes one character with the system font stack; no font file is ever loaded. */
export function glyphMask(char: string): GlyphMask {
  const canvas = document.createElement('canvas');
  const ctx = canvas.getContext('2d', { willReadFrequently: true })!;
  const font = `${WEIGHT} ${PX}px ${WORD_FONT_STACK}`;
  ctx.font = font;
  const advance = ctx.measureText(char).width;
  const cap = ctx.measureText('H').actualBoundingBoxAscent || PX * 0.72;
  const pad = Math.ceil(PX * 0.2);
  canvas.width = Math.ceil((advance + pad * 2) / DOWNSAMPLE) * DOWNSAMPLE;
  canvas.height = Math.ceil((PX * 1.45) / DOWNSAMPLE) * DOWNSAMPLE;
  const baseline = Math.round(PX * 1.1);
  ctx.font = font;
  ctx.textBaseline = 'alphabetic';
  ctx.textAlign = 'left';
  ctx.fillStyle = '#ffffff';
  ctx.fillText(char, pad, baseline);
  const src = ctx.getImageData(0, 0, canvas.width, canvas.height).data;
  const width = canvas.width / DOWNSAMPLE;
  const height = canvas.height / DOWNSAMPLE;
  const data = new Uint8Array(width * height);
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      let sum = 0;
      for (let dy = 0; dy < DOWNSAMPLE; dy++) {
        for (let dx = 0; dx < DOWNSAMPLE; dx++) sum += src[((y * DOWNSAMPLE + dy) * canvas.width + x * DOWNSAMPLE + dx) * 4 + 3]!;
      }
      data[y * width + x] = Math.round(sum / (DOWNSAMPLE * DOWNSAMPLE));
    }
  }
  return {
    mask: { width, height, data },
    advance: advance / DOWNSAMPLE,
    baseline: baseline / DOWNSAMPLE,
    capHeight: cap / DOWNSAMPLE,
    left: pad / DOWNSAMPLE,
  };
}
