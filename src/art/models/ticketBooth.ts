import { BufferAttribute, type BufferGeometry, Color, Group, Matrix4, Mesh, PlaneGeometry, SRGBColorSpace } from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { iconImage } from '../../core/icons';
import { modelBytes } from '../../core/modelFile';
import { PALETTE } from '../../core/palette';
import { paintedTexture } from '../../core/paintedTexture';
import { paintedSignFont } from '../../core/textures';
import type { TicketBoothLook } from '../../world/ticketBooth/booths';
import {
  RIDE_SIGN_HEIGHT,
  RIDE_SIGN_LIFT,
  RIDE_SIGN_THICKNESS,
  RIDE_SIGN_WIDTH,
  TICKET_BOOTH_DEPTH,
  TICKET_BOOTH_WALL_TOP,
} from '../../world/ticketBooth/dimensions';
import ticketBoothUrl from '../assets/ticketBooth.glb?url';
import { css } from '../style/faces';
import { readGlbParts, type GlbPart } from '../style/glb';
import { disposeTree, solid as castsShadow, toonMaterial } from '../style/materials';
import { ticketBoothColours } from './ticketBoothStyles';

const parts: Map<string, GlbPart> = readGlbParts(modelBytes(ticketBoothUrl));

/** The named parts as one mesh, each in its own colour. */
function piece(name: string, nodes: readonly string[], ride: number): Mesh {
  const colours = ticketBoothColours(ride);
  const shapes = nodes.map((node) => {
    const part = parts.get(node);
    const colour = colours[node];
    if (!part || colour === undefined) throw new Error(`ticketBooth: no part or no colour for '${node}' — run pnpm run sculpt:ticket-booth`);
    const shape: BufferGeometry = (part.geometry.index ? part.geometry.toNonIndexed() : part.geometry.clone()).applyMatrix4(
      new Matrix4().compose(part.position, part.quaternion, part.scale),
    );
    for (const attribute of Object.keys(shape.attributes)) if (attribute !== 'position' && attribute !== 'normal') shape.deleteAttribute(attribute);
    const paint = new Float32Array(shape.getAttribute('position').count * 3);
    const mixed = new Color(colour);
    for (let i = 0; i < paint.length; i += 3) mixed.toArray(paint, i);
    return shape.setAttribute('color', new BufferAttribute(paint, 3));
  });
  const whole = mergeGeometries(shapes);
  if (!whole) throw new Error(`ticketBooth: the parts of its ${name} would not merge`);
  for (const shape of shapes) shape.dispose();
  const mesh = castsShadow(new Mesh(whole, toonMaterial(0xffffff, { vertexColors: true })));
  mesh.name = `ticket-booth-${name}`;
  mesh.receiveShadow = true;
  return mesh;
}

const FACE_PX_PER_METRE = 256;

/** The board's face: the ride's picture and its name, on cream inside a rim of its colour. */
function faceTexture(look: TicketBoothLook): ReturnType<typeof paintedTexture> {
  const texture = paintedTexture(() => {
    const canvas = document.createElement('canvas');
    canvas.width = RIDE_SIGN_WIDTH * FACE_PX_PER_METRE;
    canvas.height = Math.round(RIDE_SIGN_HEIGHT * FACE_PX_PER_METRE);
    const { width, height } = canvas;
    const ctx = canvas.getContext('2d');
    if (!ctx) throw new Error('2D canvas context unavailable');
    const rim = 16;
    ctx.fillStyle = css(look.colour);
    ctx.fillRect(0, 0, width, height);
    ctx.fillStyle = css(PALETTE.buildingWall);
    ctx.beginPath();
    ctx.roundRect(rim, rim, width - 2 * rim, height - 2 * rim, 26);
    ctx.fill();
    let from = 2 * rim;
    if (look.icon) {
      const size = Math.round(height * 0.66);
      // A picture decodes a frame after it is first asked for: painted again then.
      const picture = iconImage(look.icon, 256, () => (texture.needsUpdate = true));
      if (picture) ctx.drawImage(picture, from, (height - size) / 2, size, size);
      from += size + rim / 2;
    }
    // As big as the board holds, and heavy: read from the path, not from beside it.
    const room = width - from - 2 * rim;
    const words = look.name.split(' ');
    const lines = words.length < 2 ? words : [words.slice(0, -1).join(' '), words[words.length - 1] as string];
    const heavy = 0.06;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.lineJoin = 'round';
    ctx.fillStyle = ctx.strokeStyle = css(PALETTE.ink);
    const tallest = (height - 3 * rim) / (lines.length * 0.98);
    ctx.font = paintedSignFont(100);
    const widest = Math.max(...lines.map((line) => ctx.measureText(line).width));
    const px = Math.floor(Math.min(tallest, room / (widest / 100 + heavy)));
    ctx.font = paintedSignFont(px);
    ctx.lineWidth = heavy * px;
    lines.forEach((line, i) => {
      const y = height / 2 + (i - (lines.length - 1) / 2) * 0.98 * px + 4;
      ctx.strokeText(line, from + room / 2, y);
      ctx.fillText(line, from + room / 2, y);
    });
    return canvas;
  });
  texture.colorSpace = SRGBColorSpace;
  texture.anisotropy = 4;
  return texture;
}

/** A ride's name board on its two posts. Origin at the middle of the posts' feet, its face to +Z. */
export function createRideSign(look: TicketBoothLook): { readonly root: Group; readonly board: Mesh } {
  const root = new Group();
  root.name = 'ride-sign';
  const board = piece('sign', ['ticket_booth_sign', 'ticket_booth_sign_posts'], look.colour);
  board.geometry.translate(0, -TICKET_BOOTH_WALL_TOP, SIGN_BACK);
  const face = new Mesh(new PlaneGeometry(RIDE_SIGN_WIDTH - 0.06, RIDE_SIGN_HEIGHT - 0.06), toonMaterial(0xffffff, { map: faceTexture(look), glow: 0.35 }));
  face.name = 'ride-sign-face';
  face.position.set(0, RIDE_SIGN_LIFT + RIDE_SIGN_HEIGHT / 2, RIDE_SIGN_THICKNESS / 2 + 0.012);
  root.add(board, face);
  return { root, board };
}

/** How far behind the front wall the board stands, as the model has it. */
const SIGN_BACK = -(TICKET_BOOTH_DEPTH / 2 - 0.14);

export interface TicketBooth {
  readonly root: Group;
  /** Its drawn parts, each with the solid that fits it. */
  readonly solids: readonly Mesh[];
  readonly height: number;
  dispose(): void;
}

/** One ride's booth, in its colour, with its name over the roof. Origin at the middle of its foot, its window to +Z. */
export function createTicketBooth(look: TicketBoothLook): TicketBooth {
  const root = new Group();
  root.name = 'prop.ticketBooth';
  const body = piece('body', ['ticket_booth_plinth', 'ticket_booth_walls', 'ticket_booth_ledge', 'ticket_booth_panel', 'ticket_booth_roof'], look.colour);
  const awning = piece('awning', ['ticket_booth_awning', 'ticket_booth_awning_cream'], look.colour);
  const sign = createRideSign(look);
  sign.root.position.set(0, TICKET_BOOTH_WALL_TOP, -SIGN_BACK);
  root.add(body, awning, sign.root);
  return {
    root,
    solids: [body, awning, sign.board],
    height: TICKET_BOOTH_WALL_TOP + RIDE_SIGN_LIFT + RIDE_SIGN_HEIGHT,
    dispose: () => disposeTree(root),
  };
}
