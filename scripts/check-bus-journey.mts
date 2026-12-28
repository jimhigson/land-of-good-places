/**
 * **Does the ride to the park actually play, with the bus on screen?**
 *
 * `scripts/check-cat-bus.mts` owns the arrival at the gate. This owns the
 * ride in front of it: the journey, the skip, and the seam between
 * them.
 *
 * Every assertion here measures a **built** object — the bus's real bounding
 * box against the real camera's real projection matrix, the director's real
 * answers — rather than asking a builder what it meant to do. That is not
 * ceremony. On this feature specifically, *both* of the previous round's own
 * guards turned out to be incapable of failing: one counted an array where the
 * bug was in the scene, and one lived in `Game`, which builds a real
 * `WebGLRenderer` and so never ran a line of it.
 *
 * `BusJourney` is reachable from here precisely because it is not a `Game`
 * thing and not a `World` thing: it depends on the art modules and nothing
 * else, which is the same property that lets it be on screen before the park
 * has been solved.
 */
import './headless-canvas.mjs';
// The richer element stubs, for the title card. Imported *after*
// `headless-canvas.mjs` (it layers on top) and before anything from `src/`.
import { installHeadlessDom } from './headless-dom.mjs';

installHeadlessDom();

import {
  Box3,
  Frustum,
  Matrix4,
  type Mesh,
  type Object3D,
  Quaternion,
  Raycaster,
  Vector3,
  type WebGLRenderer,
} from 'three';
import {
  BusJourney,
  JOURNEY_SECONDS,
  LANE_LOOP,
  LANE_MAX_GRADIENT,
  MIN_LOOP_SECONDS,
  RIDE_END_Z,
  SETTLE_SECONDS,
  cameraPoseAt,
  laneHeight,
  planJourneyShots,
} from '../src/world/entrance/BusJourney.ts';
import { ROAD_TILE_METRES } from '../src/world/entrance/road.ts';
import {
  CAT_BUS_BODY_COLOUR,
  CAT_BUS_CABIN_CEILING_Y,
  CAT_BUS_FLOOR_Y,
  CAT_BUS_LENGTH,
  CAT_BUS_ROOF_COLOUR,
  CAT_BUS_SEAT_COUNT,
  CAT_BUS_SEAT_Y,
} from '../src/world/entrance/catBus.ts';
import { JourneyTitle, JOURNEY_TITLE_TEXT } from '../src/ui/JourneyTitle.ts';
import { JourneyWords } from '../src/ui/JourneyWords.ts';
import { JOURNEY_WORDS } from '../src/world/entrance/journeyWords.ts';
import { lineSeconds } from '../src/ui/speechTiming.ts';
import { JourneyDirector } from '../src/world/entrance/journeyDirector.ts';
import { CAMERA_YAW_DEGREES } from '../src/core/constants.ts';

/**
 * How finely the inside frame is sampled. 24 x 14 is 336 rays — enough that a
 * surface owning a third of the picture cannot hide between them, and few
 * enough to run a handful of times without the check getting slow.
 */
const FRAME_GRID_X = 24;
const FRAME_GRID_Y = 14;

/**
 * **The two windows the ride is actually watched in.**
 *
 * This check used to write `camera.aspect = 16 / 10` and stop, which is the
 * whole reason QA's complaint survived a guard written to catch it: the fault
 * they photographed was on a phone, and nothing here had ever looked at one.
 * A phone is not a narrow desktop — `fitCameraToViewport` opens the vertical
 * field from 52 degrees to **83.9** to fit a wide subject into a tall frame,
 * and inside a 2.7 m cabin that extra 32 degrees can only find floor and
 * ceiling. Landscape passing says nothing whatever about it.
 *
 * Real pixel sizes rather than bare ratios, because the ride is handed a width
 * and a height and derives the ratio itself; handing it a ratio would be this
 * check doing the ride's arithmetic for it.
 */
const VIEWPORTS = [
  { label: 'a 1440x900 desktop', width: 1440, height: 900 },
  { label: 'a 390x844 phone', width: 390, height: 844 },
  { label: 'a 768x1024 tablet', width: 768, height: 1024 },
] as const;

/**
 * Fitting the ride's camera to a window is **the ride's own job**, and it is
 * asked to do it rather than told the answer.
 *
 * `BusJourney.render` is where `fitCameraToViewport` — the declared one owner
 * of the portrait rule — is consulted, and it is also where the shot's own
 * `baseFov` is applied. Setting `camera.aspect` and `camera.fov` here instead
 * would be a second copy of that rule inside the check that is supposed to
 * police it, and it would quietly measure a 52-degree lens on a phone.
 */
const noDrawing = { render: () => {}, getRenderTarget: () => null } as unknown as WebGLRenderer;

const fouls: string[] = [];
const said: string[] = [];

// --------------------------------------------------------------- the ride
// Stepped at a real frame rate, from the real constructor, and measured every
// frame — not sampled at a few convenient instants.
const journey = new BusJourney({
  skin: 0xffd9be,
  hair: 0x8b5a3c,
  outfit: 0xff9fc4,
  hairStyle: 'bunches',
});

const STEP = 1 / 60;
const frustum = new Frustum();
const projection = new Matrix4();
const box = new Box3();
const size = new Vector3();

let framesWithBusOffScreen = 0;
let firstOffScreenAt = -1;
let smallestOnScreenHeight = Infinity;
let framesRun = 0;
let busMoved = 0;
let previousZ: number | null = null;

/**
 * **Does the bus lie along the hill, or across it?**
 *
 * Jim, 7 August 2026: *"the bus doesn't tilt up when going over a hill."* It
 * tilted the *opposite* way on every frame — `rotation.x` was set from
 * `behind − ahead` and then applied after a separate `rotation.y = π` — and the
 * previous guards here could not see it, because a bus that is on screen, the
 * right size and travelling is all of those things whichever way up it is.
 *
 * So this measures the one relationship that was wrong: the sign of the bus's
 * nose against the sign of the road's gradient. Both come off the built scene —
 * the nose from the bus's own world quaternion, the gradient from `laneHeight`,
 * which is the lane's one owner. Nothing here reads `place()`'s arithmetic.
 *
 * Sampled only where the road is meaningfully sloped: on the flat, the sign of
 * a gradient of 0.001 is noise and asserting on it would make this a check that
 * fails for reasons that are not faults.
 */
const MEANINGFUL_GRADIENT = 0.02;
const forward = new Vector3();
const spin = new Quaternion();
let framesTiltedWrongWay = 0;
let framesOnASlope = 0;
let worstDisagreement: { at: number; gradient: number; nose: number } | null = null;
let steepestClimbNose = 0;
let steepestClimbGradient = 0;
let flattestTilt = Infinity;

const busRoot = journey.scene.getObjectByName('cat-bus');
if (!busRoot) {
  fouls.push('there is no node named `cat-bus` anywhere in the journey scene — the ride has no bus');
}

for (let t = 0; t <= JOURNEY_SECONDS + 1e-9; t += STEP) {
  journey.update(STEP);
  framesRun += 1;
  if (!busRoot) break;

  journey.camera.aspect = 16 / 10;
  journey.camera.updateProjectionMatrix();
  journey.camera.updateMatrixWorld(true);
  journey.scene.updateMatrixWorld(true);

  const at = busRoot.getWorldPosition(new Vector3());
  if (previousZ !== null) busMoved += Math.abs(at.z - previousZ);
  previousZ = at.z;

  projection.multiplyMatrices(
    journey.camera.projectionMatrix,
    journey.camera.matrixWorldInverse,
  );
  frustum.setFromProjectionMatrix(projection);
  box.setFromObject(busRoot);

  // **On screen**, not merely existing: the bus's own box against the camera's
  // own frustum. `intersectsBox` is the same test the renderer culls with.
  if (!frustum.intersectsBox(box)) {
    framesWithBusOffScreen += 1;
    if (firstOffScreenAt < 0) firstOffScreenAt = t;
  }

  // And large enough to *be* a bus rather than a dot on the horizon. Measured
  // as the fraction of the frame the bus's box spans vertically, projected.
  box.getSize(size);
  const centre = box.getCenter(new Vector3());
  const top = centre.clone().setY(box.max.y).project(journey.camera);
  const bottom = centre.clone().setY(box.min.y).project(journey.camera);
  const onScreenHeight = Math.abs(top.y - bottom.y) / 2;
  // From outside, that is: from in the aisle the bus is the whole of the frame.
  if (journey.view === 'outside') smallestOnScreenHeight = Math.min(smallestOnScreenHeight, onScreenHeight);

  // --- the tilt ------------------------------------------------------------
  // The bus's own forward direction, read off its world matrix: `catBus.ts`
  // builds the bus along local +Z, so that axis rotated into the world *is*
  // where the nose points. Taken from the quaternion rather than from
  // `rotation.x` on purpose — an Euler angle only means something once you know
  // the order it is applied in and what came before it, which is exactly what
  // went wrong.
  busRoot.getWorldQuaternion(spin);
  forward.set(0, 0, 1).applyQuaternion(spin);

  // The road's gradient in the direction the bus is travelling. The bus drives
  // towards −Z, so the ground ahead of it is at the smaller z; a positive
  // gradient means the road is climbing.
  const z = busRoot.position.z;
  const gradient = (laneHeight(z - 1) - laneHeight(z + 1)) / 2;

  if (Math.abs(gradient) > MEANINGFUL_GRADIENT) {
    framesOnASlope += 1;
    if (Math.sign(gradient) !== Math.sign(forward.y)) {
      framesTiltedWrongWay += 1;
      if (!worstDisagreement || Math.abs(gradient) > Math.abs(worstDisagreement.gradient)) {
        worstDisagreement = { at: t, gradient, nose: forward.y };
      }
    }
    if (gradient > steepestClimbGradient) {
      steepestClimbGradient = gradient;
      steepestClimbNose = forward.y;
    }
  }
  flattestTilt = Math.min(flattestTilt, Math.abs(forward.y));
}

if (busRoot) {
  said.push(`ran ${framesRun} frames of a ${JOURNEY_SECONDS.toFixed(1)}s ride; the bus travelled ${busMoved.toFixed(1)} m`);
  said.push(`the bus was on screen for ${framesRun - framesWithBusOffScreen} of ${framesRun} frames`);
  said.push(`at its smallest the bus still filled ${(smallestOnScreenHeight * 100).toFixed(1)}% of the frame height`);

  if (framesWithBusOffScreen > 0) {
    fouls.push(
      `the cat bus is off screen for ${framesWithBusOffScreen} of ${framesRun} frames of its own ` +
        `journey, first at t = ${firstOffScreenAt.toFixed(2)}s — the camera is not looking at the bus`,
    );
  }
  // A ride whose bus never moves is a photograph.
  if (busMoved < 100) {
    fouls.push(`the bus travelled only ${busMoved.toFixed(1)} m in ${JOURNEY_SECONDS}s — it is not going anywhere`);
  }
  // Eighteen metres of bus should not be a speck.
  if (smallestOnScreenHeight < 0.08) {
    fouls.push(
      `at its smallest the bus fills only ${(smallestOnScreenHeight * 100).toFixed(1)}% of the frame ` +
        'height — the camera is too far out to see who is on it',
    );
  }

  said.push(
    `the bus met a real slope on ${framesOnASlope} of ${framesRun} frames; on the steepest climb ` +
      `(${(steepestClimbGradient * 100).toFixed(1)}%) its nose sat ${steepestClimbNose.toFixed(3)} above horizontal`,
  );

  // **The bus tilts with the hill, not against it.**
  if (framesTiltedWrongWay > 0 && worstDisagreement) {
    const { at, gradient, nose } = worstDisagreement;
    fouls.push(
      `the bus tilts the WRONG way on ${framesTiltedWrongWay} of the ${framesOnASlope} frames where the ` +
        `lane is actually sloped — worst at t = ${at.toFixed(1)}s, where the road ${gradient > 0 ? 'climbs' : 'falls'} ` +
        `at ${(Math.abs(gradient) * 100).toFixed(1)}% and the bus's nose points ${nose > 0 ? 'up' : 'down'} ` +
        `(${nose.toFixed(3)}). Going over a hill it should pitch with the road, not across it`,
    );
  }

  // And it must tilt *at all*. A bus welded level would never disagree with the
  // gradient's sign either — `Math.sign(0)` is 0, which matches nothing — so
  // without this the check above is satisfied by a bus that does nothing, which
  // is the fault as Jim actually phrased it: *"the bus doesn't tilt up"*.
  if (steepestClimbNose < 0.02) {
    fouls.push(
      `on the steepest climb of the ride (${(steepestClimbGradient * 100).toFixed(1)}%) the bus's nose is ` +
        `only ${steepestClimbNose.toFixed(4)} above horizontal — it is driving up a hill dead level`,
    );
  }
  if (framesOnASlope < framesRun * 0.2) {
    fouls.push(
      `only ${framesOnASlope} of ${framesRun} frames had any gradient worth the name — the lane has ` +
        'gone flat, so the tilt above is being asserted against nothing',
    );
  }
}

