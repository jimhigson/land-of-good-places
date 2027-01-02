import { PerspectiveCamera, Vector2, Vector3 } from 'three';
import {
  CAMERA_DISTANCE,
  CAMERA_FOLLOW_HALF_LIFE,
  CAMERA_LOOK_AHEAD,
  PLAYER_MAX_SPEED,
  PLAYER_SPRINT_MULTIPLIER,
  CAMERA_LOOK_MAX_DISTANCE,
  CAMERA_LOOK_RETURN_DELAY,
  CAMERA_LOOK_RETURN_HALF_LIFE,
  CAMERA_PITCH_DEGREES,
  CAMERA_YAW_DEGREES,
  CAMERA_TINY_SHOT_ZOOM_MAX,
  CAMERA_ZOOM_MAX,
  CAMERA_ZOOM_MIN,
  CAMERA_FOLLOW_BAND,
  CAMERA_LOOK_BAND,
  cameraViewHalfHeight,
} from './constants';
import { KID_HEIGHT } from '../art/models/kidHeight';
import { clamp, damp, DEG, smoothstep } from './mathUtils';
import { cameraOffset } from './cameraRig';
import { screenBasis } from './screenBasis';
import { cameraBreath, CAMERA_BREATH_REFERENCE_FOV, CAMERA_BREATH_REFERENCE_REACH, type CameraBreath } from './cameraBreath';
import type { FrameContext } from './types';
import type { FramePath } from '../entities/framePath';
import type { ParkBoundary } from '../world/boundary';
import { eyeForFocus, isOutdoors, upFor } from '../world/up';
import { altitudeAt, yAtAltitude } from '../world/terrain';

/**
 * **How far ahead of her the camera aims, in seconds of her own velocity.**
 *
 * At a walk or a sprint it is {@link CAMERA_LOOK_AHEAD}, unchanged: the focus
 * then settles about `(HL/ln 2 − LOOK_AHEAD)·v` behind her (`HL` the follow
 * half-life), 0.5 m at a walk and 0.8 m at a sprint — a lag nobody sees.
 *
 * A tapped dash (`entities/tapDash.ts`) runs at up to ~85 m/s, where that same
 * lag is **6 m** — and a portrait phone shows only `CAMERA_MIN_VIEW_WIDTH` /
 * 2 = 5.5 m either side of the focus, so a long sideways dash put her at the
 * edge of the screen (#745's review). So above a sprint the lead grows, by
 * twice a sprint, to the one value at which the follow's damp settles
 * **exactly** on her at a steady speed: with `r = 2^(−dt/HL)` per frame the
 * focus's error after a frame is `r·(e − v·dt − lead·v) + lead·v`, which holds
 * at zero when `lead = r·dt / (1 − r)` — the follow's time constant `HL/ln 2`
 * as frames get short, and a little less on a slow frame. It blends in by
 * speed, so there is no step in the framing as a dash starts or ends.
 */
export function cameraLead(speed: number, dt: number, zoom = 1): number {
  const sprint = PLAYER_MAX_SPEED * PLAYER_SPRINT_MULTIPLIER;
  const dash = clamp((speed - sprint) / sprint, 0, 1);
  const r = Math.pow(2, -dt / CAMERA_FOLLOW_HALF_LIFE);
  const settles = dt > 1e-6 ? (r * dt) / (1 - r) : CAMERA_FOLLOW_HALF_LIFE / Math.LN2;
  // **The lag is a share of the frame, not a length (#790).** At a walk the
  // focus settles `(settles − lead)·v` behind her — 0.5 m, which is 2% of the
  // frame at zoom 1 and nobody sees it. But that 0.5 m is a fixed length, and
  // the frame is not: pinched in to the closest zoom the same lag was 12% of
  // the screen, on top of her standing 61% of it tall, and walking towards the
  // camera at zoom 5.5 carried her feet clean off the bottom (measured: 1.045
  // of the screen height, desktop). So the part of the lag that is left after
  // the look-ahead shrinks with the zoom, and stays the share of the frame it
  // is at zoom 1. Zoomed out it is left alone: there it is already a smaller
  // share than at zoom 1.
  const walk = settles - (settles - CAMERA_LOOK_AHEAD) / Math.max(1, zoom);
  return walk + (settles - walk) * dash;
}

/**
 * **How far above her feet the follow aims, at this zoom** — the one owner of
 * the lift, for the follow and for anyone predicting where the follow rests
 * (`reptileHouse/exhibitCamera.ts`'s `rigPose`).
 *
 * {@link CAMERA_FOCUS_LIFT} at zoom 1 and anything further out, unchanged: her
 * feet sit a touch low on screen, leaving room for what she walks towards.
 * Closer in, it eases down towards the middle of her body: the lift is a fixed
 * 1.25 m but the frame shrinks with the zoom, so at the closest zoom the same
 * lift put her feet 86% of the way down a 15 m-tall desktop frame — the bottom
 * edge, with no walking needed (#790). Body-centred, a child who has pinched in
 * to look at herself is framed like a portrait, not cropped at the shoes.
 */
export function cameraFocusLift(zoom: number): number {
  const body = KID_HEIGHT / 2;
  return body + (CAMERA_FOCUS_LIFT - body) / Math.max(1, zoom);
}

/**
 * **Where on screen she is allowed to be** (#790): fractions of the frame,
 * measured from its top-left like a CSS box. `feet` is the lowest her feet may
 * sit, `head` the highest her head may, `side` how far from the middle either
 * may stray, as a share of the half-width.
 */
export interface FramingBand {
  readonly feet: number;
  readonly head: number;
  readonly side: number;
}

/**
 * The Theme Park camera.
 *
 * A **perspective** camera pinned at one fixed downward pitch and one fixed
 * compass angle, for the life of the app — see ARCHITECTURE.md, "One camera
 * angle, forever". Theme Park itself let you spin the view in 90° steps; this
 * park does not, so everything built into it is instead authored to read
 * correctly from this one angle.
 *
 * **It was orthographic until 11 September 2026**, on the reasoning that
 * parallel lines staying parallel is what sells the toy-model look. Two things
 * outranked that. The ground is a sphere now (#511), and an orthographic
 * projection draws a horizon at its true distance rather than compressing it —
 * 870 m up-screen against a frame 29 m tall — so it simply cannot show one.
 * And Jim, 11 September 2026: *"ALL cameras EVERYWHERE perspective."* The
 * pitch, the yaw and the framing at the focus are all unchanged; what a
 * perspective lens adds is that things nearer than the player grow and things
 * beyond her shrink.
 *
 * Movement input is interpreted through {@link forward} / {@link right} so
 * that "up" on the stick always means "up the screen" — a fixed rig still
 * needs a name for its own ground-plane axes, it just never has to recompute
 * them.
 */
export class IsoCamera {
  readonly camera: PerspectiveCamera;

  /** Point the camera orbits. Damped towards the follow target every frame. */
  private readonly focus = new Vector3();
  private readonly desiredFocus = new Vector3();
  /**
   * **How high {@link focus} rides above the ground, as its own damped state.**
   *
   * The follow damps `x` and `z` at {@link CAMERA_FOLLOW_HALF_LIFE} and the
   * height at twice that, because height above the ground genuinely does change
   * slowly — she crosses the park far faster than she climbs, so a kerb settles
   * out of frame instead of jolting it.
   *
   * On a sphere that sentence stopped being true of `y`, and — the part that
   * caught this twice — it is not rescuable by recomputing the altitude from
   * `focus` each frame either. `x` and `z` are damped *first*, so by the time
   * the height is asked for, the focus has already slid into a different column
   * whose ground is metres higher or lower; reading `altitudeAt(focus)` there
   * hands the slow damp the cap's whole change as if it were a climb, and it
   * spends the next half-second chasing it. Walking in from the bus stop that
   * put the focus **4.42 m under the grass** and the eye 2.51 m under it.
   *
   * So the altitude is kept here, damped on its own, and `focus.y` is *derived*
   * from it and the current column through `yAtAltitude`. Nothing then feeds the
   * ground's own shape back into the quantity that is supposed to be describing
   * her height above it.
   *
   * Indoors it is simply `focus.y` minus the floor, and the old `y` damp is used
   * unchanged — see {@link update}.
   */
  private focusAltitude = 0;
  /**
   * {@link focus} plus {@link lookOffset} — the point actually on screen, and
   * what {@link applyTransform} places the camera over.
   *
   * Two points rather than one because the follow and the look-around must not
   * eat each other. `focus` stays the pure damped follow: if the drag were
   * folded into it, the very next frame's damp towards `desiredFocus` would
   * start hauling the pan back immediately, and dragging would feel like
   * fighting a rubber band that only lets go when you stop. Kept apart, the
   * drag is exactly 1:1 with the finger and the follow keeps working
   * underneath it, so a child dragged out to look at the coaster still sees the
   * view slide as she walks.
   */
  private readonly viewFocus = new Vector3();

  /**
   * **Her, as the framing band sees her** (#790): feet, the top of her head
   * (her height, hat and all, up her own `up`), and that up — written by {@link update}
   * from the follow target, read by {@link holdInBand}. `subjectKnown` is false
   * until the first ordinary follow frame, so a camera that has only ever held
   * a composed shot does not bound its look-around by a child it never saw.
   */
  private readonly subjectFeet = new Vector3();
  private readonly subjectHead = new Vector3();
  private readonly subjectUp = new Vector3();
  private subjectKnown = false;
  /** How tall she is, hat and all — `Player.topHeight`, handed to {@link update}. */
  private subjectHeight = KID_HEIGHT;
  /** The lift's ground-plane part this frame — see `update`'s "up her own body". */
  private liftX = 0;
  private liftZ = 0;

  /** Scratch for the shot's frame: which way is up here, and the rig offset placed into it. */
  private readonly frameUp = new Vector3(0, 1, 0);
  private readonly rigOffset = new Vector3();

  /**
   * Ground-plane basis vectors and the camera's fixed offset from its focus.
   * All three are solved once, here, from the one-and-only pitch and yaw —
   * the camera angle never changes again, so neither do these.
   */
  private readonly forwardVector: Vector3;
  private readonly rightVector: Vector3;
  private readonly offset: Vector3;

  /** How high her jet pack has her, metres, eased ({@link widenForFlight}). */
  private flightHeight = 0;
  /** 0 on foot, 1 in the whole of the flight's view; and how far that moves the eye off {@link offset}. */
  private flown = 0;
  private readonly flightOffset = new Vector3();
  private zoomValue = 1;
  private zoomTarget = 1;
  /** Eye-to-focus distance the perspective lens was last solved for. See {@link update}. */
  // **Not `NaN`.** `Math.abs(reach - NaN) > 1e-3` is `false`, so a NaN seed
  // meant the re-solve below could never fire even once and the lens stayed
  // at whatever the constructor solved for 90 m — a 5.7-degree telephoto on a
  // 12 m shot. Same disease as a check that cannot fail. `-1` is a reach no
  // camera can have, so the first update always re-solves.
  private lastFrustumReach = -1;

