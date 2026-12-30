import { CAMERA_YAW_DEGREES } from '../core/constants';
import { DEG } from '../core/mathUtils';
import { screenBasis } from '../core/screenBasis';
import { PARK_BOUNDARY, type BoundaryExtent } from '../world/boundary';
import { busStopOnMap } from './parkMapContent';

/**
 * **Which way the map is turned on the page.** World metres to the frame's own
 * `(across, down)` metres and back, and the angle that turn draws at.
 *
 * A frame is a turn and nothing else — no scale, no shift — so a length or a
 * difference of two points goes through it unchanged in size.
 */
export interface MapFrame {
  /** World `(x, z)` to `(across, down)`: across the page left to right, down it top to bottom. */
  toFrame(x: number, z: number): readonly [number, number];
  /** `(across, down)` back to world `(x, z)`. */
  fromFrame(across: number, down: number): readonly [number, number];
  /**
   * The canvas angle the world's +X axis is drawn at, in radians (canvas `y`
   * runs down, so a positive angle turns clockwise as seen). For a shape drawn
   * square to the world, such as a ride's footprint: `ctx.rotate(turn)`.
   */
  readonly turn: number;
}

/** No turn: world +X across the page, +Z down it. The indoor floor plan, and the map before 16 Dec 2026. */
export const UNTURNED: MapFrame = {
  toFrame: (x, z) => [x, z],
  fromFrame: (across, down) => [across, down],
  turn: 0,
};

/**
 * The frame a camera at compass angle `yaw` (radians) sees the ground in:
 * across is its right on the screen, down is its up on the screen reversed —
 * both from {@link screenBasis}, the one owner of "which way is up the screen".
 * At yaw 0 this is exactly {@link UNTURNED}.
 */
export function frameForCameraYaw(yaw: number): MapFrame {
  const b = screenBasis(yaw);
  return {
    toFrame: (x, z) => [x * b.rightX + z * b.rightZ, -(x * b.upX + z * b.upZ)],
    // The basis is orthonormal, so the way back is its transpose.
    fromFrame: (across, down) => [across * b.rightX - down * b.upX, across * b.rightZ - down * b.upZ],
    // World +X lands at (rightX, -upX) on the page.
    turn: Math.atan2(-b.upX, b.rightX),
  };
}

/**
 * **The park map is turned the way the game looks at the park** (Jim, 16
 * December 2026, with the map beside the running game: *"the orientation of
 * the map doesn't match the game, it needs to be rotated to the closest match
 * to the isometric-ish perspecitve"*). Up on the map is up on the game's
 * screen, so the castle she can see at the top of her half is at the top of
 * the map's. Turned only — a flat plan still, one scale both ways, not skewed
 * into the camera's slant, so a metre is a metre in every direction and the
 * names stay upright. The park camera's own yaw, `CAMERA_YAW_DEGREES`, read
 * through `screenBasis` exactly as `IsoCamera` and the steering read it.
 */
export const PARK_MAP_FRAME: MapFrame = frameForCameraYaw(CAMERA_YAW_DEGREES * DEG);

/** The park's drawn outline, turned into {@link PARK_MAP_FRAME}. */
function outlineInFrame(): Polygon {
  return PARK_BOUNDARY.outline().map(([x, z]) => PARK_MAP_FRAME.toFrame(x, z));
}

/**
 * **The rectangle the map frames and lets the child pan around** — the park's
 * own extent, grown to hold everything the map draws outside it.
 *
 * This used to be `PARK_BOUNDARY.extent` on its own, and that was right while
 * the only thing outside the wall was a bus stop pressed against it. #498's
 * curved kerb runs at its own outset from the park's edge, which put the cat
 * bus **outside the framed rectangle** — and outside is not merely cropped, it
 * is unreachable: the pan clamp keeps the view inside this same rectangle, so
 * `check:park-map` reported the bus stranded 3 to 35 px off the canvas at every
 * one of five viewports and every zoom, with no view in which a child could see
 * it. The map's only fixed point of reference, and the thing she arrives on.
 *
 * Growing it here rather than widening {@link MAP_EDGE_MARGIN_M} keeps the two
 * separate: the margin is a band of lawn drawn round the park for the look of
 * it, and this is a statement about what the map *contains*. A number tuned
 * until the bus fitted would be a stand-off — right today, stale the next time
 * the road moves — where this follows the road by construction.
 *
 * Recomputed on every call rather than cached, because `entranceRoadAt` is a
 * function of the seed and a cached extent would frame the previous park's road
 * in a test harness that builds two.
 */
