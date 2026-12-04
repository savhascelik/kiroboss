import * as THREE from 'three';
/**
 * Where headline letters stand: `behind` units past the event along the camera's ground
 * direction, `side` units to the event's side of the screen, `height` world units tall,
 * with `letterGap` cap heights between letters.
 */
export const HEADLINE_WORLD = { behind: 9, side: 2.6, height: 2.4, letterGap: 0.12 } as const;
export interface HeadlinePlacement {
  x: number;
  z: number;
  /** Rotation about +y that turns the letters' +z face toward the camera. */
  yaw: number;
}
/** Least ground distance in front of the camera an event is measured from. */
const MIN_AHEAD = 4;
const dir = new THREE.Vector3();
/**
 * Ground yaw of a camera, in the rig's convention: the camera sits at focus + (sin yaw, cos yaw)
 * x distance, so it looks along (-sin yaw, -cos yaw).
 */
export function cameraYaw(camera: THREE.Camera): number {
  camera.getWorldDirection(dir);
  if (Math.hypot(dir.x, dir.z) < 1e-6) return 0;
  return Math.atan2(-dir.x, -dir.z);
}
/**
 * Anchor and facing of a headline for an event at (x, z). `side` is -1 for the left of the
 * screen and 1 for the right. The letters face the camera's view plane, so they read upright
 * and unskewed while standing in the field.
 */
export function headlinePlacement(cameraPos: { x: number; z: number }, yaw: number, x: number, z: number, side: number): HeadlinePlacement {
  const fx = -Math.sin(yaw);
  const fz = -Math.cos(yaw);
  // The camera's right on the ground: forward turned a quarter clockwise seen from above.
  const rx = -fz;
  const rz = fx;
  const s = side < 0 ? -1 : 1;
  // An event behind or beside the lens is first moved in front of it, so the word stays in view.
  const along = (x - cameraPos.x) * fx + (z - cameraPos.z) * fz;
  const ahead = HEADLINE_WORLD.behind + Math.max(0, MIN_AHEAD - along);
  return {
    x: x + fx * ahead + rx * HEADLINE_WORLD.side * s,
    z: z + fz * ahead + rz * HEADLINE_WORLD.side * s,
    yaw,
  };
}
