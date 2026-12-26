import { modelBytes } from '../../core/modelFile';
import { BufferAttribute, type BufferGeometry, Group, Mesh, type MeshToonMaterial, Vector3 } from 'three';
import welcomeSignUrl from '../assets/welcomeSign.glb?url';
import { readGlbParts, type GlbPart } from '../style/glb';
import { addSmoothOutline, decal, markShared, solid, toonMaterial } from '../style/materials';
import { PALETTE } from '../../core/palette';
import { WELCOME_SIGN_WOOD_MARGIN, welcomeSignTexture } from '../../core/textures';
import type { SolidShape } from '../../physics/solids';

/**
 * **The welcome sign just inside the gate, authored in Sculta.**
 *
 * Jim, 17 December 2026, on PR #931: *"new sign looks ok, but why do the posts
 * go through its face? Maybe model this in our new software ... to look less
 * weird and also more fun"*. So the posts stand beside the board, which hangs
 * from a bar on two ropes, and a rainbow with a cloud at each foot sits on the
 * bar with a string of bulbs along it. Nothing passes through the lettered face.
 *
 * ## Where the numbers live
 *
 * * **`art/sculta/welcome_sign.sculta`** owns every shape number. Nothing here
 *   types a width, a height or a post position: the board's size (and so its
 *   painted face's), the footprint the placer keeps off the railway and where
 *   each bulb hangs are all measured off the shipped `.glb`.
 * * **This file** owns colour and paint, as `gateArch.ts` does for the arch.
 *   The `.glb`'s own materials are the studio preview's and are never read.
 * * **What is solid, and how**, is in {@link STYLES} too, beside the colour, so
 *   a node cannot be drawn without somebody having decided its collider.
 */

const parts: Map<string, GlbPart> = readGlbParts(modelBytes(welcomeSignUrl));
for (const part of parts.values()) markShared(part.geometry);

interface PartStyle {
  readonly colour: number;
  /** Ink outline thickness in local metres, or omitted for none. */
  readonly outline?: number;
  /**
   * The solid this node is: its label and the shape `Physics.solid` builds
   * round it — or, as `joins`, the node whose solid it is part of (a stripe
   * is part of its post). Every node is one or the other: nothing drawn here
   * is left without a collider.
   */
  readonly solid: { readonly what: string; readonly shape: SolidShape } | { readonly joins: string };
}

/** Round things — a hull fits them and has no hollow middle to be stuck in. */
const hull = (what: string): PartStyle['solid'] => ({ what, shape: 'hull' });
/** Arches and loops — their own triangles, so the air under a rainbow stays air. */
const triangles = (what: string): PartStyle['solid'] => ({ what, shape: 'mesh' });

/**
 * One entry per node of `welcomeSign.glb` except the bulbs (see
 * {@link BULB_PREFIX}) and the board, which is painted rather than coloured. A
 * node with no entry throws at load, as the gate arch's do: a part that
 * silently fell back to grey would ship wrong.
 *
 * The pink posts and lemon knobs are the gate arch's own stone and bobbles
 * (`gateArch.ts`), so the two things she walks through and past on the way in
 * read as one set.
 */