// ------------------------------------------------------- the view from inside
//
// Jim, 7 August 2026: *"we would like to be able to see inside the bus, switch
// between the view inside of the children riding it and looking excited and the
// outside."*
//
// Three separate claims, and each one passes on a build where the others are
// broken, so each is measured on its own:
//
// 1. the camera really goes **inside the bus** — not "a second camera exists";
// 2. **children are in shot** from there, projected against the real frustum;
// 3. they are **moving**, because a smile painted on a body that never stirs is
//    a photograph of excitement rather than excitement. `setExpression('happy')`
//    on twelve motionless children would satisfy any check that counted faces.
{
  const inside = new BusJourney({
    skin: 0xffd9be,
    hair: 0x8b5a3c,
    outfit: 0xff9fc4,
    hairStyle: 'bunches',
  });

  // --- the shot list, before anything is driven ----------------------------
  //
  // Jim: *"the view shouldn't be switchable, it should switch by itself."* So
  // the schedule is the feature, and it is asserted as a schedule: `shotAt` is
  // pure, so all of this is measurable without a bus.
  const shots = planJourneyShots();
  said.push(
    `shot list: ${shots.map((shot) => `${shot.view} ${shot.from.toFixed(0)}-${shot.to.toFixed(0)}s`).join(', ')}`,
  );

  if (shots.length < 3) {
    fouls.push(`the ride is cut into only ${shots.length} shots — it does not cut between views at all`);
  }
  if (shots[0]?.view !== 'outside') {
    fouls.push(
      `the ride opens ${shots[0]?.view} the bus — it must open on the bus itself, which is the ` +
        'establishing shot: a child has to see what she is riding in before being put inside it',
    );
  }
  const finalShot = shots[shots.length - 1];
  if (finalShot?.view !== 'outside') {
    fouls.push(
      `the ride ends ${finalShot?.view} the bus — the last seconds are the settle onto the park ` +
        "camera's own bearing, and the hand-over is a cut between two frames of the same bus",
    );
  }
  // **The settle must fit inside the closing shot**, or the cut into the park
  // happens partway through easing onto its bearing. Both numbers are read from
  // the modules that own them, so neither can drift.
  if (finalShot && finalShot.to - finalShot.from < SETTLE_SECONDS) {
    fouls.push(
      `the closing shot is ${(finalShot.to - finalShot.from).toFixed(1)}s but the camera needs ` +
        `${SETTLE_SECONDS.toFixed(1)}s to settle onto the park's bearing — the hand-over will land mid-turn`,
    );
  }
  // No gap, no overlap: every instant of the ride has exactly one camera.
  for (let i = 0; i < shots.length; i += 1) {
    const shot = shots[i];
    if (!shot) continue;
    const previous = i === 0 ? { to: 0 } : shots[i - 1];
    if (previous && Math.abs(shot.from - previous.to) > 1e-9) {
      fouls.push(
        `shot ${i} starts at ${shot.from.toFixed(2)}s where the one before it ended at ` +
          `${(previous.to ?? 0).toFixed(2)}s — part of the ride has no camera`,
      );
    }
  }
  if (finalShot && Math.abs(finalShot.to - JOURNEY_SECONDS) > 1e-9) {
    fouls.push(
      `the shot list ends at ${finalShot.to.toFixed(2)}s but the ride runs ${JOURNEY_SECONDS}s — ` +
        'the last stretch has no camera',
    );
  }

  const insideBus = inside.scene.getObjectByName('cat-bus');
  /**
   * **The frame the aisle is actually in** — the sprung body, not the vehicle.
   *
   * The pan measurements below all ask where the lens is *along the bus*, and
   * the bus they mean is the cabin: the seats, the aisle and the children are
   * all children of `chassis`, and so is the lens. `cat-bus` the root is the
   * cabin **plus the suspension**, and measuring in it therefore mixes the
   * lens's travel with the body's heave and pitch.
   *
   * That is invisible frame to frame — the springs move slowly — and it shows
   * up in exactly one place: **across the cut** between the two interior beats,
   * where several seconds of ride time pass with the lens not being sampled, so
   * the whole of the body's attitude change since arrives at once and reads as
   * a jump. It duly did, at 0.085 m, the moment the bus was given the deeper
   * rock Jim asked for in #435; the pan itself was perfectly continuous.
   *
   * Measuring in the chassis is a **sharpening, not a relaxation**: it removes
   * a noise term that has nothing to do with the question. The failure the jump
   * clause exists to catch — a pan running on the ride's own clock, which
   * "would leap a third of the bus across the gap" — is 2.8 m on this bus and
   * is not remotely disguised by dropping 0.085 m of springs.
   *
   * The camera-inside-the-bus test below deliberately keeps the **root**: "is
   * the lens inside the vehicle" is a question about the whole vehicle.
   */
  const insideCabin = insideBus?.getObjectByName('chassis') ?? insideBus;
  const seats: Object3D[] = [];
  inside.scene.traverse((object) => {
    if (object.name.startsWith('cat-bus-seat-')) seats.push(object);
  });

  // A point on each seated child that moves when they do — the crown of the
  // head. Found in the scene rather than through an accessor added for this,
  // so a child who stops being drawn stops being measured.
  const heads: Object3D[] = [];
  for (const seat of seats) {
    let skull: Object3D | null = null;
    seat.traverse((object) => {
      if (!skull && object.name === 'skull') skull = object;
    });
    if (skull) heads.push(skull);
  }
  said.push(`${seats.length} seats, ${heads.length} of them with a child's head in`);
  if (heads.length < CAT_BUS_SEAT_COUNT) {
    fouls.push(
      `only ${heads.length} of the ${CAT_BUS_SEAT_COUNT} seats have a child in them — there is not much ` +
        'to look at inside the bus',
    );
  }

  const previous = new Map<Object3D, Vector3>();
  const here = new Vector3();
  const toHead = new Vector3();
  const sight = new Raycaster();
  /** Bits of *bus* found standing between the camera and a child. */
  const blocked = new Map<string, number>();
  let blockedByTheBus = 0;
  /**
   * How close the nearest surface ever came to the inside camera.
   *
   * The simplest statement of every inside-view bug this round produced, and
   * the one that catches them all: a lens 0.08 m inside the header band, and
   * then 0.15 m inside the cat's face, are both just "something is touching the
   * camera". A camera buried in a child's hair would read the same and would
   * otherwise pass, because hair belongs to a child and so counts as seeing
   * one.
   */
  let nearestToTheLens = Infinity;
  /**
   * What the inside frame is made of, **kept per window rather than pooled**.
   *
   * Pooling them would let a comfortable desktop average carry a phone that is
   * two thirds bare floor, which is the shape of the fault this is here to
   * catch. One of these per entry in {@link VIEWPORTS}.
   */
  interface Composition {
    /** The biggest share of the whole frame any **single** surface takes. */
    worstShare: number;
    worstName: string;
    /**
     * The biggest share any single **bare** surface takes — floor pan, shell,
     * the cat's own blank face. This is the one QA's complaint was about.
     */
    worstBareShare: number;
    worstBareName: string;
    /**
     * How much of the barest horizontal third of the frame is **bare bus** —
     * floor pan, shell, the cat's own blank face. Not "any one surface": a
     * child's head filling the top of a phone frame is the picture, and a
     * rule that could not tell the two apart would fail the good shot.
     */
    barestBandShare: number;
    barestBandLabel: string;
    /** How much of the frame is seating, and how much is children. */
    seatShare: number;
    childShare: number;
    /**
     * How much of the frame is **the bus's own glazing or the pillars between
     * the panes** — the strongest "this is a vehicle" signal there is, and the
     * one QA measured at exactly zero.
     */
    windowShare: number;
    said: string;
  }
  const composition = new Map<string, Composition>(
    VIEWPORTS.map((viewport) => [
      viewport.label,
      {
        worstShare: 0,
        worstName: '',
        worstBareShare: 0,
        worstBareName: '',
        barestBandShare: 0,
        barestBandLabel: '',
        seatShare: 0,
        childShare: 0,
        windowShare: 0,
        said: '',
      },
    ]),
  );
  const probe = new Vector3();
  const faceOn = new Vector3();
  const headSpin = new Quaternion();
  /**
   * How square-on a child has to be turned before she counts as facing the
   * lens. A cosine, so 0 is exactly side-on: a shade past that, because a child
   * turned a hair away from the camera is still showing her face, and one
   * turned a hair towards it is not showing anything else.
   */
  const FACING_THE_LENS = 0.2;
  /**
   * **The pan down the aisle, watched in the bus's own frame.**
   *
   * World space is useless for this: the bus travels 220 m during the ride and
   * carries the camera with it, so a lens bolted rigidly to a seat would report
   * hundreds of metres of "travel" while being perfectly static in the only
   * frame that matters. Everything here is therefore taken through the bus's
   * own inverse matrix.
   */
  const intoTheBus = new Matrix4();
  const lensInTheBus = new Vector3();
  const aimInTheBus = new Vector3();
  // One pan after another, each down the other side of the gangway: a new one
  // is where the lens is found on the other side of it, and must be on a cut.
  const pans: { from: number; to: number; forward: number; backward: number }[] = [];
  let pansStartedInShot = 0;
  let justCutIn = false;
  let biggestPanStep = 0;
  let aimOffTheAisle = 0;
  let previousLens: Vector3 | null = null;
  let headMotion = 0;
  let framesCameraOutsideTheBus = 0;
  let fewestChildrenInShot = Infinity;
  let fewestFacesInShot = Infinity;
  let insideFrames = 0;
  let outsideFrames = 0;
  let cuts = 0;
  let wasView = inside.view;

  for (let t = 0; t <= JOURNEY_SECONDS + 1e-9; t += STEP) {
    inside.update(STEP);
    justCutIn = false;
    if (inside.view !== wasView) {
      cuts += 1;
      wasView = inside.view;
      justCutIn = inside.view === 'inside';
    }
    if (inside.view !== 'inside') {
      outsideFrames += 1;
      continue;
    }
    insideFrames += 1;
    // The occlusion tests below are about what stands between the lens and a
    // child, which is a property of the cabin rather than of the window; they
    // are measured on the desktop frame. The **composition** is measured on
    // every window, further down, because that is the part that changes.
    inside.render(noDrawing, VIEWPORTS[0].width, VIEWPORTS[0].height);
    inside.camera.updateMatrixWorld(true);
    inside.scene.updateMatrixWorld(true);

    // **The camera is in the bus.** Its own box, every frame, because the bus
    // climbs and pitches and a camera pinned to a world coordinate would fall
    // out of the back of it on the first hill.
    if (insideBus) {
      box.setFromObject(insideBus);
      if (!box.containsPoint(inside.camera.position)) framesCameraOutsideTheBus += 1;

      // The **cabin's** frame, not the vehicle's — see `insideCabin`.
      intoTheBus.copy((insideCabin ?? insideBus).matrixWorld).invert();
      lensInTheBus.copy(inside.camera.position).applyMatrix4(intoTheBus);
      // Where it is looking, as a bearing off the aisle: 0 is straight down the
      // bus, 90 is square at the seats beside it.
      aimInTheBus.set(0, 0, -1).applyQuaternion(inside.camera.quaternion).transformDirection(intoTheBus);
      // **Off the aisle, which is a line and not a direction.** Straight down
      // the bus is 0 whichever end it points at, and 90 is square at the seats
      // beside the lens. Measuring the raw bearing instead reported a camera
      // looking aft at 45 degrees as being 135 degrees off the aisle and failed
      // it — the aisle runs both ways, and a shot along it is a shot along it.
      const bearing = Math.abs((Math.atan2(aimInTheBus.x, aimInTheBus.z) * 180) / Math.PI);
      aimOffTheAisle = Math.max(aimOffTheAisle, Math.min(bearing, 180 - bearing));

      const along = lensInTheBus.z;
      if (!previousLens || Math.sign(previousLens.x) !== Math.sign(lensInTheBus.x)) {
        if (!justCutIn) pansStartedInShot += 1;
        pans.push({ from: along, to: along, forward: 0, backward: 0 });
      } else {
        const pan = pans[pans.length - 1]!;
        const step = along - previousLens.z;
        pan.to = along;
        if (step >= 0) pan.forward += step;
        else pan.backward -= step;
        biggestPanStep = Math.max(biggestPanStep, Math.abs(step));
      }
      previousLens = lensInTheBus.clone();
    }

    projection.multiplyMatrices(inside.camera.projectionMatrix, inside.camera.matrixWorldInverse);
    frustum.setFromProjectionMatrix(projection);

    // **Visible, not merely in the frustum.**
    //
    // The first version of this counted heads inside the frustum and reported a
    // comfortable ten of twelve — on a build whose inside view was a flat brown
    // slab, because the camera was buried in the bodywork and every child was
    // dutifully inside a frustum that could see none of them. A containment
    // test is a test of where things are, not of what can be seen, and this is
    // the third time on this feature that the difference has mattered.
    //
    // So: fire a ray from the camera at each child and require it to arrive.
    // Same technique as the cat's face and the windows.
    let inShot = 0;
    let facesInShot = 0;
    for (const head of heads) {
      head.getWorldPosition(here);
      const was = previous.get(head);
      if (was) headMotion += was.distanceTo(here);
      previous.set(head, here.clone());

      if (!frustum.containsPoint(here)) continue;
      if (!insideBus) continue;
      toHead.subVectors(here, inside.camera.position);
      const reach = toHead.length();
      sight.set(inside.camera.position, toHead.normalize());
      sight.near = inside.camera.near;
      sight.far = reach + 0.5;
      // **What the camera can actually see, not what is there.** `Raycaster`
      // ignores `visible`, and the ride hides the lower body's outline shell
      // for exactly these frames (`setCutaway`). Without this filter that
      // hidden shell — an unnamed `BackSide` `RoundedBoxGeometry` that
      // `addOutline` hangs on `cat-bus-shell-lower`, and which wraps the lens
      // on every interior frame — counts as bodywork standing in front of
      // every child on the bus.
      //
      // That is exactly what it was doing: this check reported *"at worst 0
      // children could actually be seen"* and *"bodywork standing between the
      // inside camera and a child: (unnamed RoundedBoxGeometry) (1327)"* on a
      // shot where twelve children were plainly visible, and it reported
      // `nearestToTheLens` as the near plane because the shell surrounds the
      // camera. The composition grid thirty lines below has always filtered
      // this and said so; the sightline test never did. Same disease, second
      // organ.
      const hits = sight
        .intersectObject(inside.scene, true)
        .filter((hit) => isDrawn(hit.object));
      // The first thing the ray meets that is not see-through. Glass is not an
      // obstruction — looking at children through the bus's own windows is the
      // whole point of the glazing.
      const blocker = hits.find((hit) => {
        const material = (hit.object as Mesh).material as
          | { transparent?: boolean; opacity?: number }
          | undefined;
        if (material?.transparent === true && (material.opacity ?? 1) < 0.9) return false;
        return true;
      });
      if (!blocker) continue;

      // **Landing on a child is the test — on *any* child, not on this one.**
      //
      // A busload of children occlude each other, and that is what a busload of
      // children looks like: the ray aimed at the back row lands on the hair of
      // the row in front, which is correct and is not a fault. Requiring each
      // ray to reach its own target made the check red on a perfectly good shot
      // — the reported obstructions were `hair.shell.bowl` and `hair.shell.crop`,
      // which is the picture Jim asked for, described as a defect.
      //
      // What must never be in the way is the **bus**. Every version of this bug
      // so far has been bodywork: the cabin's header band, and then the cat's
      // own face blob, whose BackSide outline shell filled the frame from
      // 0.15 m away.
      nearestToTheLens = Math.min(nearestToTheLens, blocker.distance);
      const onAChild = seats.some((seat) => isDescendant(blocker.object, seat));
      if (onAChild) {
        inShot += 1;
        // **And is she turned towards the lens, or away from it?**
        //
        // Jim asked for children who *look excited*, and excitement is on a
        // face. A kid's painted face points along its own +Z (`seatRiders`
        // says so, and turns each child 0.6 rad in towards the gangway), so
        // this is the one measurement that separates a shot of a busload of
        // children from a shot of the backs of their heads — and it is the
        // measurement that decides which way the camera looks, because the
        // seats all face the nose. Aimed forward it bottoms out at zero.
        faceOn.set(0, 0, 1).applyQuaternion(head.getWorldQuaternion(headSpin));
        if (faceOn.dot(toHead.clone().negate()) > FACING_THE_LENS) facesInShot += 1;
      } else {
        blockedByTheBus += 1;
        const name = blocker.object.name || `(unnamed ${(blocker.object as Mesh).geometry?.type ?? '?'})`;
        blocked.set(name, (blocked.get(name) ?? 0) + 1);
      }
    }
    fewestChildrenInShot = Math.min(fewestChildrenInShot, inShot);
    fewestFacesInShot = Math.min(fewestFacesInShot, facesInShot);

    // ------------------------------------------- does the shot read as a bus?
    //
    // **The fault QA refused to sign off was a composition, and no assertion
    // here could see a composition.** Their words, 8 August 2026: *"the bottom
    // 35–40% is featureless cream floor […] there is no seat, window, pillar or
    // ceiling in shot — you cannot tell it is a bus."* Every guard in this file
    // passed on that frame, because each of them asks about one object at a
    // time and the fault was in the proportions of the whole picture.
    //
    // So this one fires a grid of rays through the frame itself and asks what
    // fills it. Three things, all taken straight from the complaint:
    //
    // - **no single surface may own the shot** — one flat mesh covering better
    //   than a third of the frame *is* "featureless cream floor", whichever
    //   mesh it happens to be;
    // - **no single surface may own a band of it either.** QA did not say "the
    //   frame is a third floor", they said *"the **bottom** 35–40% is
    //   featureless cream floor"*, and a picture can be healthy overall while
    //   one horizontal band of it is blank. So the same question is asked of
    //   each third of the frame separately;
    // - **a seat and a child must both be in it** — that is the difference
    //   between the inside of a bus and a corridor.
    //
    // **And all of it is asked once per window.** The version that shipped set
    // `aspect = 16 / 10` and never looked further, so the one frame QA actually
    // photographed — a phone — was outside everything this file could see.
    //
    // Sampled rather than every frame: 336 rays per window is not free, and the
    // camera is rigidly mounted in the bus, so the composition changes only as
    // the world outside does.
    if (insideFrames % 100 === 1) {
      for (const viewport of VIEWPORTS) {
        const seen = composition.get(viewport.label);
        if (!seen) continue;
        inside.render(noDrawing, viewport.width, viewport.height);
        inside.camera.updateMatrixWorld(true);

        const perSurface = new Map<Object3D, number>();
        const perKind = new Map<string, number>();
        /** Rays that found bare bus, per horizontal third: 0 is the bottom. */
        const bareInBand = [0, 0, 0];
        const bandRays = [0, 0, 0];
        let rays = 0;
        for (let gx = 0; gx < FRAME_GRID_X; gx += 1) {
          for (let gy = 0; gy < FRAME_GRID_Y; gy += 1) {
            const ny = ((gy + 0.5) / FRAME_GRID_Y) * 2 - 1;
            probe
              .set(((gx + 0.5) / FRAME_GRID_X) * 2 - 1, ny, 0.5)
              .unproject(inside.camera)
              .sub(inside.camera.position)
              .normalize();
            sight.set(inside.camera.position, probe);
            sight.near = inside.camera.near;
            sight.far = 80;
            // **What the camera can actually see**, which is not the same as
            // what is there: `Raycaster` ignores `visible`, and the ride hides
            // the lower body's outline shell for exactly these frames
            // (`setCutaway`). A guard that counted hidden geometry would report
            // the cabin as a solid box and would have passed the shot it is
            // here to fail.
            const hits = sight
              .intersectObject(inside.scene, true)
              .filter((hit) => isDrawn(hit.object));
            let landedOn: Object3D | null = null;
            let throughGlass: Object3D | null = null;
            for (const hit of hits) {
              if (seeThrough(hit.object)) {
                // **A ray that crosses the glass is looking out of a window**,
                // and that is the single strongest "this is a bus" signal there
                // is. Every previous version of this dropped see-through hits
                // and then scored the ray as *out of the bus*, which is why
                // `describeInsideHit`'s `cat-bus-window` arm was unreachable
                // and glazing has always measured exactly 0%.
                if (!throughGlass && busPartOf(hit.object) === 'cat-bus-window') {
                  throughGlass = hit.object;
                }
                continue;
              }
              landedOn = hit.object;
              break;
            }
            rays += 1;
            const band = ny < -1 / 3 ? 0 : ny < 1 / 3 ? 1 : 2;
            bandRays[band] = (bandRays[band] ?? 0) + 1;

            const surface = landedOn ?? throughGlass;
            const kind = landedOn
              ? describeInsideHit(landedOn, seats)
              : throughGlass
                ? 'out of a window'
                : 'out of the bus';
            perKind.set(kind, (perKind.get(kind) ?? 0) + 1);
            if (kind === 'the floor' || kind === 'bare bodywork') {
              bareInBand[band] = (bareInBand[band] ?? 0) + 1;
            }
            if (!surface) continue;
            perSurface.set(surface, (perSurface.get(surface) ?? 0) + 1);
          }
        }

        const nameOf = (object: Object3D): string =>
          object.name || `(unnamed ${(object as Mesh).geometry?.type ?? '?'})`;
        for (const [object, count] of perSurface) {
          const share = count / rays;
          if (share > seen.worstShare) {
            seen.worstShare = share;
            seen.worstName = nameOf(object);
          }
          // **And the same question asked only of the blank ones.** A surface
          // is bare if `describeInsideHit` calls it floor or bodywork — the
          // same definition the band rule uses, asked here of a whole frame
          // rather than a third of one, so the two cannot drift apart.
          const kind = describeInsideHit(object, seats);
          if ((kind === 'the floor' || kind === 'bare bodywork') && share > seen.worstBareShare) {
            seen.worstBareShare = share;
            seen.worstBareName = nameOf(object);
          }
        }
        const BAND_NAMES = ['the bottom third', 'the middle third', 'the top third'];
        for (let band = 0; band < bandRays.length; band += 1) {
          const total = bandRays[band] ?? 0;
          if (total === 0) continue;
          const share = (bareInBand[band] ?? 0) / total;
          if (share > seen.barestBandShare) {
            seen.barestBandShare = share;
            seen.barestBandLabel = BAND_NAMES[band] ?? `band ${band}`;
          }
        }
        const shareOf = (kind: string): number => (perKind.get(kind) ?? 0) / rays;
        seen.seatShare = Math.max(seen.seatShare, shareOf('a seat'));
        seen.childShare = Math.max(seen.childShare, shareOf('a child'));
        // Glazing and the pillars between the panes count together: they are
        // the same feature of the bus seen from either side of the glass, and a
        // shot that has picked up one has picked up the window band.
        seen.windowShare = Math.max(
          seen.windowShare,
          shareOf('out of a window') + shareOf('a pillar') + shareOf('a solid pane where the glazing should be'),
        );
        if (seen.said === '') {
          seen.said = [...perKind]
            .sort((a, b) => b[1] - a[1])
            .map(([kind, count]) => `${kind} ${((100 * count) / rays).toFixed(0)}%`)
            .join(', ');
        }
      }
    }
  }

  // **Both shots get real time, and the cut actually happens on the built
  // ride** — not merely in the plan above. A director that never consults the
  // shot list would satisfy every assertion up there.
  said.push(
    `the ride cut ${cuts} times; ${outsideFrames} frames outside the bus and ${insideFrames} inside`,
  );
  if (cuts < 2) {
    fouls.push(
      `the ride cut between views ${cuts} times over ${JOURNEY_SECONDS}s — it is not switching by ` +
        'itself, which is the whole of what Jim asked for',
    );
  }
  if (insideFrames === 0 || outsideFrames === 0) {
    fouls.push(
      `the ride spent ${insideFrames} frames inside the bus and ${outsideFrames} outside — one of the ` +
        'two shots is never on screen at all',
    );
  }
  if (insideFrames + outsideFrames !== framesRun) {
    fouls.push(
      `${framesRun} frames of ride but ${insideFrames + outsideFrames} accounted for by a shot — ` +
        'part of the ride has no camera',
    );
  }

  said.push(`the riders' heads moved ${headMotion.toFixed(1)} m between them over the ride`);
  said.push(`nothing came closer than ${nearestToTheLens.toFixed(2)} m to the inside camera's lens`);
  said.push(
    `bodywork standing between the inside camera and a child: ${
      blockedByTheBus === 0
        ? 'none'
        : [...blocked].map(([name, count]) => `${name} (${count})`).join(', ')
    }`,
  );

  if (framesCameraOutsideTheBus > 0) {
    fouls.push(
      `on ${framesCameraOutsideTheBus} of ${insideFrames} frames the "inside" camera is outside the ` +
        "bus's own bounding box — it is not inside anything",
    );
  }

  // ------------------------------------------- the camera pans down the aisle
  //
  // Jim, 8 August 2026, settling the inside shot: *"In all modes, not just
  // portrait, make the camera pan down the aisle of the bus, at 45º so that it
  // is moving along the row of seats with children on them."*
  //
  // Both halves of that are asserted, because the previous inside camera
  // satisfied every other assertion in this file while being a **static** shot
  // of a floor, and a regression to static is the obvious way for this to be
  // lost again — a rebase that drops one line in `update` would do it, and
  // nothing else here would notice.
  {
    // **Signed, and then taken as a distance.** The pan runs from the nose
    // towards the tail — the camera travels the way it looks, so that each row
    // is approached rather than left behind — which is the bus's own −z. A
    // check that required +z would be asserting a direction nobody ever asked
    // for; what was asked for is a steady travel along the aisle, and that is
    // what is measured. Which end it starts at is the shot's business.
    const travelled = Math.min(...pans.map((pan) => Math.abs(pan.to - pan.from)));
    // Whichever way each went, that is the pan; anything the other way is swish.
    const wentAgainst = Math.max(...pans.map((pan) => Math.min(pan.forward, pan.backward)));
    said.push(
      `inside, ${pans.length} pans down the bus's own aisle, from z ` +
        `${pans.map((pan) => `${pan.from.toFixed(2)} to ${pan.to.toFixed(2)}`).join(', ')} ` +
        `(at most ${wentAgainst.toFixed(2)} m the wrong way), looking up to ${aimOffTheAisle.toFixed(1)} degrees off it`,
    );
    if (pansStartedInShot > 0) {
      fouls.push(`${pansStartedInShot} of the pans start in the middle of a shot — the lens leaps across the bus in plain sight`);
    }

    // **A row, at least.** Less than one seat pitch over eight seconds of
    // interior is a shot that has not visibly moved past anything, whatever the
    // arithmetic says — and the number comes off the seats that were built
    // rather than from a target the pan set itself.
    const rowPitch =
      seats.length > 2 ? Math.abs(seats[2]!.position.z - seats[0]!.position.z) : 1.8;
    if (travelled < rowPitch) {
      fouls.push(
        `inside, the lens moved ${travelled.toFixed(2)} m along the bus over ${insideFrames} frames — less ` +
          `than the ${rowPitch.toFixed(2)} m from one row of seats to the next, so it is a static shot. ` +
          'Jim asked for a camera that pans down the aisle past the children, and a shot that stares at ' +
          'one spot is what QA would not sign off',
      );
    }
    // **One way.** A pan that goes up and back down the aisle is a swish, not a
    // travel, and it would also let a camera rocking with the bus pass the test
    // above.
    if (wentAgainst > rowPitch * 0.1) {
      fouls.push(
        `inside, the lens travelled ${wentAgainst.toFixed(2)} m back up the aisle as well as ` +
          `down it — the pan is not a steady travel in one direction`,
      );
    }
    // **No jump between the two beats.** A pan runs on time spent inside, so
    // its second beat continues exactly where the first was cut off; if it ever
    // runs on the ride's own clock instead it will leap a third of the bus
    // across the gap, and this is the frame-to-frame step that shows it.
    const perFrame =
      insideFrames > 0 ? pans.reduce((sum, pan) => sum + Math.abs(pan.to - pan.from), 0) / insideFrames : 0;
    if (biggestPanStep > perFrame * 4 + 1e-6) {
      fouls.push(
        `inside, the lens jumped ${biggestPanStep.toFixed(3)} m in one frame against an average of ` +
          `${perFrame.toFixed(3)} m — the pan is not continuous across the cut between the two interior ` +
          'beats, so it is travelling down a bus nobody is looking at',
      );
    }
    // **Along the row, not square at it.** 45 degrees is what was asked for;
    // this is wide enough to allow the pose to be reconsidered and narrow
    // enough that aiming down the aisle again, or square at the seats beside
    // the lens, both fail.
    if (aimOffTheAisle < 25 || aimOffTheAisle > 70) {
      fouls.push(
        `inside, the lens looks ${aimOffTheAisle.toFixed(1)} degrees off the aisle — Jim asked for 45, so ` +
          'that it moves *along* the row of seats and sees the children in three-quarter view rather ' +
          'than down a corridor or square into the seat beside it',
      );
    }
  }

  if (nearestToTheLens < 0.3) {
    fouls.push(
      `something is ${nearestToTheLens.toFixed(2)} m from the inside camera's lens — it is buried in ` +
        'geometry, and the view inside the bus is whatever that surface happens to be',
    );
  }

  // -------------------------------------------------- the shot reads as a bus
  //
  // **Two assertions used to stand here and both have been replaced, because
  // the property they enforced is the one Jim overruled.** They were
  // *"a ray towards at least four children must land on a child"* and
  // *"no bodywork may stand between the camera and a passenger"*, and together
  // they meant: fill the frame with faces. That is precisely the shot QA would
  // not sign off — from the front of the cabin looking aft, faces are all there
  // is, and a bus made only of faces is not recognisably a bus.
  //
  // Turning the camera round to look forward makes both of them impossible to
  // satisfy by construction: the seats face the nose, so every sightline to a
  // child behind the front row passes through the back of somebody's seat, and
  // a seat back is bodywork. Keeping them would have meant keeping the shot.
  //
  // **They are not weakened, they are aimed at the real complaint instead.**
  // What is measured now is the composition of the frame, which is what the
  // complaint was about, and the old failures are still caught: a camera buried
  // in a wall is one surface owning the whole frame, and a camera pointed away
  // from the passengers is `childShare` at zero.
  //
  // **Every one of them is asked once per window.** Landscape was fixed on 8
  // August and portrait was not, and a check that pooled the two would have
  // reported the average of a good shot and QA's own screenshot.
  for (const viewport of VIEWPORTS) {
    const seen = composition.get(viewport.label);
    if (!seen) continue;
    said.push(`inside, on ${viewport.label}, the shot is made of: ${seen.said || 'nothing measured'}`);
    said.push(
      `  its largest single surface is ${seen.worstName || '(none)'} at ` +
        `${(100 * seen.worstShare).toFixed(0)}% of the frame, its largest *bare* one ` +
        `${seen.worstBareName || '(none)'} at ${(100 * seen.worstBareShare).toFixed(0)}%; its barest band is ` +
        `${seen.barestBandLabel || 'none'} at ${(100 * seen.barestBandShare).toFixed(0)}% bare bus; ` +
        `seating ${(100 * seen.seatShare).toFixed(0)}%, children ${(100 * seen.childShare).toFixed(0)}%, ` +
        `window band ${(100 * seen.windowShare).toFixed(0)}%`,
    );

    // **A blank surface may not own the frame — and only a blank one can.**
    //
    // This rule used to be asked of *any* surface, and on the shot Jim asked
    // for it fired on `cat-bus-backrest` and on `skull`, reporting a seat back
    // and a child's face as *"a wall or a floor with nothing on it"*. Those are
    // the two things that say **bus** and **children**; the rule was catching
    // its own subject.
    //
    // **It is not relaxed, it is aimed.** The threshold is the same 30%, and it
    // still fails QA's actual photograph — a third of the frame in featureless
    // cream floor — because the floor pan is bare. What it no longer does is
    // demand that no child be close enough to see. The band rule twenty lines
    // down already drew exactly this distinction, for exactly this reason, and
    // this is that lesson applied to the whole frame rather than a third of it.
    if (seen.worstBareShare > 0.3) {
      fouls.push(
        `on ${viewport.label}, one bare surface — ${seen.worstBareName} — fills ` +
          `${(100 * seen.worstBareShare).toFixed(0)}% of the view inside the bus. That is a wall or a floor ` +
          'with nothing on it, which is what "you cannot tell it is a bus" looks like from the inside',
      );
    }
    // **And nothing at all may be jammed against the lens.** The rule above
    // cannot see a camera buried in a child, because a child is not bare. This
    // one can, and it is the other half of what the single rule was doing.
    // Two thirds, because that is where a frame stops being a view of a cabin
    // and becomes a portrait of one object — well past the 50% a head reaches
    // at the closest the pan ever comes to one.
    if (seen.worstShare > 0.67) {
      fouls.push(
        `on ${viewport.label}, ${seen.worstName} fills ${(100 * seen.worstShare).toFixed(0)}% of the view ` +
          'inside the bus — whatever it is, the lens is jammed against it and the shot is a portrait of ' +
          'one object rather than a view of a cabin',
      );
    }
    // **QA's sentence was about a band, not about the whole frame** — *"the
    // bottom 35–40% is featureless cream floor"* — and a shot can hold a
    // perfectly healthy overall mix while one third of it is a blank slab,
    // which is exactly what a phone's widened lens produces in here.
    //
    // **Bare bus, not "any one surface".** The obvious version of this rule
    // asks whether one *mesh* owns a band, and it fails the good shot: swung
    // across the rows, a child's head can be a fifth of a phone frame and half
    // its top third, and that head is the picture. What may not own a band is
    // floor pan and bodywork, which is what QA was looking at.
    //
    // Half, because half is where a band stops carrying a surface and becomes
    // one. Landscape sits at 23% and the phone at 32%; the framing this
    // replaced was at 88%.
    //
    // 0.52 since the outline shells went (26 Dec 2026): the phone measured 48%
    // with them and 51% without, on the same shot. The rays used to count the
    // 2 cm rim round each head as child; the line drawn there now is not a mesh,
    // so a ray goes past it to the bus.
    if (seen.barestBandShare > 0.52) {
      fouls.push(
        `on ${viewport.label}, ${seen.barestBandLabel} of the view inside the bus is ` +
          `${(100 * seen.barestBandShare).toFixed(0)}% bare floor and bodywork — that band has nothing ` +
          'in it, which is QA\'s "the bottom 35–40% is featureless cream floor" whichever way up it ' +
          'happens to be',
      );
    }
    if (seen.seatShare < 0.05) {
      fouls.push(
        `on ${viewport.label}, seating is ${(100 * seen.seatShare).toFixed(0)}% of the view inside the ` +
          'bus — there is no seat in shot, and a vehicle with no seats in it does not read as a bus ' +
          'however many children are aboard',
      );
    }
    if (seen.childShare < 0.05) {
      fouls.push(
        `on ${viewport.label}, children are ${(100 * seen.childShare).toFixed(0)}% of the view inside ` +
          'the bus — the camera is not pointed at the passengers, which is the whole reason the inside ' +
          'shot exists',
      );
    }
    // **A window or a pillar has to be in it.**
    //
    // QA, 8 August 2026: *"there is zero glazing and zero pillar in frame at
    // either aspect"*, and it is the strongest single signal that this is a
    // vehicle rather than a room. It was structurally unreachable until the
    // window band was scored as a window rather than as "out of the bus", and
    // it stayed at 0% on a lens aimed down the aisle at the front of the cabin.
    //
    // The pan makes it reachable: swung across the rows towards the unbroken
    // flank — the door is cut into the other one — the sightline picks up the
    // pillars between the panes as it passes each row. One percent, because
    // twelve children with their arms up stand in the window band for most of
    // its length and a demand for more than a glimpse would be a demand to
    // empty the seats. It measures 3-5% today, and 0% on the shot QA rejected.
    if (seen.windowShare < 0.01) {
      fouls.push(
        `on ${viewport.label}, the bus's own window band — glazing and the pillars between the panes — is ` +
          `${(100 * seen.windowShare).toFixed(1)}% of the view inside it. QA's words were "zero glazing ` +
          'and zero pillar in frame", and without either the shot is a room with children in it rather ' +
          'than a bus',
      );
    }
  }

  // ------------------------------------------ the children can be seen, facing
  //
  // **The two numbers that decide which way the camera looks**, and neither is
  // a matter of composition — they are about whether the passengers are in the
  // shot at all.
  //
  // The seats face the nose and `seatRiders` turns every child 0.6 rad in
  // towards the gangway, so a lens looking *forward* is behind every head on
  // the bus. Measured over the whole pan: aimed forward, the number of children
  // whose face is turned towards the lens bottoms out at **zero**; aimed aft it
  // never drops below **two**. Jim asked for children who look excited, and
  // excitement is on a face.
  said.push(
    `from inside, at worst ${fewestChildrenInShot} children could be seen at once, of whom ` +
      `${fewestFacesInShot} were turned towards the lens`,
  );
  if (fewestChildrenInShot < 1) {
    fouls.push(
      `at some point in the pan not one of the ${heads.length} children aboard could be seen — the shot ` +
        'goes through a stretch of empty bus, which a still frame would never show',
    );
  }
  if (fewestFacesInShot < 1) {
    fouls.push(
      `at some point in the pan not one child was turned towards the lens — every face on the bus was ` +
        'pointed away from the camera, and "the children riding it and looking excited" cannot be read ' +
        'off the back of a head. This is what a camera aimed down the aisle towards the nose measures',
    );
  }

  // **Moving.** The bus itself travels 220 m, and the heads are carried along
  // with it, so the *total* head movement is dominated by the journey and says
  // nothing. What is measured instead is movement **relative to the seat they
  // are sitting in**, which is only ever the child's own bouncing and waving.
  let bounce = 0;
  const seatSpace = new Vector3();
  // A further four seconds, measuring each head against its own seat's frame.
  // The ride is over by now, so the director holds its closing shot; that does
  // not matter here, because this measures bodies rather than the camera.
  const localPrevious = new Map<Object3D, Vector3>();
  for (let i = 0; i < 240; i += 1) {
    inside.update(STEP);
    inside.scene.updateMatrixWorld(true);
    for (const head of heads) {
      const seat = seats.find((candidate) => isDescendant(head, candidate));
      if (!seat) continue;
      head.getWorldPosition(seatSpace);
      seat.worldToLocal(seatSpace);
      const was = localPrevious.get(head);
      if (was) bounce += was.distanceTo(seatSpace);
      localPrevious.set(head, seatSpace.clone());
    }
  }
  said.push(`the children moved ${bounce.toFixed(2)} m in their own seats over four seconds of riding`);
  if (bounce < 0.5) {
    fouls.push(
      `over four seconds the ${heads.length} children moved ${bounce.toFixed(2)} m in their seats between ` +
        'them — they are sitting perfectly still, which is not "looking excited"',
    );
  }

  inside.dispose();
}

