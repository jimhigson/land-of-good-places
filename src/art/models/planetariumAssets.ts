import { BufferAttribute, BufferGeometry, Color, Group, Matrix4, Mesh } from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { PALETTE } from '../../core/palette';
import { paintedTexture } from '../../core/paintedTexture';
import { paintedSignFont } from '../../core/textures';
import { PLANETARIUM_EXTERIOR_GLB } from '../../world/planetarium/exteriorModel';
import { PLANETARIUM_PORCH_HEIGHT } from '../../world/planetarium/dimensions';
import { readGlbParts } from '../style/glb';
import { GLOW, toonMaterial } from '../style/materials';
import { PLANETARIUM_COLOURS, type PlanetariumNode } from './planetariumStyles';

/** What is lit from inside after dark. */
const GLOWING: ReadonlySet<PlanetariumNode> = new Set<PlanetariumNode>(['ext_glass', 'ext_star', 'ext_moon']);

/** One colour on every corner, and nothing else but the shape. */
function painted(geometry: BufferGeometry, colour: number): BufferGeometry {
  const whole = geometry.index ? geometry.toNonIndexed() : geometry;
  for (const name of Object.keys(whole.attributes)) if (name !== 'position' && name !== 'normal') whole.deleteAttribute(name);
  const paint = new Float32Array(whole.getAttribute('position').count * 3);
  const mixed = new Color(colour);
  for (let i = 0; i < paint.length; i += 3) mixed.toArray(paint, i);
  whole.setAttribute('color', new BufferAttribute(paint, 3));
  return whole;
}

function merged(pieces: BufferGeometry[]): BufferGeometry {
  const whole = mergeGeometries(pieces);
  if (!whole) throw new Error('planetarium: its pieces would not merge');
  for (const piece of pieces) piece.dispose();
  return whole;
}

/** The board over the porch: its front face carries the name, and is that wide and high. */
const SIGN_WIDTH = 5.8;
const SIGN_HEIGHT = 0.88;

/**
 * The board in two: its front face, laid out for the painted name, and the
 * rest of it. One face, painted, and never a second one held in front of it.
 */
function boardFaces(board: BufferGeometry): { readonly front: BufferGeometry; readonly rest: BufferGeometry } {
  const whole = board.index ? board.toNonIndexed() : board;
  const position = whole.getAttribute('position');
  const normal = whole.getAttribute('normal');
  const pick = (front: boolean): BufferGeometry => {
    const at: number[] = [];
    const facing: number[] = [];
    const uv: number[] = [];
    for (let i = 0; i < position.count; i += 1) {
      if (normal.getZ(i) > 0.9 !== front) continue;
      at.push(position.getX(i), position.getY(i), position.getZ(i));
      facing.push(normal.getX(i), normal.getY(i), normal.getZ(i));
      uv.push(position.getX(i) / SIGN_WIDTH + 0.5, (position.getY(i) - PLANETARIUM_PORCH_HEIGHT - 0.18) / SIGN_HEIGHT + 0.5);
    }
    const geometry = new BufferGeometry();
    geometry.setAttribute('position', new BufferAttribute(new Float32Array(at), 3));
    geometry.setAttribute('normal', new BufferAttribute(new Float32Array(facing), 3));
    if (front) geometry.setAttribute('uv', new BufferAttribute(new Float32Array(uv), 2));
    return geometry;
  };
  return { front: pick(true), rest: pick(false) };
}

/** The building's name, painted on the board over its porch. */
function signTexture(): ReturnType<typeof paintedTexture> {
  return paintedTexture(() => {
    const canvas = document.createElement('canvas');
    canvas.width = 1024;
    canvas.height = Math.round((1024 * SIGN_HEIGHT) / SIGN_WIDTH);
    const ctx = canvas.getContext('2d');
    if (!ctx) throw new Error('2D canvas context unavailable');
    ctx.fillStyle = `#${PALETTE.skyNightTop.toString(16).padStart(6, '0')}`;
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    ctx.font = paintedSignFont(118);
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillStyle = '#ffe58a';
    ctx.fillText('Planetarium', canvas.width / 2, canvas.height / 2 + 4, canvas.width - 60);
    return canvas;
  });
}

/**
 * **The planetarium's outside** (`art/sculta/planetarium.sculta`): one painted
 * mesh for everything solid, one for what glows, and its name. Origin on the
 * ground at the plot's middle, +Z out through the door.
 */
export function createPlanetariumExterior(): { readonly root: Group; readonly body: Mesh } {
  const glb = PLANETARIUM_EXTERIOR_GLB.loaded;
  if (!glb) throw new Error("planetarium: its outside has not loaded; main.ts's loadGame() fetches it with the game");
  const parts = readGlbParts(glb.bytes());
  const still: BufferGeometry[] = [];
  const glowing: BufferGeometry[] = [];
  let signFace: BufferGeometry | null = null;
  for (const [name, colour] of Object.entries(PLANETARIUM_COLOURS) as [PlanetariumNode, number][]) {
    const part = parts.get(name);
    if (!part) throw new Error(`planetarium: the model has no part named '${name}'. Re-run pnpm run sculpt:planetarium.`);
    const geometry = part.geometry.clone().applyMatrix4(new Matrix4().compose(part.position, part.quaternion, part.scale));
    if (name === 'ext_board') {
      const { front, rest } = boardFaces(geometry);
      signFace = front;
      still.push(painted(rest, colour));
      continue;
    }
    (GLOWING.has(name) ? glowing : still).push(painted(geometry, colour));
  }
  if (!signFace) throw new Error('planetarium: its board has no front for the name');
  const root = new Group();
  root.name = 'planetarium-exterior';
  const body = new Mesh(merged(still), toonMaterial(0xffffff, { vertexColors: true }));
  body.name = 'planetarium-body';
  body.castShadow = true;
  body.receiveShadow = true;
  const lights = new Mesh(merged(glowing), toonMaterial(0xffffff, { vertexColors: true, glow: GLOW }));
  lights.name = 'planetarium-lights';
  const sign = new Mesh(signFace, toonMaterial(0xffffff, { map: signTexture(), glow: 0.5 }));
  sign.name = 'planetarium-sign';
  root.add(body, lights, sign);
  return { root, body };
}
