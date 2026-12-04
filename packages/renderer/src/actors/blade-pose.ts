import type { StrikeStyle } from '@kiro-boss/protocol';

export interface BladePose {
  /** Pivot rotation around the hero's up axis; 0 points the blade forward. */
  yaw: number;
  /** Pivot rotation around the hero's right axis; negative raises the tip. */
  pitch: number;
  /** Distance of the blade grip from the body. */
  reach: number;
}

function lerp(a: number, b: number, t: number): number {
  return a + (b - a) * Math.min(1, Math.max(0, t));
}

function smooth(t: number): number {
  const x = Math.min(1, Math.max(0, t));
  return x * x * (3 - 2 * x);
}

/**
 * Where the floating frost blade sits for a strike style at swing progress `p`
 * (-1 when not striking). Alternate strikes mirror the swing so combos read clearly.
 */
export function bladePose(style: StrikeStyle, p: number, strikes: number, now: number, resting: boolean): BladePose {
  if (p < 0) {
    if (resting) return { yaw: -1.65, pitch: 1.15, reach: 0.5 };
    return { yaw: -1.45 + Math.sin(now * 1.2) * 0.08, pitch: 0.5 + Math.sin(now * 1.7) * 0.06, reach: 0.52 };
  }
  const side = strikes % 2 === 0 ? 1 : -1;
  switch (style) {
    case 'blade': {
      if (p < 0.3) return { yaw: lerp(-1.45, -2.4, p / 0.3) * side, pitch: lerp(0.5, -0.25, p / 0.3), reach: 0.55 };
      const t = smooth((p - 0.3) / 0.4);
      return { yaw: lerp(-2.4, 2.1, t) * side, pitch: lerp(-0.25, 0.18, t), reach: 0.6 };
    }
    case 'swift': {
      const t = smooth(p / 0.7);
      return { yaw: lerp(-1.7, 1.7, t) * side, pitch: 0.05, reach: 0.55 };
    }
    case 'nova': {
      if (p < 0.45) return { yaw: 0, pitch: lerp(0.5, -2.3, smooth(p / 0.45)), reach: 0.45 };
      return { yaw: 0, pitch: lerp(-2.3, 0.75, smooth((p - 0.45) / 0.2)), reach: 0.6 };
    }
    case 'lance': {
      if (p < 0.4) return { yaw: lerp(-1.2, 0, p / 0.4), pitch: 0.04, reach: lerp(0.52, 0.35, p / 0.4) };
      if (p < 0.65) return { yaw: 0, pitch: 0.04, reach: lerp(0.35, 1.25, smooth((p - 0.4) / 0.12)) };
      return { yaw: 0, pitch: 0.04, reach: lerp(1.25, 0.52, (p - 0.65) / 0.35) };
    }
  }
}