  /**
   * **How far out this load may zoom** — `CAMERA_ZOOM_MIN` for every real
   * player, and the `?zoomMin=` prototype override when one was asked for
   * (#511). Read once at construction: a URL cannot change mid-session, and
   * this sits on the zoom path.
   *
   * It is a field rather than a call at each clamp so there is exactly one
   * answer to "how far out can this camera go?", which is also what any future
   * caller wanting to *report* the floor should read.
   */
  private readonly zoomMin: number = CAMERA_ZOOM_MIN;

  /**
   * A fixed world point the camera orbits instead of the ordinary follow
   * target, or `null` when nothing is overriding it — see {@link
   * setFocusOverride}.
   */
  private focusOverrideActive = false;

  /**
   * **How far the camera currently sits from its normal pseudo-isometric
   * pose** — a delta in metres, damped to zero, added on top of
   * {@link offset} rather than replacing it.
   *
   * This is what lets a shot sit lower and flatter than the rig and then
   * *rise* back into it, which is the cat bus arrival's third beat: Jim, on
   * the arrival, *"once through the arch the camera moves up to its usual
   * pseudo-isometric perspective."*
   *
   * **A delta, and never a second pose.** `offset` stays the one owner of
   * where the camera lives; nothing here writes a pitch or a distance down a
   * second time, and the rise cannot land somewhere near-but-not-quite home
   * because "home" is this reaching exactly zero. Two definitions of the
   * camera's resting place kept in step by hand is the bug this repo has paid
   * for more than any other.
   */
  private readonly poseOffset = new Vector3();
  private readonly poseTarget = new Vector3();
  private readonly focusOverrideValue = new Vector3();

  /**
   * How far the view has been dragged from her, in world metres on the ground
   * plane — "drag to look around the park" (#419).
   *
   * **A bounded offset from her own camera, never a free camera.** The rig's
   * pitch and yaw are untouched by all of this: panning *translates* the point
   * the camera orbits and nothing else, so ARCHITECTURE.md's "one camera angle,
   * forever" still holds, `screenBasis` is untouched, and "up the screen" means
   * the same thing whether or not the view has been dragged. That is also what
   * makes this safe against GAME_DESIGN.md's CONTROL RULE: there is no rotation
   * anywhere in it, so a drag cannot become a way to steer even in principle —
   * pressing left still goes left, and a tap still walks.
   */
  private readonly lookOffset = new Vector3();
  /**
   * Seconds since the last drag delta arrived, counted in frame `dt`. Once it
   * passes {@link CAMERA_LOOK_RETURN_DELAY} the offset damps home.
   */
  private lookIdleSeconds = 0;
  /**
   * The leash for where the view may be dragged to: the play bounds of the
   * space she is standing in. `null` means "unbounded", for a caller that has
   * none — see {@link setLookBounds}.
   */
  private lookBounds: ParkBoundary | null = null;

  /**
   * Where the **world origin** sits on screen, in world units along the
   * screen's own two axes. See {@link skyAnchor}.
   */
  private readonly anchor = new Vector2();
  /** Scratch for the two screen-space axes read out of the camera's matrix. */
  private readonly screenRight = new Vector3();
  private readonly screenUp = new Vector3();
  /** The way the lens looks, for {@link throughLens}'s depths. */
  private readonly screenAhead = new Vector3();

  /**
   * **The camera breathes, all of the time** (`core/cameraBreath.ts`). Jim,
   * 11 November 2026: *"yes to camera sway everywhere"* — the slow sway he
   * first liked in story time's held shot, on the park's own camera wherever
   * it is: following her, held on a shot, anywhere.
   *
   * Applied last, in {@link applyTransform}: the view is turned about the eye
   * (the eye itself never moves, so nothing a shot proved clear of the lens
   * changes), and the lens breathes with it ({@link applyLens}). Sized on the
   * **screen**, not in degrees: the breath's angles are the ones measured on a
   * {@link CAMERA_BREATH_REFERENCE_FOV}° lens, scaled by how much of the frame a
   * degree is on this lens (`tan` of the half-angle), so the park's own narrow
   * 90 m lens sways fixed scenery the same few pixels story time's wide one
   * does — a raw 0.16° on a 13° lens would be over a degree's worth of screen.
   *
   * Runs on game time ({@link update}'s `dt`), so a paused park (`/view`'s
   * frozen clock, the pause menu) holds still with it, and a check stepping at
   * a fixed `dt` sees the same breath every run.
   *
   * **The test hook.** A function of seconds, swappable: a check that needs a
   * genuinely still camera sets {@link STILL_BREATH}, and a check's own
   * mutation sets it still or wild to prove its floor and ceiling red
   * (`check:camera-breath`, `check:library`'s STORY CAMERA). Nothing in the
   * game assigns it.
   */
  breath: (seconds: number, out: CameraBreath) => CameraBreath = cameraBreath;
  /** Seconds of game time this camera has breathed for — {@link breath}'s clock. */
  private breathSeconds = 0;
  private readonly breathed: CameraBreath = { yawDegrees: 0, pitchDegrees: 0, reach: 0 };
  /** The lens before it breathes: {@link applyFrustum}'s answer, degrees of vertical field. */
  private restFov = 50;

  private aspect = 1;
  /** CSS pixels — kept for {@link worldUnitsPerPixel}, screen-constant UI sizing. */
  private viewportHeight = 1;
  private viewportWidth = 1;

  /**
   * `sin(pitch)` — how much of a ground-plane metre along {@link forward}
   * survives as vertical screen distance once the camera is tilted down.
   *
   * At the rig's 38° that is 0.62, so a metre walked "up the screen" only
   * climbs 0.62 m worth of frame. A drag has to divide by it to keep the park
   * exactly under the finger: without it, dragging vertically moves the world
   * 38% *less* than the finger and the park visibly slips, which is the one
   * thing that makes a direct-manipulation gesture feel broken. Solved once,
   * with the rest of the rig, because the pitch never changes again.
   */
  private readonly pitchSine: number;

  constructor() {
    const yaw = CAMERA_YAW_DEGREES * DEG;
    const pitch = CAMERA_PITCH_DEGREES * DEG;
    this.pitchSine = Math.sin(pitch);

    const offset = cameraOffset(yaw, pitch, CAMERA_DISTANCE);
    this.offset = new Vector3(offset.x, offset.y, offset.z);

    // The camera sits at +offset and looks back at the focus, so "into the
    // screen" is the negated horizontal part of that offset. Solved by the
    // shared `screenBasis` rather than inline, so the park, the dodgems rink
    // and the water-fight garden cannot drift into three different ideas of
    // which way "up on the stick" points — see `core/screenBasis.ts`, which
    // is also where the CONTROL RULE is written down.
    const basis = screenBasis(yaw);
    this.forwardVector = new Vector3(basis.upX, 0, basis.upZ);
    this.rightVector = new Vector3(basis.rightX, 0, basis.rightZ);

    // **The park camera is a perspective one, always.** Jim, 11 September
    // 2026: *"ALL cameras EVERYWHERE perspective."*
    //
    // The same place, the same pitch and the same yaw as the orthographic rig
    // it replaces — ARCHITECTURE.md fixes the angle and this does not touch
    // it. Only the projection changed.
    //
    // Why: an orthographic projection has no convergence, so a horizon is
    // drawn at its true distance rather than compressed to a line. The ground
    // sphere (#511) does have a horizon — at 870 m for a bus-safe radius — and
    // ortho simply cannot show it, because the frame is ~29 m tall and the
    // ground clips at 270 m. Perspective is the projection in which distance
    // compresses, so a horizon lands in frame at all.
    //
    // **This was a `?projection=` flag until 11 September 2026, and the flag
    // defaulting by ROUTE is what nearly shipped a shot nobody had seen.**
    // `onTheArrivalRoute()` was a literal pathname test: `/arrive` got
    // perspective and `/` did not. A child boots at `/`, `arrivalIsDue()`
    // fires, and nothing in `src/` ever pushes `/arrive` into the URL — so
    // every frame of the arrival that anyone shot, judged and approved was of
    // a projection **no player would ever get**. The pitch, the stand-back and
    // the framing of the approved shot were all read off those frames. One
    // projection, chosen once, is the only version of this that cannot drift.
    //
    // `far` is deliberately far past the old ortho rig's `CAMERA_DISTANCE * 3`:
    // the whole question is what is visible a long way off.
    this.camera = new PerspectiveCamera(50, 1, 0.1, 6000);
    this.camera.position.copy(this.offset);
    this.applyFrustum();
  }

  /** Unit vector pointing "up the screen" along the ground. */
  get forward(): Readonly<Vector3> {
    return this.forwardVector;
  }

  /** Unit vector pointing "right on the screen" along the ground. */
  get right(): Readonly<Vector3> {
    return this.rightVector;
  }

  /** Current zoom, 1 = default framing. Larger = closer. */
  get zoom(): number {
    return this.zoomValue;
  }

  /**
   * The ground point the camera is orbiting — usually right on top of the
   * player. **Not** the camera's own position: the rig sits a fixed
   * `CAMERA_DISTANCE` back at every zoom level, so a straight-line distance to
   * *that* would be roughly constant no matter what is actually on screen.
   * Anything checking "is this far from what the camera is looking at" — a
   * name label deciding whether to hide, say — wants distance to this point
   * instead.
   */
  get focusPoint(): Readonly<Vector3> {
    // `viewFocus`, not `focus`: this answers "what is the camera looking at",
    // and while the view is dragged out to look around the park (#419) that is
    // the follow point *plus* the drag. A name label deciding whether it is
    // near enough to show should hide when it leaves the screen, wherever the
    // screen currently is.
    return this.viewFocus;
  }

  /**
   * Half the frame's height **at the focus**, in world metres. Multiply a
   * screen-space offset measured in half-heights by this to get world metres,
   * or divide the other way — which is what the sky does with
   * {@link skyAnchor}.
   */
  get viewHalfHeight(): number {
    return this.focusHalfHeight;
  }

  /** Half the frame's width at the focus, in world metres. */
  get viewHalfWidth(): number {
    return this.focusHalfWidth;
  }
  /**
   * **Half the frame in world metres, at the focus** — the one place that
   * answers it.
   *
   * A perspective frame widens with distance, so "the frame in metres" has no
   * single answer; it is only meaningful at a stated depth, and the depth every
   * caller means is the one the rig is focused on, where the player is. The
   * orthographic rig this replaced did have one answer — its box was the frame
   * everywhere — which is why callers were written as though one existed.
   *
   * **So HUD placement is approximate rather than wrong-but-silent, and that
   * is stated here rather than hidden.** Callers that clamp a speech bubble or
   * a name pill to the frame get the right box at the focus, and a slightly
   * generous or slightly tight one nearer and further. Nobody has reported it;
   * it is written down so that whoever eventually does is met with a known
   * consequence rather than a mystery.
   */
  private get focusHalfHeight(): number {
    return Math.tan(((this.camera.fov / 2) * Math.PI) / 180) * this.eyeToFocusDistance;
  }

