/**
 * **The park map tells the truth about the park.** GitHub issues #234 and #334.
 *
 * ```
 * npm run check:park-map
 * npm run check:park-map -- --mutate=viewport   # prove assertion 1 can fail
 * npm run check:park-map -- --mutate=position   # prove assertion 2 can fail
 * npm run check:park-map -- --mutate=stretch    # prove assertion 3 can fail
 * npm run check:park-map -- --mutate=entrance   # ... at the rides' queues
 * npm run check:park-map -- --mutate=gateway    # ... at the gate and the bus
 * npm run check:park-map -- --mutate=zoom-axis  # prove assertion 5 can fail
 * npm run check:park-map -- --mutate=clamp-loose  # prove assertion 6 can fail
 * npm run check:park-map -- --mutate=clamp-tight  # prove assertion 7 can fail
 * npm run check:park-map -- --mutate=clamp-letterbox # the blank-map bug itself
 * npm run check:park-map -- --mutate=focal        # zoom stops pinning
 * npm run check:park-map -- --mutate=pan-sign     # drag goes the wrong way
 * npm run check:park-map -- --mutate=unturned     # map not turned with the game (assertion 3)
 * npm run check:park-map -- --mutate=child-place  # and child-face, child-indoors, child-names,
 *                                                 # child-over, child-pile, child-portrait (assertion 9)
 * ```
 *
 * #234 is the reason this exists, and it is worth stating exactly, because it
 * is the class of bug a screenshot cannot catch: `ParkMap` sized its viewport
 * to a constant that meant "the edge of the park" when the park was a circle.
 * #115 made the boundary a radius-per-bearing spline running 59.7-101.4 m, the
 * constant stayed at 66 m, and the map quietly clipped roughly 35 m off the
 * park's bulge. Everything still *looked* like a map. Nothing was red.
 *
 * So this measures the map the way the map is actually built — through
 * `outdoorParkMapProjection`, the one function `ParkMap` is allowed to get its
 * viewport from, and `parkMapFeatures`, the one list it draws — against the
 * park `buildHeadlessPark()` really generated. Seven assertions — 1-3 on the
 * default framing, 4-7 once #359 let the child zoom and pan, and the note
 * above `viewSamples` sets out which zoom properties are genuinely falsifiable
 * and which are structural and therefore written down instead of tested:
 *
 * 1. **Nothing is clipped.** Every vertex of `PARK_BOUNDARY.outline()` lands
 *    inside the canvas, at every canvas size from a small phone to a desktop.
 * 2. **Every attraction is where the park put it** — measured, wherever it can
 *    be, against **the object that actually stands in the scene**.
 *
 *    This assertion's comment used to claim its truth positions were "derived
 *    independently" and were "deliberately not a round-trip through the same
 *    list twice". That was **false**, and PR #353's review caught it: every
 *    branch read the same module and the same field `parkMapContent.ts` had
 *    written, so the whole thing was an affine round-trip, exact by
 *    construction — which is exactly why it reported `0.0000` rather than
 *    float noise. It could not have failed, and it did not catch three rides
 *    being drawn up to 22 m from where they stand. A comment asserting the
 *    opposite of what the code does is the disease CLAUDE.md's "a check can
 *    pass without checking anything" section is about, so it is worth being
 *    plain about what each branch is worth now:
 *
 *    - **Anchors** — truth is `scene.getObjectByName('anchor:<id>')`, the real
 *      `Group` the park built, read out of the finished scene graph. This is
 *      genuine independence: `AnchorPlots` positions that group itself, so a
 *      map that picked the wrong field (the entrance rather than the centre,
 *      say — an 8.9-16.9 m error) is caught.
 *    - **The castle** — truth is the `castle-walls` group, the masonry that
 *      actually stands in the park. Deliberately **not** `anchor:building`:
 *      that is the reserved *plot*, and the castle is nudged in from it, so
 *      the two are 3.54 m apart and the plot would be the wrong answer. An
 *      earlier version of this comment lumped the castle in with the anchors
 *      while the code returned `BUILDING_CENTRE` and never touched the scene —
 *      the same over-broad claim, in miniature, caught in re-review. A missing
 *      `castle-walls` now **fails** rather than falling back, because a silent
 *      fallback here restores the vacuous version without changing the output.
 *
 *      **What the scene-graph branches buy, precisely**: they catch the map
 *      reading the wrong *field* — the plot instead of the masonry, the queue
 *      instead of the ride — which is the error that actually happens and the
 *      one no round-trip can see. They do not catch a wrong *constant* shared
 *      by the map and the park alike: if `BUILDING_CENTRE` itself were wrong,
 *      the castle would stand in the wrong place and the map would faithfully
 *      draw it there. That is a different check's job (`check:park`), and the
 *      distinction is worth keeping straight, because "measured against the
 *      scene" sounds like it covers both and does not.
 *    - **The entrance gate** — truth is `park-gate-arch`, the crossbar
 *      `Entrance.ts` stands over the gap in the boundary wall. Genuine
 *      independence, and it earned its keep on the first run: the obvious
 *      name `entrance-arch` is already the castle's own front-door arch, so
 *      the check measured the park gate against the castle and reported the
 *      map 65.65 m out. A real name collision, found by the assertion rather
 *      than by reading.
 *    - **Stalls, the fountain, stations and the cat bus** — truth still comes
 *      from the same owner the content list read, because no
 *      separately-positioned scene object exists to ask. For these the
 *      assertion proves the *projection* round-trips and that every drawn
 *      feature has a real owner and a resolvable id; it does **not**
 *      independently prove the content list chose the right field. Stated
 *      here rather than dressed up.
 *
 *      The cat bus is in this group for a reason peculiar to it: for most of
 *      a save **there is no bus in the world at all**, so there is nothing to
 *      ask. That is also why the map draws the *stop* rather than the vehicle
 *      — see `parkMapContent.ts`'s note on the `catBus` feature.
 * 3. **The map is conformal, and turned the way the game looks.** Between
 *    every pair of features, the bearing on the map matches the bearing the
 *    park camera shows on the screen (its own ground axes, `screenBasis` at
 *    `CAMERA_YAW_DEGREES` — since 16 Dec 2026 the map is turned so up on it is
 *    up on the game's screen), and the map-metres-per-world-metre ratio is the
 *    same for all pairs. That is what "relative position, scale and bearing are
 *    preserved" means as a measurement, and it catches a stretched projection,
 *    or one turned wrongly or not at all (`--mutate=unturned`), which
 *    assertions 1 and 2 both survive.
 *
 *    **Assertion 3 only ever runs on the default framing**, which is why 5
 *    exists. Measured: `--mutate=zoom-axis` (zoom applied to one axis) raises
 *    **180 of the 225 sampled views** — every view except the 45 at zoom 1,
 *    where the shear is exactly a no-op by construction. `180 = 225 - 45` is
 *    the number that demonstrates it.
 *
 *    An earlier version of this note claimed "140 under assertion 5 and zero
 *    under assertion 3". The zero was true but **not evidence**: `zoom-axis`
 *    is only applied inside `projectionForView`, and assertion 3 calls
 *    `projectionFor`, so it could never have seen the mutation whatever the
 *    zoom did. Quoting a number that a wiring detail guaranteed is the same
 *    error as quoting a count you expected rather than the one on screen —
 *    caught in review of #372.
 *
 * ### Thresholds
 *
 * Taken from the game, per CLAUDE.md, never from this file's own convenience:
 *
 * - **Position**: `PLAYER_RADIUS` (0.62 m). A map that puts an attraction
 *   further than the child's own body-width from where it really is has told
 *   her something false about where to walk.
 * - **Clipping**: zero. There is no acceptable amount of park to leave off the
 *   map, so the tolerance is a pixel of float slop and nothing more.
 * - **Bearing**: 0.5°, and **scale spread**: 0.1%. Both are float-noise
 *   allowances on a transform that is exactly uniform when it is right.
 *
 * ### Proving it red
 *
 * Every assertion has a `--mutate` mode that breaks the thing it describes
 * while leaving the rest of the map correct — `viewport` reinstates the 66 m
 * square that caused #234, `clamp-letterbox` reinstates the pan clamp that let
 * a landscape phone be dragged to a completely blank map, `focal` and
 * `pan-sign` break the two gesture formulae, `position` nudges one attraction,
 * `stretch` scales
 * one axis, **`entrance` draws every ride at its queue rather than at the
 * ride** — the exact class of error the vacuous version of assertion 2 could
 * not see and the scene-graph comparison now can — and **`gateway` swaps the
 * entrance arch with the cat bus stop**, the plausible-looking 9 m error at
 * the way in. Each was run and each goes red; the messages are in the PR.
 */

