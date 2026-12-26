import {
  BoxGeometry,
  CanvasTexture,
  CylinderGeometry,
  Group,
  type Material,
  Mesh,
  MeshBasicMaterial,
  SRGBColorSpace,
} from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { PALETTE } from '../../core/palette';
import { ART } from '../style/artPalette';
import { addOutline, disposeTree, toonMaterial } from '../style/materials';
import { notToon } from '../style/notToon';

/**
 * **The hotel telly's remote, in her hand** — Jim, 20 Dec 2026: *"the
 * interface to change channels should be a 3d remote control held in the
 * actual player's hand, with three buttons on it, rendered into the world."*
 *
 * **A real remote's shape**, so a child knows it for one — Jim, 21 Dec 2026,
 * on the first one (sky blue, held across, buttons in a row): *"children
 * won't recognise that as a tv remote - make it black pls, and in portrait
 * mode"*. So: a black stick, long and narrow, held by its bottom end and
 * pointed at the telly. The round red button that turns the telly off is at
 * the top, where a remote's is; under it, one above another, three big square
 * buttons, one per channel, each with its show's picture on its top — an
 * axolotl, the ferris wheel, Keeb-Kerb's face — in channel order, 1 at the
 * top. Below them, the bare end her fist closes round.
 *
 * Each picture is painted into its button's own texture, on the top face's
 * own UVs (the box's +Y face group), so it is part of the button and moves
 * with it when it is pressed — never a floating patch positioned to track a
 * surface (CLAUDE.md: a face on a thing goes in its own UV texture).
 *
 * Every button has a **hit box** much bigger than itself — its whole band
 * across the remote, half-way to its neighbours, and well past the remote's
 * sides — for small fingers on a phone: `SuiteTv` raycasts a tap against
 * those, never against the button.
 *
 * Its own frame: +X across it, to her right; +Y out of the button face; −Z
 * along it to its top, the end pointed at the telly; +Z to its bottom, in her
 * hand. Metres.
 */

export type TvRemoteButtonId = 'axolotls' | 'parkTour' | 'keebKerb' | 'off';

export interface TvRemoteButton {
  readonly id: TvRemoteButtonId;
  /** The button itself: what dips when pressed, and what the rainbow outlines. */
  readonly mesh: Mesh;
  /** Its generous tap target: invisible, raycast only. */
  readonly hit: Mesh;
  /** Its height at rest, in the remote's frame. */
  readonly restY: number;
}

export interface TvRemoteHandle {
  readonly root: Group;
  readonly buttons: readonly TvRemoteButton[];
  dispose(): void;
}

/** A picture button's square top, and how proud of the body it stands. */
const KEY = 0.072;
export const TV_REMOTE_KEY_PROUD = 0.016;
const KEY_HEIGHT = 0.03;
const POWER_RADIUS = 0.026;
/** Between buttons, from the top end, and either side of the buttons. */
const GAP = 0.014;
const TOP_END = 0.022;
const SIDE = 0.016;
/** The bare bottom end, below the last button, that her fist holds. */
const GRIP = 0.075;
/** The body: narrow across, long, thin. */
export const TV_REMOTE_WIDTH = KEY + SIDE * 2;
export const TV_REMOTE_LENGTH = TOP_END + POWER_RADIUS * 2 + GAP + KEY * 3 + GAP * 2 + GAP + GRIP;
export const TV_REMOTE_THICK = 0.05;
/** The middle of the bottom end she holds, along it (+Z, from its middle). */
export const TV_REMOTE_GRIP_Z = TV_REMOTE_LENGTH / 2 - GRIP / 2;
/** How far a press pushes a button in. */
export const TV_REMOTE_PRESS_DEPTH = 0.012;
/** The hit boxes reach this far past the remote's sides and its top end. */
const HIT_REACH = 0.07;
/** And the bottom button's this far below it, into the end she holds. */
const HIT_BELOW = 0.035;

/** One button's slot along the remote, top first: its id, picture and colour, square or round. */
interface Slot {
  readonly id: TvRemoteButtonId;
  readonly colour: number;
  readonly round: boolean;
  readonly picture: (c: CanvasRenderingContext2D, size: number) => void;
}