  private get focusHalfWidth(): number {
    return this.focusHalfHeight * this.aspect;
  }


  /**
   * "Right on screen" as three.js itself resolved it, straight off the camera's
   * world matrix — the ground truth `core/screenBasis.ts`'s analytic
   * `screenBasis3D` is checked against. Live for the current frame; do not hold
   * a reference across one.
   */
  get screenRightAxis(): Readonly<Vector3> {
    return this.screenRight;
  }

  /** "Up on screen" as three.js resolved it — see {@link screenRightAxis}. */
  get screenUpAxis(): Readonly<Vector3> {
    return this.screenUp;
  }

  /**
   * Where the world origin currently sits on screen, in **world metres along
   * the screen's own right and up axes**.
   *
   * In other words: how far the whole park has slid across the frame. It is
   * `(0,0)` when the camera is looking at the origin and grows as the player
   * walks away from it, and it is the only handle the sky has on where the
   * player is standing — see `world/Sky.setParallax`.
   *
   * Read straight off the camera's world matrix rather than by projecting a
   * point, because projection would divide the answer back out by the frustum
   * size and the sky wants the metres, not the fraction.
   */
  get skyAnchor(): Readonly<Vector2> {
    return this.anchor;
  }

  /**
   * World units spanned by one CSS pixel of the canvas, at the current zoom.
   * Multiply a desired on-screen size (in CSS px) by this to get the world
   * scale that reads as that size regardless of zoom — see `ui/NameLabel.ts`.
   */
  get worldUnitsPerPixel(): number {
    return (this.focusHalfHeight * 2) / this.viewportHeight;
  }

  /** Snaps the camera straight to a position, skipping the follow smoothing. */
  snapTo(position: Vector3): void {
    this.focus.copy(position);
    this.desiredFocus.copy(position);
    // The altitude is state, so a snap has to place it too — otherwise the
    // first frame after a door or a ride damps from whatever the last space
    // left behind, which is exactly the lag a snap exists to skip.
    this.focusAltitude = isOutdoors(position.x, position.z)
      ? altitudeAt(position.x, position.y, position.z)
      : 0;
    // A snap is a change of *place* — through a door, out of a ride, in from
    // the title screen — and every one of them happens behind a closed iris.
    // Carrying a look-around offset across it would open that iris on a view
    // shoved sideways from wherever she has just arrived, which in the castle
    // is precisely the empty sky this feature must never show.
    this.cancelLook();
    this.applyTransform();
  }

  /**
   * {@link snapTo} for the follow: puts the focus where the follow comes to
   * rest on her standing still ({@link followAim}, the follow's own answer),
   * not at her feet — so a door or a `/spawn` opens on the settled shot.
   *
   * `snapTo(her feet)` opened 1.25 m low and the follow then rose to her chest
   * over half a second, and anything done in that half-second rode the rise: a
   * look-around drag held against the band crept from 13.14 m to 12.43 m while
   * it was meant to be holding still (PR #793 review). `snapTo` itself still
   * takes a focus point as given, which is what its other callers — a door
   * shot, an exhibit's pose — hand it.
   */
  snapToPlayer(feet: Readonly<Vector3>): void {
    this.followAim(feet, null, 0, SCRATCH_SNAP_UP, SCRATCH_SNAP_FOCUS);
    this.snapTo(SCRATCH_SNAP_FOCUS);
  }

  /**
   * **Where the follow aims for her, standing at `feet`** — the one owner of
   * that question, asked by {@link update} every frame and by
   * {@link snapToPlayer} on a door. Writes the aim into `out`, her own up into
   * `up` and the lift's sideways part into `liftX`/`liftZ`; returns the
   * altitude it aims at. `velocity` adds the look-ahead; `null` is her
   * standing still, which is where the follow comes to rest.
   *
   * It used to be two answers. `snapToPlayer` aimed `cameraFocusLift` up her
   * body; this sends that lift through `altitudeAt`/`yAtAltitude`, which agree
   * with it outdoors and not indoors — the interiors sit far out from the
   * sphere's axis, where 1.25 m of lift lands 4.9 to 5.1 m above her feet. So
   * every door into a building opened at her chest and then rose 3.6 to 3.8 m
   * over a second, her feet sliding from 0.57 to 0.75 down the screen (PR #793
   * re-review, measured on the preview at all four doors). The rooms' framing
   * itself is left exactly as it was; only the door now opens on it.
   */
  private followAim(feet: Readonly<Vector3>, velocity: Readonly<Vector3> | null, dt: number, up: Vector3, out: Vector3): number {
    // High up it aims a little under her: the park below is what there is to see.
    const lift = cameraFocusLift(this.zoomValue) - (this.flown * FLIGHT_UP_THE_FRAME * 2 * this.halfHeightAtFocus()) / Math.cos(FLIGHT_PITCH_DEGREES * DEG);
    // **Up her own body, not up the world's `y` (#790).** The lift used to be
    // an altitude in the *column* above her feet, which out on the sphere is
    // not the line her body stands along: the ground leans a degree for every
    // seven metres from the middle, so 80 m out the aim sat 0.27 m off her
    // chest, out towards the boundary — 0.17 m of screen, and at the closest
    // zoom 6% of the frame, pushing her down whenever she was on the far
    // side. Indoors `upFor` is plain `+Y` and this is the old line exactly.
    upFor(feet.x, feet.y, feet.z, up);
    this.liftX = up.x * lift;
    this.liftZ = up.z * lift;
    out.copy(feet);
    if (velocity) out.addScaledVector(velocity, cameraLead(Math.hypot(velocity.x, velocity.z), dt, this.zoomValue));
    out.x += this.liftX;
    out.z += this.liftZ;
    // Aim a little above the player's feet so they sit slightly low on screen,
    // leaving room to see what you are walking towards.
    //
    // **Taken at her own feet, not at the look-ahead point.** The look-ahead
    // slides the focus a metre or two along the ground, and out at the park's
    // edge a metre along the ground is more than a metre of world `y` — so
    // reading the altitude at the shifted column would fold the cap's slope
    // into the chest lift. Her position is where "how high is she standing"
    // has an answer; the look-ahead is about `x` and `z` and nothing else.
    const altitude = altitudeAt(feet.x, feet.y, feet.z) + lift;
    out.y = yAtAltitude(out.x, out.z, altitude);
    return altitude;
  }

  /**
   * `times`: how many times what its shape alone would show this frame shows
   * (`frustumBase`). 1 but for a picture laid over more of the screen than
   * its child has (two players' angled split, `game/views/AngledSplit.ts`).
   */
  resize(width: number, height: number, times = 1): void {
    this.frameTimes = times;
    this.aspect = width / Math.max(1, height);
    this.viewportHeight = Math.max(1, height);
    this.viewportWidth = Math.max(1, width);
    this.applyFrustum();
  }

  /**
   * Asks for a zoom outright, rather than nudging from wherever it is.
   *
   * For a cutscene that has to frame something the ordinary follow-cam was
   * never sized for — the cat bus's arrival, whose subject is eighteen metres
   * long against a default framing built around a two-metre child. Damped by
   * {@link update} exactly like a pinch, so it eases rather than snapping.
   *
   * Safe to call every frame — but a caller that actually *owns* this value
   * for a while, the way the cat-bus arrival does, should call it only when
   * its own target changes, not on every tick: this is a plain assignment,
   * so calling it every frame for as long as some condition holds fights
   * `nudgeZoom` for that entire span, silently discarding every wheel notch,
   * pinch or +/- press a player makes in the meantime (#329) — the same trap
   * CLAUDE.md's `/view` note describes for `DayNight`'s own paused flag,
   * just one call removed. Re-asserting unconditionally is only safe once
   * nobody else may legitimately be nudging this same target.
   */
  setZoomTarget(zoom: number): void {
    this.zoomTarget = clamp(zoom, this.zoomMin, CAMERA_ZOOM_MAX);
  }

  /**
   * **The same zoom, but already arrived** — {@link snapShotOverride}'s
   * missing other half, for the first frame of a shot that must *open* at its
   * framing rather than travel to it.
   *
   * `snapShotOverride`'s own note says the zoom is deliberately not part of
   * it and that "a caller that wants the framing to open closed as well says
   * so itself". The cat-bus arrival is exactly such a caller and it did not
   * say so: it snapped the pose and only ever wrote the zoom *target*, which
   * damps at a 0.12 s half-life. Measured in the page, the arrival's realised
   * frame opened at **14.958 m** and reached its declared 3.59 m only by
   * t=0.81 — a 4.2x dolly-in over the first four fifths of a second, in a
   * shot whose own check has a clause titled "it opens at its framing, and
   * never tightens".
   *
   * That clause could not see it, because it asserted on the *declared*
   * `shot.zoom` and the dolly lived entirely in the gap between what the shot
   * asked for and what the camera did — CLAUDE.md's "a check that passes
   * without checking anything", on the exact sentence it was written for.
   *
   * Like `snapShotOverride`, this is for the moment a shot takes the camera
   * and nothing else: calling it every frame would not be a zoom at all.
   */
  snapZoomTarget(zoom: number): void {
    this.setZoomTarget(zoom);
    this.zoomValue = this.zoomTarget;
    this.applyFrustum();
  }

  /** The screen it draws on, CSS pixels. */
  get viewport(): { readonly width: number; readonly height: number } {
    return { width: this.viewportWidth, height: this.viewportHeight };
  }

  /** {@link setZoomTarget} for a composed shot, as {@link snapShotZoom} is {@link snapZoomTarget}: travelled to. */
  setShotZoomTarget(zoom: number): void {
    this.zoomTarget = clamp(zoom, this.zoomMin, CAMERA_TINY_SHOT_ZOOM_MAX);
  }

  /**
   * {@link snapZoomTarget} for a composed shot, which may frame tighter than
   * the pinch can (`CAMERA_TINY_SHOT_ZOOM_MAX`; each shot's solver holds it to its own ceiling): the zoom already arrived, this
   * frame. A shot that asks for no more than `CAMERA_ZOOM_MAX` gets exactly
   * what {@link snapZoomTarget} would give it.
   */
  snapShotZoom(zoom: number): void {
    this.zoomTarget = clamp(zoom, this.zoomMin, CAMERA_TINY_SHOT_ZOOM_MAX);
    this.zoomValue = this.zoomTarget;
    this.applyFrustum();
  }

  nudgeZoom(delta: number): void {
    this.zoomTarget = clamp(this.zoomTarget + delta, this.zoomMin, Math.min(CAMERA_ZOOM_MAX, this.closestFramingZoom()));
  }

  /**
   * Zooms by a natural-log amount: `InputSystem.zoomStep`, a zoom button held.
   * Not while a shot holds its own framing, which it would only fight.
   */
  zoomBy(amount: number): void {
    if (amount === 0 || this.focusOverrideActive) return;
    this.nudgeZoom(this.zoomTarget * (Math.exp(amount) - 1));
  }

