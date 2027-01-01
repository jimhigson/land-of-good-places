/**
 * **`pavingLegibility.ts` pinned on hand-built geometry**: ground whose answer is
 * known by construction, each threshold straddled from both sides. No park is
 * built. The ground is a 200 m disc round a plaza at the origin, no plots, no
 * railway unless a case puts one there. The thresholds are literals on purpose:
 * changing one means changing this file too, knowingly.
 */
import { describe, it, expect } from 'vitest';
import {
  needlessSteps,
  type DrawnEdge,
  type GroundPoint,
  type PavingGround,
} from '../../src/world/pavingLegibility.ts';

const ground = (overrides: Partial<PavingGround> = {}): PavingGround => ({
  plaza: { x: 0, z: 0 },
  plots: [],
  distanceToEdge: (x, z) => 200 - Math.hypot(x, z),
  railDistance: () => 1000,
  onBridge: () => false,
  nearBridgeStone: () => false,
  archFeet: [],
  ...overrides,
});

/** A polyline through `corners`, sampled every ~0.5 m as `drawnCentreLine` samples the built park. */
const polyline = (corners: readonly GroundPoint[]): GroundPoint[] => {
  const out: GroundPoint[] = [corners[0] as GroundPoint];
  for (let i = 1; i < corners.length; i += 1) {
    const a = corners[i - 1] as GroundPoint;
    const b = corners[i] as GroundPoint;
    const steps = Math.max(1, Math.ceil(Math.hypot(b[0] - a[0], b[1] - a[1]) / 0.5));
    for (let s = 1; s <= steps; s += 1) out.push([a[0] + ((b[0] - a[0]) * s) / steps, a[1] + ((b[1] - a[1]) * s) / steps]);
  }
  return out;
};

const edge = (name: string, corners: readonly GroundPoint[], backbone = false): DrawnEdge => ({
  name,
  backbone,
  halfWidth: 1.3,
  points: polyline(corners),
});

describe('needlessSteps (noPathStepsAsideForNothing)', () => {
  /** East along z = 40, aside by `leg` metres of north, and on east. */
  const aside = (leg: number): DrawnEdge => edge('a', [[20, 40], [40, 40], [40, 40 + leg], [70, 40 + leg]]);

  it('finds one step aside, and each of a flight of them', () => {
    expect(needlessSteps([aside(4)], ground())).toHaveLength(1);
    expect(needlessSteps([edge('a', [[20, 40], [40, 40], [40, 44], [44, 44], [44, 48], [70, 48]])], ground())).toHaveLength(3);
  });

  it('straddles the longest leg that is a step, 7.5 m', () => {
    expect(needlessSteps([aside(7.4)], ground())).toHaveLength(1);
    expect(needlessSteps([aside(7.6)], ground())).toEqual([]);
  });

  it('leaves alone a slanted run, one corner, and a way round three sides of something', () => {
    expect(needlessSteps([edge('a', [[20, 40], [38, 40], [42, 44], [70, 44]])], ground())).toEqual([]);
    expect(needlessSteps([edge('a', [[20, 40], [40, 40], [40, 70]])], ground())).toEqual([]);
    expect(needlessSteps([edge('a', [[20, 40], [40, 40], [40, 47], [20, 47]])], ground())).toEqual([]);
  });

  it('allows a step a plot calls for, and not one beside a plot out of the way', () => {
    const plot = (x: number, z: number) => ground({ plots: [{ id: 'p', x, z, halfX: 2, halfZ: 2 }] as unknown as PavingGround['plots'] });
    // The slanted run would come within a kerb and a strip of lawn of its corner.
    expect(needlessSteps([aside(6)], plot(43.2, 40.5))).toEqual([]);
    expect(needlessSteps([aside(6)], plot(60, 20))).toHaveLength(1);
  });

  it('allows one at a door, on a bridge, round the statue, and where another path would be left short', () => {
    expect(needlessSteps([edge('a', [[20, 40], [40, 40], [40, 44], [43, 44]])], ground())).toEqual([]);
    expect(needlessSteps([aside(4)], ground({ onBridge: () => true }))).toEqual([]);
    expect(needlessSteps([aside(4)], ground(), 50)).toEqual([]);
    expect(needlessSteps([aside(7), edge('b', [[40, 40], [40, 10]])], ground())).toEqual([]);
  });
});
