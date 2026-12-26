import { BufferAttribute, BufferGeometry, ClampToEdgeWrapping, Color, Matrix4, Mesh, SRGBColorSpace, TextureLoader, Vector3, type MeshToonMaterial, type Texture } from 'three';
import { modelBytes } from '../../core/modelFile';
import { PALETTE } from '../../core/palette';
import displayBookUrl from '../assets/displayBook.glb?url';
import { ART } from '../style/artPalette';
import { readGlbImages, readGlbNodeExtras, readGlbParts, type GlbPart } from '../style/glb';
import { markShared, solid, toonMaterial } from '../style/materials';
import { COVER_COLUMNS, DISPLAY_BOOK_HEIGHT, DISPLAY_BOOK_LEAN, DISPLAY_BOOK_WIDTH } from './displayBookPlan';

/**
 * **A book she can read, as it stands on its shelf**: big, on a little wooden
 * stand, its cover facing out with its own colour and picture — and grey, with
 * a gold ribbon and star, once she has read it (Jim, 26 December 2026).
 *
 * The shape is Sculta's (`art/sculta/display_book.sculta`) and the pictures are
 * the storybooks' own title pictures, drawn by the reader and packed into the
 * same `.glb` as one sheet by `pnpm run sculpt:display-book`: every cover
 * bright on the left half, and the same covers grey on the right. So a book is
 * **one mesh and one draw call**, and reading it only moves its picture across
 * the sheet and recolours its boards: no second texture, no new shader.
 *
 * In the reading room's lazy chunk, like everything else in there.
 */

const bytes = modelBytes(displayBookUrl);
const parts = readGlbParts(bytes);

/** What the covers on the sheet were painted from — `check:library` holds it to the books. */
export const COVER_SHEET_STAMP: unknown = readGlbNodeExtras(bytes, 'book_front')['covers'];

const sheet = readGlbImages(bytes).get('covers');
if (!sheet) throw new Error("displayBook: displayBook.glb carries no 'covers' picture — run pnpm run sculpt:display-book");
const sheetRows = readGlbNodeExtras(bytes, 'book_front')['rows'] as number;

/** The white strip along the sheet's foot: its share of the sheet's height, and a height in the middle of it. */
const WHITE_SHARE = readGlbNodeExtras(bytes, 'book_front')['whiteShare'] as number;
const WHITE_V = WHITE_SHARE / 2;

/** The one sheet, decoded by the browser; outside one (the Node checks) there is nothing to decode with. */
function coverSheet(): Texture | null {
  if (!sheet || typeof Image === 'undefined' || typeof URL === 'undefined' || typeof URL.createObjectURL !== 'function') return null;
  const url = URL.createObjectURL(new Blob([sheet.bytes as Uint8Array<ArrayBuffer>], { type: sheet.mimeType }));
  const texture = new TextureLoader().load(url, () => URL.revokeObjectURL(url));
  texture.wrapS = texture.wrapT = ClampToEdgeWrapping;
  texture.colorSpace = SRGBColorSpace;
  return markShared(texture);
}
let sheetTexture: Texture | null | undefined;

/** An unread cover's picture is painted this much brighter than it is on the sheet; a read one as it is, so it stays grey and its star gold. */
const UNREAD_PICTURE = new Color(1.4, 1.4, 1.4);
const READ_PICTURE = new Color(1, 1, 1);
/** The share of its own colour a book makes for itself, read or not, so it shows away from the lamps too. */
export const BOOK_REST_GLOW = 0.4;

/** A read book's boards: its own colour gone to paper grey, still a little lighter or darker than the next. */
export function readBookGrey(cover: number): Color {
  const colour = new Color(cover);
  const { r, g, b } = colour;
  const grey = 0.2126 * r + 0.7152 * g + 0.0722 * b;
  return colour.setScalar(0.34 + 0.36 * grey);
}

/** One readable book, drawn. */
export interface DisplayBook {
  /** The book and its stand: origin on the shelf, at the middle of the edge the book leans on, cover facing +Z. */
  readonly mesh: Mesh<BufferGeometry, MeshToonMaterial>;
  /** Grey with its ribbon, or bright. */
  setRead(read: boolean): void;
  /** Lights it up by this much more than the others: the owl's pick. */
  setGlow(more: number): void;
}

function partOf(name: string): GlbPart {
  const part = parts.get(name);
  if (!part) throw new Error(`displayBook: displayBook.glb has no '${name}'`);
  return part;
}

