import { describe, expect, it } from 'vitest';
import { Group, MathUtils, Object3D, PerspectiveCamera, Quaternion, Vector3 } from 'three';
import { createKid, KID_HAND_DROP } from '../../src/art/models/kid';
import { phoneHand, reachForPhone, type ArmRig } from '../../src/selfie/phoneArm';

/** Her arm out to the phone (`selfie/phoneArm.ts`), solved from wherever the lens is. */

const child = (wheelchair: boolean): { group: Group; rig: ArmRig } => {
  const kid = createKid({ wheelchair });
  const group = new Group();
  group.add(kid.root);
  // On a slope, turned, out in the park.
  group.position.set(12, 3, -40);
  group.quaternion.setFromAxisAngle(new Vector3(1, 0.4, 0.2).normalize(), 0.35);
  group.updateMatrixWorld(true);
  return { group, rig: { body: kid.body, head: kid.head, leftArm: kid.limbs.leftArm, rightArm: kid.limbs.rightArm, holdAnchor: kid.holdAnchor } };
};

/** A lens this far to the side, up over her feet, and in front of her, looking at her face. */
const lensAt = (group: Group, x: number, y: number, z: number): PerspectiveCamera => {
  const lens = new PerspectiveCamera();
  lens.up.set(0, 1, 0).applyQuaternion(group.quaternion); // flat-ok: her own frame's up, turned into the world
  lens.position.copy(group.localToWorld(new Vector3(x, y, z)));
  lens.lookAt(group.localToWorld(new Vector3(0, 1.5, 0)));
  lens.updateMatrixWorld(true);
  return lens;
};

const posesOf = (rig: ArmRig): number[] =>
  [rig.body, rig.head, rig.leftArm, rig.rightArm, ...rig.leftArm.children, ...rig.rightArm.children].flatMap((o) => [...o.position.toArray(), ...o.quaternion.toArray(), ...o.scale.toArray()]);

describe('her arm in a selfie', () => {
  for (const wheelchair of [false, true]) {
    for (const side of [1, -1] as const) {
      for (const [x, y, z] of [[-0.16 * side, 1.62, 1.25], [-0.16 * side, 1.62, 1.05], [0.15 * side, 1.75, 1.2], [0, 1.4, 1.1]] as const) {
        it(`points at the lens, which is the phone's: ${wheelchair ? 'wheelchair, ' : ''}${side > 0 ? 'right' : 'left'} arm, lens at ${x}, ${y}, ${z}`, () => {
          const { group, rig } = child(wheelchair);
          const lens = lensAt(group, x, y, z);
          const phone = new Object3D();
          const kept: { o: Object3D; p: Vector3; q: Quaternion; s: Vector3 }[] = [];
          const before = posesOf(rig);
          reachForPhone(rig, side, lens, phone, 1, wheelchair, (o) => kept.push({ o, p: o.position.clone(), q: o.quaternion.clone(), s: o.scale.clone() }));
          group.updateMatrixWorld(true);

          expect(phone.position.distanceTo(lens.position)).toBeLessThan(1e-4);
          expect(phone.quaternion.angleTo(lens.quaternion)).toBeLessThan(1e-3);

          const arm = side > 0 ? rig.rightArm : rig.leftArm;
          const shoulder = arm.getWorldPosition(new Vector3());
          const hand = arm.localToWorld(new Vector3(0, -KID_HAND_DROP, 0));
          const along = hand.clone().sub(shoulder);
          const toLens = lens.position.clone().sub(shoulder);
          // The lens is at the phone's top and her fist round its bottom, 0.29 m under it.
          expect(MathUtils.radToDeg(along.angleTo(toLens))).toBeLessThan(18);
          expect(hand.distanceTo(lens.position)).toBeLessThan(0.3);
          // No rubber arm: by eye, this is as long as it still looks like hers.
          expect(along.length()).toBeLessThan(1.4);
          // The other arm is as it was; and all of it goes back.
          const other = side > 0 ? rig.leftArm : rig.rightArm;
          expect(kept.some(({ o }) => o === other)).toBe(false);
          rig.head.quaternion.identity();
          for (const { o, p, q, s } of kept) {
            o.position.copy(p);
            o.quaternion.copy(q);
            o.scale.copy(s);
          }
          const after = posesOf(rig);
          // Her head is the selfie's own to put back (`Selfie.pose` keeps it first).
          const head = [7 + 3, 7 + 3 + 10];
          before.forEach((value, i) => {
            if (i < head[0]! || i >= head[1]!) expect(after[i]).toBeCloseTo(value, 6);
          });
        });
      }
    }
  }

  it('leaves her as she was before it starts, but for a phone too small to see', () => {
    const { group, rig } = child(false);
    const before = posesOf(rig);
    const phone = new Object3D();
    reachForPhone(rig, 1, lensAt(group, 0, 1.6, 1.2), phone, 0, false, () => {});
    posesOf(rig).forEach((value, i) => expect(value).toBeCloseTo(before[i]!, 6));
    expect(phone.scale.x).toBeLessThan(0.01);
  });

  it('takes the free hand, the right when neither or both are', () => {
    expect([phoneHand(false, false), phoneHand(true, false), phoneHand(false, true), phoneHand(true, true)]).toEqual([1, -1, 1, 1]);
  });
});
