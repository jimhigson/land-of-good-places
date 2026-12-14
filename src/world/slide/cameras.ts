import { Matrix4, Object3D, PerspectiveCamera, Quaternion, Raycaster, Vector3 } from 'three';
import { fitCameraToViewport } from '../../core/RideCamera';
import { CHUTE_ENVELOPE, SlideFrame, troughFloorAt } from '../building/SlideRide';
import { groundPoint, upAt } from '../terrain';
import { PLANET_PULL } from '../../core/constants';
import { SLIDE_LANDING_RUN } from './landing';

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
 * stands in for it. `check:slide-rider` and the trackside invariant both ray
 * against the built castle afterwards, when it *is* placed, and would catch a
 * floor set too low.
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
 * **How many more anchors the search stands past the beat's end**, each an
 * eighth of the beat further on: so an eye may wait for her up to half a beat
 * (about five metres) ahead of where the beat cuts away.
 *
 * Ahead of her is where an upright picture is steady: she comes towards the
 * lens, and the camera follows her by tilting down rather than by panning
 * round (see {@link uprightTwists}). Of the sixty-four trackside beats on the
 * checked-in parks, the eye that won stood ahead of its beat's middle on
 * nearly all of them, and past its end on a quarter.
 */
const APPROACH_ANCHORS = 4;

/**
 * **How far an eye may be swung from square to the chute towards where she is
 * going (or back), radians**: −60° to +60° in 15° steps. Square (0) is the old
 * search; swung, the eye watches her come rather than sweep past.
 */
const SWINGS: readonly number[] = [-60, -45, -30, -15, 0, 15, 30, 45, 60].map((degrees) => (degrees * Math.PI) / 180);

/**
 * **Upright first.** Candidates are ranked by how far the picture would have
 * to lean, in bands, and only within a band by how big she reads: an eye that
 * needs no lean (under a third of a degree, nothing anyone can see) beats one
 * that leans 2°, which beats one that leans 5°, which beats one that leans up
 * to {@link TRACKSIDE_TILT_CEILING} — and nothing past that is a candidate.
 */
const LEAN_BANDS: readonly number[] = [0.3, 2, 5].map((degrees) => (degrees * Math.PI) / 180);

/**
 * **How near the last shot's eye may stand to anywhere she lands, metres: 12.**
 *
 * The last shot covers the end of the chute, the mouth, and her flight into
 * the balls until the ride hands her back ({@link ridersLanding}). Jim's ask,
 * 14 December 2026: she is seen shooting out into the balls and being slowed by
 * them, the right way up, with her and the balls both readable — and no
 * close-up of her face that hides the pit. Before this the shot did exactly
 * that: the eye stood for the chute alone, 2-4 m over where she came to rest,
 * and filmed the top of her head with a ring of balls round it.
 *
 * Twelve metres through the {@link TRACKSIDE_FOV}° lens is a picture over 4 m
 * tall where she is, three times her length, so the balls are all round her,
 * and she still reads over the {@link TRACKSIDE_BODY_FLOOR} the whole ride is
 * held to. Looked at on park 2's ride: at 7 and 10 m her head still filled a
 * quarter of the picture once she had come to rest (she ends lower and further
 * out than the plan lays her, sunk in the balls); at 14 m she was small in a
 * field of balls, but three of the sixteen parks then had no eye at all, where
 * twelve leaves two to solve again.
 */
export const LANDING_STANDOFF = 12;

/**
 * **Where the last shot looks for an eye over the landing**, as well as along
 * the chute: stood off one of {@link LANDING_ANCHORS} places along her flight,
 * on a bearing up to 120° either side of straight ahead of her (0, where she
 * flies at the lens and an upright camera follows her by tilting down), at
 * {@link LANDING_ELEVATIONS} over the balls and from {@link LANDING_STANDOFF}
 * out to {@link LANDING_REACH} metres. These are ranked before any eye stood
 * against the chute, which on the last shot is a fallback: a low eye in front
 * of the landing is the shot of a child coming down at the lens and into the
 * balls, where an eye beside the chute looks down on her from above.
 */
const LANDING_BEARINGS: readonly number[] = Array.from({ length: 17 }, (_, i) => ((-120 + 15 * i) * Math.PI) / 180);
/** How high over where she lands the landing eyes stand, radians: 15° to 50°. See {@link LANDING_BEARINGS}. */
const LANDING_ELEVATIONS: readonly number[] = Array.from({ length: 8 }, (_, i) => ((15 + 5 * i) * Math.PI) / 180);
/** How far off where she lands they stand at most, metres. See {@link LANDING_BEARINGS}. */
const LANDING_REACH = 22;
/** How many places along her flight they are stood against: the mouth, the end of her run, and evenly between. */
const LANDING_ANCHORS = 4;

/**
 * **How much of the chute the landing shot shows before the mouth, metres: 3.**
 * The last shot is the landing's: she is seen sliding down the last of the
 * chute, shooting out of the mouth and into the balls, and slowed by them,
 * on the one eye and with no cut until the ride hands her back. It starts
 * here rather than at its beat's start, and the chase before it runs on to
 * meet it, because one eye cannot hold a whole beat of chute and thirteen
 * metres of flight both: on the sixteen parks, an eye far enough off the
 * landing not to be a close-up ({@link LANDING_STANDOFF}) showed her under the
 * floor somewhere along the beat from all but a handful of places, and from
 * none at all on most parks. Three metres is a quarter to half a second of
 * her coming down at the speeds the real ride reaches, enough to see where she
 * comes out of.
 */
const LANDING_LEAD = 3;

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
 * one is outside looking in, and a long lens is what keeps a child who is
 * 10–16 m away big enough to see. It also compresses the background, which is
 * what makes the pass read as fast.
 *
 * **20°, since the pictures were stood upright (December 2026); it was 30°.**
 * An upright picture is only steady from an eye she comes towards, or passes
 * well clear of (see {@link uprightTwists}), and those eyes stand further off
 * than the ones over her shoulder this lens was chosen for: at 30° they showed
 * her at about half the share of the frame the old eyes did (median worst
 * moment of a beat across the sixteen parks, 0.58% against 1.12%). The longer
 * lens gives that back — `(tan 15° / tan 10°)²`, 2.3 times — from the same
 * steady eyes.
 */
const TRACKSIDE_FOV = 20;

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
   * Which way is up in the trackside picture: **the planet's up at the eye**
   * (`world/terrain.ts`'s `upAt` — the ground curves, so world `y` is not it),
   * the axis the camera pans about. `null` on a chase shot. See
   * {@link uprightTwists}.
   */
  readonly up: Vector3 | null;
  /**
   * **How far the picture leans off upright, in radians, across the beat** —
   * one value per moment of {@link ridersEveryFrame} from `from` to `to`, the
   * camera turned that far about its own lens axis after it is aimed upright.
   * Zero all the way through on nearly every beat; where she passes so close
   * under the eye that an upright picture would spin, it leans by as little as
   * keeps it from spinning, and never past {@link TRACKSIDE_TILT_CEILING}. See
   * {@link leanFor}. Empty on a chase shot. On the last shot it goes on past
   * the mouth, a value for every one of {@link ridersLanding}'s moments, read
   * by how far she has flown ({@link landing}).
   */
  readonly lean: readonly number[];
  /** Where the last shot's plan goes on past the mouth; `null` on every other shot. */
  readonly landing: LandingSpan | null;
}

