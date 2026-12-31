import { Color } from 'three';
import { PALETTE } from '../../core/palette';
import {
  CHILD_FOOTPRINT,
  KID_SHOULDER_HEIGHT,
  TALLEST_CHILD_HEIGHT,
  WIDEST_CHILD_FOOTPRINT,
} from '../../art/models/kid';
import { RIDER_HEADROOM } from '../train/clearance';

/**
 * **The bus is sized by what it has to hold, not by a number picked by eye.**
 *
 * Jim, 7 August 2026, watching the first run anyone had ever seen: *"the bus is
 * also barely bigger than a child, and smaller vertically than one child with a
 * hat"*, and then *"the seats should have children on them too, and there
 * should be about 12 seats total on the bus"*.
 *
 * He was right and the old numbers were unarguable: the bus stood 2.66 m, a
 * child is 2.12 m, and a child in a party hat is `TALLEST_CHILD_HEIGHT` 2.97 m.
 * It was a garden shed with a cat painted on it.
 *
 * So **the seat plan is the source and every body dimension is derived from
 * it.** Twelve seats in six rows of two either side of a gangway; the length is
 * whatever six rows take, the width is whatever two seats and a gangway take,
 * and the height is whatever clears the tallest child's hat. Nothing here
 * agrees with anything else by coincidence — which is the trap the Rail Race
 * cart hit, where lane spacing and cart width were two independent `1.04`s that
 * matched by luck.
 *
 * **That claim was half true when it was written, and the half that was false
 * cost us a round of family QA.** The *height* really was derived from
 * `TALLEST_CHILD_HEIGHT`. The *seat plan* was not derived from anything: it was
 * `SEAT_PITCH = 1.0` and `SEAT_WIDTH = 0.92`, picked by eye against an imagined
 * child "about 0.6 m across", because `kid.ts` published no width for anyone to
 * derive from. A real child measures **1.53 m across and 1.54 m deep** — a
 * chibi rig is almost entirely head — so all twelve passengers overlapped their
 * neighbour by half a metre and poked through the bodywork, on a bus whose own
 * documentation said that could not happen.
 *
 * The lesson is not "measure the bus". It is that **a derivation naming a
 * source it does not actually read is indistinguishable from a guess**, and
 * reads more convincingly. `CHILD_FOOTPRINT` now exists so there is something
 * real to derive from, and `childrenFitTheSeatsTheySitIn` re-measures it.
 */

/** Rows of seats, and seats per row — one either side of the aisle. */
export const SEAT_ROWS = 6;
export const SEATS_PER_ROW = 2;
/** Jim asked for "about 12 seats total". This is that number, derived once. */
export const CAT_BUS_SEAT_COUNT = SEAT_ROWS * SEATS_PER_ROW;

/**
 * Row-to-row spacing, and across-the-bus seat spacing — **both a whole child
 * wide**, because that is what a child measures.
 *
 * Jim, 7 August 2026: *"the bus far too small to hold that many child models at
 * their size"*. He was right, and the reason is worth keeping, because the file
 * you are reading claimed the opposite in large friendly letters. These were
 * `1.0` and `0.92`, hand-picked against an imagined child "about 0.6 m across".
 * A real child is **1.53 m across and 1.54 m deep** — it is nearly all head,
 * `KID_HEAD_SCALE` being 1.5 — so every one of the twelve passengers stuck
 * 0.10–0.24 m through the bodywork and overlapped the child behind them by
 * **0.52 m**.
 *
 * The height above was derived honestly from `TALLEST_CHILD_HEIGHT` and fits.
 * The seat plan was not derived from anything, because **`kid.ts` exported no
 * width at all** — there was nothing to derive it from. {@link CHILD_FOOTPRINT}
 * is that missing number, measured across every hair style and every hat, and
 * these are now simply it.
 */
export const SEAT_PITCH = CHILD_FOOTPRINT;
export const SEAT_WIDTH = CHILD_FOOTPRINT;
/**
 * The gangway. Not walkable, and deliberately not pretending to be: a child is
 * 1.8 m wide, so **no aisle this bus could carry is one a child fits down**
 * without brushing the seat backs either side. Nobody walks it — the arrival
 * re-parents a child out of their seat and onto the pavement — so this is the
 * gap that makes it read as a bus rather than a promise about traffic.
 */
export const AISLE_WIDTH = 0.8;
/** A low cushion. Children sit **on** it — see {@link CAT_BUS_SEAT_Y}. */
export const SEAT_PAD_HEIGHT = 0.3;

/**
 * The cabin floor, above the ground — a **low-floor bus**.
 *
 * Deliberately low: it is one easy step down for a child, and every centimetre
 * of floor height is a centimetre added to the overall height of an already
 * tall vehicle.
 */
export const BODY_BOTTOM_Y = 0.62;

/**
 * Interior height, floor to ceiling.
 *
 * `TALLEST_CHILD_HEIGHT` rather than `KID_HEIGHT`, per ARCHITECTURE-DECISIONS
 * §147 — *"a child's height is `TALLEST_CHILD_HEIGHT` (2.97 m), not
 * `KID_HEIGHT`"* — because children wear hats on rides and a ceiling that
 * clips a party hat is the same bug as a duck bar that does. `RIDER_HEADROOM`
 * (0.4 m) is the park train's own allowance over a rider's head, borrowed here
 * so the two vehicles answer "how much room over a child?" with one number.
 *
 * This used to carry a paragraph arguing that **children are seated with their
 * origins on the floor**, not on the cushions, because *"sitting costs exactly
 * what standing costs"*. It was wrong twice over, and Jim found both by riding
 * the bus on 7 August 2026: *"the children on the bus aren't sitting on seats,
 * they're clipped through the floor while on the inside view"*.
 *
 * They were not sitting because nothing ever posed them — see
 * {@link CAT_BUS_SEAT_Y} — and they were through the floor because the constant
 * that says where the floor is said the wrong thing; see {@link CAT_BUS_FLOOR_Y}.
 */