const SLOTS: readonly Slot[] = [
  { id: 'off', colour: PALETTE.flowerRed, round: true, picture: drawPower },
  { id: 'axolotls', colour: PALETTE.stonePink, round: false, picture: drawAxolotl },
  { id: 'parkTour', colour: PALETTE.markerMint, round: false, picture: drawFerrisWheel },
  { id: 'keebKerb', colour: PALETTE.markerLilac, round: false, picture: drawKeebKerb },
];

export function createTvRemote(): TvRemoteHandle {
  const root = new Group();
  root.name = 'tv-remote';
  const textures: CanvasTexture[] = [];
  const hitMaterial = notToon('unseen', new MeshBasicMaterial({ visible: false }));

  const body = new Mesh(new RoundedBoxGeometry(TV_REMOTE_WIDTH, TV_REMOTE_THICK, TV_REMOTE_LENGTH, 4, 0.022), toonMaterial(PALETTE.remoteBlack));
  body.position.y = -TV_REMOTE_THICK / 2;
  addOutline(body, 0.007);
  root.add(body);

  const lengths = SLOTS.map((slot) => (slot.round ? POWER_RADIUS * 2 : KEY));
  let z = -TV_REMOTE_LENGTH / 2 + TOP_END;
  const buttons: TvRemoteButton[] = SLOTS.map((slot, i) => {
    const length = lengths[i] ?? KEY;
    const centre = z + length / 2;
    z += length + GAP;
    // A cylinder's cap runs its picture's up along +X, a box's top along −Z (to the remote's top): turned to suit.
    const texture = pictureTexture(slot.picture, slot.colour, slot.round ? -Math.PI / 2 : 0);
    textures.push(texture);
    const side = toonMaterial(slot.colour);
    const top = toonMaterial(0xffffff, { map: texture });
    let mesh: Mesh;
    if (slot.round) {
      // A cylinder's groups: its side, then its top cap, then its bottom.
      mesh = new Mesh(new CylinderGeometry(POWER_RADIUS, POWER_RADIUS, KEY_HEIGHT, 28), [side, top, side]);
    } else {
      // A box's groups run +X, −X, +Y, −Y, +Z, −Z: the picture goes on +Y, its top.
      const faces: Material[] = [side, side, top, side, side, side];
      mesh = new Mesh(new RoundedBoxGeometry(KEY, KEY_HEIGHT, KEY, 3, 0.012), faces);
    }
    const restY = TV_REMOTE_KEY_PROUD - KEY_HEIGHT / 2;
    mesh.position.set(0, restY, centre);
    mesh.name = `tv-remote-${slot.id}`;
    addOutline(mesh, 0.005);
    root.add(mesh);

    // Its band along the remote, half-way to its neighbours; past the top end
    // for the top one, a little into the grip for the bottom one; and on past
    // the remote's sides.
    const top0 = i === 0 ? -TV_REMOTE_LENGTH / 2 - HIT_REACH : centre - length / 2 - GAP / 2;
    const bottom = i === SLOTS.length - 1 ? centre + length / 2 + HIT_BELOW : centre + length / 2 + GAP / 2;
    const hit = new Mesh(new BoxGeometry(TV_REMOTE_WIDTH + HIT_REACH * 2, TV_REMOTE_THICK + HIT_REACH * 2, bottom - top0), hitMaterial);
    hit.position.set(0, 0, (top0 + bottom) / 2);
    hit.name = `tv-remote-hit-${slot.id}`;
    root.add(hit);
    return { id: slot.id, mesh, hit, restY };
  });

  return {
    root,
    buttons,
    dispose(): void {
      disposeTree(root);
      for (const texture of textures) texture.dispose();
      hitMaterial.dispose();
    },
  };
}

function hexCss(hex: number): string {
  return `#${hex.toString(16).padStart(6, '0')}`;
}

/** A button's top: its colour, and its picture drawn on it, turned by `turn` (radians, clockwise) on the canvas. */
function pictureTexture(draw: (c: CanvasRenderingContext2D, size: number) => void, colour: number, turn: number): CanvasTexture {
  const size = 256;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const c = canvas.getContext('2d');
  if (c) {
    c.fillStyle = hexCss(colour);
    c.fillRect(0, 0, size, size);
    c.lineJoin = 'round';
    c.lineCap = 'round';
    c.translate(size / 2, size / 2);
    c.rotate(turn);
    c.translate(-size / 2, -size / 2);
    draw(c, size);
  }
  const texture = new CanvasTexture(canvas);
  texture.colorSpace = SRGBColorSpace;
  texture.anisotropy = 4;
  return texture;
}

