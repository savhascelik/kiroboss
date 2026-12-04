import type { FxDetail } from '../types.js';
import type { Voice } from './cues.js';
const semi = (base: number, n: number) => base * 2 ** (n / 12);
/** Swing and impact of each weapon family. */
function swing(v: Voice, weapon: string | undefined, crit: boolean): void {
  switch (weapon) {
    case 'hammer':
      v.hiss(1800, 300, 0.25, 0.4, 'lowpass');
      v.tone(82, 40, 0.35, 0.45, 'sine');
      v.tone(56, 34, 0.6, 0.22, 'sine', 0.05);
      break;
    case 'daggers':
      v.tone(2400, 1800, 0.05, 0.08, 'triangle');
      v.tone(2750, 2050, 0.05, 0.08, 'triangle', 0.06);
      v.hiss(6000, 2500, 0.08, 0.25, 'highpass');
      break;
    case 'lance':
      v.tone(1800, 2600, 0.2, 0.06, 'sine');
      v.hiss(7000, 3000, 0.16, 0.3, 'highpass');
      break;
    default:
      // Crescent blade: an airy sweep.
      v.hiss(3200, 800, 0.22, 0.45, 'bandpass');
      v.tone(1250 + Math.random() * 200, 900, 0.18, 0.07, 'sine');
      break;
  }
  if (crit) {
    v.tone(2600, 2000, 0.25, 0.08, 'triangle');
    v.tone(110, 50, 0.22, 0.4);
  }
}
/** Small accents for the techniques that look different enough to sound different. */
function technique(v: Voice, name: string | undefined): void {
  switch (name) {
    case 'throw':
      v.hiss(900, 2600, 0.25, 0.22, 'bandpass');
      v.hiss(2600, 900, 0.25, 0.18, 'bandpass', 0.25);
      return;
    case 'pillars':
      [0, 7, 12, 19].forEach((n, i) => v.tone(semi(1046, n), semi(1046, n), 0.35, 0.03, 'sine', i * 0.05));
      v.tone(120, 70, 0.4, 0.2, 'sine');
      return;
    case 'spectral':
      v.tone(1568, 1568, 0.45, 0.028, 'sine');
      v.tone(1661, 1661, 0.45, 0.028, 'sine', 0.02);
      return;
    case 'dashCut':
      v.hiss(7500, 1500, 0.18, 0.3, 'highpass');
      return;
    default:
      return;
  }
}
function peak(v: Voice, attack: string | undefined): void {
  switch (attack) {
    case 'fissure':
      v.tone(50, 28, 0.9, 0.5, 'sine');
      v.hiss(600, 60, 0.8, 0.5, 'lowpass');
      return;
    case 'shadowChain':
      [0, 0.09, 0.18].forEach((d, i) => v.tone(2300 + i * 250, 1700, 0.06, 0.08, 'triangle', d));
      v.hiss(5000, 1500, 0.35, 0.25, 'bandpass');
      return;
    case 'piercingLance':
      v.tone(2200, 3300, 0.5, 0.06, 'sine');
      v.hiss(9000, 4000, 0.4, 0.3, 'highpass');
      return;
    default:
      // Frost arc: a rising wave.
      v.hiss(2500, 8000, 0.5, 0.35, 'bandpass');
      v.tone(880, 1760, 0.4, 0.05, 'sine');
      return;
  }
}
/** Weapon sounds. Returns false for kinds it does not own (whispers stay silent). */
export function playWeaponFx(v: Voice, kind: string, detail: FxDetail): boolean {
  switch (kind) {
    case 'strike':
      swing(v, detail.weapon, detail.crit === true);
      technique(v, detail.technique);
      return true;
    case 'peakAttack':
      peak(v, detail.attack);
      return true;
    case 'weaponClash':
      // A metallic ring: inharmonic partials over a short scrape.
      v.tone(1870, 1850, 0.9, 0.06, 'triangle');
      v.tone(2810, 2790, 0.7, 0.04, 'sine');
      v.tone(4230, 4200, 0.5, 0.025, 'sine');
      v.hiss(5000, 2000, 0.12, 0.4, 'bandpass');
      return true;
    case 'weaponShift':
      v.tone(440, 1320, 0.45, 0.05, 'sine');
      v.tone(660, 1980, 0.45, 0.03, 'triangle', 0.05);
      return true;
    case 'headline':
      v.hiss(400, 2200, 0.5, 0.12, 'bandpass');
      return true;
    case 'knockout':
      v.tone(65, 30, 1.2, 0.5, 'sine');
      [12, 7, 3, 0].forEach((n, i) => v.tone(semi(440, n), semi(440, n), 0.5, 0.05, 'sine', i * 0.1));
      return true;
    case 'whisper':
      return true;
    default:
      return false;
  }
}
