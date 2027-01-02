import { describe, expect, it } from 'vitest';
import type { Engine } from '../../src/core/Engine';
import { IsoCamera } from '../../src/core/IsoCamera';
import { narrowed } from '../../src/core/pictureView';
import { outsideOwnView, PointerViews } from '../../src/game/session/pointerViews';
import { AngledSplit, splitAsked } from '../../src/game/views/AngledSplit';
import { regionSpot } from '../../src/game/views/findArrow';
import { GameViews } from '../../src/game/views/GameViews';
import { buttonsAcross, choosePane, CORNERS, hopPlace, cutRegion, LINE_ROOM, newRegion, ownerAt, paneIn, sideOf, straightNear, TURN_FASTEST, turnToward, wrapAngle } from '../../src/game/views/angledRule';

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

describe('the angled split: her buttons in her pane', () => {
  /** The sizes the style sheet gives them (`style.css`, `playerPane.css`), px at the smallest root size. */
  const PILL = 60;
  const IN = 20;
  const PAUSE = { size: 70, in: 17.5 };

  it('her row, her pause button and her hop button are never over each other, on a computer or a phone, at any angle', () => {
    const worst = new Map<string, string>();
    for (const [w, h] of [[W, H], [390, 844], [844, 390]] as const) {
      for (const player of [0, 1]) {
        const region = newRegion();
        for (const angle of ANGLES) {
          cutRegion(w, h, angle, player, region);
          choosePane(w, h, angle, player, region);
          const { pane, corner } = region;
          const right = corner === 1 || corner === 2;
          const down = corner >= 2;
          const across = buttonsAcross(pane.width, down);
          const columns = Math.max(1, across);
          const gap = across === 3 ? 25 : 10;
          const wide = columns * PILL + (columns - 1) * gap;
          const rows = Math.ceil(3 / columns);
          const tall = rows * PILL + (rows - 1) * gap;
          const hopSize = pane.height <= 205 ? 70 : pane.width <= 260 ? 85 : pane.height <= 460 ? 90 : 110;
          const place = hopPlace(corner, pane);
          const beside = !right || across === 0 ? 0 : down ? 117.5 : 90;
          const clear = across > 0 ? 0 : 95;
          const row = { x: right ? pane.width - IN - beside - wide : IN, y: down ? pane.height - IN - clear - tall : IN + clear, w: wide, h: tall };
          const pause = { x: pane.width - PAUSE.in - PAUSE.size, y: PAUSE.in, w: PAUSE.size, h: PAUSE.size };
          const hop = { x: place === 'left' ? 17.5 : pane.width - 17.5 - hopSize, y: place === 'up' ? 97.5 : pane.height - 17.5 - hopSize, w: hopSize, h: hopSize };
          for (const [one, other, name] of [[row, pause, 'row, pause'], [row, hop, 'row, hop'], [pause, hop, 'pause, hop']] as const) {
            const x = Math.min(one.x + one.w, other.x + other.w) - Math.max(one.x, other.x);
            const y = Math.min(one.y + one.h, other.y + other.h) - Math.max(one.y, other.y);
            if (x > 1 && y > 1) worst.set(`${name} ${w} ${corner}`, `${name}: ${w}x${h} at ${((angle * 180) / Math.PI).toFixed(1)}, child ${player}, corner ${corner}, pane ${pane.width}x${pane.height}, ${x.toFixed(0)}x${y.toFixed(0)}`);
          }
        }
      }
    }
    expect([...worst.values()]).toEqual([]);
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

describe('the angled split: the screen laid out by it', () => {
  function screen(split: 'straight' | 'angled' = 'angled') {
    const views = new GameViews({ width: W, height: H } as Engine, new IsoCamera(), () => null, false);
    views.addPlayer(new IsoCamera(), () => null, split);
    const canvas = { getBoundingClientRect: () => ({ left: 10, top: 20 }) } as unknown as HTMLCanvasElement;
    const pointers = new PointerViews(canvas, () => views);
    pointers.measure();
    return { views, pointers };
  }
  /** The line put where the way (`x`, `y`) between the children has it, and the screen laid out. */
  function lie(views: GameViews, x: number, y: number, rect = false): void {
    views.turn(x, y, true, rect, false, false, 1 / 60);
    views.arrange(false, false);
  }

  it('is asked for unless the link says straight', () => {
    expect(splitAsked('')).toBe('angled');
    expect(splitAsked('?players=2&split=angled')).toBe('angled');
    expect(splitAsked('?split=straight')).toBe('straight');
    expect(screen('straight').views.angle).toBeNull();
    expect(screen('angled').views.angle).not.toBeNull();
  });

  it('a finger or the mouse is the child\'s whose side of the line it is on', () => {
    const { views, pointers } = screen();
    // Player two is up and to the right.
    lie(views, 300, -300);
    expect(views.angled).not.toBeNull();
    // Top right is hers, bottom left player one's; both are measured over the whole screen.
    const hers = pointers.viewAt(10 + 1200, 20 + 60);
    expect(hers?.owner).toBe(1);
    expect(hers).toMatchObject({ left: 10, top: 20, width: W, height: H });
    expect(pointers.viewAt(10 + 60, 20 + 650)?.owner).toBe(0);
    // Top left and bottom right are each cut by the line: by the side, not by a rectangle.
    expect(pointers.viewAt(10 + 300, 20 + 100)?.owner).toBe(0);
    expect(pointers.viewAt(10 + 900, 20 + 100)?.owner).toBe(1);
    // Off the canvas is nobody's.
    expect(pointers.viewAt(5, 5)).toBeNull();
  });

  it('the mouse is player one\'s, and across the line it is outside her view', () => {
    const { views, pointers } = screen();
    lie(views, 300, -300);
    const ndc = (view: { left: number; top: number; width: number; height: number }, x: number, y: number) => ({ owner: 0, ndcX: ((x - view.left) / view.width) * 2 - 1, ndcY: -((y - view.top) / view.height) * 2 + 1 });
    const own = pointers.viewOf(0, 10 + 60, 20 + 650)!;
    expect(outsideOwnView(ndc(own, 10 + 60, 20 + 650))).toBe(false);
    const across = pointers.viewOf(0, 10 + 1200, 20 + 60)!;
    expect(outsideOwnView(ndc(across, 10 + 1200, 20 + 60))).toBe(true);
    // Each picture is laid over the whole screen: without the line, that place would be in her view.
    expect(outsideOwnView(ndc(pointers.viewOf(0)!, 10 + 1200, 20 + 60))).toBe(false);
  });

  it('straight for something that needs a rectangle: two halves, player one on the side she was', () => {
    const { views } = screen();
    lie(views, -300, 100, true);
    expect(views.angled).toBeNull();
    expect(views.layout.views).toEqual([
      { x: 640, y: 0, width: 640, height: 720 },
      { x: 0, y: 0, width: 640, height: 720 },
    ]);
    // Her map is about to open: it goes under her own half, on her side.
    expect(views.straightWith([false, true]).maps[1]).toEqual({ x: 0, y: 360, width: 640, height: 360 });
    lie(views, 300, 100, true);
    expect(views.layout.views[0]).toEqual({ x: 0, y: 0, width: 640, height: 720 });
  });

  it('only the part of a picture its box holds is chosen to draw: the narrowed lens', () => {
    const camera = new IsoCamera();
    camera.resize(W, H);
    const p = camera.camera.projectionMatrix.elements;
    // The right-hand half of the picture.
    const half = narrowed(p, [0, -1, 1, 1], new Float32Array(16));
    const clip = (m: ArrayLike<number>, x: number, y: number, z: number): [number, number] => {
      const w = m[3]! * x + m[7]! * y + m[11]! * z + m[15]!;
      return [(m[0]! * x + m[4]! * y + m[8]! * z + m[12]!) / w, (m[1]! * x + m[5]! * y + m[9]! * z + m[13]!) / w];
    };
    // A point in the middle of the whole picture is at the left edge of the half; one at its right edge stays there.
    expect(clip(half, 0, 0, -10)[0]).toBeCloseTo(-1, 5);
    const right = 10 / p[0]!;
    expect(clip(p, right, 0, -10)[0]).toBeCloseTo(1, 5);
    expect(clip(half, right, 0, -10)[0]).toBeCloseTo(1, 5);
    expect(clip(half, right / 2, 0, -10)[0]).toBeCloseTo(0, 5);
    expect(clip(half, 0, 1, -10)[1]).toBeCloseTo(clip(p, 0, 1, -10)[1], 5);
  });

  it('the badge that points to the other child sits at the line, on her own side', () => {
    const angle = Math.atan2(300, 300);
    const region = cutRegion(W, H, angle, 0, newRegion());
    const out = { x: 0, y: 0, angle: 0 };
    const toLine = -sideOf(region.middle.x, region.middle.y, W, H, angle);
    regionSpot(300, 300, region.middle.x, region.middle.y, W, H, toLine, Math.cos(angle), Math.sin(angle), 40, out);
    expect(ownerAt(out.x, out.y, W, H, angle)).toBe(0);
    expect(-sideOf(out.x, out.y, W, H, angle)).toBeCloseTo(40, 3);
    // Pointed at a door behind her, it sits at the screen's own edge.
    regionSpot(-300, -100, region.middle.x, region.middle.y, W, H, toLine, Math.cos(angle), Math.sin(angle), 40, out);
    expect(out.x).toBeCloseTo(40, 3);
    expect(ownerAt(out.x, out.y, W, H, angle)).toBe(0);
  });
});
