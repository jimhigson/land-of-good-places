import {
  BatchedMesh,
  BufferAttribute,
  BufferGeometry,
  DoubleSide,
  FrontSide,
  Matrix4,
  MeshDepthMaterial,
  type DataTexture,
  type InstancedMesh,
  type Material,
  type Mesh,
  type Object3D,
  type Scene,
} from 'three';
import { notToon } from '../art/style/notToon';
import { CULLS_ITSELF } from './cullSquares';

/**
 * **The shadow map in one draw instead of a hundred and fifty.**
 *
 * A thing's shadow has no colour, so everything that casts one can be drawn
 * together, whatever it is made of and however it moves. When three comes to
 * draw something into the shadow map, `world/itemCull.ts` hands it here
 * instead: which corners of which shape, and where it stands this frame. The
 * last things in the scene are two meshes of this file's own, and when three
 * reaches them everything handed in goes in one draw each (one for shapes seen
 * from the front only, one for shapes seen from both sides).
 *
 * The corners are the ones the thing would have been drawn with, at the same
 * level, so the shadow is the same shadow. Each shape's corners are copied
 * once, the first time it casts, into one buffer of a fixed size. Whatever
 * does not fit, or is not a plain solid, is drawn on its own as before.
 */

/** Room for the copied shapes: 2.5 MB to begin with. */
const VERTICES = 131_072;
const CORNERS = 262_144;
/** Doubled once, to 5 MB, the first time it fills. */
const MOST_ROOM = 2;
/** A shape with more corners than this is one worthwhile draw already (the ground, the paths), and would fill the room. */
const BIGGEST = 12_288;
/** How many ranges one draw can hold. */
const RANGES = 1024;
/** An instanced mesh showing more instances than this is one worthwhile draw already. */
const MOST_INSTANCES = 64;
/** Once full, the buffer starts again, but not more often than this many frames. */
const REFILL_FRAMES = 600;

/** One kind of side's worth of what was handed in, drawn as three draws a batched mesh. */
class JoinedShadow extends BatchedMesh {
  /** Ranges and matrices handed in since the last draw. */
  private ranges = 0;
  private matrices = 0;
  private lastObject: Object3D | null = null;
  private lastEnd = -1;
  // Three's own fields, which it draws from.
  declare private _multiDrawStarts: Int32Array;
  declare private _multiDrawCounts: Int32Array;
  declare private _multiDrawCount: number;
  declare private _matricesTexture: DataTexture;
  declare private _indirectTexture: DataTexture;

  constructor(geometry: BufferGeometry, side: typeof FrontSide | typeof DoubleSide) {
    const material = notToon('unseen', new MeshDepthMaterial({ side }));
    super(RANGES, 0, 0, material);
    this.name = side === DoubleSide ? 'shadow-join-both-sides' : 'shadow-join';
    this.geometry = geometry;
    this.customDepthMaterial = material;
    this.castShadow = true;
    this.frustumCulled = false;
    this.matrixAutoUpdate = false;
    this.matrixWorldAutoUpdate = false;
    this.visible = false;
    this.userData[CULLS_ITSELF] = 'the shadow map in one draw';
    // Three never sends a texture that was not once marked, and the card then
    // refuses the whole draw; numbers that are all nought never are, below.
    this._matricesTexture.needsUpdate = true;
    this._indirectTexture.needsUpdate = true;
  }

  // The ranges are written as they are handed in; there is nothing to work out.
  override onBeforeRender = (): void => {};
  override onBeforeShadow = (): void => {};

  startAgain(): void {
    this.ranges = 0;
    this.matrices = 0;
    this._multiDrawCount = 0;
    this.lastObject = null;
  }

  /** Whether anything waits to be drawn; made ready if so. */
  ready(): boolean {
    this._multiDrawCount = this.ranges;
    return this.ranges > 0;
  }

  room(ranges: number): boolean {
    return this.ranges + ranges <= RANGES;
  }

  hold(object: Object3D, matrix: Matrix4, start: number, count: number, instanced: boolean): void {
    const same = !instanced && this.lastObject === object;
    if (same && start === this.lastEnd) {
      this._multiDrawCounts[this.ranges - 1]! += count;
      this.lastEnd = start + count;
      return;
    }
    if (!same) {
      const texture = this._matricesTexture;
      if (writeIfNew(texture.image.data as unknown as Float32Array, this.matrices * 16, matrix.elements)) texture.needsUpdate = true;
      this.matrices += 1;
    }
    const which = this._indirectTexture.image.data as unknown as Uint32Array;
    if (which[this.ranges] !== this.matrices - 1) {
      which[this.ranges] = this.matrices - 1;
      this._indirectTexture.needsUpdate = true;
    }
    this._multiDrawStarts[this.ranges] = start * 4;
    this._multiDrawCounts[this.ranges] = count;
    this.ranges += 1;
    this.lastObject = instanced ? null : object;
    this.lastEnd = start + count;
  }
}