/** The book, `cover` its colour and `tile` its place on the sheet. */
export function createDisplayBook(cover: number, tile: number): DisplayBook {
  const lean = new Matrix4().makeRotationX(-DISPLAY_BOOK_LEAN).setPosition(0, 0, Math.sin(DISPLAY_BOOK_LEAN) * DISPLAY_BOOK_HEIGHT);
  const upright = new Matrix4();
  const pieces = [
    { part: partOf('book_front'), place: lean, colour: 'cover' },
    { part: partOf('book_back'), place: lean, colour: 'cover' },
    { part: partOf('book_spine'), place: lean, colour: 'cover' },
    { part: partOf('book_pages'), place: lean, colour: 'pages' },
    { part: partOf('stand_wood'), place: upright, colour: 'stand' },
  ] as const;

  const positions: number[] = [];
  const normals: number[] = [];
  const index: number[] = [];
  /** For each corner: where on the cover's picture it is (0..1), or null where there is no picture. */
  const onCover: (readonly [number, number] | null)[] = [];
  const boards: boolean[] = [];
  const plain: Color[] = [];
  const at = new Vector3();
  for (const { part, place, colour } of pieces) {
    const from = positions.length / 3;
    const position = part.geometry.getAttribute('position');
    const normal = part.geometry.getAttribute('normal');
    const indices = part.geometry.getIndex();
    if (!position || !normal || !indices) throw new Error(`displayBook: '${part.name}' has no normals or no index`);
    for (let i = 0; i < position.count; i += 1) {
      at.fromBufferAttribute(position, i);
      const face = part.name === 'book_front' && normal.getZ(i) > 0.9;
      onCover.push(face ? [at.x / DISPLAY_BOOK_WIDTH + 0.5, at.y / DISPLAY_BOOK_HEIGHT] : null);
      boards.push(colour === 'cover');
      plain.push(new Color(colour === 'pages' ? ART.cream : colour === 'stand' ? PALETTE.woodLight : cover));
      // Sculta packs a moved part about its own origin, and says where that goes.
      at.add(part.position).applyMatrix4(place);
      positions.push(at.x, at.y, at.z);
      at.fromBufferAttribute(normal, i).transformDirection(place);
      normals.push(at.x, at.y, at.z);
    }
    for (let i = 0; i < indices.count; i += 1) index.push(from + indices.getX(i));
  }
  const count = plain.length;
  const geometry = new BufferGeometry();
  geometry.setAttribute('position', new BufferAttribute(new Float32Array(positions), 3));
  geometry.setAttribute('normal', new BufferAttribute(new Float32Array(normals), 3));
  const uv = new BufferAttribute(new Float32Array(count * 2), 2);
  const colours = new BufferAttribute(new Float32Array(count * 3), 3);
  geometry.setAttribute('uv', uv);
  geometry.setAttribute('color', colours);
  geometry.setIndex(index);
  geometry.computeBoundingSphere();

  const column = tile % COVER_COLUMNS;
  const row = Math.floor(tile / COVER_COLUMNS);
  const grey = readBookGrey(cover);
  let shown: boolean | null = null;
  const setRead = (read: boolean): void => {
    if (read === shown) return; // asked every frame she is in the room
    shown = read;
    for (let i = 0; i < count; i += 1) {
      const spot = onCover[i];
      // Every corner with no picture reads the sheet's one white strip, along its foot, and takes its colour from its corner.
      if (!spot) uv.setXY(i, 0.5, WHITE_V);
      else uv.setXY(i, ((read ? 1 : 0) + (column + spot[0]) / COVER_COLUMNS) / 2, WHITE_SHARE + (1 - WHITE_SHARE) * (1 - (row + 1 - spot[1]) / sheetRows));
      const colour = spot ? (read ? READ_PICTURE : UNREAD_PICTURE) : boards[i] && read ? grey : plain[i]!;
      colours.setXYZ(i, colour.r, colour.g, colour.b);
    }
    uv.needsUpdate = true;
    colours.needsUpdate = true;
  };
  setRead(false);

  sheetTexture ??= coverSheet();
  const material = toonMaterial(0xffffff, { vertexColors: true, glow: 1, ...(sheetTexture ? { map: sheetTexture } : {}) });
  const setGlow = (more: number): void => void (material.emissiveIntensity = Math.min(1, BOOK_REST_GLOW + more));
  setGlow(0);
  return { mesh: solid(new Mesh(geometry, material)), setRead, setGlow };
}
