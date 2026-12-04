import type { ScreenSide } from '@kiro-boss/protocol';
import * as THREE from 'three';
const point = new THREE.Vector3();
const right = new THREE.Vector3();
const camPos = new THREE.Vector3();
/**
 * Which side of the screen a ground point (x, z) is on, seen from the camera. A point behind
 * the camera is judged by which side of the camera's right axis it lies on.
 */
export function screenSide(camera: THREE.Camera, x: number, z: number): ScreenSide {
  camera.updateMatrixWorld();
  point.set(x, 0.9, z).applyMatrix4(camera.matrixWorldInverse);
  if (point.z >= 0) {
    // Camera space looks down -z: z >= 0 is at or behind the lens.
    camera.getWorldPosition(camPos);
    right.set(1, 0, 0).applyQuaternion(camera.getWorldQuaternion(new THREE.Quaternion()));
    const dot = right.x * (x - camPos.x) + right.z * (z - camPos.z);
    return dot < 0 ? 'left' : 'right';
  }
  point.set(x, 0.9, z).project(camera);
  return point.x < 0 ? 'left' : 'right';
}