const STYLES: Record<string, PartStyle> = {
  post_l: { colour: PALETTE.stonePinkLight, outline: 0.018, solid: hull('welcome sign post') },
  post_r: { colour: PALETTE.stonePinkLight, outline: 0.018, solid: hull('welcome sign post') },
  // Sat half proud of its post, so it is part of the post's solid: a hull
  // round both is the post fattened by the stripe's 5 cm, which is the shape.
  stripe_l: { colour: PALETTE.markerPink, solid: { joins: 'post_l' } },
  stripe_r: { colour: PALETTE.markerPink, solid: { joins: 'post_r' } },
  foot_l: { colour: PALETTE.stonePink, outline: 0.016, solid: hull('welcome sign foot') },
  foot_r: { colour: PALETTE.stonePink, outline: 0.016, solid: hull('welcome sign foot') },
  knob_l: { colour: PALETTE.markerLemon, outline: 0.018, solid: hull('welcome sign knob') },
  knob_r: { colour: PALETTE.markerLemon, outline: 0.018, solid: hull('welcome sign knob') },
  bar: { colour: PALETTE.wood, outline: 0.016, solid: hull('welcome sign bar') },
  ropes: { colour: PALETTE.signBoard, solid: triangles('welcome sign ropes') },
  rainbow_0: { colour: PALETTE.markerPink, outline: 0.014, solid: triangles('welcome sign rainbow') },
  rainbow_1: { colour: PALETTE.markerLemon, outline: 0.014, solid: triangles('welcome sign rainbow') },
  rainbow_2: { colour: PALETTE.markerMint, outline: 0.014, solid: triangles('welcome sign rainbow') },
  rainbow_3: { colour: PALETTE.markerSky, outline: 0.014, solid: triangles('welcome sign rainbow') },
  rainbow_4: { colour: PALETTE.markerLilac, outline: 0.014, solid: triangles('welcome sign rainbow') },
  cloud_l: { colour: PALETTE.blossomWhite, outline: 0.016, solid: hull('welcome sign cloud') },
  cloud_r: { colour: PALETTE.blossomWhite, outline: 0.016, solid: hull('welcome sign cloud') },
};

/** The lettered board's node. */
const BOARD = 'board';
/** The bulbs' nodes are `bulb_0`, `bulb_1`, … — one shared mesh, one node each. */
const BULB_PREFIX = 'bulb_';

/** Candy colours for the bulbs — the fairground palette used everywhere else in the park. */
const BULB_COLOURS = [PALETTE.fairyWarm, PALETTE.fairyPink, PALETTE.fairyMint, PALETTE.fairyBlue] as const;

function part(name: string): GlbPart {
  const found = parts.get(name);
  if (!found) {
    throw new Error(
      `welcomeSign: '${name}' is not a node in welcomeSign.glb. The file has: ${[...parts.keys()].sort().join(', ')}.`,
    );
  }
  return found;
}

/** Every node is accounted for: styled, the board, or a bulb. */
function assertEveryNodeIsDressed(): void {
  const undressed = [...parts.keys()].filter((name) => name !== BOARD && !name.startsWith(BULB_PREFIX) && !STYLES[name]);
  const missing = Object.keys(STYLES).filter((name) => !parts.has(name));
  if (undressed.length > 0 || missing.length > 0 || !parts.has(BOARD)) {
    throw new Error(
      `welcomeSign: STYLES and welcomeSign.glb disagree — undressed nodes: ${undressed.join(', ') || 'none'}; ` +
        `styled but absent: ${missing.join(', ') || 'none'}; board present: ${parts.has(BOARD)}.`,
    );
  }
}
assertEveryNodeIsDressed();

// ---------------------------------------------------------------------------
// What the mesh actually is — measured, never re-derived.
// ---------------------------------------------------------------------------

const _v = new Vector3();

/** A node's bounds in the sign's frame: its vertices through its node transform. */
function boundsOf(name: string): { min: Vector3; max: Vector3 } {
  const { geometry, position, quaternion, scale } = part(name);
  const points = geometry.getAttribute('position');
  const min = new Vector3(Infinity, Infinity, Infinity);
  const max = new Vector3(-Infinity, -Infinity, -Infinity);
  for (let i = 0; i < points.count; i += 1) {
    _v.fromBufferAttribute(points, i).multiply(scale).applyQuaternion(quaternion).add(position);
    min.min(_v);
    max.max(_v);
  }
  return { min, max };
}

const BOARD_BOUNDS = boundsOf(BOARD);
const ALL_BOUNDS = [...parts.keys()].map(boundsOf);

/** The lettered board's width and height — what its painted face is drawn to. */
export const WELCOME_SIGN_BOARD_WIDTH = BOARD_BOUNDS.max.x - BOARD_BOUNDS.min.x;
// flat-ok: the model's own frame, measured before it is stood on the sphere (as gateArch.ts's GATE_ARCH_TOP)
export const WELCOME_SIGN_BOARD_HEIGHT = BOARD_BOUNDS.max.y - BOARD_BOUNDS.min.y;

