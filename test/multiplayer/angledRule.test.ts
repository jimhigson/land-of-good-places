import { describe, expect, it } from 'vitest';
import { AngledSplit } from '../../src/game/views/AngledSplit';
import { choosePane, CORNERS, cutRegion, LINE_ROOM, newRegion, ownerAt, paneIn, sideOf, straightNear, TURN_FASTEST, turnToward, wrapAngle } from '../../src/game/views/angledRule';

/**
 * **The angled split's arithmetic** (Jim, 1 Jan 2027: the line
 * *"perpendicular to the direction between the players"*, and *"each split
 * ... is guaranteed still to have at least one corner a hud can be put in"*).
 */

const W = 1280;
const H = 720;
const ANGLES = Array.from({ length: 720 }, (_, i) => -Math.PI + (i * Math.PI) / 360);

function area(points: Float64Array, count: number): number {
  let sum = 0;
  for (let i = 0; i < count; i += 1) {
    const j = (i + 1) % count;
    sum += points[2 * i]! * points[2 * j + 1]! - points[2 * j]! * points[2 * i + 1]!;
  }
  return Math.abs(sum) / 2;
}

describe('the angled split: each child\'s part of the screen', () => {
  it('is her half, exactly, when the line is straight up the screen', () => {
    const one = cutRegion(W, H, 0, 0, newRegion());
    const two = cutRegion(W, H, 0, 1, newRegion());
    expect(one.box).toEqual({ x: 0, y: 0, width: 640, height: 720 });
    expect(two.box).toEqual({ x: 640, y: 0, width: 640, height: 720 });
    expect(one.middle).toEqual({ x: 320, y: 360 });
    expect(two.middle).toEqual({ x: 960, y: 360 });
  });

  it('is half the screen at every angle, and the two never overlap', () => {
    for (const angle of ANGLES) {
      const one = cutRegion(W, H, angle, 0, newRegion());
      const two = cutRegion(W, H, angle, 1, newRegion());
      expect(area(one.points, one.count)).toBeCloseTo((W * H) / 2, 3);
      expect(area(two.points, two.count)).toBeCloseTo((W * H) / 2, 3);
      // Each child's middle is on her own side, and a fair way from the line.
      expect(ownerAt(one.middle.x, one.middle.y, W, H, angle)).toBe(0);
      expect(ownerAt(two.middle.x, two.middle.y, W, H, angle)).toBe(1);
      expect(-sideOf(one.middle.x, one.middle.y, W, H, angle)).toBeGreaterThan(H / 6);
    }
  });

  it('player two\'s part is on the side she is on', () => {
    // She is to the right and a little below: a place on the right is hers.
    const angle = Math.atan2(100, 400);
    expect(ownerAt(W - 10, H / 2, W, H, angle)).toBe(1);
    expect(ownerAt(10, H / 2, W, H, angle)).toBe(0);
    // She is above: the top is hers.
    expect(ownerAt(W / 2, 10, W, H, -Math.PI / 2)).toBe(1);
  });
});

describe('the angled split: a corner of the display for each child\'s pane', () => {
  it('every part holds a corner at every angle, and the pane in it is wholly hers', () => {
    let smallest = Infinity;
    for (const angle of ANGLES) {
      for (let player = 0; player < 2; player += 1) {
        const region = cutRegion(W, H, angle, player, newRegion());
        choosePane(W, H, angle, player, region);
        const { pane } = region;
        const [across, down] = CORNERS[region.corner]!;
        // In a corner of the display.
        expect(pane.x).toBe(across === 0 ? 0 : W - pane.width);
        expect(pane.y).toBe(down === 0 ? 0 : H - pane.height);
        // Every corner of it on her own side, clear of the line.
        for (const [cx, cy] of CORNERS) {
          const side = sideOf(pane.x + cx * pane.width, pane.y + cy * pane.height, W, H, angle) * (player === 0 ? -1 : 1);
          expect(side).toBeGreaterThanOrEqual(LINE_ROOM - 1e-6);
        }
        smallest = Math.min(smallest, pane.width * pane.height);
      }
    }
    // Never less than most of a quarter of the screen.
    expect(smallest).toBeGreaterThan((W * H) / 4 * 0.9);
  });

  it('is her whole half when the line is straight', () => {
    const out = { x: 0, y: 0, width: 0, height: 0 };
    paneIn(W, H, 0, 0, 0, out);
    expect(out.x).toBe(0);
    expect(out.height).toBe(720);
    expect(out.width).toBeGreaterThanOrEqual(640 - LINE_ROOM - 8);
  });

  it('keeps her corner while the line turns about the place where two are as good', () => {
    // The line is nearly corner to corner: player one's top left and bottom left panes are about the same size.
    const diagonal = Math.atan2(W, -H);
    const region = newRegion();
    let hops = 0;
    for (let i = 0; i < 400; i += 1) {
      const angle = diagonal + 0.03 * Math.sin(i / 7);
      cutRegion(W, H, angle, 0, region);
      if (choosePane(W, H, angle, 0, region) && i > 0) hops += 1;
    }
    expect(hops).toBe(0);
  });

  it('goes to another corner when hers is no longer hers', () => {
    const region = newRegion();
    choosePane(W, H, 0, 0, cutRegion(W, H, 0, 0, region));
    const had = region.corner;
    expect(CORNERS[had]![0]).toBe(0);
    // Player two goes round to the left: player one's part is the right-hand side now.
    choosePane(W, H, Math.PI, 0, cutRegion(W, H, Math.PI, 0, region));
    expect(CORNERS[region.corner]![0]).toBe(1);
  });
});