function writeIfNew(out: Float32Array, at: number, from: ArrayLike<number>): boolean {
  let changed = false;
  for (let k = 0; k < 16; k += 1) {
    const value = Math.fround(from[k]!);
    if (out[at + k] === value) continue;
    out[at + k] = value;
    changed = true;
  }
  return changed;
}

/** Where one stretch of a list of corners went: `count` of them, with the vertices they use. */
interface Copied {
  readonly position: BufferAttribute;
  readonly positionVersion: number;
  readonly indexVersion: number;
  readonly count: number;
  readonly base: number;
  readonly frame: number;
}

const NEVER = -1;

/** Whether an instance is put away: a matrix squashed to nothing. */
export function drawsNothing(a: ArrayLike<number>, o: number): boolean {
  return a[o] === 0 && a[o + 1] === 0 && a[o + 2] === 0 && a[o + 4] === 0 && a[o + 5] === 0 && a[o + 6] === 0 && a[o + 8] === 0 && a[o + 9] === 0 && a[o + 10] === 0;
}

/** The joined meshes in a scene: what three must come to last, when it draws a map of some of that scene alone. */
export const joinedIn = (scene: Object3D): Object3D[] => scene.children.filter((child) => child instanceof JoinedShadow);

const placed = new Matrix4();
const instance = new Matrix4();

export class ShadowJoin {
  private readonly geometry = new BufferGeometry();
  private position!: BufferAttribute;
  private index!: BufferAttribute;
  /** How many times the first size it is. */
  private room = 0;
  private readonly front: JoinedShadow;
  private readonly both: JoinedShadow;
  /** By the list of corners (or the vertices of a shape that has none) and where in it the stretch begins. */
  private copied = new WeakMap<BufferAttribute, Map<number, Copied>>();
  /** Shapes whose corners are rewritten as they go: always drawn on their own. */
  private readonly restless = new WeakSet<BufferAttribute>();
  /** For each vertex of the shape being copied, where it went, if its mark is this copy's. */
  private went = new Int32Array(0);
  private marks = new Int32Array(0);
  private mark = 0;
  private vertices = 0;
  private corners = 0;
  private full = false;
  private frame = 0;
  private filledAt = -REFILL_FRAMES;

  constructor() {
    this.makeRoom(1);
    this.front = new JoinedShadow(this.geometry, FrontSide);
    this.both = new JoinedShadow(this.geometry, DoubleSide);
  }

  private makeRoom(room: number): void {
    // Frees the old buffers; three makes the new ones when it next draws it.
    if (this.room > 0) this.geometry.dispose();
    this.room = room;
    this.position = new BufferAttribute(new Float32Array(VERTICES * room * 3), 3);
    this.index = new BufferAttribute(new Uint32Array(CORNERS * room), 1);
    this.geometry.setAttribute('position', this.position);
    this.geometry.setIndex(this.index);
  }

  /** Before each frame: nothing handed in yet, and both meshes last in the scene. */
  begin(scene: Scene): void {
    this.frame += 1;
    const grows = this.room < MOST_ROOM;
    if (this.full && (grows || this.frame - this.filledAt >= REFILL_FRAMES)) {
      if (grows) this.makeRoom(this.room * 2);
      this.copied = new WeakMap();
      this.vertices = 0;
      this.corners = 0;
      this.full = false;
      this.filledAt = this.frame;
    }
    const { children } = scene;
    for (const mesh of [this.front, this.both]) {
      mesh.startAgain();
      mesh.visible = true;
    }
    if (children[children.length - 1] === this.both && children[children.length - 2] === this.front) return;
    if (this.front.parent !== scene) scene.add(this.front, this.both);
    else {
      scene.children = children.filter((child) => child !== this.front && child !== this.both);
      scene.children.push(this.front, this.both);
    }
  }

  /** Its own meshes, for the park's warm-up to make their shaders behind the cover. */
  get casters(): readonly Object3D[] {
    return [this.front, this.both];
  }

  end(): void {
    this.front.visible = false;
    this.both.visible = false;
  }

  /** Whether `object` is one of this file's own meshes. */
  owns(object: Object3D): boolean {
    return object === this.front || object === this.both;
  }

  /** Whether what was handed in for one of its own meshes is to be drawn now. */
  ready(object: Object3D): boolean {
    return (object as JoinedShadow).ready();
  }

  /** After that draw: the next light starts afresh. */
  drawn(object: Object3D): void {
    (object as JoinedShadow).startAgain();
  }

  /**
   * Takes the runs of `geometry`'s corners `object` would draw, all of them
   * within the `count` from `from`. False if it cannot: then draw it as ever.
   */
  take(geometry: BufferGeometry, index: BufferAttribute | null, material: Material, object: Mesh, starts: ArrayLike<number>, counts: ArrayLike<number>, runs: number, from: number, count: number): boolean {
    const into = this.sideFor(material, object);
    if (into === null || !into.room(runs)) return false;
    const base = this.copy(geometry, index, from, count);
    if (base === NEVER) return false;
    for (let r = 0; r < runs; r += 1) into.hold(object, object.matrixWorld, base + starts[r]! - from, counts[r]!, false);
    return true;
  }