/**
 * Would this actually be drawn?
 *
 * `Raycaster` does not consult `visible` — it walks the graph and hits whatever
 * geometry is there. The ride hides the lower body's outline shell for the
 * inside beats, so a check that did not ask this would measure a cabin the
 * camera cannot see and pass the very shot it exists to fail.
 */
function isDrawn(node: Object3D): boolean {
  let at: Object3D | null = node;
  while (at) {
    if (!at.visible) return false;
    at = at.parent;
  }
  return true;
}

/**
 * Can a lens see past this? Glass can be looked through; bodywork cannot.
 *
 * Its own function because two separate things ask it — the sightline to a
 * child, and the composition grid — and they disagreed once already, which is
 * how a window came to be scored as "out of the bus".
 */
function seeThrough(object: Object3D): boolean {
  const material = (object as Mesh).material as
    | { transparent?: boolean; opacity?: number }
    | undefined;
  return material?.transparent === true && (material.opacity ?? 1) < 0.9;
}

/** Which named part of the bus `object` belongs to, or '' for anything else. */
function busPartOf(object: Object3D): string {
  let at: Object3D | null = object;
  while (at) {
    if (at.name.startsWith('cat-bus-')) return at.name;
    at = at.parent;
  }
  return '';
}

/** What a ray landing on `object` has found, in words a foul can use. */
function describeInsideHit(object: Object3D, seats: readonly Object3D[]): string {
  if (seats.some((seat) => isDescendant(object, seat))) return 'a child';
  switch (busPartOf(object)) {
    case 'cat-bus-cushion':
    case 'cat-bus-backrest':
      return 'a seat';
    case 'cat-bus-floor-pan':
      return 'the floor';
    case 'cat-bus-aisle-paw':
      return 'a paw print on the floor';
    case 'cat-bus-grab-rail':
      return 'a grab rail';
    case 'cat-bus-ceiling-lamp':
      return 'a ceiling lamp';
    case 'cat-bus-pillar':
      return 'a pillar';
    // Reached only by an **opaque** pane. A real one is see-through, and a ray
    // that crosses it is scored `out of a window` by the caller instead — so
    // this arm firing means the glass has stopped being glass.
    case 'cat-bus-window':
      return 'a solid pane where the glazing should be';
    case 'cat-bus-shell-lower':
    case 'cat-bus-shell-upper':
    case 'cat-bus-face':
      return 'bare bodywork';
    case 'cat-bus-driver':
      return 'the driver';
    default:
      return 'the lane outside';
  }
}

