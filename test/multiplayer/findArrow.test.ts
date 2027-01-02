import { Vector3 } from 'three';
import { describe, expect, it } from 'vitest';
import { IsoCamera } from '../../src/core/IsoCamera';
import { clearOfHer, edgeSpot, seenIn, wayOnScreen, type EdgeSpot } from '../../src/game/views/findArrow';
import type { ViewRect } from '../../src/game/views/ViewLayout';
import { upAt } from '../../src/world/terrain';

const RECTS: readonly ViewRect[] = [
  { x: 0, y: 0, width: 640, height: 720 },
  { x: 640, y: 0, width: 640, height: 720 },
  { x: 0, y: 640, width: 720, height: 640 },
  { x: 640, y: 360, width: 640, height: 360 },
];
const INSET = 40;

function inside(spot: EdgeSpot, rect: ViewRect): boolean {
  const slack = 1e-6;
  return (
    spot.x >= rect.x + INSET - slack &&
    spot.x <= rect.x + rect.width - INSET + slack &&
    spot.y >= rect.y + INSET - slack &&
    spot.y <= rect.y + rect.height - INSET + slack
  );
}

describe('edgeSpot', () => {
  it('sits on the inset edge the ray meets, in all eight octants and to the four corners', () => {
    for (const rect of RECTS) {
      const cx = rect.x + rect.width / 2;
      const cy = rect.y + rect.height / 2;
      const ways: [number, number][] = [];
      for (let i = 0; i < 8; i += 1) ways.push([Math.cos((i * Math.PI) / 4 + 0.2), Math.sin((i * Math.PI) / 4 + 0.2)]);
      // Straight at each corner of the inset rectangle.
      for (const sx of [-1, 1]) for (const sy of [-1, 1]) ways.push([sx * (rect.width / 2 - INSET), sy * (rect.height / 2 - INSET)]);
      for (const [dx, dy] of ways) {
        const spot = edgeSpot(dx, dy, rect, INSET, { x: 0, y: 0, angle: 0 });
        expect(Number.isFinite(spot.x) && Number.isFinite(spot.y) && Number.isFinite(spot.angle)).toBe(true);
        expect(inside(spot, rect)).toBe(true);
        // On an edge: one of the two offsets is the whole half-size.
        const onSide = Math.abs(Math.abs(spot.x - cx) - (rect.width / 2 - INSET)) < 1e-6;
        const onEnd = Math.abs(Math.abs(spot.y - cy) - (rect.height / 2 - INSET)) < 1e-6;
        expect(onSide || onEnd).toBe(true);
        // And along the ray: the spot is the direction, made longer.
        expect(Math.abs((spot.x - cx) * dy - (spot.y - cy) * dx)).toBeLessThan(1e-6 * Math.hypot(dx, dy) * Math.hypot(rect.width, rect.height));
        expect((spot.x - cx) * dx + (spot.y - cy) * dy).toBeGreaterThan(0);
        expect(spot.angle).toBeCloseTo(Math.atan2(dy, dx), 9);
      }
    }
  });

  it('a corner is both edges at once', () => {
    const rect = RECTS[0]!;
    const spot = edgeSpot(rect.width / 2 - INSET, -(rect.height / 2 - INSET), rect, INSET, { x: 0, y: 0, angle: 0 });
    expect(spot.x).toBeCloseTo(rect.x + rect.width - INSET, 6);
    expect(spot.y).toBeCloseTo(rect.y + INSET, 6);
  });

  it('no direction at all is still a place: nothing is not a number', () => {
    for (const rect of RECTS) {
      for (const [dx, dy] of [[0, 0], [NaN, 1], [Infinity, 0]] as const) {
        const spot = edgeSpot(dx, dy, rect, INSET, { x: NaN, y: NaN, angle: NaN });
        expect(Number.isFinite(spot.x)).toBe(true);
        expect(Number.isFinite(spot.y)).toBe(true);
        expect(Number.isFinite(spot.angle)).toBe(true);
        expect(inside(spot, rect)).toBe(true);
      }
    }
  });
});

/** A follow camera aimed at the middle of the park, for a half of a 1280 by 720 screen. */
function aimed(): IsoCamera {
  const iso = new IsoCamera();
  iso.resize(640, 720);
  iso.snapTo(new Vector3(0, 0, 0));
  iso.camera.updateMatrixWorld(true);
  return iso;
}