export function mapFramedExtent(): BoundaryExtent {
  // **In the map's own frame** ({@link PARK_MAP_FRAME}): `minX`/`maxX` run
  // across the page and `minZ`/`maxZ` down it. Turned, the park's box is not
  // `PARK_BOUNDARY.extent` any more, so it is measured off the same outline the
  // map draws, turned the same way.
  const [busAcross, busDown] = (() => {
    const bus = busStopOnMap();
    return PARK_MAP_FRAME.toFrame(bus.x, bus.z);
  })();
  let minX = busAcross;
  let maxX = busAcross;
  let minZ = busDown;
  let maxZ = busDown;
  for (const [across, down] of outlineInFrame()) {
    if (across < minX) minX = across;
    if (across > maxX) maxX = across;
    if (down < minZ) minZ = down;
    if (down > maxZ) maxZ = down;
  }
  return { minX, maxX, minZ, maxZ };
}

/**
 * **World metres to map pixels, and back.** The one owner of the park map's
 * viewport (GitHub issues #234 and #334).
 *
 * This is a file of its own for one reason: it is the thing that was wrong.
 * `ParkMap.render` used to size its viewport to `GARDEN_HALF_SIZE + 4` — a
 * constant that meant "the edge of the park" when the park was a circle, and
 * quietly stopped meaning it when #115 made the boundary a radius-per-bearing
 * spline running 59.7-101.4 m. The map then clipped roughly 35 m off the
 * bulge, and nothing said so, because the number and the shape it described
 * lived in different files with nothing joining them.
 *
 * So the viewport is now derived from the boundary's own {@link BoundaryExtent}
 * and nothing else, and it lives where `scripts/check-park-map.mts` can import
 * it and measure it on the real park. That is the difference between a comment
 * promising the two agree and a mechanism that makes them.
 *
 * ### Why the extent and not `maxRadius`
 *
 * `maxRadius` is the furthest the edge ever gets from the origin, and framing a
 * square of that half-width would work only for a shape centred on the origin.
 * The generated park is not: it is pinned at the gate and swells away from it,
 * so its extent is lopsided by tens of metres. Framing by radius would leave
 * dead lawn on the pinched side and — far worse — is one algebra slip away from
 * clipping the other. The extent states the answer directly.
 *
 * The projection is **uniform**: one scale for both axes, so a metre across is
 * a metre down. A map that stretched to fill the canvas would put every
 * attraction at a plausible-looking but wrong bearing from every other, which
 * is precisely the navigability the fidelity check exists to defend.
 */
export interface MapProjection {
  /** Pixels per metre. Uniform across both axes — see the note above. */
  readonly scale: number;
  /** Canvas CSS pixel the world origin lands on. */
  readonly originPxX: number;
  readonly originPxY: number;
  readonly canvasWidth: number;
  readonly canvasHeight: number;
  /** The canvas angle world +X is drawn at — {@link MapFrame.turn}. */
  readonly turn: number;
  /** World (or interior-local) metres -> canvas CSS pixels. */
  toCanvas(x: number, z: number): readonly [number, number];
  /** Canvas CSS pixels -> world (or interior-local) metres. */
  toPlane(px: number, py: number): readonly [number, number];
}

/**
 * Lawn left around the park's own edge, in metres.
 *
 * The reference illustration's composition rule — a lobed island of lawn
 * floating on a plain background — needs the edge to sit *inside* the frame
 * with air around it, not tight against the crop. It is also functional
 * headroom: an attraction standing near the boundary has an icon and a label
 * that extend past its own point, and both want somewhere to go.
 *
 * Deliberately metres rather than a fraction of the park, so the band is the
 * same real width on a pinched seed and a bulging one.
 */
