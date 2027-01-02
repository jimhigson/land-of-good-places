import { describe, expect, it } from 'vitest';
import type { Engine } from '../../src/core/Engine';
import { IsoCamera } from '../../src/core/IsoCamera';
import { PointerViews } from '../../src/game/session/pointerViews';
import { GameViews } from '../../src/game/views/GameViews';

/**
 * **While one picture has the whole screen, a finger still belongs to the
 * side it lands on** (mp/s3-pause, 2 Jan 2027). Before, there was one view
 * then and every finger was player one's: the other child's tap on her own
 * side pressed player one's ride.
 */
const canvas = { getBoundingClientRect: () => ({ left: 0, top: 0 }) } as unknown as HTMLCanvasElement;

function rig(width: number, height: number, players = 2) {
  const views = new GameViews({ width, height } as Engine, new IsoCamera(), () => null, false);
  if (players === 2) views.addPlayer(new IsoCamera());
  return views;
}

describe('whose a finger is while one picture has the whole screen', () => {
  it('a wide screen: the left side is player one’s and the right player two’s, each placed in the one picture', () => {
    const views = rig(1280, 720);
    views.arrange(false);
    views.show({ kind: 'one' });
    expect(views.count).toBe(1);
    const fingers = new PointerViews(canvas, () => views);
    expect(fingers.fingerAt(200, 300)?.owner).toBe(0);
    const hers = fingers.fingerAt(1000, 300)!;
    expect(hers.owner).toBe(1);
    expect([hers.left, hers.top, hers.width, hers.height], 'the one picture, not a half of it').toEqual([0, 0, 1280, 720]);
    // The mouse and the wheel still ask whose picture it is: player one's.
    expect(fingers.viewAt(1000, 300)?.owner).toBe(0);
  });

  it('a tall screen: the top is player one’s and the bottom player two’s', () => {
    const views = rig(720, 1280);
    views.arrange(false);
    views.show({ kind: 'one' });
    const fingers = new PointerViews(canvas, () => views);
    expect(fingers.fingerAt(300, 200)?.owner).toBe(0);
    expect(fingers.fingerAt(300, 1000)?.owner).toBe(1);
  });

  it('on the side of a child with none of the glass it is player one’s, as it was', () => {
    const views = rig(1280, 720);
    views.arrange(false);
    views.show({ kind: 'one' });
    const fingers = new PointerViews(canvas, () => views, (owner) => owner === 0);
    expect(fingers.fingerAt(1000, 300)?.owner).toBe(0);
  });

  it('with the screen shared out, and with one player, nothing is asked of sides', () => {
    const split = rig(1280, 720);
    split.arrange(false);
    split.show({ kind: 'two' });
    expect(split.sideAt(1000, 300)).toBe(-1);
    expect(new PointerViews(canvas, () => split).fingerAt(1000, 300)?.owner).toBe(1);
    const alone = rig(1280, 720, 1);
    alone.arrange(false);
    expect(alone.sideAt(1000, 300)).toBe(-1);
    expect(new PointerViews(canvas, () => alone).fingerAt(1000, 300)?.owner).toBe(0);
  });
});
