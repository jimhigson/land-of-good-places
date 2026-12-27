import { BufferAttribute, BufferGeometry, Group, type Material, Mesh, type MeshToonMaterial, type Texture } from 'three';
import { PALETTE } from '../../../core/palette';
import { ART } from '../../../art/style/artPalette';
import { disposeTree, solid, toonMaterial } from '../../../art/style/materials';
import { Binding, type SidePose } from './binding';
import { dipAt, type LeafRest } from './pageCurl';
import {
  BOARD_OUTSIDE,
  createReaderCover,
  READER_BOARD_OVERHANG,
  READER_BOARD_THICKNESS,
  READER_PAGE_WIDTH,
  type ReaderCoverHandle,
} from './readerAssets';

/**
 * **The body of the book in the reader**: its two covers, its spine, and the
 * paper lying on each cover, as thick as the book is long.
 *
 * The paper is two stacks, what she has read on the left and what is to come on
 * the right, and between them they are always the whole book: a page turned
 * goes off one and onto the other. A stack leans out a little towards its
 * bottom sheet, as an open book's does, so the edges of the pages show down the
 * outside and along the foot, as a few lines.
 *
 * How the boards and the spine lie under that paper is the binding's to say
 * (`binding.ts`): everything that lies on a board asks {@link BookBody.rest}
 * how it lies.
 *
 * Shutting it swings one half, cover and stack and all, over the other about
 * the middle of the spine ({@link BookBody.swing}): −1 is shut with the front
 * cover showing, 0 lies open, 1 is shut with the back cover showing.
 */

/** What the bottom sheet of either stack lies at, clear of its board, metres. */
const FLOOR = 0.002;
/** A stack's top is this far under the page lying on it. */
const UNDER = 0.0003;
/** How far a stack leans out for each metre of its height: at its outer edge, and at its head and foot. */
const LEAN_OUT = 0.46;
const LEAN_FOOT = 0.24;
/** The thickest a book is, and how thick a short one is: its boards' lining and so much a sheet. */
const THICKEST = 0.1;
const LINING = 0.004;
const SHEET = 0.0018;
/** One of the lines on a stack's edge, metres: a few pixels on a laptop. */
const LINE = 0.0075;
/** How hard a cover comes down, in widths of the spine a second. */
const LANDING = 1.6;
/** The most a page slopes down into the spine. */
const DEEPEST_DIP = 0.012;
/** Where the profile of a stack's foot is bent to follow the page above it, as shares of its width. */
const ACROSS = [0, 0.03, 0.07, 0.14, 1] as const;

/** How thick the paper of a book of `sheets` sheets is. */
export function paperThickness(sheets: number): number {
  return Math.min(THICKEST, LINING + SHEET * sheets);
}

/** How far down into the spine a page lying `z` above its board bends. */
function dipOf(z: number): number {
  return Math.min(DEEPEST_DIP, Math.max(0, z - FLOOR) * 0.8);
}

/** How high the pages are `x` metres out from the middle, lying as `rest` says. */
export function restAt(rest: LeafRest, x: number): number {
  return rest.z - Math.abs(x) * Math.tan(rest.slope ?? 0) - (rest.dip ?? 0) * dipAt(x, READER_PAGE_WIDTH);
}

export class BookBody {
  readonly root: Group;
  /** The halves that swing: anything lying on a cover goes in its half. */
  readonly left: Group;
  readonly right: Group;
  readonly paper: number;
  /** One cover, spine to outer edge. */
  readonly boardW: number;
  private readonly cover: ReaderCoverHandle;
  private readonly binding: Binding;
  private readonly back: CaseSpine;
  /** How far shut it is: see {@link swing}. */
  private shut = 0;
  /** How high the paper on each side is, left then right. */
  private heights: readonly [number, number] = [0, 0];
  private readonly outside: [MeshToonMaterial, MeshToonMaterial];
  private readonly stacks: [PageStack, PageStack];

