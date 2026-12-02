import { BoxGeometry, CylinderGeometry, Group, Mesh, SphereGeometry, type BufferGeometry, type Material } from 'three';
import { addOutline, decal, markShared, solid, toonMaterial } from '../style/materials';
import { starGeometry } from '../style/shapes';
import { ARCADE_EXTERIOR_STYLES, type ArcadeNodeStyle } from './arcadeStyles';
import {
  ARCADE_BACK_Z,
  ARCADE_DECK_FRONT_Z,
  ARCADE_DECK_HALF_X,
  ARCADE_DECK_UNDERSIDE_Y,
  ARCADE_DOOR_FRAME_HALF,
  ARCADE_DOOR_HALF,
  ARCADE_DOOR_HEIGHT,
  ARCADE_FRONT_Z,
  ARCADE_HALF_X,
  ARCADE_TOP_Y,
} from '../../world/arcade/dimensions';
import { ARCADE_DOOR_LEAVES_Z, ARCADE_FRAME_FRONT_Z } from '../../world/arcade/layout';

/**
 * **The arcade's exterior (#791)** — the giant walk-in arcade cabinet.
 *
 * Until the Artist's `arcade.glb` lands (`art/blend/ARCADE_CONTRACT.md`) this
 * is a **placeholder built from primitives that honours the contract
 * exactly**: the body box less the vestibule, the inner doors at the
 * vestibule's back, the two door-frame posts proud of the facade, the control
 * deck canopy no lower than `ARCADE_DECK_UNDERSIDE_Y`, the screen, the marquee
 * and the star — every figure read from the Artist's `dimensions.ts` and every
 * colour from `arcadeStyles.ts`, node by node, so the swap to the authored
 * mesh changes the shapes and nothing else. The colliders never read this
 * file: they are built from `world/arcade/layout.ts`'s statement of what is
 * solid, which is the contract's.
 *
 * Building-local: origin on the ground at the plot's centre, +Z out through
 * the door. The body is sunk below y 0 for uneven ground, as the contract's is.
 */
export interface ArcadeExterior {
  readonly root: Group;
  /** The marquee's two chaser-bulb sets, animated out of phase. */
  readonly bulbs: readonly [Material, Material];
}

/** How far the body runs below the ground, as the authored one does (`ARCADE_CONTRACT.md`). */
const SINK = 0.3;
/** The top of the screen housing and the marquee's band, building-local y. */
const HOUSING_TOP_Y = 9.2;
const MARQUEE_TOP_Y = 10.4;

/** One material per node style, shared — the kits' own rule. */
const materials = new Map<string, Material>();
function paint(style: ArcadeNodeStyle): Material {
  const key = `${style.colour}:${style.glow === true}`;
  let material = materials.get(key);
  if (!material) {
    material = markShared(toonMaterial(style.colour, style.glow ? { emissive: style.colour, emissiveIntensity: 0.9 } : {}));
    materials.set(key, material);
  }
  return material;
}

function styleOf(node: string): ArcadeNodeStyle {
  const style = ARCADE_EXTERIOR_STYLES[node];
  if (!style) throw new Error(`arcadeAssets: no style for node '${node}' in arcadeStyles.ts`);
  return style;
}

/** A node's part: painted, shadowed and outlined by its row in the style table. */
function part(root: Group, node: string, geometry: BufferGeometry, x: number, y: number, z: number, material?: Material): Mesh {
  const style = styleOf(node);
  const mesh = new Mesh(geometry, material ?? paint(style));
  mesh.name = node;
  mesh.position.set(x, y, z);
  if (style.glow) decal(mesh);
  else solid(mesh);
  if (style.outline !== undefined) addOutline(mesh, style.outline);
  root.add(mesh);
  return mesh;
}

/** A box spanning [x0, x1] × [y0, y1] × [z0, z1], building-local. */
function box(root: Group, node: string, x0: number, x1: number, y0: number, y1: number, z0: number, z1: number, material?: Material): Mesh {
  return part(root, node, new BoxGeometry(x1 - x0, y1 - y0, z1 - z0), (x0 + x1) / 2, (y0 + y1) / 2, (z0 + z1) / 2, material);
}