import { CAMERA_YAW_DEGREES, PLAYER_RADIUS } from '../src/core/constants.ts';
import { DEG } from '../src/core/mathUtils.ts';
import { screenBasis } from '../src/core/screenBasis.ts';
import { PARK_BOUNDARY } from '../src/world/boundary.ts';
import { ANCHORS_BY_ID, anchorGroupName, type AnchorId } from '../src/world/anchors.ts';
import { Vector3, type Object3D } from 'three';
import { CASTLE_FLOORS } from '../src/world/building/floors.ts';
import { OutlinedPicture } from '../src/ui/inkOutline.ts';
import { ParkMap } from '../src/ui/ParkMap.ts';
import { NAMES_FROM_ZOOM, NAMES_UNTIL_ZOOM } from '../src/ui/parkMapChildren.ts';
import { minTextPx } from '../src/core/uiScale.ts';
import { headPortrait } from '../src/entities/npc/npcAvatar.ts';
import { BUILDING_CENTRE_X, BUILDING_CENTRE_Z } from '../src/world/building/layout.ts';
import { STALL_PLACEMENTS } from '../src/minigames/stallPlacement.ts';
import { BOOTHLESS_RIDES, parkMapFeatures, type MapFeature } from '../src/ui/parkMapContent.ts';
import {
  MAP_EDGE_MARGIN_M,
  MAP_MAX_ZOOM,
  MAP_MIN_ZOOM,
  PARK_MAP_FRAME,
  clampMapView,
  defaultMapView,
  frameExtent,
  mapFramedExtent,
  outdoorParkMapProjection,
  pannedBy,
  zoomedAboutPoint,
  type MapProjection,
  type MapView,
} from '../src/ui/parkMapProjection.ts';
import {
  ENTRANCE_BUS_DOOR_X,
  ENTRANCE_GATE_X,
  ENTRANCE_GATE_Z,
} from '../src/world/entrance/layout.ts';
import { entranceRoadAt } from '../src/world/entrance/roadRoute.ts';
import { buildHeadlessPark } from './park-harness.mts';
import { overlayElement, setViewport } from './headless-dom.mjs';

// --------------------------------------------------------------- thresholds

/** A map may misplace nothing by more than the width of the child reading it. */
const POSITION_TOLERANCE_M = PLAYER_RADIUS;
/** Clipping allowance: float slop only. There is no acceptable amount. */
const CLIP_TOLERANCE_PX = 0.5;
const BEARING_TOLERANCE_DEG = 0.5;
const SCALE_SPREAD_TOLERANCE = 0.001;

/**
 * Canvas sizes the map is checked at.
 *
 * The map fills a card inside the overlay, so these are representative canvas
 * rectangles rather than device viewports: a small phone in portrait, a phone
 * in landscape, a tablet, and a desktop. A square and both extreme aspect
 * ratios are in here on purpose — framing bugs live at the aspect the author
 * did not try, and #234's viewport was square while the park is not.
 */
const CANVAS_SIZES: readonly (readonly [number, number, string])[] = [
  [320, 380, 'small phone portrait'],
  [700, 300, 'phone landscape'],
  [520, 520, 'square'],
  [900, 620, 'tablet'],
  [1400, 820, 'desktop'],
];

// ------------------------------------------------------------------ mutation

const mutateArg = process.argv.find((a) => a.startsWith('--mutate'));
const mutation = mutateArg ? (mutateArg.split('=')[1] ?? 'position') : null;
const MUTATIONS = [
  'viewport',
  'position',
  'stretch',
  'entrance',
  'gateway',
  'zoom-axis',
  'clamp-loose',
  'clamp-tight',
  'clamp-letterbox',
  'focal',
  'pan-sign',
  'unturned',
  'child-place',
  'child-face',
  'child-indoors',
  'child-names',
  'child-over',
  'child-pile',
  'child-portrait',
] as const;
if (mutation && !MUTATIONS.includes(mutation as (typeof MUTATIONS)[number])) {
  console.error(`Unknown --mutate=${mutation}. Use one of: ${MUTATIONS.join(', ')}.`);
  process.exit(2);
}

/**
 * `--mutate=viewport` reinstates exactly the bug #234 reported: a square
 * viewport of `GARDEN_HALF_SIZE + 4` = 66 m, which was right for a circular
 * park and clips the generated one.
 */
const OLD_CIRCLE_HALF_SIZE = 66;

function projectionFor(width: number, height: number): MapProjection {
  if (mutation === 'viewport') {
    return frameExtent(
      { minX: -OLD_CIRCLE_HALF_SIZE, maxX: OLD_CIRCLE_HALF_SIZE, minZ: -OLD_CIRCLE_HALF_SIZE, maxZ: OLD_CIRCLE_HALF_SIZE },
      width,
      height,
      0,
    );
  }
  if (mutation === 'unturned') {
    // The map as it was before 16 Dec 2026: square to the world, +X across and
    // +Z down, whatever way the game's camera looks. Everything is still on it
    // and in its place — only up on the map is no longer up on the screen.
    return frameExtent(PARK_BOUNDARY.extent, width, height);
  }
  const honest = outdoorParkMapProjection(width, height);
  if (mutation !== 'stretch') return honest;
  // Squash the page's down axis by 4%: bearings shear, distances stop
  // agreeing, and yet every attraction is still comfortably on the map.
  return squashedDown(honest, 0.96);
}

/** `projection` with its canvas `y` squashed by `squash` about its own origin — the shear the mutations below put in. */
function squashedDown(projection: MapProjection, squash: number): MapProjection {
  return {
    ...projection,
    toCanvas: (x, z) => {
      const [px, py] = projection.toCanvas(x, z);
      return [px, projection.originPxY + (py - projection.originPxY) * squash];
    },
    toPlane: (px, py) => projection.toPlane(px, projection.originPxY + (py - projection.originPxY) / squash),
  };
}

/**
 * The projection `outdoorParkMapProjection` builds for a centre, with no
 * clamp — for the clamp mutations, which put in a clamp of their own. Through
 * the map's own turn ({@link PARK_MAP_FRAME}), so they break the clamp and
 * nothing else.
 */
function unclampedProjection(width: number, height: number, zoom: number, centreX: number, centreZ: number): MapProjection {
  const base = outdoorParkMapProjection(width, height);
  const scale = base.scale * zoom;
  const [across, down] = PARK_MAP_FRAME.toFrame(centreX, centreZ);
  const originPxX = base.canvasWidth / 2 - across * scale;
  const originPxY = base.canvasHeight / 2 - down * scale;
  return {
    scale,
    originPxX,
    originPxY,
    canvasWidth: base.canvasWidth,
    canvasHeight: base.canvasHeight,
    turn: base.turn,
    toCanvas: (x, z) => {
      const [u, v] = PARK_MAP_FRAME.toFrame(x, z);
      return [originPxX + u * scale, originPxY + v * scale];
    },
    toPlane: (px, py) => PARK_MAP_FRAME.fromFrame((px - originPxX) / scale, (py - originPxY) / scale),
  };
}

// ------------------------------------------------------- zoom and pan (#359)

/**
 * **What is actually falsifiable once the map zooms, and what is not.**
 *
 * Worth stating before the code, because the obvious extension is a check that
 * cannot fail. `toPlane(toCanvas(p))` is the exact inverse of `toCanvas` for
 * **any** invertible affine map — same closure, same constants — so a
 * "position round-trips at every zoom" assertion would return `0.0000` at
 * every zoom by construction, and running the existing assertion 2 over a grid
 * of twenty views would be the same comparison twenty times rather than
 * twenty comparisons. Assertion 2 is in fact **projection-independent**: it
 * reduces to "the content list agrees with the scene graph", which is a real
 * cross-check and is why it stays, but it learns nothing from zoom. Padding it
 * out would have bought a bigger number and no more truth.
 *
 * Two more properties are **structural, not testable**, and are written down
 * here instead of being asserted:
 *
 * - *What is drawn and what a tap inverts cannot diverge.* `ParkMap` holds one
 *   `MapProjection` per render and both `planeToCanvas` and `canvasToPlane`
 *   delegate to it. There is no second path to compare against, so a check
 *   would be comparing a thing to itself. It is guaranteed by there being one
 *   owner, which is the property to defend in review, not in a test.
 * - *Zoom and pan cannot introduce a second transform.* They are inputs to
 *   `outdoorParkMapProjection`, which multiplies one scale and moves one
 *   origin. Same reason.
 *
 * What genuinely can fail, and is asserted below:
 *
 * 4. **Zoom 1 is exactly the map #353 shipped.** Four review rounds bought that
 *    framing; a default view that quietly differed would regress it.
 * 5. **Uniform scale at every zoom.** Apply zoom per-axis and the park shears —
 *    invisible to a round-trip, caught by measuring x-scale against z-scale.
 * 6. **The clamp never reveals blank paper.** At any zoom, from any centre, the
 *    canvas must stay inside the region zoom 1 frames.
 * 7. **The clamp never strands an attraction.** Every feature must be
 *    reachable — centring on it must actually put it on screen — at every
 *    zoom. A clamp tightened to fix 6 breaks 7, which is exactly why both are
 *    here.
 */

/** Zoom levels sampled. The ends matter most; the middle catches sign errors. */
const ZOOM_SAMPLES = [MAP_MIN_ZOOM, 1.5, 2, 3, MAP_MAX_ZOOM];

/** Float slop for a pixel comparison that is exact when it is right. */
const VIEW_EPSILON_PX = 0.5;

/**
 * The least park the map may show, as a fraction of the canvas.
 *
 * **Derived from measurement with real margin, not chosen as a round number.**
 * The first version was `0.12`, justified by a comment that was true only of
 * the views this file happened to sample — and `viewSamples` was missing NE
 * and SW, which is where the lobed park's emptiest bounding-box corner is. Add
 * those two offsets and change nothing else and the check went **red on
 * correct, unmutated code at 11.8%**. The assertion was passing because of
 * which directions were tried, which is the same defect as the clamp bug it
 * was written to catch, one level down. Caught in review of PR #372.
 *
 * Two independent sweeps of the honest, unmutated code:
 *
 * - the reviewer's: 110 canvas sizes x 1600 views -> worst **7.4%**
 * - mine: 150 canvas sizes x 30,000 views -> worst **9.03%** (360x320, zoom 4,
 *   panned hard NE)
 *
 * The floor is taken from the **lower** of the two, halved: 3%. That is ~2.5x
 * clear of anything correct code produces, so adding a pan direction or a
 * canvas size cannot make it cry wolf — and `--mutate=clamp-letterbox` still
 * reports **0.0%**, so the bug it exists to catch fails it by the entire
 * margin. A check that fires spuriously is one nobody reads.
 *
 * 3-10% is a corner of the blob at maximum zoom and it looks perfectly fine on
 * screen; the property being defended is "never *nothing*", not "always full".
 */