  /** For `sheets` sheets, `pageH` tall. */
  constructor(colour: number, sheets: number, pageH: number) {
    this.paper = paperThickness(sheets);
    // A board slides out from the middle a little as its half of the book thins, so it need not reach quite so far.
    this.boardW = READER_PAGE_WIDTH + this.paper * (LEAN_OUT - 0.19) + READER_BOARD_OVERHANG * 0.6;
    this.binding = new Binding(this.paper, this.boardW);
    this.cover = createReaderCover(colour, { boardW: this.boardW, pageH, paperless: true });
    this.root = this.cover.root;
    this.back = new CaseSpine(this.cover.boards[0].material as Material, this.cover.height, pageH);
    this.cover.spine.removeFromParent();
    this.cover.spine.geometry.dispose();
    this.root.add(this.back.mesh);
    this.left = this.cover.left;
    this.right = this.cover.right;
    this.outside = this.cover.boards.map((slab) => {
      const board = slab.material as MeshToonMaterial;
      const outside = toonMaterial(0xffffff);
      const each: Material[] = [board, board, board, board, board, board];
      each[BOARD_OUTSIDE] = outside;
      slab.material = each;
      return outside;
    }) as [MeshToonMaterial, MeshToonMaterial];
    this.stacks = [new PageStack(-1, this.paper, pageH), new PageStack(1, this.paper, pageH)];
    this.left.add(this.stacks[0].mesh);
    this.right.add(this.stacks[1].mesh);
    this.swing(0);
  }

  /** A cover's own mesh: the front's or the back's. */
  board(which: 'front' | 'back'): Mesh {
    return this.cover.boards[which === 'front' ? 0 : 1];
  }

  /** How tall a cover is for its width: what its picture is painted to. */
  get coverAspect(): number {
    return this.cover.height / this.boardW;
  }

  /** Puts its picture on the outside of a cover; the one it had is its painter's to free. */
  print(which: 'front' | 'back', texture: Texture): void {
    const material = this.outside[which === 'front' ? 0 : 1];
    material.map = texture;
    material.needsUpdate = true;
  }

  /** How high a page lies with `share` of the book under it, on whichever side. */
  heightOf(share: number): number {
    return FLOOR + this.paper * share;
  }

  /** How far a cover's outer edge is from the middle of the book, wherever she is in it, to within a few millimetres. */
  get reach(): number {
    return this.boardW + this.binding.spread * 0.6;
  }

  /** Nothing about how it sits will change until the paper moves, or a cover does. */
  get still(): boolean {
    return this.binding.still;
  }

  /** How far the spine leans (`binding.ts`). */
  get lean(): number {
    return this.binding.pose().lean;
  }

  /** The paper on each side comes to be so high, and the binding gives under it for `dt` seconds; or it is found at rest. */
  bed(left: number, right: number, dt: number | 'rest'): void {
    this.heights = [left, right];
    // A cover in the air has no weight on the table.
    const share = (height: number, away: number): number => ((height - FLOOR) / this.paper) * (1 - Math.min(1, Math.max(0, away)));
    const [l, r] = [share(left, -this.shut), share(right, this.shut)];
    if (dt === 'rest') this.binding.settle(l, r);
    else this.binding.step(dt, l, r);
  }

  /** Lets go of a shut book, lying on its back cover (1) or its front (−1): it falls open from there. */
  letGo(lyingOn: 1 | -1): void {
    this.binding.hold(lyingOn);
  }

  /** A cover has come down on the table. */
  land(side: 'left' | 'right'): void {
    this.binding.knock(side, LANDING);
  }

  /** How a page lies on one side with paper `height` high under it. */
  rest(side: -1 | 1, height: number): LeafRest {
    const at = this.pose()[side < 0 ? 'left' : 'right'];
    return { z: at.hingeZ + at.hingeX * Math.tan(at.slope) + height / Math.cos(at.slope), slope: at.slope, dip: dipOf(height) };
  }

  private pose(): ReturnType<Binding['pose']> {
    return this.binding.pose(1 - Math.abs(this.shut));
  }

  /** Puts the covers, the spine and the paper where they are, `at` of the way shut. */
  swing(at: number): void {
    this.shut = at;
    const pose = this.pose();
    const hinge = FLOOR + this.paper / 2;
    const squareness = 1 - 0.6 * Math.abs(at);
    for (const [side, half, angle, lies] of [[-1, this.left, Math.max(0, -at) * Math.PI, pose.left], [1, this.right, -Math.max(0, at) * Math.PI, pose.right]] as const) {
      half.rotation.y = angle;
      half.position.set(-hinge * Math.sin(angle), 0, hinge * (1 - Math.cos(angle)));
      const board = this.cover.boards[side < 0 ? 0 : 1];
      const [cos, sin] = [Math.cos(lies.slope), Math.sin(lies.slope)];
      const out = lies.hingeX + (cos * this.boardW) / 2 - (sin * READER_BOARD_THICKNESS) / 2;
      board.position.x = side * out;
      board.position.z = lies.hingeZ - (sin * this.boardW) / 2 - (cos * READER_BOARD_THICKNESS) / 2;
      board.rotation.y = side * lies.slope;
      this.stacks[side < 0 ? 0 : 1].write(this.heights[side < 0 ? 0 : 1] - UNDER, lies, LEAN_OUT * squareness, LEAN_FOOT * squareness);
    }
    this.back.write(this.hinge(-1, pose.left), this.hinge(1, pose.right), READER_BOARD_THICKNESS * 0.5 * (1 - Math.abs(at)) + hinge * 0.4 * Math.abs(at));
  }