/**
 * **How far the sign reaches along its own x either side of its middle**, and
 * how far in front of and behind it — the plan footprint the placer keeps off
 * the railway (`Entrance.ts`'s `welcomeSignFootprintClearance`), measured off
 * every node, so a wider rainbow or a fatter foot is seen by the placer the
 * day it is built.
 */
export const WELCOME_SIGN_REACH_X = Math.max(...ALL_BOUNDS.map((b) => Math.max(-b.min.x, b.max.x)));
export const WELCOME_SIGN_REACH_Z = Math.max(...ALL_BOUNDS.map((b) => Math.max(-b.min.z, b.max.z)));

/**
 * **The board's painted face, mapped across its front and back.**
 *
 * Sculta writes no texture coordinates, so they are made here from where each
 * vertex is — a UV that is a function of position cannot land on the wrong
 * face (`ASSET_MANIFEST.md` §34's lesson). Per triangle, by which way it faces:
 * the front (+Z) reads left to right as `x` grows, the back reads left to right
 * from behind, so it is mirrored. The edges take the front's mapping, which
 * puts them on the canvas's outer rim — the painted wood margin — so the
 * board's sides come out wood from the same one texture.
 *
 * Unindexed first, so a vertex shared by a front and an edge triangle can carry
 * two different coordinates.
 */
function paintedBoardGeometry(): BufferGeometry {
  const source = part(BOARD).geometry;
  const geometry = source.index ? source.toNonIndexed() : source.clone();
  const position = geometry.getAttribute('position');
  const uv = new Float32Array(position.count * 2);
  const a = new Vector3();
  const b = new Vector3();
  const c = new Vector3();
  const { min, max } = BOARD_BOUNDS;
  const width = max.x - min.x;
  // flat-ok: the board's own vertices in the model's frame, upright by construction — UVs, not a height in the park
  const height = max.y - min.y;
  for (let t = 0; t < position.count; t += 3) {
    a.fromBufferAttribute(position, t);
    b.fromBufferAttribute(position, t + 1);
    c.fromBufferAttribute(position, t + 2);
    const facesBack = b.clone().sub(a).cross(c.clone().sub(a)).z < 0;
    for (let k = 0; k < 3; k += 1) {
      const x = position.getX(t + k);
      const y = position.getY(t + k);
      uv[(t + k) * 2] = facesBack ? (max.x - x) / width : (x - min.x) / width;
      uv[(t + k) * 2 + 1] = (y - min.y) / height;
    }
  }
  geometry.setAttribute('uv', new BufferAttribute(uv, 2));
  return markShared(geometry);
}

/**
 * The board's corners are rounded, and the rounding has to fall inside the
 * painted wood margin — any deeper and it would clip the cream panel's
 * corners off. Measured: the vertex nearest a corner of the board's bounds sits
 * `r(√2 − 1)` in from it for a corner of radius `r`.
 */
function assertCornersTrimOnlyWood(): void {
  const position = part(BOARD).geometry.getAttribute('position');
  const { min, max } = BOARD_BOUNDS;
  let nearest = Infinity;
  for (let i = 0; i < position.count; i += 1) {
    const x = position.getX(i);
    const y = position.getY(i);
    const dx = Math.min(x - min.x, max.x - x);
    const dy = Math.min(y - min.y, max.y - y);
    nearest = Math.min(nearest, Math.hypot(dx, dy));
  }
  const radius = nearest / (Math.SQRT2 - 1);
  if (radius >= WELCOME_SIGN_WOOD_MARGIN) {
    throw new Error(
      `welcomeSign.glb's board corners are rounded at ${radius.toFixed(3)} m, deeper than the ` +
        `${WELCOME_SIGN_WOOD_MARGIN} m painted wood margin, so they cut into the cream panel. ` +
        'Round them less in art/sculta/welcome_sign.sculta.',
    );
  }
}
assertCornersTrimOnlyWood();

const BOARD_GEOMETRY = paintedBoardGeometry();

// ---------------------------------------------------------------------------
// Assembly.
// ---------------------------------------------------------------------------

