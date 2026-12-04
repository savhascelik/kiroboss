/** Peak knockback offset per unit of hit strength, in world units. */
export const JOLT_PEAK = 0.35;
/** Spring rate of the knockback; critically damped, so it never wobbles past rest. */
const OMEGA = 12;
const SQUASH_Y = 0.22;
const SQUASH_XZ = 0.12;
/** Seconds the squash takes to recover. */
const SQUASH_SECONDS = 0.35;
export interface JoltFrame {
  dx: number;
  dz: number;
  squashY: number;
  squashXZ: number;
}
/**
 * A pumpkin's reaction to a hit: pushed back along the strike on a critically damped spring
 * (peaking at 0.35 x strength), squashed flat for a moment and springing back. Cosmetic only.
 */
export class FoeJolt {
  private x = 0;
  private z = 0;
  private vx = 0;
  private vz = 0;
  private squash = 0;
  private readonly frame: JoltFrame = { dx: 0, dz: 0, squashY: 1, squashXZ: 1 };
  hit(dirX: number, dirZ: number, strength: number): void {
    const len = Math.hypot(dirX, dirZ) || 1;
    // An impulse v0 on x'' = -w^2 x - 2w x' peaks at v0 / (w e).
    const v0 = JOLT_PEAK * strength * OMEGA * Math.E;
    this.vx += (dirX / len) * v0;
    this.vz += (dirZ / len) * v0;
    this.squash = 1;
  }
  update(dt: number): JoltFrame {
    // Exact step of the critically damped spring, stable for any frame length:
    // x(t) = (x0 + (v0 + w x0) t) e^-wt, v(t) = (v0 - w (v0 + w x0) t) e^-wt.
    const t = Math.max(0, dt);
    const decay = Math.exp(-OMEGA * t);
    const cx = this.vx + OMEGA * this.x;
    const cz = this.vz + OMEGA * this.z;
    this.x = (this.x + cx * t) * decay;
    this.z = (this.z + cz * t) * decay;
    this.vx = (this.vx - OMEGA * cx * t) * decay;
    this.vz = (this.vz - OMEGA * cz * t) * decay;
    this.squash = Math.max(0, this.squash - dt / SQUASH_SECONDS);
    const k = this.squash * this.squash;
    this.frame.dx = this.x;
    this.frame.dz = this.z;
    this.frame.squashY = 1 - SQUASH_Y * k;
    this.frame.squashXZ = 1 + SQUASH_XZ * k;
    return this.frame;
  }
}
