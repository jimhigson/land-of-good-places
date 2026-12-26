import { PerspectiveCamera, Vector3 } from 'three';
import { describe, expect, it } from 'vitest';
import { SHADOW_AREA } from '../src/core/constants';
import { PLANET_CENTRE_WORLD_Y, PLANET_RADIUS } from '../src/world/geo';
import { fitShadowBox, reachOf } from '../src/world/shadowBox';

const top = PLANET_CENTRE_WORLD_Y + PLANET_RADIUS;

/** An eye `height` over the top of the planet, looking `down` degrees below level and `turn` degrees round. */
function eye(height: number, down: number, turn: number, aspect: number): PerspectiveCamera {
  const camera = new PerspectiveCamera(62, aspect, 0.1, 3200);
  camera.position.set(0, top + height, 0);
  camera.rotation.set((-down * Math.PI) / 180, (turn * Math.PI) / 180, 0, 'YXZ');
  camera.updateMatrixWorld(true);
  return camera;
}

describe('the shadow map from high up', () => {
  it('covers the ground in the picture as far as it reaches, whichever way she looks', () => {
    let asked = 0;
    for (const height of [3, 10, 22, 36, 70]) {
      for (const down of [5, 25, 50, 85]) {
        for (const turn of [0, 77, 200]) {
          for (const aspect of [0.46, 1.76]) {
            const box = { centre: new Vector3(), half: SHADOW_AREA };
            const camera = eye(height, down, turn, aspect);
            fitShadowBox(camera, box);
            for (let x = -1; x <= 1; x += 0.25) {
              for (let y = -1; y <= 1; y += 0.25) {
                const ray = new Vector3(x, y, 0.5).unproject(camera).sub(camera.position).normalize();
                if (ray.y >= 0) continue;
                const across = (height * Math.hypot(ray.x, ray.z)) / -ray.y;
                if (across > reachOf(height)) continue;
                const along = Math.atan2(ray.x, ray.z);
                const spot = new Vector3(Math.sin(along) * across, box.centre.y, Math.cos(along) * across);
                asked += 1;
                // A tenth over: the picture's far edge is an arc, and the box is fitted to its two ends.
                expect(spot.distanceTo(box.centre), `${height} m up, ${down}° down, ${turn}° round, ${aspect}`).toBeLessThan(box.half * 1.1);
              }
            }
          }
        }
      }
    }
    expect(asked).toBeGreaterThan(2000);
  });

  it('is never smaller than on foot, and keeps its size as she turns', () => {
    const box = { centre: new Vector3(), half: SHADOW_AREA };
    const sizes = new Set<number>();
    for (let turn = 0; turn < 360; turn += 5) {
      fitShadowBox(eye(30, 20, turn, 1.76), box);
      expect(box.half).toBeGreaterThanOrEqual(SHADOW_AREA);
      sizes.add(box.half);
    }
    expect(sizes.size).toBe(1);
  });
});
