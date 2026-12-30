import { BoxGeometry, BufferAttribute, BufferGeometry, SphereGeometry, type Camera, type TubeGeometry, OctahedronGeometry, TetrahedronGeometry } from 'three';
import { LOD_MIN_SAVING, simplifyWithin, triangleCount } from './instancedLod';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';

/**
 * **Levels of detail, the one mechanism**: a shape carries its own cheaper
 * drawings, and `world/itemCull.ts` picks one each time it draws, by how big
 * the thing is **on screen**.
 *
 * Jim, 26 December 2026: *"we need LOD … given that we currently have more
 * polys than pixels on the screen in many cases!"*
 *
 * ## Using it
 *
 * ```ts
 * const ball = ballLevels(0.28);
 * const lamp = withLevels(lampAt('near'), [   // anything else
 *   { shape: lampAt('far'), below: 110 },
 * ]);
 * ```
 *
 * and then draw it as you would any geometry: in a plain mesh, an instanced
 * one, one that moves or one that does not. Nothing else to call.
 *
 * `below` is **the radius of the shape's bounding sphere in pixels** on the
 * phone the budgets are written for ({@link REFERENCE_HEIGHT_PX} tall), under
 * which that level is drawn. Never metres: the walking camera is 90 m off with
 * a narrow lens, a ride's is near with a wide one. It is the same choice at
 * every step of `core/adaptiveResolution.ts`, and a coarser one where the
 * picture itself is smaller: that phone on its side ({@link pictureShare}).
 *
 * A rail, a cable, anything long: `tubeLevels(tube)`. It is near at one place
 * and far at another, so it is chosen stretch by stretch along it.
 *
 * ## What it costs
 *
 * One geometry, with one vertex buffer and one index buffer holding every
 * level end to end. Changing level is drawing another range of the same
 * buffers: no second mesh, no second draw call for a thing at one level, no
 * new shader. `geometry.index` is the full shape alone, so whatever reads the
 * geometry — a collider, a raycast, a check — sees one shape, not a pile.
 * (The cheaper levels' own corners are in the vertex buffer. They lie on or
 * inside the full shape, so a bound or a hull of every vertex is the same.)
 *
 * ## Nothing pops
 *
 * A level is due when its silhouette is out by about a pixel ({@link roundFrom}
 * says when that is for a circle), and a thing changes back only once it is
 * {@link LEVEL_SLACK} bigger than that, so nothing flickers on the boundary.
 *
 * The crowd's children are the one thing with levels of their own, chosen child
 * by child as it packs them (`entities/npc/InstancedCrowd.ts`), from cheaper
 * shapes worked out by `core/instancedLod.ts`.
 */

/** The height of the picture every size here is written for, pixels: Jim's phone. */
export const REFERENCE_HEIGHT_PX = 1748;
/** The same phone's height as the page has it, two of the pixels above to each. */
const REFERENCE_PAGE_HEIGHT = REFERENCE_HEIGHT_PX / 2;
let share = 1;

/**
 * How tall the picture is beside the one every size here is written for: 0.45
 * on that phone held sideways, as she holds it for a race, so what is drawn
 * there is chosen by how big it really is. Never over 1: on a bigger screen
 * nothing is drawn finer than on the phone.
 */
export function pictureShare(): number {
  return share;
}

/** Told by `Engine` whenever the picture changes size; `height` is in the page's own pixels. */
export function setPictureHeight(height: number): void {
  share = Math.min(1, height / REFERENCE_PAGE_HEIGHT);
}

/** A thing at a cheaper level goes back to a finer one only when it is this much bigger than where it left. */
export const LEVEL_SLACK = 1.18;

/** What a draw costs, in triangles: fewer than this are drawn needlessly rather than given a draw of their own to leave them out. */
export const GAP_TRIANGLES = 500;

export interface CheaperLevel {
  /** The cheaper shape: the same attributes as the full one. `null` draws nothing. */
  readonly shape: BufferGeometry | null;
  /** Drawn once the thing's radius on screen is under this many pixels. */
  readonly below: number;
}

