import { CylinderGeometry, Group, Mesh, MeshBasicMaterial, Object3D, PerspectiveCamera, Quaternion, Raycaster, Vector3 } from 'three';
import { rayMeets } from '../../core/rayMeets';
import { fitCameraToViewport } from '../../core/RideCamera';
import { CHUTE_ENVELOPE, troughFloorAt, type SlideFrame } from '../building/SlideRide';
import { castleQuaternionAt, castleToWorld, castleTowerSolids } from '../building/layout';
import { upFor } from '../up';
import { savedAnswer } from '../prebuilt/answers';
import { SLIDE_LANDING_RUN } from './landing';
import { notToon } from '../../art/style/notToon';

/**
 * **The ginormous slide is cut like a real on-ride video**: trackside cameras
 * intercut with the cart cam.
 *
 * Jim's ruling, 6 August 2026: *"let's change the slide camera to alternate
 * between a fixed camera aimed at the character and a chase camera behind them,
 * then I don't mind the body being hidden because it will still be shown for the
 * static camera"*.
 *
 * ## Why there has to be a second camera at all
 *
 * The chase shot was measured, in pixels through the live ride camera: **head
 * ~2500 px, body 0 px**. That is not a bug with a fix in it. She rides on her
 * back, **feet first**, so her feet point down the slide and her head points
 * back up it — straight into a lens sitting behind her. *Her own head is between
 * the camera and the rest of her by construction*, and no amount of moving the
 * chase eye changes that without giving up the over-the-shoulder speed shot,
 * which is the one thing the chase camera is good at.
 *
 * So the chase shot is left exactly as it is, and a **second** shot carries her
 * body. That is also the visual language a six-year-old already knows: every
 * real theme-park on-ride video cuts between a camera bolted to the cart and
 * cameras bolted to the track.
 *
 * ## The cut, and why it is a cut
 *
 * **Hard cut. No blend, ever.** Three reasons, in order of how much they matter:
 *
 * 1. The jump is enormous. The chase eye is 4.35 m behind her and moving at
 *    about {@link GIANT_SLIDE_SPEED}; the trackside eye is {@link TRACKSIDE_STANDOFF_FLOOR}–{@link TRACKSIDE_STANDOFF_CEILING}
 *    metres away, well above the chute, and bolted to the ground. A blend across
 *    that is a camera **flying through the air**, which reads as a mistake
 *    rather than as an edit.
 * 2. The two shots do not even agree about where to point. The chase looks
 *    forward along the chute; the trackside camera looks *at her*. Interpolating
 *    those aims sweeps the view across the sky in between.
 * 3. Rhythm. At {@link BEATS} beats over a 8.4–12.9 s ride each shot is 1.0–1.6
 *    seconds, and a half-second blend would spend a third of every shot in
 *    motion. The cuts **are** the rhythm; smearing them destroys it.
 *
 * Real on-ride videos hard-cut for exactly these reasons.
 *
 * ## The rhythm, and which shot it opens on
 *
 * The ride is **8.4–12.9 s** on the sixteen checked-in parks (it was 11.45 s on
 * the canonical seed when this was first cut). Eight beats, alternating,
 * starting on the chase:
 *
 * ```
 *   chase | TRACKSIDE | chase | TRACKSIDE | chase | TRACKSIDE | chase | TRACKSIDE
 * ```
 *
 * - **Eight, since #891; it was six.** Half the beats are trackside either way,
 *   so she is properly on screen for **half** the ride, which is what Jim's
 *   ruling is *for*. Six was chosen against an 11.45 s ride, where eight would
 *   have put every shot under 1.5 s. The parks then grew, and a six-beat
 *   trackside shot came to hold up to 2.1 s and 13 m of chute that turns, often
 *   both ways: on **10 of 16** checked-in parks, no eye the search below can
 *   stand both kept her torso in sight on every frame and showed the 0.40% of
 *   frame `check:slide-rider` passes — the best clear eye on the failing beats
 *   read 0.00–0.38%, though eyes scoring 0.44–0.83% stood there with her torso
 *   behind the near lip on some frame. Measured at eight on the same parks,
 *   **12 of 16** pass as they stand (the other four are re-solved), and the
 *   worst eye of the six parks that passed at six rose from 0.49–0.99% to
 *   0.79–1.70%. Ten beats passed 14 of 16, at 1.0–1.3 s a shot: frantic.
 * - **Equal fractions of the solved arc**, so the rhythm a child feels is the
 *   same on every seed rather than drifting with the route's length. This is the
 *   argument `SlideRide`'s `BAND_PERIOD` already makes for the see-through
 *   bands, and it is why the beats are not written in seconds.
 * - **Except a trackside beat no eye can see her all the way through**, which
 *   is cut to later, the chase before it running on, a sixteenth of a beat at a
 *   time and never past half of it (`planSlideShots`). Since the chute runs out
 *   onto the ball pit's floor (`slide/runOut.ts`, 14 December 2026) its last
 *   beat drops 1.3 m more, most of it over the pit's wall: an eye low enough to
 *   show her coming off the lip is too low to see over the near lip where the
 *   beat starts, and one over the start sees her down the drop end-on. On four
 *   parks of sixteen no eye did both — park 7 hid her for 44 of 96 frames, park
 *   1 for 26 of 83 — and cutting 1.1-2.6 m later (parks 1, 5, 6 and 7) found
 *   one that sees her on every frame, for a last shot of 1.1-1.3 s.
 *   The last beat may be cut to as late as three quarters of the way down
 *   it, because its eye also holds on her landing and has to keep well off
 *   it (`LANDING_EYE_CLEARANCE`): on park 13 no eye far enough off sees her
 *   through the beat cut half way (53 moments hidden), so the chase runs on
 *   9/16 of it and the landing shot opens 4.5 m short of the mouth. Measured
 *   on the sixteen parks, the last shot has 0.69-1.37 s of chute in it (park 13
 *   the least) and then holds on her through the landing for 0.8-2.2 s more.
 * - **It opens on the chase.** The first beat is the flat lip at the top (the
 *   chute is dead level until t≈0.22 and only then starts to fall), so the ride
 *   begins with speed and height and *no idea what you look like* — and the
 *   first cut out to a trackside camera lands near the start of the plunge (at
 *   six beats almost exactly on it; at eight, an eighth of the way down, a
 *   little before). Cutting on the action, and the reveal — *"that's me, up
 *   there"* — arrives with the drop. Opening wide and cutting in is
 *   documentary grammar; this is a thrill ride, so it is the other way round.
 * - **It closes on a trackside shot**, of her flattening out low over the grass
 *   on the run into the ball pit. That is where she is nearest the ground and
 *   most legible, and it is the last thing seen before the ride hands her back.
 *
 * ## Where a trackside camera can stand — measured, not guessed
 *
 * The eye is placed in the **chute's own frame** (the `right`/`up` pair
 * perpendicular to the tangent, the same construction `SlideRide.sampleFrames`
 * sweeps the trough along), at an elevation angle and a standoff distance.
 * Sweeping both and asking "can this one eye see a rider lying in the trough all
 * the way through its beat?", raycast against the chute *and* the castle:
 *
 * | elevation | worst beat coverage |
 * |---|---|
 * | 40° | **41–59%** |
 * | 45° | 83–90% |
 * | **50°** | **100%** |
 * | 55°–65° | 100% |
 *
 * **Standoff made no difference whatsoever** — 4.5 m and 9.0 m score identically
 * at every elevation. That is the whole insight: what cuts her out of the shot
 * is the **hand-rail along the near side of the trough**, and clearing a rail is
 * a question of *angle*, which does not care how far away you stand. So the
 * elevation is pinned to the measurement and the standoff is left free to be
 * chosen purely for how big she reads.
 *
 * The bare rail geometry says 34° would do. The measured threshold is 50°, and
 * the extra 16° is because the chute **turns** inside a beat — up to ~90° of
 * heading on the tightest bend — so at the beat's ends the eye is looking along
 * the trough obliquely and the near wall is effectively taller. A number taken
 * from the profile alone would have been wrong by that margin, which is why it
 * was measured on the built chute instead.
 *
 * ### 55° cleared occlusion and still failed legibility — a second, later measurement
 *
 * The table above answers "is the ray to her blocked at all", which is a real
 * question but not the one `check:slide-rider`'s trackside clause actually asks
 * (added 6 August, after this table was measured): **how much of her body fills
 * the frame**, not merely whether a single ray reaches her. 55° passed the
 * occlusion sweep and still let a rider's body collapse to 0.11% of frame
 * against the check's 0.40% floor — found on beat 1 of the canonical seed, at
 * the far end of its span (t≈0.333), where her chute-relative heading has
 * swung ~45° from the beat's own midpoint (which is where the eye's `right`/`up`
 * frame is built) and the beat's pitch is almost flat (≈3.7°). The occlusion
 * sweep is binary — a ray either lands on her or it does not — so it cannot see
 * a rider who is technically unoccluded but reduced to a sliver by being viewed
 * nearly end-on down the trough. That is a second, independent failure mode
 * from the hand-rail cut the 50°/55° figures were tuned against, and it needed
 * a second measurement to find.
 *
 * Re-measured directly against `check:slide-rider`'s own pixel-fraction floor
 * (not the occlusion raycast) by sweeping elevation and standoff together and
 * rendering the actual worst frame: **standoff turns out not to be inert after
 * all** once legibility rather than bare occlusion is the question — a bigger
 * standoff *and* a steeper elevation both help, up to a point, and pushing
 * either one alone past its own sweet spot makes it worse again (she reads
 * smaller from further away; a near-vertical eye loses its lateral spread).
 * **75°, at the existing 7 m standoff, is where the same worst frame that
 * measured 0.11% measures 0.48%** — 20% of headroom over the 0.40% floor,
 * without moving the standoff at all. The other two trackside beats, which
 * already passed, get *better* too (their own worst samples rose from 0.56%
 * and 0.77% to 1.03% and 1.17%) — steeper is safe everywhere on this ride, not
 * just on the beat that was failing, which is the same "steeper is always
 * safe; shallower is a cliff" shape the original 50° finding already had.
 */

