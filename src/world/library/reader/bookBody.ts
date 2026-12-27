import { BufferAttribute, BufferGeometry, Group, type Material, Mesh, type MeshToonMaterial, type Texture } from 'three';
import { PALETTE } from '../../../core/palette';
import { ART } from '../../../art/style/artPalette';
import { disposeTree, solid, toonMaterial } from '../../../art/style/materials';
import { dipAt } from './pageCurl';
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
/** The most a page slopes down into the spine. */
const DEEPEST_DIP = 0.012;
/** Where the profile of a stack's foot is bent to follow the page above it, as shares of its width. */
const ACROSS = [0, 0.03, 0.07, 0.14, 1] as const;

/** How thick the paper of a book of `sheets` sheets is. */
export function paperThickness(sheets: number): number {
  return Math.min(THICKEST, LINING + SHEET * sheets);
}

/** How far down into the spine a page lying `z` above the boards slopes. */
export function dipOf(z: number): number {
  return Math.min(DEEPEST_DIP, Math.max(0, z - FLOOR) * 0.8);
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
  private readonly outside: [MeshToonMaterial, MeshToonMaterial];
  private readonly stacks: [PageStack, PageStack];

  /** For `sheets` sheets, `pageH` tall. */
  constructor(colour: number, sheets: number, pageH: number) {
    this.paper = paperThickness(sheets);
    this.boardW = READER_PAGE_WIDTH + this.paper * LEAN_OUT + READER_BOARD_OVERHANG * 0.6;
    this.cover = createReaderCover(colour, { boardW: this.boardW, pageH, paperless: true });
    this.root = this.cover.root;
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

  /** The two stacks' heights, each the height of the page lying on it. */
  lay(left: number, right: number): void {
    this.stacks[0].write(left - UNDER);
    this.stacks[1].write(right - UNDER);
  }

  /** Swings one half over the other. */
  swing(at: number): void {
    const hinge = FLOOR + this.paper / 2;
    for (const [half, angle] of [[this.left, Math.max(0, -at) * Math.PI], [this.right, -Math.max(0, at) * Math.PI]] as const) {
      half.rotation.y = angle;
      half.position.set(-hinge * Math.sin(angle), 0, hinge * (1 - Math.cos(angle)));
    }
    // The spine goes half as far, and stands up between the covers as it goes.
    const { spine } = this.cover;
    const shut = Math.abs(at);
    const round = (hinge + READER_BOARD_THICKNESS) / 0.03;
    spine.rotation.y = (-at * Math.PI) / 2;
    spine.position.z = -READER_BOARD_THICKNESS + (hinge + READER_BOARD_THICKNESS) * shut;
    spine.scale.set(round, 1, round + (0.4 - round) * shut);
  }

  dispose(): void {
    this.root.removeFromParent();
    disposeTree(this.root);
  }
}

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
    this.write(0);
  }

  write(height: number): void {
    const { side, positions } = this;
    const h = Math.max(0, height);
    this.mesh.visible = h > FLOOR;
    const dip = dipOf(height);
    const point = (at: number, share: number, foot: boolean, z: number): void => {
      const out = h - z;
      const x = share * READER_PAGE_WIDTH;
      positions.setXYZ(
        at,
        side * (x + (share === 1 ? out * LEAN_OUT : 0)),
        foot ? -out * LEAN_FOOT : this.pageH + out * LEAN_FOOT,
        h > 0 ? z - (dip * dipAt(x, READER_PAGE_WIDTH) * z) / h : 0,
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

/** Points down one side of the edge of a wad of pages as it turns. */
const WAD_LINES = 4;

/**
 * **The edges of many pages turning as one**: the paper between the wad's top
 * page and its bottom one, whose grids it is told each frame.
 */
export class WadEdge {
  readonly mesh: Mesh;
  private readonly path: number[] = [];
  private readonly positions: BufferAttribute;

  /** `columns` and `rows` are the leaves' own grid. */
  constructor(columns: number, rows: number) {
    const at = (row: number, column: number): number => row * (columns + 1) + column;
    for (let column = 0; column <= columns; column += 1) this.path.push(at(rows, column));
    for (let row = rows - 1; row >= 0; row -= 1) this.path.push(at(row, columns));
    for (let column = columns - 1; column >= 0; column -= 1) this.path.push(at(0, column));
    const around = this.path.length;
    this.positions = new BufferAttribute(new Float32Array(around * WAD_LINES * 2 * 3), 3);
    const geometry = new BufferGeometry();
    const index: number[] = [];
    for (const shade of [0, 1]) {
      const start = index.length;
      for (let line = shade; line < WAD_LINES; line += 2) {
        for (let i = 0; i + 1 < around; i += 1) {
          const top = line * 2 * around + i;
          const low = top + around;
          index.push(low, low + 1, top, top, low + 1, top + 1);
        }
      }
      geometry.addGroup(start, index.length - start, shade);
    }
    geometry.setAttribute('position', this.positions);
    geometry.setIndex(index);
    this.mesh = new Mesh(geometry, [toonMaterial(PALETTE.signBoard), toonMaterial(ART.creamDark)]);
    this.mesh.name = 'reader.wad';
    this.mesh.frustumCulled = false;
  }

  write(top: Float32Array, bottom: Float32Array): void {
    let to = 0;
    for (let line = 0; line < WAD_LINES; line += 1) {
      for (const share of [line / WAD_LINES, (line + 1) / WAD_LINES]) {
        for (const from of this.path) {
          for (let axis = 0; axis < 3; axis += 1) {
            this.positions.array[to] = top[from * 3 + axis]! * (1 - share) + bottom[from * 3 + axis]! * share;
            to += 1;
          }
        }
      }
    }
    this.positions.needsUpdate = true;
    this.mesh.geometry.computeVertexNormals();
  }

  dispose(): void {
    this.mesh.removeFromParent();
    this.mesh.geometry.dispose();
    for (const each of this.mesh.material as Material[]) each.dispose();
  }
}