describe('seenIn', () => {
  it('sees what the camera looks at, and not what is far to a side or behind the eye', () => {
    const iso = aimed();
    const { camera } = iso;
    expect(seenIn(camera, iso.focusPoint)).toBe(true);
    const right = new Vector3().setFromMatrixColumn(camera.matrixWorld, 0);
    const back = new Vector3().setFromMatrixColumn(camera.matrixWorld, 2);
    expect(seenIn(camera, iso.focusPoint.clone().addScaledVector(right, 200))).toBe(false);
    expect(seenIn(camera, iso.focusPoint.clone().addScaledVector(right, -200))).toBe(false);
    const eye = camera.getWorldPosition(new Vector3());
    expect(seenIn(camera, eye.clone().addScaledVector(back, 30))).toBe(false);
  });

  /** Counts, over a grid in the camera's own frame, where `seenIn` and `Vector3.project` agree. */
  function compare(iso: IsoCamera): { front: number; differ: number; behindProjectSays: number; behindSeen: number } {
    const { camera } = iso;
    const right = new Vector3().setFromMatrixColumn(camera.matrixWorld, 0);
    const up = new Vector3().setFromMatrixColumn(camera.matrixWorld, 1);
    const back = new Vector3().setFromMatrixColumn(camera.matrixWorld, 2);
    const eye = camera.getWorldPosition(new Vector3());
    const tally = { front: 0, differ: 0, behindProjectSays: 0, behindSeen: 0 };
    const point = new Vector3();
    const projected = new Vector3();
    for (const depth of [5, 20, 60, 140, -5, -20, -60]) {
      for (let i = -10; i <= 10; i += 1) {
        for (let j = -10; j <= 10; j += 1) {
          // A grid half as big again as the picture at that depth, each way: past its edge on every side.
          const wide = (Math.abs(depth) / camera.projectionMatrix.elements[0]!) * 1.5;
          const tall = (Math.abs(depth) / camera.projectionMatrix.elements[5]!) * 1.5;
          point.copy(eye).addScaledVector(back, -depth).addScaledVector(right, (i / 10) * wide).addScaledVector(up, (j / 10) * tall);
          projected.copy(point).project(camera);
          const byProject = Math.abs(projected.x) < 1 && Math.abs(projected.y) < 1;
          const seen = seenIn(camera, point);
          if (depth > 0) {
            tally.front += 1;
            // A point exactly on the edge may fall either way: none of this grid's is within 1e-9 of it.
            if (byProject !== seen && Math.abs(Math.abs(projected.x) - 1) > 1e-9 && Math.abs(Math.abs(projected.y) - 1) > 1e-9) tally.differ += 1;
          } else {
            if (byProject) tally.behindProjectSays += 1;
            if (seen) tally.behindSeen += 1;
          }
        }
      }
    }
    return tally;
  }

  it('agrees with Vector3.project in front of the eye, and never says yes behind it, where project does', () => {
    const tally = compare(aimed());
    expect(tally.front).toBe(4 * 21 * 21);
    expect(tally.differ).toBe(0);
    // The control: project really is wrong behind the eye, so the line above is not agreeing with nothing.
    expect(tally.behindProjectSays).toBeGreaterThan(50);
    expect(tally.behindSeen).toBe(0);
  });

  it('the same under a shifted frame', () => {
    const iso = aimed();
    iso.shiftFrame(0.3, 0);
    iso.camera.updateMatrixWorld(true);
    const tally = compare(iso);
    expect(tally.differ).toBe(0);
    expect(tally.behindProjectSays).toBeGreaterThan(50);
    expect(tally.behindSeen).toBe(0);
    // And the shift is real: the focus is no longer in the middle, so a point seen before is not now.
    const plain = aimed();
    const right = new Vector3().setFromMatrixColumn(plain.camera.matrixWorld, 0);
    let moved = 0;
    for (let i = -40; i <= 40; i += 1) {
      const point = plain.focusPoint.clone().addScaledVector(right, i);
      if (seenIn(plain.camera, point) !== seenIn(iso.camera, point)) moved += 1;
    }
    expect(moved).toBeGreaterThan(0);
  });

  it('an inset takes the edge of the picture off', () => {
    const iso = aimed();
    const right = new Vector3().setFromMatrixColumn(iso.camera.matrixWorld, 0);
    let onlyWithout = 0;
    for (let i = 0; i <= 400; i += 1) {
      const point = iso.focusPoint.clone().addScaledVector(right, i * 0.1);
      const whole = seenIn(iso.camera, point);
      const middle = seenIn(iso.camera, point, 0.1, 0.1);
      expect(middle && !whole).toBe(false);
      if (whole && !middle) onlyWithout += 1;
    }
    expect(onlyWithout).toBeGreaterThan(0);
  });
});