// --------------------------------------------------------------- the numbers

/**
 * How many shots the ride is cut into. See the rhythm note above: this is the
 * one number to move if the cutting feels wrong, and it moves both how often it
 * cuts *and* how many trackside cameras there are, which is right — they are the
 * same decision. It also moves how much chute one bolted-down eye has to hold,
 * which is what took it from six to eight (the rhythm note has the numbers).
 *
 * Even, so the ride opens on the chase and closes trackside.
 */
export const BEATS = 8;

/**
 * The lowest a trackside eye may sit above the chute's own side plane, in
 * radians — **the guard for what cannot be probed at plan time**.
 *
 * 50° is where the occlusion sweep in the table above first reaches 100% beat
 * coverage; this is that plus a flat 5° of margin. It is a **floor the search
 * may not go under**, not a placement.
 *
 * The rail itself no longer needs it — {@link chuteBlocksView} measures that
 * against the built chute. What it still guards is **the castle and the
 * hillside**, and the reason is an ordering one worth knowing before anybody
 * lowers it to widen the search: the shot plan is made in `Building`'s
 * constructor *before* `gardenRoot` is stood in its plot, so its world
 * transform is not yet set and a ray fired at it there would measure a castle
 * that is not where the castle is. That is a wrong measurement rather than a
 * missing one, which is worse, so the castle is not probed and this angle
 * stands in for it — all but its towers, which are probed as drawn
 * ({@link castleTowersAsDrawn}: they need the castle's frame, not its group).
 * `check:slide-rider` and the trackside invariant both ray against the built
 * castle afterwards, when it *is* placed, and would catch a floor set too low.
 *
 * It is not the answer to "how much of her does the frame show". **75° used to
 * be**, and that is the number this change deletes: it was read off one
 * rendered frame of one beat of one seed, and it did not survive the chute this
 * branch grows — the same beat 1 came back at 0.13% of frame. How big she reads
 * is now *measured across the whole beat*, by {@link placeTracksideEye}, rather
 * than hoped for from a constant. Elevation is one of the things it sweeps, so
 * a beat that genuinely wants 75° still gets it — by measurement.
 */
const TRACKSIDE_ELEVATION_FLOOR = (55 * Math.PI) / 180;

/**
 * How close a trackside eye may stand to the chute, in metres — **the pan
 * whip, and nothing else**.
 *
 * The pan rate at closest approach is `GIANT_SLIDE_SPEED / standoff`, about
 * 83°/s here. Nearer than this and the shot reads as a lurch rather than as
 * speed, which is a bad shot however much of the frame she fills — so the
 * legibility search may not buy pixels with it.
 */
const TRACKSIDE_STANDOFF_FLOOR = 4.5;

/**
 * How far out the search may stand an eye, in metres.
 *
 * Nothing physical stops it going further; she simply reads smaller, so the
 * score settles it and this only bounds the sweep. Twelve is comfortably past
 * the 6–8 m the canonical seed's beats actually choose, so the optimum is
 * interior rather than pinned to the edge — if a seed ever pins to it, that is
 * a sign to widen this rather than a silent clamp.
 */
const TRACKSIDE_STANDOFF_CEILING = 12;

/** Standoffs tried, in metres. Half a metre is well under what reads. */
const STANDOFF_STEP = 0.5;

/** Elevations tried, in radians — 2.5°, finer than the eye can tell. */
const ELEVATION_STEP = (2.5 * Math.PI) / 180;

/**
 * How many points along its own beat an eye is anchored at, in turn.
 *
 * The midpoint is the obvious anchor and on the canonical seed it wins; it is
 * swept anyway because a beat that turns asymmetrically has its best vantage
 * off-centre, and there is no reason for the generator to assume otherwise.
 * Even, so the midpoint is always among the candidates.
 */
const ANCHOR_CANDIDATES = 8;

/**
 * How far short of the rider a sight-line probe stops, in metres.
 *
 * She lies **in** the trough, so a ray that ran the whole way to her would end
 * by striking the chute she is lying in and report every placement blocked. A
 * fifth of a metre is well inside {@link CHUTE_ENVELOPE}'s own half-width, so
 * it cannot skip past a wall that is genuinely in the way.
 */
const RIDER_RAY_BACKOFF = 0.2;

/**
 * **How far across the trough she can ride, either side of its middle**, in
 * metres: the trough's half-width less half her own width (her shoulders, a
 * fifth of a metre each side of her middle). She slides down it as a body the
 * physics moves (`slide/SlideBody.ts`), so on a bend she rides up its outside,
 * and the outside of a bend is the side the eyes stand on (they stand away
 * from the castle). An eye that could only see the middle of the trough lost
 * her under the near lip for 48 frames of park 5's ride, at 0.46 m across.
 */
const RIDES_ACROSS = CHUTE_ENVELOPE.halfWidth - 0.2;

/**
 * **How high her torso rides over the trough's floor, in metres: 0.20.** What
 * a sight line is asked to reach: `check:slide-rider` watches her by a ray to
 * her torso, every frame. Measured on the ride (parks 0-5 and 9, 9 Dec 2026):
 * 0.10-0.32 m over the floor, median 0.20. The chute's own `frame.position`
 * is 0.06 m over it, so a line to that point aimed at her back, under the lip
 * a torso clears.
 */
const TORSO_OVER_FLOOR = 0.2;

/**
 * **How far she stays up the outside wall after a bend reverses, in metres of
 * chute: 3.**
 *
 * She rides up whichever wall is the outside of the bend (245 frames of 283 on
 * bends), and the inside cases are lag: after the bend reverses she is still
 * up the old outside, up to 0.70 m across. So the sight lines are asked to her
 * torso over the middle and over the outside of every bend she has been on in
 * the last three metres. Scored against the ride's own torso ray from 1741
 * eyes on parks 0-5 and 9 (the game's and six random ones a beat): all 22
 * frames the chute really hid her were caught, with 10% of clear frames
 * refused. Asking the middle alone caught 3 of the 22 — the rule the search had
 * before, under which park 1's beat 1 eye lost her for 50 of 569 frames; both
 * walls everywhere caught 22 but refused 20%, and that cost good eyes: park 1's
 * beat 1 then had none in its top 1,099.
 */
const OUTSIDE_LAG = 3;