export const MAP_EDGE_MARGIN_M = 6;

/**
 * Frames `extent` (plus {@link MAP_EDGE_MARGIN_M} of lawn) inside a canvas.
 *
 * The whole extent always fits: the scale is the *smaller* of the two axes'
 * fits, so the constrained axis fills the canvas and the other gains slack.
 * Nothing here can crop — which is the property `check-park-map.mts` asserts
 * against the real `PARK_BOUNDARY.outline()` rather than trusting this comment.
 */
export function frameExtent(
  extent: BoundaryExtent,
  canvasWidth: number,
  canvasHeight: number,
  margin = MAP_EDGE_MARGIN_M,
  /** The turn `extent` is measured in; the projection draws through it. */
  frame: MapFrame = UNTURNED,
): MapProjection {
  const minX = extent.minX - margin;
  const maxX = extent.maxX + margin;
  const minZ = extent.minZ - margin;
  const maxZ = extent.maxZ + margin;
  const spanX = Math.max(1e-6, maxX - minX);
  const spanZ = Math.max(1e-6, maxZ - minZ);

  const width = Math.max(1, canvasWidth);
  const height = Math.max(1, canvasHeight);
  const scale = Math.min(width / spanX, height / spanZ);

  // Centre the *framed region* in the canvas — not the world origin, which on
  // a lopsided park is not the middle of anything.
  const centreX = (minX + maxX) / 2;
  const centreZ = (minZ + maxZ) / 2;
  const originPxX = width / 2 - centreX * scale;
  const originPxY = height / 2 - centreZ * scale;

  return projectionThrough(frame, scale, originPxX, originPxY, width, height);
}

/**
 * The one affine map, through a frame: turn, then scale, then shift. Every
 * projection the map uses is built here, so what is drawn and what a tap
 * inverts are the same arithmetic.
 */
function projectionThrough(
  frame: MapFrame,
  scale: number,
  originPxX: number,
  originPxY: number,
  canvasWidth: number,
  canvasHeight: number,
): MapProjection {
  return {
    scale,
    originPxX,
    originPxY,
    canvasWidth,
    canvasHeight,
    turn: frame.turn,
    toCanvas: (x, z) => {
      const [across, down] = frame.toFrame(x, z);
      return [originPxX + across * scale, originPxY + down * scale];
    },
    toPlane: (px, py) => frame.fromFrame((px - originPxX) / scale, (py - originPxY) / scale),
  };
}

/**
 * **How far in the child has zoomed, and what she is looking at.** Issue #359.
 *
 * `zoom: 1` is exactly the map #334 shipped — the whole park framed, nothing
 * clipped. Above 1 it magnifies about {@link MapView.centreX}/`centreZ`.
 *
 * **This is the only shape zoom and pan take.** They are not a second
 * transform composed on top of the projection; they are two more inputs *to*
 * it, and they reach the world-to-pixel maths solely by changing `scale` and
 * the origin inside {@link frameExtent}. That is deliberate and it is the
 * whole design: #234 was one viewport constant drifting out of step with the
 * shape it described, and three rounds of review on #353 went into making this
 * module the single owner of that arithmetic. A `ctx.translate`/`ctx.scale`
 * wrapped round the renderer would re-create the second definition — the map
 * would draw at one transform while `toPlane`, and therefore every tap, used
 * another, and the fidelity check would keep passing while taps landed in the
 * wrong place.
 */
export interface MapView {
  /** 1 = whole park. Clamped to [{@link MAP_MIN_ZOOM}, {@link MAP_MAX_ZOOM}]. */
  readonly zoom: number;
  /** The world point held at the centre of the canvas — world metres, not the map's turned frame. */
  readonly centreX: number;
  readonly centreZ: number;
}

/**
 * Zoom 1 is "the whole park" and there is deliberately nothing below it: the
 * park is the world, and pulling back further would frame empty space and
 * shrink the names, which is the problem this issue exists to solve.
 */
export const MAP_MIN_ZOOM = 1;

/**
 * The far end, chosen from the constraint rather than by taste: at 4x, a 380 px
 * phone canvas covers about a quarter of the park's width, which is the point
 * at which every name in view has room at the TEXT rule's minimum size. Going
 * further would mean panning a long way to find anything.
 */
