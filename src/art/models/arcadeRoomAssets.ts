import { modelBytes } from '../../core/modelFile';
import { Group, Matrix4, Mesh, Quaternion, Vector3, type BufferGeometry, type CanvasTexture } from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { decal, markShared, toonMaterial } from '../style/materials';
import { planarUvCanvasTexture, type GlbPart } from '../style/glb';
import { hexToCss, PALETTE } from '../../core/palette';
import arcadeRoomUrl from '../assets/arcadeRoom.glb?url';
import { ARCADE_CABINET_LIVERIES, ARCADE_CABINET_STYLES, ARCADE_ROOM_STYLES, type ArcadeNodeStyle } from './arcadeStyles';
import { arcadeBaked, arcadeGlbParts, arcadePaint, arcadePlaced, arcadeStyle } from './arcadeParts';
import type { ArcadeCabinetModel } from '../../world/arcade/dimensions';
import { KEEB_KERB_LOOK } from '../../minigames/keebKerb/look';
import { KEEB_KERB_TITLE } from '../../minigames/keebKerb/api';

/**
 * **The arcade's room and cabinets (#791)** — the Artist's `arcadeRoom.glb`
 * (`art/blend/ARCADE_CONTRACT.md`), a lazy chunk: coloured node by node from
 * `arcadeStyles.ts`, baked for draw calls (`arcadeParts.ts`), and the painted
 * faces drawn on canvases through `planarUvCanvasTexture` (flipY on: the
 * kit's UVs pre-invert `v`, the library's and Reptile House's convention).
 *
 * - **The room**: one bake of the floor, its confetti, the two walls the
 *   camera looks towards (north and west), the way out's door frame, the
 *   neon and the spotlight cans. The south and east walls stand between the
 *   camera and her, so they are not drawn; their colliders are
 *   (`world/arcade/room.ts`), and the door frame still marks the way out.
 * - **The generic cabinets**, all six as one bake, their screens as one mesh
 *   and their marquees as another, each sharing a "coming soon" canvas.
 * - **Keeb-Kerb's cabinet**, its own group, so the rainbow highlight can
 *   measure it whole: its bake, the game's attract screen and its title.
 */

/** How a cabinet stands in the room: its slot's id, its model, where, and turned by how much. */
export interface ArcadeCabinetPlacement {
  readonly id: string;
  readonly model: ArcadeCabinetModel;
  readonly x: number;
  readonly z: number;
  /** Radians about +Y, turning the cabinet's +Z (its screen) to face into the room. */
  readonly yaw: number;
}

const ROOM_STYLES: Readonly<Record<string, ArcadeNodeStyle>> = { ...ARCADE_ROOM_STYLES, ...ARCADE_CABINET_STYLES };

let parts: Map<string, GlbPart> | null = null;
function roomParts(): Map<string, GlbPart> {
  parts ??= arcadeGlbParts(modelBytes(arcadeRoomUrl), ROOM_STYLES, 'arcadeRoom.glb');
  return parts;
}

function part(name: string): GlbPart {
  const found = roomParts().get(name);
  if (!found) throw new Error(`arcadeRoomAssets: arcadeRoom.glb has no '${name}'`);
  return found;
}

/** The walls between the camera (which looks in from +X+Z) and her: collided, not drawn. */
const CAMERA_SIDE_WALLS = new Set(['room-wall-s', 'room-wall-e']);

/** The room's shell, baked: floor, confetti, the north and west walls, the way out's frame, neon and lamps. */
export function createArcadeRoomShell(): Group {
  const source = new Group();
  for (const [name, glbPart] of roomParts()) {
    if (!name.startsWith('room-') || CAMERA_SIDE_WALLS.has(name)) continue;
    source.add(arcadePlaced(glbPart, arcadeStyle(ARCADE_ROOM_STYLES, name)));
  }
  return arcadeBaked(source, 'arcade-room-shell');
}

// flat-ok: a cabinet's yaw axis in the room's own frame; the room hangs off roomRoot, room-local metres
const UP = new Vector3(0, 1, 0);
const ONE = new Vector3(1, 1, 1);
function placementOf(cabinet: ArcadeCabinetPlacement): Matrix4 {
  return new Matrix4().compose(new Vector3(cabinet.x, 0, cabinet.z), new Quaternion().setFromAxisAngle(UP, cabinet.yaw), ONE);
}

