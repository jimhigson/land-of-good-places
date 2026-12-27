import { describe, expect, it } from 'vitest';
import { Box3, Raycaster, Vector3, type Mesh } from 'three';
import { BookBody } from '../../src/world/library/reader/bookBody.ts';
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

/**
 * **The cover is one piece**: board, spine, board. The spine once blinked out
 * whenever the book was open, since only its far side was drawn.
 */
describe('the cover of a book', () => {
  const PAGE = 0.6;
  /** Every corner of it, in the book's own frame. */
  const corners = (mesh: Mesh): Vector3[] => {
    mesh.updateWorldMatrix(true, false);
    const position = mesh.geometry.getAttribute('position');
    return Array.from({ length: position.count }, (_, i) => new Vector3().fromBufferAttribute(position, i).applyMatrix4(mesh.matrixWorld));
  };
  const cases = [5, 60].flatMap((sheets) => [0, 0.1, 0.5, 0.9, 1].flatMap((read) => [-1, -0.6, -0.2, 0, 0.3, 1].map((shut) => [sheets, read, shut] as const)));

  it.each(cases)('is joined and drawn from board to board (%i sheets, %f read, %f shut)', (sheets, read, shut) => {
    const body = new BookBody(0x229944, sheets, PAGE);
    body.bed(body.heightOf(read), body.heightOf(1 - read), 'rest');
    body.swing(shut);
    body.root.updateMatrixWorld(true);
    const { spineMesh } = body;
    expect(spineMesh.visible).toBe(true);
    // Its two edges are inside the boards it joins, which are as tall as it is.
    const spine = corners(spineMesh);
    for (const which of ['front', 'back'] as const) {
      const board = body.board(which);
      const box = new Box3().setFromBufferAttribute(board.geometry.getAttribute('position') as never).expandByScalar(1e-4);
      const inside = spine.filter((each) => box.containsPoint(board.worldToLocal(each.clone())));
      expect(new Set(inside.map((each) => each.y.toFixed(4))).size, `${which}: joined at the head and at the foot`).toBe(2);
    }
    // Every side of it faces outwards, so that what is seen of it is drawn: its faces wind round a volume, not round the outside of one.
    const middle = new Box3().setFromPoints(spine).getCenter(new Vector3()); // flat-ok: a book's own frame
    const order = spineMesh.geometry.getIndex()!;
    let volume = 0;
    for (let i = 0; i < order.count; i += 3) {
      const [a, b, c] = [0, 1, 2].map((k) => spine[order.getX(i + k)]!.clone().sub(middle)) as [Vector3, Vector3, Vector3];
      volume += a.dot(b.cross(c)) / 6;
    }
    expect(volume).toBeGreaterThan(1e-6);
    const tall = new Box3().setFromPoints(spine);
    expect(tall.min.y).toBeCloseTo(new Box3().setFromPoints(corners(body.board('back'))).min.y, 3); // flat-ok: a book's own frame
    // Looked at from in front where it shows past the pages, there is cover at every step from the one board to the other.
    if (shut === 0) {
      const xs = spine.map((each) => each.x);
      const [from, to] = [Math.min(...xs) - 0.01, Math.max(...xs) + 0.01];
      for (const y of [tall.min.y + 0.006, tall.max.y - 0.006]) { // flat-ok: a book's own frame
        for (let i = 0; i <= 40; i += 1) {
          const ray = new Raycaster(new Vector3(from + ((to - from) * i) / 40, y, 3), new Vector3(0, 0, -1));
          expect(ray.intersectObjects([spineMesh, body.board('front'), body.board('back')], false).length, `${i} of 40 across, at ${y.toFixed(3)}`).toBeGreaterThan(0);
        }
      }
    }
    body.dispose();
  });
});
