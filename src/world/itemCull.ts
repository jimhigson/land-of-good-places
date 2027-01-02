import {
  AdditiveBlending,
  Box3,
  DynamicDrawUsage,
  InstancedBufferAttribute,
  Matrix4,
  Object3D,
  Sphere,
  Vector3,
  type BufferAttribute,
  type BufferGeometry,
  type Camera,
  type DirectionalLight,
  type Color,
  type InstancedMesh,
  type Light,
  type Material,
  type Mesh,
  type Scene,
  type WebGLRenderer,
} from 'three';
import { castingLevel, CASTS_CLOSE, GAP_TRIANGLES, levelFor, levelsOf, NOT_IN_SHADOW_MAP, pictureShare, REFERENCE_HEIGHT_PX, stretchesOf, type Levels, type Stretches } from '../core/detail';
import { tooSmall, TOO_SMALL_PX, UNSEEN_PX } from '../core/tooSmall';
import { inkCopies } from '../core/inkLook';
import { isLit } from '../core/rainbowBand';
import { shutIn } from '../core/shutIn';
import { drawing, narrowed } from '../core/pictureView';
import { CROWD_BOUNDS_MARGIN } from '../entities/npc/InstancedCrowd';
import { CULL_SQUARE_M, CULLS_ITSELF, nudgeReachOf, placedVersion, squareMinX, squareMinZ, squareOf, squareRank } from './cullSquares';
import { HORIZON_ITEM_STRIDE, HorizonCap, HorizonEye } from './horizon';
import { InstancePack, type InstanceRuns } from './instancePack';
import { drawsNothing, ShadowJoin } from './shadowJoin';
import type { World } from './World';

/**
 * **The world filed into squares once; each frame, squares are tested, not items.**
 *
 * Jim, December 2026: *"I'm not even sure we need to walk the whole scene.
 * Don't we have a spatial index in this game?"* and *"record the highest item
 * in each square, and skip the square entirely … if all of it is hidden."*
 *
 * ## What is filed, and how
 *
 * When the park is built, every static drawn mesh is filed into the
 * {@link CULL_SQUARE_M}-metre squares of `world/cullSquares.ts`:
 *
 * - **an instanced mesh by instance** — each instance's bounding sphere goes in
 *   the square under its centre. Instances are laid out by square where they
 *   are made (`core/tiledInstances.ts`), so a square's instances are one range
 *   of the instance buffer.
 * - **any other mesh by triangle** — each triangle goes in the square under its
 *   centre. An opaque mesh gets a second index, its triangles sorted by square
 *   (stable within one), built and uploaded **once**; a see-through one keeps
 *   its own order, since blending would show a new one, and its squares are
 *   simply the runs of that order that share one.
 *
 * Each mesh's triangles or instances in one square are a **cell**, with its own
 * box. Each square is the union of its cells: its footprint, its lowest ground
 * and the top of its highest item — the box the frustum is asked about — and
 * the cap of all of it over the planet's curve, which the horizon is asked
 * about (`world/horizon.ts`, the one owner of that maths). The box is built
 * from the real, bent geometry, so it holds what is drawn wherever the ground
 * curves away.
 *
 * ## What a frame costs
 *
 * Nothing static is copied or uploaded per frame. When three draws a filed
 * mesh, the culler (which wraps `renderBufferDirect`) draws the ranges of it
 * that lie in visible squares instead of the whole of it:
 *
 * 1. A square wholly outside the view, or wholly below the horizon, is skipped
 *    with everything in it — one test.
 * 2. A square wholly inside it is drawn whole — one test.
 * 3. Only in a square the edge of the view passes through is each cell asked
 *    on its own box. The horizon is asked of every cell, and of every part of
 *    a thing that moves: from a ride near the ground, a building's roof stands
 *    above it and the rest does not.
 *
 * Visible cells that are neighbours in the buffer are one draw; a gap of under
 * {@link GAP_TRIANGLES} hidden triangles between two is drawn rather than
 * split (a draw costs more than that many triangles). A mesh's runs are drawn
 * with `WEBGL_multi_draw` where the browser has it (iPhone Safari 15+, Chrome),
 * as one call per run where it does not. An instanced mesh's runs in the
 * picture are packed into one a level of detail ({@link InstancePack}); in a
 * shadow map they are one instanced call each, starting from their own instance
 * by moving the attribute pointers along the buffer already on the card (WebGL 2
 * has no base instance).
 * A square's verdict and a mesh's runs are kept until the camera moves.
 *
 * ## Levels of detail
 *
 * A geometry may carry cheaper drawings of itself (`core/detail.ts`). The
 * culler picks which to draw where it already knows how near things are: a
 * filed instanced mesh cell by cell, by the nearest corner of the cell's box;
 * anything else (a sweep, a roamer, a thing left to three) as one, by its own
 * bound. A shadow is cast from the level the shape names for it, always.
 *
 * ## What is out of sight is not even visited
 *
 * three visits every object in the scene for the picture and again for each
 * shadow map, and asks of each whether it is in view: on foot that was most of
 * a frame's drawing time. So a whole ride, booth, carriage or building
 * ({@link Whole}) that a pass cannot see is out of the scene for the length of
 * that pass. {@link ItemCull.census} and every rule here are unchanged by it:
 * it leaves out only what would have been asked about part by part and not
 * drawn: off the screen or below the horizon for the picture and its lines, out
 * of the light's own view for a shadow. (The horizon was tried for the shadows
 * too, on each group with its shadow: it left out nothing the light's view had
 * not, at noon or late in the day.)
 *
 * ## Too small to draw
 *
 * One rule for everything (`core/tooSmall.ts`), asked of a thing by its whole
 * bound ({@link ItemCull.isTooSmall}), and of each instance of a mesh of many.
 * Always by its size to the eye, never by whether it is in view, so what is
 * behind her still throws its shadow.
 *
 * ## Shadows still fall from what is off the screen
 *
 * The sun's shadow pass draws through the same wrap, with the shadow camera's
 * own view: a bush just off the left of the picture still throws its shadow
 * onto it. The horizon plays no part there — the sun is not the eye. What the
 * light's way into the picture never passes is not drawn there at all
 * ({@link reachPlanes}): on foot at sunset that is half of what the map would hold.
 *
 * ## What is not filed
 *
 * - **Things that move inside a fixed area** (a ride, a fountain, a ball pit)
 *   are filed once by the whole volume they sweep, and drawn or skipped as one.
 * - **Things that roam** (her, her pets, the parade) are asked the horizon
 *   once a frame each; three asks them the frustum.
 * - **Anything that draws itself** (the crowd culls and packs its own
 *   children), anything rigged, morphing or drawn with several materials is
 *   left to three, on purpose. So is anything marked where it is made with
 *   `userData[CULLS_ITSELF]` (`world/cullSquares.ts`): the opt-out for a mesh
 *   built to be drawn whole. {@link ItemCull.census} says which is which for
 *   every drawn mesh, and `check:cull-audit` fails on a mesh nobody decided.
 *
 * ## The world is not walked per frame
 *
 * The scene is walked once, when the culler arrives. After that it hears of
 * every child added or removed anywhere in the scene (`childadded` /
 * `childremoved`) and files or unfiles just that subtree. Movement is caught
 * cheaply rather than polled per mesh: a filed mesh's world matrix can only
 * change through the lowest node above it that three still recomposes each
 * frame (its **hinge**: `staticFreeze.ts` freezes the rest), and there are
 * far fewer hinges than meshes, so a frame compares the hinges' matrices and
 * nothing else. A mesh found to have moved is handed back to three for good,
 * and `check:cull-audit` names it, so it can be declared as what it is.
 *
 * `?itemCull=0` turns it off, for a before-and-after.
 */

/** Milliseconds of filing a frame may spend once the first build is done (lazy chunks, stalls appearing). */
const FILE_BUDGET_MS = 1;
/** How many views other than an eye's are kept: the cameras of the lights that cast a shadow. */
const MOST_LIGHT_VIEWS = 16;

/** A filed mesh that has to be re-filed this many times is handed back to three: it is animated. */
const REFILES_BEFORE_DEMOTION = 3;

/** Whether the URL asks for item culling (on unless `?itemCull=0`). */
export function itemCullRequested(search: string = typeof location === 'undefined' ? '' : location.search): boolean {
  return new URLSearchParams(search).get('itemCull') !== '0';
}

/** Things declared to the culler by the game: see {@link itemCullRoots}. */
export interface CullRoots {
  /** Moves only inside the volume it sweeps: filed once by that volume (its box now, or `within`'s, grown by `reach` metres). */
  readonly sweeps: readonly { readonly name: string; readonly root: Object3D; readonly within?: Object3D; readonly reach?: number }[];
  /** Roams anywhere: asked the horizon by a sphere of `radius` round its root, once a frame. */
  readonly roamers: readonly { readonly name: string; readonly root: Object3D; readonly radius: number }[];
  /** Left to three on purpose, with the reason. */
  /**
   * Left to three on purpose, with the reason. With `eachWithin`, its instanced
   * meshes are still skipped by the eye when no instance, grown by that many
   * metres, is on the screen ({@link Unfiled}) — only for meshes drawn exactly
   * where their instances' matrices put them, never ones a shader moves.
   */
  readonly leftToThree: readonly { readonly name: string; readonly root: Object3D; readonly eachWithin?: number }[];
  /**
   * Small things that change too often to file (flowers): each instance is
   * asked on its own, and only what can be seen is sent to the card
   * ({@link LivePack}).
   */
  readonly packed: readonly { readonly name: string; readonly root: Object3D }[];
}

const NO_ROOTS: CullRoots = { sweeps: [], roamers: [], leftToThree: [], packed: [] };

/** What a drawn mesh is to the culler: {@link ItemCull.census}. */
export type CullClass =
  | 'grid'
  | `sweep:${string}`
  | `roamer:${string}`
  | `three:${string}`
  /** Filed as static, then found moving (or its instances changing): handed back to three for good. */
  | `moving:${string}`
  /** Not decided by anyone: a check failure. */
  | `undecided:${string}`;

const GL_TRIANGLES = 4;
const GL_FLOAT = 5126;
const GL_ARRAY_BUFFER = 34962;
const GL_VERTEX_ATTRIB_ARRAY_BUFFER_BINDING = 34975;

const OUT = 0;
const IN = 1;
const PARTIAL = 2;

/** A record's verdict on a draw: whole, as three would; nothing; or {@link Runs}. */
type Runs = { stamp: number; content: number; n: number; start: Int32Array; count: Int32Array; level: Uint8Array; cellLevel: Uint8Array };

interface MultiDraw {
  multiDrawElementsWEBGL(mode: number, counts: Int32Array, countsOffset: number, type: number, offsets: Int32Array, offsetsOffset: number, drawCount: number): void;
  multiDrawArraysWEBGL(mode: number, firsts: Int32Array, firstsOffset: number, counts: Int32Array, countsOffset: number, drawCount: number): void;
}

type RenderBufferDirect = WebGLRenderer['renderBufferDirect'];

/** One way of looking at the world this frame: the eye, or a shadow camera. */
class View {
  readonly id: number;
  /** Bumped whenever what this view sees may have changed: its camera moved, or something was filed. */
  stamp = 0;
  content = -1;
  readonly key = new Float64Array(32).fill(NaN);
  /** Room for the six of a camera, and for a light's, every one that {@link reachPlanes} may add. */
  readonly planes = new Float64Array(21 * 4);
  /** Where the planes in use end. */
  end = 24;
  /** For a light's view: the eye's view its extra planes were made for. */
  eyeStamp = -1;
  readonly eye = new HorizonEye();
  /** The row of `projection × view` that gives clip-space w, and the lens (`projection[5]`): how big a thing is on screen. */
  readonly w = new Float64Array(4);
  lens = 1;
  horizon: boolean;
  /** A lamp's, close over what it lights ({@link CASTS_CLOSE}). */
  close = false;
  /** What {@link shutIn} said when it was set; and for a light, whether no shadow of its is in the picture. */
  shut = 0;
  blind = false;
  squareStamp = new Uint32Array(0);
  squareState = new Uint8Array(0);

  constructor(id: number, horizon: boolean) {
    this.id = id;
    this.horizon = horizon;
  }
}

/** Whether a box (6 floats from `at`: min xyz, max xyz) is OUT, IN or PARTIAL of a plane set. */
function boxAgainst(planes: Float64Array, box: ArrayLike<number>, at: number, end = 24): number {
  const x0 = box[at]!, y0 = box[at + 1]!, z0 = box[at + 2]!;
  const x1 = box[at + 3]!, y1 = box[at + 4]!, z1 = box[at + 5]!;
  let inside = true;
  for (let p = 0; p < end; p += 4) {
    const nx = planes[p]!, ny = planes[p + 1]!, nz = planes[p + 2]!, d = planes[p + 3]!;
    // The corner furthest along the normal, and the one furthest against it.
    const far = nx * (nx > 0 ? x1 : x0) + ny * (ny > 0 ? y1 : y0) + nz * (nz > 0 ? z1 : z0) + d;
    if (far < 0) return OUT;
    const near = nx * (nx > 0 ? x0 : x1) + ny * (ny > 0 ? y0 : y1) + nz * (nz > 0 ? z0 : z1) + d;
    if (near < 0) inside = false;
  }
  return inside ? IN : PARTIAL;
}

/** Pixels of the reference picture's height per unit of clip-space half-height. */
const HALF_HEIGHT_PX = REFERENCE_HEIGHT_PX / 2;

/** The largest a sphere of `radius` metres could be drawn with its centre in a box: its radius in the reference picture's pixels. */
function pixelsAtNearest(view: View, box: ArrayLike<number>, at: number, radius: number): number {
  const a = view.w[0]!, b = view.w[1]!, c = view.w[2]!;
  const w = a * box[a > 0 ? at : at + 3]! + b * box[b > 0 ? at + 1 : at + 4]! + c * box[c > 0 ? at + 2 : at + 5]! + view.w[3]!;
  return w > 1e-6 ? (radius * view.lens * HALF_HEIGHT_PX) / w : Infinity;
}

/** The six planes of `projection × view`, normalised, inward. */
function planesFrom(pv: Float64Array, out: Float64Array): void {
  const m = pv;
  const rows: [number, number, number, number][] = [
    [m[3]! - m[0]!, m[7]! - m[4]!, m[11]! - m[8]!, m[15]! - m[12]!],
    [m[3]! + m[0]!, m[7]! + m[4]!, m[11]! + m[8]!, m[15]! + m[12]!],
    [m[3]! + m[1]!, m[7]! + m[5]!, m[11]! + m[9]!, m[15]! + m[13]!],
    [m[3]! - m[1]!, m[7]! - m[5]!, m[11]! - m[9]!, m[15]! - m[13]!],
    [m[3]! - m[2]!, m[7]! - m[6]!, m[11]! - m[10]!, m[15]! - m[14]!],
    [m[3]! + m[2]!, m[7]! + m[6]!, m[11]! + m[10]!, m[15]! + m[14]!],
  ];
  for (let i = 0; i < 6; i += 1) {
    const [a, b, c, d] = rows[i]!;
    const len = Math.hypot(a, b, c) || 1;
    out[i * 4] = a / len;
    out[i * 4 + 1] = b / len;
    out[i * 4 + 2] = c / len;
    out[i * 4 + 3] = d / len;
  }
}