export const CABIN_HEIGHT = TALLEST_CHILD_HEIGHT + RIDER_HEADROOM;

/** Wall thickness either side of the seats. */
export const WALL_THICKNESS = 0.16;

export const BODY_HEIGHT = CABIN_HEIGHT;

/**
 * How much bigger every *small* feature is than in the original drawing.
 *
 * The body above is now stated in real metres, but the ears, whiskers, paw
 * prints, bumpers and door furniture were all drawn against a 1.55 m body. Left
 * alone they would stay shed-sized details stuck on a bus. One factor, applied
 * at each of them, keeps the drawing's proportions.
 *
 * Declared up here rather than two hundred lines down, because the floor's
 * thickness is written in it and everything that stands on the floor needs that
 * number before the model is built.
 */
export const DETAIL = BODY_HEIGHT / 1.55;

/** How thick the drawn cabin floor is. Its **top** is {@link CAT_BUS_FLOOR_Y}. */
export const FLOOR_PAN_THICKNESS = 0.08 * DETAIL;

/**
 * **The surface you stand on** — the top of the floor pan, not the underside of
 * the bus.
 *
 * This was `BODY_BOTTOM_Y`, and that is the whole of Jim's *"clipped through the
 * floor"*. `BODY_BOTTOM_Y` is where the bodywork's underside sits; the floor is
 * a pan drawn *on* it, {@link FLOOR_PAN_THICKNESS} thick. Everything that put a
 * body "on the floor" — the twelve seats, the driver — used the exported
 * constant and so stood **0.17 m under the floor they were standing on**, feet
 * buried in an opaque slab. From outside they read against the windows and
 * nobody saw it; the inside camera landing is what made it visible.
 *
 * A textbook instance of CLAUDE.md's *"two definitions of one thing"*, with the
 * sharpest possible twist: the two definitions were **the same constant**,
 * meaning the underside to the builder and the walking surface to every reader.
 * So the pan is now built from these two numbers rather than from its own copy
 * of `0.08 * DETAIL`, and the surface has a name that can only mean one thing.
 */
export const CAT_BUS_FLOOR_Y = BODY_BOTTOM_Y + FLOOR_PAN_THICKNESS;

/**
 * **The top of a seat cushion — where a seated child's bottom goes.**
 *
 * The seats are anchored here rather than at the floor, and a child parented to
 * one is posed by the game's own `applyRidePose` (see `entities/ridePose.ts`).
 * That pairing is the fix for *"aren't sitting on seats"*: `BusJourney` used to
 * do `seat.add(kid.root)` and nothing else, which left twelve children standing
 * bolt upright with the cushions passing through their shins.
 *
 * **The rig has no knee**, so a seated child's legs stick straight out in front
 * of her and her lowest drawn point is the hem of her own torso, level with her
 * origin. That is exactly what makes this simple: put the origin on the cushion
 * and she is sitting on it, feet dangling — which is what a small child on a bus
 * seat actually looks like, and what a six-year-old will recognise.
 */
export const CAT_BUS_SEAT_Y = CAT_BUS_FLOOR_Y + SEAT_PAD_HEIGHT;

/** How far off the centre line one seat sits. The one owner of "which side". */
export const SEAT_OFFSET_X = AISLE_WIDTH / 2 + SEAT_WIDTH / 2;

/**
 * **Wide enough to contain the widest child it can ever carry.**
 *
 * `SEAT_OFFSET_X` spaces the children so they do not overlap *each other*;
 * this is the separate question of whether the **bodywork** contains them, and
 * the answer has to hold for the one passenger who can be wearing a sun hat —
 * the player, who made her own look in the character creator immediately
 * before boarding. The other eleven are crowd NPCs and go bare-headed.
 *
 * Sized on {@link WIDEST_CHILD_FOOTPRINT} rather than {@link CHILD_FOOTPRINT}
 * precisely because "a child sticking out through the side of the bus" is the
 * fault being fixed here, and shipping a known remaining instance of it would
 * be absurd.
 */
export const BODY_WIDTH = 2 * (SEAT_OFFSET_X + WIDEST_CHILD_FOOTPRINT / 2 + WALL_THICKNESS);

/**
 * Slack at the front and back of the seat block, for the same reason.
 *
 * The rows are a child apart, so the front and rear children each hang half a
 * child past the outermost row centre. Without this the back row sat 0.24 m
 * through the back wall — measured, on the bus this replaces.
 */
export const ROW_END_MARGIN = Math.max(0, WIDEST_CHILD_FOOTPRINT - SEAT_PITCH) / 2;
/** Six rows, plus the driver's area up front and a little behind the back row. */
export const CABIN_LENGTH_FROM_SEATS = SEAT_ROWS * SEAT_PITCH + ROW_END_MARGIN * 2;
export const DRIVER_AREA_LENGTH = 1.45;
export const FACE_RADIUS = BODY_WIDTH * 0.52;
/** How the face sphere is squashed: full width, a little shorter, flattened toward the windscreen. */
export const FACE_SQUASH = [1, 0.92, 0.6] as const;
/** Where the face sphere's centre sits above the bus's origin — see `createCatBus`. */
export const FACE_Y = BODY_BOTTOM_Y + BODY_HEIGHT * 0.62;
export const BODY_LENGTH = CABIN_LENGTH_FROM_SEATS + DRIVER_AREA_LENGTH + FACE_RADIUS * 1.1;

/**
 * The longest walk anybody has from their seat to the door, in metres.
 *
 * Exported because `ArrivalSequence` walks children down the bus at the park's
 * ordinary pace rather than teleporting them from seat to pavement, and it has
 * to know at module scope how long to keep the bus waiting. Derived from the
 * cabin it is a walk down, so a longer bus keeps its bus waiting longer without
 * anybody adjusting a second number.
 */
export const CAT_BUS_LONGEST_WALK_TO_DOOR = CABIN_LENGTH_FROM_SEATS + BODY_WIDTH / 2;

