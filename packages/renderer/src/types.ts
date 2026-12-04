export type { SessionRole as HeroRole } from '@kiro-boss/protocol';

export interface GroundPoint {
  x: number;
  z: number;
}

export type RenderQuality = 'high' | 'low';

export interface RendererOptions {
  quality?: RenderQuality;
  /** Upper bound for devicePixelRatio. */
  maxPixelRatio?: number;
  /** Start with the bloom pass on (where post-processing is built). */
  bloom?: boolean;
}

/** What a sound cue may know about an effect. Weapon, technique, peak attack and headline word are strings. */
export interface FxDetail {
  crit?: boolean;
  style?: string;
  value?: number;
  kind?: string;
  frost?: boolean;
  weapon?: string;
  technique?: string;
  attack?: string;
  word?: string;
  /** A dodge that slipped the attack at the last moment. */
  perfect?: boolean;
}
/** Hooks the renderer calls so the host can play sound without the renderer owning audio. */
export interface RendererListener {
  /** `kind` is an FxEvent type: strike, dash, spawn, harvest, collect, ..., clash, charge, contribution. */
  onFx?(kind: string, detail: FxDetail): void;
}