export const MAP_MAX_ZOOM = 4;

/** A box on the page, in canvas CSS pixels. */
export interface PageBox {
  readonly left: number;
  readonly right: number;
  readonly top: number;
  readonly bottom: number;
}

/** Something drawn at a spot in the park, and how far it reaches from there on the page, in pixels. */
export interface MapThing {
  readonly x: number;
  readonly z: number;
  readonly halfWidth: number;
  readonly halfHeight: number;
}

/**
 * **Where the whole park goes on the page**: the projection at zoom 1, and how
 * deep the row of buttons along the top is. Zoomed in, she can pan the park's
 * far edge down clear of that row.
 */
export interface MapFit {
  readonly base: MapProjection;
  readonly top: number;
  /** Lawn's width of air kept round the park, metres: {@link MAP_EDGE_MARGIN_M} where there is room. */
  readonly margin: number;
}

/** The whole page, with nothing on it but the park. */
function clearFit(canvasWidth: number, canvasHeight: number): MapFit {
  return { base: frameExtent(mapFramedExtent(), canvasWidth, canvasHeight, MAP_EDGE_MARGIN_M, PARK_MAP_FRAME), top: 0, margin: MAP_EDGE_MARGIN_M };
}

/** Air between a button and the park or a picture, CSS pixels. */
const BUTTON_AIR_PX = 4;
/** The least air round the park, metres, when the buttons would otherwise make it smaller. */
const SNUG_MARGIN_M = 2;
/** Places tried across the page, and halvings of the size, in {@link fitUnderButtons}. */
const ACROSS_TRIES = 24;
const SIZE_TRIES = 12;

/**
 * **The biggest the whole park goes with none of it under a button** (Jim's
 * map, 30 December 2026). The buttons hang along the top of the page. The park
 * is round and they are not one bar, so it may rise between them: it is slid
 * across and down before it is made any smaller.
 *
 * `thingsAt` answers the pictures at a scale, since a picture's size follows it.
 */
export function fitUnderButtons(
  canvasWidth: number,
  canvasHeight: number,
  buttons: readonly PageBox[],
  thingsAt: (scale: number) => readonly MapThing[],
): MapFit {
  const clear = clearFit(canvasWidth, canvasHeight);
  const { canvasWidth: width, canvasHeight: height } = clear.base;
  const taken = buttons.map((each) => ({ left: each.left - BUTTON_AIR_PX, right: each.right + BUTTON_AIR_PX, bottom: each.bottom + BUTTON_AIR_PX }));
  const framed = mapFramedExtent();
  const outline = outlineInFrame();

  /** The origin nearest the middle of the page at which all is clear, or `null` at this size. */
  const originAt = (scale: number, margin: number): readonly [number, number] | null => {
    const things = thingsAt(scale).map((each) => ({ each, at: PARK_MAP_FRAME.toFrame(each.x, each.z) }));
    const least = (margin - framed.minX) * scale;
    const most = width - (framed.maxX + margin) * scale;
    const lowest = height - (framed.maxZ + margin) * scale;
    let best: readonly [number, number] | null = null;
    for (let i = 0; i <= ACROSS_TRIES; i += 1) {
      // The middle first, then a step either side of it, and so on out.
      const out = (Math.ceil(i / 2) / (ACROSS_TRIES / 2)) * (i % 2 === 0 ? 0.5 : -0.5);
      const originX = least + (most - least) * (0.5 + out);
      let highest = (margin - framed.minZ) * scale;
      const keepClear = (left: number, right: number, top: number): void => {
        for (const box of taken) if (right > box.left && left < box.right && box.bottom - top > highest) highest = box.bottom - top;
      };
      for (const [across, down] of outline) keepClear(originX + across * scale, originX + across * scale, down * scale);
      for (const { each, at } of things) {
        const [across, down] = [originX + at[0] * scale, at[1] * scale];
        keepClear(across - each.halfWidth, across + each.halfWidth, down - each.halfHeight);
      }
      if (highest > lowest + 1e-6) continue;
      const middle = height / 2 - ((framed.minZ + framed.maxZ) / 2) * scale;
      best = [originX, Math.min(lowest, Math.max(highest, middle))];
      break;
    }
    return best;
  };

  let scale = clear.base.scale;
  let margin = MAP_EDGE_MARGIN_M;
  let origin = originAt(scale, margin);
  if (!origin) {
    margin = SNUG_MARGIN_M;
    let small = scale / 2;
    let big = scale;
    for (let i = 0; i < SIZE_TRIES; i += 1) {
      const between = (small + big) / 2;
      const found = originAt(between, margin);
      if (found) [small, origin] = [between, found];
      else big = between;
    }
    scale = small;
  }
  // No room for a park at half its size: a page smaller than any screen.
  if (!origin) return clear;
  return { base: projectionThrough(PARK_MAP_FRAME, scale, origin[0], origin[1], width, height), top: Math.max(0, ...taken.map((each) => each.bottom)), margin };
}

