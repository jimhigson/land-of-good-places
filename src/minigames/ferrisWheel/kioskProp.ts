import { Group, Mesh, Quaternion, Vector3 } from 'three';
import { ANCHORS_BY_ID } from '../../world/anchors';
import { INDOOR_UP, terrainHeight, tiltToSphere, upAt } from '../../world/terrain';
import { createKeeper } from '../../art/models/keeper';
import { KEEPER_LOOKS } from '../../art/models/keeperLooks';
import { KeeperFace } from '../../world/KeeperFaces';
import { TICKET_BOOTH_STAND } from '../../world/ticketBooth/dimensions';
import type { StallProp } from '../types';
import type { Talker } from '../../world/ferrisWheel/boothTalk';
import { TICKET_BOOTHS } from '../../world/ticketBooth/booths';
import { ticketBoothModel } from '../../world/ticketBooth/model';
import {
  FERRIS_DECK_HEIGHT,
  FERRIS_DECK_RAIL_Z,
  FERRIS_DECK_X,
  FERRIS_GATE_BEAM_Y,
  FERRIS_GATE_CLEAR,
  FERRIS_GATE_POST_R,
  FERRIS_KIOSK_DEPTH,
  FERRIS_KIOSK_LEDGE,
  FERRIS_KIOSK_SILL,
  FERRIS_KIOSK_WIDTH,
  ferrisGateFacing,
  ferrisGatePostSpot,
  ferrisKioskSide,
  ferrisKioskSpot,
  ferrisPierOutline,
  ferrisWheelYaw,
} from './wheelPlan';
import { DECK_RAIL_POST_X, ferrisDeckBase, ferrisRail } from './wheelProp';
import { pier } from './launchPad';
import { PALETTE } from '../../core/palette';
import { disposeTree, solid as castsShadow, toonMaterial } from '../../art/style/materials';
import { FERRIS_KIOSK_MODEL } from './kioskModel';

/** The name board: as wide as the way in, and no higher than leaves the cars room over it (`check:ferris-cars`). */
const SIGN_SCALE = 0.85;
/** Where on the pier each arrow to the cars begins, in the wheel's own `X`. */
const PIER_ARROWS = [-7.7, -6.4, -5.1] as const;

/**
 * **The Space Ferris Wheel's gate, as its stall's booth**: the rocket with
 * somebody in it, and the way in beside it under the ride's name
 * (`wheelPlan.ts`, `art/models/ferrisKiosk.ts`). Jim, 17 Dec 2026: *"nobody
 * manning it and looks like a games stall"*; 29 Dec: *"integrated with the ride,
 * but also obvious"*.
 *
 * Solid as drawn, piece by piece: the booth is one hull from its plinth to its
 * nose, so the inside is for the keeper (a child who could get in through the
 * window could not be sure of getting out), and she walks under the beam and
 * the name between it and the small rocket.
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

  const keeper = createKeeper({ look: KEEPER_LOOKS.spaceFerrisWheel, speaks: true });
  const talker: Talker = { keeper, saying: null, serving: false, handing: false, towardsCamera: 0 };
  // Close to the window, so that she is seen in it; what is under its sill nobody sees.
  keeper.root.position.set(0, FERRIS_KIOSK_SILL - 0.98, 0.42);
  raised.add(keeper.root);

  const wheel = ANCHORS_BY_ID.ferrisWheel;
  // The way in is on the camera's side of the booth.
  const mirrored = ferrisKioskSide(wheel.position, wheel.entrance) === 1;
  if (mirrored) kiosk.way.rotation.y = Math.PI;
  // The ride's name, on the beam over the way in.
  const sign = ticketBoothModel().createRideSign(TICKET_BOOTHS.spaceFerrisWheel);
  sign.root.position.set((mirrored ? -1 : 1) * (FERRIS_KIOSK_WIDTH + FERRIS_GATE_CLEAR) / 2, FERRIS_GATE_BEAM_Y, 0);
  sign.root.scale.setScalar(SIGN_SCALE);
  raised.add(sign.root);

  // The pier and its railings, in the wheel's own frame, which is this one
  // turned and moved: `pad` undoes that.
  const pad = new Group();
  const yaw = ferrisWheelYaw(wheel.position, wheel.entrance);
  const side = mirrored ? 1 : -1;
  const booth = ferrisKioskSpot(side);
  pad.rotation.y = yaw - ferrisGateFacing(wheel.position, wheel.entrance);
  pad.position.set(-booth[0], 0, -booth[1]).applyAxisAngle(INDOOR_UP, pad.rotation.y);
  raised.add(pad);
  const pierMesh = castsShadow(new Mesh(pier(ferrisPierOutline(side), FERRIS_DECK_HEIGHT, PIER_ARROWS.map((x) => [x, 0])), toonMaterial(0xffffff, { vertexColors: true })));
  pierMesh.name = 'ferris-pier';
  // On from the launch pad's railings, into the booth's wall on its side and the
  // small rocket on the other, so that the way in is the one under the name.
  const pink = toonMaterial(PALETTE.slideRail);
  const rails = ([[side, booth, FERRIS_KIOSK_WIDTH / 2], [-side, ferrisGatePostSpot(side), FERRIS_GATE_POST_R]] as const).map(([z, to, wall]) => {
    const from = [FERRIS_DECK_X - DECK_RAIL_POST_X, z * FERRIS_DECK_RAIL_Z] as const;
    const reach = 1 - (wall - 0.05) / Math.hypot(to[0] - from[0], to[1] - from[1]); // flat-ok: in the deck's own frame
    const rail = castsShadow(new Mesh(ferrisRail(from, [from[0] + (to[0] - from[0]) * reach, from[1] + (to[1] - from[1]) * reach]), pink));
    rail.name = 'ferris-pier-rail';
    return rail;
  });
  pad.add(pierMesh, ...rails);

  const keeperFace = new KeeperFace({ ...keeper, front: FERRIS_KIOSK_DEPTH / 2 + FERRIS_KIOSK_LEDGE, turn: [-1, 1], counter: TICKET_BOOTH_STAND + 0.6, serving: () => talker.serving, handing: () => talker.handing, saying: () => talker.saying, towardsCamera: () => talker.towardsCamera });
  let previous = 0;
  return {
    root,
    keeperFace,
    talker,
    height: kiosk.height,
    addSolids: (physics) => 
      physics.ownedBy('booth', () => [
        ...kiosk.solids.map(({ mesh, as }) => physics.solid(mesh, as, 'ferris kiosk')),
        physics.solid(sign.board, 'hull', 'ferris wheel sign'),
        // What she steps up onto (it is no higher than a step), as drawn.
        physics.solid(pierMesh, 'hull', 'ferris deck'),
        ...rails.map((rail) => physics.solid(rail, 'hull', 'ferris deck rail')),
      ]),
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
      for (const part of [pad, sign.root]) disposeTree(part);
      keeper.dispose?.();
    },
  };
}