/** What {@link withLevels} leaves on a geometry for the drawing side. */
export interface Levels {
  /** Every level's corners, finest first, end to end. */
  readonly index: BufferAttribute;
  /** Per level: where its corners start in {@link index}, and how many. */
  readonly start: readonly number[];
  readonly count: readonly number[];
  /** Per level: the radius on screen, pixels, it is drawn under (the first: `Infinity`). */
  readonly below: readonly number[];
  /** How many corners the vertex buffer holds, all levels together. */
  readonly vertices: number;
  /** The level that casts its shadow. */
  readonly shadow: number;
}

/**
 * On `userData`: this mesh is never drawn into the shadow map. Everything that
 * receives shadow is (three's soft shadows want the ground there), and for the
 * ground that is right. A small thing lying on it, or down among others, only
 * costs.
 */
export const NOT_IN_SHADOW_MAP = 'notInShadowMap';

/**
 * On a shadow camera's `userData`: its light hangs close over what it lights, so a shadow is many times its
 * caster's size, and a bush cast from the sun's 20 triangles has straight sides two metres long.
 */
export const CASTS_CLOSE = 'castsClose';

/** Which level casts a shadow for this camera: the one the shape names, or one finer. */
export function castingLevel(levels: Levels, camera: Camera): number {
  return camera.userData[CASTS_CLOSE] === true ? Math.max(0, levels.shadow - 1) : levels.shadow;
}

const LEVELS = 'levels';

/** The levels a geometry carries, or `undefined`. */
export function levelsOf(geometry: BufferGeometry): Levels | undefined {
  const levels = geometry.userData[LEVELS] as Levels | undefined;
  // A copy keeps its source's levels while it keeps its corners (moved, bent,
  // coloured); one welded or cut has other corners, and only its own shape.
  return levels !== undefined && levels.vertices === geometry.getAttribute('position').count ? levels : undefined;
}

/**
 * `full`, carrying `cheaper` (finest first). Returns a new indexed geometry of
 * the same shape as `full`; the ones passed in are not kept.
 *
 * `shadow` is which level casts its shadow (0 is `full`): the first cheaper
 * one unless told otherwise.
 */
export function withLevels(full: BufferGeometry, cheaper: readonly CheaperLevel[], shadow = Math.min(1, cheaper.length)): BufferGeometry {
  const shapes = [full, ...cheaper.map((level) => level.shape)];
  const out = new BufferGeometry();
  out.name = full.name;
  let vertices = 0;
  for (const shape of shapes) vertices += shape?.getAttribute('position').count ?? 0;
  for (const name of Object.keys(full.attributes)) {
    const source = full.getAttribute(name) as BufferAttribute;
    const Ctor = source.array.constructor as new (n: number) => Float32Array;
    const array = new Ctor(vertices * source.itemSize);
    let at = 0;
    for (const shape of shapes) {
      if (!shape) continue;
      const from = shape.getAttribute(name) as BufferAttribute | undefined;
      if (!from) throw new Error(`withLevels: a cheaper level has no "${name}", which the full shape has`);
      array.set(from.array, at);
      at += from.array.length;
    }
    out.setAttribute(name, new BufferAttribute(array, source.itemSize, source.normalized));
  }
  const Index = vertices > 65535 ? Uint32Array : Uint16Array;
  const corners: number[] = [];
  const start: number[] = [];
  const count: number[] = [];
  let first = 0;
  for (const shape of shapes) {
    start.push(corners.length);
    if (shape) {
      const own = shape.getAttribute('position').count;
      const total = shape.index ? shape.index.count : own;
      for (let i = 0; i < total; i += 1) corners.push(first + (shape.index ? shape.index.getX(i) : i));
      first += own;
    }
    count.push(corners.length - start[start.length - 1]!);
  }
  const all = new Index(corners);
  out.setIndex(new BufferAttribute(all.slice(0, count[0]!), 1));
  const levels: Levels = {
    index: new BufferAttribute(all, 1),
    start,
    count,
    vertices,
    below: [Infinity, ...cheaper.map((level) => level.below)],
    shadow,
  };
  for (let i = 1; i < levels.below.length; i += 1) {
    if (!(levels.below[i]! < levels.below[i - 1]!)) throw new Error('withLevels: each level must be drawn below a smaller size than the last');
  }
  out.userData[LEVELS] = levels;
  // The full shape's own bound, not one of every vertex: what "how big on screen" is measured by.
  full.computeBoundingSphere();
  full.computeBoundingBox();
  out.boundingSphere = full.boundingSphere;
  out.boundingBox = full.boundingBox;
  return out;
}

