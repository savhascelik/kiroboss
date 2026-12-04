import type { HeadlineTone } from '@kiro-boss/protocol';
import * as THREE from 'three';
import { PALETTE } from '../palette.js';
/** System fonts only: the words never load a font file. */
export const WORD_FONT_STACK = "ui-sans-serif, system-ui, 'Segoe UI', sans-serif";
export function toneColor(tone: HeadlineTone): number {
  return tone === 'amber' ? PALETTE.face : PALETTE.frost;
}
export interface WordLetter {
  char: string;
  /** Left and right edge of the letter in texture u (0..1). */
  u0: number;
  u1: number;
}
export interface WordTexture {
  texture: THREE.CanvasTexture;
  /** Width / height of the whole texture. */
  aspect: number;
  letters: WordLetter[];
}
export interface WordStyle {
  /** Font size in canvas pixels. */
  px: number;
  /** Letter spacing as a share of the font size. */
  spacing: number;
  /** CSS font weight; light weights read as thin capitals. */
  weight: number;
}
/**
 * Thin, letter-spaced capitals on a transparent canvas, in frost blue or amber with a soft
 * glow of the same color. Letters are placed one by one so a headline can break apart later.
 */
export function wordTexture(text: string, tone: HeadlineTone, style: WordStyle): WordTexture {
  const canvas = document.createElement('canvas');
  const ctx = canvas.getContext('2d')!;
  const font = `${style.weight} ${style.px}px ${WORD_FONT_STACK}`;
  const word = text.toUpperCase();
  const gap = style.px * style.spacing;
  const pad = Math.ceil(style.px * 0.5);
  ctx.font = font;
  const widths = [...word].map((char) => ctx.measureText(char).width);
  const inner = widths.reduce((sum, w) => sum + w, 0) + gap * Math.max(0, widths.length - 1);
  canvas.width = Math.ceil(inner + pad * 2);
  canvas.height = Math.ceil(style.px * 1.3 + pad * 2);
  const color = new THREE.Color(toneColor(tone));
  const ink = color.clone().lerp(new THREE.Color(0xffffff), 0.55);
  ctx.font = font;
  ctx.textBaseline = 'middle';
  ctx.textAlign = 'left';
  const letters: WordLetter[] = [];
  const y = canvas.height / 2;
  // Two passes: a soft colored glow, then the crisp light ink on top.
  for (const pass of [0, 1]) {
    ctx.shadowColor = pass === 0 ? `#${color.getHexString()}` : 'rgba(0, 0, 0, 0)';
    ctx.shadowBlur = pass === 0 ? style.px * 0.35 : 0;
    ctx.fillStyle = pass === 0 ? `#${color.getHexString()}` : `#${ink.getHexString()}`;
    let x = pad;
    [...word].forEach((char, i) => {
      ctx.fillText(char, x, y);
      if (pass === 1) letters.push({ char, u0: (x - gap / 2) / canvas.width, u1: (x + widths[i]! + gap / 2) / canvas.width });
      x += widths[i]! + gap;
    });
  }
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.generateMipmaps = false;
  texture.minFilter = THREE.LinearFilter;
  return { texture, aspect: canvas.width / canvas.height, letters };
}
