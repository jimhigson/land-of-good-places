import '../../scripts/headless-dom.mjs';
import { Group, PerspectiveCamera } from 'three';
import { describe, expect, it } from 'vitest';
import type { FrameContext } from '../../src/core/types';
import { ActionChips, keepOutOfCorner } from '../../src/ui/ActionChips';
import type { ScreenRect } from '../../src/ui/LabelManager';
import type { InteractZone, ZoneAction } from '../../src/world/interact';
import type { Selection } from '../../src/world/Selection';

/**
 * **Player one's chips keep to her own half.** Found by running it, 1 Jan
 * 2027: with two pictures and the line between them at x = 640, a thing near
 * the line had its "Invite to join" chip from 500 to 734, 94 px of it over
 * the other child's picture. The row was placed and kept inside the whole
 * window, not her half.
 *
 * The real `ActionChips`, on a stand-in page 1280 x 720 and a row 234 px
 * wide (the width measured in the game).
 */

const ROW = 234;
const ROW_HEIGHT = 44;
const SEAM = 640;

function rig(bounds: { x: number; y: number; width: number; height: number } | null, aspect: number) {
  const camera = new PerspectiveCamera(40, aspect, 0.1, 100);
  camera.position.set(0, 0, 10);
  camera.lookAt(0, 0, 0);
  camera.updateMatrixWorld();
  camera.updateProjectionMatrix();
  const zone = { id: 'thing', label: 'Thing', x: 0, y: 0, z: 0, chipY: 0, pickRadius: 1, standX: 0, standZ: 0 } as unknown as InteractZone;
  const actions: ZoneAction[] = [{ id: 'go', label: 'Invite to join', run: () => undefined }];
  const selection = { selected: zone as InteractZone | null, actions, inReach: false, commit: () => undefined };
  const host = document.createElement('div');
  // Nobody to keep clear of: the row's place is the thing's and the edges' alone.
  const her = { group: Object.assign(new Group(), { visible: false }), topHeight: 1.6 };
  const chips = new ActionChips(host, selection as unknown as Selection, () => camera, () => false, her as never);
  const root = (host as unknown as { children: { children: { getBoundingClientRect(): object }[]; style: { transform: string } }[] }).children[0]!;
  root.children[0]!.getBoundingClientRect = () => ({ left: 0, top: 0, width: ROW, height: ROW_HEIGHT, right: ROW, bottom: ROW_HEIGHT });
  chips.bounds = bounds;
  return {
    chips,
    /** The thing, so far across her picture: -1 its left edge, 1 its right. */
    put(across: number): void {
      const halfWidth = Math.tan((40 * Math.PI) / 360) * 10 * aspect;
      (zone as { x: number }).x = across * halfWidth;
    },
    /** Where the row is on the page: its left and right edges, its foot, px. */
    box(): { left: number; right: number; bottom: number } {
      chips.update({} as FrameContext);
      const [, x, y] = /translate\(-50%, -100%\) translate\(([-\d.]+)px, ([-\d.]+)px\)/.exec(root.style.transform)!;
      return { left: Number(x) - ROW / 2, right: Number(x) + ROW / 2, bottom: Number(y) };
    },
  };
}

describe("player one's chips, with a picture each", () => {
  it('a thing at the line between the pictures: the whole row is on her side of it', () => {
    const left = rig({ x: 0, y: 0, width: SEAM, height: 720 }, SEAM / 720);
    for (const across of [0.6, 0.8, 0.95, 1]) {
      left.put(across);
      const box = left.box();
      expect(box.right, `thing ${across} of the way to the line`).toBeLessThanOrEqual(SEAM);
      expect(box.left).toBeGreaterThanOrEqual(0);
    }
  });

  it('a thing in the middle of her half has its chip over it: the middle of the half, not of the window', () => {
    const left = rig({ x: 0, y: 0, width: SEAM, height: 720 }, SEAM / 720);
    left.put(0);
    const box = left.box();
    expect((box.left + box.right) / 2).toBeCloseTo(SEAM / 2, 0);
    expect(box.bottom).toBeCloseTo(360, 0);
  });

  it('a half that is not at the corner of the page (the right, the lower): the row is in it', () => {
    const right = rig({ x: SEAM, y: 0, width: SEAM, height: 720 }, SEAM / 720);
    right.put(-1);
    expect(right.box().left).toBeGreaterThanOrEqual(SEAM);
    right.put(0);
    const box = right.box();
    expect((box.left + box.right) / 2).toBeCloseTo(SEAM + SEAM / 2, 0);

    const lower = rig({ x: 0, y: 360, width: 1280, height: 360 }, 1280 / 360);
    lower.put(0);
    expect(lower.box().bottom).toBeCloseTo(360 + 180, 0);
  });

  it('what the label manager is told is in her own picture, as every other label of it is', () => {
    const right = rig({ x: SEAM, y: 0, width: SEAM, height: 720 }, SEAM / 720);
    right.put(0);
    right.box();
    const rect: ScreenRect = { left: 0, top: 0, right: 0, bottom: 0 };
    expect(right.chips.measure({ camera: null as never, width: SEAM, height: 720 }, rect)).toBe(true);
    expect((rect.left + rect.right) / 2).toBeCloseTo(SEAM / 2, 0);
  });

  it('one player: the whole page, as ever', () => {
    const whole = rig(null, 1280 / 720);
    whole.put(0);
    const box = whole.box();
    expect((box.left + box.right) / 2).toBeCloseTo(640, 0);
    whole.put(0.95);
    expect(whole.box().right).toBeLessThanOrEqual(1280);
    expect(whole.box().right).toBeGreaterThan(1200);
  });
});