/** One of a geometry's levels as a shape of its own (0 is the full one): for an exporter or a check, not for drawing. */
export function levelShape(geometry: BufferGeometry, level: number): BufferGeometry {
  const levels = levelsOf(geometry);
  if (!levels) return geometry;
  const out = new BufferGeometry();
  for (const [name, attribute] of Object.entries(geometry.attributes)) out.setAttribute(name, attribute);
  const start = levels.start[level]!;
  out.setIndex(new BufferAttribute(levels.index.array.slice(start, start + levels.count[level]!), 1));
  return out;
}

/**
 * The biggest radius on screen, pixels, at which a circle of `sides` is out by
 * no more than `error` pixels at the middle of a side: `error / (1 - cos(π / sides))`.
 */
export function roundFrom(sides: number, error = 1): number {
  return error / (1 - Math.cos(Math.PI / sides));
}

/** How many sides round and rings top to bottom: `2 × sides × (rings - 1)` triangles. */
export interface RoundShape {
  readonly sides: number;
  readonly rings: number;
}

/**
 * **A ball is 80 triangles to 224**, never fewer and never more. Jim, 26
 * December 2026, looking at wireframes of every size: *"yes 224 is a good
 * maximum"*, then *"80 is the minimum for a ball"*. One too small to be worth
 * 80 is not drawn at all.
 */
export const BALL_MOST: RoundShape = { sides: 16, rings: 8 };
export const BALL_LEAST: RoundShape = { sides: 10, rings: 5 };

/** A ball is drawn at {@link BALL_LEAST} once its radius on screen is under this many pixels (100 across). */
export const BALL_LEAST_BELOW_PX = 50;

/**
 * **The one ball finer than {@link BALL_MOST}: a child's head filling most of
 * the screen.** Jim, 26 December 2026, on the character creator: *"Child's head
 * needs more polys when up close. Ie when full screen or almost full screen."*
 * At every other size it is {@link BALL_MOST} or less, the walking view
 * included. 960 triangles: beside it in a selfie, with the drawn line on, 728
 * still had a corner at the cheek and 1,368 looked no rounder.
 */
export const HEAD_CLOSE: RoundShape = { sides: 32, rings: 16 };

/**
 * What {@link closeUp} draws from: her head 180 pixels across. The two are out
 * by a pixel and a half there. Walking, her head is about 110 across.
 */
const CLOSE_UP_PX_PER_METRE = 136;

/** Part of a child's head: `close` when her head fills much of the screen, `plain` at every other size. */
export function closeUp(close: BufferGeometry, plain: BufferGeometry): BufferGeometry {
  close.computeBoundingSphere();
  const out = withLevels(close, [{ shape: plain, below: CLOSE_UP_PX_PER_METRE * close.boundingSphere!.radius }]);
  out.userData[CLOSE_UP] = true;
  return out;
}

const CLOSE_UP = 'closeUp';

/** Whether {@link closeUp} made it. */
export function isCloseUp(geometry: BufferGeometry): boolean {
  return geometry.userData[CLOSE_UP] === true;
}

/**
 * Something only roughly round — a bulb, a knob, a berry, a pebble: 20
 * triangles. Jim: *"a ball by definition is round, but a bulb not so."*
 */
export const LUMP: RoundShape = { sides: 5, rings: 3 };

/** A sphere of `2 × sides × (rings - 1)` triangles: {@link BALL_MOST}, {@link BALL_LEAST} or {@link LUMP}. */
export function sphere(radius: number, shape: RoundShape): SphereGeometry {
  return new SphereGeometry(radius, shape.sides, shape.rings);
}

/**
 * **A bulb on a string of lights.** 20 triangles is enough for the bulb, but the
 * drawn line round it then reads as a pentagon: beside her it is a circle, 80,
 * and 20 once it is 10 pixels across.
 */
export function bulb(radius: number): BufferGeometry {
  return withLevels(
    sphere(radius, BALL_LEAST),
    [
      { shape: sphere(radius, { sides: 8, rings: 4 }), below: 10 },
      { shape: sphere(radius, LUMP), below: 5 },
      { shape: new OctahedronGeometry(radius), below: 3.2 },
      // Two or three pixels, as nearly every bulb in the park is from anywhere: as big on the screen as the one before.
      { shape: new TetrahedronGeometry(radius * 1.22), below: 2.2 },
    ],
    2,
  );
}