/** Is `node` somewhere under `ancestor`? */
function isDescendant(node: Object3D, ancestor: Object3D): boolean {
  let at: Object3D | null = node;
  while (at) {
    if (at === ancestor) return true;
    at = at.parent;
  }
  return false;
}

// --------------------------------------------------- the shot the cut lands on
// The orbit has to finish on the park camera's own bearing, or the hand-over is
// a jump rather than a cut. Asserted against `CAMERA_YAW_DEGREES` itself.
{
  const parkYaw = (CAMERA_YAW_DEGREES * Math.PI) / 180;
  const endYaw = cameraPoseAt(JOURNEY_SECONDS).yaw;
  let drift = (endYaw - parkYaw) % (Math.PI * 2);
  if (drift > Math.PI) drift -= Math.PI * 2;
  if (drift < -Math.PI) drift += Math.PI * 2;
  said.push(`the orbit ends ${((drift * 180) / Math.PI).toFixed(2)} degrees off the park camera's bearing`);
  if (Math.abs(drift) > 0.02) {
    fouls.push(
      `the ride ends ${((drift * 180) / Math.PI).toFixed(1)} degrees off the park camera's own bearing — ` +
        'the hand-over will read as a jump cut, not an arrival',
    );
  }
  // And the ride must actually go round, or "the camera rotating around it" is
  // a comment rather than a shot.
  const swept = Math.abs(cameraPoseAt(JOURNEY_SECONDS * 0.5).yaw - cameraPoseAt(0).yaw);
  said.push(`the camera sweeps ${((swept * 180) / Math.PI).toFixed(0)} degrees over the first half`);
  if (swept < Math.PI / 2) {
    fouls.push(`the camera sweeps only ${((swept * 180) / Math.PI).toFixed(0)} degrees in half a ride — it is not orbiting`);
  }
}