const PAINTED_ROLES = new Set(['screen', 'marquee']);

/** A cabinet's unpainted parts, cabinet-local, in its slot's livery where it has one. */
function cabinetSource(model: ArcadeCabinetModel, slotId: string): Group {
  const group = new Group();
  const livery = ARCADE_CABINET_LIVERIES[slotId];
  const prefix = `cab-${model}-`;
  for (const [name, glbPart] of roomParts()) {
    if (!name.startsWith(prefix) || PAINTED_ROLES.has(name.slice(prefix.length))) continue;
    const style = arcadeStyle(ARCADE_CABINET_STYLES, name);
    const colour = livery && style.recolour ? livery[style.recolour] : style.colour;
    group.add(arcadePlaced(glbPart, style, arcadePaint(colour, style.glow === true)));
  }
  return group;
}

/** A painted part's geometry where `placement` puts it, its UVs kept. */
function paintedGeometry(name: string, placement: Matrix4): BufferGeometry {
  const glbPart = part(name);
  const own = new Matrix4().compose(glbPart.position, glbPart.quaternion, glbPart.scale);
  return glbPart.geometry.clone().applyMatrix4(new Matrix4().multiplyMatrices(placement, own));
}

function paintedMesh(geometry: BufferGeometry, texture: CanvasTexture, name: string): Mesh {
  // A screen and a sign light themselves, so the canvas reads as painted.
  const mesh = decal(new Mesh(geometry, markShared(toonMaterial(0xffffff, { map: texture, glow: 0.9 }))));
  mesh.name = name;
  return mesh;
}

export interface ArcadeCabinets {
  /** Every cabinet, ready to add to the room. */
  readonly root: Group;
  /** Keeb-Kerb's cabinet, whole — what the rainbow outline is drawn round. */
  readonly keeb: Group;
}

/** The cabinets on their slots: the generic ones in one bake, Keeb-Kerb's on its own. */
export function createArcadeCabinets(placements: readonly ArcadeCabinetPlacement[]): ArcadeCabinets {
  const root = new Group();
  root.name = 'arcade-cabinets';

  const generic = placements.filter((cabinet) => cabinet.model !== 'keeb');
  if (generic.length > 0) {
    const source = new Group();
    for (const cabinet of generic) {
      const placed = cabinetSource(cabinet.model, cabinet.id);
      placed.applyMatrix4(placementOf(cabinet));
      source.add(placed);
    }
    root.add(arcadeBaked(source, 'arcade-cabinets-generic'));
    const merged = (role: 'screen' | 'marquee'): BufferGeometry => {
      const geometry = mergeGeometries(
        generic.map((cabinet) => paintedGeometry(`cab-${cabinet.model}-${role}`, placementOf(cabinet))),
        false,
      );
      if (!geometry) throw new Error(`arcadeRoomAssets: the generic cabinets' ${role}s would not merge`);
      return geometry;
    };
    root.add(paintedMesh(merged('screen'), once(soonScreenTexture), 'arcade-cabinets-generic-screens'));
    root.add(paintedMesh(merged('marquee'), once(soonMarqueeTexture), 'arcade-cabinets-generic-marquees'));
  }

  const keebAt = placements.find((cabinet) => cabinet.model === 'keeb');
  if (!keebAt) throw new Error('arcadeRoomAssets: no slot holds the Keeb-Kerb cabinet');
  const keeb = new Group();
  keeb.name = `arcade-cabinet-${keebAt.id}`;
  keeb.add(arcadeBaked(cabinetSource('keeb', keebAt.id), 'arcade-cabinet-keeb'));
  const here = new Matrix4();
  keeb.add(paintedMesh(paintedGeometry('cab-keeb-screen', here), once(keebScreenTexture), 'cab-keeb-screen'));
  keeb.add(paintedMesh(paintedGeometry('cab-keeb-marquee', here), once(keebMarqueeTexture), 'cab-keeb-marquee'));
  keeb.position.set(keebAt.x, 0, keebAt.z);
  keeb.rotation.y = keebAt.yaw;
  root.add(keeb);

  return { root, keeb };
}

