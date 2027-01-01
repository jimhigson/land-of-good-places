import '../../scripts/headless-dom.mjs';
import { Group, PerspectiveCamera } from 'three';
import { describe, expect, it } from 'vitest';
import type { FrameContext } from '../../src/core/types';
import { ActionChips } from '../../src/ui/ActionChips';
import { LabelManager, rectsTouch, type ScreenRect } from '../../src/ui/LabelManager';
import type { InteractZone, ZoneAction } from '../../src/world/interact';
import type { Selection } from '../../src/world/Selection';

/**
 * **Two children in one picture each have their own chips, both drawn.**
 * Found by playing it, 1 Jan 2027: both at the castle's lift in one joined
 * picture, only player one's "Call the lift" was drawn, and player two in the
 * car had no floor buttons on screen for as long as player one stood at the
 * doors; both seated at the banquet, one child's dishes and "Leave the feast"
 * were not drawn. Two causes: the label manager's "one label per item" took
 * the two rows for two labels of one thing, and two rows at home at the foot
 * of the one picture were on the same spot.
 *
 * The real `ActionChips` and `LabelManager`, on a stand-in page 1280 x 720,
 * with rows of the widths measured in the game (186 and 224 px over the lift,
 * 754 px for three floors).
 *
 * Seen red, each by taking out what it is for:
 * - without `LabelIdentity.player` (no `share`): "both rows are drawn" fails,
 *   `expected [ true, false ] to deeply equal [ true, true ]`;
 * - without the row being put clear of the other: the same clause fails the
 *   same way (the second overlaps the first and loses);
 * - without `home`: "the floors are drawn, at the foot of her own side"
 *   fails, `expected 640 to be close to 960`, and "both with a row at the
 *   foot", `expected 733 to be less than 640`.
 */

const HEIGHT = 44;
const LEFT = { x: 0, y: 0, width: 640, height: 720 };
const RIGHT = { x: 640, y: 0, width: 640, height: 720 };

function rig() {
  const camera = new PerspectiveCamera(40, 1280 / 720, 0.1, 100);
  camera.position.set(0, 0, 10);
  camera.lookAt(0, 0, 0);
  camera.updateMatrixWorld();
  camera.updateProjectionMatrix();
  const zone = { id: 'lift-0', label: 'Lift', x: 0, y: 0, z: 0, chipY: 0, pickRadius: 1, standX: 0, standZ: 0 } as unknown as InteractZone;
  const host = document.createElement('div');
  const labels = new LabelManager();
  const make = (width: number, names: string[]) => {
    const actions: ZoneAction[] = names.map((label, i) => ({ id: `a${i}`, label, run: () => undefined }));
    const state = { selected: zone as InteractZone | null, actions, inReach: false, commit: () => undefined, riding: false };
    const her = { group: Object.assign(new Group(), { visible: false }), topHeight: 1.6 };
    const chips = new ActionChips(host, state as unknown as Selection, () => camera, () => state.riding, her as never);
    const root = (host as unknown as { children: { children: { getBoundingClientRect(): object }[]; dataset: Record<string, string> }[] }).children.at(-1)!;
    root.children[0]!.getBoundingClientRect = () => ({ left: 0, top: 0, width, height: HEIGHT, right: width, bottom: HEIGHT });
    labels.add(chips);
    return { chips, state, root };
  };
  const one = make(186, ['Call the lift']);
  const two = make(224, ['Call the lift']);
  const frame = (): { shown: boolean[]; rects: ScreenRect[] } => {
    // Player one's first, as the game runs them; twice, so the second has seen where the first is.
    for (let i = 0; i < 2; i += 1) {
      one.chips.update({} as FrameContext);
      two.chips.update({} as FrameContext);
      labels.resolve({ camera, width: 1280, height: 720 }, 1 / 60);
    }
    return { shown: [one.chips.drawn, two.chips.drawn], rects: [one, two].map(({ chips }) => ({ ...chips.standing! })) };
  };
  /** Two children play, as `PlayerHalves` says it; in one picture of them both. */
  const share = (): void => {
    one.chips.share(0, two.chips);
    two.chips.share(1, one.chips);
    one.chips.home = LEFT;
    two.chips.home = RIGHT;
  };
  return { one, two, frame, share, labels };
}

describe('two children, one picture, each with chips', () => {
  it('both at one thing: both rows are drawn, clear of each other', () => {
    const { frame, share } = rig();
    share();
    const { shown, rects } = frame();
    expect(shown).toEqual([true, true]);
    expect(rectsTouch(rects[0]!, rects[1]!, 4)).toBe(false);
    // Player one's is where it would be with nobody else; player two's is over it.
    expect(rects[0]!.bottom).toBeCloseTo(360, 0);
    expect(rects[1]!.bottom).toBeLessThan(rects[0]!.top);
  });

  it('each row says whose it is, for its trim', () => {
    const { one, two, share } = rig();
    share();
    expect(one.root.dataset.player).toBe('0');
    expect(two.root.dataset.player).toBe('1');
  });

  it("one in the lift's car, one at its doors: the floors are drawn, at the foot of her own side", () => {
    const { two, frame, share } = rig();
    share();
    two.state.riding = true;
    const { shown, rects } = frame();
    expect(shown).toEqual([true, true]);
    expect(rects[1]!.bottom).toBeCloseTo(720 - 14, 0);
    expect((rects[1]!.left + rects[1]!.right) / 2).toBeCloseTo(960, 0);
  });

  it('both with a row at the foot (the feast): each at the foot of her own side, both drawn', () => {
    const { one, two, frame, share } = rig();
    share();
    one.state.riding = true;
    two.state.riding = true;
    const { shown, rects } = frame();
    expect(shown).toEqual([true, true]);
    expect(rects[0]!.right).toBeLessThan(640);
    expect(rects[1]!.left).toBeGreaterThan(640);
    expect(rects[0]!.bottom).toBeCloseTo(rects[1]!.bottom, 0);
  });

  it('rows too wide for a side each: the second is put over the first, both drawn', () => {
    const { one, two, frame, share } = rig();
    for (const { root } of [one, two]) root.children[0]!.getBoundingClientRect = () => ({ left: 0, top: 0, width: 754, height: HEIGHT, right: 754, bottom: HEIGHT });
    share();
    one.state.riding = true;
    two.state.riding = true;
    const { shown, rects } = frame();
    expect(shown).toEqual([true, true]);
    expect(rectsTouch(rects[0]!, rects[1]!, 4)).toBe(false);
    expect(rects[1]!.bottom).toBeLessThan(rects[0]!.top);
  });

  it('the control, one player: one row at the foot, in the middle of the page', () => {
    const { one, two, frame } = rig();
    two.state.selected = null;
    one.state.riding = true;
    two.chips.update({} as FrameContext);
    one.chips.update({} as FrameContext);
    expect(one.root.dataset.player).toBeUndefined();
    expect((one.chips.standing!.left + one.chips.standing!.right) / 2).toBeCloseTo(640, 0);
    void frame;
  });

  it('the control, rule 1 still holds: two labels of one thing that are not two children\'s, one is drawn', () => {
    const { frame } = rig();
    expect(frame().shown.filter(Boolean)).toHaveLength(1);
  });
});