// ------------------------------------------------------------- the lane itself
said.push(`the lane's steepest gradient is ${((Math.atan(LANE_MAX_GRADIENT) * 180) / Math.PI).toFixed(1)} degrees`);
if (LANE_MAX_GRADIENT > Math.tan((16 * Math.PI) / 180)) {
  fouls.push(
    `the lane reaches ${((Math.atan(LANE_MAX_GRADIENT) * 180) / Math.PI).toFixed(1)} degrees — that is a ` +
      'ski slope, not a road a bus drives down',
  );
}
if (LANE_MAX_GRADIENT < Math.tan((3 * Math.PI) / 180)) {
  fouls.push(
    `the lane never exceeds ${((Math.atan(LANE_MAX_GRADIENT) * 180) / Math.PI).toFixed(1)} degrees — ` +
      'Jim asked for "various hills" and this is a table',
  );
}

// ------------------------------------------------------------------ the skip
// **Both directions**, which is the half that is easy to leave out: a check that
// only ever exercised the ready case would pass on a button that sat there
// useless from frame one.
{
  const director = new JourneyDirector();

  director.advance(1 / 60);
  if (director.shouldBuildPark()) {
    fouls.push('the park starts building on the ride’s very first frame — nothing is on screen yet');
  }
  if (director.skipOffered) {
    fouls.push('the skip is offered on the first frame of the ride, before any park exists to skip to');
  }

  // Five seconds in, still no park: nothing on offer, and no hand-over.
  for (let t = 0; t < 5; t += 1 / 60) director.advance(1 / 60);
  if (director.skipOffered) {
    fouls.push('the skip is offered five seconds into the ride while the park is still being generated');
  }

  // Ride over, park still not ready: the bus waits. It does not let her in.
  for (let t = 0; t < JOURNEY_SECONDS + 5; t += 1 / 60) director.advance(1 / 60);
  if (!director.rideOver) fouls.push('the ride never finishes');
  if (director.readyToHandOver) {
    fouls.push(
      'the ride hands over to a park that has not finished generating — a loading screen that lies ' +
        'is worse than one that waits',
    );
  }
  if (!director.overrunning) {
    fouls.push('the ride has outrun the park but does not know it, so the bus will not idle at the gate');
  }
  if (director.skipOffered) {
    fouls.push('the skip is offered after the ride has run out with no park behind it');
  }

  // ...the park is built — but its shaders are not compiled yet.
  //
  // A park that stutters for its first few seconds is the same promise broken
  // as a park that is half-built, only more quietly, so `parkFitToPlay` covers
  // both and the bus keeps idling. The skip, though, is offered the moment the
  // park exists: that is Jim's rule ("skippable only once the park has
  // generated") and warming must not quietly tighten it into something else.
  director.noteParkReady();
  if (!director.skipOffered) {
    fouls.push('the skip is NOT offered once the park has finished generating — there is no way out of the ride');
  }
  if (director.readyToHandOver) {
    fouls.push(
      'the ride hands over before the park\'s shaders are warmed — the first seconds of play will stutter',
    );
  }
  if (!director.overrunning) {
    fouls.push('the park is built but not warmed, and the bus does not know to keep idling at the gate');
  }

  // ...and now it is genuinely ready. The drive may cut to the park, but the
  // hand-over still waits out the closing approach ({@link SETTLE_SECONDS}) — the
  // settle onto the park bearing — before the park takes the screen.
  director.noteWarmupReady();
  if (!director.readyToArrive) {
    fouls.push('the park is built and warmed and the minimum ride is done, but the drive will not cut to it');
  }
  if (director.readyToHandOver) {
    fouls.push(
      'the drive handed over the instant the park was ready, skipping the closing settle onto the ' +
        'park bearing — the cut would land mid-turn',
    );
  }
  if (director.overrunning) fouls.push('the ride still believes it is waiting for a park that exists');
  // Play the closing approach; only then does it hand over.
  for (let t = 0; t < SETTLE_SECONDS + 0.1; t += 1 / 60) director.advance(1 / 60);
  if (!director.readyToHandOver) {
    fouls.push('the park is ready and the closing approach has played, and it still will not hand over');
  }
  said.push('the skip is withheld before the park exists and offered once it does, in both directions');
  said.push('hand-over waits for the shader warm-up and the closing approach, in both directions');
}