/** Where the last shot's plan goes on past the mouth: see {@link ridersLanding}. */
export interface LandingSpan {
  /** The chute's mouth: its last frame's position. */
  readonly mouth: Vector3;
  /** Her heading out of it, level with the planet there. */
  readonly heading: Vector3;
  /** Metres between two of its moments: one frame at the plan's speed. */
  readonly step: number;
  /** How many of the shot's `lean` values are the chute's, the mouth's included. */
  readonly inChute: number;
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
/** The lens {@link BODY_SHARE_AT_A_METRE}'s 1.1 was measured through, degrees. */
const SHARE_MEASURED_THROUGH = 30;

/**
 * **How much of the frame her body fills, seen square-on from one metre** —
 * a fraction of the trackside picture times metres squared: **1.1** through a
 * 30° lens, and through {@link TRACKSIDE_FOV}° as {@link lensGain} scales it.
 *
 * Measured, not modelled, through `check:slide-rider`'s own raster (240x135
 * rays through the 30° lens the camera had then, her body and not her head, the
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
const BODY_SHARE_AT_A_METRE = 1.1 * lensGain(SHARE_MEASURED_THROUGH, TRACKSIDE_FOV);


/**
 * How much bigger a share of the frame something far off fills through a lens of
 * `to` degrees than through one of `from` — the square of the ratio of their
 * half-angles' tangents, exactly, for a pinhole lens and a body small in the
 * picture. It is how the share measured through one lens is asked of another,
 * without being measured again.
 */
function lensGain(from: number, to: number): number {
  const ratio = Math.tan((from * Math.PI) / 360) / Math.tan((to * Math.PI) / 360);
  return ratio * ratio;
}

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
 *   −0.95, faster than linearly (to the power 1.5). The extent score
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
    // To the power 1.5, written `x·√x`: the eye search asks this millions of
    // times a park, and the deterministic `Math.pow` was a tenth of the boot's
    // planning. `Math.sqrt` is correctly rounded everywhere, so it needs no
    // deterministic stand-in.
    const showing = Math.max(0, (along - HEAD_HIDES_ALL) / (HEAD_HIDES_FROM - HEAD_HIDES_ALL));
    return base * showing * Math.sqrt(showing);
  }
  if (along > FEET_HIDE_FROM) return base * Math.max(0, (1 - along) / (1 - FEET_HIDE_FROM));
  return base;
}
const FEET_END_GAIN = 0.3;
const FEET_END_MEASURED = 0.4;
const HEAD_HIDES_FROM = -0.3;
const HEAD_HIDES_ALL = -0.95;
const FEET_HIDE_FROM = 0.6;

/**
 * **How much of the trackside frame her body fills, at one instant**, seen
 * from `eye` with her at `at` lying along `bodyAxis` (feet to head): a share of
 * the frame, the unit `check:slide-rider` gates on. See
 * {@link bodyShareAtAMetre}.
 */
