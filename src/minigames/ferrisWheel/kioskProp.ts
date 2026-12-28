import { Group, Quaternion, Vector3 } from 'three';
import { ANCHORS_BY_ID } from '../../world/anchors';
import { INDOOR_UP, terrainHeight, tiltToSphere, upAt } from '../../world/terrain';
import { createKeeper } from '../../art/models/keeper';
import { KEEPER_LOOKS } from '../../art/models/keeperLooks';
import { KeeperFace } from '../../world/KeeperFaces';
import { TICKET_BOOTH_STAND } from '../../world/ticketBooth/dimensions';
import type { StallProp } from '../types';
import { FERRIS_KIOSK_DEPTH, FERRIS_KIOSK_SILL } from './wheelPlan';
import { ferrisDeckBase } from './wheelProp';
import { FERRIS_KIOSK_MODEL } from './kioskModel';

/**
 * **The Space Ferris Wheel's ticket kiosk, as its stall's booth** — built into
 * the wheel's deck (`wheelPlan.ts`), with somebody in it. Jim, 17 Dec 2026:
 * *"looks like an afterthought now, plus has nobody manning it and looks like a
 * games stall"*. So no striped awning and no prize counter: the wheel's own
 * kiosk (`art/models/ferrisKiosk.ts`), and a shopkeeper in its window, facing
 * out at whoever walks up.
 *
 * Solid as drawn, as one hull round its plinth, walls, corner posts, ticket
 * ledge, eave and roof (she could otherwise lean her head through the ledge):
 * the inside is for the keeper, and a child who could get in through the
 * window could not be sure of getting out. A hull, not a box: a box round the
 * walls alone topped out 0.12 m under the eave she would land on
 * (`check:collider-fit`), and a box round the eave too would stand 0.15 m
 * proud of the walls at her feet.
 */
export function createFerrisKioskProp(): StallProp {
  const root = new Group();
  root.name = 'stall:spaceFerrisWheel';

  const model = FERRIS_KIOSK_MODEL.loaded;
  if (!model) {
    throw new Error(
      `createFerrisKioskProp: ${FERRIS_KIOSK_MODEL.name} has not loaded — main.ts's loadGame() fetches it with the game, ` +
        'and a Node build provides it (scripts/lib/eagerInteriors.mts)',
    );
  }
  const kiosk = model.createFerrisKiosk();
  // The kiosk and its keeper stand on the deck's foot, raised along the
  // wheel's up inside `root` (see `stand`), so `root` itself stays at the
  // foot of the kiosk's column — the point its ground claim is made at.
  const raised = new Group();
  root.add(raised);
  raised.add(kiosk.root);

  const keeper = createKeeper({ look: KEEPER_LOOKS.spaceFerrisWheel });
  // A little back from the window, looking out of it, and small enough for it:
  // it is a metre each way, and what is under its sill nobody sees.
  keeper.root.scale.setScalar(0.83);
  keeper.root.position.set(0, FERRIS_KIOSK_SILL - 0.81, 0);
  raised.add(keeper.root);

  const keeperFace = new KeeperFace({ ...keeper, front: FERRIS_KIOSK_DEPTH / 2, turn: [-1, 1], counter: TICKET_BOOTH_STAND + 0.6 });
  let previous = 0;
  return {
    root,
    keeperFace,
    height: kiosk.height,
    addSolids: (physics) => physics.ownedBy('booth', () => [physics.solid(kiosk.body, 'hull', 'ferris kiosk')]),
    // **In the wheel's own frame, not leant onto its own patch.** The wheel's
    // plot leans once, at its middle (`AnchorPlots`), and the wheel with it;
    // a booth leant at its own spot 4 m away leans a degree further, which is
    // 2 cm at railing height — enough to open a gap where the railing should
    // meet its post, or close one it should not. So the kiosk takes the
    // plot's lean, and stands on the frame's own ground plane in the column
    // `stallPlacement.ts` gave it (`approach.ts`'s `ferrisGroundPoint`),
    // raised along the frame's up to the deck's own foot (`ferrisDeckBase`),
    // so its plinth meets the deck as drawn. One rigid piece.
    //
    // The raise is `raised`'s, in the root's own (leant) frame, never the
    // root's: the root stays on the frame's ground plane at exactly (x, z),
    // where the kiosk's ground claim is. Raised as the root, the lean carried
    // its origin up to a centimetre sideways off its claim on a park whose
    // wheel stands far out (`stallsAreDrawnClaimedAndSolidTogether`: 0.082 m
    // against 0.071 m on seed 3). The drawing is the same either way.
    stand(x: number, z: number, facing: number): void {
      const wheel = ANCHORS_BY_ID.ferrisWheel;
      const [cx, cz] = wheel.position;
      const cy = terrainHeight(cx, cz);
      const tilt = tiltToSphere(cx, cy, cz, new Quaternion());
      const up = upAt(cx, cy, cz, new Vector3());
      root.position.set(x, cy - (up.x * (x - cx) + up.z * (z - cz)) / up.y, z);
      raised.position.set(0, ferrisDeckBase(wheel), 0);
      // Yawed about its own up, then leant with the plot, as the wheel is.
      root.quaternion.setFromAxisAngle(INDOOR_UP, facing).premultiply(tilt);
    },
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