/**
 * **How often a sight line is asked along a beat, a second of her ride**:
 * once a frame at 60 Hz, at {@link planSlideShots}'s speed. The ride is
 * judged every frame (`check:slide-rider`), so a placement is too: probed at
 * the score's {@link BEAT_SAMPLES} moments, a chute crossing the line of sight
 * for five frames slipped between two of them.
 */
const SIGHT_CHECKS_PER_SECOND = 60;

/**
 * How many moments of the beat each candidate is scored against.
 *
 * The score is the **worst** of them, so this is really "how finely is the
 * worst moment resolved" — and it must be resolved at least as finely as
 * anything that will later measure the same beat, or the search optimises a
 * worst moment that is not the real one. `parkFacts.ts` samples a trackside
 * beat 41 times; twenty-one here is the same order, and coarser than that let
 * seed 24's beat 1 slip a genuinely end-on moment between two samples.
 */
const BEAT_SAMPLES = 20;

/**
 * The trackside camera's field of view, in degrees, before the portrait phone
 * widening (`fitCameraToViewport`).
 *
 * **Deliberately a long lens**, which is what a real trackside camera is. The
 * chase camera is 60°, wide, because you are inside the ride looking out; this
 * one is outside looking in, and a long lens is what keeps a child who is 7–10 m
 * away big enough to see. It also compresses the background, which is what makes
 * the pass read as fast.
 */
const TRACKSIDE_FOV = 30;

const NEAR = 0.05;
const FAR = 3200;

/**
 * Where the aim sits between her feet and her head, 0…1.
 *
 * Her model's origin is at her feet and she is lying down, so aiming at the
 * origin would frame her ankles with her body trailing off the top of the shot.
 * Halfway is her middle. Taken as a *fraction of the real distance to her real
 * head* rather than as a number of metres, so nothing here restates how big she
 * is — which is exactly the trap CLAUDE.md's "two definitions of one thing"
 * section is about, and character scale is a thing this project changes.
 */
const AIM_ALONG_BODY = 0.5;

const UP = new Vector3(0, 1, 0);

// ----------------------------------------------------------------- the plan

/**
 * The part of a ride's curve a shot plan needs. `SlideRide` satisfies this
 * structurally, so the plan can be measured without a scene.
 */
export interface RideCurve {
  readonly length: number;
  pointAt(t: number, target?: Vector3): Vector3;
  tangentAt(t: number, target?: Vector3): Vector3;
  /**
   * The chute's own cross-section at `t` — `SlideRide.frameAt`, the one owner of
   * "which way is up in the slide". Asked here rather than rebuilt out of the
   * tangent and world up, which this file used to do twice.
   */
  frameAt(t: number, target?: SlideFrame): SlideFrame;
}

export type ShotKind = 'chase' | 'trackside';

export interface SlideShot {
  readonly kind: ShotKind;
  /** Where this shot starts, as a fraction of the arc. Inclusive. */
  readonly from: number;
  /** Where it ends. Exclusive, except for the last shot, which owns 1. */
  readonly to: number;
  /**
   * Where the trackside eye stands, in world space, and the point on the chute
   * it was placed to cover. `null` on a chase shot, which has no eye of its own
   * — it hangs off the ride's moving seat.
   */
  readonly eye: Vector3 | null;
  /** The point on the chute the eye was placed against — its beat's midpoint. */
  readonly covers: Vector3 | null;
  /**
   * Which way is up in the trackside picture — the axis the camera pans about.
   * `null` on a chase shot. See {@link panAxisFor}.
   */
  readonly up: Vector3 | null;
}

/**
 * Cut the ride into {@link BEATS} shots and stand a trackside eye beside every
 * other one.
 *
 * `awayFrom` is the castle's centre in plan view. The eye goes on the side of
 * the chute **facing away from it**, which is not an aesthetic preference: the
 * chute is solved to clear the castle and its towers by `CORRIDOR_RADIUS`, so
 * the outward side is the open one *by construction*, on every seed. Measured on
 * the canonical seed the three eyes land 27.4, 30.0 and 32.2 m from the castle's
 * centre and 20.0, 13.8 and 6.7 m above the ground.
 *
 * It also frames better, and the two reasons agree: looking inward puts the
 * castle **behind her**, so a child watching can see where she has just come
 * from.
 */
/**
 * **How much of the frame her body fills, seen square-on from one metre** —
 * a fraction of the trackside picture times metres squared: **1.1**.
 *
 * Measured, not modelled, through `check:slide-rider`'s own raster (240x135
 * rays through a {@link TRACKSIDE_FOV}° lens, her body and not her head, the
 * chute in front of her): 1576 frames of parks 0, 1, 2, 3, 4, 5 and 9, every 5
 * frames of the ride, from the eye the game stood and from six eyes picked at random out of
 * the placement search's own grid, every 20 (`scripts/lib/slideRider.mts`,
 * dense, 9 Dec 2026). Her share of the frame times the distance squared is
 * then very nearly a function of one angle — {@link bodyShareAtAMetre} — and
 * this is its lower edge broadside (median 1.19).
 *
 * **Distance squared, not distance**: what the gate counts is pixels, an area.
 * The angular extent this replaced went as one over the distance and could not
 * order eyes at different distances: park 5's beat 1 read 0.57% at an extent of
 * 0.051, park 1's 0.39% at 0.045 — and a floor on it had to be set high enough
 * to refuse fifteen parks of sixteen whose pixels were fine.
 */
const BODY_SHARE_AT_A_METRE = 1.1;

/**
 * **Her share of the frame from a metre, by where along her the eye looks** —
 * `along` the cosine between the sight line and her body, feet to head: +1
 * from beyond her feet, −1 from beyond her head. The measured shape, in the
 * same frames as {@link BODY_SHARE_AT_A_METRE}:
 *
 * ```
 *   along      -1.0  -0.9  -0.8  -0.7  -0.6  -0.5  -0.4  -0.3  0.0  +0.4
 *   median b*d2 0.00  0.08  0.39  0.58  0.73  0.89  0.97  1.04  1.20  1.35
 * ```
 *
 * - **From her feet end she reads bigger** (+0.3 per unit of `along`): looking
 *   down onto a body lying back, the nearer the feet, the more of her front.
 *   Held at +0.4, the furthest any eye was measured from.
 * - **From beyond her head, her head hides her** — from −0.3, all of her by
 *   −0.95, faster than linearly ({@link HEAD_HIDES_POWER}). The extent score
 *   this replaced took the head away at `1 + along`, half of her at −0.5 where
 *   the pixels say 89% shows: so it pushed every beat's eye away from the end of
 *   its own beat, and refused eyes the pixels pass (park 1's beat 3: extent
 *   0.0182, body 0.64% of frame).
 * - **From beyond her feet, end-on, nothing either**, falling from +0.6.
 *   Not measured — no eye the search can stand reached it — and assumed to go
 *   the way the head end does rather than trusted to a plateau nobody saw.
 *
 * The shape is the lower edge of the frames, not their middle, so the score is
 * a share she *at least* fills. Of all 1576 frames, 14 read under the score:
 * eleven it put at next to nothing (0.02% or less, end-on past her head), and
 * the other three 0.71% read 0.55%, 0.48% read 0.45%, 0.21% read 0.15%. **No
 * frame the score puts at 0.40% or more read under 0.40%**: the highest-scoring
 * frame that did scored 0.364%. It costs 18% of the frames that pass, refused.
 */
function bodyShareAtAMetre(along: number): number {
  const base = BODY_SHARE_AT_A_METRE * (1 + FEET_END_GAIN * Math.min(Math.max(along, HEAD_HIDES_FROM), FEET_END_MEASURED));
  if (along < HEAD_HIDES_FROM) {
    return base * Math.pow(Math.max(0, (along - HEAD_HIDES_ALL) / (HEAD_HIDES_FROM - HEAD_HIDES_ALL)), HEAD_HIDES_POWER);
  }
  if (along > FEET_HIDE_FROM) return base * Math.max(0, (1 - along) / (1 - FEET_HIDE_FROM));
  return base;
}
const FEET_END_GAIN = 0.3;
const FEET_END_MEASURED = 0.4;
const HEAD_HIDES_FROM = -0.3;
const HEAD_HIDES_ALL = -0.95;
const HEAD_HIDES_POWER = 1.5;
const FEET_HIDE_FROM = 0.6;