  /**
   * **The closest a player may pinch in and still have all of her inside
   * {@link CAMERA_FOLLOW_BAND}** (#790): the zoom at which her height, hat and
   * all, fills the band's height — `CAMERA_ZOOM_MAX` wherever that is nearer.
   *
   * Without it the closest zoom on a wide screen made a hatted child 86% of
   * the frame tall, against a band 68% tall, and the follow then had no room to
   * keep her feet off the bottom: the live site, pinched right in and walking
   * towards the camera, cut her off at the shoes and at the hat at once. Only
   * the player's own zoom is capped by this — every nudge (`nudgeZoom` — pinch,
   * wheel, `+`), and every frame the zoom is hers ({@link capPlayerZoom}); a
   * composed shot that asks for a zoom (`setZoomTarget`) frames its own
   * subject and is not hers to cap.
   *
   * A body standing up the local vertical is `cos(pitch)` of its height on
   * screen; the band is `feet − head` of a frame `2·base/zoom` tall. 5% is left
   * for the walking lag.
   */
  private closestFramingZoom(): number {
    const band = CAMERA_FOLLOW_BAND;
    const onScreen = this.subjectHeight * Math.cos(CAMERA_PITCH_DEGREES * DEG);
    return (2 * this.frustumBase() * (band.feet - band.head) * 0.95) / Math.max(onScreen, 1e-3);
  }

  /**
   * **The cap is a rule about the frame she is in, so it is asked every frame,
   * not only when she pinches** (#790). `closestFramingZoom` depends on the
   * screen's shape and on her height, hat and all, and either can change under
   * a zoom she pinched long ago: measured against the real camera (PR #793
   * review), an iPhone pinched to 5.50 upright and then turned on its side —
   * where the cap is 4.13 — put her feet at 0.893 of the screen and her hat at
   * 0.027, and so did a tall hat put on at 5.50 on a desktop. Lowering the
   * *target* lets the ordinary zoom damp ease her back into the band over a
   * few tenths of a second, the same move as a pinch outwards.
   *
   * Only while the zoom is hers: a composed shot — a focus claim (the keychain
   * rack, the book glance) or a pose (the arrival, an exhibit) — frames its own
   * subject at its own zoom, and gives hers back when it lets go, where this
   * then holds it to the cap as usual.
   */
  private capPlayerZoom(): void {
    if (this.focusOverrideActive || this.poseTarget.lengthSq() > 0) return;
    const closest = Math.max(this.zoomMin, Math.min(CAMERA_ZOOM_MAX, this.closestFramingZoom()));
    if (this.zoomTarget > closest) this.zoomTarget = closest;
  }

  /** What {@link zoom} is damping towards — read this, not `zoom` itself, to
   *  save a caller's own zoom before overriding it (`Game.tick`'s keychain-shop
   *  wiring does exactly this), since `zoom` may still be mid-transition. */
  get targetZoom(): number {
    return this.zoomTarget;
  }

  /**
   * Overrides what the camera orbits with a fixed world point, in place of
   * the ordinary player-follow target — for a moment like the keychain rack's
   * zoomed-in picker (#331), where the thing to frame is a fixed spot in the
   * world rather than the player. Damped by {@link update} exactly like the
   * ordinary follow, so entering and leaving eases rather than snaps.
   *
   * **Re-assert every frame while it should hold**, exactly as {@link
   * setZoomTarget} already asks its own callers to: `Game.tick()` re-derives
   * the whole world's state every frame and would otherwise silently
   * overwrite this the moment something stopped calling it (CLAUDE.md's
   * `/view` note is this same trap, biting someone else first).
   */
  setFocusOverride(point: Readonly<Vector3>): void {
    this.focusOverrideValue.copy(point);
    this.focusOverrideActive = true;
  }

  /** Hands the follow back to the ordinary player target. */
  clearFocusOverride(): void {
    this.focusOverrideActive = false;
  }

  /** Whether something other than the follow says what the camera orbits this frame ({@link setFocusOverride}): a shot has it. */
  get claimed(): boolean {
    return this.focusOverrideActive;
  }

  /**
   * Where the follow would come to rest on somebody standing still at `feet`, into `out`: {@link followAim}'s answer, for
   * whoever must put the camera there by a way of its own (two players' one picture, `game/views/Together.ts`).
   */
  aimFor(feet: Readonly<Vector3>, out: Vector3): Vector3 {
    this.followAim(feet, null, 0, SCRATCH_SNAP_UP, out);
    return out;
  }

  /**
   * **Puts the camera somewhere else entirely** — a different compass angle and
   * a different tilt from the rig's own {@link CAMERA_YAW_DEGREES} /
   * {@link CAMERA_PITCH_DEGREES}, at the same {@link CAMERA_DISTANCE}.
   *
   * The yaw is the half that matters and the half that was missing. This
   * method used to take a pitch alone, and the cat bus arrival built on it
   * changed only the tilt — so the shot looked at the bus from the park's one
   * eternal compass angle, a few degrees flatter, and Jim's verdict on
   * watching it was *"why doesn't the camera follow into the park like asked
   * for?"* and *"this is nothing like what I asked for."* He was right, and for
   * a reason that was true of the rig at the time: **it was orthographic, so
   * the eye's distance along the view axis changed nothing you could see, and
   * yaw, pitch and the focus point were the entire vocabulary of "the camera
   * moved."** A shot that held the yaw fixed had, visually, not moved at all.
   *
   * **Under perspective the stand-back is a framing control as well**, so the
   * vocabulary is wider now — but the fix that sentence bought (this method
   * taking a yaw at all, rather than a pitch alone) is exactly as necessary.
   *
   * Stored as the **difference** from the normal pose, so
   * {@link clearPoseOverride} needs no memory of what the normal pose was and
   * cannot restore a stale copy of it, and so a shot that eases its own angles
   * back to the rig's lands on `(0, 0, 0)` exactly rather than near it.
   *
   * **`distance` is a framing control AND an occlusion control**, and the
   * second half is the one that catches people out. Under the perspective lens
   * `applyFrustum` solves, pulling the eye in genuinely makes the subject
   * bigger. It *also* changes what is in the way: only geometry between the eye
   * and the subject can cover it, so a shot standing 20 m back sees past the
   * whole park while one at the rig's 90 m can have a coaster, a hotel tower or
   * a castle turret drawn across it. That is not hypothetical — it is what the
   * first three attempts at the arrival's door shot looked like, on three
   * different bearings, on the same seed, and it is why the arrival brings its
   * bearing home *before* it draws the eye back. Defaults to
   * {@link CAMERA_DISTANCE}, the rig's own.
   *
   * **Safe and expected to call every frame with a moving value.** Unlike
   * {@link setZoomTarget} nothing else in the game competes for this, so there
   * is no #329 here to walk into: a caller driving a camera *path* writes a
   * different pose every frame, and that is the point.
   */
  setShotOverride(yawDegrees: number, pitchDegrees: number, distance = CAMERA_DISTANCE): void {
    const eye = cameraOffset(yawDegrees * DEG, pitchDegrees * DEG, distance);
    this.poseTarget.set(eye.x - this.offset.x, eye.y - this.offset.y, eye.z - this.offset.z);
  }

  /**
   * **The same override, but already arrived** — for the first frame of a shot
   * that is supposed to *open* on its pose rather than travel to it.
   *
   * Jim, 6 September 2026, on the cat bus arrival: *"arrival camera — it
   * should START facing the bus, not transition down to there."*
   * {@link setShotOverride} alone cannot do that. It writes the *target*, and
   * `poseOffset` damps towards a target at {@link CAMERA_POSE_HALF_LIFE} — so
   * a shot whose first frame asks for the door pose still spends about half a
   * second flying there from the rig's 90 m. Measured on the real rig at
   * 60 fps: the opening frames moved the eye 8.14 m, 7.39 m, 6.71 m, decaying
   * exponentially. That swoop *is* the transition he ruled against, and it
   * survived the fix to `arrivalShot` because that fix corrected where the
   * camera was being *told* to be, not where it was.
   *
   * So this is for the moment a shot takes the camera, and nothing else. Use
   * {@link setShotOverride} on every frame after: a shot that snapped every
   * frame would not be a camera move at all, it would be a slideshow.
   *
   * The zoom is deliberately **not** part of this. It is a separate field with
   * a separate owner (`nudgeZoom` writes it too — #329), and a caller that
   * wants the framing to open closed as well says so itself.
   */
  snapShotOverride(yawDegrees: number, pitchDegrees: number, distance = CAMERA_DISTANCE): void {
    this.setShotOverride(yawDegrees, pitchDegrees, distance);
    this.poseOffset.copy(this.poseTarget);
    // The snap moves the eye, so the lens it was solved for is now the wrong
    // one — and this runs on the frame the shot opens, which is the one frame
    // a stale lens is most visible on.
    this.applyFrustum();
    this.applyTransform();
  }

  /** Rises back to the ordinary pseudo-isometric pose. */
  clearPoseOverride(): void {
    this.poseTarget.set(0, 0, 0);
  }

  /**
   * How far the camera still is from its normal pose, in metres — 0 once the
   * rise has actually landed.
   *
   * Read by `scripts/check-arrival-camera.mts` to prove the hand-over into
   * ordinary play ends on the rig's own pose exactly, rather than near it.
   * Nothing in the game needs it.
   */
  get poseDistance(): number {
    return this.poseOffset.length();
  }

  /**
   * **How far the eye actually is from the point it is looking at, this
   * frame** — the rig's own offset plus whatever a shot override has added.
   *
   * Not {@link CAMERA_DISTANCE}. That constant is where the eye sits when
   * *nothing* is overriding the pose, and treating it as "the distance" is
   * only right while that holds. `setShotOverride` exists precisely to break
   * it: the arrival's door beat stands 6.5 m off the bus and the travel beat
   * draws back from there to the rig's 90 m.
   *
   * **Why this matters only now.** Under an orthographic projection the
   * stand-back is inert for framing — sliding an ortho eye along its own view
   * axis changes nothing on screen — so nothing downstream cared what the real
   * distance was. Under perspective the stand-back *is* the framing, so a FOV
   * derived against 90 m while the eye is 6.6 m away frames about half a metre
   * of world and a child stands three times the height of the frame. Same
   * disease as this branch's other two: a quantity taken against a convenient
   * origin rather than against the thing being drawn.
   */
  private get eyeToFocusDistance(): number {
    return SCRATCH_EYE_DISTANCE.copy(this.offset).add(this.flightOffset).add(this.poseOffset).length();
  }

  // -------------------------------------------------- drag to look around

  /**
   * How far the view is currently dragged from her, in metres. Read by the
   * check in `scripts/check-look-around.mts`; nothing in the game needs it.
   */
  get lookDistance(): number {
    return this.lookOffset.length();
  }

  /** Seconds since the last drag — how close the return is. */
  get lookIdle(): number {
    return this.lookIdleSeconds;
  }

