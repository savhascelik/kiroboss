import type { RendererListener } from '../types.js';
import { playCue, playDuelFx, type SoundCue, type Voice } from './cues.js';

const PENTATONIC = [0, 2, 4, 7, 9, 12, 14, 16];

export type { SoundCue };

/**
 * Small synthesized sound set (Web Audio only, no sample files).
 * Silent until enabled from a user gesture, as browsers require.
 */
export class SoundBoard implements RendererListener {
  private ctx: AudioContext | null = null;
  private master: GainNode | null = null;
  private noise: AudioBuffer | null = null;
  private readonly last = new Map<string, number>();
  private note = 0;
  enabled = false;

  enable(): void {
    if (!this.ctx) {
      this.ctx = new AudioContext();
      const comp = this.ctx.createDynamicsCompressor();
      comp.threshold.value = -18;
      comp.connect(this.ctx.destination);
      this.master = this.ctx.createGain();
      this.master.gain.value = 0.32;
      this.master.connect(comp);
      const len = this.ctx.sampleRate;
      this.noise = this.ctx.createBuffer(1, len, this.ctx.sampleRate);
      const data = this.noise.getChannelData(0);
      let seed = 1;
      for (let i = 0; i < len; i++) {
        seed = (seed * 16807) % 2147483647;
        data[i] = (seed / 2147483647) * 2 - 1;
      }
    }
    void this.ctx.resume();
    this.enabled = true;
  }

  disable(): void {
    this.enabled = false;
    void this.ctx?.suspend();
  }

  private readonly voice: Voice = {
    tone: (...args) => this.tone(...args),
    hiss: (...args) => this.hiss(...args),
  };
  /** Plays a UI cue (duel start and end, an incoming invite). Silent while muted. */
  cue(kind: SoundCue): void {
    if (!this.enabled || !this.ctx) return;
    playCue(this.voice, kind);
  }

  private tone(freq: number, end: number, dur: number, gain: number, type: OscillatorType = 'sine', delay = 0): void {
    const ctx = this.ctx!;
    const t = ctx.currentTime + delay;
    const osc = ctx.createOscillator();
    const g = ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(freq, t);
    osc.frequency.exponentialRampToValueAtTime(Math.max(20, end), t + dur);
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(gain, t + 0.008);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    osc.connect(g).connect(this.master!);
    osc.start(t);
    osc.stop(t + dur + 0.02);
  }

  private hiss(from: number, to: number, dur: number, gain: number, type: BiquadFilterType = 'bandpass'): void {
    const ctx = this.ctx!;
    const t = ctx.currentTime;
    const src = ctx.createBufferSource();
    src.buffer = this.noise;
    const filter = ctx.createBiquadFilter();
    filter.type = type;
    filter.Q.value = 1.2;
    filter.frequency.setValueAtTime(from, t);
    filter.frequency.exponentialRampToValueAtTime(to, t + dur);
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(gain, t + 0.01);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    src.connect(filter).connect(g).connect(this.master!);
    src.start(t, Math.random() * 0.5);
    src.stop(t + dur + 0.02);
  }

  private gate(kind: string, ms: number): boolean {
    const now = performance.now();
    if (now - (this.last.get(kind) ?? 0) < ms) return false;
    this.last.set(kind, now);
    return true;
  }

  onFx(kind: string, detail: { crit?: boolean; style?: string; value?: number; kind?: string; frost?: boolean }): void {
    if (!this.enabled || !this.ctx || !this.gate(kind, kind === 'collect' ? 55 : 35)) return;
    if (playDuelFx(this.voice, kind, detail)) return;
    switch (kind) {
      case 'strike':
        this.hiss(4200, 700, detail.style === 'nova' ? 0.3 : 0.13, 0.5);
        this.tone(1500 + Math.random() * 300, 1100, 0.16, 0.09, 'sine');
        if (detail.crit) {
          this.tone(2600, 2000, 0.25, 0.08, 'triangle');
          this.tone(110, 50, 0.22, 0.4);
        }
        return;
      case 'dash':
        this.hiss(6000, 1800, 0.12, 0.22, 'highpass');
        return;
      case 'spawn':
        if (detail.kind === 'boss') {
          this.tone(58, 38, 1.3, 0.5, 'sawtooth');
          this.tone(87, 50, 1.1, 0.3, 'square');
          this.hiss(500, 80, 1.2, 0.5, 'lowpass');
        } else {
          this.tone(95, 50, 0.22, 0.28);
          this.hiss(900, 200, 0.2, 0.18, 'lowpass');
        }
        return;
      case 'harvest':
        this.tone(320, 120, 0.12, 0.3, 'triangle');
        this.tone(880, 880, 0.3, 0.06, 'sine', 0.02);
        if (detail.kind === 'boss') [0, 4, 7, 12].forEach((n, i) => this.tone(440 * 2 ** (n / 12), 440 * 2 ** (n / 12), 0.6, 0.12, 'sine', i * 0.08));
        return;
      case 'collect': {
        if ((detail.value ?? 0) <= 0) return;
        const step = PENTATONIC[this.note++ % PENTATONIC.length]!;
        const f = 880 * 2 ** (step / 12);
        this.tone(f, f, 0.18, 0.05, 'sine');
        this.tone(f * 1.5, f * 1.5, 0.12, 0.025, 'sine');
        return;
      }
      case 'slam':
        this.tone(70, 28, 0.6, 0.6);
        this.hiss(700, 60, 0.5, 0.6, 'lowpass');
        return;
      case 'nova':
        [0, 3, 7, 12, 15].forEach((n, i) => this.tone(1320 * 2 ** (n / 12), 1320 * 2 ** (n / 12), 0.9, 0.04, 'sine', i * 0.03));
        this.hiss(9000, 3000, 0.8, 0.2, 'highpass');
        return;
      case 'empower':
        [0, 5, 9, 12].forEach((n, i) => this.tone(660 * 2 ** (n / 12), 660 * 2 ** (n / 12), 0.35, 0.07, 'triangle', i * 0.06));
        return;
      case 'pause':
        this.tone(330, 300, 1.4, 0.06);
        this.tone(247, 230, 1.6, 0.05);
        return;
      case 'resume':
        this.tone(247, 330, 0.5, 0.05);
        return;
    }
  }
}