// ---------------------------------------------------------------------------
// The painted faces. Each canvas keeps a plain ink border round its edge: the
// kit parks every face but the front at UV (0.02, 0.02), which lands in it,
// so a screen's sides read as its bezel.
// ---------------------------------------------------------------------------

const INK = hexToCss(PALETTE.ink);
/** The park's display face for a painted sign (`style.css`'s round fat one first). */
const FACE = '900 %PX%px "Baloo 2", "Arial Rounded MT Bold", "Nunito", "Arial Black", sans-serif';

export function canvasOf(width: number, height: number, fill: number): { canvas: HTMLCanvasElement; ctx: CanvasRenderingContext2D } {
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('arcadeRoomAssets: no 2D canvas');
  ctx.fillStyle = INK;
  ctx.fillRect(0, 0, width, height);
  const border = Math.round(Math.min(width, height) * 0.06);
  ctx.fillStyle = hexToCss(fill);
  ctx.fillRect(border, border, width - 2 * border, height - 2 * border);
  return { canvas, ctx };
}

/** Text fitted to `maxWidth`, inked round its edge so it reads over anything. */
export function words(ctx: CanvasRenderingContext2D, text: string, x: number, y: number, px: number, maxWidth: number, colour: number): void {
  let size = Math.round(px);
  ctx.font = FACE.replace('%PX%', String(size));
  while (ctx.measureText(text).width > maxWidth && size > 8) {
    size -= 1;
    ctx.font = FACE.replace('%PX%', String(size));
  }
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.lineJoin = 'round';
  ctx.lineWidth = Math.max(2, size * 0.16);
  ctx.strokeStyle = INK;
  ctx.strokeText(text, x, y);
  ctx.fillStyle = hexToCss(colour);
  ctx.fillText(text, x, y);
}

export function star(ctx: CanvasRenderingContext2D, cx: number, cy: number, r: number, colour: number): void {
  ctx.beginPath();
  for (let i = 0; i < 10; i += 1) {
    const angle = -Math.PI / 2 + (i * Math.PI) / 5;
    const radius = i % 2 === 0 ? r : r * 0.48;
    const px = cx + Math.cos(angle) * radius;
    const py = cy + Math.sin(angle) * radius;
    if (i === 0) ctx.moveTo(px, py);
    else ctx.lineTo(px, py);
  }
  ctx.closePath();
  ctx.fillStyle = hexToCss(colour);
  ctx.fill();
  ctx.lineWidth = Math.max(2, r * 0.12);
  ctx.strokeStyle = INK;
  ctx.stroke();
}

function ellipse(ctx: CanvasRenderingContext2D, cx: number, cy: number, rx: number, ry: number, colour: number, outline = 0, rotation = 0): void {
  ctx.beginPath();
  ctx.ellipse(cx, cy, rx, ry, rotation, 0, Math.PI * 2);
  ctx.fillStyle = hexToCss(colour);
  ctx.fill();
  if (outline > 0) {
    ctx.lineWidth = outline;
    ctx.strokeStyle = INK;
    ctx.stroke();
  }
}

/**
 * Keeb-Kerb, as the attract screen shows it: the round ball in its checks, its
 * long pink ears, its sprout, the cream face with button eyes, and the mint
 * boots — every colour and proportion from `KEEB_KERB_LOOK`, the one owner of
 * what Keeb-Kerb looks like.
 *
 * The checks are the same checks the 3D ball carries, seen from the front:
 * `checksAround` round the middle and half that from pole to pole, so four
 * columns of the front half show, split down the middle, and each check is
 * drawn as its own curved patch of the ball (longitude and latitude projected
 * flat) rather than a flat grid laid over a circle.
 */