/**
 * **How big the bus is, for anybody who has to leave room for it.**
 *
 * These were not exported, so everything outside this file that needed the
 * bus's size had a copy of it — and every copy went stale the moment the seat
 * plan was re-derived from a child who had actually been measured and the bus
 * grew from 11 m to 18 m. `layout.ts` still carries the sentence *"an 18.2 m
 * bus"* in a comment; `ENTRANCE_CLEAR_RADIUS` was 10 m, sized for the 11 m bus,
 * and stayed 10 m. That is this repo's most expensive bug shape (CLAUDE.md,
 * "Two definitions of one thing, kept in step by hand") in its plainest form:
 * the derivation was right, it simply had no way to be asked.
 *
 * **These are derived design figures, not a measurement of the built model,
 * and the difference runs both ways.** Measured on the model this file builds
 * (29 Aug 2026, tail removed): a `Box3` round it is **7.30 x 6.00 x 14.45**
 * with the door shut and **8.20** wide with it open; the bodywork — the two
 * shell bands plus the cat's face — is **5.57 x 5.13 x 14.33**.
 *
 * Against that, `CAT_BUS_LENGTH` (15.83) is 1.5 m *longer* than the bodywork it
 * names, so it is safe to reserve space with; but `CAT_BUS_WIDTH` (5.28) is
 * *narrower* than the vehicle really is at every point that matters. The face
 * and whiskers stand 1.43 m off the front of the shells; the wheels reach 3.65
 * from the centreline, 1.01 m outboard of this constant's own half-width; and
 * the open door reaches 4.55, a further 1.91 m out. Anything leaving room for
 * the bus must leave room for *those* — which is why `arrivalSightline.ts` pads
 * by a whole bus length rather than a half and takes {@link CAT_BUS_TRACK_WIDTH}
 * across, not this.
 *
 * **Nothing checks these numbers against the built model.** `check:cat-bus`
 * imports the destination, the route number and the seat count from here and
 * nothing else: it samples the *drawn* box against the park boundary, so it
 * catches a bus that grows outwards into the fence but would not notice these
 * constants drifting from the mesh. `check:bus-journey` asserts every part
 * touches the bodywork, which is a different question again. Re-measure rather
 * than trusting the figures above if you are about to rely on them — a constant
 * claiming to be the whole vehicle while describing only its box is how a 10 m
 * keep-out came to be sized for an 11 m bus in the first place.
 */
export const CAT_BUS_LENGTH = BODY_LENGTH;
export const CAT_BUS_WIDTH = BODY_WIDTH;

/**
 * **How high off its own ground the bodywork starts and stops.**
 *
 * Exported for the same reason {@link CAT_BUS_LENGTH} and
 * {@link CAT_BUS_WIDTH} are: anything asking what the bus would hit has to ask
 * the bus, not restate it. `check:entrance-road` needs the vertical span
 * because a trestle post leans — its foot can stand clear of the road while
 * the post itself passes through the bus at head height — so "does this leg
 * hit the bus" is a question about a *height range*, not a point on the
 * ground, and the range belongs to the vehicle.
 */
export const CAT_BUS_BODY_BOTTOM_Y = BODY_BOTTOM_Y;
export const CAT_BUS_BODY_TOP_Y = BODY_BOTTOM_Y + BODY_HEIGHT;

/**
 * **Where the bodywork stops and the window opening starts.**
 *
 * The old bus had no openings at all: it was one closed `RoundedBoxGeometry`
 * with transparent panes stuck on the *outside* of it. The glass was real —
 * `transparent: true, opacity: 0.34` — and completely pointless, because 2 cm
 * behind it was a solid cream wall. Jim, 7 August: *"the windows are also not
 * transparent"*. He was reading the wall.
 *
 * So the side walls are now built in two bands with a genuine gap between them,
 * divided by pillars, and the glass fills the gap. The band is placed to frame
 * a **seated child's head**, which sits a little over a metre above the seat
 * and is 1.53 m across — that is what there is to look at, and Stage B's whole ask is
 * that you can see them.
 *
 * **The sill is a seated child's shoulder line**, and that is Jim's second fault
 * of 7 August: *"the windows of the bus go all the way down to the floor of the
 * bus […] windows should only start about halfway up the sides"*. It was
 * `BODY_BOTTOM_Y + 0.55` — a picked number, 0.38 m above the actual floor, which
 * over a 2.72 m interior is glass from the ankles up. He was right.
 *
 * Derived rather than picked now, and from the thing that makes a bus look like
 * a bus: **the panel below the glass is the passengers' bodies, and the band
 * above it is their heads.** {@link KID_SHOULDER_HEIGHT} is where a child's
 * torso stops, measured off the built rig, so the glazing starts at her
 * shoulders exactly as a real coach's does.
 *
 * That lands it **44% up the side** — Jim's "about halfway", reached by
 * derivation rather than by aiming at it. The solid lower panel goes from 0.55 m
 * tall to 1.50 m, nearly tripling.
 *
 * The obvious alternative — the sill at her **chin** — was built and looked at
 * first. It is safer, in that the whole face is above the line whatever else
 * changes, but it only reaches 34% and still reads as a glasshouse rather than a
 * bus: these children are chibi, the head is 59% of their height and 1.32 m
 * across, so a chin-height sill sits barely above the seat. The shoulder line
 * hides the bottom quarter of the skull — the jaw — and leaves eyes and mouth
 * well clear; the mouth is painted 60% of the way down the face canvas, and the
 * flank captures show every face whole above the glass line.
 */
export const WINDOW_SILL_Y = CAT_BUS_SEAT_Y + KID_SHOULDER_HEIGHT;
export const WINDOW_HEAD_Y = BODY_BOTTOM_Y + CABIN_HEIGHT * 0.86;