describe('the angled split: the turn', () => {
  it('goes the short way round, and never faster than it may', () => {
    const dt = 1 / 60;
    let angle = 3;
    const target = -3;
    let fastest = 0;
    for (let i = 0; i < 600; i += 1) {
      const next = turnToward(angle, target, dt, 0.35, TURN_FASTEST);
      fastest = Math.max(fastest, Math.abs(wrapAngle(next - angle)) / dt);
      angle = next;
    }
    expect(fastest).toBeLessThanOrEqual(TURN_FASTEST + 1e-9);
    expect(Math.abs(wrapAngle(angle - target))).toBeLessThan(0.001);
    // Through π, not back through nought: it never pointed the other way.
    expect(Math.abs(angle)).toBeGreaterThan(2.9);
  });

  it('the nearest straight line keeps player one on the side she is on', () => {
    expect(straightNear('columns', 0.7)).toBe(0);
    expect(straightNear('columns', 2.5)).toBe(Math.PI);
    expect(straightNear('rows', 0.7)).toBe(Math.PI / 2);
    expect(straightNear('rows', -0.7)).toBe(-Math.PI / 2);
  });

  it('turns straight for something that needs a rectangle, and says when it is there', () => {
    const split = new AngledSplit();
    const dt = 1 / 60;
    // Not on the screen yet: put where the children are.
    split.turn(W, H, 300, 300, true, false, false, false, dt);
    expect(split.angle).toBeCloseTo(Math.PI / 4, 6);
    expect(split.straight).toBe(false);
    let frames = 0;
    while (!split.straight && frames < 200) {
      split.turn(W, H, 300, 300, true, true, true, false, dt);
      frames += 1;
    }
    expect(split.straight).toBe(true);
    expect(split.angle).toBe(0);
    expect(split.flipped).toBe(false);
    // Eased, and soon: more than a frame, under half a second.
    expect(frames).toBeGreaterThan(3);
    expect(frames * dt).toBeLessThan(0.5);
    // And from the other side, player one keeps the right.
    split.turn(W, H, -300, 100, true, false, false, false, dt);
    for (let i = 0; i < 200; i += 1) split.turn(W, H, -300, 100, true, true, true, false, dt);
    expect(split.straight).toBe(true);
    expect(split.flipped).toBe(true);
  });

  it('does not turn for children who are close, and is the old split for a child who plays by touch alone', () => {
    const split = new AngledSplit();
    const dt = 1 / 60;
    split.turn(W, H, 300, 0, true, false, false, false, dt);
    for (let i = 0; i < 60; i += 1) split.turn(W, H, 0, 300, false, false, true, false, dt);
    expect(split.angle).toBe(0);
    split.turn(W, H, -300, 300, true, false, true, true, dt);
    expect(split.straight).toBe(true);
    expect(split.flipped).toBe(false);
    expect(split.angle).toBe(0);
  });

  it('a child is as big in her part of an angled screen as in her half of a straight one', () => {
    expect(AngledSplit.frameTimes(1280, 720)).toBeCloseTo(1, 6);
    // A tall phone's halves are one above the other, and show less than the whole screen's shape would.
    expect(AngledSplit.frameTimes(720, 1280)).toBeGreaterThan(1.2);
  });
});