function apparentBodyShare(eye: Vector3, at: Vector3, bodyAxis: Vector3): { share: number; along: number } {
  const dx = at.x - eye.x;
  // flat-ok: one component of the 3-D line from the eye to her, whose whole length is what is used; not a height
  const dy = at.y - eye.y;
  const dz = at.z - eye.z;
  const squared = dx * dx + dy * dy + dz * dz;
  if (squared < 1e-8) return { share: 0, along: 0 };
  // Plain arithmetic rather than a cloned vector: the eye search asks this
  // a few million times per park, and it is the bulk of the boot's planning.
  const along = (dx * bodyAxis.x + dy * bodyAxis.y + dz * bodyAxis.z) / Math.sqrt(squared);
  return { share: bodyShareAtAMetre(along) / squared, along };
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
  /**
   * In the chute, or out of its mouth flying into the balls
   * ({@link ridersLanding}), where there is no trough round her and `frame` is
   * only the way she is going.
   */
  readonly inChute: boolean;
  /** The chute's own cross-section here (`SlideRide.frameAt`), which {@link clearsNearWall} measures against. */
  readonly frame: SlideFrame;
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
      inChute: true,
      frame,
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
 * **The trackside picture keeps the park the right way up.** Jim, riding park
 * 2 (14 December 2026): *"why does the camera go on its side at the end of that
 * run?"*
 *
 * `lookAt` turns a camera about the `up` it is given — a pan-and-tilt head
 * whose pan axis is `up` — and the picture's own up is that axis as the lens
 * sees it. This used to be the normal to the fan of sight lines from the eye to
 * her (#680), chosen because it stops the picture turning about its own centre.
 * It also put the park on its side whenever she crossed the frame top to
 * bottom: a fan standing upright has a level normal, and a level pan axis is a
 * picture rolled 90°. `measure:slide-upright` read the game's own camera, frame
 * by frame, on all sixteen checked-in parks: **every park** had a trackside
 * picture 50-180° off upright, and park 2's last, into the ball pit, was 178°.
 *
 * So the pan axis is now **the planet's up at the eye** (`world/terrain.ts`'s
 * `upAt`: the ground curves, so world `y` is not it). The horizon is level, the
 * castle's towers stand up in the picture, and the picture's up is the park's up
 * by construction. What that gives back is #680's problem: panning about an
 * upright axis while looking down turns the picture about its own centre at
 * `ω · sin(depression)`, `ω` the pan, and an eye nearly over her is the
 * singularity — 118.7-146.8° in one frame. Three things keep that out, and none
 * of them is a different axis:
 *
 * - **No eye looks nearly straight down at her**: {@link TRACKSIDE_NADIR_GUARD},
 *   and the search would rather stand further off still ({@link NADIR_PREFERRED}).
 * - **The search finds eyes an upright pan is steady from** — beside her as she
 *   comes towards it, rather than over her as she sweeps past (see
 *   {@link placeTracksideEye}).
 * - **Where she still passes close enough under it to spin the picture, it
 *   leans**, by the least that holds the spin to {@link TRACKSIDE_ROLL_CEILING},
 *   and the eye is refused if that is more than {@link TRACKSIDE_TILT_CEILING}.
 *   See {@link leanFor}.
 *
 * This is **how far an upright picture turns about its own centre between each
 * of `aims` and the next**, radians, signed about the lens axis the way
 * `Object3D.rotateZ` turns: the camera at `eye`, panning about `up`, aimed at
 * each in turn. Measured with the very `lookAt` the director aims with, not
 * with a formula for it.
 */
export function uprightTwists(eye: Vector3, up: Vector3, aims: readonly Vector3[]): number[] {
  const twists: number[] = [];
  let before: Quaternion | null = null;
  for (const aim of aims) {
    _aim.lookAt(eye, aim, up);
    const now: Quaternion = (before === _turnA ? _turnB : _turnA).setFromRotationMatrix(_aim);
    if (before) {
      _step.copy(before).invert().multiply(now);
      twists.push(signedTwist(_step));
    }
    before = now;
  }
  return twists;
}
const _aim = /* @__PURE__ */ new Matrix4();
const _turnA = /* @__PURE__ */ new Quaternion();
const _turnB = /* @__PURE__ */ new Quaternion();
const _step = /* @__PURE__ */ new Quaternion();

/** The twist about a camera's own lens axis (local `z`) of a turn, radians, in (-π, π]. */
function signedTwist(turn: Quaternion): number {
  let twist = 2 * Math.atan2(turn.z, turn.w);
  if (twist > Math.PI) twist -= 2 * Math.PI;
  if (twist <= -Math.PI) twist += 2 * Math.PI;
  return twist;
}

/**
 * **How far the picture must lean, moment by moment, so it never turns about
 * its own centre faster than `limit` a step** — and as little as that allows:
 * the least worst lean (a bisection on a reachable-interval sweep), then, of
 * the leans that achieve it, the one nearest upright at every moment. A beat
 * an upright pan already holds steady leans nowhere.
 *
 * `paths` are an upright picture's steps ({@link uprightTwists}), one sequence
 * for each place across the trough she may be riding ({@link RiderMoment}'s
 * `anywhere`): the lean is one schedule, played whichever she does, so it has
 * to hold every one of them. Leaning by `lean[i]` turns step `i` of every path
 * into `twist + lean[i + 1] - lean[i]`, so a step whose paths disagree by more
 * than `2 · limit` cannot be held by any lean at all — the eye is so nearly
 * over her that which side of the trough she rides decides which way the
 * picture spins — and the answer is `worst: Infinity`. The beat opens on a hard
 * cut, so its first lean is free.
 */
export function leanFor(paths: readonly (readonly number[])[], limit: number): { lean: number[]; worst: number } {
  const steps = paths[0]?.length ?? 0;
  // Each step's middle twist, and how much of `limit` is left once the paths'
  // disagreement about it is paid for.
  const twist = new Array<number>(steps);
  const slack = new Array<number>(steps);
  for (let i = 0; i < steps; i += 1) {
    let least = Infinity;
    let most = -Infinity;
    for (const path of paths) {
      least = Math.min(least, path[i]!);
      most = Math.max(most, path[i]!);
    }
    twist[i] = (least + most) / 2;
    slack[i] = limit - (most - least) / 2;
    if (!(slack[i]! >= 0)) return { lean: new Array<number>(steps + 1).fill(0), worst: Infinity };
  }
  const reach = (bound: number): { lo: number[]; hi: number[] } | null => {
    const lo = [-bound];
    const hi = [bound];
    for (let i = 0; i < steps; i += 1) {
      const nextLo = Math.max(-bound, lo[i]! - twist[i]! - slack[i]!);
      const nextHi = Math.min(bound, hi[i]! - twist[i]! + slack[i]!);
      if (nextLo > nextHi) return null;
      lo.push(nextLo);
      hi.push(nextHi);
    }
    return { lo, hi };
  };
  let bound = 0;
  let span = reach(0);
  if (!span) {
    let feasible = Math.PI;
    span = reach(feasible);
    if (!span) return { lean: new Array<number>(steps + 1).fill(0), worst: Infinity };
    let infeasible = 0;
    while (feasible - infeasible > LEAN_RESOLUTION) {
      const mid = (feasible + infeasible) / 2;
      if (reach(mid)) feasible = mid;
      else infeasible = mid;
    }
    bound = feasible;
    span = reach(bound)!;
  }
  const { lo, hi } = span;
  const lean = new Array<number>(steps + 1);
  lean[steps] = Math.min(Math.max(0, lo[steps]!), hi[steps]!);
  for (let i = steps - 1; i >= 0; i -= 1) {
    const from = Math.max(lo[i]!, lean[i + 1]! + twist[i]! - slack[i]!);
    const to = Math.min(hi[i]!, lean[i + 1]! + twist[i]! + slack[i]!);
    lean[i] = Math.min(Math.max(0, from), to);
  }
  let worst = 0;
  for (const value of lean) worst = Math.max(worst, Math.abs(value));
  return { lean, worst };
}

/**
 * Every place across the trough she may be riding, as one path each: the
 * `k`th of every moment's `anywhere` — the middle, and up either wall.
 */
function pathsAcross(moments: readonly RiderMoment[]): Vector3[][] {
  const paths: Vector3[][] = [];
  const count = moments[0]?.anywhere.length ?? 0;
  for (let k = 0; k < count; k += 1) paths.push(moments.map((moment) => moment.anywhere[k]!));
  return paths;
}

/** The lean an eye needs to hold every path she may ride, at `limit` a step. See {@link leanFor}. */
function leanAcross(eye: Vector3, up: Vector3, paths: readonly (readonly Vector3[])[], limit: number): { lean: number[]; worst: number } {
  return leanFor(
    paths.map((path) => uprightTwists(eye, up, path)),
    limit,
  );
}
/** How finely the least worst lean is found, radians — a twentieth of a degree. */
const LEAN_RESOLUTION = (0.05 * Math.PI) / 180;

/**
 * **How far a trackside picture may lean off upright, radians — 10°.**
 *
 * Next to nothing is what nearly every beat gets (see {@link leanFor}): the
 * search takes an eye that needs no lean before one that does (see
 * {@link LEAN_BANDS}), and on the sixteen checked-in parks 60 of 64 trackside
 * beats lean under half a degree and the most any leans is 4.8° (park 14's
 * beat 1; `pnpm run measure:slide-upright`, 14 December). This is the most a beat
 * may need, for the moment she passes nearest under the eye. Ten degrees is
 * well inside what reads as the camera being *held* rather than *dropped* — a
 * horizon sloping like a hillside, not a wall running up the side of the
 * picture, which is what Jim saw at 90°. Fifteen and twenty were tried and
 * bought nothing: an eye close enough to want more lean than this would want
 * far more, because the roll it is cancelling adds up over the whole pass. An
 * eye that needs more is refused.
 */
export const TRACKSIDE_TILT_CEILING = (10 * Math.PI) / 180;

/**
 * **How fast a trackside picture may turn about its own centre in the plan, in
 * radians a second — 20°/s**, for her anywhere across the trough at
 * `GIANT_SLIDE_SPEED` (see {@link leanFor}). It was 12°/s about the fan axis,
 * which hardly turns the picture at all; about an upright axis a picture turns
 * whenever the camera pans while looking down — what anyone watching a crane
 * shot expects — and this is how much of it the plan may need.
 *
 * Kept under the {@link TRACKSIDE_ROLL_LIMIT} the director holds the real
 * picture to, so that at the speed the plan is for the limit never has to step
 * in, and the picture the plan reads is the picture she sees.
 */
export const TRACKSIDE_ROLL_CEILING = (20 * Math.PI) / 180;

/**
 * **How fast a trackside picture ever turns about its own centre, in radians a
 * second — 24°/s**, whatever her speed: held frame by frame where it is played
 * ({@link aimTrackside}), against the picture of the frame before.
 *
 * The plan is for her at `GIANT_SLIDE_SPEED`, 6.5 m/s, and she does not ride
 * at it: the physics gives her whatever the chute does, and on the parks #909
 * solved she leaves the last beat at up to 12 m/s (park 13). A plan held to
 * {@link TRACKSIDE_ROLL_CEILING} turns as much per metre whatever her speed,
 * so per frame it turned 1.85 times as fast — 0.62°/frame on park 13 and
 * 0.53 on park 8, measured on the real ride, over `check:slide-rider`'s
 * 0.5°/frame (30°/s). Planning for her fastest instead would have refused
 * most of the eyes at the top of the ride, where she goes 4 m/s. So the
 * picture is held where her real speed is known: it leans a little more, for
 * the few frames she is going too fast for the plan's lean to keep up, and
 * comes back to the plan as she goes on. A fifth under the gate, so the gate is
 * still a measurement of it rather than its echo.
 */
export const TRACKSIDE_ROLL_LIMIT = (24 * Math.PI) / 180;

/**
 * **How near straight down a trackside eye may ever look at her, radians — 10°.**
 *
 * Straight down is where an upright pan axis is no axis at all: the picture
 * turns over as she passes under (#680, 118.7-146.8° in one frame), and the
 * only thing in it that says which way is up is the ground going past. The
 * lean ({@link leanFor}) already refuses an eye whose planned picture would
 * spin; this keeps the eye far enough off the singularity that the plan is
 * still the picture when she is not exactly where it was planned — riding up a
 * wall of the trough, three quarters of a metre off its middle — which is why
 * it is asked of every place across the trough she may be, not of its middle
 * alone. Ten degrees off nadir keeps the spot under the eye out of a landscape
 * picture through the {@link TRACKSIDE_FOV}° lens, whose half-height it is.
 *
 * The search would rather not come this close ({@link NADIR_PREFERRED}). As a
 * floor 15° left a beat of three of the sixteen parks #909 solved with no eye
 * that could film it, and 20° four more of the parks before those.
 */
export const TRACKSIDE_NADIR_GUARD = (10 * Math.PI) / 180;

/**
 * **How near straight down the search would rather not look, radians — 15°.**
 * An eye closer than this to nadir, down to {@link TRACKSIDE_NADIR_GUARD}, is
 * stood only where no eye further off can film the beat: it is ranked behind
 * every one that is. The further off it is, the less the picture depends on
 * where across the trough she really rides.
 */
const NADIR_PREFERRED = (15 * Math.PI) / 180;

/** The least angle between straight down at `eye` and its sight line to any of `moments`, radians. */
export function steepestFromNadir(eye: Vector3, up: Vector3, moments: readonly RiderMoment[]): number {
  let least = Math.PI;
  for (const moment of moments) {
    for (const at of moment.anywhere) {
      _sight.copy(at).sub(eye).normalize();
      least = Math.min(least, Math.acos(Math.max(-1, Math.min(1, -_sight.dot(up)))));
    }
  }
  return least;
}
const _sight = /* @__PURE__ */ new Vector3();

/** One candidate eye, and the point on the chute its frame was built at. */
interface PlacedEye {
  readonly eye: Vector3;
  readonly covers: Vector3;
  readonly up: Vector3;
  readonly lean: readonly number[];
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
  return sight.intersectObject(chute, true).length > 0;
}

/**
 * **Where she may be on every frame of a beat** — {@link ridersAcross} at
 * {@link SIGHT_CHECKS_PER_SECOND} moments a second of her ride at `speed`:
 * the moments a trackside sight line is judged at, by the placement search and
 * by whatever measures its result.
 */
export function ridersEveryFrame(curve: RideCurve, from: number, to: number, speed: number): RiderMoment[] {
  return shotMoments(curve, from, to, speed, everyFrameSamples(curve, from, to, speed));
}

/** How many steps of {@link ridersAcross} a beat takes at a frame each. */
function everyFrameSamples(curve: RideCurve, from: number, to: number, speed: number): number {
  const seconds = ((to - from) * curve.length) / speed;
  return Math.max(BEAT_SAMPLES, Math.ceil(seconds * SIGHT_CHECKS_PER_SECOND));
}

/**
 * **Every moment a shot has to show, `samples` steps across its beat** — and,
 * for the last shot, on past the mouth at the same spacing while she flies into
 * the balls ({@link ridersLanding}). The one list the search, the reading and
 * the park's own measures all take, so the landing is held to everything the
 * chute is.
 */
export function shotMoments(curve: RideCurve, from: number, to: number, speed: number, samples: number): RiderMoment[] {
  const chute = ridersAcross(curve, from, to, samples);
  if (to < 1) return chute;
  return [...chute, ...ridersLanding(curve, ((to - from) * curve.length) / samples, speed)];
}

/**
 * **Where she is once she has shot out of the mouth**, every `step` metres out
 * to `SLIDE_LANDING_RUN` (`slide/landing.ts`, the furthest she gets) — what the
 * last shot keeps in the picture along with the end of the chute. Jim, 14
 * December 2026: *"she just appears at the bottom of the slide, not like a
 * real physics model slowed down by the balls"*; the shot that covers the mouth
 * has to show her shooting out into the balls and being slowed by them.
 *
 * Along the mouth's own heading, level with the planet there, falling as a body
 * thrown off the mouth at `speed` falls, until she meets the lawn the balls
 * fill the pit up to. Measured on the real ride (`check:slide-rider`, parks 2,
 * 5 and 13): she stopped 4.2-9.9 m out and drifted at most 1.1 m to the side,
 * which `anywhere` covers as it covers the trough.
 */
export function ridersLanding(curve: RideCurve, step: number, speed: number): RiderMoment[] {
  const { mouth, up, heading, right, rise, flat } = mouthHeading(curve);
  const along = speed * flat;
  const ground = new Vector3();
  const moments: RiderMoment[] = [];
  for (let k = 1; k * step <= SLIDE_LANDING_RUN + 1e-9; k += 1) {
    const out = k * step;
    const at = mouth.clone().addScaledVector(heading, out);
    const thrown = (out * rise) / flat - (PLANET_PULL * out * out) / (2 * along * along);
    groundPoint(at.x, at.z, ground);
    at.addScaledVector(up, Math.max(thrown, ground.sub(mouth).dot(up)));
    const frame = new SlideFrame();
    frame.position.copy(at);
    frame.tangent.copy(heading);
    frame.right.copy(right);
    frame.up.copy(up);
    moments.push({
      at,
      inChute: false,
      frame,
      axes: [0, -TURNS_IN_TROUGH, TURNS_IN_TROUGH].map((turn) =>
        riderAxisAt(heading, up, new Vector3()).applyAxisAngle(up, turn),
      ),
      anywhere: [at, ...[-RIDES_ACROSS, RIDES_ACROSS].map((across) => at.clone().addScaledVector(right, across))],
      seen: [at.clone().addScaledVector(up, TORSO_OVER_FLOOR)],
    });
  }
  return moments;
}

/** The chute's mouth, and the way out of it, level with the planet there. */
function mouthHeading(curve: RideCurve): {
  mouth: Vector3;
  up: Vector3;
  heading: Vector3;
  right: Vector3;
  /** How much of the mouth's own direction is up, and how much is level. */
  rise: number;
  flat: number;
} {
  const end = curve.frameAt(1);
  const mouth = end.position.clone();
  const up = upAt(mouth.x, mouth.y, mouth.z);
  const rise = end.tangent.dot(up);
  const level = end.tangent.clone().addScaledVector(up, -rise);
  const flat = Math.max(1e-6, level.length());
  const heading = level.divideScalar(flat);
  return { mouth, up, heading, right: new Vector3().crossVectors(heading, up).normalize(), rise, flat };
}

/** The last shot's plan past the mouth, as {@link shotMoments} lays it out at a frame a step. */
function landingSpan(curve: RideCurve, from: number, to: number, speed: number): LandingSpan {
  const samples = everyFrameSamples(curve, from, to, speed);
  const { mouth, heading } = mouthHeading(curve);
  return { mouth, heading, step: ((to - from) * curve.length) / samples, inChute: samples + 1 };
}

/**
 * **At how many of `moments` is she out of sight of `eye`** — any of the
 * places a sight line has to reach her (`RiderMoment.seen`: her torso over the
 * middle and up the outside of the bend), behind anything in `occluders`. With `firstOnly`, 1
 * at the first hidden moment: all a placement needs to be refused.
 *
 * The one description of a trackside sight line: the placement search asks it
 * of the built chute and its legs, and `test/procgen/parkFacts.ts` asks it of
 * those and the castle (`Building.slideSightBlockers`), so the two cannot
 * disagree about what "she can be seen" means.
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
 * **Would this thing, as drawn, hide her from any of these trackside
 * cameras?** — on any frame she spends in any trackside beat, by the one
 * description of a sight line, {@link momentsHidden}.
 *
 * What the slide's legs are stood clear of (`procgen/world/slide/legs.ts`),
 * against the shots planned past the chute alone: a leg that hides her from
 * none of those eyes changes none of them when the shots are planned again
 * past the chute *and* its legs, so the eyes the game stands are the eyes the
 * slide's plan-time judge measured.
 */
export function tracksideHiddenBy(
  shots: readonly SlideShot[],
  curve: RideCurve,
  speed: number,
): (thing: Object3D) => boolean {
  const sight = new Raycaster();
  const watched: { readonly eye: Vector3; readonly moments: readonly RiderMoment[] }[] = [];
  for (const shot of shots) {
    if (shot.kind !== 'trackside' || !shot.eye) continue;
    watched.push({ eye: shot.eye, moments: ridersEveryFrame(curve, shot.from, shot.to, speed) });
  }
  return (thing) => {
    thing.updateMatrixWorld(true);
    return watched.some(({ eye, moments }) => momentsHidden(sight, eye, moments, thing, true) > 0);
  };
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
  const seen = worstBodyShare(eye, shotMoments(curve, from, to, speed, TRACKSIDE_SHARE_SAMPLES));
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
 * **And the picture has to stay the right way up** (see {@link uprightTwists}).
 * An eye square beside her and above, which is where this search used to
 * stand every one, is the worst place for that: she sweeps across under it, and
 * an upright pan spins the picture as she goes. So the sweep reaches further:
 *
 * - **ahead of the beat** ({@link APPROACH_ANCHORS}), and
 * - **swung along the chute** from square ({@link SWINGS}),
 *
 * where she comes *towards* the eye and the pan is a tilt down rather than a
 * spin — the shot every real on-ride camera takes, of a child coming down at
 * the lens. Measured on the sixteen checked-in parks, the eye that wins is
 * nearly always there (see the PR). Candidates are then taken **upright first**:
 * an eye that needs no lean beats one that does ({@link LEAN_BANDS}), and only
 * between equals does the bigger picture of her win. Upright costs little:
 * across the sixteen parks the best upright eye shows her within about a tenth
 * of the best leaning one.
 *
 * Two hard constraints survive from the measurements that earned them, because
 * neither is something this score can see:
 *
 * - **{@link TRACKSIDE_ELEVATION_FLOOR}**, standing in for the castle and the
 *   hillside, which are not yet placed when this runs and so cannot be probed.
 * - **{@link TRACKSIDE_STANDOFF_FLOOR}**, the pan whip. A shot that reads as a
 *   lurch is a bad shot at any body fraction.
 */
function placeTracksideEye(
  curve: RideCurve,
  awayFrom: { readonly x: number; readonly z: number },
  inTheWay: Object3D | readonly Object3D[],
  speed: number,
  from: number,
  to: number,
): PlacedEye {
  // Where she will be, and which way she will be lying, across the beat — one
  // sweep, reused by every candidate.
  const riders = shotMoments(curve, from, to, speed, BEAT_SAMPLES);
  // How long she takes between two of those samples, in seconds — what turns
  // an angle between two sight lines into a rate the eye can feel.
  const sampleSeconds = ((to - from) * curve.length) / speed / BEAT_SAMPLES;
  // Every frame of the beat, which the chosen eye's sight lines and lean are
  // finally held to.
  const everyFrame = ridersEveryFrame(curve, from, to, speed);
  const frameSeconds = ((to - from) * curve.length) / speed / everyFrameSamples(curve, from, to, speed);
  // The last shot goes on past the mouth: see LANDING_STANDOFF.
  const lastShot = to >= 1;
  // Every path across the trough she may ride, at both resolutions: the lean
  // has to hold all of them (see {@link leanFor}).
  const paths = pathsAcross(riders);
  const everyFramePaths = pathsAcross(everyFrame);

  // **Two questions, in order, and the order is the point.** An eye that hides
  // her behind the chute is not a candidate at all, however much of the frame
  // she would have filled — so every placement is *scored* on how big she reads
  // and how upright it stays, and then *tried* against the built geometry in
  // that order, taking the first that is actually clear. Ranking first and
  // probing in rank order is what keeps this cheap: a raycast is only ever
  // spent on a candidate worth having.
  const candidates: { eye: Vector3; covers: Vector3; up: Vector3; tier: number; score: number }[] = [];
  const beatSpan = to - from;
  // Scored, and kept if it could be the eye: `family` ranks the landing's eyes
  // before the chute's on the last shot (see LANDING_BEARINGS).
  const consider = (eye: Vector3, covers: Vector3, family: number): void => {
    if (lastShot && nearestLanding(eye, riders) < LANDING_STANDOFF) return;
    const planetUp = upAt(eye.x, eye.y, eye.z);
    // Cheapest first: an eye that ever looks nearly straight down at her, or
    // that shows less of her than the gate passes, is not worth the lean it
    // would take to measure.
    const steepest = steepestFromNadir(eye, planetUp, riders);
    if (steepest < TRACKSIDE_NADIR_GUARD) return;
    const score = worstBodyShare(eye, riders).share;
    if (score < TRACKSIDE_BODY_FLOOR) return;
    const lean = leanAcross(eye, planetUp, paths, TRACKSIDE_ROLL_CEILING * sampleSeconds).worst;
    if (!(lean <= TRACKSIDE_TILT_CEILING)) return;
    // Ranked by how near straight down it looks, then by how far it leans:
    // see NADIR_PREFERRED and LEAN_BANDS.
    const band = LEAN_BANDS.findIndex((most) => lean <= most);
    const tier =
      (steepest < NADIR_PREFERRED ? LEAN_BANDS.length + 1 : 0) + (band < 0 ? LEAN_BANDS.length : band);
    candidates.push({ eye, covers, up: planetUp, tier: family + tier, score });
  };
  const chuteFamily = lastShot ? 2 * (LEAN_BANDS.length + 1) : 0;

  for (let a = 0; a <= ANCHOR_CANDIDATES + APPROACH_ANCHORS; a += 1) {
    const anchorT = Math.min(1, from + (beatSpan * a) / ANCHOR_CANDIDATES);
    if (a > ANCHOR_CANDIDATES && anchorT >= 1) break;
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
      for (const swing of SWINGS) {
        // Square to the chute when `swing` is 0; swung towards where she is
        // going (or has been) by `swing`. At the chute's own vertical every
        // swing is the same eye, so it is only stood once.
        const across = right
          .clone()
          .multiplyScalar(side * Math.cos(swing))
          .addScaledVector(tangent, Math.sin(swing));
        for (let elevation = floor; elevation <= Math.PI / 2 + 1e-9; elevation += ELEVATION_STEP) {
          if (swing !== 0 && elevation > Math.PI / 2 - 1e-9) continue;
          const cosE = Math.cos(elevation);
          const sinE = Math.sin(elevation);
          for (
            let standoff = TRACKSIDE_STANDOFF_FLOOR;
            standoff <= TRACKSIDE_STANDOFF_CEILING + 1e-9;
            standoff += STANDOFF_STEP
          ) {
            const eye = covers
              .clone()
              .addScaledVector(across, standoff * cosE)
              .addScaledVector(up, standoff * sinE);
            consider(eye, covers, chuteFamily);
          }
        }
      }
    }
  }

  // The last shot's eyes over the landing: see LANDING_BEARINGS.
  if (lastShot) {
    const flown = riders.filter((moment) => !moment.inChute);
    for (let a = 0; a < LANDING_ANCHORS && flown.length > 0; a += 1) {
      const anchor = flown[Math.round((a * (flown.length - 1)) / (LANDING_ANCHORS - 1))]!;
      const { position: covers, tangent: heading, right, up } = anchor.frame;
      for (const bearing of LANDING_BEARINGS) {
        const across = heading.clone().multiplyScalar(Math.cos(bearing)).addScaledVector(right, Math.sin(bearing));
        for (const elevation of LANDING_ELEVATIONS) {
          for (let standoff = LANDING_STANDOFF; standoff <= LANDING_REACH + 1e-9; standoff += 1) {
            const eye = covers
              .clone()
              .addScaledVector(across, standoff * Math.cos(elevation))
              .addScaledVector(up, standoff * Math.sin(elevation));
            consider(eye, covers.clone(), 0);
          }
        }
      }
    }
  }

  candidates.sort((x, y) => x.tier - y.tier || y.score - x.score);

  const sight = new Raycaster();
  // **Searched until clear.** The best-ranked placement whose sight lines
  // reach her (see `RiderMoment.seen`) on every frame she spends in the beat,
  // however far down the ranking it stands. See SIGHT_CHECKS_PER_SECOND,
  // OUTSIDE_LAG.
  //
  // Every few frames first, the same moments thinned: most refused eyes are
  // refused there, and a candidate clear on every frame is clear on these, so
  // it only orders the work (seed 6: 4.0 s of planning without it). And before
  // any ray, the near hand-rail at her own cross-section ({@link clearsNearWall}),
  // which is arithmetic: an eye low enough to look into the side of the trough
  // she is lying in is refused for nothing.
  //
  // The thinned moments are asked **the one that last hid her first**: eyes
  // next to each other in the ranking are usually hidden at the same moment
  // (the start of the beat, as she comes out of a bend), so a refused eye then
  // costs one ray rather than a dozen.
  const stride = Math.max(1, Math.floor(everyFrame.length / BEAT_SAMPLES));
  const everyFewFrames = everyFrame.filter((_, i) => i % stride === 0);
  for (const candidate of candidates) {
    // Held to the guard and the ceilings on every frame, not only on the
    // twenty-one moments it was ranked by — arithmetic, so before any ray. The
    // lean the director will play is this one.
    if (steepestFromNadir(candidate.eye, candidate.up, everyFrame) < TRACKSIDE_NADIR_GUARD) continue;
    const steady = leanAcross(candidate.eye, candidate.up, everyFramePaths, TRACKSIDE_ROLL_CEILING * frameSeconds);
    if (!(steady.worst <= TRACKSIDE_TILT_CEILING)) continue;
    // The landing's standoff too, on every frame of the flight, as the park's
    // landing clause reads it ({@link readTracksidePicture}): ranked on the
    // coarser moments, an eye can stand a hair inside it — park 5's best
    // ranked eye came to 11.981 m.
    if (lastShot && nearestLanding(candidate.eye, everyFrame) < LANDING_STANDOFF) continue;
    if (!everyFrame.every((moment) => clearsNearWall(candidate.eye, moment))) continue;
    const hiding = everyFewFrames.findIndex((moment) => momentsHidden(sight, candidate.eye, [moment], inTheWay, true) > 0);
    if (hiding >= 0) {
      everyFewFrames.unshift(...everyFewFrames.splice(hiding, 1));
      continue;
    }
    if (momentsHidden(sight, candidate.eye, everyFrame, inTheWay, true) > 0) continue;
    return { eye: candidate.eye, covers: candidate.covers, up: candidate.up, lean: steady.lean };
  }
  // Nowhere in the search sees her all the way through, upright. Stand the
  // best-ranked eye — or, if not one candidate survived the lean and the
  // nadir, the square-on eye at the beat's middle — so the plan still has one:
  // the park's own measures of this shot (`test/procgen`'s trackside clause,
  // the same `momentsHidden` and {@link readTracksidePicture}) refuse the park,
  // and that is how the solver backtracks to a different chute.
  const fallback = candidates[0] ?? squareOnEye(curve, awayFrom, from, to);
  const fallbackUp = upAt(fallback.eye.x, fallback.eye.y, fallback.eye.z);
  return {
    eye: fallback.eye,
    covers: fallback.covers,
    up: fallbackUp,
    lean: leanAcross(fallback.eye, fallbackUp, everyFramePaths, TRACKSIDE_ROLL_CEILING * frameSeconds).lean,
  };
}

/**
 * The eye the search falls back to when nothing in it survives: square to the
 * beat's middle on the side away from the castle, at the elevation floor and a
 * middling standoff. Only ever stood for the park's own measures to refuse.
 */
function squareOnEye(
  curve: RideCurve,
  awayFrom: { readonly x: number; readonly z: number },
  from: number,
  to: number,
): { eye: Vector3; covers: Vector3 } {
  const { position: covers, right, up } = curve.frameAt((from + to) / 2);
  const side = new Vector3(covers.x - awayFrom.x, 0, covers.z - awayFrom.z).dot(right) >= 0 ? 1 : -1;
  const standoff = (TRACKSIDE_STANDOFF_FLOOR + TRACKSIDE_STANDOFF_CEILING) / 2;
  const eye = covers
    .clone()
    .addScaledVector(right, side * standoff * Math.cos(TRACKSIDE_ELEVATION_FLOOR))
    .addScaledVector(up, standoff * Math.sin(TRACKSIDE_ELEVATION_FLOOR));
  return { eye, covers: covers.clone() };
}

/**
 * **Can a sight line from `eye` clear the near hand-rail at her own
 * cross-section, to every place she has to be seen at this moment?** —
 * arithmetic on the chute's profile, asked before any ray is spent.
 *
 * Not a replacement for the raycast ({@link chuteBlocksView} says why the
 * analytic version was retired as the judge: it cannot see a different stretch
 * of chute bending back across the line). It is a **necessary** condition
 * only: a line that passes under the lip of the wall beside her, within a metre
 * of her along the chute, is into that wall whatever else is true. So it only
 * ever refuses an eye the raycast would refuse, and spares the raycast the
 * thousands of eyes ahead of a bend that look into its side — which is what
 * the wider search above would otherwise spend its time on.
 */
function clearsNearWall(eye: Vector3, moment: RiderMoment): boolean {
  // Out of the mouth there is no trough round her to look into the side of.
  if (!moment.inChute) return true;
  const { position, right, up, tangent } = moment.frame;
  for (const seen of moment.seen) {
    _offset.copy(seen).sub(position);
    const across = _offset.dot(right);
    const height = _offset.dot(up);
    _offset.copy(eye).sub(seen);
    const dx = _offset.dot(right);
    const dy = _offset.dot(up);
    const dz = _offset.dot(tangent);
    const wall = Math.sign(dx) * CHUTE_ENVELOPE.halfWidth;
    // Over the trough rather than beside it: no near wall to clear.
    if (dx === 0 || Math.abs(across + dx) <= CHUTE_ENVELOPE.halfWidth) continue;
    const reach = (wall - across) / dx;
    if (reach <= 0 || reach >= 1) continue;
    // Too far along the chute for its cross-section here to say where the wall is.
    if (Math.abs(reach * dz) > NEAR_WALL_TRUSTED) continue;
    if (height + reach * dy < CHUTE_ENVELOPE.above - NEAR_WALL_MARGIN) return false;
  }
  return true;
}
const _offset = /* @__PURE__ */ new Vector3();
/** How far along the chute its cross-section is trusted to say where the wall is, metres. */
const NEAR_WALL_TRUSTED = 1;
/** How far under the lip a line must pass before the arithmetic refuses it, metres — slack for a bend. */
const NEAR_WALL_MARGIN = 0.05;

export function planSlideShots(
  curve: RideCurve,
  awayFrom: { readonly x: number; readonly z: number },
  /**
   * What is built that could stand between an eye and her: the chute, and the
   * legs that hold it up (`Building.slideSightBlockers`, less the castle, which
   * is stood after). The slide's plan-time judge has only the chute.
   */
  inTheWay: Object3D | readonly Object3D[],
  /** How fast she goes down it, m/s — `GIANT_SLIDE_SPEED`, handed in by its owner. */
  speed: number,
): SlideShot[] {
  const shots: SlideShot[] = [];
  // The last shot is the landing's, so it starts only a little before the
  // mouth and the chase before it runs on to meet it: see LANDING_LEAD.
  const landingFrom = Math.max((BEATS - 1) / BEATS, 1 - LANDING_LEAD / curve.length);
  for (let beat = 0; beat < BEATS; beat += 1) {
    const from = beat === BEATS - 1 ? landingFrom : beat / BEATS;
    const to = beat === BEATS - 2 ? landingFrom : (beat + 1) / BEATS;
    // Odd beats are trackside, so the ride opens on the chase and — because
    // `BEATS` is even — closes trackside. See the rhythm note.
    if (beat % 2 === 0) {
      shots.push({ kind: 'chase', from, to, eye: null, covers: null, up: null, lean: [], landing: null });
      continue;
    }
    const placed = placeTracksideEye(curve, awayFrom, inTheWay, speed, from, to);
    shots.push({
      kind: 'trackside',
      from,
      to,
      eye: placed.eye,
      covers: placed.covers,
      up: placed.up,
      lean: placed.lean,
      landing: to < 1 ? null : landingSpan(curve, from, to, speed),
    });
  }
  return shots;
}

/**
 * **Aim a trackside camera at `aim`, `t` of the way down the ride — the one
 * owner of how a trackside picture is turned.** The director aims with it every
 * frame, and {@link readTracksidePicture} measures the pictures it makes.
 *
 * Panned about the planet's up at the eye (`shot.up`), so the park is the right
 * way up in the picture; then turned about the lens by the plan's lean at `t`,
 * which is zero except where she passes so close under the eye that an upright
 * picture would spin (see {@link leanFor}).
 *
 * Given the picture of the frame `after` which this one comes, the lean is held
 * to whatever keeps the picture from turning faster than
 * {@link TRACKSIDE_ROLL_LIMIT} since: the plan is for her at
 * `GIANT_SLIDE_SPEED`, and she rides faster than that.
 */
export function aimTrackside(
  camera: PerspectiveCamera,
  shot: SlideShot,
  t: number,
  aim: Vector3,
  after?: PictureBefore,
): void {
  if (!shot.eye || !shot.up) return;
  camera.position.copy(shot.eye);
  camera.up.copy(shot.up);
  camera.lookAt(aim);
  let lean = leanAt(shot, t, aim);
  if (after) {
    // How far the upright picture has turned about the lens since the last
    // frame's: leaning by `lean` adds exactly `lean` to that, so the lean that
    // keeps the turn inside the limit, nearest the plan's, is a clamp.
    _step.copy(after.turn).invert().multiply(camera.quaternion);
    const turned = signedTwist(_step);
    const most = TRACKSIDE_ROLL_LIMIT * Math.max(0, after.seconds);
    lean = Math.min(most - turned, Math.max(-most - turned, lean));
  }
  if (lean !== 0) camera.rotateZ(lean);
}

/** The picture a trackside camera showed last frame, and how long ago. See {@link aimTrackside}. */
export interface PictureBefore {
  /** The camera's turn last frame. */
  readonly turn: Quaternion;
  /** Seconds since. */
  readonly seconds: number;
}

/**
 * The plan's lean at `t`, read between its every-frame moments — or, once she
 * is out of the mouth (`t` stops at 1 while she flies on), at how far past it
 * the camera is aimed.
 */
function leanAt(shot: SlideShot, t: number, aim: Vector3): number {
  const lean = shot.lean;
  if (lean.length === 0) return 0;
  if (lean.length === 1) return lean[0]!;
  const landing = shot.landing;
  const mouth = (landing ? Math.min(lean.length, landing.inChute) : lean.length) - 1;
  let at: number;
  if (landing && t >= 1) {
    const out = _offset.copy(aim).sub(landing.mouth).dot(landing.heading);
    at = Math.min(lean.length - 1, mouth + Math.max(0, out) / landing.step);
  } else {
    const span = shot.to - shot.from;
    at = (span > 0 ? Math.min(1, Math.max(0, (t - shot.from) / span)) : 0) * mouth;
  }
  const i = Math.max(0, Math.min(lean.length - 2, Math.floor(at)));
  return lean[i]! + (lean[i + 1]! - lean[i]!) * (at - i);
}

/** How a trackside picture moves across its beat. See {@link readTracksidePicture}. */
export interface TracksidePicture {
  /** The most the planet's up at the eye stands off the top of the picture, radians: 0 upright, π/2 on its side. */
  readonly tilt: number;
  /** The fastest the picture turns about its own centre, radians a second. */
  readonly roll: number;
  /** The least angle between straight down at the eye and its sight line to her, radians. */
  readonly steepest: number;
  /** How many frames that was read over. */
  readonly frames: number;
  /** The nearest the eye stands to anywhere she lands, metres: Infinity on any shot but the last. See {@link LANDING_STANDOFF}. */
  readonly nearestLanding: number;
  /** How many of {@link frames} are of her out of the mouth, flying into the balls: none on any shot but the last. */
  readonly landingFrames: number;
}

/**
 * **What a trackside picture does across its beat, read off the camera** —
 * aimed by {@link aimTrackside}, exactly as the director aims it, on every frame
 * of her ride at `speed` ({@link ridersEveryFrame}), at the middle of the trough
 * and again up either wall (she rides both, and the picture is the same plan),
 * and measured from the camera's own matrix: how far the planet's up at the eye
 * (`world/terrain.ts`'s `upAt`) stands from the top of the picture, and how fast
 * the picture turns about its own centre from one frame to the next (the twist
 * about the lens axis, the quantity `check:slide-rider` gates per frame).
 *
 * The one reading of it: the slide's plan-time judge
 * (`procgen/world/slide/cameraJudge.ts`) refuses a chute whose pictures fail it,
 * and the park's trackside clause (`test/procgen`) holds every checked-in park
 * to the same numbers, so the judge can only refuse what the clause would.
 */
export function readTracksidePicture(shot: SlideShot, curve: RideCurve, speed: number): TracksidePicture {
  if (shot.kind !== 'trackside' || !shot.eye) {
    return { tilt: 0, roll: 0, steepest: Math.PI, frames: 0, nearestLanding: Infinity, landingFrames: 0 };
  }
  const samples = everyFrameSamples(curve, shot.from, shot.to, speed);
  const moments = shotMoments(curve, shot.from, shot.to, speed, samples);
  const seconds = ((shot.to - shot.from) * curve.length) / speed / samples;
  // A camera, not a bare `Object3D`: `lookAt` points a camera's `-z` at the
  // target and anything else's `+z`, so only a camera is aimed as the director's is.
  const camera = new PerspectiveCamera();
  const planetUp = upAt(shot.eye.x, shot.eye.y, shot.eye.z);
  const right = new Vector3();
  const top = new Vector3();
  const before = new Quaternion();
  const step = new Quaternion();
  let tilt = 0;
  let roll = 0;
  // Once for every path across the trough she may ride — the middle, and up
  // either wall — because the picture is the one plan whichever she does.
  for (const path of pathsAcross(moments)) {
    for (const [i, aim] of path.entries()) {
      // Out of the mouth `t` stops at 1, as it does in the game.
      const t = Math.min(1, shot.from + ((shot.to - shot.from) * i) / samples);
      aimTrackside(camera, shot, t, aim, i > 0 ? { turn: before, seconds } : undefined);
      camera.updateMatrix();
      right.setFromMatrixColumn(camera.matrix, 0);
      top.setFromMatrixColumn(camera.matrix, 1);
      tilt = Math.max(tilt, Math.abs(Math.atan2(planetUp.dot(right), planetUp.dot(top))));
      if (i > 0) {
        step.copy(before).invert().multiply(camera.quaternion);
        roll = Math.max(roll, Math.abs(signedTwist(step)) / seconds);
      }
      before.copy(camera.quaternion);
    }
  }
  return {
    tilt,
    roll,
    steepest: steepestFromNadir(shot.eye, planetUp, moments),
    frames: moments.length,
    nearestLanding: nearestLanding(shot.eye, moments),
    landingFrames: moments.filter((moment) => !moment.inChute).length,
  };
}

/** The nearest `eye` stands to anywhere she is out of the chute among `moments`, metres; Infinity if she never is. */
function nearestLanding(eye: Vector3, moments: readonly RiderMoment[]): number {
  let nearest = Infinity;
  for (const moment of moments) {
    if (moment.inChute) continue;
    for (const at of moment.anywhere) nearest = Math.min(nearest, eye.distanceTo(at));
  }
  return nearest;
}

/**
 * **What is wrong with a trackside picture, or null** — the one statement of
 * the ceilings a picture is held to, asked by the slide's plan-time judge
 * (`procgen/world/slide/cameraJudge.ts`) and by the park's trackside clause
 * (`test/procgen/invariants.ts`, through `parkFacts.ts`), so the two cannot
 * disagree.
 * Degrees in the words, because a person reads them.
 */
export function tracksidePictureFault(picture: TracksidePicture): string | null {
  const degrees = (radians: number): string => ((radians * 180) / Math.PI).toFixed(1);
  if (picture.frames === 0) return 'was never read, so its uprightness proves nothing';
  const faults: string[] = [];
  if (!(picture.tilt <= TRACKSIDE_TILT_CEILING + 1e-9)) {
    faults.push(`leans ${degrees(picture.tilt)}° off upright against ${degrees(TRACKSIDE_TILT_CEILING)}° allowed`);
  }
  if (!(picture.roll <= TRACKSIDE_ROLL_CEILING + 1e-9)) {
    faults.push(`turns about its own centre at ${degrees(picture.roll)}°/s against ${degrees(TRACKSIDE_ROLL_CEILING)}°/s allowed`);
  }
  if (!(picture.nearestLanding >= LANDING_STANDOFF - 1e-9)) {
    faults.push(
      `stands ${picture.nearestLanding.toFixed(1)} m from where she lands against ${LANDING_STANDOFF} m allowed, a close-up of her that hides the balls`,
    );
  }
  if (!(picture.steepest >= TRACKSIDE_NADIR_GUARD - 1e-9)) {
    faults.push(`looks ${degrees(picture.steepest)}° off straight down at her against ${degrees(TRACKSIDE_NADIR_GUARD)}° allowed`);
  }
  return faults.length === 0 ? null : faults.join(', and ');
}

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
  /** The trackside picture last frame, and which shot it was of (−1 none). */
  private readonly before = new Quaternion();
  private beforeShot = -1;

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
    // The beats are not all the same length (the landing's is short: see
    // LANDING_LEAD), so the one that covers `t` is found by where it ends.
    // Non-null by construction — `planSlideShots` always fills every beat — but
    // asserted rather than assumed, because an empty plan silently answering
    // "chase forever" is precisely a check that cannot fail.
    const shot = this.shots.find((each) => clamped < each.to) ?? this.shots[this.shots.length - 1];
    if (!shot) throw new Error(`the slide shot plan has no beat covering ${clamped} of ${BEATS}`);
    return shot;
  }

  /**
   * One frame, `seconds` after the last. `t` is how far down the chute she is;
   * `feet` and `head` are her model's two ends in world space.
   *
   * Returns the shot now live, having already moved and aimed the trackside
   * camera if it is the one being rendered. A caller that sees a different shot
   * from last frame should **cut** to it — see the hard-cut note at the top.
   */
  update(t: number, feet: Vector3, head: Vector3, seconds: number): SlideShot {
    const shot = this.shotAt(t);
    this.live = this.shots.indexOf(shot);
    if (shot.kind !== 'trackside' || !shot.eye) {
      this.beforeShot = -1;
      return shot;
    }

    // Aim at her middle, upright, leaned as the plan says and turning no
    // faster than the limit since last frame's picture of this shot — a new
    // shot is a cut, with nothing before it to turn from. See
    // {@link aimTrackside}.
    this.aim.lerpVectors(feet, head, AIM_ALONG_BODY);
    const after = this.beforeShot === this.live ? { turn: this.before, seconds } : undefined;
    aimTrackside(this.camera, shot, t, this.aim, after);
    this.before.copy(this.camera.quaternion);
    this.beforeShot = this.live;
    return shot;
  }

  /** Back to before the ride, so the first frame of the next one is a fresh cut. */
  reset(): void {
    this.live = -1;
    this.beforeShot = -1;
  }

  /** Which shot is live, or `null` between rides. */
  get liveShot(): SlideShot | null {
    return this.live < 0 ? null : (this.shots[this.live] ?? null);
  }

  resize(width: number, height: number): void {
    fitCameraToViewport(this.camera, TRACKSIDE_FOV, width, height);
  }
}