/**
 * **The floor and the real ceiling of the cabin**, for anything that has to fit
 * inside the bus.
 *
 * The ceiling is *not* the roof. Between the window head and the roof sits the
 * header band (`cat-bus-shell-upper`), a solid slab the full width and length of
 * the cabin, so the clear interior stops at {@link WINDOW_HEAD_Y} — 0.47 m lower
 * than `BODY_BOTTOM_Y + BODY_HEIGHT` suggests.
 *
 * Exported because that difference is invisible from outside this file and cost
 * a round: the ride's inside camera was placed at `TALLEST_CHILD_HEIGHT` above
 * the floor, which is a height the cabin genuinely has — and is 0.08 m *inside*
 * the header band. The captured frame was a flat brown wall filling the screen,
 * and every check passed, because the camera really was within the bus's
 * bounding box and every child really was within its frustum.
 */
export const CAT_BUS_CABIN_CEILING_Y = WINDOW_HEAD_Y;

/**
 * **How far forward the clear interior goes**, before the cat's own face fills
 * the vehicle.
 *
 * The face is a squashed sphere `FACE_RADIUS` across, flattened to 0.6 in z, and
 * it is not a shell on the front — it *is* the whole front of the bus, with the
 * driver sitting inside it. Anything placed forward of this is inside the cat's
 * head, which is where the ride's interior camera spent a round: the frame was
 * the inside of the face's own BackSide outline shell, 0.15 m from the lens.
 */
export const CAT_BUS_CABIN_FRONT_Z =
  BODY_LENGTH / 2 - FACE_RADIUS * 0.62 - FACE_RADIUS * 0.6;
/**
 * **What colour the bus is** — cream body, pale lemon roof.
 *
 * Exported because anything drawn *over* the bus has to know: the ride's title
 * card sits on top of this vehicle on a portrait phone, and its colours were
 * chosen against grass and sky by somebody who had no way to ask what the bus
 * was painted. The yellow band came out at 1.07:1 against this roof — the same
 * brightness as the thing behind it. A colour that must contrast with another
 * colour has to be able to read it, or the two are kept in step by hand, which
 * is the bug shape this repo pays for most often.
 */
export const CAT_BUS_BODY_COLOUR = PALETTE.pathEdge;
export const CAT_BUS_ROOF_COLOUR = new Color(PALETTE.flowerYellow)
  .lerp(new Color(0xffffff), 0.35)
  .getHex();

/** Thickness of the posts between one window and the next. */
export const PILLAR_Z = 0.26;

/**
 * **How much bigger the wheels are than they were drawn.**
 *
 * Jim, 29 August 2026: *"cat bus wheels should be double current size."* (The
 * ask arrived first as "50% larger" and was corrected to 2x before any of it
 * was built; issue #364 carries both.) One factor, named, so that the radius,
 * the track width, the arch gap and the check that guards them all move
 * together if it is ever retuned again.
 *
 * His standing scale ruling is what makes this right rather than a problem to
 * be minimised: **recognisability beats proportion**, and geometry that would
 * be implausible on a real vehicle is fine so long as it works. A 2.13 m tall
 * wheel reads, at a glance, as a big friendly wheel.
 */
export const CAT_BUS_WHEEL_SCALE = 2;

export const WHEEL_RADIUS = BODY_BOTTOM_Y * 0.86 * CAT_BUS_WHEEL_SCALE;
/**
 * Tyre width, unchanged from the original drawing.
 *
 * Deliberately *not* scaled with the radius. Scaled, a wheel 2x across would be
 * 1.49 m thick and the bus would be three metres wider still for no gain; left
 * alone, the tyre comes out 2.13 m tall and 0.73 m wide — a 2.9:1 ratio, which
 * is very nearly what a real road tyre measures. The wheel got bigger, not
 * fatter.
 */
export const WHEEL_WIDTH = 0.34 * DETAIL;

/**
 * How far the outline shells stand proud of the bodywork they hang on.
 *
 * `addOutline` pushes a copy of the geometry out along its normals by exactly
 * this, so **the bus's true outer surface is this much further out than
 * `BODY_WIDTH / 2`**. Anything asked to stand clear of the bus has to clear the
 * outline too, or it clears the box and clips the line drawn round it — which
 * is a 4 cm error and precisely the size of gap nobody notices until it is on
 * screen.
 */
export const OUTLINE_THICKNESS = 0.02 * DETAIL;

/**
 * **The wheels stand entirely outboard of the bodywork, and that is the whole
 * answer to "does a 2x wheel end up inside the bus?".**
 *
 * At the old radius the wheels were half-buried in the flanks: centre at
 * `BODY_WIDTH / 2 - 0.05 * DETAIL`, so the inboard face sat at x 2.16 — a good
 * 0.32 m *inside* the cabin's inner wall at 2.48. That was invisible and
 * harmless while the tyre only reached y 1.05, because everything it passed
 * through down there is the solid lower shell.
 *
 * Doubled, it reaches **y 2.133**, which is 1.34 m above the cabin floor and
 * 9 cm outboard of the cushions. A black cylinder would have stood in the bus
 * beside the passengers, and the ride's interior camera looks straight at it.
 *
 * Raising the ride height cannot fix that. The window sill is derived from
 * `BODY_BOTTOM_Y`, so `sill - wheelTop` is exactly `BODY_BOTTOM_Y - 0.62`
 * however high the bus is lifted — every centimetre of arch you buy is a
 * centimetre added to the step a six-year-old has to make getting off, and
 * clearing the *floor* would need `BODY_BOTTOM_Y ~= 1.96`, chest-high on a
 * 2.12 m child.
 *
 * So the wheels move out instead, and the clearance is then **guaranteed by
 * lateral separation rather than by a height a downstroke can eat**. Nothing
 * about the floor, the seats, the door, the step or the route changes. It also
 * happens to be what a toy looks like.
 *
 * Derived from the widest thing on the axle — the fender, not the tyre — so it
 * is the *whole* assembly that clears, not just the rubber.
 */