const MIN_LAWN_FRACTION = 0.03;

/**
 * How much of the canvas is inside the real park boundary, by grid sample.
 *
 * Uses `PARK_BOUNDARY.outline()` — the same 512-point polygon the map draws and
 * the terrain is built from — rather than the extent rectangle, so a view
 * parked over the extent's empty corner is correctly counted as blank.
 */
function canvasLawnFraction(
  projection: MapProjection,
  width: number,
  height: number,
): number {
  const steps = 12;
  let inside = 0;
  let total = 0;
  for (let i = 0; i < steps; i += 1) {
    for (let j = 0; j < steps; j += 1) {
      const px = ((i + 0.5) / steps) * width;
      const py = ((j + 0.5) / steps) * height;
      const [wx, wz] = projection.toPlane(px, py);
      total += 1;
      if (pointInPolygon(wx, wz, outline)) inside += 1;
    }
  }
  return total === 0 ? 0 : inside / total;
}

/** Standard ray-crossing test. */
function pointInPolygon(
  x: number,
  z: number,
  polygon: readonly (readonly [number, number])[],
): boolean {
  let hit = false;
  for (let i = 0, j = polygon.length - 1; i < polygon.length; j = i, i += 1) {
    const a = polygon[i] as readonly [number, number];
    const b = polygon[j] as readonly [number, number];
    if (a[1] > z !== b[1] > z && x < ((b[0] - a[0]) * (z - a[1])) / (b[1] - a[1]) + a[0]) {
      hit = !hit;
    }
  }
  return hit;
}

/**
 * A grid of views: every sampled zoom, panned hard to each corner and edge as
 * well as centred. Deliberately asks for centres far outside the legal range —
 * `clampMapView` is the thing under test, so it must be handed values that
 * would break it if it did nothing.
 */
function viewSamples(width: number, height: number): { label: string; view: MapView }[] {
  const base = defaultMapView(width, height);
  const reach = 400; // metres — far beyond any legal pan, on purpose
  const offsets: readonly (readonly [number, number, string])[] = [
    [0, 0, 'centred'],
    [-reach, 0, 'panned west'],
    [reach, 0, 'panned east'],
    [0, -reach, 'panned north'],
    [0, reach, 'panned south'],
    [-reach, -reach, 'panned NW'],
    [reach, reach, 'panned SE'],
    // **NE and SW were missing, and NE is the worst case.** The park is a
    // lobed blob inside a rectangular extent, and its emptiest bounding-box
    // corner is to the north-east — so the two offsets most likely to find a
    // sparse view were the two not sampled. Omitting the worst case is
    // backwards, and it meant assertion 6 passed partly because of which
    // directions were tried rather than because the code cleared the bar.
    // Caught in review of PR #372.
    [reach, -reach, 'panned NE'],
    [-reach, reach, 'panned SW'],
  ];
  const samples: { label: string; view: MapView }[] = [];
  for (const zoom of ZOOM_SAMPLES) {
    for (const [dx, dz, where] of offsets) {
      samples.push({
        label: `zoom ${zoom}x ${where}`,
        view: { zoom, centreX: base.centreX + dx, centreZ: base.centreZ + dz },
      });
    }
  }
  return samples;
}

/**
 * The projection for a view, with `--mutate` applied.
 *
 * `clamp-loose` and `clamp-tight` are applied here rather than inside the
 * module so the honest module stays honest while the check exercises a broken
 * one — the same shape as `viewport` and `stretch` above.
 */
function projectionForView(width: number, height: number, view: MapView): MapProjection {
  if (mutation === 'clamp-loose') {
    // No clamping at all: pan wherever asked, off the park into blank paper.
    return unclampedProjection(width, height, view.zoom, view.centreX, view.centreZ);
  }
  if (mutation === 'clamp-letterbox') {
    // **The exact bug PR #372's review found**, reinstated: clamp against the
    // world rectangle zoom 1 *frames* rather than against the park. Because
    // `frameExtent` fits the smaller axis, that rectangle is mostly empty
    // letterbox on any canvas whose aspect differs from the park's, so at high
    // zoom the view can sit entirely in the blank band.
    //
    // This mutation exists because the assertion that replaced it must be
    // shown to catch it. The *previous* version of assertion 6 measured escape
    // against this same rectangle, so it agreed with this code by construction
    // and reported `0.00 m` while the map went completely blank.
    // Worked across and down the turned page, as the real clamp is.
    const base = outdoorParkMapProjection(width, height);
    const zoom = Math.min(MAP_MAX_ZOOM, Math.max(MAP_MIN_ZOOM, view.zoom));
    const [lminX, lminZ] = PARK_MAP_FRAME.toFrame(...base.toPlane(0, 0));
    const [lmaxX, lmaxZ] = PARK_MAP_FRAME.toFrame(...base.toPlane(base.canvasWidth, base.canvasHeight));
    const halfX = base.canvasWidth / 2 / (base.scale * zoom);
    const halfZ = base.canvasHeight / 2 / (base.scale * zoom);
    const old = (v: number, lo: number, hi: number): number =>
      lo >= hi ? (lo + hi) / 2 : Math.min(hi, Math.max(lo, v));
    const [wantAcross, wantDown] = PARK_MAP_FRAME.toFrame(view.centreX, view.centreZ);
    const [centreX, centreZ] = PARK_MAP_FRAME.fromFrame(
      old(wantAcross, lminX + halfX, lmaxX - halfX),
      old(wantDown, lminZ + halfZ, lmaxZ - halfZ),
    );
    return unclampedProjection(width, height, zoom, centreX, centreZ);
  }
  if (mutation === 'clamp-tight') {
    // Zoom, but never pan: the centre is pinned to the default framing, so
    // anything not near the middle of the park can never be brought on screen.
    const base = defaultMapView(width, height);
    return outdoorParkMapProjection(width, height, { ...base, zoom: view.zoom });
  }
  const honest = outdoorParkMapProjection(width, height, view);
  if (mutation !== 'zoom-axis') return honest;
  // Zoom applied to one axis only. At zoom 1 this is a no-op, so the check
  // stays green on the default framing and goes red only once the child zooms
  // — which is precisely the bug a zoom-1-only check could not see.
  return squashedDown(honest, 1 / view.zoom ** 0.5);
}

/**
 * `zoomedAboutPoint` and `pannedBy` under mutation.
 *
 * **These are separate derived formulae, not the one affine map**, which is
 * why they get real assertions rather than the "structural, cannot drift"
 * note that covers `toCanvas`/`toPlane`. PR #372's review proved the point by
 * gutting the focal pinning and, separately, flipping the pan sign: the map
 * zoomed about the wrong point and dragged the wrong way, and
 * `check:park-map` stayed **fully green** both times. My own vacuity argument
 * was right about the round-trip and wrong about these two, and this is where
 * the distinction actually had to be drawn.
 */
function zoomAboutUnderTest(
  view: MapView,
  nextZoom: number,
  focalPxX: number,
  focalPxY: number,
  width: number,
  height: number,
): MapView {
  if (mutation === 'focal') {
    // Ignore the focal point: zoom about the canvas centre, so whatever the
    // child was pinching on slides away under her fingers.
    return clampMapView({ ...view, zoom: nextZoom }, width, height);
  }
  return zoomedAboutPoint(view, nextZoom, focalPxX, focalPxY, width, height);
}

function panUnderTest(
  view: MapView,
  dxPx: number,
  dyPx: number,
  width: number,
  height: number,
): MapView {
  // Drag the map the wrong way — the single most likely sign error here.
  if (mutation === 'pan-sign') return pannedBy(view, -dxPx, -dyPx, width, height);
  return pannedBy(view, dxPx, dyPx, width, height);
}

// --------------------------------------------------------------- the park

const park = buildHeadlessPark();
const fountain = park.world.fountain;
const stations = park.world.train.stations.map((station) => ({
  id: `station:${station.name}`,
  x: station.standX,
  z: station.standZ,
}));

const features = (() => {
  const list = parkMapFeatures({
    stations,
    fountain: { x: fountain.centre.x, z: fountain.centre.z },
    cruiserStation: park.world.coaster.stationAt(),
    railRaceStation: park.world.railRace.stationAt(),
    balloonDeck: park.world.balloon ? { x: park.world.balloon.site.x, z: park.world.balloon.site.z } : null,
    picnicArea: park.world.fireworks?.area.middle ?? null,
  });
  if (mutation !== 'position') return list;
  // Nudge exactly one attraction 3 m east — a plausible-looking map with one
  // ride in the wrong place, which is the failure this assertion is for.
  const victim = list.find((f) => f.kind === 'stall') ?? list[0];
  return list.map((f) => (f === victim ? { ...f, x: f.x + 3 } : f));
})();

