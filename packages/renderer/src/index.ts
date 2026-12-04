export { BossRenderer } from './renderer.js';
export { SoundBoard, type SoundCue } from './audio/sound-board.js';
export { PALETTE, HERO_LOOKS, heroLook, spiritLook, type HeroLook } from './palette.js';
export type { FxDetail, GroundPoint, RendererListener, RendererOptions, RenderQuality } from './types.js';
export { FramePacer, FULL_FPS, IDLE_FPS, performanceFor, type PerformanceProfile } from './pacing.js';
export { SLOW_MOTION, type ShotKind } from './camera/director.js';
export type { SessionRole as HeroRole } from '@kiro-boss/protocol';