/** A shadow is blurred this far past its caster's own edge at most, metres, and a little over. */
const SHADOW_SPREAD = 0.75;

/**
 * **Only what can throw its shadow into the picture.** Adds to a light's planes
 * those of everywhere light going along `dx, dy, dz` passes through on its way
 * into `eye`'s view, and returns where they end. A thing outside any of them is
 * neither in the picture nor between the light and anything that is.
 *
 * Where a plane of the view that the light never crosses into meets one that it
 * does, the plane through their edge that the light runs along is such a one.
 * (The first plane is another, but is left out: behind a thing at the edge of the
 * picture, the ground just past it still softens that thing's own shaded side.)
 */
function reachPlanes(eye: Float64Array, dx: number, dy: number, dz: number, out: Float64Array): number {
  let end = 24;
  const add = (a: number, b: number, c: number, d: number): void => {
    const len = Math.hypot(a, b, c);
    if (len < 1e-6) return;
    out[end] = a / len;
    out[end + 1] = b / len;
    out[end + 2] = c / len;
    out[end + 3] = d / len + SHADOW_SPREAD;
    end += 4;
  };
  const along = (p: number): number => eye[p]! * dx + eye[p + 1]! * dy + eye[p + 2]! * dz;
  for (let p = 0; p < 24; p += 4) {
    const stands = along(p);
    if (stands > 0) continue;
    for (let q = 0; q < 24; q += 4) {
      const falls = along(q);
      if (falls <= 0) continue;
      add(eye[p]! * falls - eye[q]! * stands, eye[p + 1]! * falls - eye[q + 1]! * stands, eye[p + 2]! * falls - eye[q + 2]! * stands, eye[p + 3]! * falls - eye[q + 3]! * stands);
    }
  }
  return end;
}

const pvScratch = new Float64Array(16);

/** `projection × matrixWorldInverse`, column-major like three's. */
function multiply(a: ArrayLike<number>, b: ArrayLike<number>, out: Float64Array): void {
  for (let c = 0; c < 4; c += 1) {
    for (let r = 0; r < 4; r += 1) {
      out[c * 4 + r] = a[r]! * b[c * 4]! + a[4 + r]! * b[c * 4 + 1]! + a[8 + r]! * b[c * 4 + 2]! + a[12 + r]! * b[c * 4 + 3]!;
    }
  }
}

function maxScaleOf(e: ArrayLike<number>, o = 0): number {
  return Math.sqrt(
    Math.max(
      e[o]! * e[o]! + e[o + 1]! * e[o + 1]! + e[o + 2]! * e[o + 2]!,
      e[o + 4]! * e[o + 4]! + e[o + 5]! * e[o + 5]! + e[o + 6]! * e[o + 6]!,
      e[o + 8]! * e[o + 8]! + e[o + 9]! * e[o + 9]! + e[o + 10]! * e[o + 10]!,
    ),
  );
}

function grow<T extends Int32Array | Float32Array | Float64Array | Uint8Array | Uint32Array>(a: T, need: number, make: (n: number) => T): T {
  if (a.length >= need) return a;
  const b = make(Math.max(need, a.length * 2, 16));
  b.set(a);
  return b;
}

/** Cells: a mesh's triangles or instances in one square, in buffer order. */
class Cells {
  n = 0;
  start = new Int32Array(16);
  count = new Int32Array(16);
  slot = new Int32Array(16);
  box = new Float32Array(96);
  /** The biggest instance's bounding radius, metres (instances only). */
  radius = new Float32Array(16);
  /** What each is to the horizon: a square's highest thing stands far above most of what is in it. */
  cap = new Float64Array(16 * HORIZON_ITEM_STRIDE);

  push(start: number, count: number, slot: number, box: ArrayLike<number>, radius = 0): void {
    const i = this.n;
    this.start = grow(this.start, i + 1, (k) => new Int32Array(k));
    this.count = grow(this.count, i + 1, (k) => new Int32Array(k));
    this.slot = grow(this.slot, i + 1, (k) => new Int32Array(k));
    this.box = grow(this.box, (i + 1) * 6, (k) => new Float32Array(k));
    this.radius = grow(this.radius, i + 1, (k) => new Float32Array(k));
    this.start[i] = start;
    this.count[i] = count;
    this.slot[i] = slot;
    this.radius[i] = radius;
    for (let k = 0; k < 6; k += 1) this.box[i * 6 + k] = box[k]!;
    this.cap = grow(this.cap, (i + 1) * HORIZON_ITEM_STRIDE, (k) => new Float64Array(k));
    capOfBox(box, 0, (box[0]! + box[3]!) / 2, (box[2]! + box[5]!) / 2, this.cap, i * HORIZON_ITEM_STRIDE);
    this.n = i + 1;
  }
}

const RECORD = Symbol.for('lgp.itemCull');
type Recorded = Object3D & { [RECORD]?: Drawn };

/** Whether a mesh gives light of its own, by day or night. */
function shines(material: Material): boolean {
  const m = material as Material & { isMeshBasicMaterial?: boolean; emissive?: Color; emissiveIntensity?: number };
  if (m.isMeshBasicMaterial === true || m.blending === AdditiveBlending) return true;
  return m.emissive !== undefined && (m.emissiveIntensity ?? 1) > 0 && m.emissive.r + m.emissive.g + m.emissive.b > 0;
}

/** The size on the screen under which a thing is not drawn: smaller for what shines. */
function leastFor(object: Mesh): number {
  return [object.material].flat().some(shines) ? UNSEEN_PX : TOO_SMALL_PX;
}

/** A cell's level when it is too small to draw at any. */
const NOT_DRAWN = 255;

/** The roamers that are never too small to draw: her, her pets, and the race's riders. */
const NEVER_HIDDEN: ReadonlySet<string> = new Set(['her', 'parade', 'rail race cart']);
/** Nor the balloons in her hand (`entities/HeldBalloon.ts`): a string would end in the air. */
const HELD = 'heldBalloons';

/** What {@link ItemCull.isTooSmall} remembers of a thing. */
interface Sized {
  frame: number;
  is: boolean;
  /** Below the horizon, itself, though what it is part of may stand above it. */
  under: boolean;
  readonly least: number;
  readonly crowd: boolean;
  /** The child it is part of, who is hidden whole. */
  readonly child: Object3D | null;
  childSmall: boolean;
}

/** Something the wrap decides for when three draws it. */
interface Drawn {
  readonly cls: CullClass;
  draw(cull: ItemCull, camera: Camera, scene: Scene, geometry: BufferGeometry, material: Material, object: Mesh, group: unknown): void;
}

/** The squares, and every square's box and cap. */
class Squares {
  readonly slotOf = new Map<number, number>();
  n = 0;
  id = new Int32Array(64);
  box = new Float64Array(64 * 6);
  cap = new Float64Array(64 * HORIZON_ITEM_STRIDE);
  dirty: number[] = [];

  slot(square: number): number {
    let s = this.slotOf.get(square);
    if (s !== undefined) return s;
    s = this.n;
    this.n += 1;
    this.id = grow(this.id, this.n, (k) => new Int32Array(k));
    this.box = grow(this.box, this.n * 6, (k) => new Float64Array(k));
    this.cap = grow(this.cap, this.n * HORIZON_ITEM_STRIDE, (k) => new Float64Array(k));
    this.id[s] = square;
    this.box.set([Infinity, Infinity, Infinity, -Infinity, -Infinity, -Infinity], s * 6);
    this.slotOf.set(square, s);
    return s;
  }

  /** Grows a square's box to hold `b`, and marks its cap for rebuilding. */
  hold(slot: number, b: ArrayLike<number>): void {
    const box = this.box;
    const o = slot * 6;
    let changed = false;
    for (let k = 0; k < 3; k += 1) {
      if (b[k]! < box[o + k]!) {
        box[o + k] = b[k]!;
        changed = true;
      }
      if (b[k + 3]! > box[o + k + 3]!) {
        box[o + k + 3] = b[k + 3]!;
        changed = true;
      }
    }
    if (changed) this.dirty.push(slot);
  }

  /** Rebuilds the caps of squares whose boxes grew: every corner of the box, which holds everything in the square. */
  settle(): void {
    for (const slot of this.dirty) {
      const o = slot * 6;
      const box = this.box;
      const square = this.id[slot]!;
      capOfBox(box, o, squareMinX(square) + CULL_SQUARE_M / 2, squareMinZ(square) + CULL_SQUARE_M / 2, this.cap, slot * HORIZON_ITEM_STRIDE);
    }
    this.dirty.length = 0;
  }
}

const triBox = new Float64Array(6);
const capScratch = new HorizonCap();

/** Writes the horizon's record of the box at `box[o]`, all eight corners of it, aimed at world `x`, `z`. */
function capOfBox(box: ArrayLike<number>, o: number, x: number, z: number, out: Float64Array, at: number): void {
  const cap = capScratch.reset(x, box[o + 1]!, z);
  for (let c = 0; c < 8; c += 1) cap.addSphere(box[o + (c & 1 ? 3 : 0)]!, box[o + 1 + (c & 2 ? 3 : 0)]!, box[o + 2 + (c & 4 ? 3 : 0)]!, 0);
  cap.write(out, at);
}
const boundScratch = new Vector3();

/** Whether three draws this node itself. */
function isDrawn(node: Object3D): boolean {
  const it = node as { isMesh?: boolean; isPoints?: boolean; isLine?: boolean; isSprite?: boolean };
  return it.isMesh === true || it.isPoints === true || it.isLine === true || it.isSprite === true;
}

/** A static mesh filed by triangle (or, instanced, by instance). */
abstract class Filed implements Drawn {
  readonly cls: CullClass = 'grid';
  readonly mesh: Mesh;
  readonly geometry: BufferGeometry;
  readonly cells = new Cells();
  /** Per view id. */
  protected readonly runs: Runs[] = [];
  private readonly linedRuns: Runs[] = [];
  /** Whether it is one thing drawn many times over, each a thing of its own to the drawn line. */
  protected readonly copies: boolean = false;
  refiles = 0;
  dead = false;
  /** Under what size on the screen a cell is not drawn (`core/tooSmall.ts`); 0 where a cell is a piece of a thing and not a thing. */
  protected least = 0;
  /** Bumped each time this record's cells are rebuilt. */
  content = 0;

  constructor(mesh: Mesh) {
    this.mesh = mesh;
    this.geometry = mesh.geometry;
  }

  abstract file(squares: Squares): void;
  /** Grows `box` to hold everything filed, in the world. */
  bound(box: Box3): void {
    const b = this.cells.box;
    for (let i = 0; i < this.cells.n * 6; i += 3) box.expandByPoint(boundScratch.set(b[i]!, b[i + 1]!, b[i + 2]!));
  }
  /** Gap allowed inside a run, in this record's units. */
  abstract gap(view: View): number;
  /** Where cell `c` starts at a level, and how much of it there is: the same at every level unless the levels are separate stretches of index. */
  startAt(c: number, _level: number): number {
    return this.cells.start[c]!;
  }
  countAt(c: number, _level: number): number {
    return this.cells.count[c]!;
  }
  /** The levels of detail its cells are drawn at, if it has any: see `core/detail.ts`. */
  levels(): Levels | undefined {
    return undefined;
  }
  /** Whether what three is about to draw is still what was filed. */
  abstract fits(geometry: BufferGeometry, material: Material, object: Mesh, group: unknown): boolean;
  abstract drawRuns(cull: ItemCull, runs: Runs, camera: Camera, scene: Scene, geometry: BufferGeometry, material: Material, object: Mesh): void;

  draw(cull: ItemCull, camera: Camera, scene: Scene, geometry: BufferGeometry, material: Material, object: Mesh, group: unknown): void {
    if (this.dead || !this.fits(geometry, material, object, group)) {
      cull.drawAsOne(camera, scene, geometry, material, object, group);
      if (!this.dead) cull.refile(this);
      return;
    }
    const view = cull.viewFor(camera);
    if (view === null) {
      cull.drawAsOne(camera, scene, geometry, material, object, group);
      return;
    }
    const runs = this.runsFor(cull, view, inkCopies.smallest * HALF_HEIGHT_PX);
    if (runs.n === 0) return;
    this.drawRuns(cull, runs, camera, scene, geometry, material, object);
  }

  /** The runs to draw through `view`: those of `lined` pixels or more, if only what gets a line is wanted. */
  runsFor(cull: ItemCull, view: View, lined = 0): Runs {
    if (!this.copies || !this.levels()) lined = 0;
    const kept = lined > 0 ? this.linedRuns : this.runs;
    let runs = kept[view.id];
    if (runs === undefined) {
      runs = { stamp: -1, content: -1, n: 0, start: new Int32Array(8), count: new Int32Array(8), level: new Uint8Array(8), cellLevel: new Uint8Array(0) };
      kept[view.id] = runs;
    }
    if (runs.stamp === view.stamp && runs.content === this.content) return runs;
    const t0 = performance.now();
    const cells = this.cells;
    const gap = this.gap(view);
    const planes = view.planes;
    let n = 0;
    let end = 0;
    let start = runs.start;
    let count = runs.count;
    let runLevel = runs.level;
    const levels = this.levels();
    const least = this.least;
    if ((levels || least > 0) && runs.cellLevel.length < cells.n) runs.cellLevel = grow(runs.cellLevel, cells.n, (k) => new Uint8Array(k));
    for (let c = 0; c < cells.n; c += 1) {
      const state = cull.squareState(view, cells.slot[c]!);
      if (state === OUT) continue;
      if (state === PARTIAL && (boxAgainst(planes, cells.box, c * 6, view.end) === OUT || (view.shut !== 0 && shutIn.hidesBox(cells.box, c * 6)))) continue;
      if (view.horizon && view.eye.hides(cells.cap, c * HORIZON_ITEM_STRIDE)) continue;
      let level = 0;
      if (levels || least > 0) {
        // To the eye, in every pass: what the picture leaves out throws no shadow either.
        const pixels = pixelsAtNearest(cull.mainView, cells.box, c * 6, cells.radius[c]!);
        if (least > 0 && tooSmall(pixels, runs.cellLevel[c] === NOT_DRAWN, least)) {
          runs.cellLevel[c] = NOT_DRAWN;
          continue;
        }
        if (levels) level = view.horizon ? levelFor(levels, runs.cellLevel[c]!, pixels) : view.close ? Math.max(0, levels.shadow - 1) : levels.shadow;
        runs.cellLevel[c] = level;
        if (levels?.count[level] === 0 || pixels < lined) continue;
      }
      const s = this.startAt(c, level);
      const e = s + this.countAt(c, level);
      if (n > 0 && s - end <= gap && level === runLevel[n - 1]) {
        if (e > end) end = e;
        count[n - 1] = end - start[n - 1]!;
        continue;
      }
      if (n >= start.length) {
        start = grow(start, n + 1, (k) => new Int32Array(k));
        count = grow(count, n + 1, (k) => new Int32Array(k));
        runLevel = grow(runLevel, n + 1, (k) => new Uint8Array(k));
      }
      runLevel[n] = level;
      start[n] = s;
      count[n] = e - s;
      end = e;
      n += 1;
    }
    runs.start = start;
    runs.count = count;
    runs.level = runLevel;
    runs.n = n;
    runs.stamp = view.stamp;
    runs.content = this.content;
    cull.planMs += performance.now() - t0;
    return runs;
  }
}