/** How far in she is before the whole of the buttons' row is hers to pan into. */
const TOP_ROOM_BY_ZOOM = 1.25;

/** The default view: the whole park, centred as #334 framed it. */
export function defaultMapView(canvasWidth: number, canvasHeight: number, fit?: MapFit): MapView {
  const { base } = fit ?? clearFit(canvasWidth, canvasHeight);
  const [centreX, centreZ] = base.toPlane(base.canvasWidth / 2, base.canvasHeight / 2);
  return { zoom: MAP_MIN_ZOOM, centreX, centreZ };
}

/**
 * Pulls a view back inside what the map is allowed to show.
 *
 * **The child can never pan off the park into blank paper.** Two rules, both
 * needed: the visible rectangle stays inside the park's framed extent plus its
 * lawn margin (no letterbox), and the point at its centre stays inside the
 * park's drawn outline (no empty bounding-box corner). At `zoom === 1` the permitted interval collapses to a single
 * point, so the default view is pinned to the framed centre and this reduces
 * to precisely the projection #334 shipped. That equivalence is asserted by
 * `check:park-map`, not merely claimed here.
 */
export function clampMapView(
  view: MapView,
  canvasWidth: number,
  canvasHeight: number,
  fit: MapFit = clearFit(canvasWidth, canvasHeight),
): MapView {
  // All of this is worked in the map's turned frame — across and down the
  // page — where the canvas is a plain rectangle; the view's centre goes in
  // and comes out in world metres.
  const { base } = fit;
  const zoom = Math.min(MAP_MAX_ZOOM, Math.max(MAP_MIN_ZOOM, view.zoom));

  // **The park, not the framing.** This used to clamp against the world
  // rectangle zoom 1 *frames*, which was wrong in a way that only appeared
  // once you zoomed: `frameExtent` fits the smaller axis, so on any canvas
  // whose aspect differs from the park's, that rectangle is mostly empty
  // letterbox. At zoom 4 on an 844x390 landscape phone the visible window fits
  // entirely inside the empty band, so three ordinary drags produced a
  // completely blank map — no park at all. Found in review of PR #372.
  //
  // The region the child may explore is the **park's own extent** plus the
  // lawn margin the map draws, which is the same rectangle `frameExtent` is
  // given and contains no letterbox by construction.
  const framed = mapFramedExtent();
  const contentMinX = framed.minX - fit.margin;
  const contentMaxX = framed.maxX + fit.margin;
  // And above it, the row of buttons, so the far edge comes out from under
  // them. Let in gradually from zoom 1, whose one place is `fit`'s own.
  const buttons = (fit.top * Math.min(1, (zoom - MAP_MIN_ZOOM) / (TOP_ROOM_BY_ZOOM - MAP_MIN_ZOOM))) / (base.scale * zoom);
  const contentMinZ = framed.minZ - fit.margin - buttons;
  const contentMaxZ = framed.maxZ + fit.margin;

  // Half the world span still visible once magnified.
  const halfX = base.canvasWidth / 2 / (base.scale * zoom);
  const halfZ = base.canvasHeight / 2 / (base.scale * zoom);

  /**
   * Keeps the visible span inside the content span — and **holds the content
   * where zoom 1 has it when it is smaller than the view**, which is what makes
   * zoom 1 come out exactly as #353 shipped it. At zoom 1 the constrained axis
   * fits exactly (`half === content half`) and the slack axis is larger than
   * the content, so both axes hold still and the framing is the default one.
   */
  const fitRange = (lo: number, hi: number, half: number, home: number): readonly [number, number] => {
    if (half * 2 < hi - lo) return [lo + half, hi - half];
    const at = Math.min(lo + half, Math.max(hi - half, home));
    return [at, at];
  };
  const [boxMinX, boxMaxX] = fitRange(contentMinX, contentMaxX, halfX, (base.canvasWidth / 2 - base.originPxX) / base.scale);
  const [boxMinZ, boxMaxZ] = fitRange(contentMinZ, contentMaxZ, halfZ, (base.canvasHeight / 2 - base.originPxY) / base.scale);

  // **And the centre stays on the park itself, not merely inside its box.**
  // The rectangle above is the park's *bounding box*, and the park is a lobed
  // per-seed spline: its box has empty corners. Keeping the visible window
  // inside the box let the window sit almost wholly in one of those corners —
  // seed 2 at zoom 4 on a 520 px square, panned NE, showed 2.8% park; seed 0
  // panned NW showed none at all. So the centre the child may hold is
  // confined to the part of that box which is **inside the drawn outline**
  // (`PARK_BOUNDARY.outline()`, the same polygon `ParkMap` fills). A window
  // centred on park always has park under its middle, whatever the seed.
  const box: CentreBox = { minX: boxMinX, maxX: boxMaxX, minZ: boxMinZ, maxZ: boxMaxZ };
  const [wantAcross, wantDown] = PARK_MAP_FRAME.toFrame(view.centreX, view.centreZ);
  const [across, down] = nearestCentreOnPark(wantAcross, wantDown, box, outlineInFrame());
  const [centreX, centreZ] = PARK_MAP_FRAME.fromFrame(across, down);
  return { zoom, centreX, centreZ };
}