/**
 * **How much of the trackside frame her body fills, at one instant**, seen
 * from `eye` with her at `at` lying along `bodyAxis` (feet to head): a share of
 * the frame, the unit `check:slide-rider` gates on. See
 * {@link bodyShareAtAMetre}.
 */
function apparentBodyShare(eye: Vector3, at: Vector3, bodyAxis: Vector3): { share: number; along: number } {
  const toRider = at.clone().sub(eye);
  const distance = toRider.length();
  if (distance < 1e-4) return { share: 0, along: 0 };
  const along = toRider.divideScalar(distance).dot(bodyAxis);
  return { share: bodyShareAtAMetre(along) / (distance * distance), along };
}

/**
 * **How far she turns in the trough, either way, radians.** She slides down it
 * as a body the physics moves (`slide/SlideBody.ts`), and on a bend she rides
 * up its outside turned off the line of the slide, her feet towards the outer
 * wall: across parks 0-5 and 9, 39° either way at the 5th and 95th percentiles,
 * 51° at most. An eye is judged by the worst of her lying straight and turned
 * 30° either way — not the extreme, because the share is a lower edge already
 * (see {@link bodyShareAtAMetre}), and scored this way no frame of the 1576 put
 * at 0.40% or more read under it.
 */
const TURNS_IN_TROUGH = (30 * Math.PI) / 180;

/**
 * **How far her feet-to-head line rises out of the chute's floor, radians:
 * 26°.** Measured on the ride, not taken from `RIDE_RECLINE` (`entities/ridePose.ts`): 568 frames
 * of parks 0, 1, 2, 3, 5 and 9 put it at 21–34° (median 26°), where the recline
 * — the lean of her back, 12.7° up — would say half that. Her head sits up off
 * her back and her heels lie lower than her hips.
 *
 * It is this line because it is the line {@link bodyShareAtAMetre} was measured
 * against: `along` there is the cosine between the sight line and her feet to
 * her head. Scored along her back instead, the share admitted 24 frames that
 * read under the gate's 0.40% (at 12.7°), and none at 26°.
 */
const FEET_TO_HEAD_RISE = (26 * Math.PI) / 180;

/**
 * Which way a rider lies at `t`, feet to head, in world space: back up the
 * chute (she rides **feet first**) and rising {@link FEET_TO_HEAD_RISE} out of
 * its floor, in the chute's own frame.
 */
function riderAxisAt(tangent: Vector3, up: Vector3, target: Vector3): Vector3 {
  return target
    .copy(up)
    .multiplyScalar(Math.sin(FEET_TO_HEAD_RISE))
    .addScaledVector(tangent, -Math.cos(FEET_TO_HEAD_RISE))
    .normalize();
}

/**
 * One moment of a beat as an eye is judged against it: where she is, every way
 * she may be lying there, and every place across the trough she may be.
 */
export interface RiderMoment {
  /** The middle of the trough at this moment — the chute's own `frame.position`. */
  readonly at: Vector3;
  /** Which way she lies, feet to head: straight, and turned {@link TURNS_IN_TROUGH} either way. */
  readonly axes: readonly Vector3[];
  /**
   * Everywhere across the trough she can be: its middle and as far up either
   * side as she can ride ({@link RIDES_ACROSS}), each as high off the floor as
   * the middle is — what her share of the frame is scored over.
   */
  readonly anywhere: readonly Vector3[];
  /**
   * Where a sight line has to reach her: her torso ({@link TORSO_OVER_FLOOR})
   * over the trough's middle, and up the outside of every bend she has been on
   * in the last {@link OUTSIDE_LAG} metres.
   */
  readonly seen: readonly Vector3[];
}

/**
 * **Where she will be, and which way she will be lying, across a beat** —
 * `samples + 1` moments, evenly spaced from `from` to `to` of the arc.
 *
 * The one description of "the rider a trackside eye has to show", so the
 * placement search ({@link placeTracksideEye}) and whatever measures its result
 * ({@link worstBodyShare}, from `test/procgen/parkFacts.ts`) are asking about
 * the same body in the same places. They were not once: the placer judged her
 * by the worst of her lying straight and turned 30° either way, riding anywhere
 * across the trough, from behind her head counted as hiding her body, and the
 * check measured her straight down the middle — so the check rejected eyes the
 * placer had found best, on fifteen of sixteen parks.
 */
export function ridersAcross(curve: RideCurve, from: number, to: number, samples: number): RiderMoment[] {
  const riders: RiderMoment[] = [];
  const middleFloor = troughFloorAt(0);
  for (let i = 0; i <= samples; i += 1) {
    const t = from + ((to - from) * i) / samples;
    const frame = curve.frameAt(t);
    const at = frame.position.clone();
    const torsoAt = (across: number): Vector3 =>
      at
        .clone()
        .addScaledVector(frame.right, across)
        .addScaledVector(frame.up, troughFloorAt(across) + TORSO_OVER_FLOOR);
    riders.push({
      at,
      axes: [0, -TURNS_IN_TROUGH, TURNS_IN_TROUGH].map((turn) =>
        riderAxisAt(frame.tangent, frame.up, new Vector3()).applyAxisAngle(frame.up, turn),
      ),
      anywhere: [
        at,
        ...[-RIDES_ACROSS, RIDES_ACROSS].map((across) =>
          at
            .clone()
            .addScaledVector(frame.right, across)
            .addScaledVector(frame.up, troughFloorAt(across) - middleFloor),
        ),
      ],
      seen: [torsoAt(0), ...outsidesOfBendsBehind(curve, t).map((side) => torsoAt(side * RIDES_ACROSS))],
    });
  }
  return riders;
}

/** How many places the last {@link OUTSIDE_LAG} metres are asked which way they bend. */
const LAG_LOOKS = 8;
/** Half the span a bend's direction is read over, as a fraction of the arc. */
const BEND_READ = 0.002;

/**
 * **Which walls she may be up at `t`**: -1 and/or +1 along the chute's
 * `right`, the outside of the bend at `t` and at every look back over the
 * last {@link OUTSIDE_LAG} metres. A bend turning towards `right` has its
 * outside at -1.
 */
function outsidesOfBendsBehind(curve: RideCurve, t: number): number[] {
  const sides = new Set<number>();
  const back = OUTSIDE_LAG / curve.length;
  for (let look = 0; look <= LAG_LOOKS; look += 1) {
    const at = Math.max(0, t - (back * look) / LAG_LOOKS);
    const before = curve.frameAt(Math.max(0, at - BEND_READ)).tangent;
    const after = curve.frameAt(Math.min(1, at + BEND_READ)).tangent;
    const turning = Math.sign(after.clone().sub(before).dot(curve.frameAt(at).right));
    if (turning !== 0) sides.add(-turning);
  }
  return [...sides];
}

/**
 * **The least of the frame her body fills from this eye across `riders`** —
 * the worst {@link apparentBodyShare} over every moment, every place across the
 * trough she may be, and every way she may lie there. The score the placement
 * search ranks candidates by, and the number `theSlideTracksideCamerasCanSeeTheRide`
 * holds against {@link TRACKSIDE_BODY_FLOOR}: one function, so the two cannot
 * come to disagree about what "shows her" means.
 *
 * `along` is the signed `cos` between the sight line and her body axis at that
 * worst moment (1 looking down her from her feet, -1 from beyond her head), so
 * a complaint can say which way a beat went wrong.
 */
export function worstBodyShare(eye: Vector3, riders: readonly RiderMoment[]): { share: number; along: number } {
  let worst = { share: Infinity, along: 0 };
  for (const rider of riders) {
    for (const at of rider.anywhere) {
      for (const axis of rider.axes) {
        const seen = apparentBodyShare(eye, at, axis);
        if (seen.share < worst.share) worst = seen;
      }
    }
  }
  return worst;
}

/**
 * **How much of the trackside frame her body must fill, as a share of the
 * whole picture: 0.40%.** `check:slide-rider` gates every ridden park on it,
 * in pixels, and is the authority on whether she can be seen; the trackside
 * invariant holds {@link worstBodyShare} to the same number, which is what the
 * score is calibrated in. One owner, so the gate and the score cannot drift.
 */
export const TRACKSIDE_BODY_FLOOR = 0.004;

