import { BoxGeometry, Group, Mesh, PlaneGeometry, SRGBColorSpace, type CanvasTexture } from 'three';
import { PALETTE } from '../../core/palette';
import { paintedTexture } from '../../core/paintedTexture';
import { paintedSignFont } from '../../core/textures';
import { css } from '../style/faces';
import { solid as castsShadow, toonMaterial } from '../style/materials';

/**
 * **A name board: its one owner**, for a ride's (`ticketBooth.ts`) and a mall
 * stall's. The name in heavy ink on cream, inside a rim of its own colour,
 * with a flat picture before it, or one on either side.
 */

export interface NameBoardFace {
  readonly name: string;
  /** The rim. */
  readonly colour: number;
  /** Metres. */
  readonly width: number;
  readonly height: number;
  /** What is painted beside the name, or null for what is not ready: the texture is asked again when it is. */
  readonly left?: (texture: CanvasTexture) => CanvasImageSource | null;
  readonly right?: (texture: CanvasTexture) => CanvasImageSource | null;
  /** How much of the board's height a picture has. */
  readonly pictureHigh: number;
}

const FACE_PX_PER_METRE = 256;
const RIM = 16;
/** Round the letters, as a share of their size: read from the path, not from beside it. */
const HEAVY = 0.06;

export function nameBoardTexture(face: NameBoardFace): CanvasTexture {
  const texture = paintedTexture(() => {
    const canvas = document.createElement('canvas');
    canvas.width = Math.round(face.width * FACE_PX_PER_METRE);
    canvas.height = Math.round(face.height * FACE_PX_PER_METRE);
    const { width, height } = canvas;
    const ctx = canvas.getContext('2d');
    if (!ctx) throw new Error('2D canvas context unavailable');
    ctx.fillStyle = css(face.colour);
    ctx.fillRect(0, 0, width, height);
    ctx.fillStyle = css(PALETTE.buildingWall);
    ctx.beginPath();
    ctx.roundRect(RIM, RIM, width - 2 * RIM, height - 2 * RIM, 26);
    ctx.fill();

    const box = Math.round(height * face.pictureHigh);
    const paint = (picture: CanvasImageSource | null, x: number): void => {
      if (!picture) return;
      const { width: wide, height: high } = picture as { width: number; height: number };
      const scale = box / Math.max(wide, high);
      ctx.drawImage(picture, x + (box - wide * scale) / 2, (height - high * scale) / 2, wide * scale, high * scale);
    };
    let from = 2 * RIM;
    let to = width - 2 * RIM;
    if (face.left) {
      paint(face.left(texture), from);
      from += box + RIM / 2;
    }
    if (face.right) {
      to -= box;
      paint(face.right(texture), to);
      to -= RIM / 2;
    }

    const words = face.name.split(' ');
    const lines = words.length < 2 ? words : [words.slice(0, -1).join(' '), words[words.length - 1] as string];
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.lineJoin = 'round';
    ctx.fillStyle = ctx.strokeStyle = css(PALETTE.ink);
    const tallest = (height - 3 * RIM) / (lines.length * 0.98);
    ctx.font = paintedSignFont(100);
    const widest = Math.max(...lines.map((line) => ctx.measureText(line).width));
    const px = Math.floor(Math.min(tallest, (to - from) / (widest / 100 + HEAVY)));
    ctx.font = paintedSignFont(px);
    ctx.lineWidth = HEAVY * px;
    lines.forEach((line, i) => {
      const y = height / 2 + (i - (lines.length - 1) / 2) * 0.98 * px + 4;
      ctx.strokeText(line, (from + to) / 2, y);
      ctx.fillText(line, (from + to) / 2, y);
    });
    return canvas;
  });
  texture.colorSpace = SRGBColorSpace;
  texture.anisotropy = 4;
  return texture;
}

/** How proud of its board a painted face is: enough not to flicker with it. */
export const FACE_PROUD = 0.012;

/** The painted face itself, to lie on a board. */
export function nameBoardFace(texture: CanvasTexture, width: number, height: number): Mesh {
  const face = new Mesh(new PlaneGeometry(width - 0.06, height - 0.06), toonMaterial(0xffffff, { map: texture, glow: 0.35 }));
  face.name = 'name-board-face';
  return face;
}

/** A board that names what it stands on from the front and from behind. Origin at the middle of its foot, facing +Z. */
export function createNameBoard(look: NameBoardFace, thick: number): { readonly root: Group; readonly board: Mesh; readonly texture: CanvasTexture } {
  const root = new Group();
  root.name = 'name-board';
  const board = castsShadow(new Mesh(new BoxGeometry(look.width, look.height, thick), toonMaterial(look.colour)));
  board.position.y = look.height / 2;
  const texture = nameBoardTexture(look);
  const front = nameBoardFace(texture, look.width, look.height);
  front.position.set(0, look.height / 2, thick / 2 + FACE_PROUD);
  const back = front.clone();
  back.position.z *= -1;
  back.rotation.y = Math.PI;
  root.add(board, front, back);
  return { root, board, texture };
}
