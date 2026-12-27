import { describe, expect, it } from 'vitest';
import { Binding, type BindingPose } from '../../src/world/library/reader/binding.ts';

/** **Does an open book sit the way its pages' weight would have it?** (`binding.ts`) */

const BOARD = 0.5;
const book = (left: number): Binding => {
  const made = new Binding(0.1, BOARD);
  made.settle(left, 1 - left);
  return made;
};
const outerEdge = (side: BindingPose['left']): number => side.hingeZ - BOARD * Math.sin(side.slope);

/** Riffles from the first page to the last in 1.1 seconds, at `hz` frames a second, and goes on for `after`. */
function riffled(hz: number, after: number): { binding: Binding; poses: BindingPose[] } {
  const binding = book(0);
  const poses: BindingPose[] = [];
  for (let frame = 1; frame <= Math.round((1.1 + after) * hz); frame += 1) {
    const share = Math.min(1, frame / hz / 1.1);
    binding.step(1 / hz, share, 1 - share);
    poses.push(binding.pose());
  }
  return { binding, poses };
}

describe('an open book on its binding', () => {
  it('stands its spine against the thick side, lies flat in the middle, and is mirrored at the end', () => {
    const [start, middle, end] = [book(0.02).pose(), book(0.5).pose(), book(0.98).pose()];
    expect(start.lean).toBeGreaterThan(0.6);
    expect(start.left.slope).toBeGreaterThan(0.1);
    expect(Math.abs(start.right.slope)).toBeLessThan(0.005);
    expect(middle.lean).toBeCloseTo(0, 3);
    expect(middle.left.slope).toBeLessThan(0.01);
    expect(middle.right.slope).toBeCloseTo(middle.left.slope, 4);
    expect(end.lean).toBeCloseTo(-start.lean, 3);
    expect(end.right.slope).toBeCloseTo(start.left.slope, 3);
    expect(end.left.hingeZ).toBeCloseTo(start.right.hingeZ, 4);
  });

  it('gives by a hair for one page, and rocks over for a riffle', () => {
    const before = book(0.3);
    const lean = before.pose().lean;
    before.step(1 / 60, 0.305, 0.695);
    for (let i = 0; i < 60; i += 1) before.step(1 / 60, 0.305, 0.695);
    const moved = Math.abs(before.pose().lean - lean);
    expect(moved).toBeGreaterThan(0.001);
    expect(moved).toBeLessThan(0.03);
    const { poses } = riffled(60, 1);
    expect(Math.min(...poses.map((pose) => pose.lean)), 'it goes a little past, and beds back').toBeLessThan(poses.at(-1)!.lean - 0.01);
  });

  it('is at rest within a second, and stays exactly there', () => {
    const { binding } = riffled(60, 1);
    expect(binding.still).toBe(true);
    const rest = binding.pose();
    for (let i = 0; i < 100; i += 1) binding.step(1 / 60, 1, 0);
    expect(binding.pose()).toEqual(rest);
    const opened = book(0);
    opened.hold(1);
    expect(opened.still).toBe(false);
    for (let i = 0; i < 60; i += 1) opened.step(1 / 60, 0, 1);
    expect(opened.still).toBe(true);
  });

  it('goes the same way at 30 frames a second and at 120', () => {
    const [slow, fast] = [riffled(30, 1).poses, riffled(120, 1).poses];
    slow.forEach((pose, index) => {
      const other = fast[index * 4 + 3]!;
      expect(Math.abs(pose.lean - other.lean), `lean, frame ${index}`).toBeLessThan(0.01);
      for (const side of ['left', 'right'] as const) expect(Math.abs(pose[side].slope - other[side].slope), `${side}, frame ${index}`).toBeLessThan(0.003);
    });
  });

  it('is found at rest after a hidden tab, and never flies off', () => {
    const binding = book(0);
    binding.step(40, 1, 0);
    expect(binding.still).toBe(true);
    expect(binding.pose().lean).toBeCloseTo(book(1).pose().lean, 3);
    for (const dt of [0.24, 0.001, 0.2, 0.0001, 0.1]) {
      binding.step(dt, 0, 1);
      expect(Math.abs(binding.pose().lean)).toBeLessThan(1.4);
    }
  });

  it('never puts a board or a hinge through the table, whatever the pages do', () => {
    const all = [...riffled(60, 1).poses];
    const binding = book(0.5);
    binding.knock('left', 1.6);
    for (let i = 0; i < 400; i += 1) {
      const left = (Math.floor(i / 7) * 0.37) % 1;
      binding.step(1 / 60, left, 1 - left);
      all.push(binding.pose());
    }
    for (const pose of all) {
      for (const side of [pose.left, pose.right]) {
        expect(side.hingeZ).toBeGreaterThanOrEqual(0);
        expect(outerEdge(side)).toBeGreaterThanOrEqual(-1e-9);
      }
    }
  });
});
