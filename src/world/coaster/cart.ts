import { Vector3 } from 'three';

/**
 * **The Sky Cruiser's car, as numbers, in exactly one place.**
 *
 * Every clearance question in the park that involves this ride — does the loop
 * miss the castle, does the cart fit the window cut for it, is there air over
 * the train — is a question about this box. Before this module the width lived
 * as a bare `1.5` inside a `toonBox(…)` call in `Coaster.ts`, and *two separate
 * copies* of the derived `CAR_HALF_WIDTH = 0.75` sat in `coaster/route.ts` and
 * in `test/procgen/invariants.ts`, the second with a comment explaining that it
 * was restated on purpose. Restating a number on purpose is still restating it:
 * widen the car and two of the three places that care would have gone on
 * asserting the old width, and the assert that matters most would have been the
 * one that quietly stopped being true.
 */

/**
 * The body: its width, the height of its rim and its length, which the Sculta
 * model (`art/sculta/cruiser_car.sculta`) is built to and stays inside.
 */
export const CART_BODY_WIDTH = 1.5;
export const CART_BODY_HEIGHT = 0.7;
/** Long enough for two rows {@link CART_ROW_PITCH} apart: 1.1 m of nose, the pitch, 0.4 m of tail. It was 2.2 m. */
export const CART_BODY_LENGTH = 3.35;

/**
 * The rider's eye above the track centre line — the seat mount (0.6) plus the
 * eye offset within it (0.95).
 *
 * This, not the roof of the body, is the top of the ride for clearance
 * purposes. The Sky Cruiser is `camera: 'firstPerson'`, so the player model is
 * not drawn at all and the highest thing aboard is a camera floating 0.85 m
 * above the pink box. Fly *that* through a lintel and the screen fills with the
 * inside of a stone block, which is a far worse thing to ship than brushing a
 * mesh nobody can see.
 */
export const CART_EYE_HEIGHT = 1.55;

/** The seat mount above the centre line; the eye sits `EYE.y` above this. */
export const CART_SEAT_HEIGHT = 0.6;

/** How far down from the seat mount a rider's feet are, along the cart's own up, metres. */
export const CART_RIDER_DROP = 0.55;

/**
 * **From one row's hips to the next one's**, metres — Jim, 19 Dec 2026:
 * *"Make the cars bigger so two NPCs don't overlap."* A child here is mostly
 * head (`kid.ts`: more than half of her 2.12 m), and her head, hair and bag
 * reach 0.86 m in front of her hips and 0.87 m behind them at the most
 * (`scripts/measure-rider-depth.mts`, every hair style and backpack). Two of
 * the crowd, each at the largest size the crowd comes in (×1.04), clear each
 * other at 1.80 m; this clears them, and her crown behind her (1.81 m), too.
 * Only the sun hat's brim reaches further (2.12 m): with the sun hat on and no
 * pet out, the child behind her brushes it.
 *
 * It was 0.7 m, and two children sat a metre inside each other's heads.
 */
export const CART_ROW_PITCH = 1.85;

/**
 * **The car's two rows of seats**, as where a rider's hips sit along the car,
 * metres, +Z forward from the car's middle.
 *
 * The front row is hers: the seat mount, the camera above it. It stands 1.1 m
 * behind the car's nose, room for her legs and the little deck over them, and
 * the back row {@link CART_ROW_PITCH} behind it, 0.4 m in from the tail —
 * the room both always had, before the car was lengthened between them.
 *
 * Read by `Coaster.ts`, which seats the riders, and by
 * `scripts/build-cruiser-car.mts`, which writes them into the Sculta model's
 * constants — so the seats are built under the riders rather than near them.
 */
export const CART_ROWS = {
  front: CART_BODY_LENGTH / 2 - 1.1,
  back: CART_BODY_LENGTH / 2 - 1.1 - CART_ROW_PITCH,
} as const;

/**
 * **The top of a seat cushion**, above the centre line, for a rider whose hips
 * are `hipHeight` above her feet: her feet at the seat mount less
 * {@link CART_RIDER_DROP}, her hips on the cushion.
 *
 * A function rather than a number so this module stays a leaf: the hip height
 * belongs to the kid (`KID_HIP_HEIGHT`), and importing the kid model here would
 * drag it into everything that asks for {@link CART_ENVELOPE}.
 */
export function cartSeatTop(hipHeight: number): number {
  return CART_SEAT_HEIGHT - CART_RIDER_DROP + hipHeight;
}

/** The ties hang this far below the centre line (`mid.y - 0.12`, 0.08 thick). */
export const CART_TIE_DROP = 0.16;

/**
 * The box the ride sweeps along its centre line, in metres.
 *
 * Half-width either side; `above` to the rider's eye; `below` to the underside
 * of the ties. Anything that has to not touch the Sky Cruiser is asking about
 * this envelope, and anything sized *for* the Sky Cruiser — the castle window —
 * is sized from it plus a clearance.
 */
export const CART_ENVELOPE = {
  halfWidth: CART_BODY_WIDTH / 2,
  above: CART_EYE_HEIGHT,
  below: CART_TIE_DROP,
} as const;

/**
 * **A point on the car's envelope, in the frame the ride is actually drawn in.**
 *
 * Two files swept this box against real geometry — `clearance.ts` for the whole
 * park and `castleWindows.ts` for the castle it threads — with the **same
 * expression written out twice**:
 *
 * ```ts
 * const sideX = -tangent.z / flat;  const sideZ = tangent.x / flat;
 * new Vector3(point.x + sideX * lateral, point.y + rise, point.z + sideZ * lateral)
 * ```
 *
 * Byte-identical, and wrong in the same way in both: it builds the car in the
 * **flat** authoring frame — sideways in the world XZ plane, `rise` straight up
 * world `+Y` — and then casts it at meshes that have been leaned onto the
 * sphere. Two frames, one comparison. That is why `check:cruiser-clearance`
 * reported the cruiser passing through `castle-wall-lower`, the courtyard
 * floor, the roof deck and bare `terrain` on seed 428: the car it was sweeping
 * was not the car that gets drawn, and by the far side of the loop the two were
 * metres apart.
 *
 * Taking `frame` rather than a route and a distance is deliberate. `railFrameAt`
 * is already the park's one owner of "which way is sideways on a rail", it is
 * what the ties are placed with, and it is built from the **drawn** sampler — so
 * an envelope built on it is square to the rails a child can see, by
 * construction rather than by agreement. Wrap the route in `drawnOnSphere`
 * once, keep one `RailFrame`, and call this for each corner.
 *
 * The `side` this returns is the opposite hand from the expression it replaces
 * (`railSide` is `up × along`). That changes nothing either caller can observe,
 * because both sweep a cross-section symmetric about the centre line — it
 * relabels which corner is which, not which points are visited.
 */
export function cartEnvelopePoint(
  frame: { readonly position: Vector3; readonly side: Vector3; readonly up: Vector3 },
  lateral: number,
  rise: number,
  target: Vector3,
): Vector3 {
  return target
    .copy(frame.position)
    .addScaledVector(frame.side, lateral)
    .addScaledVector(frame.up, rise);
}

/**
 * **The car's parts, by name** — the node names in `src/art/assets/cruiserCar.glb`
 * (`art/sculta/cruiser_car.sculta`), one material each. Here so the game and
 * `scripts/build-cruiser-car.mts`, which refuses a model missing any of them,
 * ask one list.
 */
export const CRUISER_CAR_PARTS = ['tub', 'trim', 'seats', 'wheels'] as const;
export type CruiserCarPart = (typeof CRUISER_CAR_PARTS)[number];