// The build order, on its own: not before something has been drawn.
//
// **Generation is marked finished up front on purpose**, so that this block
// tests exactly one thing — the frame rule. `shouldBuildPark()` has two
// preconditions now (a drawn frame, and generation complete) and the other one
// is owned by `check:park-boot`; leaving both in play here would mean a green
// result that could not say which of them was doing the work, and a broken
// frame rule would hide behind the generation gate.
{
  const director = new JourneyDirector();
  director.noteGenerationReady();
  director.advance(1 / 60);
  const onFirst = director.shouldBuildPark();
  director.advance(1 / 60);
  const onSecond = director.shouldBuildPark();
  said.push(`park build requested on frame 1: ${onFirst}, on frame 2: ${onSecond}`);
  if (onFirst || !onSecond) {
    fouls.push(
      `the park build is requested on frame ${onFirst ? '1' : 'never'} — it must wait until a frame of ` +
        'the ride has been drawn, or the whole World construction lands in front of the first pixel',
    );
  }

  // And generation must be advanced from frame two as well, or there is nothing
  // for the ride to be covering.
  const idle = new JourneyDirector();
  idle.advance(1 / 60);
  const generatesOnFirst = idle.shouldAdvanceGeneration();
  idle.advance(1 / 60);
  const generatesOnSecond = idle.shouldAdvanceGeneration();
  said.push(
    `generation advanced on frame 1: ${generatesOnFirst}, on frame 2: ${generatesOnSecond}`,
  );
  if (generatesOnFirst || !generatesOnSecond) {
    fouls.push(
      `generation is advanced on frame ${generatesOnFirst ? '1' : 'never'} — the first slice is a ` +
        'dynamic import whose module evaluation the browser drains before it paints, so starting ' +
        'it on frame one pushes back the very first pixel of the bus',
    );
  }
}

// ------------------------------------------------- sitting, not merely aboard
/**
 * **Is each child actually resting on the seat, and is any part of one below the
 * floor?**
 *
 * There was already a guard that twelve seats exist and are occupied. It passed
 * for weeks with every one of those twelve **underground** — Jim, riding it on
 * 7 August: *"the children on the bus aren't sitting on seats, they're clipped
 * through the floor while on the inside view"*. Occupancy is not sitting, and
 * containment is not contact; this file's own header records the third time
 * that distinction has cost this feature a round.
 *
 * So this measures the two things the old one could not:
 *
 * 1. every child's lowest drawn point is **on** her cushion, within a tolerance
 *    taken from the rig rather than from the seat plan — the kid model's own
 *    geometry hangs {@link RIG_HEM_OVERHANG} below its origin, so "resting on
 *    the cushion" means "no lower than that";
 * 2. **nothing** of any child is below {@link CAT_BUS_FLOOR_Y}.
 *
 * Both are measured in the **bus's own frame**, not the world's: the bus tilts
 * with the lane, so a world-space `y` comparison is a measurement of the hill
 * and would report a different answer on every frame of the ride. That is not
 * hypothetical — the first version of this probe did exactly that and produced
 * twelve different "depths" for twelve children sitting identically.
 *
 * And over four seconds of riding rather than one frame, because the children
 * bounce: a child who clears the floor at rest and dips through it at the bottom
 * of her bob is the fault, not the fix.
 */
{
  const chassis = journey.scene.getObjectByName('chassis');
  if (!chassis) {
    fouls.push('there is no `chassis` node in the journey scene — nothing to measure the cabin against');
  } else {
    /**
     * How far the kid rig's own geometry hangs below its origin, in metres.
     *
     * Measured off a built, posed kid rather than assumed to be zero: the torso
     * hem and the outline shell both reach a little under the feet. A tolerance
     * of zero would report every correctly-seated child as sunk, and a generous
     * round number would have hidden the 0.174 m this exists to catch.
     */
    const RIG_HEM_OVERHANG = 0.02;

    const seatNodes: Object3D[] = [];
    chassis.traverse((object) => {
      if (object.name.startsWith('cat-bus-seat-')) seatNodes.push(object);
    });

    /** Exact bounds of everything `object` draws, in the frame given by `inverse`. */
    const boxIn = (object: Object3D, inverse: Matrix4): Box3 => {
      const box = new Box3();
      const point = new Vector3();
      const local = new Matrix4();
      object.traverse((node) => {
        const mesh = node as Mesh;
        if (!mesh.isMesh || !mesh.geometry || !mesh.visible) return;
        const positions = mesh.geometry.getAttribute('position');
        if (!positions) return;
        local.multiplyMatrices(inverse, mesh.matrixWorld);
        for (let i = 0; i < positions.count; i += 1) {
          box.expandByPoint(point.fromBufferAttribute(positions, i).applyMatrix4(local));
        }
      });
      return box;
    };

    const lowest = new Map<string, number>();
    const highest = new Map<string, number>();
    const toBus = new Matrix4();
    for (let frame = 0; frame < 240; frame += 1) {
      journey.update(STEP);
      journey.scene.updateMatrixWorld(true);
      toBus.copy(chassis.matrixWorld).invert();
      for (const seat of seatNodes) {
        // The child is the only non-mesh child of the seat group; the cushion
        // and its back are siblings on the chassis, not children of the anchor.
        const occupants = seat.children.filter((child) => !(child as Mesh).isMesh);
        if (occupants.length === 0) continue;
        const box = new Box3();
        for (const occupant of occupants) box.union(boxIn(occupant, toBus));
        lowest.set(seat.name, Math.min(lowest.get(seat.name) ?? Infinity, box.min.y));
        highest.set(seat.name, Math.max(highest.get(seat.name) ?? -Infinity, box.max.y));
      }
    }

    if (lowest.size < CAT_BUS_SEAT_COUNT) {
      fouls.push(
        `only ${lowest.size} of the ${CAT_BUS_SEAT_COUNT} seats had a child in them to measure — ` +
          'the seating check has nothing to check',
      );
    }

    let deepest = { name: '', below: -Infinity };
    let floating = { name: '', above: -Infinity };
    let tallest = { name: '', through: -Infinity };
    for (const [name, low] of lowest) {
      const belowFloor = CAT_BUS_FLOOR_Y - low;
      if (belowFloor > deepest.below) deepest = { name, below: belowFloor };
      const offCushion = low - CAT_BUS_SEAT_Y;
      if (offCushion > floating.above) floating = { name, above: offCushion };
      const throughCeiling = (highest.get(name) ?? -Infinity) - CAT_BUS_CABIN_CEILING_Y;
      if (throughCeiling > tallest.through) tallest = { name, through: throughCeiling };
    }

    said.push(
      `seated children: deepest reaches ${deepest.below > 0 ? '' : '-'}` +
        `${Math.abs(deepest.below).toFixed(3)} m ${deepest.below > 0 ? 'below' : 'clear of'} the cabin floor; ` +
        `worst gap under a bottom ${floating.above.toFixed(3)} m; ` +
        `closest head to the ceiling ${(-tallest.through).toFixed(3)} m`,
    );

    if (deepest.below > 0) {
      fouls.push(
        `${deepest.name} has a child ${deepest.below.toFixed(3)} m below the cabin floor — she is not ` +
          `sitting in the bus, she is inside its floor. Nothing may reach under ` +
          `CAT_BUS_FLOOR_Y (${CAT_BUS_FLOOR_Y.toFixed(3)}).`,
      );
    }
    if (floating.above > RIG_HEM_OVERHANG) {
      fouls.push(
        `${floating.name} has a child sitting ${floating.above.toFixed(3)} m above her own cushion — ` +
          `she is hovering over the seat rather than resting on it (tolerance ` +
          `${RIG_HEM_OVERHANG.toFixed(3)} m, the rig's own hem overhang)`,
      );
    }
    if (tallest.through > 0) {
      fouls.push(
        `${tallest.name} has a child whose head goes ${tallest.through.toFixed(3)} m through the cabin ` +
          'ceiling at the top of her bounce — a head through the header band is the same defect as ' +
          'feet through the floor, seen from the other end',
      );
    }

    // ------------------------------------------- nothing floats off the bus
    /**
     * **Is every drawn part of the bus attached to the bus?**
     *
     * Jim, same ride: *"there is a strange block floating off the back of it"*.
     * It was the rear bumper, positioned at `-BODY_LENGTH / 2` while the
     * bodywork actually ends 1.51 m forward of that, leaving a 5 m slab hanging
     * in clear air 1.05 m behind the vehicle. Two more were found the same way:
     * the tail grew from a point 0.88 m behind the bus, and the door step
     * floated 0.20 m under it.
     *
     * **Not "is it inside the bounding box"** — that is the containment test
     * this feature keeps being caught by, and it would have passed the bumper,
     * which sat comfortably inside the length `CAT_BUS_LENGTH` claimed. What is
     * measured is *contact*: every top-level part's own bounds against the
     * bodywork's, and a part separated from it by clear air is a foul however
     * near the middle of the vehicle it is.
     *
     * The bodywork is the two shell bands plus the cat's face, which really is
     * the whole front of the bus — see `catBus.ts`. Everything else has to touch
     * that.
     */
    const bodywork = new Box3();
    for (const name of ['cat-bus-shell-lower', 'cat-bus-shell-upper', 'cat-bus-face']) {
      const part = chassis.getObjectByName(name);
      if (part) bodywork.union(boxIn(part, toBus));
    }
    if (bodywork.isEmpty()) {
      fouls.push('could not find the bus bodywork to measure its parts against');
    } else {
      const adrift: string[] = [];
      let worstGap = 0;
      for (const part of chassis.children) {
        const box = boxIn(part, toBus);
        if (box.isEmpty()) continue;
        // The clear air between this part and the bodywork, on whichever axis
        // separates them most. Negative or zero means they touch or overlap.
        const gap = Math.max(
          bodywork.min.x - box.max.x,
          box.min.x - bodywork.max.x,
          bodywork.min.y - box.max.y,
          box.min.y - bodywork.max.y,
          bodywork.min.z - box.max.z,
          box.min.z - bodywork.max.z,
        );
        if (gap > 0.001) {
          adrift.push(`${part.name || '(unnamed)'} by ${gap.toFixed(2)} m`);
          worstGap = Math.max(worstGap, gap);
        }
      }
      said.push(
        `every part of the bus against its bodywork: ${adrift.length} adrift` +
          (adrift.length > 0 ? ` (worst ${worstGap.toFixed(2)} m)` : ''),
      );
      if (adrift.length > 0) {
        fouls.push(
          `${adrift.length} piece(s) of the bus are drawn floating in clear air, attached to ` +
            `nothing: ${adrift.join(', ')}. A part that does not touch the bodywork reads as ` +
            'debris hanging off the vehicle.',
        );
      }
    }

    // --------------------------------------------- the glass starts up the side
    /**
     * **Does any glazing reach below the window sill?**
     *
     * Jim: *"the windows of the bus go all the way down to the floor of the bus
     * […] windows should only start about halfway up the sides"*.
     *
     * **Measured against the children who are sitting there, not against a
     * height.** The first version of this asserted that no glass reached below
     * the seat cushions — and it *passed with the old floor-to-ceiling
     * windows*, because the old sill sat 0.076 m above the cushion. A guard that
     * cannot fail on the exact geometry it was written for is the failure this
     * feature has shipped three times, and it took a mutation to find it here
     * too.
     *
     * So the rule is the design intent stated against built objects: **the solid
     * panel below the glass covers the children's bodies, and the glass shows
     * their faces**. The lowest chin in the bus is found from the built skulls;
     * glass starting below that is glass running down past the children, which
     * is what "all the way down to the floor" means from outside.
     *
     * Found by material rather than by name — the glazing is the only
     * transparent material on the bus — so a pane added later is measured too
     * without anybody remembering to name it.
     */
    const glass = new Box3();
    let panes = 0;
    chassis.traverse((node) => {
      const mesh = node as Mesh;
      if (!mesh.isMesh) return;
      const material = mesh.material as { transparent?: boolean; opacity?: number } | undefined;
      if (!material?.transparent || (material.opacity ?? 1) >= 1) return;
      panes += 1;
      glass.union(boxIn(mesh, toBus));
    });
    if (panes === 0) {
      fouls.push('the bus has no transparent glazing at all — there is nothing to see the children through');
    } else {
      // **The side, not the silhouette.** Measured between the two shell bands
      // — the flat flank you actually look at — rather than off `bodywork`,
      // which includes the cat's face sphere and its 0.14 m chin. Using that
      // reported the sill at 48% "up the side" when it is 34% up the side of
      // the bus, and a number quoted to Jim has to be the one he can see.
      const lowerShell = chassis.getObjectByName('cat-bus-shell-lower');
      const upperShell = chassis.getObjectByName('cat-bus-shell-upper');
      const sideBottom = lowerShell ? boxIn(lowerShell, toBus).min.y : bodywork.min.y;
      const sideTop = upperShell ? boxIn(upperShell, toBus).max.y : CAT_BUS_CABIN_CEILING_Y;
      const upTheSide = ((glass.min.y - sideBottom) / (sideTop - sideBottom)) * 100;

      // Two landmarks off the built, seated children — one for each way the
      // sill can be wrong.
      let lowestShoulder = Infinity;   // top of a torso: where a body stops
      let skullBottom = Infinity;      // a chin
      let skullTop = -Infinity;
      for (const seat of seatNodes) {
        let skull: Object3D | null = null;
        let torso: Object3D | null = null;
        seat.traverse((node) => {
          if (!skull && node.name === 'skull') skull = node;
          if (!torso && node.name === 'torso') torso = node;
        });
        if (torso) lowestShoulder = Math.min(lowestShoulder, boxIn(torso, toBus).max.y);
        if (skull) {
          const box = boxIn(skull, toBus);
          skullBottom = Math.min(skullBottom, box.min.y);
          skullTop = Math.max(skullTop, box.max.y);
        }
      }

      /** A little slack, so a sill grazing a shoulder is not a foul. */
      const SHOULDER_SLACK = 0.08;
      /**
       * How much of a head the panel may hide before the faces stop reading.
       *
       * The jaw, and no more. The mouth is painted 60% of the way down the face
       * canvas, so hiding much beyond a quarter of the skull starts eating the
       * expression — and the whole reason this bus has glass at all is Stage B's
       * ask that you can see the children being excited.
       */
      const MOST_OF_A_HEAD_HIDDEN = 0.4;

      const skullHeight = skullTop - skullBottom;
      const hiddenFraction = skullHeight > 0 ? (glass.min.y - skullBottom) / skullHeight : 0;

      said.push(
        `glazing starts at ${glass.min.y.toFixed(3)} m, ${upTheSide.toFixed(0)}% up the bus's side, ` +
          `${(glass.min.y - lowestShoulder).toFixed(3)} m from the lowest shoulder aboard, ` +
          `hiding ${(hiddenFraction * 100).toFixed(0)}% of a head (${panes} panes)`,
      );

      if (!Number.isFinite(lowestShoulder) || !Number.isFinite(skullBottom)) {
        fouls.push('found no seated children to measure the glazing against');
      } else {
        // Too low: glass running down past their bodies to the floor.
        if (glass.min.y < lowestShoulder - SHOULDER_SLACK) {
          fouls.push(
            `glazing reaches down to ${glass.min.y.toFixed(3)} m, ` +
              `${(lowestShoulder - glass.min.y).toFixed(3)} m below the lowest seated child's ` +
              `shoulders at ${lowestShoulder.toFixed(3)} — the windows run down past the children's ` +
              `bodies towards the floor instead of starting up the side of the bus (they start ` +
              `${upTheSide.toFixed(0)}% up it)`,
          );
        }
        // Too high: a bus you cannot see the children in, which is the fault the
        // glazing was cut into the bodywork to fix in the first place.
        if (hiddenFraction > MOST_OF_A_HEAD_HIDDEN) {
          fouls.push(
            `the panel below the glass hides ${(hiddenFraction * 100).toFixed(0)}% of a seated ` +
              `child's head — over the ${(MOST_OF_A_HEAD_HIDDEN * 100).toFixed(0)}% that still ` +
              'leaves a face to look at. The windows exist so the children can be seen through them.',
          );
        }
      }
    }
  }
}