export const WHEEL_CLEARANCE = 0.08;
/** Half the mudguard's width: it overhangs the tyre by 0.06 m on each side. */
export const FENDER_HALF_WIDTH = WHEEL_WIDTH / 2 + 0.06;
/** How thick the mudguard's plates are, radially. */
export const FENDER_THICKNESS = 0.11;
/** How much further in than its half width each mudguard runs, so that it touches the bodywork instead of floating beside it. */
export const FENDER_REACH_IN = 0.03;
/** How far each plate's outline shell stands proud of it — including inwards. */
export const FENDER_OUTLINE_THICKNESS = 0.012 * DETAIL;
/**
 * How far round the wheel the mudguard reaches, **as one swept arc**.
 *
 * ## Not a torus, and that was found by measuring rather than by reading
 *
 * The mudguard started as a half-`TorusGeometry`, which is the obvious shape
 * for it — and a torus's tube has to be at least half the wheel's width
 * (0.36 m) to cover the tyre, while the arch gap was 0.35 m. So the tube's
 * innermost surface sat 0.12 m *inside* the tyre it was supposed to clear: a
 * mudguard driven through its own wheel, at rest, before the suspension moved
 * at all. Nothing about it looked wrong in the source.
 *
 * What that bug actually needed was a shape whose **inner surface is at a
 * fixed radius by construction, with its width a free parameter rather than
 * the same number as its clearance**. An extruded annular sector is exactly
 * that, and so was the arc of flat plates that replaced the torus first.
 *
 * ## And not plates either, which took two goes to see
 *
 * The plates were tuned twice — five over 2.44 rad, then eight over 1.6 — and
 * both times from a side elevation, where they duly read as a curve. **The
 * game never looks at the bus from the side.** It looks *down* at it from an
 * isometric camera about 30 m up, and from there a 92-degree arc capping the
 * top of the tyre is seen almost edge-on: what is on screen is eight plate
 * *edges* stacked one behind another, each with its own ink outline, which
 * reads as a little stack of planks — a pallet bolted to the flank, not an
 * arch over a wheel. The review found it by rendering the arrival and looking,
 * and the second retune had moved the problem rather than removed it.
 *
 * So: **one mesh, one outline, one silhouette.** An `ExtrudeGeometry` of an
 * annular sector is a genuine swept arc, so there are no internal edges to
 * count from any angle, and its single ink outline draws the arch's own
 * profile instead of eight parallel lines across it.
 *
 * And the arc **widens to 2.6 rad (149 degrees)**, down past the hub on both
 * sides rather than capping the crown. Seen from above that is the half of the
 * change that matters: an arc that reaches below the wheel's centre presents
 * its curvature to a camera looking down, where one that stops at 46 degrees
 * either side of top has almost none to present.
 *
 * Judged from the game's own isometric camera this time, not from a side
 * elevation. That is the actual lesson here and it is why it is written down.
 */
export const FENDER_ARC = 2.6;
/** How many segments the swept arc is tessellated into. Smooth, not faceted. */
export const FENDER_ARC_SEGMENTS = 32;
/** Half the track: where a wheel's centre plane sits, either side. */
export const WHEEL_X = BODY_WIDTH / 2 + OUTLINE_THICKNESS + WHEEL_CLEARANCE + FENDER_HALF_WIDTH;
/** Front axle first, then rear. Where the wheels were before, unchanged. */
export const WHEEL_Z = [BODY_LENGTH * 0.28, -BODY_LENGTH * 0.3] as const;
export const WHEELBASE = (WHEEL_Z[0] ?? 0) - (WHEEL_Z[1] ?? 0);

/**
 * **How big the bus is across the wheels** — for anything leaving room for it.
 *
 * {@link CAT_BUS_WIDTH} is, and stays, the *bodywork*: its own docblock is
 * emphatic that the bodywork and the silhouette are different numbers and that
 * confusing them is how a 10 m keep-out came to be sized for an 11 m bus. The
 * wheels used to stand 0.26 m proud of the flanks and nothing accounted for it;
 * doubled and moved outboard they stand a good deal further, and a road sized
 * on the bodywork would have a bus driving down it with its tyres in the grass.
 *
 * So this exists rather than a second copy of the sum appearing in `road.ts`.
 */
export const CAT_BUS_TRACK_WIDTH = 2 * (WHEEL_X + FENDER_HALF_WIDTH);