  /**
   * The leash for the look-around: she may look anywhere she could *walk*, and
   * no further. Pass `playBoundsAt` where she stands, re-asserted every frame.
   *
   * **This is the whole answer to the castle's void.** The floors are disjoint
   * spaces hundreds of metres apart and per-space visibility means a camera
   * that wanders off the floor she is on renders empty sky — so panning indoors
   * had to be bounded by *something*. Rather than invent a second idea of
   * "where the inside is" (a hand-typed rectangle around the floor plate, which
   * would then be a copied number silently left behind the day the plate
   * changes size — this repo's most common bug), it asks the one owner of each
   * space's edge, `world/spaceBounds.ts`'s `playBoundsAt` — the garden, each
   * castle floor and each hotel room answer in turn — so this is per-space for
   * free and correct in rooms nobody had this feature in mind for.
   *
   * Panning is deliberately **not** switched off indoors. A gesture that works
   * in the park and silently does nothing in the great hall is a gesture a
   * six-year-old decides is broken; one that pans until it reaches the wall and
   * stops is one she understands immediately.
   */
  setLookBounds(bounds: ParkBoundary | null): void {
    this.lookBounds = bounds;
  }

  /**
   * Drags the view by a finger/mouse movement measured in **CSS pixels**, with
   * `y` growing downward exactly as `PointerEvent.clientY` does.
   *
   * Pixels rather than metres because the px-to-metres mapping needs the zoom
   * and the rig's pitch, both of which live here — the input layer must not
   * grow its own copy of either. Resets the idle timer, so the three-second
   * return only starts counting once the finger stops.
   *
   * The sign is direct manipulation, the same as the park map's `pannedBy`:
   * the park goes where the finger goes, so the *camera* moves the opposite
   * way. Drag downward and the view travels up the screen, revealing what was
   * above.
   */
  lookByPixels(dxPixels: number, dyPixels: number): void {
    this.lookIdleSeconds = 0;
    const metresPerPixel = this.worldUnitsPerPixel;
    this.lookOffset
      .addScaledVector(this.rightVector, -dxPixels * metresPerPixel)
      // Divided by the pitch's sine so the ground keeps up with the finger —
      // see `pitchSine`.
      .addScaledVector(this.forwardVector, (dyPixels * metresPerPixel) / this.pitchSine);
    this.clampLookOffset();
    // The third leash — all of her in shot (#790) — is a question about the
    // frame, so it is asked of the frame this drag makes, not the last one.
    if (this.subjectKnown && !this.focusOverrideActive) {
      this.applyTransform();
      this.holdFraming(false);
    }
  }

  /**
   * Puts the view back on her **at once**, with no easing at all.
   *
   * For the moment a ride takes the camera. The gentle return is for a child
   * who has stopped dragging and is still standing in the park; a ride is a
   * different thing entirely — its camera owns the frame from that frame on, so
   * an eased return would be a second camera motion running *underneath* a
   * camera nobody can see, and still mid-flight whenever the ride handed back.
   * Zeroed outright behind the ride's own view, the park rig is already
   * pointing squarely at her the first frame it is drawn again: nothing to
   * fight, and nothing to see.
   */
  cancelLook(): void {
    this.lookOffset.set(0, 0, 0);
    this.lookIdleSeconds = 0;
  }

  /**
   * Holds the offset inside both leashes: {@link CAMERA_LOOK_MAX_DISTANCE} from
   * her, and inside {@link setLookBounds}'s boundary.
   *
   * The boundary clamp is a bisection rather than a projection because a
   * `ParkBoundary` answers *how far* to its edge, not *which way* — the park's
   * is a spline, not a circle, and asking it for a normal would mean either
   * differencing the SDF (noisy near the spline's own knots) or teaching every
   * boundary shape a second method for one caller. Shortening the offset along
   * the ray she is already looking down is exact for the only question asked,
   * needs nothing new from `boundary.ts`, and terminates in a fixed twelve
   * steps — about 4 mm of precision on an 18 m leash, well under a pixel.
   *
   * The player herself is always inside her own play bounds, so zero length is
   * always a valid answer and the bisection can never fail to find one.
   */
  private clampLookOffset(): void {
    const requested = this.lookOffset.length();
    if (requested <= 0) return;
    if (requested > CAMERA_LOOK_MAX_DISTANCE) {
      this.lookOffset.multiplyScalar(CAMERA_LOOK_MAX_DISTANCE / requested);
    }
    const bounds = this.lookBounds;
    if (!bounds) return;

    const length = this.lookOffset.length();
    const x = this.desiredFocus.x;
    const z = this.desiredFocus.z;
    const dirX = this.lookOffset.x / length;
    const dirZ = this.lookOffset.z / length;
    if (bounds.contains(x + dirX * length, z + dirZ * length)) return;

    let good = 0;
    let bad = length;
    for (let step = 0; step < 12; step += 1) {
      const middle = (good + bad) / 2;
      if (bounds.contains(x + dirX * middle, z + dirZ * middle)) good = middle;
      else bad = middle;
    }
    this.lookOffset.multiplyScalar(good / length);
  }

  /**
   * The third leash, and the one about *her* rather than the park: however far
   * the view is dragged, all of her stays in shot — {@link CAMERA_LOOK_BAND}.
   * Applied after the other two, on the frame's own axes ({@link
   * holdFraming}), from {@link lookByPixels} and from every {@link update} —
   * so it holds while the finger is down, while she walks with the view out,
   * and all through the return. It only ever moves the view back towards her.
   * Returns whether it moved the view.
   */
  private clampLookToBand(): boolean {
    if (!this.subjectKnown || this.lookOffset.lengthSq() === 0) return false;
    const view = SCRATCH_LOOK_VIEW.copy(this.focus).add(this.lookOffset);
    if (!this.holdInBand(view, CAMERA_LOOK_BAND)) return false;
    this.lookOffset.x = view.x - this.focus.x;
    this.lookOffset.z = view.z - this.focus.z;
    return true;
  }

  /**
   * **Keeps her inside `band` on screen, by moving `view` — the point the
   * camera would orbit — along the ground and nothing else.** Returns whether
   * it had to move it. The one owner of "is she where she should be on the
   * screen", for the follow ({@link CAMERA_FOLLOW_BAND}) and the look-around
   * ({@link CAMERA_LOOK_BAND}) alike (#790).
   *
   * Measured against the live frame — the screen axes {@link applyTransform}
   * read off the camera's own matrix last frame, the eye's real distance and
   * the half-extents at the focus — so it is right on every viewport and at
   * every zoom with nothing to keep in step.
   *
   * **Through the lens, not flat.** A point the look-around has put 13 m down
   * a portrait phone's screen is also 10 m nearer the eye than the focus, and
   * so 13% bigger on screen than a flat sum says: the first version of this
   * measured flat, believed she stopped at 0.90 of the screen, and she stopped
   * at 0.947. So each point is projected (`depth / its own depth`), and because
   * moving the view changes those depths too, the move is solved in a few
   * passes rather than one — each pass re-projects and corrects what is left,
   * and three take the error under a millimetre.
   *
   * **Why along the ground.** Outdoors the focus's `y` is derived from its
   * altitude and its column, so a move up the screen's own axis would be undone
   * next frame by the altitude and the shot would twitch. Moving the column
   * instead — along the rig's `forward` and `right`, the same move a walk
   * makes — lets `y` follow it.
   *
   * **Both screen axes at once, not one ground axis each.** A metre along
   * `forward` moves her `forward·screenUp` up the screen *and*
   * `forward·screenRight` across it, and likewise `right`; the move is the 2x2
   * solve of the two, from the live axes. On the rig's own yaw the cross terms
   * are nearly zero and this is the old one-axis-each sum. Under a shot that
   * turns the camera — the arrival's walking-in beat swings the yaw home from
   * up to 145 degrees off — they are not: solving each axis alone leaked
   * `tan(yaw offset)` of every move into the other, which converged with
   * metre-a-frame jumps at 60 degrees and **diverged at 85**, the focus thrown
   * to 1e89 m in a node harness (PR #793 review). The 2x2's determinant is
   * `sin(pitch)` of the screen at any yaw, so it cannot.
   *
   * When she is taller than the band (she never is: at the closest zoom she is
   * 61% of a wide frame and the follow band is 68%), both edges are honoured
   * halfway rather than one at the other's expense.
   *
   * Fails open — moves nothing — before the camera has ever been aimed, when the
   * screen axes are still zero.
   */
  private holdInBand(view: Vector3, band: FramingBand): boolean {
    // A metre along `forward` moves a point at the focus `upAlongForward` up
    // the screen and `rightAlongForward` across it; likewise along `right`.
    const upAlongForward = this.forwardVector.dot(this.screenUp);
    const rightAlongForward = this.forwardVector.dot(this.screenRight);
    const upAlongRight = this.rightVector.dot(this.screenUp);
    const rightAlongRight = this.rightVector.dot(this.screenRight);
    const determinant = upAlongForward * rightAlongRight - upAlongRight * rightAlongForward;
    if (Math.abs(determinant) < 1e-3) return false;
    const halfHeight = this.focusHalfHeight;
    const halfWidth = this.focusHalfWidth;
    // Screen-up metres from the middle of the frame: `feet` of the way down is
    // `halfHeight·(1 − 2·feet)`, negative below the middle.
    const lowest = halfHeight * (1 - 2 * band.feet);
    const highest = halfHeight * (1 - 2 * band.head);
    const side = halfWidth * band.side;

    let moved = false;
    for (let pass = 0; pass < BAND_PASSES; pass += 1) {
      const feet = this.throughLens(this.subjectFeet, view, SCRATCH_FEET_ON_SCREEN);
      const head = this.throughLens(this.subjectHead, view, SCRATCH_HEAD_ON_SCREEN);
      // How far she must move up the screen, and across it: the least move
      // that puts both her feet and her head inside the band.
      const raise = settleBetween(lowest - feet.y, highest - head.y);
      const shift = settleBetween(-side - Math.min(feet.x, head.x), side - Math.max(feet.x, head.x));
      if (Math.abs(raise) < BAND_SETTLED && Math.abs(shift) < BAND_SETTLED) break;
      // A metre of ground moves a point at the focus by the matrix above, and
      // `scale` times that where she is. Raising her on screen is moving the
      // view down it, so the view moves by minus the solve of (raise, shift).
      const scale = ((feet.z + head.z) / 2) * determinant;
      view.addScaledVector(this.forwardVector, (shift * upAlongRight - raise * rightAlongRight) / scale);
      view.addScaledVector(this.rightVector, (raise * rightAlongForward - shift * upAlongForward) / scale);
      moved = true;
    }
    return moved;
  }

  /**
   * Where `point` lands on screen with the camera orbiting `view`, as screen
   * metres at the focus (`x` right, `y` up, the units of the half-extents),
   * with `z` the lens's magnification there — its depth against the focus's.
   * The rig translates with its focus, so this needs the live axes and the
   * eye's distance and nothing else.
   */
  private throughLens(point: Readonly<Vector3>, view: Readonly<Vector3>, out: Vector3): Vector3 {
    const relative = SCRATCH_BAND.copy(point).sub(view);
    const reach = this.eyeToFocusDistance;
    const scale = reach / Math.max(1e-3, reach + relative.dot(this.screenAhead));
    return out.set(relative.dot(this.screenRight) * scale, relative.dot(this.screenUp) * scale, scale);
  }

