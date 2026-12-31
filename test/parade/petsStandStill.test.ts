import '../../scripts/headless-canvas.mjs';
import '../../scripts/lib/shopBodies.mts';
import { Quaternion, Vector3 } from 'three';
import { describe, expect, it } from 'vitest';
import { ParadeMember } from '../../src/entities/parade/ParadeMember.ts';
import { ALL_CATALOGUE_ITEMS, type ShopItem } from '../../src/world/building/shops/catalogue.ts';
import { walksInParade } from '../../src/state/store.ts';
import type { PetBedSpot } from '../../src/world/hotel/interior.ts';
import { modelOf } from '../../scripts/lib/lateModels.mts';

/**
 * Jim, 29 Dec 2026, on RiPika beside her at the wardrobe: *"look too into why
 * ripika is vibrating"*. Its size went down a step and back up again on
 * alternate frames, for ever, and so did every other follower's.
 *
 * So: everything that can follow her, where it has nothing to do but be there,
 * turned back on itself how many times a second? Read off the drawn root, at
 * the frame times of a phone, a 120 Hz screen and an uneven one.
 */
const SECONDS = 4;
/** Longer than it takes to grow in, with the follow spring settled too. */
const SETTLE = 3;
/** Nobody sees less: a hundredth of a millimetre on a metre of pet. */
const TINY = 1e-5;

const FRAMES: Readonly<Record<string, (frame: number) => number>> = {
  '60 a second': () => 1 / 60,
  '120 a second': () => 1 / 120,
  'uneven frames': (frame) => (frame % 5 === 0 ? 1 / 24 : 1 / 60),
};

const FOLLOWERS = ALL_CATALOGUE_ITEMS.filter((item) => walksInParade(item.kind));
const BED = { runUpX: 4, runUpY: 0, runUpZ: -2, cushionX: 4, cushionTop: 0.2, cushionZ: -3 } as PetBedSpot;
const SEAT = { x: 4, y: 0, z: -3, facing: 0.6, turn: new Quaternion().setFromAxisAngle(new Vector3(0, 1, 0), 0.6) }; // flat-ok: her pet's own frame, stood on nothing

const WAYS: Readonly<Record<string, (member: ParadeMember) => void>> = {
  'in the seat beside her': (member) => member.rideSeat(SEAT),
  'stood in her line': () => undefined,
  'asleep in its bed': (member) => member.goToBed(BED, member.bedSpot === null),
};

/** Times a second its place, turn or size (whichever does it most) goes one way and then the other, and the furthest it went in a frame. */
function backAndForth(item: ShopItem, stand: (member: ParadeMember) => void, frameTime: (frame: number) => number) {
  const member = new ParadeMember(`test:${item.id}`, item, modelOf(item));
  member.placeAt(4, 0, -3, 0.6);
  let last: number[] | null = null;
  const way: number[] = [];
  const turns: number[] = [];
  let furthest = 0;
  let now = 0;
  for (let frame = 0; now < SETTLE + SECONDS; frame += 1) {
    const dt = frameTime(frame);
    now += dt;
    stand(member);
    member.update(dt, now);
    if (now < SETTLE) continue;
    const { position, quaternion, scale } = member.root;
    const next = [...position.toArray(), ...quaternion.toArray(), ...scale.toArray()];
    next.forEach((value, index) => {
      const moved = value - (last?.[index] ?? value);
      if (Math.abs(moved) < TINY) return;
      furthest = Math.max(furthest, Math.abs(moved));
      if (way[index] === -Math.sign(moved)) turns[index] = (turns[index] ?? 0) + 1;
      way[index] = Math.sign(moved);
    });
    last = next;
  }
  const size = member.root.scale.x;
  member.dispose();
  return { turns: Math.max(0, ...turns.filter(Boolean)) / SECONDS, furthest, size };
}

describe('a pet with nothing to do stands still', () => {
  for (const [way, stand] of Object.entries(WAYS)) {
    for (const [rate, frameTime] of Object.entries(FRAMES)) {
      it(`${way}, ${rate}`, () => {
        const shaking: string[] = [];
        expect(FOLLOWERS.length).toBeGreaterThan(12);
        for (const item of FOLLOWERS) {
          const { turns, furthest, size } = backAndForth(item, stand, frameTime);
          expect(size, `${item.id} grew all the way in`).toBeCloseTo(1, 1);
          if (turns > 0) shaking.push(`${item.id}: back and forth ${turns.toFixed(1)} times a second, ${(furthest * 1000).toFixed(1)} mm a metre at once`);
        }
        expect(shaking).toEqual([]);
      });
    }
  }
});