describe('wayOnScreen', () => {
  /** The angle of a way on the screen above level, degrees: 0 is straight along the screen's right or left. */
  const tilt = (way: { x: number; y: number }): number => (Math.atan2(-way.y, Math.abs(way.x)) * 180) / Math.PI;

  it('two children 150 m apart across the picture are level on the screen; the straight line between them is not', () => {
    const iso = aimed();
    const right = new Vector3().setFromMatrixColumn(iso.camera.matrixWorld, 0);
    const upAxis = new Vector3().setFromMatrixColumn(iso.camera.matrixWorld, 1);
    // Across the camera's forward, on the ball: she stands where the camera looks, the other 150 m to her right.
    const across = new Vector3(right.x, 0, right.z).normalize();
    const onBall = (metres: number): Vector3 => {
      const flat = across.clone().multiplyScalar(metres);
      // The point of the ball under (x, z): along the up there, the ball's radius from its middle.
      const up = upAt(flat.x, 0, flat.z);
      const radius = metres === 0 ? 0 : flat.length() / Math.hypot(up.x, up.z);
      return new Vector3(flat.x, up.y * radius - radius, flat.z);
    };
    const me = onBall(0);
    const her = onBall(150);
    const up = upAt(me.x, me.y, me.z);
    const way = { x: 0, y: 0 };
    expect(wayOnScreen(me, her, up, right, upAxis, way)).toBe(true);
    expect(way.x).toBeGreaterThan(0);
    expect(Math.abs(tilt(way))).toBeLessThan(1);
    // The control: the raw chord, with nothing taken off, points visibly down.
    const chord = her.clone().sub(me);
    const raw = { x: chord.dot(right), y: -chord.dot(upAxis) };
    process.stderr.write(`[findArrow] 150 m across the ball: flattened ${tilt(way).toFixed(2)} deg, raw chord ${tilt(raw).toFixed(2)} deg\n`);
    expect(Math.abs(tilt(raw))).toBeGreaterThan(Math.abs(tilt(way)) + 2);
  });

  it('the same place keeps the last answer', () => {
    const way = { x: 7, y: -3 };
    const here = new Vector3(4, 0, 4);
    // flat-ok: a made-up camera's basis handed to a pure function; no park is built.
    expect(wayOnScreen(here, new Vector3(4.01, 2, 4.01), new Vector3(0, 1, 0), new Vector3(1, 0, 0), new Vector3(0, 0, -1), way)).toBe(false);
    expect(way).toEqual({ x: 7, y: -3 });
  });

  it('down the screen is towards the camera', () => {
    const way = { x: 0, y: 0 };
    // Screen up is -z here: a target at +z is below her on the screen, so y is positive (a page's down).
    wayOnScreen(new Vector3(), new Vector3(0, 0, 5), new Vector3(0, 1, 0), new Vector3(1, 0, 0), new Vector3(0, 0, -1), way); // flat-ok: a made-up camera's basis, as above.
    expect(way.x).toBeCloseTo(0, 9);
    expect(way.y).toBeGreaterThan(0);
  });
});

describe('the badge and the child whose part of an angled screen it is in', () => {
  it('is never over her, and slides smoothly as the line turns', () => {
    let last: { x: number; y: number } | null = null;
    for (let i = 0; i <= 720; i += 1) {
      const angle = (i * Math.PI) / 360;
      // Her part's middle is this far from the line, near enough, at every turn of a 1280 x 720 screen.
      const reach = 110 + 130 * Math.cos(angle) ** 2;
      const spot = { x: 500 + Math.cos(angle) * reach, y: 300 + Math.sin(angle) * reach, angle };
      clearOfHer(spot, 500, 300, -Math.sin(angle), Math.cos(angle), 150);
      expect(Math.hypot(spot.x - 500, spot.y - 300)).toBeGreaterThanOrEqual(149.9);
      if (last) expect(Math.hypot(spot.x - last.x, spot.y - last.y), `at ${i / 2} degrees`).toBeLessThan(20); // flat-ok: pixels on the screen.
      last = { x: spot.x, y: spot.y };
    }
  });
});