  /**
   * Follows `target`, leaning slightly in the direction of travel so the player
   * can see a touch further ahead when they run.
   */
  /**
   * `path`, when given, is the frame's stride path (`Player.framePath`): a
   * tapped dash cuts a slow frame into strides that can turn a corner, and the
   * follow is then run stride by stride along it rather than once at the
   * frame's end — so a 7 m frame with a corner in it does not fling the
   * framing (#745). Ignored unless it is this frame's path, ending at `target`.
   */
  update(context: FrameContext, target: Vector3, velocity: Vector3, path?: FramePath, height = KID_HEIGHT, flightHeight = 0): void {
    const { dt } = context;

    if (!this.focusOverrideActive) this.subjectHeight = height;
    this.capPlayerZoom();
    this.widenForFlight(flightHeight, dt);

    const previousZoom = this.zoomValue;
    this.zoomValue = damp(this.zoomValue, this.zoomTarget, 0.12, dt);
    if (Math.abs(this.zoomValue - previousZoom) > 1e-4) this.applyFrustum();
    // **The lens follows the eye.** `applyFrustum` derives `fov` from
    // {@link eyeToFocusDistance}, so the lens depends on *two* things that
    // move — the zoom and the stand-back — while only the zoom re-ran it. Any
    // shot that dollies without touching zoom therefore kept a fov solved for
    // wherever the camera used to be: measured on the cat-bus arrival, a 12 m
    // stand-back rendered at **5.7 degrees** (the lens for 90 m) at three
    // beats and a correct **41.1 degrees** at the one beat whose zoom happened
    // to still be moving. That is two definitions of the framing kept in step
    // by hand, and the hand let go the moment a shot moved the camera.
    const reach = this.eyeToFocusDistance;
    if (Math.abs(reach - this.lastFrustumReach) > 1e-3) {
      this.lastFrustumReach = reach;
      this.applyFrustum();
    }

    // **The height the follow is chasing, as an altitude rather than a `y`.**
    //
    // Outdoors these are two different numbers now, and the difference is a
    // camera in the grass. `desiredAltitude` is how far above the ground the
    // shot wants to sit; `desiredFocus.y` is where that lands in world terms,
    // which out at the park's reach is dominated by the sphere's own fall.
    let desiredAltitude: number;
    if (this.focusOverrideActive) {
      // No look-ahead, no chest-height lift: those are about a walking
      // player, and the override's own point is already exactly where it
      // wants the camera to orbit.
      this.desiredFocus.copy(this.focusOverrideValue);
      desiredAltitude = altitudeAt(
        this.desiredFocus.x,
        this.desiredFocus.y,
        this.desiredFocus.z,
      );
    } else {
      desiredAltitude = this.followAim(target, velocity, dt, this.subjectUp, this.desiredFocus);
      this.subjectFeet.copy(target);
      this.subjectHead.copy(target).addScaledVector(this.subjectUp, height);
      this.subjectKnown = true;
    }

    const strides = path ? path.count - 1 : 0;
    if (
      path &&
      strides >= 2 &&
      !this.focusOverrideActive &&
      dt > 0 &&
      path.xz[strides * 2] === target.x &&
      path.xz[strides * 2 + 1] === target.z
    ) {
      // The follow, stride by stride: each stride's own velocity, lead and
      // share of the frame — the same damp, integrated finer.
      const step = dt / strides;
      for (let i = 1; i <= strides; i += 1) {
        const x = path.xz[i * 2] ?? target.x;
        const z = path.xz[i * 2 + 1] ?? target.z;
        const vx = (x - (path.xz[i * 2 - 2] ?? x)) / step;
        const vz = (z - (path.xz[i * 2 - 1] ?? z)) / step;
        const lead = cameraLead(Math.hypot(vx, vz), step, this.zoomValue);
        this.focus.x = damp(this.focus.x, x + vx * lead + this.liftX, CAMERA_FOLLOW_HALF_LIFE, step);
        this.focus.z = damp(this.focus.z, z + vz * lead + this.liftZ, CAMERA_FOLLOW_HALF_LIFE, step);
      }
    } else {
      this.focus.x = damp(this.focus.x, this.desiredFocus.x, CAMERA_FOLLOW_HALF_LIFE, dt);
      this.focus.z = damp(this.focus.z, this.desiredFocus.z, CAMERA_FOLLOW_HALF_LIFE, dt);
    }
    // **The height damps as an ALTITUDE outdoors, never as a `y`.**
    //
    // The half-life here is deliberately twice the other two, and the reason it
    // could be is that height above the ground changes slowly: she walks across
    // the park far faster than she climbs, so a kerb or a hummock should settle
    // out of the frame rather than jolt it.
    //
    // That was a statement about a flat park, and on a sphere it is simply
    // false of `y`. Walking 5 m towards the gate from the bus stop changes her
    // world `y` by nearly 5 m — the cap, not a climb — so a `y` damped at half
    // rate lags metres behind her, and the whole rig hangs off that lagging
    // point. Measured on `/arrive?seed=428` before this: the eye reached
    // **0.28 m below the grass** during the walk in, with the focus trailing
    // ~9 m under the player it was supposed to be following.
    //
    // Damping the altitude instead keeps the original intent exactly — the
    // quantity that settles slowly is the one that genuinely changes slowly —
    // and `yAtAltitude` puts it back in the same column, so the slow half-life
    // cannot drag the shot sideways either.
    //
    // Indoors `y` *is* the altitude, `isOutdoors` is false, and this is the line
    // it always was.
    if (isOutdoors(this.focus.x, this.focus.z)) {
      this.focusAltitude = damp(
        this.focusAltitude,
        desiredAltitude,
        // Going up with her pack she climbs faster than she walks: it keeps up with her.
        CAMERA_FOLLOW_HALF_LIFE * (2 - 1.7 * this.flown),
        dt,
      );
      this.focus.y = yAtAltitude(this.focus.x, this.focus.z, this.focusAltitude);
    } else {
      this.focus.y = damp(this.focus.y, this.desiredFocus.y, CAMERA_FOLLOW_HALF_LIFE * 2, dt);
      this.focusAltitude = 0;
    }

    this.updateLook(dt);
    this.updatePose(dt);
    this.breathSeconds += dt;
    this.applyTransform();

    // **The floor under the framing** (#790): wherever the follow and the
    // look-around have got to, she is inside their bands on the frame being
    // drawn. A composed shot (`focusOverrideActive`) frames its own subject and
    // is left alone.
    if (!this.focusOverrideActive && this.subjectKnown) this.holdFraming(true);
  }

  /**
   * **Holds her inside the bands on this frame's own axes** — the follow in
   * {@link CAMERA_FOLLOW_BAND} (when `follow`), the dragged view in
   * {@link CAMERA_LOOK_BAND} — re-aiming the camera after each correction and
   * asking again, until nothing moves. Called with the transform already
   * applied for the frame.
   *
   * **Why after the transform and in passes.** Out on the sphere the rig tilts
   * with the point it orbits, so the frame a correction lands on is not quite
   * the frame it was measured on. Measured against the frame *before* a move —
   * last frame's axes, or the axes from before a 13 m drag — the band was out
   * by up to 0.5 m of offset, which then crept in over the following frames:
   * the dragged view sliding while it was meant to be holding still for Jim's
   * three seconds, and a held follow dithering by a third of a pixel. Two
   * passes settle it to well under a millimetre; three is the ceiling.
   */
  private holdFraming(follow: boolean): void {
    for (let pass = 0; pass < 3; pass += 1) {
      let moved = false;
      if (follow && this.holdInBand(this.focus, CAMERA_FOLLOW_BAND)) {
        if (isOutdoors(this.focus.x, this.focus.z)) {
          this.focus.y = yAtAltitude(this.focus.x, this.focus.z, this.focusAltitude);
        }
        moved = true;
      }
      if (this.clampLookToBand()) moved = true;
      if (!moved) return;
      this.applyTransform();
    }
  }

  /** How long this camera has breathed for, seconds of game time — the clock {@link breath} is read on. */
  get breathTime(): number {
    return this.breathSeconds;
  }

  /**
   * Ages the look-around offset by one frame: counts the idle time, and once
   * {@link CAMERA_LOOK_RETURN_DELAY} has passed, eases the view back to her.
   *
   * Also re-clamps every frame, not only on a drag — she can keep walking while
   * the view is out, and the leash has to follow her rather than being decided
   * once when the finger lifted. Walking towards a wall with the view already
   * out over it therefore pulls the view gently back in, instead of leaving it
   * parked in the void.
   *
   * A focus override (the keychain rack's zoomed picker, the cat bus's arrival)
   * is a composed shot with its own subject, so the offset goes to zero with
   * it rather than sliding the shot off its mark.
   */
  private updateLook(dt: number): void {
    if (this.focusOverrideActive) {
      this.lookOffset.set(0, 0, 0);
      this.lookIdleSeconds = 0;
      return;
    }
    this.lookIdleSeconds += dt;
    this.clampLookOffset();
    if (this.lookIdleSeconds < CAMERA_LOOK_RETURN_DELAY) return;
    // Damping towards zero, on the same curve the follow uses — see
    // `CAMERA_LOOK_RETURN_HALF_LIFE`. The last millimetre is snapped off so
    // "is the view home?" has an answer that arrives, rather than an
    // exponential that approaches zero forever.
    const remaining = Math.pow(2, -dt / CAMERA_LOOK_RETURN_HALF_LIFE);
    this.lookOffset.multiplyScalar(remaining);
    if (this.lookOffset.lengthSq() < LOOK_HOME_EPSILON * LOOK_HOME_EPSILON) {
      this.lookOffset.set(0, 0, 0);
    }
  }

  /**
   * Eases the pose delta towards its target by one frame.
   *
   * The last millimetre is snapped off for the same reason `updateLook` snaps
   * its own: an exponential approaches zero forever, so without this the
   * camera would sit a hair off its resting pose for the whole rest of the
   * session and "has the rise finished?" would have no answer that ever
   * arrives. Beat three of the arrival has to land *on* the ordinary camera,
   * not beside it.
   */
  private updatePose(dt: number): void {
    const movedX = this.poseOffset.x;
    const movedY = this.poseOffset.y;
    const movedZ = this.poseOffset.z;
    this.poseOffset.x = damp(this.poseOffset.x, this.poseTarget.x, CAMERA_POSE_HALF_LIFE, dt);
    this.poseOffset.y = damp(this.poseOffset.y, this.poseTarget.y, CAMERA_POSE_HALF_LIFE, dt);
    this.poseOffset.z = damp(this.poseOffset.z, this.poseTarget.z, CAMERA_POSE_HALF_LIFE, dt);
    if (this.poseOffset.distanceToSquared(this.poseTarget) < POSE_HOME_EPSILON * POSE_HOME_EPSILON) {
      this.poseOffset.copy(this.poseTarget);
    }
    // **A perspective FOV is derived from the eye's real distance, so a moving
    // pose changes it.**
    if (this.poseOffset.x !== movedX || this.poseOffset.y !== movedY || this.poseOffset.z !== movedZ) {
      this.applyFrustum();
    }
  }