/**
 * **Which way is up in a trackside picture: the axis the camera pans about, and
 * how fast the picture would roll about its own centre with it.**
 *
 * `lookAt` turns a camera about the `up` it is given — a pan-and-tilt head
 * whose pan axis is `up`. As the sight line `F` swings at `ω`, the picture
 * rolls about its own centre at `ω · |cot θ|`, `θ` the angle between `F` and
 * the pan axis. With world up as the axis that is harmless for an eye looking
 * across at her and a singularity for one looking down on her: #680's search
 * put beat 1's eye within 0.37° of straight down as she passed under it, and
 * the picture turned over — 118.7-146.8° of roll in one frame.
 *
 * A camera operator pans about the axis square to the plane she crosses the
 * frame in, so she tracks across the picture and it does not turn at all. That
 * is this: the normal to the fan of sight lines from `eye` to her across the
 * beat, `Σ Fᵢ × Fᵢ₊₁`, signed skywards. Every sight line is then as far from
 * the pan axis as it can be — 90° for a fan that is flat — and the roll the
 * shot will actually have is measured, not assumed, for the search to reject.
 *
 * The horizon it gives up was never in these shots: a 30° lens looking at
 * least 55° down (`TRACKSIDE_ELEVATION_FLOOR`) sees no sky.
 */
function panAxisFor(
  eye: Vector3,
  riders: readonly { readonly at: Vector3 }[],
  sampleSeconds: number,
): { up: Vector3; worstRoll: number } {
  const sights = riders.map((rider) => rider.at.clone().sub(eye).normalize());
  const up = new Vector3();
  const turn = new Vector3();
  for (let i = 0; i + 1 < sights.length; i += 1) {
    up.add(turn.crossVectors(sights[i]!, sights[i + 1]!));
  }
  if (up.lengthSq() < 1e-12) up.copy(UP);
  up.normalize();
  if (up.dot(UP) < 0) up.negate();
  let worstRoll = 0;
  for (let i = 0; i + 1 < sights.length; i += 1) {
    const swing = sights[i]!.angleTo(sights[i + 1]!) / sampleSeconds;
    const along = Math.min(1, Math.abs(up.dot(sights[i]!)));
    const roll = (swing * along) / Math.max(1e-6, Math.sqrt(1 - along * along));
    if (roll > worstRoll) worstRoll = roll;
  }
  return { up, worstRoll };
}

/**
 * **How fast a trackside picture may roll about its own centre, in radians a
 * second — 12°/s.** A fifth of a degree a frame at 60 Hz: the picture turns by
 * less than it pans, and far inside the half-degree a frame `check:slide-rider`
 * measures on the real ride and allows. The pan axis of {@link panAxisFor}
 * keeps nearly every candidate far below it; this is what refuses the ones
 * whose sight lines do not lie in a plane — a chute bending away under the eye.
 */
const TRACKSIDE_ROLL_CEILING = (12 * Math.PI) / 180;

/** One candidate eye, and the point on the chute its frame was built at. */
interface PlacedEye {
  readonly eye: Vector3;
  readonly covers: Vector3;
  readonly up: Vector3;
  /** Whether it sees her on every frame of its beat; false for the best-scoring stand-in when nowhere does. */
  readonly clear: boolean;
}

/**
 * **Is anything of the chute between this eye and the child?**
 *
 * Asked of the **built chute**, by raycast, at the moment the shot plan is made
 * — not of a model of it. That is the difference this replaced, and it is the
 * rule CLAUDE.md states for every generator here: backtrack against the real
 * world as it stands, never against the two or three obstacle shapes a
 * generator happens to know by name.
 *
 * An analytic version of this was written first and was wrong in a way worth
 * recording, because it looked right. It projected the eye into the rider's own
 * cross-section and asked whether it cleared *that* section's wall — which is
 * the whole of the 40°/50° table above, and it is sound as far as it goes. It
 * cannot see the wall that is actually in the way: on the canonical seed's beat
 * 5 the chute **bends back** between the eye and the rider, so what blocked the
 * shot for 31 frames was a length of trough 1.4 m in front of her belonging to
 * a different part of the curve entirely. A cross-section test is blind to that
 * by construction — it drops the along-chute component, which is exactly where
 * the offending geometry was. The real chute is right there; ask it.
 *
 * The ray stops just short of her so that the trough she is lying in cannot
 * count as blocking the view of her.
 */
function chuteBlocksView(sight: Raycaster, eye: Vector3, at: Vector3, chute: Object3D): boolean {
  const toRider = at.clone().sub(eye);
  const reach = toRider.length();
  if (reach < 1e-4) return false;
  sight.set(eye, toRider.divideScalar(reach));
  sight.far = reach - RIDER_RAY_BACKOFF;
  if (sight.far <= 0) return false;
  return rayMeets(sight, chute);
}

/**
 * **Where she may be on every frame of a beat** — {@link ridersAcross} at
 * {@link SIGHT_CHECKS_PER_SECOND} moments a second of her ride at `speed`:
 * the moments a trackside sight line is judged at, by the placement search and
 * by whatever measures its result.
 */
export function ridersEveryFrame(curve: RideCurve, from: number, to: number, speed: number): RiderMoment[] {
  const seconds = ((to - from) * curve.length) / speed;
  return ridersAcross(curve, from, to, Math.max(BEAT_SAMPLES, Math.ceil(seconds * SIGHT_CHECKS_PER_SECOND)));
}

/**
 * **At how many of `moments` is she out of sight of `eye`** — any of the
 * places a sight line has to reach her (`RiderMoment.seen`: her torso over the
 * middle and up the outside of the bend), behind anything in `occluders`. With `firstOnly`, 1
 * at the first hidden moment: all a placement needs to be refused.
 *
 * The one description of a trackside sight line: the placement search asks it
 * of the built chute, and `test/procgen/parkFacts.ts` asks it of the chute and
 * the castle, so the two cannot disagree about what "she can be seen" means.
 */
export function momentsHidden(
  sight: Raycaster,
  eye: Vector3,
  moments: readonly RiderMoment[],
  occluders: Object3D | readonly Object3D[],
  firstOnly = false,
): number {
  const all = Array.isArray(occluders) ? (occluders as readonly Object3D[]) : [occluders as Object3D];
  let hidden = 0;
  for (const moment of moments) {
    if (moment.seen.some((at) => all.some((occluder) => chuteBlocksView(sight, eye, at, occluder)))) {
      hidden += 1;
      if (firstOnly) return hidden;
    }
  }
  return hidden;
}

/**
 * **How many steps the park's trackside clause cuts a beat into** to find how
 * little of the frame she fills — 41 moments, twice the placer's
 * {@link BEAT_SAMPLES}. The finer sweep is what makes the clause the harder of
 * the two questions, so an eye the placer ranked clear of the floor can still
 * fall under it here.
 */
export const TRACKSIDE_SHARE_SAMPLES = 40;

/** What a placed trackside eye shows of her across its own beat. See {@link readTracksideEye}. */
export interface TracksideReading {
  /** Moments, one a frame, at which something in the occluders hides her from the eye ({@link momentsHidden}). */
  readonly hidden: number;
  /** How many moments that was asked at. */
  readonly moments: number;
  /** The least of the frame her body fills, across {@link TRACKSIDE_SHARE_SAMPLES} steps ({@link worstBodyShare}). */
  readonly share: number;
  /** How far down her own body the eye looks at that worst moment. */
  readonly along: number;
}

/**
 * **The castle's towers as they are drawn, for a sight line to clear** — the
 * eight solids of revolution `CASTLE_TOWERS` describes (four shafts, four
 * roofs), stood where `Shell.ts` stands them: in the castle's own axes,
 * through the planet's warp ({@link castleToWorld}) and on the up there
 * ({@link castleQuaternionAt}), sixteen sides like the drawn ones.
 *
 * The shot plan is made before the castle's own group is stood in its plot, so
 * the castle cannot be rayed against then (see
 * {@link TRACKSIDE_ELEVATION_FLOOR}); these need no group, only the castle's
 * frame, which is known. They are what the floor could not stand in for: the
 * towers rise 15 m over the deck, and bent onto the planet with the rest of the
 * castle a corner one leans 4° out and moves half a metre — enough, on seed 4,
 * to stand in the last beat's sight line for 8 of its 96 frames (the park's
 * trackside clause, which rays the built castle). Asked of the search, an eye
 * a tower hides is not a candidate.
 *
 * Free the result with {@link disposeOccluders} once the plan is made.
 */