/** A plain mesh, filed by triangle. */
class FiledTriangles extends Filed {
  /** The geometry's own index (null when it has none), as filed. */
  readonly original: BufferAttribute | null;
  /** The triangles sorted by square, for an opaque indexed mesh; else null and the cells index the original order. */
  sorted: BufferAttribute | null = null;
  private indexVersion = -1;
  private positionVersion = -1;
  private readonly transparent: boolean;
  /** A tube's cheaper drawing (`tubeLevels`), if it has one: each cell's range of it, in {@link sorted} after the full one. */
  private stretches: Stretches | undefined;
  private cheaperStart = new Int32Array(0);
  private cheaperCount = new Int32Array(0);
  private multiStart = new Int32Array(8);
  private multiCount = new Int32Array(8);

  constructor(mesh: Mesh) {
    super(mesh);
    this.original = mesh.geometry.index;
    this.transparent = (mesh.material as Material).transparent;
  }

  gap(): number {
    return GAP_TRIANGLES * 3;
  }

  override levels(): Levels | undefined {
    return this.stretches?.levels;
  }
  override startAt(c: number, level: number): number {
    return level === 0 ? super.startAt(c, level) : this.cheaperStart[c]!;
  }
  override countAt(c: number, level: number): number {
    return level === 0 ? super.countAt(c, level) : this.cheaperCount[c]!;
  }

  file(squares: Squares): void {
    const geometry = this.geometry;
    const position = geometry.attributes['position'] as BufferAttribute;
    const index = this.original;
    const corners = index ? index.count : position.count;
    const triangles = Math.floor(corners / 3);
    this.indexVersion = index ? index.version : -1;
    this.positionVersion = position.version;
    const e = this.mesh.matrixWorld.elements;
    // Every vertex in the world, once.
    const vertices = position.count;
    const world = new Float32Array(vertices * 3);
    for (let v = 0; v < vertices; v += 1) {
      const x = position.getX(v), y = position.getY(v), z = position.getZ(v);
      world[v * 3] = e[0]! * x + e[4]! * y + e[8]! * z + e[12]!;
      world[v * 3 + 1] = e[1]! * x + e[5]! * y + e[9]! * z + e[13]!;
      world[v * 3 + 2] = e[2]! * x + e[6]! * y + e[10]! * z + e[14]!;
    }
    const square = new Int32Array(triangles);
    const boxes = new Float32Array(triangles * 6);
    const ix = index ? index.array : null;
    for (let t = 0; t < triangles; t += 1) {
      let x0 = Infinity, y0 = Infinity, z0 = Infinity, x1 = -Infinity, y1 = -Infinity, z1 = -Infinity;
      let sx = 0, sz = 0;
      for (let k = 0; k < 3; k += 1) {
        const v = ix ? (ix[t * 3 + k] as number) : t * 3 + k;
        const x = world[v * 3]!, y = world[v * 3 + 1]!, z = world[v * 3 + 2]!;
        if (x < x0) x0 = x;
        if (x > x1) x1 = x;
        if (y < y0) y0 = y;
        if (y > y1) y1 = y;
        if (z < z0) z0 = z;
        if (z > z1) z1 = z;
        sx += x;
        sz += z;
      }
      square[t] = squareOf(sx / 3, sz / 3);
      boxes.set([x0, y0, z0, x1, y1, z1], t * 6);
    }
    // A tube with a cheaper drawing is filed a stretch at a time, both
    // drawings of it in the square its full one's middle is in.
    const stretches = index && !this.transparent && triangles < 2_097_152 ? stretchesOf(geometry) : undefined;
    this.stretches = stretches;
    if (stretches) {
      const each = stretches.fullEach;
      for (let t = 0; t < triangles; t += each) {
        const end = Math.min(t + each, triangles);
        const mid = square[(t + end) >> 1]!;
        for (let k = t; k < end; k += 1) square[k] = mid;
      }
    }
    // Opaque and indexed: a second index, sorted by square (stable), so a
    // square's triangles are one range. Otherwise the cells follow the order
    // the triangles are already in.
    let order: Int32Array | null = null;
    if (index && !this.transparent) {
      const keys = new Float64Array(triangles);
      for (let t = 0; t < triangles; t += 1) keys[t] = squareRank(square[t]!) * 2_097_152 + t;
      keys.sort();
      order = new Int32Array(triangles);
      for (let t = 0; t < triangles; t += 1) order[t] = keys[t]! % 2_097_152;
      if (triangles >= 2_097_152) order = null;
    }
    if (order && index) {
      const Ctor = (index.array as Uint16Array | Uint32Array).constructor as Uint16ArrayConstructor | Uint32ArrayConstructor;
      const sortedArray = new Ctor(triangles * 3 + (stretches ? stretches.cheaper.length : 0));
      for (let t = 0; t < triangles; t += 1) {
        const from = order[t]! * 3;
        sortedArray[t * 3] = index.array[from] as number;
        sortedArray[t * 3 + 1] = index.array[from + 1] as number;
        sortedArray[t * 3 + 2] = index.array[from + 2] as number;
      }
      const IndexCtor = index.constructor as new (array: Uint16Array | Uint32Array, itemSize: number) => BufferAttribute;
      this.sorted = new IndexCtor(sortedArray, 1);
      this.sorted.name = 'itemCull:sorted';
    } else {
      this.sorted = null;
    }
    const thick = stretches ? stretches.radius * maxScaleOf(e) : 0;
    const cells = this.cells;
    cells.n = 0;
    let runStart = 0;
    let runSquare = -1;
    const box = triBox;
    for (let k = 0; k <= triangles; k += 1) {
      const t = k < triangles ? (order ? order[k]! : k) : -1;
      const sq = t >= 0 ? square[t]! : -2;
      if (sq !== runSquare) {
        if (runSquare >= 0) {
          const slot = squares.slot(runSquare);
          cells.push(runStart * 3, (k - runStart) * 3, slot, box, thick);
          squares.hold(slot, box);
        }
        runSquare = sq;
        runStart = k;
        box.set([Infinity, Infinity, Infinity, -Infinity, -Infinity, -Infinity]);
      }
      if (t < 0) break;
      const o = t * 6;
      for (let i = 0; i < 3; i += 1) {
        if (boxes[o + i]! < box[i]!) box[i] = boxes[o + i]!;
        if (boxes[o + 3 + i]! > box[3 + i]!) box[3 + i] = boxes[o + 3 + i]!;
      }
    }
    if (stretches && order) this.fileCheaper(stretches, order, triangles);
    this.content += 1;
  }

  /** Lays the cheaper stretches after the full ones in {@link sorted}, in the same order, and notes each cell's. */
  private fileCheaper(stretches: Stretches, order: Int32Array, triangles: number): void {
    const cells = this.cells;
    const out = this.sorted!.array as Uint16Array | Uint32Array;
    const { fullEach, cheaperEach, cheaper } = stretches;
    this.cheaperStart = new Int32Array(cells.n);
    this.cheaperCount = new Int32Array(cells.n);
    let at = triangles * 3;
    for (let c = 0; c < cells.n; c += 1) {
      this.cheaperStart[c] = at;
      const from = cells.start[c]! / 3, to = from + cells.count[c]! / 3;
      for (let k = from; k < to; k += 1) {
        if (order[k]! % fullEach !== 0) continue;
        const first = (order[k]! / fullEach) * cheaperEach * 3;
        out.set(cheaper.subarray(first, first + cheaperEach * 3), at);
        at += cheaperEach * 3;
      }
      this.cheaperCount[c] = at - this.cheaperStart[c]!;
    }
  }

  fits(geometry: BufferGeometry, material: Material, object: Mesh, group: unknown): boolean {
    if (geometry !== this.geometry || object.geometry !== geometry || group !== null) return false;
    if (geometry.index !== this.original) return false;
    if (this.original && this.original.version !== this.indexVersion) return false;
    if ((geometry.attributes['position'] as BufferAttribute).version !== this.positionVersion) return false;
    if ((material as Material & { wireframe?: boolean }).wireframe) return false;
    const range = geometry.drawRange;
    return range.start === 0 && range.count === Infinity;
  }

  override draw(cull: ItemCull, camera: Camera, scene: Scene, geometry: BufferGeometry, material: Material, object: Mesh, group: unknown): void {
    // Sorted for an opaque pass: a colour pass with a see-through material
    // (a building fading to glass) is drawn whole, in the triangles' own
    // order, which blending would otherwise show. Depth passes do not care.
    if (this.sorted && material.transparent && !isDepthMaterial(material)) {
      cull.drawWhole(camera, scene, geometry, material, object, group);
      return;
    }
    super.draw(cull, camera, scene, geometry, material, object, group);
  }

  drawRuns(cull: ItemCull, runs: Runs, camera: Camera, scene: Scene, geometry: BufferGeometry, material: Material, object: Mesh): void {
    const range = geometry.drawRange;
    const sorted = this.sorted;
    if (cull.joins(camera, material) && cull.shadowJoin.take(geometry, sorted ?? this.original, material, object, runs.start, runs.count, runs.n, 0, (sorted ?? this.original ?? (geometry.attributes['position'] as BufferAttribute)).count)) return;
    if (sorted) geometry.index = sorted;
    try {
      // three draws the first run, setting everything up; the rest follow
      // on the same program, buffers and state.
      range.start = runs.start[0]!;
      range.count = runs.count[0]!;
      cull.drawWhole(camera, scene, geometry, material, object, null);
      range.start = 0;
      range.count = Infinity;
      if (runs.n > 1) this.drawRest(cull, runs);
    } finally {
      range.start = 0;
      range.count = Infinity;
      if (sorted) geometry.index = this.original;
    }
  }

  private drawRest(cull: ItemCull, runs: Runs): void {
    const gl = cull.gl!;
    const index = this.sorted ?? this.original;
    const rest = runs.n - 1;
    const multi = cull.multiDraw;
    if (index) {
      const bytes = (index.array as Uint16Array).BYTES_PER_ELEMENT;
      const type = bytes === 4 ? gl.UNSIGNED_INT : bytes === 2 ? gl.UNSIGNED_SHORT : gl.UNSIGNED_BYTE;
      if (multi) {
        this.multiStart = grow(this.multiStart, rest, (k) => new Int32Array(k));
        this.multiCount = grow(this.multiCount, rest, (k) => new Int32Array(k));
        let total = 0;
        for (let i = 0; i < rest; i += 1) {
          this.multiStart[i] = runs.start[i + 1]! * bytes;
          this.multiCount[i] = runs.count[i + 1]!;
          total += runs.count[i + 1]!;
        }
        multi.multiDrawElementsWEBGL(GL_TRIANGLES, this.multiCount, 0, type, this.multiStart, 0, rest);
        cull.info!.update(total, GL_TRIANGLES, 1);
      } else {
        for (let i = 1; i < runs.n; i += 1) {
          gl.drawElements(GL_TRIANGLES, runs.count[i]!, type, runs.start[i]! * bytes);
          cull.info!.update(runs.count[i]!, GL_TRIANGLES, 1);
        }
      }
    } else if (multi) {
      let total = 0;
      for (let i = 0; i < rest; i += 1) total += runs.count[i + 1]!;
      multi.multiDrawArraysWEBGL(GL_TRIANGLES, runs.start, 1, runs.count, 1, rest);
      cull.info!.update(total, GL_TRIANGLES, 1);
    } else {
      for (let i = 1; i < runs.n; i += 1) {
        gl.drawArrays(GL_TRIANGLES, runs.start[i]!, runs.count[i]!);
        cull.info!.update(runs.count[i]!, GL_TRIANGLES, 1);
      }
    }
  }
}

function isDepthMaterial(material: Material): boolean {
  const m = material as Material & { isMeshDepthMaterial?: boolean; isMeshDistanceMaterial?: boolean };
  return Boolean(m.isMeshDepthMaterial || m.isMeshDistanceMaterial);
}

const instanceScratch = new Float64Array(6);
const levelSphere = new Sphere();
const shadowMatrix = new Matrix4();

/** An instanced mesh, filed by instance. */
class FiledInstances extends Filed {
  protected override readonly copies = true;
  private readonly instances: InstancedMesh;
  private matrixVersion = -1;
  private filedCount = -1;
  private trianglesEach = 1;
  /** What is in the picture, for as long as that is more than one run. */
  pack: InstancePack | null = null;

  constructor(mesh: InstancedMesh) {
    super(mesh);
    this.instances = mesh;
    this.least = leastFor(mesh);
  }

  /** In the picture its runs are packed, so nothing out of sight need be drawn to join two of them. */
  gap(view: View): number {
    return view.horizon ? 0 : Math.floor(GAP_TRIANGLES / this.trianglesEach);
  }

  override levels(): Levels | undefined {
    return levelsOf(this.geometry);
  }

  /** Whether the instances changed since they were filed (and should be filed again). */
  changed(): boolean {
    const mesh = this.instances;
    if (mesh.count !== this.filedCount) return true;
    return placedVersion(mesh) !== this.matrixVersion;
  }

