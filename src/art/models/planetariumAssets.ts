import { BufferAttribute, Color, Group, Matrix4, Mesh, PlaneGeometry, type BufferGeometry } from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { PALETTE } from '../../core/palette';
import { paintedTexture } from '../../core/paintedTexture';
import { paintedSignFont } from '../../core/textures';
import { PLANETARIUM_EXTERIOR_GLB } from '../../world/planetarium/exteriorModel';
import { PLANETARIUM_PORCH_FRONT_Z, PLANETARIUM_PORCH_HEIGHT } from '../../world/planetarium/dimensions';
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

const SIGN_WIDTH = 5.1;
const SIGN_HEIGHT = 0.72;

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
  for (const [name, colour] of Object.entries(PLANETARIUM_COLOURS) as [PlanetariumNode, number][]) {
    const part = parts.get(name);
    if (!part) throw new Error(`planetarium: the model has no part named '${name}'. Re-run pnpm run sculpt:planetarium.`);
    const geometry = part.geometry.clone().applyMatrix4(new Matrix4().compose(part.position, part.quaternion, part.scale));
    (GLOWING.has(name) ? glowing : still).push(painted(geometry, colour));
  }
  const root = new Group();
  root.name = 'planetarium-exterior';
  const body = new Mesh(merged(still), toonMaterial(0xffffff, { vertexColors: true }));
  body.name = 'planetarium-body';
  body.castShadow = true;
  body.receiveShadow = true;
  const lights = new Mesh(merged(glowing), toonMaterial(0xffffff, { vertexColors: true, glow: GLOW }));
  lights.name = 'planetarium-lights';
  const sign = new Mesh(new PlaneGeometry(SIGN_WIDTH, SIGN_HEIGHT), toonMaterial(0xffffff, { map: signTexture(), glow: 0.5 }));
  sign.name = 'planetarium-sign';
  sign.position.set(0, PLANETARIUM_PORCH_HEIGHT + 0.18, PLANETARIUM_PORCH_FRONT_Z + 0.17);
  root.add(body, lights, sign);
  return { root, body };
}