/**
 * The nearest anything her own size is ever seen, pixels a metre: the character
 * creator, where her head is about 540 pixels across. Everything a `blob` makes
 * is a creature or a thing she holds, so it is what they are all sized for.
 */
const CLOSEST_PX_PER_METRE = 450;

/**
 * How round something `radius` metres big needs to be with no cheaper level:
 * {@link BALL_LEAST} up to 100 pixels across at the closest she ever sees it,
 * {@link BALL_MOST} from 200, and evenly between.
 */
export function roundFor(radius: number): RoundShape {
  const across = 2 * radius * CLOSEST_PX_PER_METRE;
  const share = Math.max(0, Math.min(1, (across - 100) / 100));
  const half = Math.round(BALL_LEAST.rings + share * (BALL_MOST.rings - BALL_LEAST.rings));
  return { sides: half * 2, rings: half };
}

/** A ball: {@link BALL_MOST} close to, {@link BALL_LEAST} once its radius on screen is under `below` pixels. */
export function ballLevels(radius: number, below = BALL_LEAST_BELOW_PX): BufferGeometry {
  return withLevels(sphere(radius, BALL_MOST), [{ shape: sphere(radius, BALL_LEAST), below }]);
}

/**
 * A ball in a heap of a thousand: a ball at every size she sees one at, then
 * the steps a {@link bulb} takes. Always a whole one. Its top alone was tried,
 * as its neighbours hide the rest, but they do not for one lying on the heap:
 * from across the park those were cut in half.
 */
export function heapedBallLevels(radius: number): BufferGeometry {
  return withLevels(sphere(radius, BALL_MOST), [
    { shape: sphere(radius, BALL_LEAST), below: BALL_LEAST_BELOW_PX },
    { shape: sphere(radius, { sides: 8, rings: 4 }), below: 10 },
    { shape: sphere(radius, LUMP), below: 5 },
    { shape: new OctahedronGeometry(radius), below: 2 },
  ]);
}

/**
 * Gives a shape made by joining others the cheaper levels its parts had. The
 * joined vertices must be the parts' own, all of them, part after part
 * (`world/staticBatch.ts`), each part's corners turned round if `turned`.
 *
 * A part changes level at a size of its own; the joined shape is drawn at one
 * level, by its own size. So a level is kept by how many pixels a metre is
 * when it begins, and each part draws the cheapest of its own begun by then.
 */
export function carryLevels(joined: BufferGeometry, parts: readonly { readonly geometry: BufferGeometry; readonly turned: boolean }[]): void {
  const each = parts.map(({ geometry }) => {
    const levels = levelsOf(geometry);
    if (geometry.boundingSphere === null) geometry.computeBoundingSphere();
    return { levels, begins: levels?.below.map((below) => below / geometry.boundingSphere!.radius) ?? [Infinity] };
  });
  // Rounded, or the same tolerance on two parts would make two levels.
  const steps = [...new Set(each.flatMap(({ begins }) => begins.map((at) => (at === Infinity ? at : Math.round(at * 1000) / 1000))))].sort((a, b) => b - a);
  if (steps.length < 2) return;
  const corners: number[] = [];
  const start: number[] = [];
  const count: number[] = [];
  for (const step of steps) {
    start.push(corners.length);
    let first = 0;
    parts.forEach(({ geometry, turned }, i) => {
      const { levels, begins } = each[i]!;
      const vertices = geometry.getAttribute('position').count;
      const level = begins.filter((at) => at >= step - 0.001).length - 1;
      const index = levels?.index ?? geometry.index;
      const from = levels?.start[level] ?? 0;
      const to = from + (levels?.count[level] ?? index?.count ?? vertices);
      const corner = (c: number): number => first + (index ? index.getX(c) : c);
      for (let c = from; c + 2 < to; c += 3) corners.push(corner(c), corner(c + (turned ? 2 : 1)), corner(c + (turned ? 1 : 2)));
      first += vertices;
    });
    count.push(corners.length - start[start.length - 1]!);
  }
  if (joined.boundingSphere === null) joined.computeBoundingSphere();
  const { radius } = joined.boundingSphere!;
  const vertices = joined.getAttribute('position').count;
  const levels: Levels = {
    index: new BufferAttribute(vertices > 65535 ? new Uint32Array(corners) : new Uint16Array(corners), 1),
    start,
    count,
    below: steps.map((step) => step * radius),
    vertices,
    shadow: 1,
  };
  joined.userData[LEVELS] = levels;
}