/**
 * **How far the sprung body may move, and the one place those limits live.**
 *
 * Jim, 29 August 2026: the bus *"should bob up and down while it drives on its
 * suspension to look more realistic"*.
 *
 * These are hard clamps applied in `animate`, not hopes about what the spring
 * will do. That matters because the arch gap below is *derived from them*: if
 * the body could drop further than it says here, it would drive a fender down
 * onto a tyre, and "the wheels do not intersect the body" would be false at the
 * bottom of a bump rather than at rest — which is exactly the failure a still
 * frame cannot show and `check:cat-bus-suspension` exists to catch.
 *
 * Heave in metres; pitch and roll in radians.
 *
 * **Sized in pixels on the screen, not in metres on the bus.** The first cut
 * of this was 0.08 m and 0.014 rad, defended in this very docblock as
 * *"10 cm and a degree, because a bus that visibly lurches reads as broken
 * rather than sprung"*. That is the right instinct for a driving game seen
 * from the cab and the wrong one here: the park is seen from ~30 m up, and
 * that clamp — which the road only ever half used — came out at **0.0645 m
 * peak to peak, about 2 px**. Sampled frame by frame through a real arrival it
 * was arithmetically a suspension and perceptually a rigid bus, and the review
 * found it by measuring the running game rather than by reading this file.
 *
 * As tuned the drive-in heaves **0.3298 m peak to peak**, which is **10.3 px**
 * in the arrival camera, and body-against-wheel measures **11.3 px** as a
 * projected screen offset. It reads as a clean swell of about one and a half
 * cycles at ~0.7 Hz.
 *
 * **How to measure this, because the obvious way is wrong.** Pixels here mean
 * *project the point through the live render camera every frame and subtract*.
 * They do not mean "metres times a scale read off the picture": the scale is
 * different in every camera phase (31.1 px/m at the arrival camera, 41.9 px/m
 * after hand-over — the arrival camera sits further back), so multiplying one
 * phase's metres by another phase's scale silently mixes two moments. That is
 * exactly how this docblock first claimed 13.4 px.
 *
 * And **do not derive the scale from the tyre's silhouette**, which is the
 * trap under that one. A tyre is a *cylinder*, not a flat vertical ruler: seen
 * from an isometric camera its 0.74 m of axial width foreshortens into the
 * screen's vertical axis and pads the silhouette well beyond the 2.133 m disc,
 * so `silhouette / diameter` overstates the vertical scale by about a third
 * (86-87 px suggests ~41 px/m where the camera's real answer is 31.1). Two
 * plausible measurements of the same frame, disagreeing by 35%, and only the
 * one that goes through the camera matrix is answering the question asked.
 *
 * These numbers are Jim's standing ruling that **recognisability beats
 * proportion** applied to motion instead of to size — the same ruling that
 * gave this bus 2.13 m wheels. A real coach does not lean like this. A big
 * friendly cartoon cat pulling away from the kerb does.
 *
 * The three are not interchangeable, and the exchange rate is why they are not
 * all simply doubled again:
 *
 * - **heave** costs {@link CAT_BUS_RIDE_LIFT} 1:1;
 * - **pitch** costs it `NOSE_Z` = ~7.9 m per radian, because the cat's chin
 *   hangs 7.9 m in front of the centre and a nose-down bump is what puts it
 *   through the road. So pitch buys the most visible motion per radian *and*
 *   the most ride height per radian, and it is deliberately the one held back;
 * - **roll** costs `FACE_RADIUS` and only ever shows on a corner, which is
 *   `BusJourney` and not the arrival.
 *
 * ## The rock, and why this limit went up (29 August 2026)
 *
 * Jim, having watched the bob he asked for: *"the bus's bob should also be a
 * rocking back and forth, since it has suspension at the front and back."*
 *
 * He is describing a limit, not a missing mechanism. The two-axle spring below
 * has always produced pitch — the road carries a wave two wheelbases long
 * precisely so that it does — and **the clamp was eating it**. Sampled off the
 * running game during an outside shot of the intro ride, the body sat at
 * exactly `-0.028` rad on the first frame captured and again later in the
 * strip: the rock was saturating its own limit, which is why it read as a bus
 * that went up and down rather than one that nodded.
 *
 * So the pitch limit is **0.042 rad (2.4 degrees)**, half again what it was,
 * and the road's pitch term is raised to match so the nod is continuous rather
 * than a clipped square wave at the peaks. That is 0.33 m of nose travel either
 * way against the heave's 0.20 m, and the two run at **different rates** — one
 * wheelbase of road is a pure heave input at 0.65 Hz, two wheelbases a pure
 * pitch input at 0.33 Hz — so the nose dips out of step with the body rising,
 * which is the thing being asked for. Nothing was added to make that happen;
 * it is what a two-axle spring on a road does, once it is allowed to.
 *
 * **Still gentle, and deliberately still the limit held back hardest.** 2.4
 * degrees is a nod, not a lowrider: the exchange rate above is unchanged, and
 * pitch is still the most expensive of the three, costing `NOSE_Z` = 7.9 m of
 * ride height per radian.
 */
export const CAT_BUS_MAX_HEAVE = 0.2;
export const CAT_BUS_MAX_PITCH = 0.042;
export const CAT_BUS_MAX_ROLL = 0.05;

/**
 * **How far the suspension can move a point of the sprung body**, up or down,
 * from where it rests — the one owner of that sum. Full heave, plus the pitch
 * contribution at the point's distance along the bus, plus the roll
 * contribution at its distance across it (small angles: the three limits are
 * radians and metres, so this is metres). Every derivation from the limits
 * reads this — the ride height (at the chin), the mudguard gap (at a wheel),
 * the step (at the door), and the driven top (at the crown of the face) — so
 * raising a limit moves all of them together and none can be restated stale.
 */
export function suspensionTravelAt(z: number, x: number): number {
  return CAT_BUS_MAX_HEAVE + CAT_BUS_MAX_PITCH * Math.abs(z) + CAT_BUS_MAX_ROLL * Math.abs(x);
}

/**
 * **How much higher the sprung body rests than it is drawn** — the ride height
 * the doubled wheels bought.
 *
 * This is not decoration and it is not a taste call. The cat's face is a
 * squashed sphere whose chin hangs to **y = 0.14 m**, 7.86 m forward of the
 * bus's centre. Pitch the body nose-down by `CAT_BUS_MAX_PITCH` and that point
 * drops 0.11 m; add full heave and a full lean and it is 0.30 m below where it
 * started, which is 0.16 m *under the road*. The bus would plough its own chin
 * through the tarmac on the first bump — and this was found by
 * `check:cat-bus-suspension` reporting `y=-0.1597`, not by looking at it, which
 * is the entire argument for having the check.
 *
 * So the body rests high enough that the worst pose still clears. Derived from
 * the three limits above at the furthest, lowest point of the vehicle, with 15%
 * over, rather than picked — raise a limit and this rises with it.
 *
 * **It is applied to the chassis, so it is invisible to everything inside the
 * bus.** `CAT_BUS_FLOOR_Y`, `CAT_BUS_SEAT_Y` and `CAT_BUS_CABIN_CEILING_Y` are
 * all in the body's own space and none of them changes; the seats, the driver,
 * the twelve children and the ride's interior camera all move together and none
 * of them can tell. What does change is how far it is down from the step to the
 * pavement, from 0.51 m to 0.78 m — which is the honest consequence of fitting
 * wheels twice the size, and is what a bus with big wheels looks like.
 */
/** Where the face sphere's centre sits along the bus — see `createCatBus`. */
export const FACE_Z = BODY_LENGTH / 2 - FACE_RADIUS * 0.62;
export const NOSE_Z = FACE_Z + FACE_RADIUS * 0.6;
export const CAT_BUS_RIDE_LIFT = suspensionTravelAt(NOSE_Z, FACE_RADIUS) * 1.15;