  /** A board's inner edge as it lies now, in the book's own frame. */
  private hinge(side: -1 | 1, lies: SidePose): Hinge {
    const half = side < 0 ? this.left : this.right;
    const [cos, sin] = [Math.cos(half.rotation.y), Math.sin(half.rotation.y)];
    const [out, down] = [Math.cos(lies.slope), Math.sin(lies.slope)];
    const turned = (x: number, z: number): Flat => [x * cos + z * sin, z * cos - x * sin];
    const [x, z] = turned(side * lies.hingeX, lies.hingeZ);
    return { at: [half.position.x + x, half.position.z + z], along: turned(side * out, -down), under: turned(-side * down, -out) };
  }

  /** The strip of cover between the boards: for the checks. */
  get spineMesh(): Mesh {
    return this.back.mesh;
  }

  dispose(): void {
    this.root.removeFromParent();
    disposeTree(this.root);
  }
}

/** Across the book and up off the table, metres: nothing about the spine changes down its length. */
type Flat = readonly [number, number];

/** The inner edge of a board: where it is hinged, and the ways its width and its thickness go from there. */
interface Hinge {
  readonly at: Flat;
  readonly along: Flat;
  readonly under: Flat;
}

/** How many flat pieces the spine is bent out of, and how far it runs on into each board, and lies under its face, metres. */
const BENDS = 6;
const INTO = 0.005;
const SUNK = 0.0008;

/**
 * **The spine of the cover**: a strip of the same cloth as the boards, as
 * thick and as tall, from the one's inner edge to the other's wherever the
 * binding has them. It runs a little way into each, so there is no seam to see
 * through, and bows out between them as it is shut.
 */
class CaseSpine {
  readonly mesh: Mesh;
  private readonly positions: BufferAttribute;
  private readonly height: number;
  private readonly foot: number;

  constructor(cloth: Material, height: number, pageH: number) {
    this.height = height;
    this.foot = (pageH - height) / 2;
    // Its inside, its outside, its foot and its head, each with corners of its own, so that each is flat to the light.
    const rings = 4 * (BENDS + 1) * 2;
    this.positions = new BufferAttribute(new Float32Array(rings * 3), 3);
    const index: number[] = [];
    for (let face = 0; face < 4; face += 1) {
      for (let bend = 0; bend < BENDS; bend += 1) {
        const a = (face * (BENDS + 1) + bend) * 2;
        index.push(a, a + 2, a + 1, a + 2, a + 3, a + 1);
      }
    }
    const geometry = new BufferGeometry();
    geometry.setAttribute('position', this.positions);
    geometry.setIndex(index);
    this.mesh = solid(new Mesh(geometry, cloth));
    this.mesh.name = 'reader.spine';
    this.mesh.frustumCulled = false;
  }

  /** Between the two hinges, its middle bowed out by `bow`. */
  write(left: Hinge, right: Hinge, bow: number): void {
    const inside: Flat[] = [];
    const outside: Flat[] = [];
    const [dx, dz] = [right.at[0] - left.at[0], right.at[1] - left.at[1]];
    const wide = Math.max(1e-6, Math.hypot(dx, dz));
    const out: Flat = [dz / wide, -dx / wide];
    const push = (at: Flat, under: Flat): void => {
      inside.push([at[0] + under[0] * SUNK, at[1] + under[1] * SUNK]);
      outside.push([at[0] + under[0] * (READER_BOARD_THICKNESS - SUNK), at[1] + under[1] * (READER_BOARD_THICKNESS - SUNK)]);
    };
    const into = ({ at, along }: Hinge): Flat => [at[0] + along[0] * INTO, at[1] + along[1] * INTO];
    push(into(left), left.under);
    push(left.at, left.under);
    for (let bend = 1; bend < BENDS - 2; bend += 1) {
      const part = bend / (BENDS - 2);
      const bowed = bow * Math.sin(Math.PI * part);
      push([left.at[0] + dx * part + out[0] * bowed, left.at[1] + dz * part + out[1] * bowed], out);
    }
    push(right.at, right.under);
    push(into(right), right.under);
    const [foot, head] = [this.foot, this.foot + this.height];
    let at = 0;
    const line = (a: Flat, ay: number, b: Flat, by: number): void => {
      this.positions.setXYZ(at, a[0], ay, a[1]);
      this.positions.setXYZ(at + 1, b[0], by, b[1]);
      at += 2;
    };
    inside.forEach((p) => line(p, foot, p, head));
    outside.forEach((p) => line(p, head, p, foot));
    inside.forEach((p, i) => line(outside[i]!, foot, p, foot));
    inside.forEach((p, i) => line(p, head, outside[i]!, head));
    this.positions.needsUpdate = true;
    this.mesh.geometry.computeVertexNormals();
  }
}