export function castleTowersAsDrawn(): Group {
  const towers = new Group();
  towers.name = 'castle-towers-as-drawn';
  const material = notToon('unseen', new MeshBasicMaterial());
  const centre = new Vector3();
  const turn = new Quaternion();
  for (const tower of castleTowerSolids()) {
    const height = tower.localTopY - tower.localBottomY;
    const mesh = new Mesh(new CylinderGeometry(tower.radiusTop, tower.radiusBottom, height, 16), material);
    mesh.name = tower.name;
    centre.set(tower.localX, (tower.localBottomY + tower.localTopY) / 2, tower.localZ);
    castleToWorld(centre, mesh.position);
    mesh.quaternion.copy(castleQuaternionAt(centre, turn));
    towers.add(mesh);
  }
  towers.updateMatrixWorld(true);
  return towers;
}

/** Frees what {@link castleTowersAsDrawn} made. */
export function disposeOccluders(occluders: Object3D): void {
  occluders.traverse((object) => {
    if (object instanceof Mesh) {
      object.geometry.dispose();
      (object.material as MeshBasicMaterial).dispose();
    }
  });
}

/**
 * **What a placed trackside eye shows of her across its beat — the one reading
 * of it.** `test/procgen/parkFacts.ts` takes it against the chute and the
 * castle, for the park's trackside clause. The slide's plan-time judge
 * (`procgen/world/slide/cameraJudge.ts`) takes it against the chute alone,
 * before the castle is stood, so a chute its own cameras cannot see past is
 * refused while the slide is being searched, not after a whole park has been
 * built round it. One function, so the judge can only refuse what the clause
 * would refuse.
 */
export function readTracksideEye(
  sight: Raycaster,
  eye: Vector3,
  curve: RideCurve,
  from: number,
  to: number,
  speed: number,
  occluders: Object3D | readonly Object3D[],
): TracksideReading {
  const moments = ridersEveryFrame(curve, from, to, speed);
  const seen = worstBodyShare(eye, ridersAcross(curve, from, to, TRACKSIDE_SHARE_SAMPLES));
  return {
    hidden: momentsHidden(sight, eye, moments, occluders),
    moments: moments.length,
    share: seen.share,
    along: seen.along,
  };
}

/**
 * **Stand the eye where it can see her for the whole beat — searched, not
 * constructed.**
 *
 * The old version built one eye out of the beat's **midpoint** frame at a fixed
 * elevation, then stepped the standoff in while the worst *distance* across the
 * beat was too big. Distance was never the thing that failed. On the canonical
 * seed's beat 1 the rider stayed 6.6–8.9 m away all the way through — inside
 * every allowance — while the line of sight swung from square across her
 * (`|cos| = 0.00`, body 2.58% of frame) to straight down her (`|cos| = 0.91`,
 * body **0.13%**), because the chute *turns* inside a beat and a midpoint-
 * anchored eye is broadside only at the midpoint. The chute stretches with the
 * park (#241), so beats get longer and this gets worse, not better; 75° of
 * elevation was a hand-tune against the same symptom on the old chute and did
 * not survive a new one.
 *
 * So this does what every other generator in this codebase does: it tries
 * different decisions and **measures the result**. Anchor along the beat,
 * elevation and standoff are swept together, each candidate is scored by the
 * **worst** {@link apparentBodyShare} across its own beat — the worst moment is
 * what the check gates on, so it is what is optimised — and the best is taken.
 *
 * Two hard constraints survive from the measurements that earned them, because
 * neither is something this score can see:
 *
 * - **{@link TRACKSIDE_ELEVATION_FLOOR}**, standing in for the castle and the
 *   hillside, which are not yet placed when this runs and so cannot be probed
 *   (the castle's towers can be, and are: {@link castleTowersAsDrawn}).
 * - **{@link TRACKSIDE_STANDOFF_FLOOR}**, the pan whip. A shot that reads as a
 *   lurch is a bad shot at any body fraction.
 */
function placeTracksideEye(
  curve: RideCurve,
  awayFrom: { readonly x: number; readonly z: number },
  chute: Object3D | readonly Object3D[],
  speed: number,
  from: number,
  to: number,
  /** Her landing run, for the beat whose eye holds on her through the landing (`landingRun`); empty for the rest. */
  landing: readonly Vector3[] = [],
): PlacedEye {
  // Where she will be, and which way she will be lying, across the beat — one
  // sweep, reused by every candidate.
  const riders = ridersAcross(curve, from, to, BEAT_SAMPLES);
  // How long she takes between two of those samples, in seconds — what turns
  // an angle between two sight lines into a rate the eye can feel.
  const sampleSeconds = ((to - from) * curve.length) / speed / BEAT_SAMPLES;

  // **Two questions, in order, and the order is the point.** An eye that hides
  // her behind the chute is not a candidate at all, however much of the frame
  // she would have filled — so every placement is *scored* on how big she reads
  // and then *tried* against the built geometry in that order, taking the first
  // that is actually clear. Ranking first and probing in rank order is what
  // keeps this cheap: the winner is usually found in the first handful of
  // probes, and a raycast is only ever spent on a candidate worth having.
  const candidates: { eye: Vector3; covers: Vector3; up: Vector3; roll: number; score: number }[] = [];

  for (let a = 0; a <= ANCHOR_CANDIDATES; a += 1) {
    const anchorT = from + ((to - from) * a) / ANCHOR_CANDIDATES;
    // The chute's own frame, from its one owner — so "beside the chute" and
    // "above the chute" mean here what they mean to the trough itself, on a
    // bend and on a slope alike.
    const { position: covers, tangent, right, up } = curve.frameAt(anchorT);

    // Outward from the castle, in plan view. `>= 0` rather than `> 0` so a
    // chute passing exactly over the castle's centre still picks a side rather
    // than falling through to an undefined one.
    const outward = new Vector3(covers.x - awayFrom.x, 0, covers.z - awayFrom.z);
    const outwardSide = outward.dot(right) >= 0 ? 1 : -1;

    // The beat's own downhill pitch is added to the floor, so the floor means
    // on this chute what it meant on the one it was measured against: a steeper
    // beat tilts the trough's frame and eats the margin degree for degree.
    //
    // **Never past the chute's own vertical.** Elevation is an angle from
    // `right` in the plane square to the chute, so beyond 90° the eye crosses
    // over the top and lands on the *near* side, looking back through the
    // hand-rail it was lifted to see over. On the canonical seed, once the
    // chute was held against the planet (#645), beat 3 pitched 42° in world `y`
    // and an unclamped eye was placed at 117°, with the near rail hiding the
    // rider at the start of the beat.
    const pitch = Math.atan2(-tangent.y, Math.hypot(tangent.x, tangent.z));
    const floor = Math.min(Math.PI / 2, TRACKSIDE_ELEVATION_FLOOR + Math.max(0, pitch));

    for (const side of [outwardSide, -outwardSide]) {
      for (let elevation = floor; elevation <= Math.PI / 2 + 1e-9; elevation += ELEVATION_STEP) {
        const cosE = Math.cos(elevation);
        const sinE = Math.sin(elevation);
        for (
          let standoff = TRACKSIDE_STANDOFF_FLOOR;
          standoff <= TRACKSIDE_STANDOFF_CEILING + 1e-9;
          standoff += STANDOFF_STEP
        ) {
          const eye = covers
            .clone()
            .addScaledVector(right, side * standoff * cosE)
            .addScaledVector(up, standoff * sinE);
          if (landing.length > 0 && !keepsOffTheLanding(eye, riders, landing)) continue;
          const score = worstBodyShare(eye, riders).share;
          const pan = panAxisFor(eye, riders, sampleSeconds);
          candidates.push({ eye, covers, up: pan.up, roll: pan.worstRoll, score });
        }
      }
    }
  }
  // **And, for the beat that holds on her into the balls, eyes round the
  // landing itself** — not only the ones stood square to the chute. See
  // {@link landingEyes}.
  if (landing.length > 0) {
    const mouth = curve.frameAt(1).position;
    for (const eye of landingEyes(landing)) {
      if (!keepsOffTheLanding(eye, riders, landing)) continue;
      const score = worstBodyShare(eye, riders).share;
      const pan = panAxisFor(eye, riders, sampleSeconds);
      candidates.push({ eye, covers: mouth, up: pan.up, roll: pan.worstRoll, score });
    }
  }

  candidates.sort((x, y) => y.score - x.score);

  // **A picture that spins is not a candidate either**, whatever it frames —
  // so an eye whose shot would roll faster than {@link TRACKSIDE_ROLL_CEILING}
  // is dropped before a single ray is spent on it. See {@link panAxisFor}.
  const steady = candidates.filter((candidate) => candidate.roll <= TRACKSIDE_ROLL_CEILING);
  const ranked = steady.length > 0 ? steady : [...candidates].sort((x, y) => x.roll - y.roll);

  const sight = new Raycaster();
  // **Searched until clear.** The best-scoring placement whose sight lines
  // reach her (see `RiderMoment.seen`) on every frame she spends in the beat,
  // however far down the ranking it stands. See SIGHT_CHECKS_PER_SECOND,
  // OUTSIDE_LAG.
  const everyFrame = ridersEveryFrame(curve, from, to, speed);
  // Every few frames first, the same moments thinned: most refused eyes are
  // refused there, and a candidate clear on every frame is clear on these, so
  // it only orders the work (seed 6: 4.0 s of planning without it).
  const stride = Math.max(1, Math.floor(everyFrame.length / BEAT_SAMPLES));
  const everyFewFrames = everyFrame.filter((_, i) => i % stride === 0);
  for (const candidate of ranked) {
    // **Under the floor is not worth a ray.** An eye that shows less of her than
    // `check:slide-rider` passes refuses the park whether or not it can see her
    // (the park's trackside clause holds every eye to {@link TRACKSIDE_BODY_FLOOR}
    // over a superset of these moments), so probing it only spends the time —
    // and this search runs in the player's browser, in `Building`'s constructor.
    if (candidate.score < TRACKSIDE_BODY_FLOOR) continue;
    if (momentsHidden(sight, candidate.eye, everyFewFrames, chute, true) > 0) continue;
    if (momentsHidden(sight, candidate.eye, everyFrame, chute, true) > 0) continue;
    return { eye: candidate.eye, covers: candidate.covers, up: candidate.up, clear: true };
  }
  // Nowhere keeps off her landing (the last beat only): the eye the search
  // would stand without that rule, marked not clear so that a later cut is
  // tried. None of the sixteen parks comes here; one that did would land as
  // every park did before 15 December, under an eye at the mouth.
  if (ranked.length === 0 && landing.length > 0) {
    return { ...placeTracksideEye(curve, awayFrom, chute, speed, from, to), clear: false };
  }
  // Nowhere in the search sees her all the way through. Stand the best
  // scoring eye, so the plan still has one: the park's own measure of this
  // sight line (`test/procgen`'s trackside clause, the same `momentsHidden`)
  // refuses the park, and that is how the solver backtracks to a different
  // chute.
  const best: PlacedEye | null = ranked[0]
    ? { eye: ranked[0].eye, covers: ranked[0].covers, up: ranked[0].up, clear: false }
    : null;

  // Non-null by construction — the sweep always produces at least one
  // candidate, since the elevation floor is clamped to 90° and the standoff
  // floor is below its ceiling — but asserted rather than assumed, because a
  // beat silently getting no eye is a camera nobody has ever looked through.
  if (!best) throw new Error(`no trackside eye could be placed for the beat ${from}..${to}`);
  return best;
}