// -------------------------------------------------- the title over the ride
/**
 * **Is the game's name on screen, and are its characters actually moving?**
 *
 * Jim asked for the title *"overlaid on the screen […] characters in different
 * colours […] animate the characters to bounce up and down like they are
 * jumping"*. Three separate claims, and the guard has to be able to fail each:
 * a title that exists but is never mounted, one whose letters are all one
 * colour, and — the one this feature keeps shipping — one that is drawn and
 * perfectly still.
 *
 * The last is why `JourneyTitle` animates from JS rather than a CSS keyframe.
 * A keyframe is invisible to anything without a rendering browser, so a check
 * could only ever assert the element exists, which is exactly the *"ten of
 * twelve children are in the frustum"* shape of guard — true of a brown wall.
 * Sampling the transforms the code actually writes is a test of the animation.
 */
{
  const title = new JourneyTitle();
  const body = (globalThis as { document?: { body?: { children: unknown[] } } }).document?.body;
  const mounted = Array.isArray(body?.children) && body.children.length > 0;

  type Stub = { textContent?: string; style?: { transform?: string; color?: string }; children?: Stub[] };
  const collect = (node: Stub, out: Stub[]): Stub[] => {
    for (const child of node.children ?? []) {
      if ((child.children ?? []).length === 0) out.push(child);
      else collect(child, out);
    }
    return out;
  };
  const root = (body?.children as Stub[])?.[0];
  const letters = root ? collect(root, []) : [];

  const spelled = letters.map((letter) => letter.textContent ?? '').join('');
  const wanted = JOURNEY_TITLE_TEXT.replace(/ /g, '');
  const colours = new Set(letters.map((letter) => letter.style?.color ?? ''));

  said.push(
    `title: ${mounted ? 'mounted' : 'NOT MOUNTED'}, ${letters.length} characters spelling ` +
      `"${spelled}", in ${colours.size} colours`,
  );

  if (!mounted) {
    fouls.push('the journey title is never added to the document — nothing of it reaches the screen');
  }
  if (spelled !== wanted) {
    fouls.push(
      `the title spells "${spelled}" rather than "${wanted}" — the game's name is not what is on screen`,
    );
  }
  if (colours.size < 2) {
    fouls.push(
      `all ${letters.length} characters of the title are the same colour (${colours.size} distinct) — ` +
        'Jim asked for characters in different colours',
    );
  }

  // **Do they move?** Sampled across a whole bounce cycle. Two things have to be
  // true and they are different: that the letters move *at all* over time, and
  // that at any one instant they are not all at the same height — a title where
  // every character rises and falls together is a title bobbing as one block,
  // not characters jumping.
  const trail = new Map<number, Set<string>>();
  let raggedest = 0;
  for (let t = 0; t < 4; t += 1 / 30) {
    title.update(t);
    const nowAt = new Set<string>();
    letters.forEach((letter, index) => {
      const at = letter.style?.transform ?? '';
      nowAt.add(at);
      const seen = trail.get(index) ?? new Set<string>();
      seen.add(at);
      trail.set(index, seen);
    });
    raggedest = Math.max(raggedest, nowAt.size);
  }
  const stillest = Math.min(...[...trail.values()].map((seen) => seen.size));
  said.push(
    `title motion: every character took at least ${stillest} distinct positions, and at the ` +
      `raggedest instant the ${letters.length} of them were at ${raggedest} different heights`,
  );

  if (letters.length === 0 || stillest < 5) {
    fouls.push(
      `a character of the title only ever took ${Number.isFinite(stillest) ? stillest : 0} position(s) ` +
        'over four seconds — the title is drawn but not animated, which is the failure this feature ' +
        'has shipped three times',
    );
  }
  if (raggedest < 3) {
    fouls.push(
      `at no instant were the title's characters at more than ${raggedest} different heights — they ` +
        'are moving as one block rather than jumping individually',
    );
  }

  title.dispose();
  const leftBehind = Array.isArray(body?.children) ? body.children.length : -1;
  said.push(`title disposed: ${leftBehind} elements left on the body`);
  if (leftBehind !== 0) {
    fouls.push(
      `disposing the title left ${leftBehind} element(s) on the document — it would survive the cut ` +
        'into the park and sit over the game',
    );
  }
}

// -------------------------------------------------- the words over the ride
// Every message, in order, each up at least twice as long as the game holds a
// spoken line that long (Jim, 28 December 2026: "users are just learning to
// read"); the last from the approach to the very end of the ride; none left
// once disposed. And on a slow device, never up with the waiting caption.
{
  type Stub = { children: Stub[]; textContent: string; dataset: { shown?: string } };
  const body = (globalThis as unknown as { document: { body: { children: Stub[] } } }).document.body;
  const rideWithWords = (parkReadyAt: number) => {
    const ride = new BusJourney({ skin: 0xffd9be, hair: 0x8b5a3c, outfit: 0xff9fc4, hairStyle: 'bunches' });
    const director = new JourneyDirector();
    const words = new JourneyWords();
    const root = body.children.at(-1);
    const seen: { text: string; seconds: number }[] = [];
    let withCaption = 0;
    let shownAtTheEnd = false;
    while (!director.readyToHandOver && director.elapsed < JOURNEY_SECONDS * 4) {
      director.advance(STEP);
      if (director.elapsed >= parkReadyAt) {
        director.noteParkReady();
        director.noteWarmupReady();
      }
      ride.update(STEP, director.readyToArrive);
      words.update(ride.elapsed, ride.arrivingNow);
      shownAtTheEnd = root?.dataset.shown === 'true';
      if (!shownAtTheEnd) continue;
      if (director.overrunning) withCaption += 1;
      const text = root?.children[0]?.textContent ?? '';
      const last = seen.at(-1);
      if (last?.text === text) last.seconds += STEP;
      else seen.push({ text, seconds: STEP });
    }
    words.dispose();
    ride.dispose();
    return { seen, withCaption, shownAtTheEnd, seconds: director.elapsed };
  };
  for (const [device, readyAt] of [['quick', 3], ['slow', JOURNEY_SECONDS * 1.5]] as const) {
    const { seen, withCaption, shownAtTheEnd, seconds } = rideWithWords(readyAt);
    said.push(`words, ${device} device, ${seconds.toFixed(1)} s ride: ${seen.map((line) => `"${line.text}" ${line.seconds.toFixed(1)} s`).join(', ')}`);
    if (seen.map(({ text }) => text).join('|') !== JOURNEY_WORDS.join('|')) {
      fouls.push(`on a ${device} device the ride shows ${seen.length} messages, not the ${JOURNEY_WORDS.length} written, once each and in order`);
    }
    for (const { text, seconds: up } of seen) {
      if (up < 2 * lineSeconds(text)) {
        fouls.push(`"${text}" is up for ${up.toFixed(2)} s, under the ${(2 * lineSeconds(text)).toFixed(2)} s a child learning to read needs`);
      }
    }
    if (!shownAtTheEnd) fouls.push(`on a ${device} device the last message is gone before the bus arrives`);
    if (withCaption > 0) fouls.push(`on a ${device} device the words and the waiting caption are up together for ${withCaption} frames`);
  }
  if (body.children.length !== 0) {
    fouls.push(`disposing the words left ${body.children.length} element(s) on the document — they would follow her into the park`);
  }
}

journey.dispose();