/**
 * How far {@link farLevels}' shapes may stand from the real one, metres, and how
 * many pixels that is where each begins, nearest first. The two after it are how the
 * crowd's children are drawn (`LOD_LOW_TOLERANCE_M`): from where she stands, two
 * pixels at the most and about one as measured.
 */
const FAR_STEPS = [
  { tolerance: 0.01, pixels: 1.5 },
  { tolerance: 0.015, pixels: 2 },
  { tolerance: 0.025, pixels: 2 },
  { tolerance: 0.035, pixels: 1.5 },
  { tolerance: 0.12, pixels: 1.5 },
] as const;
/** The furthest one that casts its shadow may stand from it: the sun's map has a dot every 2.5 cm, and is blurred over several. */
const SHADOW_TOLERANCE = 0.035;

/**
 * A modelled thing — a pet's head, a ride's car — with cheaper drawings of
 * itself for when it is far off, worked out from it (`simplifyWithin`,
 * `core/instancedLod.ts`), so there is no second model to keep in step.
 *
 * Each is drawn from where its whole tolerance is a pixel and a half or two; what a
 * simplified part is really out by measures about half that. Its shadow is cast
 * by the cheapest within `inShadow` metres.
 */
export function farLevels(full: BufferGeometry, inShadow = SHADOW_TOLERANCE): BufferGeometry {
  full.computeBoundingSphere();
  const radius = full.boundingSphere!.radius;
  const cheaper: CheaperLevel[] = [];
  let triangles = triangleCount(full);
  let casts = 0;
  for (const { tolerance, pixels } of FAR_STEPS) {
    const shape = simplifyWithin(full, tolerance);
    // Not worth its corners unless it saves a tenth.
    if (!shape || triangleCount(shape) > triangles * (1 - LOD_MIN_SAVING)) continue;
    triangles = triangleCount(shape);
    cheaper.push({ shape, below: (pixels * radius) / tolerance });
    if (tolerance <= inShadow) casts = cheaper.length;
  }
  return cheaper.length > 0 ? withLevels(full, cheaper, Math.max(1, casts)) : full;
}

/**
 * `full`, casting its shadow from `shadow` and drawn as itself at every size:
 * for a thing whose shadow is out of proportion to what is seen of it.
 */
export function castingFrom(full: BufferGeometry, shadow: BufferGeometry): BufferGeometry {
  return withLevels(full, [{ shape: shadow, below: 0 }]);
}

/**
 * A box with rounded edges: with one bevel for a rounding once that is out by a
 * pixel, and a plain box once its edges are.
 */
export function roundedBox(width: number, height: number, depth: number, radius: number): BufferGeometry {
  const reach = Math.hypot(width, height, depth) / 2;
  const box = (steps: number): BufferGeometry => (steps > 0 ? new RoundedBoxGeometry(width, height, depth, steps, radius) : new BoxGeometry(width, height, depth));
  return withLevels(box(2), [
    { shape: box(1), below: reach / (radius * 0.08) },
    { shape: box(0), below: reach / (radius * 0.41) },
  ]);
}

/** What {@link tubeLevels} leaves on a tube for the drawing side: the stretches it can change level at. */
export interface Stretches {
  /** For {@link levelFor}: full, then cheaper. */
  readonly levels: Levels;
  /** Triangles of the full tube in one stretch (the last may have fewer), and of the cheaper one. */
  readonly fullEach: number;
  readonly cheaperEach: number;
  /** The cheaper tube's corners, stretch after stretch, over the same vertices. */
  readonly cheaper: Uint16Array | Uint32Array;
  /** How thick the tube is: its radius, metres. */
  readonly radius: number;
}

const STRETCHES = 'stretches';

export function stretchesOf(geometry: BufferGeometry): Stretches | undefined {
  const stretches = geometry.userData[STRETCHES] as Stretches | undefined;
  return stretches !== undefined && stretches.levels.vertices === geometry.getAttribute('position').count ? stretches : undefined;
}

/** A tube is drawn cheaper once its own radius is under this many pixels: past there its three sides and its longer lengths are out by about one. */
const TUBE_CHEAPER_BELOW_PX = 4;