function placed(mesh: Mesh, node: GlbPart): Mesh {
  mesh.position.copy(node.position);
  mesh.quaternion.copy(node.quaternion);
  mesh.scale.copy(node.scale);
  return mesh;
}

/** One solid to build: every mesh drawn for it, and the shape to build round them. */
export interface WelcomeSignSolid {
  readonly what: string;
  readonly shape: SolidShape;
  readonly drawn: readonly Mesh[];
}

export interface WelcomeSign {
  /** Every part, at the sign's origin: the middle of the sign, on the ground, facing +Z. */
  readonly root: Group;
  /** The colliders the sign wants — one per post, knob, cloud …, never one round the whole sign. */
  readonly solids: readonly WelcomeSignSolid[];
  /** The bulbs, for the caller to twinkle. Decals: they cast nothing and are not solid. */
  readonly bulbs: readonly Mesh[];
}

/**
 * Builds the sign with `text` painted on both faces of its board.
 *
 * The painted face is #931's `welcomeSignTexture` unchanged — one texture worn
 * by the board itself, in the gate arch's lettering — at the board's measured
 * size. A gentle self-lift through the texture, as the hotel's paintings get,
 * so it reads walking past at dusk.
 */
export function createWelcomeSign(text: string): WelcomeSign {
  const root = new Group();
  root.name = 'prop.welcomeSign';

  const faceTexture = welcomeSignTexture(text, WELCOME_SIGN_BOARD_WIDTH, WELCOME_SIGN_BOARD_HEIGHT);
  const face: MeshToonMaterial = toonMaterial(0xffffff, { map: faceTexture, emissive: 0xffffff, emissiveIntensity: 0.18 });
  face.emissiveMap = faceTexture;
  const board = solid(placed(new Mesh(BOARD_GEOMETRY, face), part(BOARD)));
  board.name = 'welcome-sign-board';
  addSmoothOutline(board, 0.02);
  root.add(board);

  const meshes = new Map<string, Mesh>();
  for (const [name, style] of Object.entries(STYLES)) {
    const mesh = solid(placed(new Mesh(part(name).geometry, toonMaterial(style.colour)), part(name)));
    mesh.name = `welcome-sign-${name}`;
    if (style.outline !== undefined) addSmoothOutline(mesh, style.outline);
    root.add(mesh);
    meshes.set(name, mesh);
  }
  // One solid per node, never one round the whole sign: a hull round both
  // posts would be a wall across the space between them. A node that `joins`
  // another is drawn into that one's solid instead.
  const solids: WelcomeSignSolid[] = [{ what: 'welcome sign board', shape: 'box', drawn: [board] }];
  for (const [name, style] of Object.entries(STYLES)) {
    if (!('what' in style.solid)) continue;
    const drawn = [meshes.get(name)!];
    for (const [other, otherStyle] of Object.entries(STYLES)) {
      if ('joins' in otherStyle.solid && otherStyle.solid.joins === name) drawn.push(meshes.get(other)!);
    }
    solids.push({ what: style.solid.what, shape: style.solid.shape, drawn });
  }

  const bulbMaterials = BULB_COLOURS.map((colour) => toonMaterial(colour, { emissive: colour, emissiveIntensity: 0.85 }));
  const bulbs: Mesh[] = [];
  const bulbNames = [...parts.keys()]
    .filter((name) => name.startsWith(BULB_PREFIX))
    .sort((x, y) => Number(x.slice(BULB_PREFIX.length)) - Number(y.slice(BULB_PREFIX.length)));
  bulbNames.forEach((name, i) => {
    const bulb = decal(placed(new Mesh(part(name).geometry, bulbMaterials[i % bulbMaterials.length]), part(name)));
    bulb.name = `welcome-sign-${name}`;
    // A handle on a driven node: the caller pulses its scale every frame, and
    // a node carrying `userData` is left live by the browser's static passes
    // (`world/staticFreeze.ts`, `world/staticBatch.ts`).
    bulb.userData.twinkles = true;
    root.add(bulb);
    bulbs.push(bulb);
  });

  return { root, solids, bulbs };
}