function drawKeebKerb(ctx: CanvasRenderingContext2D, cx: number, feetY: number, width: number): void {
  const look = KEEB_KERB_LOOK;
  const shape = look.shape;
  const halfW = width / 2;
  const height = width * shape.bodyHeight;
  const halfH = height / 2;
  const line = Math.max(2, width * 0.035);
  const bootH = width * shape.bootHeight;
  const bottomY = feetY - bootH * 0.55;
  const cy = bottomY - halfH;
  const topY = bottomY - height;
  // The ears hang behind the ball, from the top of the head down past the middle.
  const earLen = width * shape.earLength;
  const earW = width * shape.earWidth;
  for (const side of [-1, 1]) {
    const ex = cx + side * halfW * 0.98;
    const ey = topY + height * 0.14 + earLen * 0.42;
    ellipse(ctx, ex, ey, earW / 2, earLen / 2, look.bodyShade, line, side * -0.3);
    ellipse(ctx, ex, ey, earW * 0.2, earLen * 0.34, look.earInner, 0, side * -0.3);
  }
  // The sprout on top.
  const sproutH = width * shape.sproutHeight;
  ctx.lineWidth = line;
  ctx.strokeStyle = hexToCss(look.sproutStem);
  ctx.beginPath();
  ctx.moveTo(cx, topY + line);
  ctx.lineTo(cx, topY - sproutH);
  ctx.stroke();
  const leaf = width * shape.sproutLeaf;
  ellipse(ctx, cx - leaf * 0.5, topY - sproutH, leaf * 0.55, leaf * 0.28, look.sproutLeaf, line * 0.6, -0.4);
  ellipse(ctx, cx + leaf * 0.5, topY - sproutH, leaf * 0.55, leaf * 0.28, look.sproutLeaf, line * 0.6, 0.4);
  // The ball, check by check: column i spans longitude −90° + i·(360°/around)
  // from the viewer's left, row j latitude −90° + j·(180°/rows) from the bottom,
  // and the colour is the 3D ball's own parity, (i + j) % 2 → checkA on even.
  const around = shape.checksAround;
  const rows = around / 2;
  const columns = around / 2;
  const project = (lon: number, lat: number): [number, number] => [
    cx + halfW * Math.sin(lon) * Math.cos(lat),
    cy - halfH * Math.sin(lat),
  ];
  const steps = 8;
  for (let i = 0; i < columns; i += 1) {
    for (let j = 0; j < rows; j += 1) {
      const lon0 = -Math.PI / 2 + (i * Math.PI) / columns;
      const lon1 = lon0 + Math.PI / columns;
      const lat0 = -Math.PI / 2 + (j * Math.PI) / rows;
      const lat1 = lat0 + Math.PI / rows;
      ctx.beginPath();
      for (let k = 0; k <= steps; k += 1) ctx.lineTo(...project(lon0 + ((lon1 - lon0) * k) / steps, lat0));
      for (let k = 0; k <= steps; k += 1) ctx.lineTo(...project(lon1, lat0 + ((lat1 - lat0) * k) / steps));
      for (let k = steps; k >= 0; k -= 1) ctx.lineTo(...project(lon0 + ((lon1 - lon0) * k) / steps, lat1));
      for (let k = steps; k >= 0; k -= 1) ctx.lineTo(...project(lon0, lat0 + ((lat1 - lat0) * k) / steps));
      ctx.closePath();
      const colour = hexToCss((i + j) % 2 === 0 ? look.checkA : look.checkB);
      ctx.fillStyle = colour;
      ctx.strokeStyle = colour;
      ctx.lineWidth = 1;
      ctx.fill();
      ctx.stroke();
    }
  }
  ctx.beginPath();
  ctx.ellipse(cx, cy, halfW, halfH, 0, 0, Math.PI * 2);
  ctx.lineWidth = line;
  ctx.strokeStyle = INK;
  ctx.stroke();
  // The boots, mint with cream cuffs, peeping out under the ball.
  const bootL = width * shape.bootLength;
  const bootW = width * shape.bootWidth;
  for (const side of [-1, 1]) {
    const bx = cx + side * width * 0.22;
    ellipse(ctx, bx, feetY - bootH / 2, Math.max(bootW, bootL * 0.8) / 2, bootH / 2, look.boot, line * 0.8);
    ellipse(ctx, bx, feetY - bootH * 0.95, bootW * 0.42, bootH * 0.22, look.bootCuff, line * 0.5);
  }
  // The cream face patch, and the face on it.
  const faceY = bottomY - height * shape.faceY;
  ellipse(ctx, cx, faceY, (width * shape.faceWidth) / 2, (width * shape.faceHeight) / 2, look.face, line * 0.6);
  const eyeY = faceY - width * 0.04;
  const eyeH = width * shape.eyeHeight;
  const eyeW = width * shape.eyeWidth;
  for (const side of [-1, 1]) {
    const ex = cx + side * width * shape.eyeApart;
    ellipse(ctx, ex, eyeY, eyeW / 2, eyeH / 2, look.eye);
    ellipse(ctx, ex - eyeW * 0.15, eyeY - eyeH * 0.18, eyeW * 0.17, eyeW * 0.17, look.eyeShine);
    ellipse(ctx, cx + side * width * 0.23, faceY + width * 0.08, eyeW * 0.45, eyeW * 0.27, look.cheek);
  }
  ctx.beginPath();
  ctx.arc(cx, faceY + width * 0.05, eyeW * 0.45, 0.15 * Math.PI, 0.85 * Math.PI);
  ctx.lineWidth = line * 0.8;
  ctx.strokeStyle = hexToCss(look.mouth);
  ctx.stroke();
}