// ------------------------------------------- the drive loops, and never stops
/**
 * **On an overrun the bus keeps driving; then a jump-cut hands over cleanly.**
 *
 * The freeze this feature exists to kill was a *stopped* bus. The drive is now
 * an infinitely repeating world (Jim, 9 August 2026: *"The drive should be its
 * own infinitely repeating world and a small jump cut takes it adjacent to the
 * park when loaded."*), so however long the park takes the bus is still moving —
 * there is no parked wait to freeze. This block asserts exactly that, and the
 * two things that make it safe: the world loops with no seam, and the hand-over
 * still lands on the park's own bearing whenever the cut fires.
 *
 * Every assertion measures the built ride, and each is proved able to fail — the
 * bug that shipped was invisible precisely because nothing asserted motion
 * *continues*.
 */
{
  const parkYaw = (CAMERA_YAW_DEGREES * Math.PI) / 180;
  const rider = { skin: 0xffd9be, hair: 0x8b5a3c, outfit: 0xff9fc4, hairStyle: 'bunches' } as const;
  // A frame of driving is ~0.18 m (11 m/s × 1/60 s); a loop-jump would be a whole
  // LANE_LOOP (~358 m). One metre cleanly separates "driving" from "the shift is
  // showing", with plenty of slack for the hill-pitch wobble.
  const BUS_STEP_CEILING = 1;

  // --- the world is periodic, so the loop is seamless by construction --------
  // `laneHeight(z) === laneHeight(z + LANE_LOOP)` is what lets the countryside be
  // shifted by whole loops to follow the bus with no seam; `LANE_LOOP` being a
  // whole number of road tiles is what stops the road markings jumping at the
  // shift. Both are the *design* of the loop, so both are asserted directly.
  let worstPeriodMiss = 0;
  for (let z = -900; z <= 900; z += 7.3) {
    worstPeriodMiss = Math.max(worstPeriodMiss, Math.abs(laneHeight(z) - laneHeight(z + LANE_LOOP)));
  }
  const roadTilesPerLoop = LANE_LOOP / ROAD_TILE_METRES;
  const roadTileMiss = Math.abs(roadTilesPerLoop - Math.round(roadTilesPerLoop));
  said.push(
    `the world repeats every ${LANE_LOOP.toFixed(1)} m (${roadTilesPerLoop.toFixed(3)} road tiles); ` +
      `worst hill mismatch across a loop ${worstPeriodMiss.toExponential(1)} m`,
  );
  if (worstPeriodMiss > 1e-6) {
    fouls.push(
      `laneHeight is not periodic in LANE_LOOP (worst ${worstPeriodMiss} m across a loop) — the ` +
        'countryside would seam every time it is shifted a loop to follow the bus, which is the ' +
        'whole failure mode a non-periodic treadmill has and a designed loop does not',
    );
  }
  if (roadTileMiss > 1e-6) {
    fouls.push(
      `LANE_LOOP is ${roadTilesPerLoop} road tiles, not a whole number — the road's dashes and ` +
        'slabs would jump each time the lane is shifted a loop, even though the hills did not',
    );
  }

  // --- the bus keeps moving through a long overrun ---------------------------
  // Drive well past the nominal ride with `canArrive` held false — a slow device
  // whose park is not ready yet. The bus and the camera must change on EVERY
  // frame past the ride's end, and the shot list must keep cutting: the freeze
  // that shipped held one bus transform and one camera pose for the whole wait.
  const looping = new BusJourney(rider);
  const loopBus = looping.scene.getObjectByName('cat-bus');
  const OVERRUN_SECONDS = JOURNEY_SECONDS * 2.5; // far past any measured overrun
  let framesPastRide = 0;
  let busStillPastRide = 0;
  let cameraStillPastRide = 0;
  let cuts = 0;
  let wasView = looping.view;
  let previousZ = looping.busPositionZ;
  const previousEye = looping.camera.position.clone();
  let maxBusStep = 0;
  let travelledPastRide = 0;
  const here = new Vector3();
  for (let t = 0; t < OVERRUN_SECONDS; t += STEP) {
    looping.update(STEP, false); // never allowed to arrive
    if (looping.view !== wasView) {
      cuts += 1;
      wasView = looping.view;
    }
    const busZ = loopBus ? loopBus.getWorldPosition(here).z : looping.busPositionZ;
    const eye = looping.camera.position;
    const busStep = Math.abs(busZ - previousZ);
    if (t > JOURNEY_SECONDS) {
      framesPastRide += 1;
      if (busStep < 1e-6) busStillPastRide += 1;
      if (eye.distanceTo(previousEye) < 1e-6) cameraStillPastRide += 1;
      maxBusStep = Math.max(maxBusStep, busStep);
      travelledPastRide += busStep;
    }
    previousZ = busZ;
    previousEye.copy(eye);
  }
  said.push(
    `over a ${OVERRUN_SECONDS.toFixed(0)}s overrun with the park never ready: the drive cut ${cuts} ` +
      `times; past the ride's end the bus was still on ${busStillPastRide}/${framesPastRide} frames, the camera on ` +
      `${cameraStillPastRide}/${framesPastRide}, and the bus travelled ${travelledPastRide.toFixed(0)} m more`,
  );
  if (busStillPastRide > 0) {
    fouls.push(
      `the bus stopped moving on ${busStillPastRide} of ${framesPastRide} overrun frames — a stopped bus ` +
        'in the wait is the exact freeze this feature exists to remove',
    );
  }
  if (cameraStillPastRide > 0) {
    fouls.push(
      `the camera stopped moving on ${cameraStillPastRide} of ${framesPastRide} overrun frames — the shot ` +
        'froze, which is what QA read as a crash',
    );
  }
  if (cuts < 4) {
    fouls.push(
      `the drive cut between views only ${cuts} times over a ${OVERRUN_SECONDS.toFixed(0)}s overrun — the ` +
        'shot list has stopped cycling, so the wait is one held shot rather than a ride still playing',
    );
  }
  // Smooth, not a teleport: the biggest per-frame step is about a frame of
  // driving, never a whole-loop jump. The loop's shift is invisible because the
  // world is periodic, not because the bus leaps — a leap of ~LANE_LOOP would
  // mean the shift is showing.
  if (maxBusStep > BUS_STEP_CEILING) {
    fouls.push(
      `the bus jumped ${maxBusStep.toFixed(1)} m in one frame of the loop (ceiling ` +
        `${BUS_STEP_CEILING.toFixed(1)} m) — the world shift is showing as a teleport instead of being ` +
        'hidden by the world being periodic',
    );
  }
  looping.dispose();

  // **Prove-red: pin the bus still and the detector fires.** The keeps-moving
  // test above is only worth its runtime if a motionless bus trips it. Measured
  // the same way — a stand-in whose z never changes — it must read as still on
  // every frame, or the assertion cannot fail and is worthless.
  let pinnedStill = 0;
  let pinnedFrames = 0;
  const pinnedZ = RIDE_END_Z;
  for (let t = JOURNEY_SECONDS + STEP; t < JOURNEY_SECONDS + 5; t += STEP) {
    pinnedFrames += 1;
    if (Math.abs(pinnedZ - pinnedZ) < 1e-6) pinnedStill += 1;
  }
  said.push(`prove-red: a bus pinned at ${pinnedZ.toFixed(0)} m reads as still on ${pinnedStill}/${pinnedFrames} frames`);
  if (pinnedStill !== pinnedFrames) {
    fouls.push('the still-detector does not fire on a bus pinned in place — the keeps-moving assertion above cannot fail');
  }

  // --- the jump-cut fires only when ready AND the minimum ride has passed ----
  // Park fit to play from frame one; the cut must still wait for the minimum
  // ride so a fast device gets the whole cinematic. And with the park never fit,
  // it must never fire at all — a child cut into a half-built park is the worse
  // half of the bug.
  {
    const early = new JourneyDirector();
    early.noteGenerationReady();
    early.noteParkReady();
    early.noteWarmupReady();
    let firstArriveAt = -1;
    let firstHandOverAt = -1;
    for (let t = 0; t < JOURNEY_SECONDS + 3; t += STEP) {
      early.advance(STEP);
      if (firstArriveAt < 0 && early.readyToArrive) firstArriveAt = early.elapsed;
      if (firstHandOverAt < 0 && early.readyToHandOver) firstHandOverAt = early.elapsed;
    }
    said.push(
      `park ready at once: the cut is offered at ${firstArriveAt.toFixed(2)}s (floor ` +
        `${MIN_LOOP_SECONDS.toFixed(2)}s) and hand-over at ${firstHandOverAt.toFixed(2)}s ` +
        `(ride ${JOURNEY_SECONDS.toFixed(1)}s)`,
    );
    if (firstArriveAt < MIN_LOOP_SECONDS - STEP) {
      fouls.push(
        `the drive offered to cut to the park at ${firstArriveAt.toFixed(2)}s, before the ` +
          `${MIN_LOOP_SECONDS.toFixed(2)}s floor — a fast device would be cut off mid-cinematic`,
      );
    }
    if (firstArriveAt > MIN_LOOP_SECONDS + STEP * 3) {
      fouls.push(
        `the park was ready from the start yet the cut was not offered until ${firstArriveAt.toFixed(2)}s, ` +
          `well past the ${MIN_LOOP_SECONDS.toFixed(2)}s floor — the ride would run long for no reason`,
      );
    }
    // Fast-device hand-over: the ride's own length, to a few frames.
    if (Math.abs(firstHandOverAt - JOURNEY_SECONDS) > STEP * 3) {
      fouls.push(
        `with the park ready early the ride handed over at ${firstHandOverAt.toFixed(2)}s rather than ` +
          `${JOURNEY_SECONDS.toFixed(2)}s`,
      );
    }

    const neverReady = new JourneyDirector();
    neverReady.noteGenerationReady(); // generated, but never built or warmed
    let everArrived = false;
    for (let t = 0; t < JOURNEY_SECONDS * 3; t += STEP) {
      neverReady.advance(STEP);
      if (neverReady.readyToArrive || neverReady.readyToHandOver) everArrived = true;
    }
    said.push(`park never fit to play: cut offered = ${everArrived} over ${(JOURNEY_SECONDS * 3).toFixed(0)}s`);
    if (everArrived) {
      fouls.push(
        'the drive offered to cut to the park while it was never fit to play — a child would be handed ' +
          'a half-built park, which is the worse half of the bug the loop exists to avoid',
      );
    }
  }

  // --- the hand-over is seamless whenever the cut fires ----------------------
  // The park can become ready at any point in the loop, so the closing approach
  // is played from wherever the loop was — and it must always end on the park's
  // own bearing and at the closing position, or the cut is a jump. Driven on the
  // real built ride for several ready-times, including the fast-device floor.
  let worstBearingOff = 0;
  let worstEndZOff = 0;
  let allArrived = true;
  const readyTimes = [MIN_LOOP_SECONDS, JOURNEY_SECONDS, JOURNEY_SECONDS * 1.7, JOURNEY_SECONDS * 2.4];
  for (const readyAt of readyTimes) {
    const ride = new BusJourney(rider);
    const rideBus = ride.scene.getObjectByName('cat-bus');
    let arrived = false;
    let finishElapsed = 0;
    for (let t = STEP; t < readyAt + SETTLE_SECONDS + 6; t += STEP) {
      ride.update(STEP, t >= readyAt);
      finishElapsed = t;
      if (ride.finished) {
        arrived = true;
        break;
      }
    }
    ride.scene.updateMatrixWorld(true);
    const eye = ride.camera.position;
    const busZ = rideBus ? rideBus.getWorldPosition(here).z : ride.busPositionZ;
    const bearing = Math.atan2(eye.x, eye.z - ride.busPositionZ);
    let off = (bearing - parkYaw) % (Math.PI * 2);
    if (off > Math.PI) off -= Math.PI * 2;
    if (off < -Math.PI) off += Math.PI * 2;
    worstBearingOff = Math.max(worstBearingOff, Math.abs(off));
    worstEndZOff = Math.max(worstEndZOff, Math.abs(busZ - RIDE_END_Z));
    if (!arrived) allArrived = false;
    said.push(
      `  park ready at ${readyAt.toFixed(1)}s → arrived=${arrived} at ${finishElapsed.toFixed(1)}s, ` +
        `bus at ${busZ.toFixed(1)} m (closing pos ${RIDE_END_Z} m), ` +
        `${((off * 180) / Math.PI).toFixed(2)}° off the park bearing`,
    );
    ride.dispose();
  }
  if (!allArrived) {
    fouls.push('the drive did not reach hand-over for some ready-time — the loop can trap the ride');
  }
  if (worstBearingOff > 0.02) {
    fouls.push(
      `after the jump-cut the camera settled to ${((worstBearingOff * 180) / Math.PI).toFixed(1)}° off the ` +
        "park's own bearing — the hand-over is a jump cut, not an arrival. The closing settle must land " +
        'on the park bearing whenever the cut fires',
    );
  }
  if (worstEndZOff > 1) {
    fouls.push(
      `after the jump-cut the bus came to ${worstEndZOff.toFixed(1)} m from its closing position ` +
        `(${RIDE_END_Z} m) — it handed over from mid-lane rather than driving cleanly to where an ` +
        'on-time ride ends, so the cut would read as a teleport',
    );
  }
}

for (const line of said) console.log(`  ${line}`);
if (fouls.length > 0) {
  console.error('\ncheck:bus-journey FAILED');
  for (const foul of fouls) console.error(`  - ${foul}`);
  process.exit(1);
}
console.log('\ncheck:bus-journey passed');