  private applyTransform(): void {
    // The look-around offset is applied *here*, on top of the settled follow,
    // rather than folded into `focus` — see `viewFocus`.
    this.viewFocus.copy(this.focus).add(this.lookOffset);

    // **The whole rig rides the ground it is looking at.**
    //
    // `offset` and `poseOffset` are solved once, in the flat frame, from a yaw
    // and a pitch — "stand this far back and this far up from her". Out in the
    // park "up" is no longer world `+Y`, so the same rig is placed by rotating
    // that offset into the local frame and telling the camera which way up it
    // is. At the park's centre the rotation is the identity and this is exactly
    // the shot it always was; at the boundary it leans by `asin(d / R)`, about
    // fourteen degrees on a four-hundred-metre sphere, and the horizon stays
    // level in frame instead of tipping as she walks out.
    //
    // Rotating the *offset* rather than only setting `up` is the part that
    // matters: `up` alone would roll the picture while leaving the eye hanging
    // off a vertical that the ground no longer agrees with, so the pitch would
    // read as steeper on one side of the park than the other.
    //
    // Taken at the focus, not at the eye — the focus is where she is standing,
    // and it is her ground that decides which way up the shot is. Indoors
    // `upFor` hands back plain `+Y` and every line below collapses to what it
    // was, which is why the hotel and the castle need no branch of their own.
    //
    // **`eyeForFocus` rather than the four lines this used to be**, because the
    // arrival camera has to predict where its own eye will land in order to
    // stand it clear of the grass, and it had its own flat copy of those four
    // lines. So did `check:arrival-camera`. One owner, so a shot cannot be
    // solved against a camera the rig does not build — see that function.
    this.rigOffset.copy(this.offset).add(this.flightOffset).add(this.poseOffset);
    eyeForFocus(this.viewFocus, this.rigOffset, this.camera.position, this.frameUp);
    this.camera.up.copy(this.frameUp);
    this.camera.lookAt(this.viewFocus);
    // **The breath** ({@link breath}): turned about the eye, after the aim, so
    // every reader below — the screen axes, the sky's anchor, a label's clamp,
    // a check projecting a point — reads the view exactly as it is drawn.
    const breath = this.breath(this.breathSeconds, this.breathed);
    const onScreen = Math.tan((this.restFov * DEG) / 2) / Math.tan((CAMERA_BREATH_REFERENCE_FOV * DEG) / 2);
    this.camera.rotateOnWorldAxis(this.frameUp, -breath.yawDegrees * DEG * onScreen);
    this.camera.rotateX(breath.pitchDegrees * DEG * onScreen);
    this.applyLens();
    this.camera.updateMatrixWorld();

    // The world origin in view space is `-cameraPosition` resolved against the
    // camera's own right and up axes (columns 0 and 1 of its world matrix).
    // Two dot products, no matrix inverse, nothing allocated.
    this.screenRight.setFromMatrixColumn(this.camera.matrixWorld, 0);
    this.screenUp.setFromMatrixColumn(this.camera.matrixWorld, 1);
    this.screenAhead.setFromMatrixColumn(this.camera.matrixWorld, 2).negate();
    this.anchor.set(
      -this.camera.position.dot(this.screenRight),
      -this.camera.position.dot(this.screenUp),
    );
  }

  /**
   * Half the frame's height at the focus **at zoom 1**, for the viewport this
   * camera is currently sized to.
   *
   * Framing is height-led — the same vertical slice of park on every machine —
   * but with a **minimum width**, because a portrait phone's aspect is under
   * 0.5 and height-led framing alone hands it a letterbox barely wider than the
   * fountain. When the floor bites, the view grows *taller* to keep the aspect
   * honest; nothing is ever stretched.
   *
   * Its own method, rather than a line inside {@link applyFrustum}, because
   * {@link zoomToFit} has to invert it and a second copy of this `max` is
   * exactly the "two definitions of one thing" CLAUDE.md warns about — a
   * hand-kept copy would drift the moment either constant moved, and the
   * symptom would be a shot that frames correctly on the machine it was
   * checked on and clips somewhere else.
   */
  private frustumBase(): number {
    return cameraViewHalfHeight(this.aspect) * this.frameTimes;
  }
  private frameTimes = 1;

  /**
   * **The zoom at which a content box of these half-extents fits the frame** —
   * screen-space metres along {@link screenRightAxis}/{@link screenUpAxis}
   * (`core/screenBasis.ts`'s `screenBasis3D` is the same pair, solved
   * analytically for anything without a live camera to ask), measured about
   * whatever point the shot is focused on — with `margin` as a fraction of the
   * content left clear around it.
   *
   * For a shot that must *contain* something rather than sit at a distance
   * somebody liked once. Issue #418 is what this is for: the keyring rack held
   * a zoom constant tuned by eye against a desktop screenshot, and on a 390×844
   * phone in portrait two of the six keyrings sat outside the frame entirely —
   * a child being asked to choose between things she cannot see.
   *
   * **Why this cannot be a constant, however carefully chosen.** Width and
   * height do not get worse on the same screen. From {@link frustumBase}, at a
   * given zoom `halfWidth = max(H/2 · aspect, MINW/2) / zoom` and
   * `halfHeight = max(H/2, MINW/2 / aspect) / zoom`. So the *width* floor bites
   * on a narrow screen and the *height* floor on a wide one: any single number
   * is slack on one and short on the other. Asking the live camera — which
   * knows its own aspect, because {@link resize} told it — is the only answer
   * that is right on both. It also means a child rotating her phone reframes
   * the shot for free, with nothing to invalidate.
   *
   * Returns an unclamped ideal; {@link setZoomTarget} applies
   * `CAMERA_ZOOM_MIN`/`CAMERA_ZOOM_MAX`. Callers that need to know whether the
   * fit was actually achievable should compare against those themselves.
   */
  zoomToFit(halfWidth: number, halfHeight: number, margin: number): number {
    const base = this.frustumBase();
    const wanted = 1 + margin;
    // `base * aspect` is the frame's own half-width at zoom 1, so each ratio is
    // "how much closer than zoom 1 may I go and still contain this axis".
    const byWidth = (base * this.aspect) / Math.max(halfWidth * wanted, 1e-6);
    const byHeight = base / Math.max(halfHeight * wanted, 1e-6);
    return Math.min(byWidth, byHeight);
  }

  /**
   * **The zoom at which `worldMetres` covers `pixels` CSS pixels of screen.**
   *
   * The inverse of {@link worldUnitsPerPixel}, and the honest way to state a
   * rule about *fingers*: a fingertip is a fixed number of CSS pixels wherever
   * it lands (`tapSpacing.ts` derives the game's own 40 px from
   * GAME_DESIGN.md's UI floor), so "far enough apart to tap separately" is a
   * question about pixels, not about metres. A world distance that is a
   * comfortable gap at one zoom is a single fat fingertip at another, and a
   * zoomed picker changes zoom by design.
   *
   * Pair it with {@link zoomToFit} when a shot has to both *contain* something
   * and stay *tappable*: those two pull in opposite directions — pulling back
   * to fit more shrinks everything towards the finger — and this returns the
   * floor the pulling-back has to stop at.
   */
  zoomForPixelSize(worldMetres: number, pixels: number): number {
    const base = this.frustumBase();
    return (pixels * 2 * base) / (Math.max(worldMetres, 1e-6) * this.viewportHeight);
  }

  /**
   * **High up with her jet pack the camera comes in close behind her and a little over her**, on a wide lens, and goes up
   * with her: she is still clearly herself, near the middle of the picture, and the whole park lies spread out small under
   * her. From {@link FLIGHT_FROM} m up it eases in; below that it is the walking view. The same way up the screen, and her
   * own zoom still counts. A shot with a subject of its own has none of it.
   */
  private widenForFlight(height: number, dt: number): void {
    const wanted = this.focusOverrideActive || this.poseTarget.lengthSq() > 0 ? 0 : height;
    this.flightHeight = damp(this.flightHeight, wanted, FLIGHT_FRAME_HALF_LIFE, dt);
    if (wanted === 0 && this.flightHeight < 0.01) this.flightHeight = 0;
    const flown = smoothstep(FLIGHT_FROM, FLIGHT_ALL, this.flightHeight);
    if (flown === 0 && this.flown === 0) return;
    this.flown = flown;
    const away = Math.min(CAMERA_DISTANCE, this.halfHeightAtFocus() / Math.tan((FLIGHT_LENS_DEGREES * DEG) / 2));
    const pitch = FLIGHT_PITCH_DEGREES * DEG;
    const yaw = CAMERA_YAW_DEGREES * DEG;
    this.flightOffset
      .set(Math.sin(yaw) * Math.cos(pitch) * away, Math.sin(pitch) * away, Math.cos(yaw) * Math.cos(pitch) * away)
      .sub(this.offset)
      .multiplyScalar(flown);
    this.applyFrustum();
  }

  /** Half the frame's height at the focus, metres: the zoom's, and somewhat more in flight ({@link widenForFlight}). */
  private halfHeightAtFocus(): number {
    return (this.frustumBase() / this.zoomValue) * (1 + (FLIGHT_FRAME - 1) * this.flown);
  }

  /** Solves the lens. See {@link frustumBase} for the framing rule. */
  private applyFrustum(): void {
    const halfHeight = this.halfHeightAtFocus();
    // **The zoom is still the framing.** The orthographic rig this replaced
    // framed `halfHeight` world metres top-to-centre everywhere; a perspective
    // lens frames the same amount **at the focus** when its half-fov is
    // `atan(halfHeight / eyeToFocusDistance)`. Derived from the zoom rather
    // than fixed, so every existing zoom level — including the cutscene
    // framings that ask for a specific one — still frames what it asked for at
    // the player's own distance. Things nearer than the focus grow and things
    // beyond it shrink, which is the whole of what changed.
    this.restFov = (2 * Math.atan(halfHeight / this.eyeToFocusDistance) * 180) / Math.PI;
    this.applyLens();
  }