/** Keeb-Kerb's attract screen: the hero on a hill under a sky, and a cheerful call to play. */
function keebScreenTexture(): CanvasTexture {
  const width = 512;
  const height = 380;
  const { canvas, ctx } = canvasOf(width, height, PALETTE.markerSky);
  const border = Math.round(height * 0.06);
  ctx.save();
  ctx.beginPath();
  ctx.rect(border, border, width - 2 * border, height - 2 * border);
  ctx.clip();
  // Two rounded hills, flat colour — the game's own ground.
  ellipse(ctx, width * 0.25, height * 1.02, width * 0.42, height * 0.3, PALETTE.grassDark);
  ellipse(ctx, width * 0.72, height * 1.05, width * 0.5, height * 0.34, PALETTE.grassLight);
  star(ctx, width * 0.14, height * 0.3, height * 0.07, PALETTE.flowerYellow);
  star(ctx, width * 0.86, height * 0.26, height * 0.055, PALETTE.flowerYellow);
  drawKeebKerb(ctx, width * 0.5, height * 0.8, height * 0.3);
  ctx.restore();
  words(ctx, 'PRESS PLAY!', width / 2, height * 0.17, height * 0.13, width * 0.7, PALETTE.markerLemon);
  return finish(canvas);
}

/** Keeb-Kerb's marquee: the game's title, its own words. */
function keebMarqueeTexture(): CanvasTexture {
  const width = 640;
  const height = 172;
  const { canvas, ctx } = canvasOf(width, height, PALETTE.markerPink);
  const split = KEEB_KERB_TITLE.lastIndexOf(' ');
  const lead = split > 0 ? KEEB_KERB_TITLE.slice(0, split) : '';
  const name = split > 0 ? KEEB_KERB_TITLE.slice(split + 1) : KEEB_KERB_TITLE;
  if (lead) words(ctx, lead, width / 2, height * 0.3, height * 0.2, width * 0.8, PALETTE.signBoard);
  words(ctx, name, width / 2, lead ? height * 0.64 : height / 2, height * 0.42, width * 0.82, PALETTE.markerLemon);
  return finish(canvas);
}

/** The generic cabinets' screen: a big friendly star, and "Soon!". */
function soonScreenTexture(): CanvasTexture {
  const width = 512;
  const height = 380;
  const { canvas, ctx } = canvasOf(width, height, PALETTE.markerLilac);
  star(ctx, width / 2, height * 0.42, height * 0.24, PALETTE.flowerYellow);
  words(ctx, 'Soon!', width / 2, height * 0.8, height * 0.16, width * 0.6, PALETTE.signBoard);
  return finish(canvas);
}

/** The generic cabinets' marquee: "Coming soon!". */
function soonMarqueeTexture(): CanvasTexture {
  const width = 640;
  const height = 172;
  const { canvas, ctx } = canvasOf(width, height, PALETTE.markerMint);
  words(ctx, 'Coming soon!', width / 2, height / 2, height * 0.42, width * 0.8, PALETTE.signBoard);
  return finish(canvas);
}

/** Each face painted once, however often the room is furnished. */
const painted = new Map<() => CanvasTexture, CanvasTexture>();
function once(paint: () => CanvasTexture): CanvasTexture {
  let texture = painted.get(paint);
  if (!texture) {
    texture = paint();
    painted.set(paint, texture);
  }
  return texture;
}

export function finish(canvas: HTMLCanvasElement): CanvasTexture {
  const texture = planarUvCanvasTexture(canvas);
  texture.anisotropy = 8;
  return markShared(texture);
}
