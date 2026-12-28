import { PerspectiveCamera, Vector3 } from 'three';
import { describe, expect, it } from 'vitest';
import { besideLine } from '../../src/core/besideLine';
import { RideGlide } from '../../src/core/rideGlide';
import { SWINGS } from '../../src/selfie/clearSwing';

const HER = new Vector3(0, 1, 0); // flat-ok: a place a metre up, not a direction

function lookingAtHer(x: number, y: number, z: number, fov: number): PerspectiveCamera {
  const camera = new PerspectiveCamera(fov, 1.6, 0.1, 500);
  camera.position.set(x, y, z);
  camera.lookAt(HER);
  camera.updateMatrixWorld(true);
  return camera;
}

describe('the ways a selfie comes in', () => {
  it('tries the plain way first', () => {
    expect(SWINGS[0]).toEqual({ lead: 0, over: 0, otherWay: false, behind: 1 });
  });

  it('starts and ends in the same places whichever way it goes', () => {
    const lens = lookingAtHer(0.4, 1.2, 1.5, 60);
    const glide = new RideGlide();
    glide.start(lookingAtHer(40, 40, 40, 12), HER);
    const at = (k: number, over: number, otherWay: boolean): Vector3 => {
      glide.blend(lens, HER, k, { round: k, near: k, over, otherWay });
      return glide.camera.position.clone();
    };
    for (const k of [0, 1]) {
      expect(at(k, 0, true).distanceTo(at(k, 0, false))).toBeLessThan(1e-3);
    }
    expect(at(0.5, 0, true).distanceTo(at(0.5, 0, false))).toBeGreaterThan(1);
    expect(at(0.5, 0.5, false).y).toBeGreaterThan(at(0.5, 0, false).y + 0.5);
    // With nothing to go round it is the way every ride's camera goes.
    const round = at(0.5, 0, false);
    glide.blend(lens, HER, 0.5);
    expect(glide.camera.position.distanceTo(round)).toBeLessThan(1e-6);
  });

  it('measures from the line between two points, not the line beyond them', () => {
    const [from, to] = [new Vector3(0, 0, 0), new Vector3(10, 0, 0)];
    expect(besideLine(new Vector3(5, 3, 0), from, to)).toBeCloseTo(3);
    expect(besideLine(new Vector3(13, 4, 0), from, to)).toBeCloseTo(5);
  });
});
