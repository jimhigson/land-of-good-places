import { Vector3 } from 'three';
import { expect, it } from 'vitest';
import type { CrowdBody } from '../../src/entities/npc/crowdBody';
import { segmentDistance } from '../../src/entities/parade/petFooting';
import { PetWander, type Surroundings } from '../../src/entities/parade/petWander';

/**
 * A scene's floor is hers and whoever she is with. A pet stood on it picks
 * somewhere off it and walks there; shoved off it on the way by somebody else
 * getting off, it used to walk on to that same spot, straight back through the
 * scene (`check:pet-personality`, 29 Dec 2026: a snake, for 0.67 s).
 */
const FRAME = 1 / 60;
const WIDE = 1.2;
const PACE = 3.5;
const onStage = (x: number, z: number, radius: number): boolean => segmentDistance(x, z, -2, 0, 2, 0) < WIDE + radius;

/** Open ground with nothing on it to walk into, and a scene's floor. */
function openGround(feet: Vector3, radius: number, stage: typeof onStage): { body: CrowdBody; around: Surroundings } {
  const body = {
    feet,
    body: { shape: { radius }, collider: null },
    shape: {},
    physics: { floorBelow: (_: unknown, x: number, y: number, z: number) => ({ x, y, z }), sweepClear: () => true, standsClear: () => true },
  };
  const around = {
    her: new Vector3(), way: { blocks: () => false }, stillFor: 5, walked: 0, herself: { id: 'her', kind: 'her', at: new Vector3(), radius: 0.4 },
    nearby: [], keepOff: null, keepClear: (x: number, z: number, r: number) => stage(x, z, r + 0.3), journeying: false, onStage: stage, fallenIn: 0, turn: true,
  };
  return { body: body as unknown as CrowdBody, around: around as unknown as Surroundings };
}

it('a pet pushed off a scene\'s floor does not walk back over it', () => {
  let pushed = 0;
  const back: string[] = [];
  for (let pet = 0; pet < 60; pet += 1) {
    const feet = new Vector3(-1 + (pet % 5) * 0.5, 0, 0.9);
    const radius = 0.22;
    const { body, around } = openGround(feet, radius, onStage);
    const wander = new PetWander(`pet-${pet}`, 'pet.snakeRainbow');
    for (let i = 0; i < 200 && wander.state !== 'walk'; i += 1) wander.stroll(FRAME, body, around, () => false);
    // Shoved off the side nearer us, whichever way it had set out: only the far side is through the scene.
    if (wander.spot.z > 0) continue;
    pushed += 1;
    feet.set(feet.x, 0, WIDE + radius + 0.02);
    for (let i = 0; i < 300; i += 1) {
      wander.stroll(FRAME, body, around, () => false);
      const far = Math.hypot(wander.spot.x - feet.x, wander.spot.z - feet.z);
      if (far > 1e-6) feet.addScaledVector(new Vector3().subVectors(wander.spot, feet).setY(0).normalize(), Math.min(far, PACE * FRAME));
      if (!onStage(feet.x, feet.z, radius)) continue;
      back.push(`pet ${pet} at ${feet.x.toFixed(2)}, ${feet.z.toFixed(2)} after ${(i * FRAME).toFixed(2)} s`);
      break;
    }
  }
  expect(pushed).toBeGreaterThan(15);
  expect(back).toEqual([]);
});

it('nor does one stood on it leave across the corner between its two arms', () => {
  // The camera, her, and whoever she is with: an L.
  const inTheL = (x: number, z: number, radius: number): boolean => Math.min(segmentDistance(x, z, 0, 0, 4, 0), segmentDistance(x, z, 0, 0, 0, 4)) < 0.8 + radius;
  const radius = 0.22;
  let walks = 0;
  const back: string[] = [];
  for (let pet = 0; pet < 80; pet += 1) {
    const feet = new Vector3(3.6, 0, 0.6);
    const { body, around } = openGround(feet, radius, inTheL);
    const wander = new PetWander(`pet-${pet}`, 'pet.snakeRainbow');
    for (let i = 0; i < 200 && wander.state !== 'walk'; i += 1) wander.stroll(FRAME, body, around, () => false);
    if (wander.state !== 'walk') continue;
    walks += 1;
    const to = wander.spot.clone();
    let off = false;
    for (let i = 1; i <= 200; i += 1) {
      const at = feet.clone().lerp(to, i / 200);
      if (!inTheL(at.x, at.z, radius)) off = true;
      else if (off) {
        back.push(`pet ${pet} to ${to.x.toFixed(2)}, ${to.z.toFixed(2)}`);
        break;
      }
    }
  }
  expect(walks).toBeGreaterThan(40);
  expect(back).toEqual([]);
});