  file(squares: Squares): void {
    const mesh = this.instances;
    const geometry = this.geometry;
    if (geometry.boundingSphere === null) geometry.computeBoundingSphere();
    const sphere = geometry.boundingSphere!;
    const index = geometry.index;
    const position = geometry.attributes['position'] as BufferAttribute;
    this.trianglesEach = Math.max(1, Math.floor((index ? index.count : position.count) / 3));
    this.matrixVersion = placedVersion(mesh);
    const reach = nudgeReachOf(mesh);
    this.filedCount = mesh.count;
    const me = mesh.matrixWorld.elements;
    const meshScale = maxScaleOf(me);
    const a = mesh.instanceMatrix.array;
    const cx = sphere.center.x, cy = sphere.center.y, cz = sphere.center.z;
    const cells = this.cells;
    cells.n = 0;
    const box = instanceScratch;
    let runStart = 0;
    let runSquare = -1;
    let biggest = 0;
    for (let i = 0; i <= mesh.count; i += 1) {
      let sq = -2;
      let wx = 0, wy = 0, wz = 0, r = 0;
      const o = i * 16;
      const hidden = i < mesh.count && drawsNothing(a, o);
      if (i < mesh.count && !hidden) {
        const lx = a[o]! * cx + a[o + 4]! * cy + a[o + 8]! * cz + a[o + 12]!;
        const ly = a[o + 1]! * cx + a[o + 5]! * cy + a[o + 9]! * cz + a[o + 13]!;
        const lz = a[o + 2]! * cx + a[o + 6]! * cy + a[o + 10]! * cz + a[o + 14]!;
        wx = me[0]! * lx + me[4]! * ly + me[8]! * lz + me[12]!;
        wy = me[1]! * lx + me[5]! * ly + me[9]! * lz + me[13]!;
        wz = me[2]! * lx + me[6]! * ly + me[10]! * lz + me[14]!;
        r = sphere.radius * maxScaleOf(a, o) * meshScale + reach;
        sq = squareOf(wx, wz);
      }
      // A hidden instance draws nothing: it joins whichever cell it is in the middle of.
      if (hidden) continue;
      if (sq !== runSquare) {
        if (runSquare >= 0) {
          const slot = squares.slot(runSquare);
          cells.push(runStart, i - runStart, slot, box, biggest);
          squares.hold(slot, box);
        }
        runSquare = sq;
        runStart = cells.n === 0 ? 0 : i;
        biggest = 0;
        box.set([Infinity, Infinity, Infinity, -Infinity, -Infinity, -Infinity]);
      }
      if (i >= mesh.count) break;
      // Its size is its own; only the box makes room for where it is pushed.
      if (r - reach > biggest) biggest = r - reach;
      if (wx - r < box[0]!) box[0] = wx - r;
      if (wy - r < box[1]!) box[1] = wy - r;
      if (wz - r < box[2]!) box[2] = wz - r;
      if (wx + r > box[3]!) box[3] = wx + r;
      if (wy + r > box[4]!) box[4] = wy + r;
      if (wz + r > box[5]!) box[5] = wz + r;
    }
    // Hidden instances at the very end belong to the last cell.
    if (cells.n > 0) {
      const last = cells.n - 1;
      cells.count[last] = mesh.count - cells.start[last]!;
    }
    this.content += 1;
  }

  fits(geometry: BufferGeometry, material: Material, object: Mesh, group: unknown): boolean {
    if (geometry !== this.geometry || object.geometry !== geometry || group !== null) return false;
    if ((material as Material & { wireframe?: boolean }).wireframe) return false;
    if (this.instances.count !== this.filedCount) return false;
    const range = geometry.drawRange;
    return range.start === 0 && range.count === Infinity;
  }

  /** Whether its runs in the picture are packed: not one alone, nor something see-through with levels, which must keep its order. */
  packs(runs: InstanceRuns, material: Material): boolean {
    return runs.n > 1 && !(this.levels() && material.transparent);
  }

  drawRuns(cull: ItemCull, runs: Runs, camera: Camera, scene: Scene, geometry: BufferGeometry, material: Material, object: Mesh): void {
    const mesh = this.instances;
    const total = mesh.count;
    const levels = this.levels();
    const index = geometry.index;
    const range = geometry.drawRange;
    if (cull.joins(camera, material)) {
      const corners = (index ?? geometry.attributes['position'] as BufferAttribute).count;
      const casts = levels ? castingLevel(levels, camera) : 0;
      const from = levels?.start[casts] ?? 0;
      const count = levels?.count[casts] ?? corners;
      if (cull.shadowJoin.takeInstances(geometry, levels?.index ?? index, material, mesh, runs.n, runs.start, runs.count, from, count)) return;
    }
    if (levels) geometry.index = levels.index;
    try {
      // From the first instance: three draws it as it is, with a smaller count.
      if (runs.n === 1 && runs.start[0] === 0) {
        mesh.count = runs.count[0]!;
        if (levels) {
          range.start = levels.start[runs.level[0]!]!;
          range.count = levels.count[runs.level[0]!]!;
        }
        cull.drawWhole(camera, scene, geometry, material, object, null);
        return;
      }
      // Otherwise three sets up and draws nothing (a count of 0), and each run
      // is drawn from its own first instance by moving the instanced
      // attributes' pointers along their buffers — then put back. In the
      // picture all the runs at one level are packed into one first.
      mesh.count = 0;
      cull.drawWhole(camera, scene, geometry, material, object, null);
      const packs = camera === cull.mainCamera && this.packs(runs, material);
      if (packs) (this.pack ??= new InstancePack()).lay(runs);
      cull.drawInstanceRuns(mesh, geometry, material, packs ? this.pack!.runs : runs, levels, packs ? this.pack : null);
    } finally {
      mesh.count = total;
      geometry.index = index;
      range.start = 0;
      range.count = Infinity;
    }
  }
}

/** A member of a {@link Sweep}: drawn when its sweep is, as three draws it. */
class SweepMember implements Drawn {
  readonly cls: CullClass;
  readonly sweep: Sweep;
  constructor(sweep: Sweep) {
    this.sweep = sweep;
    this.cls = `sweep:${sweep.name}`;
  }
  draw(cull: ItemCull, camera: Camera, scene: Scene, geometry: BufferGeometry, material: Material, object: Mesh, group: unknown): void {
    const view = cull.viewFor(camera);
    if (view !== null && !this.sweep.visibleIn(view)) return;
    cull.drawAsOne(camera, scene, geometry, material, object, group);
  }
}

/** Something that moves only inside a fixed volume: one box and one cap, filed once. */
class Sweep {
  readonly name: string;
  readonly box = new Float64Array(6);
  readonly cap = new Float64Array(HORIZON_ITEM_STRIDE);
  private readonly stamps: number[] = [];
  private readonly verdicts: boolean[] = [];

  constructor(name: string, box: Box3) {
    this.name = name;
    // flat-ok: a world-axis box for a frustum test made in world axes; it bounds the swept volume however the ground leans
    this.box.set([box.min.x, box.min.y, box.min.z, box.max.x, box.max.y, box.max.z]);
    const c = new Vector3();
    box.getCenter(c);
    // flat-ok: only an aim for the cap's direction from the planet's centre; the cap widens to take in all eight corners below
    const cap = new HorizonCap().reset(c.x, box.min.y, c.z);
    // flat-ok: the box's eight corners, which bound the volume at any lean
    for (let k = 0; k < 8; k += 1) cap.addSphere(k & 1 ? box.max.x : box.min.x, k & 2 ? box.max.y : box.min.y, k & 4 ? box.max.z : box.min.z, 0);
    cap.write(this.cap, 0);
  }

  visibleIn(view: View): boolean {
    if (this.stamps[view.id] === view.stamp) return this.verdicts[view.id]!;
    let visible = !view.blind && boxAgainst(view.planes, this.box, 0, view.end) !== OUT && (view.shut === 0 || !shutIn.hidesBox(this.box));
    if (visible && view.horizon && view.eye.hides(this.cap, 0)) visible = false;
    this.stamps[view.id] = view.stamp;
    this.verdicts[view.id] = visible;
    return visible;
  }
}

const roamerScratch = new Vector3();

/** A member of something that roams: asked the horizon in the eye's view, once a frame per roamer. */
class RoamerMember implements Drawn {
  readonly cls: CullClass;
  readonly roamer: Roamer;
  constructor(roamer: Roamer) {
    this.roamer = roamer;
    this.cls = `roamer:${roamer.name}`;
  }
  draw(cull: ItemCull, camera: Camera, scene: Scene, geometry: BufferGeometry, material: Material, object: Mesh, group: unknown): void {
    if (camera === cull.mainCamera && this.roamer.hidden(cull)) return;
    cull.drawAsOne(camera, scene, geometry, material, object, group);
  }
}

/** The fewest objects worth leaving out together, and the furthest across (metres) a still thing may be: a bigger one is always partly in view. */
const WHOLE_LEAST = 4;
const WHOLE_MOST_M = 80;

/** A part of the scene left out of a pass in one step when the pass cannot see it. */
interface Whole {
  readonly root: Object3D;
  readonly in: Sweep | Roamer;
  /** Made of filed things, so no longer whole once one of them moves or changes. */
  readonly still: boolean;
  out: boolean;
}

class Roamer {
  readonly name: string;
  readonly root: Object3D;
  readonly radius: number;
  private frame = -1;
  private verdict = false;
  constructor(name: string, root: Object3D, radius: number) {
    this.name = name;
    this.root = root;
    this.radius = radius;
  }
  visibleIn(view: View): boolean {
    const e = this.root.matrixWorld.elements;
    const x = e[12]!, y = e[13]!, z = e[14]!;
    const { planes } = view;
    if (view.blind || (view.shut !== 0 && shutIn.hidesSphere(x, y, z, this.radius))) return false;
    for (let p = 0; p < view.end; p += 4) if (planes[p]! * x + planes[p + 1]! * y + planes[p + 2]! * z + planes[p + 3]! < -this.radius) return false;
    return !view.horizon || !view.eye.hidesSphere(x, y, z, this.radius);
  }
  hidden(cull: ItemCull): boolean {
    if (this.frame === cull.frame) return this.verdict;
    const t0 = performance.now();
    roamerScratch.setFromMatrixPosition(this.root.matrixWorld);
    const { x, y, z } = roamerScratch;
    this.verdict = cull.mainView.eye.hidesSphere(x, y, z, this.radius) || shutIn.hidesSphere(x, y, z, this.radius);
    this.frame = cull.frame;
    cull.planMs += performance.now() - t0;
    return this.verdict;
  }
}

/** Left to three, with the reason (the census reads it; the wrap never sees one). */
class Left implements Drawn {
  readonly cls: CullClass;
  constructor(cls: CullClass) {
    this.cls = cls;
  }
  draw(cull: ItemCull, camera: Camera, scene: Scene, geometry: BufferGeometry, material: Material, object: Mesh, group: unknown): void {
    cull.drawAsOne(camera, scene, geometry, material, object, group);
  }
}

/**
 * **An instanced mesh whose instances change too often to file**, drawn as
 * three draws it, but not at all when none of its instances is in the view.
 * Three's own test is one sphere round all of them, which for a pool spread
 * over a room is the whole room: the reptile house's snakes were 98,000
 * triangles drawn with every snake off the screen. Stops at the first instance
 * seen, so it costs most when it saves the draw.
 */
class Unfiled implements Drawn {
  readonly cls: CullClass;
  private readonly mesh: InstancedMesh;
  /** Metres added to each instance's sphere. */
  private readonly within: number;
  /** Its shadow pass draws other instances than the eye's (the crowd): asked for the eye alone. */
  private readonly eyeOnly: boolean;
  constructor(cls: CullClass, mesh: InstancedMesh, within: number, eyeOnly: boolean) {
    this.cls = cls;
    this.mesh = mesh;
    this.within = within;
    this.eyeOnly = eyeOnly;
  }

  draw(cull: ItemCull, camera: Camera, scene: Scene, geometry: BufferGeometry, material: Material, object: Mesh, group: unknown): void {
    if (!this.eyeOnly || camera === cull.mainCamera) {
      const view = cull.viewFor(camera);
      if (view !== null) {
        const t0 = performance.now();
        const seen = this.seenIn(view);
        cull.planMs += performance.now() - t0;
        if (!seen) return;
      }
    }
    cull.drawAsOne(camera, scene, geometry, material, object, group);
  }

  /** Whether any instance's sphere touches the view's frustum. */
  seenIn(view: View): boolean {
    const mesh = this.mesh;
    const geometry = mesh.geometry;
    if (geometry.boundingSphere === null) geometry.computeBoundingSphere();
    const { center, radius } = geometry.boundingSphere!;
    const me = mesh.matrixWorld.elements;
    const meshScale = maxScaleOf(me);
    const a = mesh.instanceMatrix.array;
    const planes = view.planes;
    for (let i = 0; i < mesh.count; i += 1) {
      const o = i * 16;
      if (drawsNothing(a, o)) continue;
      const lx = a[o]! * center.x + a[o + 4]! * center.y + a[o + 8]! * center.z + a[o + 12]!;
      const ly = a[o + 1]! * center.x + a[o + 5]! * center.y + a[o + 9]! * center.z + a[o + 13]!;
      const lz = a[o + 2]! * center.x + a[o + 6]! * center.y + a[o + 10]! * center.z + a[o + 14]!;
      const x = me[0]! * lx + me[4]! * ly + me[8]! * lz + me[12]!;
      const y = me[1]! * lx + me[5]! * ly + me[9]! * lz + me[13]!;
      const z = me[2]! * lx + me[6]! * ly + me[10]! * lz + me[14]!;
      const r = radius * maxScaleOf(a, o) * meshScale + this.within;
      let inside = true;
      for (let p = 0; p < view.end && inside; p += 4) inside = planes[p]! * x + planes[p + 1]! * y + planes[p + 2]! * z + planes[p + 3]! >= -r;
      if (inside && !(view.horizon && view.eye.hidesSphere(x, y, z, r)) && !(view.shut !== 0 && shutIn.hidesSphere(x, y, z, r))) return true;
    }
    return false;
  }
}

/**
 * **An instanced mesh of small things that change too often to file**: just
 * before the picture is drawn, the instances that can be seen are copied, one
 * after another, into a buffer of the pack's own, and the mesh wears that
 * buffer for the length of the draw. Its owner's buffer, with every instance
 * at the index the owner knows it by, is never sent to the card and is back on
 * the mesh when the draw is done, so a tap or a highlight still finds instance
 * `i` at `i`.
 *
 * A thing off the screen, below the horizon or too small (`core/tooSmall.ts`)
 * is left out. For things that neither cast a shadow nor take one: there is one
 * picture.
 */
class LivePack extends Left {
  private readonly mesh: InstancedMesh;
  /** Which instances were too small at the last pack, for the slack. */
  private readonly small: Uint8Array;
  private readonly least: number;
  private readonly matrix: InstancedBufferAttribute;
  private readonly color: InstancedBufferAttribute | null;
  private count = 0;
  private stamp = -1;
  private matrixVersion = -1;
  private colorVersion = -1;
  private worn: { matrix: InstancedBufferAttribute; color: InstancedBufferAttribute | null; count: number } | null = null;

