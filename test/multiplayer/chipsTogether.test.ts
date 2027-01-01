import '../../scripts/headless-dom.mjs';
import { Group, PerspectiveCamera } from 'three';
import { describe, expect, it } from 'vitest';
import type { FrameContext } from '../../src/core/types';
import { ActionChips } from '../../src/ui/ActionChips';
import { LabelManager, type LabelView, type ScreenRect } from '../../src/ui/LabelManager';
import type { InteractZone, ZoneAction } from '../../src/world/interact';
import type { Selection } from '../../src/world/Selection';

/**
 * **Two children in one picture each have their chip.** Found by playing it,
 * 1 Jan 2027: both stood on the snow, 1.4 m and 3 m apart, and one "Pick up
 * snow" was drawn, not two; after one picked hers up, her "Throw" was hidden
 * by the other's "Pick up snow". When the hidden one was player one's, who
 * plays by mouse, she had nothing to click.
 *
 * Two causes, both here on the real `ActionChips` and `LabelManager`: two
 * chips over one thing were one item's two labels (rule 1), and two rows laid
 * over two children who stand together lie over each other (rule 2).
 */

const ROW = 180;
const ROW_HEIGHT = 44;
const VIEW_WIDTH = 1280;
const VIEW_HEIGHT = 720;

const camera = new PerspectiveCamera(40, VIEW_WIDTH / VIEW_HEIGHT, 0.1, 100);
camera.position.set(0, 0, 14);
camera.lookAt(0, 0, 0);
camera.updateMatrixWorld();
camera.updateProjectionMatrix();
const VIEW: LabelView = { camera, width: VIEW_WIDTH, height: VIEW_HEIGHT };

interface Child {
  readonly chips: ActionChips;
  readonly body: Group;
  readonly zone: { id: string; x: number };
  readonly rect: ScreenRect;
}

function child(host: HTMLElement, x: number, zoneId: string): Child {
  const body = new Group();
  body.position.set(x, -0.8, 0);
  // The snow at her own feet, as `SnowPrompt` has it.
  const zone = { id: zoneId, label: 'Snow', x, y: -0.8, z: 0, pickRadius: 1, standX: x, standZ: 0 };
  const actions: ZoneAction[] = [{ id: 'go', label: 'Pick up snow', run: () => undefined }];
  const selection = { selected: zone as unknown as InteractZone, actions, inReach: true, commit: () => undefined };
  const before = (host as unknown as { children: unknown[] }).children.length;
  const chips = new ActionChips(host, selection as unknown as Selection, () => camera, () => false, { group: body, topHeight: 1.6 });
  const root = (host as unknown as { children: { children: { getBoundingClientRect(): object }[] }[] }).children[before]!;
  root.children[0]!.getBoundingClientRect = () => ({ left: 0, top: 0, width: ROW, height: ROW_HEIGHT, right: ROW, bottom: ROW_HEIGHT });
  return { chips, body, zone, rect: { left: 0, top: 0, right: 0, bottom: 0 } };
}

/** The two of them `apart` metres from each other, as `PlayerHalves` sets their chips up in one picture: both resolved for a second. */
function together(apart: number, ids: readonly [string, string], asTheGameDoes = true) {
  const host = document.createElement('div');
  const one = child(host, -apart / 2, ids[0]);
  const two = child(host, apart / 2, ids[1]);
  const labels = new LabelManager();
  labels.add(one.chips);
  labels.add(two.chips);
  if (asTheGameDoes) {
    one.chips.identity.owner = 0;
    two.chips.identity.owner = 1;
    two.chips.neighbours = { players: [{ group: one.body, topHeight: 1.6 }], rows: [one.chips] };
    one.chips.neighbours = { players: [{ group: two.body, topHeight: 1.6 }], rows: [] };
  }
  for (let i = 0; i < 60; i += 1) {
    one.chips.update({} as FrameContext);
    two.chips.update({} as FrameContext);
    labels.resolve(VIEW, 1 / 60);
  }
  one.chips.measure(VIEW, one.rect);
  two.chips.measure(VIEW, two.rect);
  return { one, two, drawn: [one.chips.drawn, two.chips.drawn] };
}

const overlap = (a: ScreenRect, b: ScreenRect): boolean => a.left < b.right && b.left < a.right && a.top < b.bottom && b.top < a.bottom;

describe('two children in one picture', () => {
  it('a control: set up as one player\'s chips are, two rows over children stood together are one row drawn', () => {
    expect(together(1.4, ['snow:pick-up', 'snow:pick-up'], false).drawn.filter(Boolean)).toHaveLength(1);
    expect(together(1.4, ['snow:pick-up', 'snow:throw'], false).drawn.filter(Boolean)).toHaveLength(1);
  });

  it.each([0.9, 1.4, 3, 6])('%f m apart, both with the same thing selected: each has her chip, and neither row is over the other', (apart) => {
    // Seen red with `LabelManager.eachHerOwn` always false: "expected [ true, false ] to deeply equal [ true, true ]".
    const { one, two, drawn } = together(apart, ['snow:pick-up', 'snow:pick-up']);
    expect(drawn).toEqual([true, true]);
    expect(overlap(one.rect, two.rect)).toBe(false);
  });

  it.each([0.9, 1.4, 3])('%f m apart, one to pick up and one to throw: each has her chip', (apart) => {
    // Seen red with `ActionChips.keepClearOfThem` not called: "expected [ true, false ] to deeply equal [ true, true ]".
    const { one, two, drawn } = together(apart, ['snow:pick-up', 'snow:throw']);
    expect(drawn).toEqual([true, true]);
    expect(overlap(one.rect, two.rect)).toBe(false);
  });

  it('and each row is in the picture', () => {
    const { one, two } = together(1.4, ['snow:pick-up', 'snow:throw']);
    for (const { rect } of [one, two]) {
      expect(rect.left).toBeGreaterThanOrEqual(0);
      expect(rect.right).toBeLessThanOrEqual(VIEW_WIDTH);
      expect(rect.top).toBeGreaterThanOrEqual(0);
      expect(rect.bottom).toBeLessThanOrEqual(VIEW_HEIGHT);
    }
  });
});