/**
 * The gap between a tyre and the mudguard over it, **at rest**.
 *
 * Derived from the travel above rather than picked, and by the worst case a
 * wheel can actually see: full heave, plus the pitch contribution at whichever
 * axle is furthest from the centre, plus the roll contribution at the track.
 * The 1.35 is the margin over that — the bus never quite bottoms out, which is
 * how a suspension is supposed to be set up.
 *
 * The fender rides on the **chassis**, so this gap genuinely opens and closes
 * as the bus bobs. That is what makes the suspension visible from outside at
 * all, and it is what the check measures.
 *
 * The outline shell is added on rather than ignored: `addOutline` pushes a copy
 * of each plate out along its normals, and on a plate's *inner* face "out" is
 * towards the tyre. Left out of the sum it ate a third of the margin, and
 * `check:cat-bus-suspension` duly reported the tightest gap as 0.029 m where
 * the derivation promised 0.071 — a small number, but the derivation being
 * wrong is the interesting part, not the size of the error.
 */
export const WORST_BODY_DROP_AT_A_WHEEL = suspensionTravelAt(Math.max(...WHEEL_Z.map(Math.abs)), WHEEL_X);
export const CAT_BUS_ARCH_GAP =
  WORST_BODY_DROP_AT_A_WHEEL * 1.35 + FENDER_OUTLINE_THICKNESS;

/**
 * **The mudguard's swept arc, as four numbers rather than as four expressions
 * written twice.**
 *
 * The arch used to derive these inline where it was extruded, which was fine
 * while it was the only thing that knew the shape. The modelled paws
 * ({@link buildFenderPaw}) sit on the front end of that arc, so there are now
 * two readers — and a paw placed from its own copy of `WHEEL_RADIUS +
 * CAT_BUS_ARCH_GAP` would be exactly the second-surface-tracking-a-first bug
 * CLAUDE.md is emphatic about: retune the arch gap and the paw floats off the
 * mudguard, in the running game only, with nothing in the source looking wrong.
 *
 * `FENDER_ARC_FROM` is the **front** end of the arc, and that falls out of the
 * geometry rather than being asserted: the section is drawn in the shape's own
 * xy plane and the mesh is then turned a quarter turn about y, which maps the
 * shape's +x onto the bus's +z — forward. So the smaller of the two arc angles
 * is the leading edge, whichever way `FENDER_ARC` is later widened.
 */
export const FENDER_INNER_RADIUS = WHEEL_RADIUS + CAT_BUS_ARCH_GAP;
export const FENDER_OUTER_RADIUS = FENDER_INNER_RADIUS + FENDER_THICKNESS;
export const FENDER_ARC_FROM = Math.PI / 2 - FENDER_ARC / 2;
export const FENDER_ARC_TO = Math.PI / 2 + FENDER_ARC / 2;

/**
 * The spring itself: stiffness and damping, as a plain second-order system.
 *
 * `sqrt(46)` is 6.8 rad/s — a bob a shade over one cycle a second, which is
 * about what a real bus body does and slow enough for a six-year-old to see it
 * happen. Damping ratio comes out at 0.55: under-damped on purpose, so a bump
 * gives two or three visible oscillations rather than one dead thud.
 *
 * **It is integrated with semi-implicit Euler, which depends on `Loop`'s
 * `MAX_FRAME_DELTA` and should say so.** Explicit integration of a spring this
 * stiff diverges above `dt` of about 0.2 s, where it would flap between the
 * clamps every frame instead of oscillating. That is unreachable only because
 * `Loop` clamps a frame to `MAX_FRAME_DELTA` = 1/12 s, measured stable there
 * (worst heave 0.033 m at 1/12 against 0.032 m at 1/60). The dependency is
 * real and silent: raise `MAX_FRAME_DELTA` past ~0.2 and this breaks with
 * nothing pointing back here, so this sentence is the pointer.
 */
export const SPRING_RATE = 46;
export const SPRING_DAMPING = 7.4;

/**
 * The road surface, as a height in metres at a distance travelled.
 *
 * **A function of *where the bus is*, not of what time it is** — that one
 * choice is the difference between a suspension and a decoration. A fixed sine
 * on `elapsed` keeps bobbing while the bus stands at the kerb with its door
 * open, which is exactly the "box sliding along" the brief rules out; sampled
 * on distance, the bobbing stops dead when the bus stops, resumes when it pulls
 * away, and gets busier the faster it goes, all for free and all correct.
 *
 * The rear axle samples this one wheelbase behind the front, so **the back of
 * the bus hits the same bump the front just did**, a wheelbase later. That
 * lag is most of what reads as "a real vehicle" rather than "a body on a
 * spring", and it costs one subtraction.
 *
 * ## The wavelengths are measured in wheelbases, and that is the whole trick
 *
 * Because of that lag, **what a bump turns into depends entirely on how it
 * compares with the wheelbase**, and the first cut of this file did not know
 * that. Its three terms were incommensurable numbers picked to avoid a
 * repeat — `0.83`, `1.97`, `4.31` rad/m — and the longest of them happened to
 * land at 7.6 m against a 9.2 m wheelbase, which is very nearly antiphase. So
 * the two axles pushed *against* each other: the difference (pitch) saturated
 * its clamp while the average (heave) very nearly cancelled, and the bus
 * managed 0.0645 m of bob — about 2 px — on a road with 0.11 m of bump in it.
 * The amplitude was not the only thing that was too small: most of what there
 * was was being thrown away.
 *
 * So the terms are derived from {@link WHEELBASE} instead of picked:
 *
 * - a wave **one wheelbase long** puts both axles at the same point on it, so
 *   it is a pure **heave** input — the body lifts and drops flat, which is the
 *   motion Jim actually asked for. At 6 m/s it comes in at 0.65 Hz, a lazy
 *   bounce a six-year-old can watch happen;
 * - a wave **two wheelbases long** puts the axles exactly antiphase, so it is
 *   a pure **pitch** input — the nose and tail see-saw, 0.33 Hz;
 * - a third of a wheelbase adds fine texture, and lands near the spring's own
 *   6.8 rad/s so it reads as the road rather than as the body.
 *
 * They are still mutually irrational once the phases are in, so there is no
 * pattern to learn; they are simply aimed now. Total amplitude 0.26 m: the
 * road through the park is still tarmac, but this is a cartoon.
 *
 * ## The pitch term carries more of it now
 *
 * Jim's *"should also be a rocking back and forth"* is answered here as well as
 * at `CAT_BUS_MAX_PITCH`, and the two halves are not interchangeable. Raising
 * the clamp alone lets through more of the pitch the road already had, but the
 * road only had 0.075 m of it against 0.135 m of heave, so the nod stayed the
 * junior partner and spent its time clipped flat at the peaks — a bus that
 * lurches to a stop against a limit and holds there is not a bus on springs.
 *
 * So the **two-wheelbase (pure pitch) term is raised to 0.105 and the
 * one-wheelbase (pure heave) term trimmed to 0.12**: a rock roughly the size of
 * the bob rather than half of it, and comfortably inside the new clamp rather
 * than sitting on it. The total amplitude barely moves, so this is a
 * redistribution of the same road rather than a rougher one — the bus is not
 * being shaken harder, it is being shaken in a way that shows its two axles.
 */