  /** The same for an instanced mesh: those corners, once for each instance of the runs that `throws` says is any use. */
  takeInstances(geometry: BufferGeometry, index: BufferAttribute | null, material: Material, mesh: InstancedMesh, runs: number, first: ArrayLike<number>, many: ArrayLike<number>, from: number, count: number, throws?: (placed: Matrix4) => boolean): boolean {
    let total = 0;
    for (let r = 0; r < runs; r += 1) for (let i = 0; i < many[r]!; i += 1) if (!drawsNothing(mesh.instanceMatrix.array, (first[r]! + i) * 16)) total += 1;
    if (total > MOST_INSTANCES) return false;
    const into = this.sideFor(material, mesh);
    if (into === null || !into.room(total)) return false;
    const base = this.copy(geometry, index, from, count);
    if (base === NEVER) return false;
    for (let r = 0; r < runs; r += 1) {
      for (let i = 0; i < many[r]!; i += 1) {
        const at = (first[r]! + i) * 16;
        if (drawsNothing(mesh.instanceMatrix.array, at)) continue;
        instance.fromArray(mesh.instanceMatrix.array, at);
        placed.multiplyMatrices(mesh.matrixWorld, instance);
        if (throws && !throws(placed)) continue;
        into.hold(mesh, placed, base, count, true);
      }
    }
    return true;
  }

  /** Which of the two it belongs in; null for anything but a plain solid. */
  private sideFor(material: Material, object: Mesh): JoinedShadow | null {
    const depth = material as MeshDepthMaterial;
    if (!depth.isMeshDepthMaterial || object.customDepthMaterial !== undefined) return null;
    if (depth.alphaTest > 0 || depth.displacementMap || depth.wireframe || depth.clippingPlanes?.length) return null;
    if ((object as Mesh & { isSkinnedMesh?: boolean }).isSkinnedMesh || object.geometry.morphAttributes['position']) return null;
    if (depth.side === DoubleSide) return this.both;
    // Mirrored, its corners go round the other way.
    if (depth.side !== FrontSide || object.matrixWorld.determinant() <= 0) return null;
    return this.front;
  }

  /** Where those corners begin in the shared buffer, or {@link NEVER} if they are not there: they are copied if they are new, and there from the next frame. */
  private copy(geometry: BufferGeometry, index: BufferAttribute | null, from: number, count: number): number {
    const position = geometry.getAttribute('position') as BufferAttribute;
    const key = index ?? position;
    let copies = this.copied.get(key);
    const copy = copies?.get(from);
    if (copy) {
      if (copy.position === position && copy.count === count && copy.positionVersion === position.version && copy.indexVersion === key.version) return copy.frame < this.frame ? copy.base : NEVER;
      this.restless.add(position);
      return NEVER;
    }
    if (this.full || count > BIGGEST || this.restless.has(position)) return NEVER;
    if (position.itemSize !== 3 || (position as { isInterleavedBufferAttribute?: boolean }).isInterleavedBufferAttribute) return NEVER;
    if (this.corners + count > CORNERS * this.room || this.vertices + Math.min(count, position.count) > VERTICES * this.room) {
      this.full = true;
      return NEVER;
    }
    if (this.went.length < position.count) {
      this.went = new Int32Array(position.count);
      this.marks = new Int32Array(position.count);
    }
    this.mark += 1;
    const vertices = this.position.array as Float32Array;
    const corners = this.index.array as Uint32Array;
    const first = this.vertices;
    for (let c = 0; c < count; c += 1) {
      const v = index ? index.array[from + c]! : from + c;
      if (this.marks[v] !== this.mark) {
        this.marks[v] = this.mark;
        this.went[v] = this.vertices;
        vertices[this.vertices * 3] = position.getX(v);
        vertices[this.vertices * 3 + 1] = position.getY(v);
        vertices[this.vertices * 3 + 2] = position.getZ(v);
        this.vertices += 1;
      }
      corners[this.corners + c] = this.went[v]!;
    }
    this.position.addUpdateRange(first * 3, (this.vertices - first) * 3);
    this.position.needsUpdate = true;
    this.index.addUpdateRange(this.corners, count);
    this.index.needsUpdate = true;
    if (!copies) this.copied.set(key, (copies = new Map()));
    copies.set(from, { position, positionVersion: position.version, indexVersion: key.version, count, base: this.corners, frame: this.frame });
    this.corners += count;
    // Three uploads a buffer once a frame, and has done so by now: from the next one.
    return NEVER;
  }

  /** How full it is, for a report. */
  get held(): { readonly vertices: number; readonly corners: number } {
    return { vertices: this.vertices, corners: this.corners };
  }
}