export function createArcadeExterior(): ArcadeExterior {
  const root = new Group();
  root.name = 'arcade-exterior';
  const hx = ARCADE_HALF_X;
  const dh = ARCADE_DOOR_HALF;
  const back = ARCADE_BACK_Z;
  const front = ARCADE_FRONT_Z;
  const leaves = ARCADE_DOOR_LEAVES_Z;
  const deckY = ARCADE_DECK_UNDERSIDE_Y;

  // The base: the body box less the vestibule, to the deck's underside.
  box(root, 'ext-body', -hx, hx, -SINK, deckY, back, leaves);
  box(root, 'ext-body', -hx, -dh, -SINK, deckY, leaves, front);
  box(root, 'ext-body', dh, hx, -SINK, deckY, leaves, front);
  box(root, 'ext-body', -dh, dh, ARCADE_DOOR_HEIGHT, deckY, leaves, front);
  // The inner doors at the vestibule's back, with their portholes.
  box(root, 'ext-door', -dh, dh, 0, ARCADE_DOOR_HEIGHT, leaves - 0.1, leaves);
  for (const side of [-1, 1] as const) {
    const window = part(root, 'ext-door-windows', new SphereGeometry(0.32, 14, 10), side * dh * 0.5, 2.2, leaves + 0.02);
    window.scale.set(1, 1, 0.15);
  }
  // The chunky door frame, proud of the facade, and its neon.
  for (const side of [-1, 1] as const) {
    box(root, 'ext-door-frame', side > 0 ? dh : -ARCADE_DOOR_FRAME_HALF, side > 0 ? ARCADE_DOOR_FRAME_HALF : -dh, 0, ARCADE_DOOR_HEIGHT + 0.4, front, ARCADE_FRAME_FRONT_Z);
    part(root, 'ext-coin-lamps', new BoxGeometry(0.22, 0.4, 0.04), side * (dh + ARCADE_DOOR_FRAME_HALF) / 2, 1.3, ARCADE_FRAME_FRONT_Z + 0.02);
  }
  box(root, 'ext-door-frame', -ARCADE_DOOR_FRAME_HALF, ARCADE_DOOR_FRAME_HALF, ARCADE_DOOR_HEIGHT, ARCADE_DOOR_HEIGHT + 0.4, front, ARCADE_FRAME_FRONT_Z);
  box(root, 'ext-neon', -ARCADE_DOOR_FRAME_HALF, ARCADE_DOOR_FRAME_HALF, ARCADE_DOOR_HEIGHT + 0.4, ARCADE_DOOR_HEIGHT + 0.52, front, ARCADE_FRAME_FRONT_Z);

  // The control deck: the canopy over the door, its joystick and three buttons.
  box(root, 'ext-deck', -ARCADE_DECK_HALF_X, ARCADE_DECK_HALF_X, deckY, deckY + 0.6, back, ARCADE_DECK_FRONT_Z);
  part(root, 'ext-stick', new CylinderGeometry(0.16, 0.2, 1.4, 10), -3.4, deckY + 1.3, 2.6);
  part(root, 'ext-stick-ball', new SphereGeometry(0.55, 16, 12), -3.4, deckY + 2.1, 2.6);
  const buttons = ['ext-button-a', 'ext-button-b', 'ext-button-c'] as const;
  buttons.forEach((node, index) => {
    part(root, node, new CylinderGeometry(0.5, 0.55, 0.35, 16), 0.6 + index * 1.7, deckY + 0.78, 2.4 - index * 0.25);
  });

  // The screen housing above the deck, its bezel and the glowing screen.
  box(root, 'ext-body', -hx + 0.4, hx - 0.4, deckY + 0.6, HOUSING_TOP_Y, back, front - 1.2);
  box(root, 'ext-bezel', -hx + 0.8, hx - 0.8, deckY + 1.0, HOUSING_TOP_Y - 0.4, front - 1.25, front - 1.15);
  box(root, 'ext-screen', -hx + 1.2, hx - 1.2, deckY + 1.4, HOUSING_TOP_Y - 0.8, front - 1.17, front - 1.1);
  part(root, 'ext-pixels-star', starGeometry(1.1, 0.06), 0, (deckY + HOUSING_TOP_Y) / 2 + 0.3, front - 1.05);

  // The marquee and its two sets of chaser bulbs, alternating along the front.
  box(root, 'ext-body', -hx, hx, HOUSING_TOP_Y, MARQUEE_TOP_Y, back, front - 0.8);
  box(root, 'ext-marquee', -hx + 0.5, hx - 0.5, HOUSING_TOP_Y + 0.2, MARQUEE_TOP_Y - 0.2, front - 0.85, front - 0.78);
  box(root, 'ext-letters', -hx + 1.6, hx - 1.6, HOUSING_TOP_Y + 0.4, MARQUEE_TOP_Y - 0.4, front - 0.78, front - 0.7);
  const bulbGeometry = new SphereGeometry(0.12, 8, 6);
  // The two sets want materials of their own, not the shared paint, so each
  // can be dimmed out of phase with the other for a chase.
  const bulb = (node: string): Material => {
    const colour = styleOf(node).colour;
    return markShared(toonMaterial(colour, { emissive: colour, emissiveIntensity: 0.9 }));
  };
  const ownA = bulb('ext-bulbs-a');
  const bulbsB = bulb('ext-bulbs-b');
  const count = 14;
  for (let i = 0; i < count; i += 1) {
    const x = -hx + 0.3 + ((2 * hx - 0.6) * i) / (count - 1);
    for (const y of [HOUSING_TOP_Y + 0.08, MARQUEE_TOP_Y - 0.08]) {
      part(root, i % 2 === 0 ? 'ext-bulbs-a' : 'ext-bulbs-b', bulbGeometry, x, y, front - 0.72, i % 2 === 0 ? ownA : bulbsB);
    }
  }

  // The star on the roof, its tip just under `ARCADE_TOP_Y`.
  part(root, 'ext-topper', starGeometry(0.9, 0.3), 0, ARCADE_TOP_Y - 0.95, (back + front) / 2);

  return { root, bulbs: [ownA, bulbsB] };
}