/**
 * The park's own shots of its slide ({@link planSlideShots}), saved with the
 * park (`prebuilt/answers.ts`). `occluders` is only called on to look for them.
 */
export function parkSlideShots(
  curve: RideCurve,
  awayFrom: { readonly x: number; readonly z: number },
  occluders: () => readonly Object3D[],
  speed: number,
): SlideShot[] {
  const flat = (v: Vector3 | null): readonly number[] | null => (v ? [v.x, v.y, v.z] : null);
  const vector = (v: readonly number[] | null): Vector3 | null => (v ? new Vector3(v[0], v[1], v[2]) : null);
  return savedAnswer('slideShots', () =>
    planSlideShots(curve, awayFrom, occluders(), speed).map(({ kind, from, to, eye, covers, up }) => ({ kind, from, to, eye: flat(eye), covers: flat(covers), up: flat(up) })),
  ).map((shot) => ({ ...shot, eye: vector(shot.eye), covers: vector(shot.covers), up: vector(shot.up) }));
}

export function planSlideShots(
  curve: RideCurve,
  awayFrom: { readonly x: number; readonly z: number },
  /** What a sight line must clear: the chute as built, and the castle's towers ({@link castleTowersAsDrawn}). */
  chute: Object3D | readonly Object3D[],
  /** How fast she goes down it, m/s — `GIANT_SLIDE_SPEED`, handed in by its owner. */
  speed: number,
): SlideShot[] {
  const shots: SlideShot[] = [];
  for (let beat = 0; beat < BEATS; beat += 1) {
    const from = beat / BEATS;
    const to = (beat + 1) / BEATS;
    // Odd beats are trackside, so the ride opens on the chase and — because
    // `BEATS` is even — closes trackside. See the rhythm note.
    if (beat % 2 === 0) {
      shots.push({ kind: 'chase', from, to, eye: null, covers: null, up: null });
      continue;
    }
    // **Cut to it later if no eye sees her all the way** — see the rhythm note:
    // the chase before it runs on, a sixteenth of a beat at a time, for at
    // most half the beat (three quarters for the last: LATEST_LANDING_CUT).
    // If none clears even then, the beat keeps its place
    // and the best-scoring eye, and the park's trackside clause refuses it.
    const landing = to >= 1 ? landingRun(curve) : [];
    // The last beat holds on her into the balls, so its eye also keeps off
    // where she lands: see LANDING_EYE_CLEARANCE.
    let placed = placeTracksideEye(curve, awayFrom, chute, speed, from, to, landing);
    let cut = from;
    const latest = landing.length > 0 ? LATEST_LANDING_CUT : LATEST_CUT;
    for (let later = 1; !placed.clear && later <= latest; later += 1) {
      const tried = from + ((to - from) * later) / CUT_STEPS;
      const there = placeTracksideEye(curve, awayFrom, chute, speed, tried, to, landing);
      if (!there.clear) continue;
      placed = there;
      cut = tried;
    }
    const chase = shots.pop()!;
    shots.push({ ...chase, to: cut });
    shots.push({
      kind: 'trackside',
      from: cut,
      to,
      eye: placed.eye,
      covers: placed.covers,
      up: placed.up,
    });
  }
  return shots;
}

/**
 * **The eye that holds on her through the landing keeps its distance**, in
 * metres, from all of her ride while it is live: its beat's stretch of chute,
 * and her landing run past the mouth ({@link landingRun}).
 *
 * The last trackside beat's eye is not cut away from at the mouth: it holds on
 * her while she ploughs into the balls and comes to rest, until the game's own
 * camera takes her back. Its search only ever judged the chute, and since the
 * chute runs out onto the pit's floor (`slide/runOut.ts`, 14 December 2026)
 * she no longer flies 5–13 m on across the pit: ridden on all sixteen parks
 * at 120 fps, her head is 0.2–5.1 m from the mouth when the ride hands her
 * back. The search stood its eye
 * as close to the chute as it allows (4.5 m, for the size of her it rewards),
 * so it was right over where she now stops. On park 2 her face filled the
 * frame as she came under it, and the picture then looked straight down on her
 * hat from about 3 m until the ride ended, with no pit in it.
 *
 * Her head and party hat stand 2.4 m from chin to bobble. At 10 m from the
 * chute and the run her head is never nearer the eye than 8.5 m on any of
 * the sixteen parks (8.51 m, park 9 ridden at 60 fps), where the 30° lens
 * frames 4.6 m top to bottom, so the balls round her are in the picture. At
 * 8 m it came to 6.2 m on park 9, where her head reached across 57% of the
 * frame; at 12 m parks 4, 8, 9 and 15 have no eye left that sees all of the
 * chute.
 */
const LANDING_EYE_CLEARANCE = 10;

