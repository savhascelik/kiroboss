import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import { screenSide } from './screen-side.js';
import { whisperAlpha } from './whisper-layer.js';
/** A camera at (0, 5, 10) looking at the origin: +x is screen right. */
function camera(): THREE.PerspectiveCamera {
  const cam = new THREE.PerspectiveCamera(40, 16 / 9, 0.1, 700);
  cam.position.set(0, 5, 10);
  cam.lookAt(0, 0, 0);
  cam.updateMatrixWorld();
  return cam;
}
describe('screenSide', () => {
  it('puts points left or right of the view center', () => {
    const cam = camera();
    expect(screenSide(cam, -3, 0)).toBe('left');
    expect(screenSide(cam, 3, 0)).toBe('right');
    expect(screenSide(cam, -0.5, -20)).toBe('left');
  });
  it('follows the camera when it turns around', () => {
    const cam = new THREE.PerspectiveCamera(40, 1, 0.1, 700);
    cam.position.set(0, 5, -10);
    cam.lookAt(0, 0, 0);
    // Looking toward +z, world +x is on the screen's left.
    expect(screenSide(cam, 3, 0)).toBe('left');
    expect(screenSide(cam, -3, 0)).toBe('right');
  });
  it('judges points behind the camera by its right axis', () => {
    const cam = camera();
    expect(screenSide(cam, -4, 30)).toBe('left');
    expect(screenSide(cam, 4, 30)).toBe('right');
  });
});
describe('whisperAlpha', () => {
  it('fades in over half a second, holds, then fades out', () => {
    expect(whisperAlpha(0)).toBe(0);
    expect(whisperAlpha(0.25)).toBeCloseTo(0.5);
    expect(whisperAlpha(0.5)).toBe(1);
    expect(whisperAlpha(1.3)).toBe(1);
    expect(whisperAlpha(1.7)).toBeCloseTo(0.5);
    expect(whisperAlpha(2)).toBe(0);
  });
});
