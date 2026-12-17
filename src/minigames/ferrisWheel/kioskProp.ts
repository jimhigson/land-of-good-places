import { Group } from 'three';
import { createFerrisKiosk } from '../../art/models/ferrisKiosk';
import { createKeeper } from '../../art/models/keeper';
import { PALETTE } from '../../core/palette';
import type { StallProp } from '../stallProp';
import { FERRIS_KIOSK_PLINTH } from './wheelPlan';

/**
 * **The Space Ferris Wheel's ticket kiosk, as its stall's booth** — built into
 * the wheel's deck (`wheelPlan.ts`), with somebody in it. Jim, 17 Dec 2026:
 * *"looks like an afterthought now, plus has nobody manning it and looks like a
 * games stall"*. So no striped awning and no prize counter: the wheel's own
 * kiosk (`art/models/ferrisKiosk.ts`), and a shopkeeper in its window, facing
 * out at whoever walks up.
 *
 * Solid as drawn, as one box round its plinth, walls, corner posts and ticket
 * ledge (she could otherwise lean her head through the ledge): the
 * inside is for the keeper, and a child who could get in through the window
 * could not be sure of getting out.
 */
export function createFerrisKioskProp(): StallProp {
  const root = new Group();
  root.name = 'stall:spaceFerrisWheel';

  const kiosk = createFerrisKiosk();
  root.add(kiosk.root);

  const keeper = createKeeper({ colour: PALETTE.markerSky, hair: PALETTE.markerLilac });
  // On the kiosk's floor, a little back from the window, looking out of it.
  keeper.root.position.set(0, FERRIS_KIOSK_PLINTH, -0.08);
  root.add(keeper.root);

  let previous = 0;
  return {
    root,
    height: kiosk.height,
    addSolids: (physics) => physics.ownedBy('booth', () => [physics.solid(kiosk.body, 'box', 'ferris kiosk')]),
    update(elapsed: number): void {
      keeper.update?.(Math.max(0, elapsed - previous), elapsed);
      previous = elapsed;
    },
    dispose(): void {
      kiosk.dispose();
      keeper.dispose?.();
    },
  };
}
