import { describe, expect, it } from 'vitest';
import { Matrix4, Vector3 } from 'three';
import { DrawnPlate } from '../../src/world/drawnPlate.ts';

/**
 * `DrawnPlate` (#832) — a walk surface read off the matrix a floor is drawn
 * with, without a park: the plane of its drawn top, over its drawn rectangle
 * only. The station deck and the carriage floor ask it (`ParkTrain`,
 * `station.ts`). It reads no collision world, so it outlives the one the rest
 * of `drawnSolids.test.ts` was written against; it lives here until the
 * plate itself does.
 */

const DEG = Math.PI / 180;

describe('DrawnPlate: a floor read off its drawing', () => {
  it('is the plane of the drawn top, over the drawn rectangle only', () => {
    const lean = 22 * DEG;
    const drawing = new Matrix4().makeRotationY(0.7).premultiply(new Matrix4().makeRotationZ(-lean)).setPosition(10, 2, -4);
    const plate = new DrawnPlate(drawing, { halfX: 6, halfZ: 2, top: 0.4 });
    for (const [lx, lz] of [
      [0, 0],
      [5.9, 1.9],
      [-5.9, -1.9],
      [3, -1],
    ] as const) {
      const p = new Vector3(lx, 0.4, lz).applyMatrix4(drawing);
      expect(plate.covers(p.x, p.z)).toBe(true);
      expect(plate.surfaceYAt(p.x, p.z)).toBeCloseTo(p.y, 9);
    }
    for (const [lx, lz] of [
      [6.1, 0],
      [0, 2.1],
      [-6.1, 1],
    ] as const) {
      const p = new Vector3(lx, 0.4, lz).applyMatrix4(drawing);
      expect(plate.covers(p.x, p.z)).toBe(false);
    }
  });

  it('follows a drawing that moves', () => {
    const drawing = new Matrix4().makeTranslation(0, 1, 0);
    const plate = new DrawnPlate(() => drawing, { halfX: 1, halfZ: 1, top: 0.5 });
    expect(plate.surfaceYAt(0, 0)).toBeCloseTo(1.5, 12);
    drawing.makeRotationX(10 * DEG).setPosition(20, 3, 0);
    expect(plate.covers(0, 0)).toBe(false);
    expect(plate.covers(20, 0)).toBe(true);
    expect(plate.surfaceY).toBeCloseTo(3 + 0.5 * Math.cos(10 * DEG), 12);
  });
});
