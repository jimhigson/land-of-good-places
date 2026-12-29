import { Box3, Mesh, Triangle, Vector3, type Group } from 'three';
import { expect, it } from 'vitest';
import { createKid, KID_HAND_RADIUS } from '../src/art/models/kid.ts';
import { readKeebKerbAsset } from '../src/minigames/keebKerb/glbAsset.ts';
import { createKeebKerbGlbFigure } from '../src/minigames/keebKerb/glbFigure.ts';
import keebKerbUrl from '../src/art/assets/keebKerb.glb?url';
import { modelBytes } from '../src/core/modelFile.ts';
import { outInMouth } from '../src/minigames/keebStories/bigMouth.ts';
import { stageDinner } from '../src/minigames/keebStories/dinner/stage.ts';
import { AT, MENUS, mouthOpen } from '../src/minigames/keebStories/dinner/script.ts';
import { LINED_UP, through } from '../src/minigames/keebStories/timetable.ts';

/**
 * Jim, 27 Dec 2026: *"the food fits in his mouth"*, and her biscuit *"should go
 * into the players hand"*. Measured on the dinner as it is played: every corner
 * of every dish as it crosses his lips, and her palms on the biscuit.
 */
const asset = await readKeebKerbAsset('hero', modelBytes(keebKerbUrl), { images: false });
const stage = (menu: (typeof MENUS)[number]) => stageDinner({ him: createKeebKerbGlbFigure(asset), her: createKid(), guests: [], calm: false, menu });
const corners = (thing: Group): Vector3[] => {
  const all: Vector3[] = [];
  thing.updateWorldMatrix(true, true);
  thing.traverse((object) => {
    if (!(object instanceof Mesh)) return;
    const position = object.geometry.getAttribute('position');
    for (let i = 0; i < position.count; i += 1) all.push(new Vector3().fromBufferAttribute(position, i).applyMatrix4(object.matrixWorld));
  });
  return all;
};

it.each(MENUS.map((menu, i) => [i, menu] as const))('everything on menu %i goes in through his open mouth', (_, menu) => {
  const dinner = stage(menu);
  let smallest = Infinity;
  let crossings = 0;
  for (const one of dinner.eaten) {
    for (let at = one.flight.from; at < one.flight.to; at += 1 / 120) {
      dinner.pose(at, 0);
      if (through(one.flight, at) < LINED_UP) continue;
      smallest = Math.min(smallest, one.small);
      const { mouth } = dinner;
      const open = mouthOpen(at, dinner.flights);
      const reach = corners(one.thing).map((corner) => corner.sub(mouth.middle));
      // Crossing: some of it out of him, some in.
      const deep = reach.map((corner) => corner.dot(mouth.out));
      if (Math.min(...deep) > 0 || Math.max(...deep) < 0) continue;
      crossings += 1;
      const furthest = Math.max(...reach.map((corner) => outInMouth(corner.dot(mouth.across) / (mouth.half.across * open), corner.dot(mouth.up) / (mouth.half.up * open))));
      expect(furthest, `${one.thing.name} at ${at.toFixed(2)} s, out in a mouth of 1`).toBeLessThanOrEqual(1);
    }
    dinner.pose(one.flight.to, 0);
    expect(one.thing.visible, `${one.thing.name} is gone`).toBe(false);
  }
  expect(crossings).toBeGreaterThan(dinner.eaten.length * 5);
  // Not by shrinking it to a crumb.
  expect(smallest).toBeGreaterThan(0.3);
  dinner.dispose();
});

it('puts her half of the biscuit in her hands, and holds it there until it is eaten', () => {
  const dinner = stage(MENUS[0]);
  const triangle = new Triangle();
  const near = new Vector3();
  const centre = new Vector3();
  let measured = 0;
  for (let at = AT.caught; at < AT.cheer - 0.1; at += 0.05) {
    dinner.pose(at, 0);
    if (!dinner.hers.visible) continue;
    const all: Vector3[][] = [];
    dinner.hers.updateWorldMatrix(true, true);
    dinner.hers.traverse((object) => {
      if (!(object instanceof Mesh)) return;
      const { index } = object.geometry;
      const position = object.geometry.getAttribute('position');
      for (let i = 0; i < index!.count; i += 3) all.push([0, 1, 2].map((k) => new Vector3().fromBufferAttribute(position, index!.getX(i + k)).applyMatrix4(object.matrixWorld)));
    });
    for (const side of ['hand-l', 'hand-r']) {
      new Box3().setFromObject(dinner.her.root.getObjectByName(side)!).getCenter(centre);
      let gap = Infinity;
      for (const [a, b, c] of all) gap = Math.min(gap, triangle.set(a!, b!, c!).closestPointToPoint(centre, near).distanceTo(centre));
      expect(gap, `${side} at ${at.toFixed(2)} s: from the middle of her hand to the biscuit`).toBeLessThanOrEqual(KID_HAND_RADIUS);
      expect(gap, `${side} at ${at.toFixed(2)} s: the biscuit is not through her hand`).toBeGreaterThan(KID_HAND_RADIUS * 0.5);
      measured += 1;
    }
  }
  expect(measured).toBeGreaterThan(40);
  dinner.dispose();
});
