import type { Vector3 } from 'three';
import { angleDelta, lerp, smoothstep } from '../../core/mathUtils';
import { SKY_MIDDLE } from './picnicPlan';
import type { Shot } from './programme';

/** High enough to see over an umbrella right in front of the lens, metres. */
const OVER_UMBRELLAS = 4.3;

/**
 * **Where the camera is in every shot**, in the picnic area's own frame
 * (metres right, up, and towards the fireworks). Three kinds are the show —
 * drones among the bursts, the children's faces, and the sky over the
 * children's shoulders — between an opening that finds the picnic area as the
 * sun goes down and a farewell that pulls back from it.
 *
 * `u` is how far through the shot it is, 0..1; `eye` and `aim` are written in
 * place; the lens is returned, degrees. `park` is the middle of the park, in
 * the same frame. `umbrellas`, 0..1, is how far up the children's are: a camera
 * at their shoulders goes up with them, to look out over the cloths.
 */
export function frameShot(shot: Shot, u: number, eye: Vector3, aim: Vector3, park: Vector3, umbrellas = 0): number {
  const s = smoothstep(0, 1, u);
  switch (shot.kind) {
    case 'opening':
      // Over the area from behind and to one side, coming down towards their backs as night falls.
      eye.set(lerp(-15, -5, s), lerp(12, 5.2, s), lerp(-15, -11.5, s));
      aim.set(lerp(1, 0, s), lerp(0.5, 7, s), lerp(6, 14, s));
      return 52;
    case 'shoulder': {
      const lens = shoulder(shot.take, u, eye, aim);
      eye.y += umbrellas * Math.max(0, OVER_UMBRELLAS - eye.y);
      return lens;
    }
    case 'reaction':
      return reaction(shot.take, u, eye, aim);
    case 'drone': {
      const lens = drone(shot.take, u, eye, aim);
      overThePark(shot.take, park, eye, aim);
      return lens;
    }
    case 'farewell':
      // Up and back from the crowd, the whole sky over them and the park below it.
      eye.set(lerp(1.5, 7, s), lerp(4, 17, s), lerp(-9, -27, s));
      aim.set(0, lerp(14, 15, s), 40);
      return 60;
  }
}

function shoulder(take: number, u: number, eye: Vector3, aim: Vector3): number {
  switch (take) {
    case 0:
      eye.set(lerp(0.35, -0.35, u), 2.9, lerp(-3.4, -3.0, u));
      aim.set(0, 16.5, 40);
      return 62;
    case 1:
      eye.set(lerp(-3.4, -2.7, u), 2.85, -3.1);
      aim.set(0, 16.5, 42);
      return 60;
    case 2:
      eye.set(lerp(3.2, 2.4, u), 2.85, -3.1);
      aim.set(0, 16.5, 42);
      return 60;
    case 3:
      // Up at a picture in the sky: closer on it, the tops of their heads under it.
      eye.set(lerp(0.3, -0.3, u), 2.9, -3.2);
      aim.set(0, 18.8, 42);
      return 50;
    default:
      // The same from further back, so it does not jump after the shot before it: the whole crowd under the picture.
      eye.set(lerp(-4.2, -3.4, u), 5.6, -12);
      aim.set(0, 21, 42);
      return 47;
  }
}

function reaction(take: number, u: number, eye: Vector3, aim: Vector3): number {
  switch (take) {
    case 0:
      // All of them, from the front.
      eye.set(lerp(1.4, 0.4, u), 2.7, lerp(9.4, 8.4, u));
      aim.set(0, 1.0, 0); // flat-ok: the area's own frame
      return 46;
    case 1:
      // Her, and her pets in front of her.
      eye.set(lerp(-0.45, -0.25, u), 1.85, 3.1);
      aim.set(-0.6, 1.25, 1.0);
      return 62;
    case 2:
      // Along the front row, low.
      eye.set(lerp(-3.9, -3.2, u), 1.8, 6.2);
      aim.set(lerp(-1.4, -0.4, u), 1.2, 1.9);
      return 44;
    default:
      eye.set(lerp(3.5, 2.8, u), 2.1, lerp(6.6, 6.9, u));
      aim.set(lerp(0.8, 0, u), 1.15, 0.8);
      return 46;
  }
}

function drone(take: number, u: number, eye: Vector3, aim: Vector3): number {
  const { x, y, z } = SKY_MIDDLE;
  switch (take) {
    case 0: {
      // In from the side at the bursts' own height, looking down through them at the park.
      const a = lerp(-2.3, -1.45, u);
      eye.set(x + Math.sin(a) * 32, y + lerp(6, 10, u), z + Math.cos(a) * 32);
      aim.set(x, y - 9, z);
      return 62;
    }
    case 1: {
      // Round behind them, the picnic area's end of the park in sight.
      const a = lerp(0.9, -0.1, u);
      eye.set(x + Math.sin(a) * 34, y + lerp(9, 5, u), z + Math.cos(a) * 34);
      aim.set(x, y - 10, z - 6);
      return 64;
    }
    default: {
      // Straight through the middle of the finale.
      eye.set(x + lerp(-30, 8, u), y + lerp(12, 7, u), z + lerp(-26, -20, u));
      aim.set(x + lerp(2, 10, u), y - 8, z + 8);
      return 64;
    }
  }
}

/** The way each drone looks half-way through its shot, about up, 0 being on towards the fireworks. */
const DRONE_LOOKS = [1.27, -2.74, 0] as const;

/**
 * **A drone always has the park under its bursts.** Where the benches could
 * not face straight in (`site.ts`), the fireworks stand near the park's edge
 * and a drone looking its usual way would look out over the woods: its whole
 * path is turned about the middle of the sky until it looks in at the park.
 */
function overThePark(take: number, park: Vector3, eye: Vector3, aim: Vector3): void {
  const { x, z } = SKY_MIDDLE;
  const dx = park.x - x;
  const dz = park.z - z;
  const turn = angleDelta(DRONE_LOOKS[take] ?? 0, Math.atan2(dx, dz)) * smoothstep(12, 32, Math.hypot(dx, dz));
  const sin = Math.sin(turn);
  const cos = Math.cos(turn);
  for (const point of [eye, aim]) {
    const px = point.x - x;
    const pz = point.z - z;
    point.x = x + px * cos + pz * sin;
    point.z = z - px * sin + pz * cos;
  }
}