  /**
   * **The lens, breathing** — {@link restFov} narrowed or widened by this
   * moment's reach ({@link breath}): the aim nudged that far along the view, as
   * a share of the {@link CAMERA_BREATH_REFERENCE_REACH} it was measured at, so
   * it is the same share of the frame on every lens. Never more than a quarter
   * of a percent of the frame.
   */
  private applyLens(): void {
    const reach = this.breathed.reach / CAMERA_BREATH_REFERENCE_REACH;
    const fov = (2 * Math.atan(Math.tan((this.restFov * DEG) / 2) / (1 + reach))) / DEG;
    if (fov === this.camera.fov && this.camera.aspect === this.aspect && !this.shifted) return;
    this.shifted = false;
    this.camera.fov = fov;
    this.camera.aspect = this.aspect;
    const x = this.shiftX + this.homeX;
    const y = this.shiftY + this.homeY;
    if (x === 0 && y === 0) this.camera.clearViewOffset();
    else this.camera.setViewOffset(2 * this.aspect, 2, -x * this.aspect, y, 2 * this.aspect, 2);
    this.camera.updateProjectionMatrix();
  }

  /**
   * **The whole picture moved over**, in half screens to the right and up, with
   * the camera where it is: for a shot with a card over part of the screen.
   */
  shiftFrame(x: number, y: number): void {
    if (x === this.shiftX && y === this.shiftY) return;
    this.shiftX = x;
    this.shiftY = y;
    this.shifted = true;
    this.applyLens();
  }
  private shiftX = 0;
  private shiftY = 0;
  private shifted = false;

  /**
   * **Where in the picture she stands**, in half screens right and up of its
   * middle: for a picture laid over more of the screen than is hers, whose
   * own part is off to one side (two players' angled split). Beside
   * {@link shiftFrame}, which a shot still moves as it likes.
   */
  homeFrame(x: number, y: number): void {
    if (x === this.homeX && y === this.homeY) return;
    this.homeX = x;
    this.homeY = y;
    this.shifted = true;
    this.applyLens();
  }
  private homeX = 0;
  private homeY = 0;

  /**
   * How far `to` sits from `from` **along the screen's own right and up axes**,
   * in world metres, written into `out` as `(right, up)`.
   *
   * The camera is tilted, so a sprite nudged straight up the screen also moves
   * in world x and z: a check asking "is this bubble still over that child"
   * cannot answer it with a horizontal distance, and one that tried would be
   * measuring a mixture of both axes — a metre of world x carries −0.44 of
   * screen-up at 390×844. Same reasoning as {@link clampToFrustum}: the screen
   * axes are the camera's, and there is one copy of them.
   */
  screenOffset(from: Readonly<Vector3>, to: Readonly<Vector3>, out: Vector2): Vector2 {
    const relative = SCRATCH_CLAMP_RELATIVE.copy(to).sub(from);
    return out.set(relative.dot(this.screenRight), relative.dot(this.screenUp));
  }

  /**
   * Whether `point` itself falls inside the visible frustum, shrunk by an
   * optional world-unit `margin`.
   *
   * The companion to {@link clampToFrustum}, and the reason it is safe to use
   * — issue #415. The clamp will happily drag a sprite anchored to somebody
   * standing well off the side of the screen all the way back to the frustum's
   * edge, and then draw it there over empty park: a measured 6.8 m between an
   * "I'm going to The Castle" bubble and the child it belonged to, with the
   * child not on screen at all. A caller that clamps must first ask this
   * whether the thing it is anchored to is even in shot; with the anchor
   * inside, the clamp can move a sprite by at most its own half-extents, which
   * is the small nudge #280 asked for and nothing more.
   *
   * Here rather than on the caller for the same reason as the clamp: the
   * screen axes are the camera's own numbers.
   *
   * **Fails open on a camera that has never been aimed.**
   * {@link screenRight}/{@link screenUp} are zero vectors until the first
   * {@link applyTransform}, and the constructor runs only
   * {@link applyFrustum} — so before any `update` or `snapTo` this answers
   * `true` for everything. Long-standing and equally true of
   * {@link clampToFrustum}, which merely declined to move anything; it is
   * called out here because this method decides *visibility*, so the failure
   * mode is a sprite drawn where it should not be rather than one left alone.
   * Both `Game` and `check:speech-bubbles` `snapTo` at boot, so nothing in the
   * game reaches it — a new caller that aims the camera later must not.
   */
  isOnScreen(point: Readonly<Vector3>, margin = 0): boolean {
    const relative = SCRATCH_CLAMP_RELATIVE.copy(point).sub(this.camera.position);
    return (
      Math.abs(relative.dot(this.screenRight)) <= this.focusHalfWidth - margin &&
      Math.abs(relative.dot(this.screenUp)) <= this.focusHalfHeight - margin
    );
  }

  /**
   * Clamps `point` so that a screen-constant sprite of the given half-extents
   * (world metres) centred on it stays fully inside the visible frustum, with
   * an optional world-unit `margin` on top.
   *
   * Written for {@link SpeechBubble} (QA on #280, PR #280 round 2: the
   * receptionist's greeting ran off the right edge of a 390×844 portrait
   * screen, clipped and unreadable — a world-space sprite pinned near its
   * speaker with no screen-space awareness at all). Kept here rather than on
   * the sprite's own class because the frustum and the screen axes are the
   * camera's own numbers — {@link screenRight}/{@link screenUp} are already
   * solved once a frame in {@link applyTransform} for {@link skyAnchor}, and a
   * second place computing its own idea of "which way is right on screen"
   * is exactly the class of bug CLAUDE.md's "two definitions of one thing"
   * warns about. General on purpose — any screen-constant sprite can call
   * this, not only a speech bubble: the fix is a camera capability, not a
   * patch on one caller.
   *
   * **Bound it with {@link isOnScreen}.** On its own this will drag a sprite
   * anchored to somebody far off the side of the screen all the way back to
   * the frustum's edge and leave it there, which is issue #415. A caller must
   * first ask whether what it is anchored to is even in shot.
   *
   * Degrades gracefully — clamping to the frustum's own centre — for a
   * sprite too large to fit even centred, rather than an inverted range.
   */
  clampToFrustum(point: Readonly<Vector3>, halfWidth: number, halfHeight: number, margin = 0): Vector3 {
    const relative = SCRATCH_CLAMP_RELATIVE.copy(point).sub(this.camera.position);
    const right = relative.dot(this.screenRight);
    const up = relative.dot(this.screenUp);

    const maxRight = Math.max(0, this.focusHalfWidth - halfWidth - margin);
    const maxUp = Math.max(0, this.focusHalfHeight - halfHeight - margin);
    const clampedRight = clamp(right, -maxRight, maxRight);
    const clampedUp = clamp(up, -maxUp, maxUp);

    // A fresh Vector3, not a shared scratch: this is the caller's return
    // value, and a second clampToFrustum call later the same frame (a second
    // bubble) must not silently overwrite a reference the first caller is
    // still holding.
    return point
      .clone()
      .addScaledVector(this.screenRight, clampedRight - right)
      .addScaledVector(this.screenUp, clampedUp - up);
  }
}

/**
 * How far above her feet the follow camera aims, in metres.
 *
 * Raised with the closer framing: the aim point wants to sit around chest
 * height on the character, and the character's chest went up when her head did.
 *
 * **Exported because it is the eye's own height reference.** The camera orbits
 * this point, so anything asking "how high does the eye ride?" — the arrival
 * shot's clearance under the gate arch, for one — is asking about this number.
 * `check:arrival-camera` used to carry its own hand-copied 1.1, which was the
 * *door beat's* lift and 0.15 m too low, and its headroom clause passed only
 * because of the difference. One owner; everyone else asks.
 *
 * **An altitude, not a `y` offset.** It was added as `new Vector3(0, 1.25, 0)`,
 * which out at the park's reach lifts the aim 1.25 m up a vertical the ground
 * leans 44 degrees away from — 0.90 m of real height and 0.87 m sideways of her
 * chest. `update` adds it to her own altitude instead, so it stays chest height
 * wherever in the park she is standing.
 */
export const CAMERA_FOCUS_LIFT = 1.25;

/**
 * Below this many metres from her, the look-around offset is simply zero.
 *
 * A millimetre — far under one pixel at any zoom the camera allows — so this
 * only ever ends an exponential tail nobody can see, and never truncates a
 * movement anyone could.
 */
const LOOK_HOME_EPSILON = 0.001;

/** A flight's view ({@link IsoCamera.widenForFlight}): it begins this high, metres over what is under her, and is all there at this. */
const FLIGHT_FROM = 4;
const FLIGHT_ALL = 34;
/** How much more the picture holds than on foot, where she is: she is drawn at 1 over this of her usual size. */
const FLIGHT_FRAME = 1.5;
/** The lens, top to bottom, and how far down it looks: over the park's own horizon, which is 40° down from the top. */
const FLIGHT_LENS_DEGREES = 58;
const FLIGHT_PITCH_DEGREES = 50;
/** She is this share of the picture over its middle; and it eases over roofs and tree tops with this half-life, seconds. */
const FLIGHT_UP_THE_FRAME = 0.06;
const FLIGHT_FRAME_HALF_LIFE = 0.3;

/**
 * How quickly the camera settles onto the pose it has been asked for, in
 * seconds per halving.
 *
 * **Short, because this is a smoother and not the animation.** It was
 * `CAMERA_LOOK_RETURN_HALF_LIFE` (0.45 s) back when the only caller set one
 * pose and let the damping carry the whole move — an easing of last resort. The
 * cat bus arrival now drives a genuine camera *path*, writing a fresh pose
 * every frame off its own clock, so a long half-life here would not smooth that
 * path, it would lag half a second behind it and blur the moment the shot is
 * supposed to land on. At 0.12 s the damping does what damping is for — it
 * absorbs a discontinuity at a phase boundary — and leaves the shape of the
 * move to whoever is driving it.
 */
const CAMERA_POSE_HALF_LIFE = 0.12;

/** Below this, the rise has landed. Metres. */
const POSE_HOME_EPSILON = 0.001;

/**
 * The number in `[low, high]` nearest zero — the least move that satisfies both
 * edges of a band — or, if the band is narrower than what must fit in it, the
 * middle of the two demands. `holdInBand`'s one piece of arithmetic.
 */
function settleBetween(low: number, high: number): number {
  if (low > high) return (low + high) / 2;
  return clamp(0, low, high);
}

/** Scratch for `throughLens`: a point relative to the view. */
const SCRATCH_BAND = new Vector3();
const SCRATCH_SNAP_UP = new Vector3();
const SCRATCH_SNAP_FOCUS = new Vector3();
/** `holdInBand`'s two projected points. */
const SCRATCH_FEET_ON_SCREEN = new Vector3();
const SCRATCH_HEAD_ON_SCREEN = new Vector3();
/** Passes `holdInBand` solves its move in — see "through the lens" there. */
const BAND_PASSES = 4;
/** Screen metres under which she counts as inside the band: a tenth of a millimetre. */
const BAND_SETTLED = 1e-4;
/** Scratch for `clampLookToBand`: the dragged view's centre. */
const SCRATCH_LOOK_VIEW = new Vector3();

// Scratch vector for clampToFrustum's own intermediate maths — discarded
// before the method returns, so safe to share across calls.
const SCRATCH_CLAMP_RELATIVE = new Vector3();
/** Scratch for {@link IsoCamera.eyeToFocusDistance}; nothing escapes it. */
const SCRATCH_EYE_DISTANCE = new Vector3();