/** A board flat on the table. */
const FLAT: SidePose = { hingeX: 0, hingeZ: 0, slope: 0 };

/** The paper lying on one cover: only its edges, since a page always lies on top. */
class PageStack {
  readonly mesh: Mesh;
  private readonly side: -1 | 1;
  private readonly pageH: number;
  private readonly lines: number;
  private readonly line: number;
  private readonly positions: BufferAttribute;

  constructor(side: -1 | 1, most: number, pageH: number) {
    this.pageH = pageH;
    this.side = side;
    this.lines = Math.max(2, Math.round(most / LINE));
    this.line = most / this.lines;
    // Round the stack from the spine at its head: down the spine, along the foot, up the outside, back along the head.
    const faces = 2 * ACROSS.length;
    const quads = faces * this.lines;
    this.positions = new BufferAttribute(new Float32Array(quads * 4 * 3), 3);
    const index: number[] = [];
    const geometry = new BufferGeometry();
    // Light and dark lines by turns, all of one before all of the other: two draws.
    for (const shade of [0, 1]) {
      const start = index.length;
      for (let line = shade; line < this.lines; line += 2) {
        for (let face = 0; face < faces; face += 1) {
          const at = (line * faces + face) * 4;
          index.push(...(side > 0 ? [at, at + 1, at + 2, at + 2, at + 1, at + 3] : [at, at + 2, at + 1, at + 2, at + 3, at + 1]));
        }
      }
      geometry.addGroup(start, index.length - start, shade);
    }
    geometry.setAttribute('position', this.positions);
    geometry.setIndex(index);
    this.mesh = solid(new Mesh(geometry, [toonMaterial(PALETTE.signBoard), toonMaterial(ART.creamDark)]));
    this.mesh.name = side < 0 ? 'reader.paper.left' : 'reader.paper.right';
    this.mesh.frustumCulled = false;
    this.write(0, FLAT, LEAN_OUT, LEAN_FOOT);
  }

  /** `height` of paper, on a board that `lies` so, each sheet out over the one above by so much of the height between them. */
  write(height: number, lies: SidePose, leanOut: number, leanFoot: number): void {
    const { side, positions } = this;
    const h = Math.max(0, height);
    this.mesh.visible = h > FLOOR;
    const dip = dipOf(height);
    const [cos, tan] = [Math.cos(lies.slope), Math.tan(lies.slope)];
    const point = (at: number, share: number, foot: boolean, z: number): void => {
      const out = h - z;
      const up = h > 0 ? z / h : 0;
      // The bottom sheet starts at the hinge, the top one at the middle of the book.
      const under = lies.hingeX + share * (READER_PAGE_WIDTH - lies.hingeX);
      const x = under + (share * READER_PAGE_WIDTH * cos - under) * up + (share === 1 ? out * leanOut : 0);
      const board = lies.hingeZ - (x - lies.hingeX) * tan;
      positions.setXYZ(
        at,
        side * x,
        foot ? -out * leanFoot : this.pageH + out * leanFoot,
        board + z / cos - dip * dipAt(share * READER_PAGE_WIDTH, READER_PAGE_WIDTH) * up,
      );
    };
    const round: [number, boolean][] = [[0, false], ...ACROSS.map((share): [number, boolean] => [share, true]), ...[...ACROSS].reverse().map((share): [number, boolean] => [share, false])];
    let at = 0;
    for (let line = 0; line < this.lines; line += 1) {
      const low = Math.min(h, line * this.line);
      const high = Math.min(h, line === this.lines - 1 ? h : (line + 1) * this.line);
      for (let face = 0; face + 1 < round.length; face += 1) {
        const [from, to] = [round[face]!, round[face + 1]!];
        point(at, from[0], from[1], low);
        point(at + 1, to[0], to[1], low);
        point(at + 2, from[0], from[1], high);
        point(at + 3, to[0], to[1], high);
        at += 4;
      }
    }
    positions.needsUpdate = true;
    this.mesh.geometry.computeVertexNormals();
  }
}