// `--mutate=entrance`: every ride drawn at its path entrance instead of at
// itself. Applied after the list is built, so it exercises assertion 2's
// scene-graph branch specifically.
// `--mutate=gateway`: the gate and the cat bus swapped. This is the mistake
// that is easy to make by eye — they are 9 m apart on the same axis and both
// "at the entrance", so a map that drew the arch on the kerb and the bus in the
// gateway would look entirely plausible and be wrong by 9 m, fourteen times the
// tolerance. Exercises both new branches of assertion 2 at once: the gate's
// against the arch standing in the scene, the bus's against `layout.ts`.
function swapGateAndBus(list: readonly MapFeature[]): readonly MapFeature[] {
  const gate = list.find((f) => f.kind === 'gate');
  const bus = list.find((f) => f.kind === 'catBus');
  if (!gate || !bus) {
    console.error('--mutate=gateway: no gate or cat bus on the map to swap.');
    process.exit(2);
  }
  return list.map((f) => {
    if (f === gate) return { ...f, x: bus.x, z: bus.z };
    if (f === bus) return { ...f, x: gate.x, z: gate.z };
    return f;
  });
}

const checkedFeatures = mutation === 'entrance'
  ? features.map((f) => {
      if (f.kind !== 'anchor') return f;
      const anchor = ANCHORS_BY_ID[f.id as keyof typeof ANCHORS_BY_ID];
      return anchor ? { ...f, x: anchor.entrance[0], z: anchor.entrance[1] } : f;
    })
  : mutation === 'gateway'
    ? swapGateAndBus(features)
    : features;

/**
 * Where each feature really is, re-derived from the module that owns it rather
 * than read back out of the list under test. See assertion 2's note above:
 * this independence is the whole reason the assertion can fail.
 */
function scenePosition(name: string): readonly [number, number] | null {
  const object = park.scene.getObjectByName(name);
  if (!object) return null;
  object.updateWorldMatrix(true, false);
  const world = new Vector3();
  object.getWorldPosition(world);
  return [world.x, world.z];
}

function truePosition(feature: MapFeature): readonly [number, number] | null {
  if (feature.kind === 'castle') {
    // The masonry, not the plot — see the note on assertion 2 above.
    //
    // **No `??` fallback here, deliberately.** Falling back to
    // `BUILDING_CENTRE` would turn this branch back into the round-trip it
    // used to be, silently: the assertion would still print `0.0000` and still
    // prove nothing, which is the exact failure mode review caught the first
    // time. A missing `castle-walls` is a real problem — the castle did not
    // build, or was renamed — so it is a failure, loudly, with the name in it.
    const walls = scenePosition('castle-walls');
    if (!walls) {
      failures.push(
        'NO SCENE OBJECT "castle-walls": the castle\'s masonry is not in the built ' +
          'scene, so assertion 2 cannot measure the castle against anything ' +
          'independent. Either the castle failed to build or the group was renamed — ' +
          `do not fall back to BUILDING_CENTRE (${BUILDING_CENTRE_X.toFixed(2)}, ` +
          `${BUILDING_CENTRE_Z.toFixed(2)}), which is the plot and 3.54 m from the walls.`,
      );
      return null;
    }
    return walls;
  }
  if (feature.kind === 'anchor') {
    // The real Group `AnchorPlots` put in the scene, read out of the finished
    // scene graph — genuinely independent of the table `parkMapContent.ts`
    // read. This is the branch that can actually fail.
    const scene = scenePosition(anchorGroupName(feature.id as AnchorId));
    if (scene) return scene;
    const anchor = ANCHORS_BY_ID[feature.id as keyof typeof ANCHORS_BY_ID];
    return anchor ? anchor.position : null;
  }
  if (feature.kind === 'stall') {
    const placement = STALL_PLACEMENTS[feature.id as keyof typeof STALL_PLACEMENTS];
    return placement ? placement.position : null;
  }
  if (feature.kind === 'ride') {
    // The station model as it stands in the finished scene graph
    // (`coaster/stationBuild.ts` names it), not the pose the map was handed.
    if (feature.id === 'railRace') return scenePosition('railRace:station');
    if (feature.id === 'hotAirBalloon') return scenePosition('hotAirBalloon:deck');
    if (feature.id === 'fireworks') {
      // The middle of the tables standing in the finished scene.
      const tables: Object3D[] = [];
      park.scene.traverse((node) => void (node.name === 'fireworksPicnic:table' && tables.push(node)));
      if (tables.length === 0) return null;
      return [tables.reduce((sum, table) => sum + table.position.x, 0) / tables.length, tables.reduce((sum, table) => sum + table.position.z, 0) / tables.length];
    }
    return scenePosition('skyCruiser:station');
  }
  if (feature.kind === 'fountain') return [fountain.centre.x, fountain.centre.z];
  if (feature.kind === 'station') {
    const station = stations.find((s) => s.id === feature.id);
    return station ? [station.x, station.z] : null;
  }
  if (feature.kind === 'gate') {
    // The arch that actually stands in the park, read out of the finished
    // scene graph: `Entrance.ts` builds a half-torus crossbar spanning the
    // opening and centred on it, and names it `park-gate-arch` for this. Real
    // independence, like `castle-walls` — a map that drew the gate at the bus
    // stop, at the shelter or at the wall's radius rather than at the gap in
    // it is caught here.
    //
    // **No `??` fallback, and this branch is where that matters most.**
    // `[ENTRANCE_GATE_X, ENTRANCE_GATE_Z]` is byte-identical to the scene
    // value, so a fallback would make a rename completely invisible: the
    // assertion would go on printing `0.0000` while measuring the constant
    // against itself. A rename is not hypothetical here — naming this
    // `entrance-arch` collided with the castle's own front-door arch and had
    // to be changed, which is precisely the event a silent fallback hides.
    const arch = scenePosition('park-gate-arch');
    if (!arch) {
      failures.push(
        'NO SCENE OBJECT "park-gate-arch": the entrance arch is not in the built ' +
          'scene, so assertion 2 cannot measure the gate against anything independent. ' +
          'Either the entrance failed to build or the crossbar was renamed — do not ' +
          `fall back to ENTRANCE_GATE_X/Z (${ENTRANCE_GATE_X.toFixed(2)}, ` +
          `${ENTRANCE_GATE_Z.toFixed(2)}), which is the very constant under test.`,
      );
      return null;
    }
    return arch;
  }
  if (feature.kind === 'catBus') {
    // Truth is `layout.ts`, the same owner the content list read — the honest
    // status, stated rather than dressed up, exactly as for stalls and
    // stations above.
    //
    // **There is no scene object to ask, and that is the point of the
    // feature.** `Entrance.ts` builds the arrival only when one is due, and
    // disposes the bus once it has driven off past `ENTRANCE_BUS_VANISH_X`, so
    // for most of a save no bus exists anywhere in the world. The map
    // therefore marks the *stop* — where the bus's door comes to rest, dead in
    // front of the gate — which is permanent and owned. See the note on the
    // `catBus` feature in `parkMapContent.ts`.
    //
    // So this branch proves the projection round-trips and that the drawn bus
    // is at the stop `layout.ts` names; it does not independently prove that
    // the stop is the right field to have chosen. What it does catch is drift:
    // move `ENTRANCE_BUS_STOP_Z` or the kerb and leave the map behind, and
    // this goes red.
    return [ENTRANCE_BUS_DOOR_X, entranceRoadAt(0).z];
  }
  return null;
}

// ------------------------------------------------------------- assertions

const failures: string[] = [];
const notes: string[] = [];

// --- 1. nothing is clipped ---------------------------------------------------

const outline = PARK_BOUNDARY.outline();
let worstClipPx = 0;
let worstClipWhere = '';
for (const [width, height, name] of CANVAS_SIZES) {
  const projection = projectionFor(width, height);
  let worstHere = 0;
  for (const [wx, wz] of outline) {
    const [px, py] = projection.toCanvas(wx, wz);
    // How far outside the canvas rect this vertex fell, in pixels.
    const over = Math.max(-px, px - width, -py, py - height, 0);
    if (over > worstHere) worstHere = over;
  }
  const overMetres = worstHere / projection.scale;
  if (worstHere > worstClipPx) {
    worstClipPx = worstHere;
    worstClipWhere = `${name} ${width}x${height}`;
  }
  if (worstHere > CLIP_TOLERANCE_PX) {
    failures.push(
      `CLIPPED on ${name} (${width}x${height}): the park's outline falls up to ` +
        `${worstHere.toFixed(1)} px (${overMetres.toFixed(1)} m) outside the map canvas. ` +
        `The boundary runs ${minRadius(outline).toFixed(1)}-${PARK_BOUNDARY.maxRadius.toFixed(1)} m ` +
        `and spans x ${PARK_BOUNDARY.extent.minX.toFixed(1)}..${PARK_BOUNDARY.extent.maxX.toFixed(1)}, ` +
        `z ${PARK_BOUNDARY.extent.minZ.toFixed(1)}..${PARK_BOUNDARY.extent.maxZ.toFixed(1)} m.`,
    );
  }
}
notes.push(
  `boundary coverage: worst overshoot ${worstClipPx.toFixed(2)} px` +
    (worstClipWhere ? ` (${worstClipWhere})` : '') +
    `, across ${CANVAS_SIZES.length} canvas sizes x ${outline.length} vertices`,
);

// --- 2. every attraction is where the park put it ---------------------------