  constructor(cls: CullClass, mesh: InstancedMesh) {
    super(cls);
    this.mesh = mesh;
    this.small = new Uint8Array(mesh.instanceMatrix.count);
    this.least = leastFor(mesh);
    const of = (size: number): InstancedBufferAttribute => {
      const attribute = new InstancedBufferAttribute(new Float32Array(mesh.instanceMatrix.count * size), size);
      attribute.setUsage(DynamicDrawUsage);
      return attribute;
    };
    this.matrix = of(16);
    this.color = mesh.instanceColor ? of(3) : null;
  }

  wear(view: View): void {
    const mesh = this.mesh;
    const source = mesh.instanceMatrix;
    const colour = mesh.instanceColor;
    if (this.stamp !== view.stamp || this.matrixVersion !== source.version || this.colorVersion !== (colour?.version ?? -1)) {
      this.pack(view);
      this.stamp = view.stamp;
      this.matrixVersion = source.version;
      this.colorVersion = colour?.version ?? -1;
    }
    this.worn = { matrix: source, color: colour, count: mesh.count };
    mesh.instanceMatrix = this.matrix;
    if (this.color) mesh.instanceColor = this.color;
    mesh.count = this.count;
  }

  takeOff(): void {
    if (!this.worn) return;
    this.mesh.instanceMatrix = this.worn.matrix;
    this.mesh.instanceColor = this.worn.color;
    this.mesh.count = this.worn.count;
    this.worn = null;
  }

  private pack(view: View): void {
    const mesh = this.mesh;
    const geometry = mesh.geometry;
    if (geometry.boundingSphere === null) geometry.computeBoundingSphere();
    const { center, radius } = geometry.boundingSphere!;
    const me = mesh.matrixWorld.elements;
    const meshScale = maxScaleOf(me);
    const a = mesh.instanceMatrix.array;
    const out = this.matrix.array as Float32Array;
    const c = mesh.instanceColor?.array;
    const outColour = this.color?.array as Float32Array | undefined;
    const planes = view.planes;
    const w = view.w;
    let n = 0;
    for (let i = 0; i < mesh.count; i += 1) {
      const o = i * 16;
      if (drawsNothing(a, o)) continue;
      const lx = a[o]! * center.x + a[o + 4]! * center.y + a[o + 8]! * center.z + a[o + 12]!;
      const ly = a[o + 1]! * center.x + a[o + 5]! * center.y + a[o + 9]! * center.z + a[o + 13]!;
      const lz = a[o + 2]! * center.x + a[o + 6]! * center.y + a[o + 10]! * center.z + a[o + 14]!;
      const x = me[0]! * lx + me[4]! * ly + me[8]! * lz + me[12]!;
      const y = me[1]! * lx + me[5]! * ly + me[9]! * lz + me[13]!;
      const z = me[2]! * lx + me[6]! * ly + me[10]! * lz + me[14]!;
      const r = radius * maxScaleOf(a, o) * meshScale;
      const depth = w[0]! * x + w[1]! * y + w[2]! * z + w[3]!;
      const pixels = depth > 1e-6 ? (r * view.lens * HALF_HEIGHT_PX) / depth : Infinity;
      if ((this.small[i] = tooSmall(pixels, this.small[i] === 1, this.least) ? 1 : 0) && !isLit(mesh, i)) continue;
      let inside = true;
      for (let p = 0; p < view.end && inside; p += 4) inside = planes[p]! * x + planes[p + 1]! * y + planes[p + 2]! * z + planes[p + 3]! >= -r;
      if (!inside || view.eye.hidesSphere(x, y, z, r) || shutIn.hidesSphere(x, y, z, r)) continue;
      const t = n * 16;
      for (let k = 0; k < 16; k += 1) out[t + k] = a[o + k]!;
      if (c && outColour) for (let k = 0; k < 3; k += 1) outColour[n * 3 + k] = c[i * 3 + k]!;
      n += 1;
    }
    this.count = n;
    if (n === 0) return;
    for (const attribute of [this.matrix, this.color]) {
      if (!attribute) continue;
      attribute.clearUpdateRanges();
      attribute.addUpdateRange(0, n * attribute.itemSize);
      attribute.needsUpdate = true;
    }
  }
}

/** The lowest node above a mesh (or the mesh) whose world matrix three recomposes each frame; null if constant. */
function hingeOf(mesh: Object3D): Object3D | null {
  for (let node: Object3D | null = mesh; node; node = node.parent) {
    if (node.matrixWorldAutoUpdate === false) return null;
    if (node.matrixAutoUpdate) return node;
  }
  return null;
}

/** A hinge and what hangs from it. */
interface Hinge {
  readonly node: Object3D;
  readonly world: Float64Array;
  readonly records: Set<Filed>;
}

/** Why a mesh is left to three, by rule; null if it can be filed. */
function leftByRule(object: Object3D): string | null {
  const mesh = object as Mesh & { isSkinnedMesh?: boolean; isInstancedMesh?: boolean; isBatchedMesh?: boolean; morphTexture?: unknown };
  if (!mesh.isMesh) return 'not a mesh';
  if (mesh.isBatchedMesh) return 'batched mesh';
  if (mesh.isSkinnedMesh) return 'rigged';
  if (mesh.onBeforeShadow !== protoBeforeShadow || mesh.onAfterShadow !== protoAfterShadow) return 'draws itself';
  // Groups matter only to an array of materials: with one, three draws the
  // whole geometry in one go whatever groups it carries.
  if (Array.isArray(mesh.material)) return 'several materials';
  const geometry = mesh.geometry;
  if (!geometry || !geometry.attributes['position']) return 'no positions';
  if ((mesh.material as Material & { wireframe?: boolean }).wireframe) return 'wireframe';
  if (Object.keys(geometry.morphAttributes).length > 0 || mesh.morphTexture) return 'morphs';
  if (geometry.drawRange.start !== 0 || geometry.drawRange.count !== Infinity) return 'draw range in use';
  if (mesh.isInstancedMesh) {
    for (const name in geometry.attributes) {
      const attribute = geometry.attributes[name] as BufferAttribute & { isInstancedBufferAttribute?: boolean; meshPerAttribute?: number; isInterleavedBufferAttribute?: boolean };
      if (attribute.isInstancedBufferAttribute && (!(attribute.array instanceof Float32Array) || attribute.meshPerAttribute !== 1)) return 'instance attributes';
      if (attribute.isInterleavedBufferAttribute) return 'interleaved';
    }
    const color = (mesh as InstancedMesh).instanceColor;
    if (color && !(color.array instanceof Float32Array)) return 'instance attributes';
  }
  return null;
}

/** three's own (empty) shadow hooks: a mesh with others of its own decides per draw what it draws. */
const protoBeforeShadow = Object3D.prototype.onBeforeShadow;
const protoAfterShadow = Object3D.prototype.onAfterShadow;

/** Half as far across as the biggest closed room there is, metres. */
const ROOMS_REACH = 20;
/** What can be with her in a closed room, by the name it is declared under or its own; and the lines over the whole screen. */
const GOES_INSIDE: ReadonlySet<string> = new Set(['inkPass', 'her', 'parade', 'sky cruiser car', 'highlights', 'castle show', 'castle doors']);

/** The culler: {@link apply} before the main pass, {@link restore} after it. */
const partLens = /* @__PURE__ */ new Float32Array(16);

export class ItemCull {
  readonly enabled: boolean;
  private readonly roots: () => CullRoots;
  private renderer: WebGLRenderer | null = null;
  gl: WebGL2RenderingContext | null = null;
  info: { update(count: number, mode: number, instances: number): void } | null = null;
  multiDraw: MultiDraw | null = null;
  private properties: { get(material: Material): { currentProgram?: { getAttributes(): Record<string, { location: number; locationSize: number }> } } } | null = null;
  private original: RenderBufferDirect | null = null;
  private armed = false;
  mainCamera: Camera | null = null;
  /** The eye's view: the one the picture being drawn is seen through. The one {@link apply} was last given, of {@link eyeViews}. */
  mainView = new View(0, true);
  /**
   * An eye's view for each picture on the screen (`core/pictureView.ts`). What
   * is kept for a view — each square's verdict, each cell's level of detail
   * and the slack it changes back by — is kept by the view's number, so with
   * one of these for each picture a camera finds its own last frame's here,
   * not the other picture's. With one picture there is only the first.
   */
  private readonly eyeViews: View[] = [this.mainView];
  private readonly otherViews = new Map<Camera, View>();
  private readonly squares = new Squares();
  private scene: Scene | null = null;
  private sceneAutoUpdate = true;
  /** Bumped when anything is filed or unfiled: every view's verdicts are then stale. */
  private content = 0;
  frame = 0;
  planMs = 0;
  private readonly queue: Object3D[] = [];
  private readonly refileQueue = new Set<Filed>();
  private readonly hinges = new Map<Object3D, Hinge>();
  private readonly hingeOfRecord = new Map<Filed, Hinge>();
  private readonly instancedRecords = new Set<FiledInstances>();
  private readonly sweeps = new Map<Object3D, Sweep>();
  private readonly roamers = new Map<Object3D, Roamer>();
  private readonly lefts = new Map<Object3D, CullRoots['leftToThree'][number]>();
  private built = false;
  /** Something arrived since the declarations were last read. */
  private rootsStale = false;
  private readonly listener = (event: { type: string; child?: Object3D | null; target?: unknown }): void => this.heard(event);
  private stampCounter = 1;

  /** What the last frame did, for a probe or a check. */
  readonly last = {
    /** Milliseconds of culler work this frame: the hinge watch, the views, every square and cell test. */
    ms: 0,
    /** Of {@link ms}, the hinge watch alone. */
    watchMs: 0,
    /** Milliseconds spent filing this frame (the first build, or a subtree that arrived). */
    fileMs: 0,
    /** Meshes waiting to be filed. */
    queued: 0,
    hinges: 0,
    filed: 0,
    squares: 0,
    cells: 0,
    /** Filed meshes found moving, ever: handed back to three. */
    moved: 0,
    /** Plain meshes drawn from a sorted index. */
    sorted: 0,
    /** Children added or removed anywhere in the scene since the culler arrived. */
    heard: 0,
  };

  /**
   * **Under `?clock=` (`core/checkClock.ts`), filing has no budget**: whatever
   * is queued is filed whole at the next draw. A budget in wall-clock
   * milliseconds makes *the world moment* a mesh is filed at depend on how
   * fast the machine is — and with it whether a mover was seen moving before
   * the clock stopped — so the frame a check audits would differ between a
   * laptop and CI. It did, 21 Dec: the hotel's turning statue was found moving
   * on the M4 and filed into the grid on CI, 2,640 off-screen triangles apart,
   * and the reptile house's snakes the same.
   */
  private readonly fileAllAtOnce: boolean;

  /** Draws what casts a shadow together. */
  readonly shadowJoin: ShadowJoin;

  constructor(enabled = itemCullRequested(), roots: () => CullRoots = () => NO_ROOTS, fileAllAtOnce = false, shadowJoin = new ShadowJoin()) {
    this.shadowJoin = shadowJoin;
    this.enabled = enabled;
    this.roots = roots;
    this.fileAllAtOnce = fileAllAtOnce;
  }

  // --- the frame -----------------------------------------------------------

  /**
   * Before the main pass. Expects the scene's world matrices to be this
   * frame's already (`ParkRender` updates them first, and render is told not
   * to do it twice).
   *
   * `again`: another view of a frame this has been applied to already
   * (`game/views/`: the screen holds more than one picture). What is the
   * frame's own is not done twice — the filing, with its budget of a frame,
   * and the watch on the hinges, which have not moved since — and the rest is
   * this view's: its planes, its verdicts and its levels of detail. {@link frame}
   * counts pictures, not frames: it is what says a verdict kept for one view
   * is stale for the next.
   */
  apply(scene: Scene, camera: Camera, renderer: WebGLRenderer, again = false): void {
    if (!this.enabled) return;
    const t0 = performance.now();
    this.frame += 1;
    this.planMs = 0;
    if (this.renderer !== renderer) this.wrap(renderer);
    if (this.scene !== scene) this.adopt(scene);
    this.sceneAutoUpdate = scene.matrixWorldAutoUpdate;
    scene.matrixWorldAutoUpdate = false;

    let fileMs = 0;
    if (!again) {
      // Filing: the first build, then whatever arrived — within a budget.
      const f0 = performance.now();
      this.fileQueued(this.fileAllAtOnce ? Infinity : this.built ? FILE_BUDGET_MS : 8);
      fileMs = this.last.fileMs = performance.now() - f0;

      const w0 = performance.now();
      this.watch();
      this.last.watchMs = performance.now() - w0;
    }

    camera.updateWorldMatrix(true, false);
    this.mainCamera = camera;
    // The lights' views are numbered 1 to 16: a further eye's comes after them.
    this.mainView = this.eyeViews[drawing.view] ??= new View(MOST_LIGHT_VIEWS + drawing.view, true);
    if (this.multiDraw) this.shadowJoin.begin(scene);
    this.setView(this.mainView, camera, true);
    for (const pack of this.packs) pack.wear(this.mainView);
    this.armed = true;
    if (this.wholesStale && this.built && this.queue.length === 0 && this.refileQueue.size === 0 && this.frame >= this.wholesDue) this.findWholes(scene);
    this.leaveOut([this.mainView]);
    // A second view's is added to the first's: the frame's culling, whole.
    this.last.ms = (again ? this.last.ms : 0) + performance.now() - t0 - fileMs;
  }

  /** After the main pass: the frame's costs are added up, and the wrap stands down. */
  restore(): void {
    if (!this.enabled) return;
    this.armed = false;
    this.leaveOut(null);
    this.shadowJoin.end();
    for (const pack of this.packs) pack.takeOff();
    if (this.scene) this.scene.matrixWorldAutoUpdate = this.sceneAutoUpdate;
    this.last.ms += this.planMs;
    this.last.queued = this.queue.length + this.refileQueue.size;
    this.last.hinges = this.hinges.size;
    this.last.squares = this.squares.n;
  }

  // --- what is out of sight ------------------------------------------------

  private readonly wholes = new Map<Object3D, Whole>();
  private wholesStale = true;
  /** The frame they may next be looked for in: things that keep changing are not chased. */
  private wholesDue = 0;

  /** Takes out of the scene every {@link Whole} none of `views` sees, and puts the rest back. `null`: all back. */
  private leaveOut(views: readonly View[] | null): void {
    const t0 = performance.now();
    for (const whole of this.wholes.values()) {
      let out = views !== null;
      if (views !== null) for (const view of views) if (whole.in.visibleIn(view)) out = false;
      if (out === whole.out) continue;
      // One its owner has hidden is left as it is.
      if (out && !whole.root.visible) continue;
      whole.out = out;
      whole.root.visible = !out;
    }
    this.planMs += performance.now() - t0;
  }

