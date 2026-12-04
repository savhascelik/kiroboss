import * as THREE from 'three';
import { WORD_FONT_STACK } from './word-texture.js';
const PX = 56;
const WEIGHT = 400;
const SPACING = 0.22;
export interface EngraveTexture {
  texture: THREE.CanvasTexture;
  /** Width / height of the texture. */
  aspect: number;
  /** Texture height in font sizes (the margin around the letters included). */
  span: number;
}
/**
 * A word cut into the soil: a dark groove, a warm lower lip catching the light two pixels
 * below it, and a faint frost glint inside the cut. Light capitals, system fonts only.
 */
export function engraveTexture(text: string): EngraveTexture {
  const canvas = document.createElement('canvas');
  const ctx = canvas.getContext('2d')!;
  const font = `${WEIGHT} ${PX}px ${WORD_FONT_STACK}`;
  const word = text.toUpperCase();
  const gap = PX * SPACING;
  const pad = Math.ceil(PX * 0.3);
  ctx.font = font;
  const widths = [...word].map((char) => ctx.measureText(char).width);
  const inner = widths.reduce((sum, w) => sum + w, 0) + gap * Math.max(0, widths.length - 1);
  canvas.width = Math.ceil(inner + pad * 2);
  canvas.height = Math.ceil(PX * 1.2 + pad * 2);
  const y = canvas.height / 2;
  const write = (dy: number, fill: string): void => {
    ctx.font = font;
    ctx.textBaseline = 'middle';
    ctx.textAlign = 'left';
    ctx.fillStyle = fill;
    let x = pad;
    [...word].forEach((char, i) => {
      ctx.fillText(char, x, y + dy);
      x += widths[i]! + gap;
    });
  };
  // The lower lip of the cut, lit by the low sun.
  write(2, 'rgba(226, 164, 104, 0.35)');
  // The groove itself.
  write(0, 'rgba(24, 14, 8, 0.85)');
  // A frost glint that stays inside the groove.
  ctx.globalCompositeOperation = 'source-atop';
  write(-1.5, 'rgba(191, 234, 255, 0.45)');
  ctx.globalCompositeOperation = 'source-over';
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.anisotropy = 4;
  return { texture, aspect: canvas.width / canvas.height, span: canvas.height / PX };
}