// Every boothless ride the park built is on the map. They have no booth for the
// stall list to bring in, so each one is on the map only because it is passed
// in by hand — and the Rail Race and the balloon were on no map at all until
// 24 Dec 2026 for exactly that reason. Asked of the scene, not of the facts.
const RIDE_SCENE_NAMES: Record<(typeof BOOTHLESS_RIDES)[number], string> = {
  skyCruiser: 'skyCruiser:station',
  railRace: 'railRace:station',
  hotAirBalloon: 'hotAirBalloon:deck',
  fireworks: 'fireworksPicnic:table',
};
for (const id of BOOTHLESS_RIDES) {
  const built = park.scene.getObjectByName(RIDE_SCENE_NAMES[id]) !== undefined;
  const drawn = features.some((feature) => feature.kind === 'ride' && feature.id === id);
  if (built && !drawn) failures.push(`RIDE MISSING FROM THE MAP: the park built "${id}" (${RIDE_SCENE_NAMES[id]}) but the map draws no picture of it.`);
  if (!built) process.stderr.write(`  note: this park has no ${id}, so its place on the map is not measured\n`);
}

let worstPositionM = 0;
let worstPositionId = '';
for (const [width, height, name] of CANVAS_SIZES) {
  const projection = projectionFor(width, height);
  for (const feature of checkedFeatures) {
    const truth = truePosition(feature);
    if (!truth) {
      failures.push(`NO TRUTH SOURCE for map feature "${feature.id}" (${feature.kind}).`);
      continue;
    }
    const [px, py] = projection.toCanvas(feature.x, feature.z);
    const [backX, backZ] = projection.toPlane(px, py);
    const error = Math.hypot(backX - truth[0], backZ - truth[1]);
    if (error > worstPositionM) {
      worstPositionM = error;
      worstPositionId = `${feature.id} (${feature.kind}) on ${name}`;
    }
    if (error > POSITION_TOLERANCE_M) {
      failures.push(
        `MISPLACED "${feature.id}" (${feature.kind}) on ${name} ${width}x${height}: the map draws it at ` +
          `(${backX.toFixed(2)}, ${backZ.toFixed(2)}) m but the park put it at ` +
          `(${truth[0].toFixed(2)}, ${truth[1].toFixed(2)}) m — out by ${error.toFixed(2)} m, ` +
          `tolerance ${POSITION_TOLERANCE_M.toFixed(2)} m (PLAYER_RADIUS).`,
      );
    }
  }
}
notes.push(
  `position fidelity: ${checkedFeatures.length} features, worst error ${worstPositionM.toFixed(4)} m` +
    (worstPositionId ? ` (${worstPositionId})` : '') +
    `, tolerance ${POSITION_TOLERANCE_M.toFixed(2)} m`,
);

// --- 3. the map is conformal, and turned the way the game looks ------------
//
// **Up the game's screen is up the map** (Jim, 16 Dec 2026: *"the orientation
// of the map doesn't match the game, it needs to be rotated to the closest
// match to the isometric-ish perspecitve"*). So a bearing between two things
// is compared not with its world bearing but with where the park camera puts
// that direction on the screen — the camera's own ground axes, from
// `screenBasis` at `CAMERA_YAW_DEGREES`, worked here rather than read back off
// the map's frame, so a map turned the wrong way (or not at all:
// `--mutate=unturned`) is measured against the game and not against itself.

/** A world direction `(dx, dz)` as the park camera shows it: `(right, down)` on the screen. */
const cameraAxes = screenBasis(CAMERA_YAW_DEGREES * DEG);
function onTheGameScreen(dx: number, dz: number): readonly [number, number] {
  return [dx * cameraAxes.rightX + dz * cameraAxes.rightZ, -(dx * cameraAxes.upX + dz * cameraAxes.upZ)];
}

{
  const projection = projectionFor(900, 620);
  let worstBearingDeg = 0;
  let worstBearingPair = '';
  let minRatio = Infinity;
  let maxRatio = 0;
  for (let i = 0; i < checkedFeatures.length; i += 1) {
    for (let j = i + 1; j < checkedFeatures.length; j += 1) {
      const a = checkedFeatures[i] as MapFeature;
      const b = checkedFeatures[j] as MapFeature;
      const worldDist = Math.hypot(b.x - a.x, b.z - a.z);
      if (worldDist < 1) continue; // two things all but on top of each other
      const [ax, ay] = projection.toCanvas(a.x, a.z);
      const [bx, by] = projection.toCanvas(b.x, b.z);
      const mapDist = Math.hypot(bx - ax, by - ay);
      const ratio = mapDist / worldDist;
      if (ratio < minRatio) minRatio = ratio;
      if (ratio > maxRatio) maxRatio = ratio;

      const [screenAcross, screenDown] = onTheGameScreen(b.x - a.x, b.z - a.z);
      const worldBearing = Math.atan2(screenDown, screenAcross);
      const mapBearing = Math.atan2(by - ay, bx - ax);
      let diff = Math.abs(worldBearing - mapBearing) % (Math.PI * 2);
      if (diff > Math.PI) diff = Math.PI * 2 - diff;
      const diffDeg = (diff * 180) / Math.PI;
      if (diffDeg > worstBearingDeg) {
        worstBearingDeg = diffDeg;
        worstBearingPair = `${a.id} -> ${b.id}`;
      }
    }
  }
  const spread = maxRatio > 0 ? (maxRatio - minRatio) / maxRatio : 0;
  if (worstBearingDeg > BEARING_TOLERANCE_DEG) {
    failures.push(
      `BEARING WRONG: ${worstBearingPair} runs ${worstBearingDeg.toFixed(2)}° apart on the map ` +
        `from the way the game's camera shows it (yaw ${CAMERA_YAW_DEGREES}°, tolerance ${BEARING_TOLERANCE_DEG}°). ` +
        `The map is sheared, or not turned the way the game looks, so up on the map is not up on the screen.`,
    );
  }
  if (spread > SCALE_SPREAD_TOLERANCE) {
    failures.push(
      `SCALE NOT UNIFORM: map pixels per world metre ranges ${minRatio.toFixed(4)}..${maxRatio.toFixed(4)} ` +
        `across feature pairs — a spread of ${(spread * 100).toFixed(2)}%, tolerance ` +
        `${(SCALE_SPREAD_TOLERANCE * 100).toFixed(2)}%. Distances on this map are not comparable.`,
    );
  }
  notes.push(
    `conformality and turn: worst bearing error against the game's screen ${worstBearingDeg.toFixed(3)}° (camera yaw ${CAMERA_YAW_DEGREES}°), ` +
      `scale spread ${(spread * 100).toFixed(3)}% over ${checkedFeatures.length} features`,
  );
}

// --- 4. zoom 1 is exactly the map that shipped ------------------------------

{
  for (const [width, height, name] of CANVAS_SIZES) {
    const shipped = outdoorParkMapProjection(width, height);
    const viaView = projectionForView(width, height, defaultMapView(width, height));
    const drift = Math.max(
      Math.abs(shipped.scale - viaView.scale) * 100,
      Math.abs(shipped.originPxX - viaView.originPxX),
      Math.abs(shipped.originPxY - viaView.originPxY),
    );
    if (drift > VIEW_EPSILON_PX) {
      failures.push(
        `DEFAULT VIEW DRIFTED on ${name} ${width}x${height}: the map at zoom 1 no longer ` +
          `matches the projection with no view at all — scale ${viaView.scale.toFixed(4)} vs ` +
          `${shipped.scale.toFixed(4)}, origin (${viaView.originPxX.toFixed(1)}, ` +
          `${viaView.originPxY.toFixed(1)}) vs (${shipped.originPxX.toFixed(1)}, ` +
          `${shipped.originPxY.toFixed(1)}). Zoom must not change the framing four review ` +
          'rounds settled on (#334/#234).',
      );
    }
  }
  notes.push(`zoom-1 equivalence: default view matches the shipped framing at all ${CANVAS_SIZES.length} sizes`);
}

// --- 5, 6, 7. the map holds together at every zoom and pan -------------------