  /** The views of the lights whose shadows are about to be drawn; `null` if one of them sees everything. */
  private viewsOf(lights: readonly Light[]): View[] | null {
    const views: View[] = [];
    for (const light of lights) {
      const shadow = (light as DirectionalLight).shadow;
      if (!shadow.autoUpdate && !shadow.needsUpdate) continue;
      if ((light as { isPointLight?: boolean }).isPointLight) return null;
      // Only to look through it: the map there is still read through its own matrix,
      // and may not be drawn anew this frame (`BulbLight` takes turns with it).
      shadowMatrix.copy(shadow.matrix);
      shadow.updateMatrices(light);
      shadow.matrix.copy(shadowMatrix);
      const view = this.viewFor(shadow.camera);
      if (view === null) return null;
      views.push(view);
    }
    return views.length > 0 ? views : null;
  }

  /** `node` changed: what it is part of is asked about part by part until it is looked at again. */
  private notWhole(node: Object3D | null, still = false): void {
    for (let at = node; at; at = at.parent) {
      const whole = this.wholes.get(at);
      if (whole === undefined || (still && !whole.still)) continue;
      if (whole.out) at.visible = true;
      this.wholes.delete(at);
      this.wholesStale = true;
    }
  }

  /**
   * Finds what may be left out in one step: every declared sweep and roamer,
   * and the biggest groups made of filed things alone. Never one with a light
   * in it: taking a light out of the scene remakes every shader.
   */
  private findWholes(scene: Scene): void {
    this.leaveOut(null);
    this.wholes.clear();
    this.wholesStale = false;
    this.wholesDue = this.frame + 60;
    const add = (root: Object3D, still: boolean, volume: Sweep | Roamer): void => {
      // `visible` on one of the park's own groups is whether it is in the scene at all (`DrawnSpaces`): what is under it, then.
      if (Object.getOwnPropertyDescriptor(root, 'visible')?.set) for (const child of root.children) add(child, still, volume);
      else this.wholes.set(root, { root, still, in: volume, out: false });
    };
    const visit = (node: Object3D): { n: number; lit: boolean; box: Box3 | null } => {
      const all = { n: 1, lit: (node as Object3D & { isLight?: boolean }).isLight === true, box: new Box3() as Box3 | null };
      const parts: [Object3D, number, Box3][] = [];
      for (const child of node.children) {
        const part = visit(child);
        all.n += part.n;
        all.lit ||= part.lit;
        if (part.box === null) all.box = null;
        else {
          all.box?.union(part.box);
          if (!part.box.isEmpty()) parts.push([child, part.n, part.box]);
        }
      }
      const sweep = this.sweeps.get(node);
      const roamer = this.roamers.get(node);
      if (sweep || roamer) {
        // She and her pets are what the picture is of.
        if (!all.lit && all.n >= WHOLE_LEAST && roamer?.name !== 'her' && roamer?.name !== 'parade') add(node, false, (sweep ?? roamer)!);
        all.box = null;
      } else if (this.lefts.has(node) || this.packedRoots.has(node) || node.userData[CULLS_ITSELF] !== undefined || all.lit) all.box = null;
      else if (all.box !== null) {
        const record = (node as Recorded)[RECORD];
        if (record instanceof Filed && !record.dead) record.bound(all.box);
        else if (record !== undefined || isDrawn(node)) all.box = null;
      }
      if (all.box !== null && !all.box.isEmpty() && all.box.min.distanceTo(all.box.max) > WHOLE_MOST_M) all.box = null;
      // Not whole itself: what is under it may be.
      if (all.box === null) {
        for (const [root, n, box] of parts) {
          if (n >= WHOLE_LEAST) add(root, true, new Sweep(root.name, box));
        }
      }
      return all;
    };
    visit(scene);
  }

  // --- views ---------------------------------------------------------------

  private setView(view: View, camera: Camera, horizon: boolean): void {
    // Only part of the eye's picture is drawn on (two players' angled split): nothing outside that part is chosen.
    const p = horizon && drawing.part ? narrowed(camera.projectionMatrix.elements, drawing.part, partLens) : camera.projectionMatrix.elements;
    const v = camera.matrixWorldInverse.elements;
    const key = view.key;
    let same = view.content === this.content && (horizon || view.eyeStamp === this.mainView.stamp);
    const shut = horizon ? shutIn.state : 0;
    const blind = !horizon && !shutIn.daylit;
    if (view.shut !== shut || view.blind !== blind) same = false;
    view.shut = shut;
    view.blind = blind;
    for (let i = 0; i < 16 && same; i += 1) if (key[i] !== p[i] || key[16 + i] !== v[i]) same = false;
    if (same) return;
    for (let i = 0; i < 16; i += 1) {
      key[i] = p[i]!;
      key[16 + i] = v[i]!;
    }
    multiply(p, v, pvScratch);
    planesFrom(pvScratch, view.planes);
    if (!horizon) {
      // A light looks down its own −Z.
      const m = camera.matrixWorld.elements;
      view.end = reachPlanes(this.mainView.planes, -m[8]!, -m[9]!, -m[10]!, view.planes);
      view.eyeStamp = this.mainView.stamp;
    }
    view.w.set([pvScratch[3]!, pvScratch[7]!, pvScratch[11]!, pvScratch[15]!]);
    view.lens = camera.projectionMatrix.elements[5]! * pictureShare();
    view.horizon = horizon;
    if (horizon) view.eye.set(roamerScratch.setFromMatrixPosition(camera.matrixWorld));
    view.stamp = this.stampCounter++;
    view.content = this.content;
    if (view.squareStamp.length < this.squares.n) {
      view.squareStamp = grow(view.squareStamp, this.squares.n, (k) => new Uint32Array(k));
      view.squareState = grow(view.squareState, this.squares.n, (k) => new Uint8Array(k));
    }
  }

  /** The view a draw through `camera` belongs to: the eye's, or a shadow camera's. */
  viewFor(camera: Camera): View | null {
    if (camera === this.mainCamera) return this.mainView;
    const t0 = performance.now();
    let view = this.otherViews.get(camera);
    if (view === undefined) {
      if (this.otherViews.size >= MOST_LIGHT_VIEWS) return null;
      view = new View(this.otherViews.size + 1, false);
      view.close = camera.userData[CASTS_CLOSE] === true;
      this.otherViews.set(camera, view);
    }
    this.setView(view, camera, false);
    this.planMs += performance.now() - t0;
    return view;
  }

  /** A square's verdict in a view: OUT, IN, or PARTIAL (its cells are then asked one by one). */
  squareState(view: View, slot: number): number {
    if (view.squareStamp[slot] === view.stamp) return view.squareState[slot]!;
    const squares = this.squares;
    let state = view.blind ? OUT : boxAgainst(view.planes, squares.box, slot * 6, view.end);
    if (state !== OUT && view.shut !== 0) state = shutIn.hidesBox(squares.box, slot * 6) ? OUT : PARTIAL;
    if (state !== OUT && view.horizon && view.eye.hides(squares.cap, slot * HORIZON_ITEM_STRIDE)) state = OUT;
    view.squareStamp[slot] = view.stamp;
    view.squareState[slot] = state;
    return state;
  }

  // --- the wrap ------------------------------------------------------------

  private wrap(renderer: WebGLRenderer): void {
    this.renderer = renderer;
    this.gl = renderer.getContext() as WebGL2RenderingContext;
    const internals = renderer as unknown as { info: ItemCull['info']; properties: ItemCull['properties']; extensions: { has(name: string): boolean; get(name: string): unknown } };
    this.info = internals.info;
    this.properties = internals.properties;
    this.multiDraw = internals.extensions.has('WEBGL_multi_draw') ? (internals.extensions.get('WEBGL_multi_draw') as MultiDraw) : null;
    const original = renderer.renderBufferDirect;
    this.original = original;
    renderer.renderBufferDirect = (camera, scene, geometry, material, object, group) => {
      if (this.shadowJoin.owns(object)) {
        if (!isDepthMaterial(material) || !this.shadowJoin.ready(object)) return;
        original.call(renderer, camera, scene, geometry, material, object, group);
        this.shadowJoin.drawn(object);
        return;
      }
      if (isDepthMaterial(material) && (object.userData[NOT_IN_SHADOW_MAP] === true || (this.armed && camera !== this.mainCamera && this.throwsNothing(camera, object as Mesh)))) return;
      if (this.armed && camera === this.mainCamera && this.isShutOut(object)) return;
      const record = this.armed ? (object as Recorded)[RECORD] : undefined;
      if (record === undefined) {
        if (this.armed && (levelsOf(geometry) !== undefined || this.joins(camera, material))) this.drawAsOne(camera, scene as Scene, geometry, material, object as Mesh, group);
        else original.call(renderer, camera, scene, geometry, material, object, group);
        return;
      }
      if (this.isTooSmall(object as Mesh) || (camera === this.mainCamera && this.isUnder(object as Mesh))) return;
      record.draw(this, camera, scene as Scene, geometry, material, object as Mesh, group);
    };
    // Outermost: a light that has its shadows drawn beside the scene's asks through the renderer too (`BulbLight`).
    const shadows = renderer.shadowMap;
    const draw = shadows.render.bind(shadows) as (lights: Light[], scene: Scene, camera: Camera) => void;
    shadows.render = (lights: Light[], scene: Scene, camera: Camera): void => {
      if (this.armed) this.leaveOut(this.viewsOf(lights));
      draw(lights, scene, camera);
      // The same scene may be drawn for the same eye again before it is put back.
      if (this.armed) this.leaveOut([this.mainView]);
    };
  }

  private readonly sizes = new WeakMap<Object3D, Sized>();
  /** Every child built of parts, and the radius of the whole of her, metres. */
  private readonly children = new WeakMap<Object3D, number>();

  /**
   * Whether a thing is too small on the screen to draw (`core/tooSmall.ts`):
   * its whole bound, every instance together, once a frame, for every pass.
   * Part of a child, it goes when she does. Never one whose bound three itself
   * does not trust (`frustumCulled` off).
   */
  isTooSmall(object: Mesh): boolean {
    let size = this.sizes.get(object);
    if (size === undefined) this.sizes.set(object, (size = this.sizeOf(object)));
    if (size.frame === this.frame) return size.is;
    size.frame = this.frame;
    size.under = false;
    return (size.is = this.smallNow(object, size) && !isLit(object));
  }

  /**
   * Whether a thing nobody asks part by part is outside the closed room the camera is in, where it cannot be seen
   * (`core/shutIn.ts`). One whose bound three itself does not trust is taken to be in the park: only what goes
   * about with her, or is the room's own, could be in here.
   */
  private isShutOut(object: Object3D): boolean {
    if (shutIn.state === 0) return false;
    const record = (object as Recorded)[RECORD];
    if (record instanceof Filed || record instanceof Unfiled || record instanceof LivePack) return false;
    let own = this.goesInside.get(object);
    if (own === undefined) {
      own = false;
      for (let at: Object3D | null = object; at && !own; at = at.parent) own = GOES_INSIDE.has(this.roamers.get(at)?.name ?? this.lefts.get(at)?.name ?? at.name);
      this.goesInside.set(object, own);
    }
    if (own) return false;
    const mesh = object as InstancedMesh;
    const bound = mesh.isInstancedMesh ? mesh.boundingSphere : (mesh.geometry?.boundingSphere ?? null);
    if (!object.frustumCulled || bound === null || !(bound.radius > 0)) return shutIn.nothingOutside;
    const { center, radius } = levelSphere.copy(bound).applyMatrix4(object.matrixWorld);
    // Bigger than any room: it goes round it (the ground far off).
    if (radius > ROOMS_REACH) return shutIn.nothingOutside;
    return shutIn.hidesSphere(center.x, center.y, center.z, radius);
  }
  private readonly goesInside = new WeakMap<Object3D, boolean>();

  /** Whether a thing's own bound is all below the horizon, so not in the picture; its shadow may be. */
  private isUnder(object: Mesh): boolean {
    this.isTooSmall(object);
    return this.sizes.get(object)!.under;
  }

  private sizeOf(object: Mesh): Sized {
    let child: Object3D | null = null;
    let never = false;
    for (let at: Object3D | null = object; at; at = at.parent) {
      if (at.name === 'kid') child = at;
      if (at.name === HELD || NEVER_HIDDEN.has(this.roamers.get(at)?.name ?? '')) never = true;
    }
    if (child && !never && !this.children.has(child)) {
      const box = new Box3();
      child.traverseVisible((part) => {
        if ((part as Mesh).isMesh) box.expandByObject(part);
      });
      this.children.set(child, box.isEmpty() ? Infinity : Math.max(...box.getSize(boundScratch).toArray()) / 2);
    }
    // The crowd leaves out its own children, each whole.
    const crowd = object.name.startsWith('crowd:');
    return { frame: -1, is: false, under: false, least: child || never || crowd ? UNSEEN_PX : leastFor(object), crowd, child: never ? null : child, childSmall: false };
  }

  private smallNow(object: Mesh, size: Sized): boolean {
    if (!object.frustumCulled) return false;
    if (size.child) {
      const e = size.child.matrixWorld.elements;
      size.childSmall = tooSmall(this.pixelsAcross(this.children.get(size.child)!, e[12]!, e[13]!, e[14]!), size.childSmall);
      if (size.childSmall) return true;
    }
    const instances = (object as InstancedMesh).isInstancedMesh ? (object as InstancedMesh) : null;
    let bound: Sphere | null;
    if (instances) bound = instances.boundingSphere;
    else {
      if (object.geometry.boundingSphere === null) object.geometry.computeBoundingSphere();
      bound = object.geometry.boundingSphere;
    }
    // Nothing in it, or not measured yet: three's own question, not this one.
    if (bound === null || !(bound.radius > 0)) return false;
    const { x, y, z } = bound.center;
    const e = object.matrixWorld.elements;
    // Many of a thing that nobody asks one by one: the biggest there is, as near as any could be.
    if (instances && !size.crowd && !((object as Recorded)[RECORD] instanceof Filed)) {
      if (instances.geometry.boundingSphere === null) instances.geometry.computeBoundingSphere();
      let scale = 0;
      for (let i = 0; i < instances.count; i += 1) scale = Math.max(scale, maxScaleOf(instances.instanceMatrix.array, i * 16));
      const each = instances.geometry.boundingSphere!.radius * scale * maxScaleOf(e);
      const at = levelSphere.copy(bound).applyMatrix4(object.matrixWorld);
      const w = this.mainView.w;
      const away = Math.abs(w[0]! * at.center.x + w[1]! * at.center.y + w[2]! * at.center.z + w[3]!) - Math.max(0, at.radius - each) * Math.hypot(w[0]!, w[1]!, w[2]!);
      return each > 0 && away > 1e-6 && tooSmall((each * this.mainView.lens * HALF_HEIGHT_PX) / away, size.is, size.least);
    }
    const radius = bound.radius * maxScaleOf(e);
    const wx = e[0]! * x + e[4]! * y + e[8]! * z + e[12]!;
    const wy = e[1]! * x + e[5]! * y + e[9]! * z + e[13]!;
    const wz = e[2]! * x + e[6]! * y + e[10]! * z + e[14]!;
    // What is filed has been asked cell by cell.
    size.under = !((object as Recorded)[RECORD] instanceof Filed) && this.mainView.eye.hidesSphere(wx, wy, wz, radius);
    return tooSmall(this.pixelsAcross(radius, wx, wy, wz), size.is, size.least);
  }