export const HEAVE_WAVE = (Math.PI * 2) / WHEELBASE;
export function roadHeightAt(distance: number): number {
  return (
    Math.sin(distance * HEAVE_WAVE) * 0.105 +
    Math.sin(distance * HEAVE_WAVE * 0.5 + 1.7) * 0.135 +
    Math.sin(distance * HEAVE_WAVE * 3 + 3.9) * 0.035
  );
}

/**
 * The doorway, sized by the child who walks down out of it.
 *
 * `TALLEST_CHILD_HEIGHT` again, not `KID_HEIGHT`: a door that decapitates a
 * party hat is the same bug as a ceiling that does.
 */
export const DOOR_HEIGHT = TALLEST_CHILD_HEIGHT + 0.2;
export const DOOR_WIDTH = SEAT_WIDTH * 1.15;

/** How far the door swings open, in radians, at `doorOpen = 1`. */
export const DOOR_SWING = 2.85;

/**
 * **Where the bus's body sits in its own local space** — hoisted to module
 * scope so {@link CAT_BUS_DOOR_DROP} can be answered without building a bus.
 *
 * These were function-scope locals inside {@link buildCatBus}. Nothing about
 * them varies per bus or per seed: every input is a module constant, so the
 * values were always fixed — they were merely *unreachable*, which is a
 * different thing and a far more dangerous one. See {@link CAT_BUS_DOOR_DROP}.
 */
export const CABIN_LENGTH = BODY_LENGTH - FACE_RADIUS * 1.1;
export const BODY_CENTRE_Z = BODY_LENGTH / 2 - CABIN_LENGTH / 2 - FACE_RADIUS * 0.55;
export const DOOR_Z = BODY_CENTRE_Z - CABIN_LENGTH * 0.28;
export const STEP_X = -(BODY_WIDTH / 2 + 0.16 * DETAIL);
export const STEP_Z = DOOR_Z + DOOR_WIDTH / 2;

/**
 * **Where a child lands when she steps off the bus, in the bus's own local
 * space — the one owner.**
 *
 * Straight out from the step and clear of the sill. `buildCatBus` returns this
 * same object as its `doorDrop`, and the arrival camera reads it from here,
 * so there is exactly one expression for "where the door puts her down".
 *
 * **Why this had to be hoisted, rather than left to the built bus.** The
 * arrival camera's geometry — which way the shot faces, how far back it
 * stands — is derived from where the door is relative to the gate. That
 * derivation happens at module scope; the door drop used to exist only on a
 * *built* bus. A value that is deterministic but unreachable is precisely the
 * shape that gets hand-copied into a second definition and then drifts, which
 * CLAUDE.md names as this repo's most common bug by a distance. The fix is to
 * make the real value reachable, never to write down a constant that "should
 * match" it — a comment promising two numbers agree is not a mechanism.
 */
export const CAT_BUS_DOOR_DROP = {
  x: STEP_X - 0.77 * DETAIL,
  z: STEP_Z,
} as const;

/** The back of the cabin, which the seat rows are counted from. */
export const CABIN_BACK_Z = BODY_CENTRE_Z - CABIN_LENGTH / 2;

/** Where a row of seats sits along the bus, and so where its window goes. */
export function rowZ(row: number): number {
  return CABIN_BACK_Z + ROW_END_MARGIN + SEAT_PITCH * (row + 0.5);
}

/** The middle of the driver's seat, along the bus. */
export const DRIVER_Z = CABIN_BACK_Z + CABIN_LENGTH - DRIVER_AREA_LENGTH * 0.5;

/** How long a side window is: one row, less the post between it and the next. */
export const WINDOW_LENGTH = SEAT_PITCH - PILLAR_Z * DETAIL;

/** Each side's rows with a window. On the left the door takes the place of one, or of two it reaches into. */
export const WINDOW_ROWS = {
  right: Array.from({ length: SEAT_ROWS }, (_, row) => row),
  left: Array.from({ length: SEAT_ROWS }, (_, row) => row).filter(
    (row) => rowZ(row) + WINDOW_LENGTH / 2 < DOOR_Z || rowZ(row) - WINDOW_LENGTH / 2 > DOOR_Z + DOOR_WIDTH,
  ),
} as const;

/** The plane the glass stands in, out from the middle: half way through the flank. */
export const GLASS_X = BODY_WIDTH / 2 - WALL_THICKNESS * 0.85;

/** The plane across the neck where the striped coat ends and the head, with the face on it, begins. */
export const NECK_Z = 4.95;

/** What `catBus.glb` holds, and what `catBus.ts` asks it for. */
export const CAT_BUS_PARTS = ['coat', 'head', 'lining', 'floor', 'door', 'glass', 'door_glass', 'ear', 'ear_inside', 'wheel', 'hub', 'seat', 'bean'] as const;