/** A pink axolotl's head, face on: frilly gills either side, two dot eyes, a smile. */
function drawAxolotl(c: CanvasRenderingContext2D, size: number): void {
  const s = size / 256;
  const ink = hexCss(ART.ink);
  // Three frills a side, fanned out, with round tips.
  for (const side of [-1, 1]) {
    for (let i = 0; i < 3; i += 1) {
      const angle = (-0.55 + i * 0.5) * side + (side < 0 ? Math.PI : 0);
      const fromX = 128 + side * 62;
      const fromY = 120;
      const toX = fromX + Math.cos(angle) * 52;
      const toY = fromY + Math.sin(angle) * 52;
      c.strokeStyle = hexCss(PALETTE.markerPink);
      c.lineWidth = 16 * s;
      c.beginPath();
      c.moveTo(fromX * s, fromY * s);
      c.lineTo(toX * s, toY * s);
      c.stroke();
      c.fillStyle = hexCss(PALETTE.markerPink);
      c.beginPath();
      c.arc(toX * s, toY * s, 13 * s, 0, Math.PI * 2);
      c.fill();
    }
  }
  // The head.
  c.fillStyle = hexCss(PALETTE.blossomPink);
  c.strokeStyle = ink;
  c.lineWidth = 7 * s;
  c.beginPath();
  c.ellipse(128 * s, 136 * s, 78 * s, 62 * s, 0, 0, Math.PI * 2);
  c.fill();
  c.stroke();
  // Eyes, wide apart, and a long happy smile.
  c.fillStyle = ink;
  for (const side of [-1, 1]) {
    c.beginPath();
    c.arc((128 + side * 38) * s, 122 * s, 11 * s, 0, Math.PI * 2);
    c.fill();
  }
  c.lineWidth = 6 * s;
  c.beginPath();
  c.arc(128 * s, 140 * s, 30 * s, 0.25 * Math.PI, 0.75 * Math.PI);
  c.stroke();
}

/** The ferris wheel: a rim, its spokes, coloured cars, on its legs against the sky. */
function drawFerrisWheel(c: CanvasRenderingContext2D, size: number): void {
  const s = size / 256;
  const ink = hexCss(ART.ink);
  c.fillStyle = hexCss(PALETTE.skyDayBottom);
  c.fillRect(14 * s, 14 * s, 228 * s, 170 * s);
  c.fillStyle = hexCss(PALETTE.leafMid);
  c.fillRect(14 * s, 184 * s, 228 * s, 58 * s);
  const cx = 128 * s;
  const cy = 112 * s;
  const r = 76 * s;
  c.strokeStyle = ink;
  c.lineWidth = 8 * s;
  // Legs.
  c.beginPath();
  c.moveTo(cx, cy);
  c.lineTo(cx - 50 * s, 214 * s);
  c.moveTo(cx, cy);
  c.lineTo(cx + 50 * s, 214 * s);
  c.stroke();
  // Spokes and rim.
  c.lineWidth = 5 * s;
  for (let i = 0; i < 8; i += 1) {
    const a = (i / 8) * Math.PI * 2;
    c.beginPath();
    c.moveTo(cx, cy);
    c.lineTo(cx + Math.cos(a) * r, cy + Math.sin(a) * r);
    c.stroke();
  }
  c.lineWidth = 9 * s;
  c.beginPath();
  c.arc(cx, cy, r, 0, Math.PI * 2);
  c.stroke();
  // Cars.
  const cars = [PALETTE.markerPink, PALETTE.markerLemon, PALETTE.markerSky, PALETTE.markerMint, PALETTE.markerLilac, PALETTE.flowerRed];
  cars.forEach((colour, i) => {
    const a = (i / cars.length) * Math.PI * 2 + 0.3;
    c.fillStyle = hexCss(colour);
    c.lineWidth = 4 * s;
    c.beginPath();
    c.arc(cx + Math.cos(a) * r, cy + Math.sin(a) * r + 10 * s, 15 * s, 0, Math.PI * 2);
    c.fill();
    c.stroke();
  });
  c.fillStyle = ink;
  c.beginPath();
  c.arc(cx, cy, 10 * s, 0, Math.PI * 2);
  c.fill();
}