{
  let worstSpread = 0;
  let worstSpreadWhere = '';
  let worstLawnFraction = 1;
  let worstLawnWhere = '';
  let worstStrandedPx = 0;
  let worstStrandedWhere = '';
  let viewsChecked = 0;

  for (const [width, height, name] of CANVAS_SIZES) {
    for (const { label, view } of viewSamples(width, height)) {
      const projection = projectionForView(width, height, view);
      viewsChecked += 1;

      // --- 5. uniform scale. Measured per axis of the page from the
      // projection itself, which is what a per-axis zoom breaks and a
      // round-trip cannot see: how many metres 100 px across and 100 px down
      // cover. (Per page axis, not per world axis: the map is turned, and a
      // squash down the page shortens world X and Z alike.)
      const [ox, oz] = projection.toPlane(0, 0);
      const [ax, az] = projection.toPlane(100, 0);
      const [dx, dz] = projection.toPlane(0, 100);
      const pxPerMetreX = 100 / Math.hypot(ax - ox, az - oz);
      const pxPerMetreZ = 100 / Math.hypot(dx - ox, dz - oz);
      const spread =
        Math.max(pxPerMetreX, pxPerMetreZ) > 0
          ? Math.abs(pxPerMetreX - pxPerMetreZ) / Math.max(pxPerMetreX, pxPerMetreZ)
          : 0;
      if (spread > worstSpread) {
        worstSpread = spread;
        worstSpreadWhere = `${name} ${label}`;
      }
      if (spread > SCALE_SPREAD_TOLERANCE) {
        failures.push(
          `SCALE NOT UNIFORM at ${label} on ${name} ${width}x${height}: ` +
            `${pxPerMetreX.toFixed(4)} px/m across but ${pxPerMetreZ.toFixed(4)} px/m down — ` +
            `a spread of ${(spread * 100).toFixed(2)}%, tolerance ` +
            `${(SCALE_SPREAD_TOLERANCE * 100).toFixed(2)}%. The park shears as it zooms.`,
        );
      }

      // --- 6. THE CHILD CAN ALWAYS SEE SOME PARK.
      //
      // **This measures the outcome, not the rule**, and that distinction is
      // the whole reason it was rewritten. The first version compared the
      // visible rectangle against the region zoom 1 frames — the same
      // rectangle `clampMapView` was clamping to — so it agreed with the code
      // by construction and reported `0.00 m` while an 844x390 landscape phone
      // at zoom 4 could be dragged to a **completely blank** map. It was not
      // vacuous (`clamp-loose` was honestly red) but it measured the wrong
      // region, and it permitted exactly the outcome its own failure string
      // described. Found in review of PR #372.
      //
      // So: sample the canvas on a grid and ask how much of it is inside the
      // real `PARK_BOUNDARY` polygon. A clamp that lets the view slide into
      // the letterbox fails this no matter which rectangle it clamped to,
      // because the question is now "is there park on screen" rather than "did
      // the clamp obey itself".
      const lawn = canvasLawnFraction(projection, width, height);
      if (lawn < worstLawnFraction) {
        worstLawnFraction = lawn;
        worstLawnWhere = `${name} ${label}`;
      }
      if (lawn < MIN_LAWN_FRACTION) {
        failures.push(
          `BLANK MAP at ${label} on ${name} ${width}x${height}: only ` +
            `${(lawn * 100).toFixed(1)}% of the canvas is park (minimum ` +
            `${(MIN_LAWN_FRACTION * 100).toFixed(0)}%). The child can pan until there is ` +
            'little or nothing to look at.',
        );
      }
    }

    // --- 7. the clamp never strands an attraction. Centre on each feature in
    // turn: if the clamp is too tight, the far corners can never be reached.
    for (const zoom of ZOOM_SAMPLES) {
      for (const feature of checkedFeatures) {
        const projection = projectionForView(width, height, {
          zoom,
          centreX: feature.x,
          centreZ: feature.z,
        });
        const [px, py] = projection.toCanvas(feature.x, feature.z);
        const outside = Math.max(-px, px - width, -py, py - height, 0);
        if (outside > worstStrandedPx) {
          worstStrandedPx = outside;
          worstStrandedWhere = `${feature.id} at zoom ${zoom}x on ${name}`;
        }
        if (outside > VIEW_EPSILON_PX) {
          failures.push(
            `STRANDED "${feature.id}" at zoom ${zoom}x on ${name} ${width}x${height}: centring ` +
              `the map on it still leaves it ${outside.toFixed(1)} px off the canvas, so there ` +
              'is no view in which the child can see it. The pan clamp is too tight.',
          );
        }
      }
    }
  }

  notes.push(
    `zoom uniformity: worst scale spread ${(worstSpread * 100).toFixed(3)}%` +
      (worstSpreadWhere ? ` (${worstSpreadWhere})` : '') +
      `, over ${viewsChecked} views`,
  );
  notes.push(
    `pan clamp: worst canvas coverage ${(worstLawnFraction * 100).toFixed(1)}% park` +
      (worstLawnWhere ? ` (${worstLawnWhere})` : '') +
      `, minimum ${(MIN_LAWN_FRACTION * 100).toFixed(0)}%`,
  );
  notes.push(
    `reachability: worst stranding ${worstStrandedPx.toFixed(2)} px` +
      (worstStrandedWhere ? ` (${worstStrandedWhere})` : '') +
      `, ${checkedFeatures.length} features x ${ZOOM_SAMPLES.length} zooms`,
  );
}

// --- 8. the gesture formulae do what they say --------------------------------

/**
 * **Zoom pins the point under the finger; a drag moves the map with it.**
 *
 * Both are derived formulae with no other owner, and both were silently broken
 * by the reviewer of PR #372 without a single assertion noticing. Four lines
 * each, and they are the difference between "the castle stays under your
 * thumb" being a claim in a comment and being a fact.
 *
 * **Sampled only where the clamp provably cannot bind — and that precondition
 * is computed here, not asserted in prose.** It matters: the first version
 * sampled at zoom 2 and went red on a 700x300 landscape, because at that zoom
 * the park's *width* still fits the canvas, so `clampMapView` correctly pins
 * the x axis and a horizontal drag correctly does nothing. The formula was
 * right and the test was wrong.
 *
 * An earlier comment here quoted fixed metre figures for that margin. They
 * were stale the moment the clamp changed, so the numbers are gone and the
 * condition is evaluated instead: a view is only used if the visible span is
 * strictly inside the park's span on **both** axes, which is exactly when a
 * pan or a zoom cannot be clamped. `usableViews` in the note below is the
 * count that actually got measured, so a change that silently skipped
 * everything would show up as a zero rather than as a green.
 */
{
  let worstFocalPx = 0;
  let worstFocalWhere = '';
  let worstPanPx = 0;
  let worstPanWhere = '';
  let usableViews = 0;
  /** The focal probe's zoom out, as a fraction of the view's zoom. */
  const FOCAL_ZOOM_OUT = 0.9;

  // Across and down the turned page, where the visible span is measured.
  const framed = mapFramedExtent();
  const contentSpanX = framed.maxX - framed.minX + 2 * MAP_EDGE_MARGIN_M;
  const contentSpanZ = framed.maxZ - framed.minZ + 2 * MAP_EDGE_MARGIN_M;

  for (const [width, height, name] of CANVAS_SIZES) {
    const start = defaultMapView(width, height);
    const baseScale = outdoorParkMapProjection(width, height).scale;

    for (const zoom of [2, 2.5, 3, MAP_MAX_ZOOM]) {
      // The clamp can only be inactive if the view is smaller than the park on
      // both axes, with a little room to move inside it — at the widest the
      // probes below take it, the focal probe's zoom out to FOCAL_ZOOM_OUT of
      // it. Asked at `zoom` alone, seed 5 restart 20 of the combined layout had
      // room at 2x on desktop and none at 1.8x, so the clamp bound on the way
      // out and the probe read the clamp's 7 px as the zoom failing to pin.
      const widest = zoom * FOCAL_ZOOM_OUT;
      const visibleX = width / (baseScale * widest);
      const visibleZ = height / (baseScale * widest);
      const slackX = contentSpanX - visibleX;
      const slackZ = contentSpanZ - visibleZ;
      // Need room for the largest probe drag (40 px) in world metres.
      const needed = 40 / (baseScale * zoom);
      if (slackX <= needed * 2 || slackZ <= needed * 2) continue;
      usableViews += 1;

      const roomy = clampMapView({ ...start, zoom }, width, height);

      for (const [fx, fy] of [
        [width * 0.5, height * 0.5],
        [width * 0.45, height * 0.45],
        [width * 0.55, height * 0.55],
      ] as const) {
        const before = projectionForView(width, height, roomy);
        const [worldX, worldZ] = before.toPlane(fx, fy);
        for (const nextZoom of [zoom * FOCAL_ZOOM_OUT, zoom * 1.05]) {
          if (nextZoom < MAP_MIN_ZOOM || nextZoom > MAP_MAX_ZOOM) continue;
          const after = zoomAboutUnderTest(roomy, nextZoom, fx, fy, width, height);
          const [px, py] = projectionForView(width, height, after).toCanvas(worldX, worldZ);
          const drift = Math.hypot(px - fx, py - fy);
          if (drift > worstFocalPx) {
            worstFocalPx = drift;
            worstFocalWhere = `${name} ${zoom}x->${nextZoom.toFixed(2)}x about (${fx.toFixed(0)}, ${fy.toFixed(0)})`;
          }
          if (drift > 1) {
            failures.push(
              `ZOOM DID NOT PIN THE FOCAL POINT on ${name} ${width}x${height}: zooming ` +
                `${zoom}x -> ${nextZoom.toFixed(2)}x about (${fx.toFixed(0)}, ${fy.toFixed(0)}) ` +
                `moved the world point under it by ${drift.toFixed(1)} px. Whatever the child ` +
                'is pinching on must stay under her fingers.',
            );
          }
        }
      }

      for (const [dx, dy] of [[40, 0], [0, 40], [-30, 25]] as const) {
        const before = projectionForView(width, height, roomy);
        const probeX = width / 2;
        const probeY = height / 2;
        const [worldX, worldZ] = before.toPlane(probeX, probeY);
        const after = panUnderTest(roomy, dx, dy, width, height);
        const [px, py] = projectionForView(width, height, after).toCanvas(worldX, worldZ);
        const drift = Math.hypot(px - (probeX + dx), py - (probeY + dy));
        if (drift > worstPanPx) {
          worstPanPx = drift;
          worstPanWhere = `${name} ${zoom}x drag (${dx}, ${dy})`;
        }
        if (drift > 1) {
          failures.push(
            `DRAG MOVED THE MAP WRONG on ${name} ${width}x${height} at ${zoom}x: dragging by ` +
              `(${dx}, ${dy}) px should carry the world point under the finger to ` +
              `(${(probeX + dx).toFixed(0)}, ${(probeY + dy).toFixed(0)}) but it landed at ` +
              `(${px.toFixed(0)}, ${py.toFixed(0)}) — out by ${drift.toFixed(1)} px. The map ` +
              'drags the wrong way or the wrong distance.',
          );
        }
      }
    }
  }

  if (usableViews === 0) {
    failures.push(
      'ASSERTION 8 MEASURED NOTHING: no sampled view had room to pan or zoom without the ' +
        'clamp binding, so the gesture formulae were never exercised.',
    );
  }

  notes.push(
    `zoom focal pinning: worst drift ${worstFocalPx.toFixed(2)} px` +
      (worstFocalWhere ? ` (${worstFocalWhere})` : '') +
      `, over ${usableViews} unclamped views`,
  );
  notes.push(
    `drag tracking: worst drift ${worstPanPx.toFixed(2)} px` +
      (worstPanWhere ? ` (${worstPanWhere})` : ''),
  );
}

