import type { Vector3 } from 'three';
import { lerp, smoothstep } from '../../core/mathUtils';
import { SKY_MIDDLE, type Shot } from './programme';

/**
 * **Where the camera is in every shot**, in the picnic area's own frame
 * (metres right, up, and towards the fireworks). Three kinds are the show —
 * drones among the bursts, the children's faces, and the sky over the
 * children's shoulders — between an opening that finds the picnic area as the
 * sun goes down and a farewell that pulls back from it.
 *
 * `u` is how far through the shot it is, 0..1; `eye` and `aim` are written in
 * place; the lens is returned, degrees.
 */
export function frameShot(shot: Shot, u: number, eye: Vector3, aim: Vector3): number {
  const s = smoothstep(0, 1, u);
  switch (shot.kind) {
    case 'opening':
      // Over the area from behind and to one side, coming down towards their backs as night falls.
      eye.set(lerp(-15, -5, s), lerp(12, 5.2, s), lerp(-15, -11.5, s));
      aim.set(lerp(1, 0, s), lerp(0.5, 7, s), lerp(6, 14, s));
      return 52;
    case 'shoulder':
      return shoulder(shot.take, u, eye, aim);
    case 'reaction':
      return reaction(shot.take, u, eye, aim);
    case 'drone':
      return drone(shot.take, u, eye, aim);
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
    default:
      eye.set(lerp(3.2, 2.4, u), 2.85, -3.1);
      aim.set(0, 16.5, 42);
      return 60;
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
      eye.set(lerp(0.02, -0.16, u), 1.9, 3.2);
      aim.set(0.25, 1.15, 1.0);
      return 58;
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