  /** How big a sphere is to the eye, in radius. Behind it, it has no size on the screen, but its shadow may: its size as far in front. */
  private pixelsAcross(radius: number, x: number, y: number, z: number): number {
    const w = this.mainView.w;
    return (radius * this.mainView.lens * HALF_HEIGHT_PX) / Math.max(1e-6, Math.abs(w[0]! * x + w[1]! * y + w[2]! * z + w[3]!));
  }

  /** Whether a thing's shadow cannot reach the picture. One three never culls is always drawn. */
  private throwsNothing(camera: Camera, object: Mesh): boolean {
    const view = this.viewFor(camera);
    if (view?.blind) return true;
    if (view === null || !object.frustumCulled) return false;
    const own = (object as Partial<InstancedMesh>).boundingSphere ?? object.geometry.boundingSphere;
    if (!own) return false;
    const { center, radius } = levelSphere.copy(own).applyMatrix4(object.matrixWorld);
    for (let p = 24; p < view.end; p += 4) {
      if (view.planes[p]! * center.x + view.planes[p + 1]! * center.y + view.planes[p + 2]! * center.z + view.planes[p + 3]! < -radius) return true;
    }
    return false;
  }

  /**
   * Draws a thing the culler has no cells for (a sweep's member, a roamer,
   * something left to three) as one: whole, at the level its size on screen
   * asks for if its shape carries any (`core/detail.ts`).
   */
  drawAsOne(camera: Camera, scene: Scene, geometry: BufferGeometry, material: Material, object: Mesh, group: unknown): void {
    const levels = levelsOf(geometry);
    const range = geometry.drawRange;
    if (levels === undefined || group !== null || range.count !== Infinity) {
      if (this.joins(camera, material) && this.takeAsOne(camera, geometry, geometry.index, material, object, group)) return;
      this.drawWhole(camera, scene, geometry, material, object, group);
      return;
    }
    const level = this.levelAsOne(camera, geometry, object, levels);
    if (levels.count[level] === 0) return;
    if (this.joins(camera, material) && this.takeAsOne(camera, geometry, levels.index, material, object, null, levels.start[level]!, levels.count[level]!)) return;
    const index = geometry.index;
    geometry.index = levels.index;
    range.start = levels.start[level]!;
    range.count = levels.count[level]!;
    try {
      this.drawWhole(camera, scene, geometry, material, object, group);
    } finally {
      geometry.index = index;
      range.start = 0;
      range.count = Infinity;
    }
  }

  /** Hands a thing drawn as one to {@link shadowJoin}: the corners asked for that its group and its range both hold. */
  private takeAsOne(camera: Camera, geometry: BufferGeometry, index: BufferAttribute | null, material: Material, object: Mesh, group: unknown, from = 0, many = Infinity): boolean {
    const all = (index ?? (geometry.attributes['position'] as BufferAttribute)).count;
    const range = geometry.drawRange;
    const part = group as { start: number; count: number } | null;
    const start = Math.max(from, range.start, part?.start ?? 0);
    const end = Math.min(all, from + many, range.start + range.count, part ? part.start + part.count : Infinity);
    if (end <= start) return true;
    this.oneStart[0] = start;
    this.oneCount[0] = end - start;
    if (!(object as InstancedMesh).isInstancedMesh) return this.shadowJoin.take(geometry, index, material, object, this.oneStart, this.oneCount, 1, start, end - start);
    const mesh = object as InstancedMesh;
    if (geometry.boundingSphere === null) geometry.computeBoundingSphere();
    this.throwing.view = mesh.frustumCulled ? this.viewFor(camera) : null;
    this.throwing.each = geometry.boundingSphere!;
    return this.shadowJoin.takeInstances(geometry, index, material, mesh, 1, [0], [mesh.count], start, end - start, this.instanceThrows);
  }
  private readonly throwing: { view: View | null; each: Sphere } = { view: null, each: new Sphere() };
  /** Whether one of many can throw its shadow into the picture: a child of the park's cannot, seen from in the castle. */
  private readonly instanceThrows = (placed: Matrix4): boolean => {
    const { view, each } = this.throwing;
    if (view === null) return true;
    const { center, radius } = levelSphere.copy(each).applyMatrix4(placed);
    for (let p = 0; p < view.end; p += 4) {
      if (view.planes[p]! * center.x + view.planes[p + 1]! * center.y + view.planes[p + 2]! * center.z + view.planes[p + 3]! < -radius) return false;
    }
    return true;
  };
  private readonly oneStart = new Int32Array(1);
  private readonly oneCount = new Int32Array(1);

  /** Whether a draw goes into the shadow map, where it can be one of many ({@link ShadowJoin}). */
  joins(camera: Camera, material: Material): boolean {
    return this.armed && this.multiDraw !== null && camera !== this.mainCamera && isDepthMaterial(material);
  }

  /** The level {@link drawAsOne} last drew each thing at, for the slack. */
  private readonly levelOfThing = new WeakMap<Object3D, number>();

  private levelAsOne(camera: Camera, geometry: BufferGeometry, object: Mesh, levels: Levels): number {
    if (camera !== this.mainCamera) return castingLevel(levels, camera);
    const own = geometry.boundingSphere!;
    const world = object.matrixWorld;
    let biggest = own.radius * maxScaleOf(world.elements);
    let away = 0;
    const instances = (object as InstancedMesh).isInstancedMesh ? (object as InstancedMesh) : null;
    if (instances) {
      // The nearest any instance could be: the near side of the mesh's bound.
      if (instances.boundingSphere === null) instances.computeBoundingSphere();
      levelSphere.copy(instances.boundingSphere!);
      // Every instance as drawn, at the biggest scale of the first: a mesh whose instances differ in size belongs in the squares.
      biggest *= maxScaleOf(instances.instanceMatrix.array, 0) || 1;
      away = Math.max(0, levelSphere.radius * maxScaleOf(world.elements) - biggest);
    } else levelSphere.copy(own);
    const at = levelSphere.center.applyMatrix4(world);
    const w = this.mainView.w;
    const near = w[0]! * at.x + w[1]! * at.y + w[2]! * at.z + w[3]! - away * Math.hypot(w[0]!, w[1]!, w[2]!);
    const pixels = near > 1e-6 ? (biggest * this.mainView.lens * HALF_HEIGHT_PX) / near : Infinity;
    const level = levelFor(levels, this.levelOfThing.get(object) ?? 0, pixels);
    this.levelOfThing.set(object, level);
    return level;
  }

  /** Draws as three would have, untouched. */
  drawWhole(camera: Camera, scene: Scene, geometry: BufferGeometry, material: Material, object: Mesh, group: unknown): void {
    (this.original as RenderBufferDirect).call(this.renderer, camera, scene, geometry, material, object, group as never);
  }

  /** Draws an instanced mesh's runs, or its `pack`'s, after three has set it up with a count of 0. */
  drawInstanceRuns(mesh: InstancedMesh, geometry: BufferGeometry, material: Material, runs: InstanceRuns, levels: Levels | undefined, pack: InstancePack | null): void {
    const gl = this.gl!;
    const program = this.properties!.get(material).currentProgram;
    if (!program) return;
    const attributes = program.getAttributes();
    // The instanced attributes this program reads, and where.
    const bound: { location: number; slots: number; size: number; buffer: WebGLBuffer | null; packed: WebGLBuffer | null; normalized: boolean }[] = [];
    for (const name in attributes) {
      const a = attributes[name]!;
      if (a.location < 0) continue;
      let attribute = geometry.attributes[name] as (BufferAttribute & { isInstancedBufferAttribute?: boolean }) | undefined;
      if (attribute === undefined && name === 'instanceMatrix') attribute = mesh.instanceMatrix;
      if (attribute === undefined && name === 'instanceColor' && mesh.instanceColor) attribute = mesh.instanceColor;
      if (attribute === undefined || !attribute.isInstancedBufferAttribute) continue;
      bound.push({
        location: a.location,
        slots: a.locationSize,
        size: attribute.itemSize,
        buffer: gl.getVertexAttrib(a.location, GL_VERTEX_ATTRIB_ARRAY_BUFFER_BINDING) as WebGLBuffer | null,
        packed: pack ? pack.buffer(gl, attribute as InstancedBufferAttribute) : null,
        normalized: attribute.normalized,
      });
    }
    const index = geometry.index;
    const position = geometry.attributes['position'] as BufferAttribute;
    const indexBytes = index ? (index.array as Uint16Array).BYTES_PER_ELEMENT : 0;
    const type = indexBytes === 4 ? gl.UNSIGNED_INT : indexBytes === 2 ? gl.UNSIGNED_SHORT : gl.UNSIGNED_BYTE;
    const corners = index ? index.count : position.count;
    const point = (first: number, packed: boolean): void => {
      for (const b of bound) {
        gl.bindBuffer(GL_ARRAY_BUFFER, packed ? b.packed : b.buffer);
        const per = b.size / b.slots;
        for (let i = 0; i < b.slots; i += 1) gl.vertexAttribPointer(b.location + i, per, GL_FLOAT, b.normalized, b.size * 4, (first * b.size + per * i) * 4);
      }
    };
    for (let r = 0; r < runs.n; r += 1) {
      point(runs.start[r]!, pack !== null);
      const level = runs.level[r]!;
      const first = levels ? levels.start[level]! : 0;
      const many = levels ? levels.count[level]! : corners;
      if (index) gl.drawElementsInstanced(GL_TRIANGLES, many, type, first * indexBytes, runs.count[r]!);
      else gl.drawArraysInstanced(GL_TRIANGLES, 0, many, runs.count[r]!);
      this.info!.update(many, GL_TRIANGLES, runs.count[r]!);
    }
    // three believes they point at the start: put them back.
    point(0, false);
  }

  // --- the registry --------------------------------------------------------

  /** First sight of a scene: listen everywhere, and queue every mesh to be filed. */
  private adopt(scene: Scene): void {
    this.scene = scene;
    this.readRoots();
    this.listenUnder(scene);
  }

  private readRoots(): void {
    const roots = this.roots();
    for (const sweep of roots.sweeps) {
      if (this.sweeps.has(sweep.root)) continue;
      const box = new Box3().setFromObject(sweep.within ?? sweep.root);
      if (box.isEmpty()) continue;
      box.expandByScalar(sweep.reach ?? 0);
      this.sweeps.set(sweep.root, new Sweep(sweep.name, box));
    }
    for (const roamer of roots.roamers) if (!this.roamers.has(roamer.root)) this.roamers.set(roamer.root, new Roamer(roamer.name, roamer.root, roamer.radius));
    for (const left of roots.leftToThree) this.lefts.set(left.root, left);
    for (const pack of roots.packed) this.packedRoots.set(pack.root, pack);
  }

  /** Listens on `root` and everything under it, and queues its meshes. */
  private listenUnder(root: Object3D): void {
    root.traverse((node) => {
      if (!node.hasEventListener('childadded', this.listener as never)) {
        node.addEventListener('childadded', this.listener as never);
        node.addEventListener('childremoved', this.listener as never);
      }
      if ((node as Mesh).isMesh && (node as Recorded)[RECORD] === undefined) this.queue.push(node);
    });
  }

  private heard(event: { type: string; child?: Object3D | null }): void {
    const child = event.child;
    if (!child) return;
    this.last.heard += 1;
    if (event.type === 'childadded') {
      // Only what is now under this culler's scene.
      let top: Object3D = child;
      while (top.parent) top = top.parent;
      if (top !== this.scene) return;
      // The declarations are read again before the next filing, once, not
      // per child: a ride boarding adds a thousand at a time.
      this.rootsStale = true;
      this.notWhole(child.parent);
      if (child.children.length > 0) this.wholesStale = true;
      this.listenUnder(child);
    } else if (event.type === 'childremoved') {
      child.traverse((node) => {
        this.notWhole(node);
        this.unfile(node);
      });
    }
  }

  /** Decides what each queued mesh is, and files the static ones, until the budget is spent. */
  private fileQueued(budgetMs: number): void {
    const t0 = performance.now();
    let filed = false;
    if (this.rootsStale && this.queue.length > 0) {
      this.rootsStale = false;
      this.readRoots();
    }
    while (this.queue.length > 0 || this.refileQueue.size > 0) {
      if (performance.now() - t0 > budgetMs) break;
      const refile = this.refileQueue.values().next();
      if (!refile.done) {
        this.refileQueue.delete(refile.value);
        this.fileRecord(refile.value);
        filed = true;
        continue;
      }
      const node = this.queue.pop()!;
      if ((node as Recorded)[RECORD] !== undefined || !this.inScene(node)) continue;
      this.classify(node as Mesh);
      filed = true;
    }
    if (this.queue.length === 0 && this.refileQueue.size === 0) this.built = true;
    if (filed) {
      this.squares.settle();
      this.content += 1;
    }
  }

  private inScene(node: Object3D): boolean {
    let top: Object3D = node;
    while (top.parent) top = top.parent;
    return top === this.scene;
  }

  private readonly packs = new Set<LivePack>();
  private readonly packedRoots = new Map<Object3D, CullRoots['packed'][number]>();

  /** The nearest declared root above a node, and what it was declared as. */
  private declaredFor(node: Object3D): Drawn | null {
    for (let at: Object3D | null = node; at; at = at.parent) {
      const sweep = this.sweeps.get(at);
      if (sweep) return new SweepMember(sweep);
      const roamer = this.roamers.get(at);
      if (roamer) return new RoamerMember(roamer);
      const packed = this.packedRoots.get(at);
      if (packed) {
        const cls = `three:${packed.name}` as const;
        const instances = node as InstancedMesh;
        if (!instances.isInstancedMesh || instances.castShadow || instances.receiveShadow) return new Left(cls);
        const pack = new LivePack(cls, instances);
        this.packs.add(pack);
        return pack;
      }
      const left = this.lefts.get(at);
      if (left !== undefined) {
        const cls = `three:${left.name}` as const;
        return left.eachWithin !== undefined && (node as InstancedMesh).isInstancedMesh ? new Unfiled(cls, node as InstancedMesh, left.eachWithin, true) : new Left(cls);
      }
      // Marked where it is made: see `CULLS_ITSELF`.
      const marked: unknown = at.userData[CULLS_ITSELF];
      if (typeof marked === 'string') return new Left(`three:${marked}`);
    }
    return null;
  }