/**
 * **Both children on one train, one full-screen picture** (branch
 * `mp/s2-rides`; found by playing it, 1 Jan 2027: player two had no "Get
 * off" chip there). A thing has one label, and a riding child's chips sit at
 * the bottom middle: two rows for the same platform were one row, in the
 * same place.
 *
 * Seen red with `rideHome` (then `home`) not looked at ("expected 640 to be close to
 * 320"), and with `beside` not looked at ("expected 'train-station-1' not to
 * be 'train-station-1'").
 */
describe('two children on one ride in one picture: a chip each', () => {
  const riding = (home: number) => {
    const camera = new PerspectiveCamera(40, 1280 / 720, 0.1, 100);
    const zone = { id: 'train-station-1', label: 'Platform', x: 0, y: 0, z: 0, pickRadius: 1 } as unknown as InteractZone;
    const actions: ZoneAction[] = [{ id: 'go', label: 'Get off', run: () => undefined }];
    const selection = { selected: zone as InteractZone | null, actions, inReach: false, commit: () => undefined };
    const host = document.createElement('div');
    Object.assign(host, { clientWidth: 1280, clientHeight: 720 });
    const her = { group: Object.assign(new Group(), { visible: false }), topHeight: 1.6 };
    const chips = new ActionChips(host, selection as unknown as Selection, () => camera, () => true, her as never);
    const root = (host as unknown as { children: { children: { getBoundingClientRect(): object }[]; style: { transform: string } }[] }).children[0]!;
    root.children[0]!.getBoundingClientRect = () => ({ left: 0, top: 0, width: ROW, height: ROW_HEIGHT, right: ROW, bottom: ROW_HEIGHT });
    chips.rideHome = home;
    const x = (): number => {
      chips.update({} as FrameContext);
      return Number(/translate\(-50%, -100%\) translate\(([-\d.]+)px/.exec(root.style.transform)![1]);
    };
    return { chips, x };
  };

  it('each on her own side of the picture, and both drawn though they are for the same platform', () => {
    const one = riding(0.25);
    const two = riding(0.75);
    two.chips.beside = one.chips;
    expect(one.x()).toBeCloseTo(320, 0);
    expect(two.x()).toBeCloseTo(960, 0);
    expect(one.chips.identity.item).toBe('train-station-1');
    expect(two.chips.identity.item).not.toBe('train-station-1');
    // In a half of her own there is nobody beside her: the thing's own name.
    two.chips.beside = null;
    two.x();
    expect(two.chips.identity.item).toBe('train-station-1');
  });
});

describe('on an angled screen, where her picture is laid over all of it', () => {
  const W = 1280;
  const H = 720;
  /** How far inside her side of the line the row's nearest corner is, px. */
  const clear = (box: { left: number; right: number; bottom: number }, wayX: number, wayY: number): number => {
    let least = Infinity;
    for (const x of [box.left, box.right]) for (const y of [box.bottom, box.bottom - ROW_HEIGHT]) least = Math.min(least, (x - W / 2) * wayX + (y - H / 2) * wayY);
    return least;
  };

  it('a thing in her part has its chip over it, where the thing is on the whole screen', () => {
    const his = rig({ x: 0, y: 0, width: W, height: H }, W / H);
    his.chips.part = { home: { x: 0, y: 0, width: 440, height: 608 }, wayX: -Math.cos(0.6), wayY: -Math.sin(0.6) };
    his.put(-0.5);
    const box = his.box();
    expect((box.left + box.right) / 2).toBeCloseTo(W / 4, 0);
    expect(box.bottom).toBeCloseTo(H / 2, 0);
  });

  it('a thing across the line, at any angle and for either child: the whole row stays on her side, on the screen', () => {
    for (const who of [-1, 1]) {
      for (let i = 0; i < 24; i += 1) {
        const angle = (i * Math.PI) / 12;
        const wayX = who * Math.cos(angle);
        const wayY = who * Math.sin(angle);
        const view = rig({ x: 0, y: 0, width: W, height: H }, W / H);
        view.chips.part = { home: { x: 0, y: 0, width: 400, height: 300 }, wayX, wayY };
        for (const across of [-0.95, -0.4, 0, 0.4, 0.95]) {
          view.put(across);
          const box = view.box();
          expect(clear(box, wayX, wayY), `line at ${i * 15} degrees, child ${who}, thing at ${across}`).toBeGreaterThanOrEqual(12);
          expect(box.left).toBeGreaterThanOrEqual(0);
          expect(box.right).toBeLessThanOrEqual(W);
          expect(box.bottom).toBeLessThanOrEqual(H);
          expect(box.bottom).toBeGreaterThanOrEqual(ROW_HEIGHT);
        }
      }
    }
  });

  it("keeps out of her own buttons whichever corner of the screen they are in, and leaves the other three alone", () => {
    for (const fromRight of [false, true]) {
      for (const fromFoot of [false, true]) {
        const corner = { right: 260, bottom: 90, fromRight, fromFoot };
        const spot = { x: fromRight ? W - 150 : 150, y: fromFoot ? H - 20 : 60 };
        keepOutOfCorner(spot, corner, ROW / 2, ROW_HEIGHT, W, H);
        const over = (fromRight ? W - spot.x - ROW / 2 : spot.x - ROW / 2) < 260 && (fromFoot ? H - spot.y : spot.y - ROW_HEIGHT) < 90;
        expect(over).toBe(false);
        const other = { x: fromRight ? 150 : W - 150, y: fromFoot ? 60 : H - 20 };
        keepOutOfCorner(other, corner, ROW / 2, ROW_HEIGHT, W, H);
        expect(other).toEqual({ x: fromRight ? 150 : W - 150, y: fromFoot ? 60 : H - 20 });
      }
    }
  });
});
