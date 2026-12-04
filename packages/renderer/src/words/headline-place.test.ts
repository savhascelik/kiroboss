import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import { cameraYaw, HEADLINE_WORLD, headlinePlacement } from './headline-place.js';
/** A camera placed the way the rig places it: focus + (sin yaw, cos yaw) x distance. */
function rigCamera(yaw: number, fx = 0, fz = 0): THREE.PerspectiveCamera {
  const cam = new THREE.PerspectiveCamera(40, 16 / 9, 0.1, 700);
  cam.position.set(fx + Math.sin(yaw) * 14, 8, fz + Math.cos(yaw) * 14);
  cam.lookAt(fx, 0.9, fz);
  cam.updateMatrixWorld();
  return cam;
}
function rightAxis(cam: THREE.Camera): THREE.Vector3 {
  return new THREE.Vector3(1, 0, 0).applyQuaternion(cam.getWorldQuaternion(new THREE.Quaternion()));
}
describe('headlinePlacement', () => {
  for (const yaw of [Math.PI, 0.4, -2.1]) {
    it(`stands behind the event, on the asked side, facing the camera (yaw ${yaw.toFixed(1)})`, () => {
      const cam = rigCamera(yaw, 3, -2);
      const camYaw = cameraYaw(cam);
      const ex = 3.5;
      const ez = -1.5;
      const right = rightAxis(cam);
      for (const side of [-1, 1]) {
        const at = headlinePlacement(cam.position, camYaw, ex, ez, side);
        const before = Math.hypot(ex - cam.position.x, ez - cam.position.z);
        const after = Math.hypot(at.x - cam.position.x, at.z - cam.position.z);
        expect(after - before).toBeGreaterThanOrEqual(0.9 * HEADLINE_WORLD.behind);
        const lateral = (at.x - ex) * right.x + (at.z - ez) * right.z;
        expect(Math.sign(lateral)).toBe(side);
        // The letters' +z face points straight back along the view direction.
        const view = cam.getWorldDirection(new THREE.Vector3());
        const flat = Math.hypot(view.x, view.z);
        expect(Math.sin(at.yaw)).toBeCloseTo(-view.x / flat, 6);
        expect(Math.cos(at.yaw)).toBeCloseTo(-view.z / flat, 6);
      }
    });
  }
  it('moves an event behind the lens in front of it first', () => {
    const cam = rigCamera(0);
    const at = headlinePlacement(cam.position, cameraYaw(cam), 0, 20, 1);
    const along = (at.z - cam.position.z) * -1;
    expect(along).toBeGreaterThan(HEADLINE_WORLD.behind);
  });
});