  private classify(mesh: Mesh): void {
    const declared = this.declaredFor(mesh);
    if (declared) {
      (mesh as Recorded)[RECORD] = declared;
      return;
    }
    const rule = leftByRule(mesh);
    if (rule !== null) {
      (mesh as Recorded)[RECORD] = new Left(`three:${rule}`);
      return;
    }
    const record = (mesh as InstancedMesh).isInstancedMesh ? new FiledInstances(mesh as InstancedMesh) : new FiledTriangles(mesh);
    this.fileRecord(record);
  }

  private fileRecord(record: Filed): void {
    if (record.dead) return;
    const before = record.cells.n;
    record.file(this.squares);
    this.last.cells += record.cells.n - before;
    (record.mesh as Recorded)[RECORD] = record;
    this.last.filed += record.content === 1 ? 1 : 0;
    if (record instanceof FiledTriangles && record.sorted && record.content === 1) this.last.sorted += 1;
    if (record instanceof FiledInstances) this.instancedRecords.add(record);
    const node = hingeOf(record.mesh);
    const previous = this.hingeOfRecord.get(record);
    if (previous && previous.node !== node) {
      previous.records.delete(record);
      if (previous.records.size === 0) this.hinges.delete(previous.node);
      this.hingeOfRecord.delete(record);
    }
    if (node !== null) {
      let hinge = this.hinges.get(node);
      if (hinge === undefined) {
        hinge = { node, world: new Float64Array(node.matrixWorld.elements), records: new Set() };
        this.hinges.set(node, hinge);
      }
      hinge.records.add(record);
      this.hingeOfRecord.set(record, hinge);
    }
  }

  /** A record whose mesh changed under it is filed again next frame — or, once it has changed often, left to three. */
  refile(record: Filed): void {
    if (this.refileQueue.has(record)) return;
    this.notWhole(record.mesh, true);
    record.refiles += 1;
    if (record.refiles > REFILES_BEFORE_DEMOTION) {
      this.demote(record, 'changes');
      return;
    }
    this.refileQueue.add(record);
  }

  private demote(record: Filed, why: string): void {
    record.dead = true;
    this.notWhole(record.mesh, true);
    (record.mesh as Recorded)[RECORD] = record instanceof FiledInstances ? new Unfiled(`moving:${why}`, record.mesh as InstancedMesh, 0, false) : new Left(`moving:${why}`);
    this.forget(record);
    this.content += 1;
  }

  private forget(record: Filed): void {
    this.last.cells -= record.cells.n;
    this.refileQueue.delete(record);
    this.instancedRecords.delete(record as FiledInstances);
    if (record instanceof FiledInstances) {
      record.pack?.dispose(this.gl);
      record.pack = null;
    }
    const hinge = this.hingeOfRecord.get(record);
    if (hinge) {
      hinge.records.delete(record);
      if (hinge.records.size === 0) this.hinges.delete(hinge.node);
      this.hingeOfRecord.delete(record);
    }
  }

  private unfile(node: Object3D): void {
    const record = (node as Recorded)[RECORD];
    if (record === undefined) return;
    delete (node as Recorded)[RECORD];
    if (record instanceof LivePack) this.packs.delete(record);
    if (record instanceof Filed) {
      record.dead = true;
      this.forget(record);
    }
    this.content += 1;
  }

  /**
   * **Movement, caught at its hinges** — not polled per mesh. Every filed
   * mesh hangs from one hinge (see the note on the class); a hinge whose
   * world matrix changed has moved everything under it, which is handed back
   * to three. Instanced meshes are also asked whether their instances
   * changed (a felled bush), and filed again if so.
   */
  private watch(): void {
    for (const hinge of this.hinges.values()) {
      const e = hinge.node.matrixWorld.elements;
      const w = hinge.world;
      if (e[12] === w[12] && e[13] === w[13] && e[14] === w[14] && e[0] === w[0] && e[5] === w[5] && e[10] === w[10] && e[1] === w[1] && e[2] === w[2] && e[4] === w[4] && e[6] === w[6] && e[8] === w[8] && e[9] === w[9]) continue;
      for (const record of [...hinge.records]) {
        this.demote(record, 'moved');
        this.last.moved += 1;
      }
    }
    for (const record of this.instancedRecords) if (record.changed()) this.refile(record);
  }

  // --- for checks ----------------------------------------------------------

  /** What every drawn mesh under `root` is to the culler — the registry, read back. */
  census(root: Object3D): Map<Object3D, CullClass> {
    const out = new Map<Object3D, CullClass>();
    root.traverse((node) => {
      if (!(node as Mesh).isMesh && !(node as { isPoints?: boolean }).isPoints && !(node as { isLine?: boolean }).isLine && !(node as { isSprite?: boolean }).isSprite) return;
      const record = (node as Recorded)[RECORD];
      if (record !== undefined) out.set(node, record.cls);
      else if (!(node as Mesh).isMesh) out.set(node, 'three:not a mesh');
      else out.set(node, this.queue.includes(node) ? 'undecided:queued' : 'undecided:never heard of');
    });
    return out;
  }

  /**
   * What the main pass will draw of `object`, for a check that audits the
   * frame as drawn (`check:cull-audit`): `whole`, `none`, or ranges — of
   * instances, or of corners of `index` (the sorted one if it has one), or of
   * vertices. Only between {@link apply} and {@link restore}.
   *
   * `corners`: how many corners of its shape each draw takes, where the shape
   * has levels of detail (`core/detail.ts`) — one number for a whole draw, one
   * for each run of instances. `draws`: how many draws the runs of instances
   * are, packed ({@link InstancePack}).
   */
  plannedDraw(object: Object3D):
    | { readonly kind: 'whole'; readonly corners?: number }
    | { readonly kind: 'none' }
    | { readonly kind: 'instances' | 'corners'; readonly corners?: readonly number[]; readonly draws?: number; readonly index: BufferAttribute | null; readonly start: Int32Array; readonly count: Int32Array; readonly n: number } {
    const record = (object as Recorded)[RECORD];
    if (!this.armed) return { kind: 'whole' };
    for (let at: Object3D | null = object; at; at = at.parent) if (this.wholes.get(at)?.in.visibleIn(this.mainView) === false) return { kind: 'none' };
    if (this.isShutOut(object)) return { kind: 'none' };
    if (record === undefined) return this.plannedAsOne(object);
    if (this.isTooSmall(object as Mesh) || this.isUnder(object as Mesh)) return { kind: 'none' };
    if (record instanceof SweepMember) return this.mainCamera && record.sweep.visibleIn(this.mainView) ? this.plannedAsOne(object) : { kind: 'none' };
    if (record instanceof RoamerMember) return record.roamer.hidden(this) ? { kind: 'none' } : this.plannedAsOne(object);
    if (record instanceof Unfiled) return record.seenIn(this.mainView) ? this.plannedAsOne(object) : { kind: 'none' };
    if (!(record instanceof Filed) || record.dead) return this.plannedAsOne(object);
    const material = (object as Mesh).material as Material;
    if (record instanceof FiledTriangles && record.sorted && material.transparent) return { kind: 'whole' };
    const runs = record.runsFor(this, this.mainView);
    if (runs.n === 0) return { kind: 'none' };
    if (record instanceof FiledInstances) {
      const levels = record.levels();
      const each = levels ? { corners: Array.from(runs.level.subarray(0, runs.n), (level) => levels.count[level]!) } : {};
      const draws = record.packs(runs, material) ? new Set(runs.level.subarray(0, runs.n)).size : runs.n;
      return { kind: 'instances', draws, index: null, start: runs.start, count: runs.count, n: runs.n, ...each };
    }
    return { kind: 'corners', index: (record as FiledTriangles).sorted ?? (record as FiledTriangles).original, start: runs.start, count: runs.count, n: runs.n };
  }

  /** {@link plannedDraw} of a thing {@link drawAsOne} draws. */
  private plannedAsOne(object: Object3D): { readonly kind: 'whole'; readonly corners?: number } | { readonly kind: 'none' } {
    const mesh = object as Mesh;
    const levels = mesh.isMesh ? levelsOf(mesh.geometry) : undefined;
    if (levels === undefined || Array.isArray(mesh.material) || mesh.geometry.drawRange.count !== Infinity) return { kind: 'whole' };
    const corners = levels.count[this.levelAsOne(this.mainCamera!, mesh.geometry, mesh, levels)]!;
    return corners === 0 ? { kind: 'none' } : { kind: 'whole', corners };
  }
}

/** Her, her parade and the rainbow outlines: Game's, not the world's. */
export interface CullRootsOfGame {
  readonly player: Object3D;
  readonly parade: Object3D;
  readonly highlights: Object3D;
}

/**
 * **What moves, and how** — the one list of the park's movers the culler is
 * told about. Everything else static is filed into squares. A filed mesh
 * found moving is handed back to three and named by `check:cull-audit`,
 * which is how this list learns of a new one. Found the way
 * `parkStatics.ts` finds them: through the world's own objects, and the names
 * their builders give them.
 */
export function itemCullRoots(world: World, game: CullRootsOfGame): CullRoots {
  const sweeps: { name: string; root: Object3D; within?: Object3D; reach?: number }[] = [];
  const roamers: { name: string; root: Object3D; radius: number }[] = [];
  const leftToThree: { name: string; root: Object3D; eachWithin?: number }[] = [];
  /** Every node under `root` with this name (a builder's name is not always unique: two trains, two smokes). */
  const named = (root: Object3D, name: string | RegExp): Object3D[] => {
    const found: Object3D[] = [];
    root.traverse((node) => {
      if (typeof name === 'string' ? node.name === name : name.test(node.name)) found.push(node);
    });
    return found;
  };

  // Fixed areas: everything that moves inside them stays inside them.
  for (const ferris of named(world.anchorPlots.getGroup('ferrisWheel'), 'prop.ferrisWheel')) sweeps.push({ name: 'ferris wheel', root: ferris, reach: 2 });
  const dodgemsPlot = world.anchorPlots.getGroup('dodgems');
  for (const dodgems of named(dodgemsPlot, 'dodgems:ride')) sweeps.push({ name: 'dodgems', root: dodgems, within: dodgemsPlot, reach: 1 });
  for (const ballPit of named(world.anchorPlots.getGroup('ballPit'), 'ball-pit')) sweeps.push({ name: 'ball pit', root: ballPit, reach: 1 });
  for (const head of named(world.anchorPlots.getGroup('reptileHouse'), 'the-reptile-house-outside')) sweeps.push({ name: 'reptile house', root: head, reach: 2 });
  sweeps.push({ name: 'fountain', root: world.fountain.group, reach: 1 });
  sweeps.push({ name: 'face paint', root: world.facePaintStall.group, reach: 1 });
  sweeps.push({ name: 'chip stall', root: world.chipStall.group, reach: 1 });
  sweeps.push({ name: 'keychain shop', root: world.keychainShop.group, reach: 1 });
  for (const sign of named(world.entrance.group, 'welcome-sign')) sweeps.push({ name: 'welcome sign', root: sign, reach: 1 });
  // Each booth's flags flutter, and the spooky house's ghosts float, inside the booth.
  for (const booth of world.stalls.group.children) if (booth.name.startsWith('stall:')) sweeps.push({ name: 'booth', root: booth, reach: 2 });

  // Each ride's lift: its doors slide and its car rises, inside its own shaft.
  for (const lift of world.rideLifts.group.children) sweeps.push({ name: 'ride lift', root: lift, reach: 0.5 });

  // Roamers: each car on its loop, the balloon, her, each animal of her parade.
  for (const car of named(world.train.group, /^train-(locomotive|carriage-\d+)$/)) roamers.push({ name: 'train', root: car, radius: 8 });
  for (const cart of named(world.railRace.group, 'railRace:cart')) roamers.push({ name: 'rail race cart', root: cart, radius: 4 });
  for (const car of named(world.coaster.group, /^skyCruiser-cart/)) roamers.push({ name: 'sky cruiser car', root: car, radius: 4 });
  // A coaster car or a log, with her and the crowd sitting in it.
  for (const ride of world.thrillRides) for (const car of ride.cars) roamers.push({ name: ride.name, root: car, radius: 4 });
  // The beaver gnaws where it sits; the flume's spray is thrown about, and packs itself.
  for (const ride of world.thrillRides) {
    for (const beaver of named(ride.group, 'logFlume:beaver')) sweeps.push({ name: 'flume beaver', root: beaver, reach: 0.5 });
    for (const splash of named(ride.group, 'logFlume:splash')) leftToThree.push({ name: 'particles', root: splash });
  }
  if (world.balloon) {
    // Its group stays where the park starts; what flies is the balloon in it. The deck stands and the parachutes drift.
    for (const flying of named(world.balloon.group, 'prop.hotAirBalloon')) roamers.push({ name: 'balloon', root: flying, radius: 14 });
    leftToThree.push({ name: 'balloon deck and parachutes', root: world.balloon.group });
  }
  roamers.push({ name: 'her', root: game.player, radius: 3 });
  for (const animal of game.parade.children) roamers.push({ name: 'parade', root: animal, radius: 2 });

  // The crowd culls and packs its own children; the living flowers grow,
  // and come back somewhere else when picked, keeping their own live bound;
  // puffs and confetti are spawned, flown and dropped every frame, and so are
  // the rainbow outlines round whatever she is near. The ferris ride flies a
  // whole sky show of its own round her, built when she boards.
  leftToThree.push({ name: 'crowd', root: world.npcs.group, eachWithin: CROWD_BOUNDS_MARGIN });
  for (const smoke of named(world.train.group, 'train-smoke')) leftToThree.push({ name: 'particles', root: smoke });
  for (const confetti of named(world.railRace.group, 'railracer:confetti')) leftToThree.push({ name: 'particles', root: confetti });
  leftToThree.push({ name: 'highlights', root: game.highlights });
  leftToThree.push({ name: 'ferris ride', root: world.ferrisWheel.group });
  // In the scene only while it can be seen (`CastleShow.showFor`), and all of it in one room.
  leftToThree.push({ name: 'castle show', root: world.castleShow.root });
  // Four leaves, one draw.
  leftToThree.push({ name: 'castle doors', root: world.castleShow.doors.root });
  // One small animal, and only until it is her pet.
  leftToThree.push({ name: 'fountain axolotl', root: world.fountainAxolotl.root });
  // The fireworks' children cull and pack themselves, and their sparks are one draw flown in the shader.
  if (world.fireworks) leftToThree.push({ name: 'fireworks', root: world.fireworks.stage });
  const packed = [{ name: 'flowers grow and move', root: world.flowers.group }];
  return { sweeps, roamers, leftToThree, packed };
}