/** Keeb-Kerb's face: his round chequered head, cream face, big shiny eyes, his sprout and his ears. */
function drawKeebKerb(c: CanvasRenderingContext2D, size: number): void {
  const s = size / 256;
  const ink = hexCss(ART.ink);
  const cx = 128 * s;
  const cy = 140 * s;
  const r = 80 * s;
  // Ears, floppy, out to the sides.
  c.fillStyle = hexCss(PALETTE.keebCandyPink);
  c.strokeStyle = ink;
  c.lineWidth = 6 * s;
  for (const side of [-1, 1]) {
    c.beginPath();
    c.ellipse(cx + side * 82 * s, cy - 18 * s, 30 * s, 46 * s, side * 0.7, 0, Math.PI * 2);
    c.fill();
    c.stroke();
  }
  // The sprout.
  c.strokeStyle = hexCss(PALETTE.keebLeafDeep);
  c.lineWidth = 8 * s;
  c.beginPath();
  c.moveTo(cx, cy - r + 6 * s);
  c.lineTo(cx, cy - r - 22 * s);
  c.stroke();
  c.fillStyle = hexCss(PALETTE.keebLeaf);
  for (const side of [-1, 1]) {
    c.beginPath();
    c.ellipse(cx + side * 18 * s, cy - r - 26 * s, 18 * s, 9 * s, side * -0.4, 0, Math.PI * 2);
    c.fill();
  }
  // The head, chequered pink and yellow.
  c.save();
  c.beginPath();
  c.arc(cx, cy, r, 0, Math.PI * 2);
  c.clip();
  const square = 32 * s;
  for (let i = -3; i < 4; i += 1) {
    for (let j = -3; j < 4; j += 1) {
      c.fillStyle = hexCss((i + j) % 2 === 0 ? PALETTE.keebCandyPink : PALETTE.markerLemon);
      c.fillRect(cx + i * square - square / 2, cy + j * square - square / 2, square, square);
    }
  }
  c.restore();
  c.strokeStyle = ink;
  c.lineWidth = 7 * s;
  c.beginPath();
  c.arc(cx, cy, r, 0, Math.PI * 2);
  c.stroke();
  // His face.
  c.fillStyle = hexCss(PALETTE.blossomWhite);
  c.beginPath();
  c.ellipse(cx, cy + 22 * s, 52 * s, 40 * s, 0, 0, Math.PI * 2);
  c.fill();
  c.fillStyle = ink;
  for (const side of [-1, 1]) {
    c.beginPath();
    c.ellipse(cx + side * 22 * s, cy + 14 * s, 11 * s, 14 * s, 0, 0, Math.PI * 2);
    c.fill();
  }
  c.fillStyle = '#ffffff';
  for (const side of [-1, 1]) {
    c.beginPath();
    c.arc(cx + side * 22 * s - 4 * s, cy + 9 * s, 4.5 * s, 0, Math.PI * 2);
    c.fill();
  }
  c.fillStyle = hexCss(PALETTE.markerPink);
  for (const side of [-1, 1]) {
    c.beginPath();
    c.ellipse(cx + side * 40 * s, cy + 34 * s, 9 * s, 6 * s, 0, 0, Math.PI * 2);
    c.fill();
  }
  c.strokeStyle = ink;
  c.lineWidth = 5 * s;
  c.beginPath();
  c.arc(cx, cy + 30 * s, 10 * s, 0.15 * Math.PI, 0.85 * Math.PI);
  c.stroke();
}

/** The telly-off symbol, white on red: an open ring with a stroke down into it. */
function drawPower(c: CanvasRenderingContext2D, size: number): void {
  const s = size / 256;
  c.strokeStyle = hexCss(PALETTE.blossomWhite);
  c.lineWidth = 26 * s;
  c.beginPath();
  c.arc(128 * s, 136 * s, 64 * s, -Math.PI / 2 + 0.75, -Math.PI / 2 - 0.75 + Math.PI * 2);
  c.stroke();
  c.beginPath();
  c.moveTo(128 * s, 58 * s);
  c.lineTo(128 * s, 132 * s);
  c.stroke();
}
