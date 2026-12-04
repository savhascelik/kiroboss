/** The two synth voices the sound board offers: a pitched tone and a filtered noise sweep. */
export interface Voice {
  tone(freq: number, end: number, dur: number, gain: number, type?: OscillatorType, delay?: number): void;
  hiss(from: number, to: number, dur: number, gain: number, type?: BiquadFilterType, delay?: number): void;
}
/** UI moments that have their own synthesized cue. */
export type SoundCue = 'duelStart' | 'duelWin' | 'duelLose' | 'invite';
const semi = (base: number, n: number) => base * 2 ** (n / 12);
function arpeggio(v: Voice, base: number, steps: number[], gap: number, dur: number, gain: number, type: OscillatorType): void {
  steps.forEach((n, i) => v.tone(semi(base, n), semi(base, n), dur, gain, type, i * gap));
}
export function playCue(v: Voice, kind: SoundCue): void {
  switch (kind) {
    case 'duelStart':
      v.tone(98, 70, 0.6, 0.32, 'sine');
      arpeggio(v, 392, [0, 7, 12], 0.11, 0.42, 0.06, 'triangle');
      v.hiss(1200, 5200, 0.45, 0.12, 'bandpass');
      return;
    case 'duelWin':
      arpeggio(v, 523, [0, 4, 7, 12, 16], 0.09, 0.6, 0.07, 'triangle');
      return;
    case 'duelLose':
      arpeggio(v, 330, [7, 3, 0], 0.16, 0.8, 0.06, 'sine');
      v.tone(110, 82, 0.9, 0.18, 'sine', 0.2);
      return;
    case 'invite':
      v.tone(1320, 1320, 0.35, 0.05, 'sine');
      v.tone(1760, 1760, 0.45, 0.045, 'sine', 0.12);
      return;
  }
}
/** Sounds for foe wind-ups, dodges and Code theft. Returns false for kinds it does not own. */
export function playCombatFx(v: Voice, kind: string, detail: { kind?: string; value?: number; perfect?: boolean }): boolean {
  switch (kind) {
    case 'telegraph': {
      // A soft low swell; the boss's is deeper and longer.
      const boss = detail.kind === 'slam' || detail.kind === 'sweep' || detail.kind === 'roll';
      v.tone(boss ? 110 : 196, boss ? 147 : 247, boss ? 0.7 : 0.35, boss ? 0.07 : 0.035, 'sine');
      return true;
    }
    case 'dodge':
      v.hiss(5200, 1400, 0.16, 0.18, 'bandpass');
      if (detail.perfect) {
        v.tone(1568, 1568, 0.6, 0.05, 'sine', 0.02);
        v.tone(2349, 2349, 0.5, 0.035, 'sine', 0.08);
        v.hiss(9000, 3000, 0.4, 0.12, 'highpass', 0.02);
      }
      return true;
    case 'steal':
      arpeggio(v, 880, [7, 3, 0], 0.05, 0.22, 0.04, 'triangle');
      return true;
    case 'recover':
      arpeggio(v, 659, [0, 4, 7, 12], 0.05, 0.3, 0.05, 'triangle');
      return true;
    default:
      return false;
  }
}
/** Sounds for the duel and contribution effects. Returns false for kinds it does not own. */
export function playDuelFx(v: Voice, kind: string, detail: { value?: number; frost?: boolean }): boolean {
  switch (kind) {
    case 'clash':
      v.hiss(3600, 600, 0.14, 0.45);
      v.tone(1250 + Math.random() * 200, 820, 0.14, 0.08, 'sine');
      if (detail.frost) {
        v.tone(2300, 1400, 0.45, 0.06, 'sine');
        v.hiss(9000, 2500, 0.45, 0.25, 'highpass');
        v.tone(92, 45, 0.32, 0.35, 'sine');
      }
      return true;
    case 'charge': {
      const f = semi(740, Math.min(3, detail.value ?? 1) * 4);
      v.tone(f, f * 1.5, 0.22, 0.055, 'sine');
      return true;
    }
    case 'contribution':
      arpeggio(v, 587, [0, 4, 7, 11, 14], 0.07, 0.55, 0.055, 'triangle');
      v.tone(147, 147, 0.9, 0.12, 'sine');
      return true;
    default:
      return false;
  }
}