/** The rectangle of centres that keep the visible window inside the content. */
interface CentreBox {
  readonly minX: number;
  readonly maxX: number;
  readonly minZ: number;
  readonly maxZ: number;
}

type Polygon = readonly (readonly [number, number])[];

/** Standard ray-crossing test. */
function insidePolygon(x: number, z: number, polygon: Polygon): boolean {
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
 * **The nearest point to (x, z) of `box ∩ park`** — an exact projection, so it
 * is the identity on any centre already allowed (a clamped view re-clamps to
 * itself, which `outdoorParkMapProjection` relies on) and a drag off the park
 * slides the view along its edge rather than stopping dead.
 *
 * The nearest point of a closed set to a point outside it lies on its boundary,
 * and the boundary of `box ∩ park` is made of two kinds of piece: outline edges
 * clipped to the box, and box edges clipped to the park. Both are measured.
 *
 * If the two do not meet — only at or next to zoom 1, where the box shrinks to
 * the framed centre — the box alone rules, exactly as before this existed.
 */
function nearestCentreOnPark(
  x: number,
  z: number,
  box: CentreBox,
  outline: Polygon,
): readonly [number, number] {
  const inBox = x >= box.minX && x <= box.maxX && z >= box.minZ && z <= box.maxZ;
  if (inBox && insidePolygon(x, z, outline)) return [x, z];

  let bestX = Number.NaN;
  let bestZ = Number.NaN;
  let bestD2 = Infinity;
  const consider = (px: number, pz: number): void => {
    const d2 = (px - x) ** 2 + (pz - z) ** 2;
    if (d2 < bestD2) {
      bestD2 = d2;
      bestX = px;
      bestZ = pz;
    }
  };
  /** Nearest point on segment a->b to (x, z), for t restricted to [t0, t1]. */
  const onSegment = (
    ax: number, az: number, bx: number, bz: number, t0: number, t1: number,
  ): void => {
    const dx = bx - ax;
    const dz = bz - az;
    const len2 = dx * dx + dz * dz;
    const t = len2 > 0 ? ((x - ax) * dx + (z - az) * dz) / len2 : t0;
    const tc = Math.min(t1, Math.max(t0, t));
    consider(ax + dx * tc, az + dz * tc);
  };

  // 1. Outline edges, clipped to the box (Liang-Barsky).
  for (let i = 0, j = outline.length - 1; i < outline.length; j = i, i += 1) {
    const [ax, az] = outline[j] as readonly [number, number];
    const [bx, bz] = outline[i] as readonly [number, number];
    const dx = bx - ax;
    const dz = bz - az;
    let t0 = 0;
    let t1 = 1;
    const clip = (p: number, q: number): boolean => {
      if (p === 0) return q >= 0;
      const r = q / p;
      if (p < 0) {
        if (r > t1) return false;
        if (r > t0) t0 = r;
      } else {
        if (r < t0) return false;
        if (r < t1) t1 = r;
      }
      return true;
    };
    if (
      clip(-dx, ax - box.minX) &&
      clip(dx, box.maxX - ax) &&
      clip(-dz, az - box.minZ) &&
      clip(dz, box.maxZ - az)
    ) {
      onSegment(ax, az, bx, bz, t0, t1);
    }
  }

  // 2. Box edges, clipped to the park: split each edge where the outline
  // crosses it and keep the pieces whose middles are inside.
  const corners: readonly (readonly [number, number])[] = [
    [box.minX, box.minZ],
    [box.maxX, box.minZ],
    [box.maxX, box.maxZ],
    [box.minX, box.maxZ],
  ];
  for (let k = 0; k < 4; k += 1) {
    const [ax, az] = corners[k] as readonly [number, number];
    const [bx, bz] = corners[(k + 1) % 4] as readonly [number, number];
    const ex = bx - ax;
    const ez = bz - az;
    const cuts = [0, 1];
    for (let i = 0, j = outline.length - 1; i < outline.length; j = i, i += 1) {
      const [px, pz] = outline[j] as readonly [number, number];
      const [qx, qz] = outline[i] as readonly [number, number];
      const fx = qx - px;
      const fz = qz - pz;
      const denom = ex * fz - ez * fx;
      if (denom === 0) continue;
      const t = ((px - ax) * fz - (pz - az) * fx) / denom;
      const u = ((px - ax) * ez - (pz - az) * ex) / denom;
      if (t > 0 && t < 1 && u >= 0 && u <= 1) cuts.push(t);
    }
    cuts.sort((m, n) => m - n);
    for (let c = 0; c + 1 < cuts.length; c += 1) {
      const t0 = cuts[c] as number;
      const t1 = cuts[c + 1] as number;
      const mid = (t0 + t1) / 2;
      if (insidePolygon(ax + ex * mid, az + ez * mid, outline)) {
        onSegment(ax, az, bx, bz, t0, t1);
      }
    }
    // A box collapsed to a line or a point has zero-length edges, whose one
    // piece has no interior to test; the point itself is the whole edge.
    if (ex === 0 && ez === 0 && insidePolygon(ax, az, outline)) consider(ax, az);
  }

  if (Number.isFinite(bestD2)) return [bestX, bestZ];
  return [
    Math.min(box.maxX, Math.max(box.minX, x)),
    Math.min(box.maxZ, Math.max(box.minZ, z)),
  ];
}

/**
 * Slides the view by a drag, in canvas pixels.
 *
 * The world moves *with* the finger, so dragging right reveals what is to the
 * left — which means the centre moves the opposite way. Expressed in world
 * metres by dividing by the live scale, so a drag covers the same amount of
 * park per pixel however far in the child has zoomed.
 */
export function pannedBy(
  view: MapView,
  dxPx: number,
  dyPx: number,
  canvasWidth: number,
  canvasHeight: number,
  fit?: MapFit,
): MapView {
  const projection = outdoorParkMapProjection(canvasWidth, canvasHeight, view, fit);
  // The drag is across and down the turned page; a frame is a turn alone, so
  // the same turn takes the move back into world metres.
  const [dx, dz] = PARK_MAP_FRAME.fromFrame(-dxPx / projection.scale, -dyPx / projection.scale);
  return clampMapView(
    {
      zoom: view.zoom,
      centreX: view.centreX + dx,
      centreZ: view.centreZ + dz,
    },
    canvasWidth,
    canvasHeight,
    fit,
  );
}

/**
 * Zooms to `nextZoom` while pinning the world point under a focal pixel.
 *
 * This is what makes pinch and wheel feel like the map rather than a slider:
 * the castle stays under the finger that is pinching on it. Without it the
 * view zooms about the canvas centre and whatever the child was looking at
 * slides away, which reads as the map fighting her.
 *
 * Derived rather than tuned: solve `toCanvas(world) === focal` for the new
 * centre at the new scale. Because it goes through the same one projection,
 * the pinned point is pinned exactly, not approximately.
 */
export function zoomedAboutPoint(
  view: MapView,
  nextZoom: number,
  focalPxX: number,
  focalPxY: number,
  canvasWidth: number,
  canvasHeight: number,
  fit?: MapFit,
): MapView {
  const before = outdoorParkMapProjection(canvasWidth, canvasHeight, view, fit);
  const [worldX, worldZ] = before.toPlane(focalPxX, focalPxY);
  const [focalAcross, focalDown] = PARK_MAP_FRAME.toFrame(worldX, worldZ);

  const base = outdoorParkMapProjection(canvasWidth, canvasHeight, undefined, fit);
  const zoom = Math.min(MAP_MAX_ZOOM, Math.max(MAP_MIN_ZOOM, nextZoom));
  const scale = base.scale * zoom;

  const [centreX, centreZ] = PARK_MAP_FRAME.fromFrame(
    focalAcross + (base.canvasWidth / 2 - focalPxX) / scale,
    focalDown + (base.canvasHeight / 2 - focalPxY) / scale,
  );
  return clampMapView({ zoom, centreX, centreZ }, canvasWidth, canvasHeight, fit);
}

/**
 * **The outdoor map's viewport.** The only way `ParkMap` is allowed to get one.
 *
 * This exists so that `ParkMap` has no *choice* to make about what to frame,
 * and therefore no opportunity to make the choice #234 was: a constant that
 * used to mean "the edge of the park" and silently stopped. The renderer asks
 * for a canvas-sized viewport; which region of the world that covers is
 * settled here, from `PARK_BOUNDARY` and nothing else.
 *
 * It is also what makes `scripts/check-park-map.mts`'s coverage assertion
 * worth anything. A check that framed the extent itself and then confirmed the
 * extent fits would be arithmetic marking its own homework; calling *this*
 * asks the real question — does the viewport the map actually uses contain the
 * whole park? — so re-introducing a hard-coded radius here turns the check red.
 */
export function outdoorParkMapProjection(
  canvasWidth: number,
  canvasHeight: number,
  view?: MapView,
  fit: MapFit = clearFit(canvasWidth, canvasHeight),
): MapProjection {
  const { base } = fit;
  if (!view) return base;

  // Zoom and pan reach the transform *only* here, and only by multiplying the
  // scale and re-centring the origin. Same one affine map as before, same
  // `toCanvas`/`toPlane` pair derived from it — so a tap still inverts exactly
  // what was drawn, at any zoom. See the note on `MapView`.
  const { zoom, centreX, centreZ } = clampMapView(view, canvasWidth, canvasHeight, fit);
  const scale = base.scale * zoom;
  const [centreAcross, centreDown] = PARK_MAP_FRAME.toFrame(centreX, centreZ);
  const originPxX = base.canvasWidth / 2 - centreAcross * scale;
  const originPxY = base.canvasHeight / 2 - centreDown * scale;

  return projectionThrough(PARK_MAP_FRAME, scale, originPxX, originPxY, base.canvasWidth, base.canvasHeight);
}

/**
 * Frames a plain half-extent box about the origin — the indoor floor plan,
 * which really is a centred rectangle and has no boundary spline to ask.
 */
export function frameHalfExtent(
  halfX: number,
  halfZ: number,
  canvasWidth: number,
  canvasHeight: number,
): MapProjection {
  return frameExtent({ minX: -halfX, maxX: halfX, minZ: -halfZ, maxZ: halfZ }, canvasWidth, canvasHeight, 0);
}