// --- 9. the children, on the map she looks at --------------------------------

/**
 * **Every child in the park is on the map, as herself.** Jim, 25 December 2026:
 * *"show children walking around as a small icon of their faces and when zoomed
 * in enough show a larger icon plus their names"*.
 *
 * The real `ParkMap`, over the real park's crowd, drawing into canvases that
 * write down what was painted, in order. Each face is a blank picture with its
 * child's name on it (`ParkMapDeps.faceOf`), so "whose face, where, and over
 * or under what" is read off the paint. The faces themselves are asked of the
 * models: the head a child's picture is taken of must be, part for part and
 * colour for colour, the head the crowd draws on her.
 *
 * **Not covered**: the pixels of a face. There is no renderer here.
 */
{
  /** One thing painted, in canvas CSS pixels. */
  type Painted =
    | { kind: 'image'; tag: string; left: number; top: number; right: number; bottom: number }
    | { kind: 'text'; text: string; x: number; y: number; alpha: number }
    | { kind: 'arc'; radius: number }
    /** The whole canvas painted over: nothing before it shows. */
    | { kind: 'cover' };
  interface RecordingCanvas {
    width: number;
    height: number;
    readonly painted: Painted[];
    readonly tag?: string;
  }
  const onePicture = (painted: readonly Painted[]): string | null => {
    const first = painted[0];
    if (first?.kind !== 'image' || painted.length < 2) return null; // once is a layer with one thing on it, not a thing stamped round itself
    return painted.every((each) => each.kind === 'image' && each.tag === first.tag) ? first.tag : null;
  };
  const recordingCanvas = (): RecordingCanvas => {
    let width = 1;
    let height = 1;
    const painted: Painted[] = [];
    const state: Record<string, unknown> = { globalAlpha: 1 };
    const saved: Record<string, unknown>[] = [];
    const cover = (): void => {
      painted.length = 0;
      painted.push({ kind: 'cover' });
    };
    const methods: Record<string, (...args: never[]) => unknown> = {
      save: () => void saved.push({ ...state }),
      restore: () => void Object.assign(state, saved.pop()),
      measureText: ((text: string) => ({ width: text.length * 11 })) as never,
      getTransform: () => ({}),
      clearRect: () => void (painted.length = 0),
      fillRect: ((x: number, y: number, w: number, h: number) => {
        // `source-in` colours what is there already, and covers nothing.
        if (state.globalCompositeOperation !== 'source-in' && x === 0 && y === 0 && w >= width && h >= height) cover();
      }) as never,
      arc: ((_x: number, _y: number, radius: number) => void painted.push({ kind: 'arc', radius })) as never,
      fillText: ((text: string, x: number, y: number) =>
        void painted.push({ kind: 'text', text, x, y, alpha: state.globalAlpha as number })) as never,
      drawImage: ((image: RecordingCanvas, left: number, top: number, w: number, h: number) => {
        if (image.tag !== undefined) painted.push({ kind: 'image', tag: image.tag, left, top, right: left + w, bottom: top + h });
        // A picture's black line is its own shape stamped round itself (`inkOutline.ts`): a canvas
        // holding one picture and nothing else is that picture, once, where the canvas is drawn.
        else if (onePicture(image.painted)) painted.push({ kind: 'image', tag: onePicture(image.painted)!, left, top, right: left + w, bottom: top + h });
        else for (const each of image.painted) each.kind === 'cover' ? cover() : painted.push(each);
      }) as never,
    };
    const ctx = new Proxy(state, { get: (_o, key) => (key === 'canvas' ? canvas : methods[String(key)] ?? state[String(key)] ?? (() => undefined)) });
    const canvas = {
      get width() { return width; },
      set width(next) { width = next; painted.length = 0; },
      get height() { return height; },
      set height(next) { height = next; painted.length = 0; },
      painted,
      getContext: () => ctx,
      style: {},
      dataset: {},
      addEventListener() {},
    } as RecordingCanvas;
    return canvas;
  };

  const globals = globalThis as any;
  const makeElement = document.createElement.bind(document);
  document.createElement = ((tag: string) => (tag === 'canvas' ? recordingCanvas() : makeElement(tag))) as never;
  globals.ResizeObserver = class { observe() {} disconnect() {} };
  globals.Path2D = function () { return new Proxy({}, { get: () => () => undefined }); };
  // The map's own clock, a frame at a time.
  const realNow = performance.now.bind(performance);
  let clock = 1000;
  performance.now = () => clock;

  const children = park.world.npcs.children;
  // The crowd starts the game in a bunch at the gate. Here everybody has got
  // about: one beside each thing on the map, close enough to be behind it.
  children.forEach((child, i) => {
    const feature = checkedFeatures[i % checkedFeatures.length]!;
    child.position.set(feature.x + 3 + (i % 3), child.position.y, feature.z + 2);
  });
  // Somebody has gone indoors, and somebody else is standing on the player's
  // spot: both are what the map has to get right, whatever this seed rolled.
  const indoors = children[3]!;
  const her = { x: children[5]!.position.x, y: children[5]!.position.y, z: children[5]!.position.z, facing: 0, inside: null };
  const castle = CASTLE_FLOORS[0]!;
  indoors.position.set(castle.originX, indoors.position.y, castle.originZ);

  const nextAfter = (name: string): string => children[(children.findIndex((each) => each.name === name) + 1) % children.length]!.name;
  const facesMade: string[] = [];
  const host = overlayElement() as any;
  host.closest = () => null;
  const map = new ParkMap(host, {
    world: park.world,
    renderer: null,
    blocked: () => false,
    whereInPark: () => her,
    faceOf: (child: { name: string }) => {
      facesMade.push(child.name);
      const face = { width: 100, height: 100, tag: `face:${mutation === 'child-face' ? nextAfter(child.name) : child.name}` };
      return { width: 100, height: 100, outlined: new OutlinedPicture(face as unknown as HTMLCanvasElement) };
    },
  } as any) as any;
  for (const feature of map.features()) {
    map.modelPictures.get(feature.id, () => ({ canvas: { width: 64, height: 64, tag: `picture:${feature.id}` }, alphaAt: () => 255 }));
  }

  if (mutation === 'child-place') {
    const follow = map.children.follow.bind(map.children);
    map.children.follow = (projection: MapProjection, ...rest: unknown[]) =>
      follow({ ...projection, toCanvas: (x: number, z: number) => projection.toCanvas(x + 3, z) }, ...rest);
  }
  if (mutation === 'child-indoors') {
    const paint = map.children.paintFaces.bind(map.children);
    map.children.paintFaces = (ctx: unknown) => {
      Object.assign(map.children.spots[3], { shown: true, px: 50, py: 50 });
      paint(ctx);
    };
  }
  if (mutation === 'child-names') {
    const follow = map.children.follow.bind(map.children);
    map.children.follow = (projection: MapProjection, zoom: number, ...rest: unknown[]) => follow(projection, zoom * 3, ...rest);
  }
  if (mutation === 'child-over') {
    const compose = map.compose.bind(map);
    map.compose = (at: unknown) => {
      compose(at);
      map.children.paintFaces(map.ctx);
    };
  }
  if (mutation === 'child-pile') {
    const fits = map.children.fits.bind(map.children);
    map.children.fits = (...args: unknown[]) => fits(...args) || true;
  }

  const overlapping = (a: { left: number; right: number; top: number; bottom: number }, b: typeof a): boolean =>
    Math.min(a.right, b.right) - Math.max(a.left, b.left) > 0.01 && Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top) > 0.01;
  const namesOfChildren = new Set(children.map((child) => child.name));
  let views = 0;
  let facesDrawn = 0;
  let namesDrawn = 0;
  let worstPx = 0;
  let mostAFrame = 0;
  let roomForName = 0;
  let step = 1.5;
  const frame = (): void => {
    const before = facesMade.length;
    clock += 16;
    map.update();
    mostAFrame = Math.max(mostAFrame, facesMade.length - before);
  };

  for (const [width, height, name] of [[640, 800, 'half a computer'], [390, 422, 'half a phone']] as const) {
    setViewport(width, height);
    const box = (left: number, right: number, top: number, bottom: number) => (): object => ({ left, right, top, bottom, width: right - left });
    map.closeButton.getBoundingClientRect = box(width - 57, width - 7, 7, 57);
    map.compass.getBoundingClientRect = box(12, 57, 10, 55);
    map.tabs.getBoundingClientRect = box(width / 2 - 115, width / 2 + 115, 10, 55);
    map.openMap();
    if (!map.isOpen) failures.push(`THE MAP DID NOT OPEN on ${name}: assertion 9 measured nothing there.`);
    for (let i = 0; i < 40; i += 1) frame();

    const looks: { zoom: number; at: { x: number; z: number } | null }[] = [
      { zoom: 1, at: null },
      { zoom: 1.7, at: her },
      { zoom: 3, at: her },
      ...children.filter((child) => child !== indoors).slice(6, 12).map((child) => ({ zoom: MAP_MAX_ZOOM, at: { x: child.position.x, z: child.position.z } })),
    ];
    for (const { zoom, at } of looks) {
      const where = `at zoom ${zoom}x on ${name} ${width}x${height}`;
      if (at) map.setView({ zoom, centreX: at.x, centreZ: at.z });
      for (let i = 0; i < 60; i += 1) frame();
      // Then everybody walks a little, and the map has to follow.
      for (let i = 0; i < 30; i += 1) {
        for (const child of children) child.position.x += step / 30;
        frame();
      }
      step = -step;
      // Long enough for a name that lost its place to have taken another.
      for (let i = 0; i < 120; i += 1) frame();
      const painted = map.canvas.painted as Painted[];
      const projection = outdoorParkMapProjection(width, height, map.currentView(), map.fit);
      const faces = painted.flatMap((each, order) => (each.kind === 'image' && each.tag.startsWith('face:') ? [{ ...each, order }] : []));
      const pictures = painted.flatMap((each, order) => (each.kind === 'image' && each.tag.startsWith('picture:') ? [{ ...each, order }] : []));
      const texts = painted.flatMap((each, order) => (each.kind === 'text' ? [{ ...each, order }] : []));
      const markerAt = painted.findIndex((each) => each.kind === 'arc' && each.radius === 9);
      views += 1;

      // Everybody who should be there, once, where she stands; nobody else.
      for (const child of children) {
        const [px, py] = projection.toCanvas(child.position.x, child.position.z);
        const mine = faces.filter((face) => face.tag === `face:${child.name}`);
        const onTheMap = child !== indoors && px >= 0 && py >= 0 && px <= width && py <= height;
        if (onTheMap && mine.length !== 1) {
          failures.push(`CHILD MISSING ${where}: ${child.name} stands at canvas (${px.toFixed(1)}, ${py.toFixed(1)}) and her face is drawn ${mine.length} times.`);
        }
        if (child === indoors && mine.length > 0) {
          failures.push(`INDOORS ON THE PARK'S MAP ${where}: ${child.name} is inside the castle and her face is drawn.`);
          continue;
        }
        for (const face of mine) {
          const off = Math.hypot((face.left + face.right) / 2 - px, (face.top + face.bottom) / 2 - py);
          worstPx = Math.max(worstPx, off);
          // Half a pixel each way is when a face is next repainted.
          if (off > Math.SQRT1_2 + 0.01) {
            failures.push(`CHILD IN THE WRONG PLACE ${where}: the face of ${child.name} is ${off.toFixed(1)} px from where she stands.`);
          }
        }
      }
      facesDrawn += faces.length;

      // Under every ride's picture and name, and under the player's marker.
      const lastFace = Math.max(-1, ...faces.map((face) => face.order));
      const firstOver = Math.min(...pictures.map((each) => each.order), ...texts.map((each) => each.order));
      if (markerAt < 0) failures.push(`NO MARKER ${where}: the player's own marker was not painted.`);
      if (lastFace > firstOver || lastFace > markerAt) {
        failures.push(`A FACE ON TOP ${where}: a face was painted at step ${lastFace}, over a ride's picture or name (step ${firstOver}) or the player's marker (step ${markerAt}).`);
      }

      // Names, only when zoomed in, each clear of everything else written.
      const size = minTextPx();
      const boxOf = (each: { text: string; x: number; y: number }) => {
        const half = (each.text.length * 11) / 2;
        return { left: each.x - half, right: each.x + half, top: each.y, bottom: each.y + size };
      };
      const names = texts.filter((each) => namesOfChildren.has(each.text));
      const others = texts.filter((each) => !namesOfChildren.has(each.text));
      if (zoom < NAMES_UNTIL_ZOOM && names.length > 0) {
        failures.push(`NAMES TOO SOON ${where}: ${names.length} children's names are written on the zoomed-out map.`);
      }
      namesDrawn += names.length;
      const [hx, hy] = projection.toCanvas(her.x, her.z);
      const marker = { left: hx - 9, right: hx + 9, top: hy - 9, bottom: hy + 9 };
      names.forEach((each, i) => {
        const box = boxOf(each);
        const hit =
          others.find((other) => overlapping(box, boxOf(other)))?.text ??
          names.slice(i + 1).find((other) => overlapping(box, boxOf(other)))?.text ??
          pictures.find((picture) => overlapping(box, picture))?.tag ??
          (overlapping(box, marker) ? "the player's marker" : undefined);
        if (hit) failures.push(`NAMES PILED UP ${where}: "${each.text}" is written over ${hit}.`);
        if (!faces.some((face) => face.tag === `face:${each.text}`)) failures.push(`A NAME WITH NO FACE ${where}: "${each.text}".`);
      });
      // Zoomed in, a child with plain room under her face has her name.
      if (zoom < NAMES_FROM_ZOOM) continue;
      const cross = { left: width - 77, right: width - 12, top: 15, bottom: 80 };
      for (const face of faces) {
        const text = face.tag.slice('face:'.length);
        const box = boxOf({ text, x: (face.left + face.right) / 2, y: face.bottom });
        const roomy = { left: box.left - 16, right: box.right + 16, top: box.top - 16, bottom: box.bottom + 16 };
        if (roomy.left < 0 || roomy.right > width || roomy.bottom > height || roomy.top < 0) continue;
        const inTheWay = [marker, cross, ...pictures, ...faces.filter((other) => other !== face), ...texts.filter((other) => other.text !== text).map(boxOf)];
        if (inTheWay.some((other) => overlapping(roomy, other))) continue;
        roomForName += 1;
        if (!names.some((each) => each.text === text)) failures.push(`NO NAME ${where}: ${text} has room under her face and no name.`);
      }
    }
    map.close();
  }
  if (roomForName === 0) failures.push('NO CHILD EVER HAD ROOM FOR A NAME: the names were never asked for.');
  if (facesMade.length !== children.length || mostAFrame > 1) {
    failures.push(`FACES MADE MORE THAN ONCE, OR ALL AT ONCE: ${facesMade.length} for ${children.length} children, at most ${mostAFrame} in a frame.`);
  }
  performance.now = realNow;

  // Her own face: the head pictured is the head the crowd draws on her.
  const looks = new Set<string>();
  let crowdHeads = 0;
  const inCrowd = children.filter((child) => child.avatar.member);
  children.forEach((child) => {
    const avatar = child.avatar;
    const somebodyElse = inCrowd[(inCrowd.indexOf(child) + 1) % inCrowd.length]!.avatar;
    const portrait = headPortrait(mutation === 'child-portrait' ? somebodyElse : avatar);
    if (!avatar.member) {
      if (portrait !== avatar.rig.head) failures.push(`NOT HER OWN HEAD: ${child.name} is pictured from somebody else's head.`);
      return;
    }
    crowdHeads += 1;
    const crowd = (park.world.npcs as any).kids.crowd;
    const parts = crowd.parts as any[];
    const drawn: string[] = [];
    parts.forEach((part, p) => {
      const proxy = avatar.member!.proxies[p]!;
      let up: Object3D | null = proxy;
      while (up && up !== avatar.rig.head) up = up.parent;
      if (!up || !avatar.member!.shown[p]) return;
      const at = (avatar.member!.index * parts.length + p) * 3;
      const tint = [0, 1, 2].map((c) => (crowd.colour[at + c] as number).toFixed(3)).join(',');
      const map = part.variants[avatar.member!.variant[p]!].material.map;
      drawn.push(`${part.source.geometry.uuid} ${tint} ${map?.uuid ?? '-'}`);
    });
    const pictured = portrait.children.map((mesh: any) =>
      `${mesh.geometry.uuid} ${['r', 'g', 'b'].map((c) => (mesh.material.color[c] as number).toFixed(3)).join(',')} ${mesh.material.map?.uuid ?? '-'}`,
    );
    looks.add(pictured.sort().join('|'));
    if (drawn.length === 0 || drawn.sort().join('|') !== pictured.join('|')) {
      failures.push(`NOT HER OWN FACE: ${child.name}'s picture has ${pictured.length} parts, not the ${drawn.length} the park draws on her head, in her colours.`);
    }
  });

  notes.push(
    `children: ${children.length} in the crowd, ${facesDrawn} faces and ${namesDrawn} names over ${views} views (${roomForName} with plain room for one), ` +
      `worst ${worstPx.toFixed(2)} px from where she stands; ${crowdHeads} heads matched part for part, ${looks.size} different`,
  );
}

// ---------------------------------------------------------------- reporting

function minRadius(points: readonly (readonly [number, number])[]): number {
  let smallest = Infinity;
  for (const [x, z] of points) {
    const r = Math.hypot(x, z);
    if (r < smallest) smallest = r;
  }
  return smallest;
}

console.log('park map fidelity');
console.log(`  park built in ${park.buildMs.toFixed(0)} ms; seed from PARK_SEED`);
for (const note of notes) console.log(`  ${note}`);
if (mutation) console.log(`  --mutate=${mutation} is ACTIVE: failures below are expected`);

if (failures.length > 0) {
  console.error(`\nFAIL: the park map does not match the park (${failures.length} finding(s))${mutation ? ` [--mutate=${mutation}, expected]` : ''}.`);
  for (const failure of failures) console.error(`  - ${failure}`);
  process.exit(1);
}

if (mutation) {
  console.error(`\nFAIL: --mutate=${mutation} did not break anything — this check is not measuring what it claims to.`);
  process.exit(1);
}

console.log('\nOK: the map draws the whole park, in the right places, to one scale.');