/**
 * **And never looks down on her in the chute steeper than this**, in degrees
 * below the park's own level at the eye. The picture is kept upright
 * (`SlideShotDirector.update`), so a landing seen from straight above is her
 * hat and nothing else; held to 60° over the chute, the eye sees her come off
 * the end at an angle and the pit beyond her. (Her landing run is not held to
 * it: an eye 10 m above its far end is no nearer her than that, and she
 * stops short of it.)
 */
const LANDING_STEEPEST = (60 * Math.PI) / 180;

/**
 * **Where she goes after the mouth**: straight on from it, level along the
 * park's own up there, every half metre as far as she can run in the balls
 * (`SLIDE_LANDING_RUN`, its one owner).
 */
function landingRun(curve: RideCurve): Vector3[] {
  const end = curve.frameAt(1);
  const up = upFor(end.position.x, end.position.y, end.position.z, new Vector3());
  const way = end.tangent.clone().addScaledVector(up, -end.tangent.dot(up)).normalize();
  const points: Vector3[] = [];
  for (let along = 0; along <= SLIDE_LANDING_RUN + 1e-9; along += 0.5) {
    points.push(end.position.clone().addScaledVector(way, along));
  }
  return points;
}

/** Does `eye` keep {@link LANDING_EYE_CLEARANCE} from her beat and her landing, and look on her beat no steeper than {@link LANDING_STEEPEST}? */
function keepsOffTheLanding(eye: Vector3, riders: readonly RiderMoment[], landing: readonly Vector3[]): boolean {
  for (const rider of riders) if (rider.at.distanceTo(eye) < LANDING_EYE_CLEARANCE) return false;
  for (const point of landing) if (point.distanceTo(eye) < LANDING_EYE_CLEARANCE) return false;
  const up = upFor(eye.x, eye.y, eye.z, new Vector3());
  const sinSteepest = Math.sin(LANDING_STEEPEST);
  const sight = new Vector3();
  for (const rider of riders) {
    sight.copy(rider.at).sub(eye);
    if (-sight.dot(up) / sight.length() > sinSteepest) return false;
  }
  return true;
}

/**
 * **Eyes round where she lands**, for the beat that holds on her into the
 * balls: on shells 10–14 m from a point 2 m past the mouth and a metre up
 * (where she is as she ploughs in), every 30° round it and 25–55° above it.
 *
 * The beside-the-chute eyes alone cannot always keep off her landing: on parks
 * 2, 5 and 7 every one of them far enough from the run is either hidden by the
 * chute or sees her from behind her head. These see the end of the chute from
 * across the pit, or from beside it, as well as from behind. They are ranked,
 * judged against the chute and refused exactly as the others are.
 */
function landingEyes(landing: readonly Vector3[]): Vector3[] {
  const mouth = landing[0]!;
  const up = upFor(mouth.x, mouth.y, mouth.z, new Vector3());
  const way = landing[1]!.clone().sub(mouth).normalize();
  const across = new Vector3().crossVectors(up, way).normalize();
  const centre = mouth.clone().addScaledVector(way, 2).addScaledVector(up, 1);
  const eyes: Vector3[] = [];
  for (let azimuth = 0; azimuth < 360; azimuth += 30) {
    for (let elevation = 25; elevation <= 55; elevation += 10) {
      for (let reach = 10; reach <= 14; reach += 2) {
        const a = (azimuth * Math.PI) / 180;
        const e = (elevation * Math.PI) / 180;
        eyes.push(
          centre
            .clone()
            .addScaledVector(way, -Math.cos(a) * Math.cos(e) * reach)
            .addScaledVector(across, Math.sin(a) * Math.cos(e) * reach)
            .addScaledVector(up, Math.sin(e) * reach),
        );
      }
    }
  }
  return eyes;
}

/** How finely a late cut to a trackside beat is tried: a sixteenth of the beat at a time. */
const CUT_STEPS = 16;
/** How late it may come, in those steps: half the beat, so the trackside shot keeps the larger half. */
const LATEST_CUT = CUT_STEPS / 2;
/**
 * **And for the last beat, three quarters**: its shot holds on her landing as
 * well, a second or more after the mouth, so it keeps its length even when the
 * chute part is short; and its eye must keep off the landing, which on park 13
 * no eye that sees the beat from half way can (cut there at 9/16).
 */
const LATEST_LANDING_CUT = (CUT_STEPS * 3) / 4;

// ------------------------------------------------------------- the director

/**
 * Runs the cut: owns the one trackside camera, moves it to whichever eye the
 * current beat calls for, and aims it at the rider.
 *
 * **One camera, moved, rather than one per beat.** Only one is ever rendered
 * through, so three would be two objects kept in step with a fourth thing (which
 * beat is live) for no gain — and a camera left behind at the wrong eye is
 * exactly the class of bug this ride has already produced three times. Moving it
 * on the cut is the same instant the picture changes anyway.
 */
export class SlideShotDirector {
  /** The trackside camera. The chase camera belongs to the ride, not here. */
  readonly camera = new PerspectiveCamera(TRACKSIDE_FOV, 1, NEAR, FAR);
  readonly shots: readonly SlideShot[];

  /** Which shot is live, as an index into {@link shots}. −1 before the ride. */
  private live = -1;
  private readonly aim = new Vector3();

  constructor(shots: readonly SlideShot[]) {
    this.shots = shots;
    this.camera.name = 'slide-trackside-camera';
  }

  /**
   * Which shot covers arc fraction `t`.
   *
   * Total on [0, 1] by construction: the beats tile the whole ride with no gap
   * and no overlap, and the last one owns `t === 1`. `check:slide-rider` asserts
   * that every frame of a real ride finds a shot here, because a beat nobody
   * covers is a moment where the game has no camera — the kind of hole nobody
   * notices until a child rides it.
   */
  shotAt(t: number): SlideShot {
    const clamped = t < 0 ? 0 : t > 1 ? 1 : t;
    // By where each beat ends, not by `clamped * BEATS`: a trackside beat may
    // be cut to late (`planSlideShots`), so the beats are not all equal.
    const ending = this.shots.findIndex((shot) => clamped < shot.to);
    const index = ending < 0 ? this.shots.length - 1 : ending;
    // Non-null by construction — `planSlideShots` always fills every beat — but
    // asserted rather than assumed, because an empty plan silently answering
    // "chase forever" is precisely a check that cannot fail.
    const shot = this.shots[index];
    if (!shot) throw new Error(`the slide shot plan has no beat ${index} of ${BEATS}`);
    return shot;
  }

  /**
   * One frame. `t` is how far down the chute she is; `feet` and `head` are her
   * model's two ends in world space.
   *
   * Returns the shot now live, having already moved and aimed the trackside
   * camera if it is the one being rendered. A caller that sees a different shot
   * from last frame should **cut** to it — see the hard-cut note at the top.
   */
  update(t: number, feet: Vector3, head: Vector3): SlideShot {
    const shot = this.shotAt(t);
    this.live = this.shots.indexOf(shot);
    if (shot.kind !== 'trackside' || !shot.eye) return shot;

    this.camera.position.copy(shot.eye);
    // Aim at her middle, **upright: a gimbal that pans and tilts and never
    // rolls** (Jim, 14 December 2026, via the coordinator: the slide's cameras
    // pan left and right and tilt up and down only, with the world's up always
    // up). The world's up is the park's own up where the eye stands
    // (`upFor`): on the sphere it leans up to ~14° from +Y where the slides
    // stand, and +Y there would have rolled the picture by that much. The
    // shot's own pan axis (`panAxisFor`) stays the plan's judge of which eyes
    // are worth cutting to; it no longer turns the picture.
    this.aim.lerpVectors(feet, head, AIM_ALONG_BODY);
    upFor(shot.eye.x, shot.eye.y, shot.eye.z, this.camera.up);
    this.camera.lookAt(this.aim);
    return shot;
  }

  /** Back to before the ride, so the first frame of the next one is a fresh cut. */
  reset(): void {
    this.live = -1;
  }

  /** Which shot is live, or `null` between rides. */
  get liveShot(): SlideShot | null {
    return this.live < 0 ? null : (this.shots[this.live] ?? null);
  }

  resize(width: number, height: number): void {
    fitCameraToViewport(this.camera, TRACKSIDE_FOV, width, height);
  }
}