/** How a tube's corners are laid out, for {@link tubeLevels}: `steps` lengths of `sides` quads, each quad two triangles, in that order in its index. */
export interface TubeLayout {
  readonly steps: number;
  readonly sides: number;
  readonly radius: number;
  /** The vertex at ring `ring` (0 to `steps`) and side `side` (0 to `sides`). */
  vertex(ring: number, side: number): number;
}

/**
 * Gives a tube a cheaper drawing for wherever it is far off: three sides, and
 * two of its lengths as one, over the same vertices. A quarter of the
 * triangles for one short index and no vertices.
 *
 * The two meet with no crack: a tube changes level only where one stretch ends
 * and the next begins, and both levels have that ring's own corners there.
 */
export function tubeLevels(tube: BufferGeometry, layout: TubeLayout): BufferGeometry {
  const { steps, sides, radius } = layout;
  const index = tube.index;
  if (!index || index.count !== steps * sides * 6) throw new Error(`tubeLevels: ${index?.count ?? 0} corners, not ${steps} lengths of ${sides} sides`);
  const corners: number[] = [];
  const columns = [0, 1, 2, 3].map((k) => Math.round((k * sides) / 3));
  for (let from = 0; from < steps; from += 2) {
    const to = Math.min(from + 2, steps);
    for (let k = 0; k < 3; k += 1) {
      const a = layout.vertex(from, columns[k]!), b = layout.vertex(to, columns[k]!);
      const c = layout.vertex(to, columns[k + 1]!), d = layout.vertex(from, columns[k + 1]!);
      corners.push(a, b, d, b, c, d);
    }
  }
  const vertices = tube.getAttribute('position').count;
  const stretches: Stretches = {
    levels: { index, start: [0, 0], count: [index.count, corners.length], below: [Infinity, TUBE_CHEAPER_BELOW_PX], vertices, shadow: 1 },
    fullEach: 2 * sides * 2,
    cheaperEach: 6,
    cheaper: vertices > 65535 ? new Uint32Array(corners) : new Uint16Array(corners),
    radius,
  };
  tube.userData[STRETCHES] = stretches;
  return tube;
}

/** Several tubes as one geometry, each still changing level along itself. All but the last must have an even number of lengths. */
export function mergedTubes(tubes: BufferGeometry[]): BufferGeometry {
  const parts = tubes.map(stretchesOf);
  const whole = mergeGeometries(tubes);
  if (!whole) throw new Error('mergedTubes: tubes with different attributes');
  const cheaper: number[] = [];
  let vertices = 0;
  parts.forEach((part, k) => {
    const first = parts[0];
    if (!part || !first) throw new Error('mergedTubes: not a tube with levels');
    const full = tubes[k]!.index!.count / 3;
    if (part.fullEach !== first.fullEach || part.radius !== first.radius) throw new Error('mergedTubes: the tubes are not alike');
    if (k < parts.length - 1 && full % part.fullEach !== 0) throw new Error('mergedTubes: an odd number of lengths');
    for (const corner of part.cheaper) cheaper.push(vertices + corner);
    vertices += tubes[k]!.getAttribute('position').count;
  });
  for (const tube of tubes) tube.dispose();
  const like = parts[0]!;
  const stretches: Stretches = {
    ...like,
    levels: { ...like.levels, index: whole.index!, count: [whole.index!.count, cheaper.length], vertices },
    cheaper: vertices > 65535 ? new Uint32Array(cheaper) : new Uint16Array(cheaper),
  };
  whole.userData[STRETCHES] = stretches;
  return whole;
}

/** {@link tubeLevels} for a `TubeGeometry`. */
export function plainTubeLevels(tube: TubeGeometry): TubeGeometry {
  const { tubularSegments: steps, radialSegments: sides, radius } = tube.parameters;
  tubeLevels(tube, { steps, sides, radius, vertex: (ring, side) => ring * (sides + 1) + side });
  return tube;
}

/**
 * Which level a thing `radius` pixels big on screen is drawn at, given the one
 * it has. Finer only past {@link LEVEL_SLACK}, coarser at once.
 */
export function levelFor(levels: Levels, current: number, radius: number): number {
  const below = levels.below;
  let level = current < below.length ? current : 0;
  while (level + 1 < below.length && radius < below[level + 1]!) level += 1;
  while (level > 0 && radius > below[level]! * LEVEL_SLACK) level -= 1;
  return level;
}
