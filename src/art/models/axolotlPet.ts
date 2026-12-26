import { BufferAttribute, BufferGeometry, Group, Matrix4, Mesh, type Material, type Object3D } from 'three';
import { mergeGeometries, mergeVertices } from 'three/addons/utils/BufferGeometryUtils.js';
import { PALETTE } from '../../core/palette';
import { AXOLOTL_PET_GLB_Z85 } from '../assets/axolotlPetGlb';
import { applyWalk, type CreatureHandle } from '../style/asset';
import { FACE_FILL_INSET, type Expression, type FacePaintOptions } from '../style/faces';
import { readGlbParts, z85ToArrayBuffer } from '../style/glb';
import { addOutlineInPlace, addOutlineOf, disposeTree, inkTint, markShared, solid, toonMaterial } from '../style/materials';
import { sharedBakedFace } from '../style/sharedFace';
import { mirrorX } from './petAsset';

/**
 * **The axolotl who lives in the fountain, and follows her once it is her
 * pet** (#1070) — modelled in Sculta (`art/sculta/axolotl_pet.sculta`, packed by
 * `pnpm run sculpt:axolotl-pet`).
 *
 * A lazy chunk of its own: `createPet('axolotl')` (`pets.ts`) builds one once
 * `AXOLOTL_PET_BODY` has loaded, and sizes it to the other pets.
 *
 * It is the one pet whose shape moves: the tail waves, the short legs step and
 * the gills flutter. There are no bones. Each frame the vertices are leaned
 * sideways along the tail, down each leg and out along each plume ({@link Bend}),
 * which keeps the whole animal to seven draws and to the materials every other
 * pet already uses. Everything on a pose comes out of `pose()`, from the clock,
 * the stride and how hard it is swimming.
 */

const SKIN = PALETTE.stonePink;
const PALE = PALETTE.stonePinkLight;
const GILLS = PALETTE.markerPink;

/** Ink widths, in the file's own metres (ART_DIRECTION §2). */
const INK = { skin: 0.014, head: 0.017, gills: 0.013 } as const;

/** Where the head turns from: the back of the skull, over the shoulders. */
const NECK = { y: 0.5, z: 0.14 } as const;
/** The front of the hips' line and how far behind it the back legs stand. */
const BACK_LEGS = -0.4;
/** The tail runs back from here, then turns up from here: how far along it a vertex is, is the one and then the other. */
const TAIL_BACK = -0.14;
const TAIL_UP = 0.46;
/** Behind this the body is all tail, so its height counts. */
const TAIL_BEHIND = -0.34;
/** From where it starts to wave to its tip, metres. */
const TAIL_LENGTH = 0.95;

/** The face, painted into the head's own texture on its own skin. */
const FACE: FacePaintOptions = {
  size: 256,
  // Eyes set low and very wide, and the widest smile in the park.
  eyeY: 0.45,
  eyeGap: 0.62,
  eyeW: 0.115,
  eyeH: 0.17,
  mouth: 'smile',
  mouthW: 0.15,
  mouthDrop: 0.13,
  blush: PALETTE.cheek,
  blushR: 0.075,
};
/** How much of the skull the face wraps, and how far down it sits, radians. */
const FACE_WINDOW = { spreadX: 2, spreadY: 1.6, tilt: 0.06 } as const;

type Part = 'skin' | 'tummy' | 'fin' | 'leg' | 'head' | 'gills';

function shape(name: Part, parts: ReturnType<typeof readGlbParts>): BufferGeometry {
  const part = parts.get(name);
  if (!part) throw new Error(`axolotlPet: axolotlPet.glb has no part '${name}'. Re-run \`pnpm run sculpt:axolotl-pet\`.`);
  const geometry = new BufferGeometry();
  geometry.setAttribute('position', part.geometry.getAttribute('position'));
  geometry.setAttribute('normal', part.geometry.getAttribute('normal'));
  geometry.setIndex(part.geometry.getIndex());
  geometry.applyMatrix4(new Matrix4().compose(part.position, part.quaternion, part.scale));
  return geometry;
}

/**
 * How one vertex moves: along the tail (0 at the hips to 1 at the tip), down one
 * leg (0 at the hip to 1 at the sole), or out along a plume.
 */
interface Bend {
  readonly geometry: BufferGeometry;
  readonly tail: Float32Array;
  /** Whether that is measured up the tail (1) or back along it (0), which is the way its lean tips the surface. */
  readonly rising: Uint8Array;
  /** Which leg, 0–3 (front left, front right, back left, back right), or -1. */
  readonly leg: Int8Array;
  readonly out: Float32Array;
}

function bendOf(geometry: BufferGeometry, legs: readonly number[] | null, gills = false): Bend {
  const position = geometry.getAttribute('position');
  const tail = new Float32Array(position.count);
  const rising = new Uint8Array(position.count);
  const leg = new Int8Array(position.count).fill(-1);
  const out = new Float32Array(position.count);
  for (let i = 0; i < position.count; i += 1) {
    const which = legs?.[i] ?? -1;
    if (gills) {
      out[i] = Math.max(0, Math.hypot(position.getX(i), position.getY(i) - 0.55) - 0.4);
    } else if (which >= 0) {
      leg[i] = which;
      out[i] = Math.min(1, Math.max(0, (0.22 - position.getY(i)) / 0.22)); // flat-ok: the pet's own frame, before it is stood in the park
    } else {
      const back = Math.max(0, TAIL_BACK - position.getZ(i));
      const up = position.getZ(i) < TAIL_BEHIND ? Math.max(0, position.getY(i) - TAIL_UP) : 0; // flat-ok: the pet's own frame
      tail[i] = Math.min(1, (back + up) / TAIL_LENGTH);
      rising[i] = up > 0 ? 1 : 0;
    }
  }
  return { geometry: markShared(geometry), tail, rising, leg, out };
}

/** One geometry out of several, remembering which leg each vertex came from. */
function join(pieces: readonly { readonly geometry: BufferGeometry; readonly leg: number }[]): { geometry: BufferGeometry; legs: number[] } {
  const geometry = mergeGeometries(pieces.map((piece) => piece.geometry));
  if (!geometry) throw new Error('axolotlPet: its parts could not be joined.');
  return { geometry, legs: pieces.flatMap((piece) => new Array<number>(piece.geometry.getAttribute('position').count).fill(piece.leg)) };
}

/** Welded on position alone, so the ink's hull stays closed over a crease. */
function welded(geometry: BufferGeometry): BufferGeometry {
  const bare = new BufferGeometry();
  bare.setAttribute('position', geometry.getAttribute('position'));
  bare.setIndex(geometry.getIndex());
  const closed = mergeVertices(bare);
  closed.computeVertexNormals();
  return closed;
}

/**
 * The head with its face window for UVs. Only the triangles that reach into the
 * window carry the painting; the rest of the head sits on one plain texel, on
 * vertices of its own, so nothing is smeared round the back of the skull.
 */
function headWithFace(head: BufferGeometry): BufferGeometry {
  head.computeBoundingBox();
  const box = head.boundingBox!;
  const centre = { x: 0, y: (box.min.y + box.max.y) / 2, z: (box.min.z + box.max.z) / 2 }; // flat-ok: the head's own frame
  const half = { x: (box.max.x - box.min.x) / 2, y: (box.max.y - box.min.y) / 2, z: (box.max.z - box.min.z) / 2 }; // flat-ok: the head's own frame
  const position = head.getAttribute('position');
  const normal = head.getAttribute('normal');
  const faceU = new Float32Array(position.count);
  const faceV = new Float32Array(position.count);
  const inWindow = new Uint8Array(position.count);
  const span = 1 - 2 * FACE_FILL_INSET;
  for (let i = 0; i < position.count; i += 1) {
    const x = (position.getX(i) - centre.x) / half.x;
    const y = (position.getY(i) - centre.y) / half.y;
    const z = (position.getZ(i) - centre.z) / half.z;
    const round = Math.atan2(x, z);
    const down = Math.atan2(Math.hypot(x, z), y) - Math.PI / 2;
    const u = round / FACE_WINDOW.spreadX + 0.5;
    const v = 0.5 - (down - FACE_WINDOW.tilt) / FACE_WINDOW.spreadY;
    faceU[i] = FACE_FILL_INSET + span * u;
    faceV[i] = FACE_FILL_INSET + span * v;
    inWindow[i] = u > 0 && u < 1 && v > 0 && v < 1 ? 1 : 0;
  }
  const index = head.getIndex();
  if (!index) throw new Error('axolotlPet: the head has no index.');
  const positions: number[] = [];
  const normals: number[] = [];
  const uvs: number[] = [];
  const triangles: number[] = [];
  const placed = new Map<number, number>();
  for (let t = 0; t < index.count; t += 3) {
    const corners = [index.getX(t), index.getX(t + 1), index.getX(t + 2)];
    const painted = corners.some((corner) => inWindow[corner] === 1);
    for (const corner of corners) {
      const key = corner * 2 + (painted ? 1 : 0);
      let at = placed.get(key);
      if (at === undefined) {
        at = positions.length / 3;
        placed.set(key, at);
        positions.push(position.getX(corner), position.getY(corner), position.getZ(corner));
        normals.push(normal.getX(corner), normal.getY(corner), normal.getZ(corner));
        uvs.push(painted ? faceU[corner]! : 0, painted ? faceV[corner]! : 0);
      }
      triangles.push(at);
    }
  }
  const out = new BufferGeometry();
  out.setAttribute('position', new BufferAttribute(new Float32Array(positions), 3));
  out.setAttribute('normal', new BufferAttribute(new Float32Array(normals), 3));
  out.setAttribute('uv', new BufferAttribute(new Float32Array(uvs), 2));
  out.setIndex(triangles);
  return out;
}

/** Everything every axolotl shares, made the first time one is built. */
interface Kit {
  readonly skin: Bend;
  readonly skinInk: Bend;
  readonly pale: Bend;
  readonly gills: Bend;
  readonly gillsInk: Bend;
  readonly head: BufferGeometry;
  readonly headInk: BufferGeometry;
}
let kit: Kit | null = null;

function axolotlKit(): Kit {
  if (kit) return kit;
  const parts = readGlbParts(z85ToArrayBuffer(AXOLOTL_PET_GLB_Z85));
  const body = shape('skin', parts);
  const leg = shape('leg', parts);
  const rightLeg = mirrorX(leg);
  const legs = [leg, rightLeg, leg.clone().translate(0, 0, BACK_LEGS), rightLeg.clone().translate(0, 0, BACK_LEGS)];
  const skin = join([{ geometry: body, leg: -1 }, ...legs.map((geometry, i) => ({ geometry, leg: i }))]);
  const ink = join([{ geometry: welded(body), leg: -1 }, ...legs.map((geometry, i) => ({ geometry: welded(geometry), leg: i }))]);
  const pale = join([{ geometry: shape('tummy', parts), leg: -1 }, { geometry: shape('fin', parts), leg: -1 }]);
  const side = shape('gills', parts);
  const gills = join([{ geometry: side, leg: -1 }, { geometry: mirrorX(side), leg: -1 }]).geometry;
  const skull = shape('head', parts);
  kit = {
    skin: bendOf(skin.geometry, skin.legs),
    skinInk: bendOf(ink.geometry, ink.legs),
    pale: bendOf(pale.geometry, null),
    gills: bendOf(gills, null, true),
    gillsInk: bendOf(welded(gills), null, true),
    head: markShared(headWithFace(skull)),
    headInk: markShared(welded(skull)),
  };
  return kit;
}

/** One axolotl's own copy of a shape, bent from the shared one every pose. */
interface Bent {
  readonly bend: Bend;
  readonly rest: Float32Array;
  readonly restNormal: Float32Array | null;
  readonly position: BufferAttribute;
  readonly normal: BufferAttribute | null;
}

/** Gives `mesh` (built on `bend.geometry`, or grown from it) buffers of its own to bend. */
function ownBuffers(mesh: Mesh, bend: Bend, lit: boolean): Bent {
  const source = mesh.geometry;
  const position = source.getAttribute('position');
  const normal = lit ? source.getAttribute('normal') : null;
  const geometry = new BufferGeometry();
  const own = new BufferAttribute(Float32Array.from(position.array), 3);
  const ownNormal = normal ? new BufferAttribute(Float32Array.from(normal.array), 3) : null;
  geometry.setAttribute('position', own);
  geometry.setAttribute('normal', ownNormal ?? source.getAttribute('normal'));
  const ink = source.getAttribute('ink');
  if (ink) geometry.setAttribute('ink', ink);
  geometry.setIndex(source.getIndex());
  geometry.computeBoundingSphere();
  // Room for the tail to wave in, so it is never culled mid-beat.
  geometry.boundingSphere!.radius += 0.2;
  mesh.geometry = geometry;
  return {
    bend,
    rest: Float32Array.from(position.array),
    restNormal: normal ? Float32Array.from(normal.array) : null,
    position: own,
    normal: ownNormal,
  };
}

export interface AxolotlFigure extends CreatureHandle {
  /**
   * How hard it is swimming, 0 (walking or standing) to 1 (a full tail beat,
   * legs tucked back), and how much it is waving its gills, 0 to 1.
   */
  setSwimming(effort: number, wave: number): void;
}

/** `size` stands the finished animal at a pet's size, and answers how tall that is (`pets.ts`). */
export function createAxolotlFigure(size: (sizer: Group, body: Group) => number): AxolotlFigure {
  const shapes = axolotlKit();
  const root = new Group();
  root.name = 'pet.axolotl';
  const sizer = new Group();
  sizer.name = 'petSizer';
  const body = new Group();
  root.add(sizer);
  sizer.add(body);

  const skinPaint = toonMaterial(SKIN);
  const gillPaint = toonMaterial(GILLS);
  const bents: Bent[] = [];
  /** A part and its ink, each on buffers of its own. */
  const bendable = (name: string, parent: Object3D, bend: Bend, material: Material, ink?: { readonly bend: Bend; readonly width: number }): Mesh => {
    const mesh = solid(new Mesh(bend.geometry, material));
    mesh.name = `pet.axolotl.${name}`;
    parent.add(mesh);
    if (ink) {
      const hull = addOutlineInPlace(mesh, ink.bend.geometry, ink.width);
      const grown = hull.geometry;
      bents.push(ownBuffers(hull, ink.bend, false));
      grown.dispose();
    }
    bents.push(ownBuffers(mesh, bend, true));
    return mesh;
  };
  bendable('skin', body, shapes.skin, skinPaint, { bend: shapes.skinInk, width: INK.skin });
  bendable('pale', body, shapes.pale, toonMaterial(PALE));

  const head = new Group();
  head.name = 'pet.axolotl.head';
  head.position.set(0, NECK.y, NECK.z);
  body.add(head);
  /** The head's parts are drawn in the body's metres, about the neck. */
  const crown = new Group();
  crown.position.set(0, -NECK.y, -NECK.z);
  head.add(crown);
  const skull = solid(new Mesh(shapes.head, skinPaint));
  const face = sharedBakedFace('pet.axolotl', SKIN, FACE);
  face.applyTo(skull);
  crown.add(skull);
  // The face material is white under its texture, so the ink is the skin's.
  addOutlineOf(skull, shapes.headInk, INK.head, inkTint(SKIN));
  bendable('gills', crown, shapes.gills, gillPaint, { bend: shapes.gillsInk, width: INK.gills });

  let time = 0;
  /** The tail's own clock: it runs faster the harder it swims, so it is stepped, not derived. */
  let beat = 0;
  let phase = 0;
  let stride = 0;
  let effort = 0;
  let wave = 0;
  const legSwing = [0, 0, 0, 0];
  const legLift = [0, 0, 0, 0];

  const pose = (): void => {
    const sway = 0.07 + 0.08 * Math.max(effort, stride);
    const flutter = 0.1 + 0.34 * wave;
    for (let i = 0; i < 4; i += 1) {
      // Diagonal pairs step together, as a newt's do.
      const step = phase * Math.PI * 2 + (i === 0 || i === 3 ? 0 : Math.PI);
      // Swimming, all four trail back along its sides.
      legSwing[i] = Math.sin(step) * 0.1 * stride * (1 - effort) - (0.13 + Math.sin(beat * 0.7 + i) * 0.03) * effort;
      legLift[i] = Math.max(0, Math.cos(step)) * 0.06 * stride * (1 - effort) + 0.07 * effort;
    }
    for (const { bend, rest, restNormal, position, normal } of bents) {
      const to = position.array as Float32Array;
      const lit = normal ? (normal.array as Float32Array) : null;
      for (let i = 0, at = 0; i < bend.tail.length; i += 1, at += 3) {
        const along = bend.tail[i]!;
        const out = bend.out[i]!;
        if (along > 0) {
          const turn = beat - along * 2.6;
          to[at] = rest[at]! + Math.sin(turn) * sway * along * along * 1.8;
          if (lit && restNormal) {
            // The lean's slope along the body tips the surface with it.
            const slope = ((Math.sin(turn) * 2 * along - Math.cos(turn) * 2.6 * along * along) * sway * 1.8) / TAIL_LENGTH;
            const up = bend.rising[i] === 1;
            const nx = restNormal[at]!;
            const ny = restNormal[at + 1]! - (up ? slope * nx : 0);
            const nz = restNormal[at + 2]! + (up ? 0 : slope * nx);
            const length = Math.hypot(nx, ny, nz) || 1;
            lit[at] = nx / length;
            lit[at + 1] = ny / length;
            lit[at + 2] = nz / length;
          }
        } else if (bend.leg[i]! >= 0) {
          const which = bend.leg[i]!;
          to[at + 1] = rest[at + 1]! + legLift[which]! * out;
          to[at + 2] = rest[at + 2]! + legSwing[which]! * out;
        } else if (out > 0) {
          // Each plume a little behind the one over it.
          const turn = time * (2.2 + 3.4 * wave) + rest[at + 1]! * 5;
          to[at + 1] = rest[at + 1]! + Math.cos(turn) * flutter * 0.55 * out;
          to[at + 2] = rest[at + 2]! + Math.sin(turn) * flutter * out;
        }
      }
      position.needsUpdate = true;
      if (normal) normal.needsUpdate = true;
    }
  };

  // Sized as it stands, the tail straight and the plumes at rest.
  const height = size(sizer, body);
  pose();

  return {
    root,
    body,
    head,
    limbs: null,
    height,
    setExpression: (name: Expression) => face.setExpression(name),
    setWalkPhase(walk: number, speed: number) {
      applyWalk(null, body, walk, speed, 0.85, 0.05);
      phase = walk;
      stride = speed;
      pose();
    },
    setSwimming(hard: number, waving: number) {
      effort = hard;
      wave = waving;
    },
    update(dt: number, elapsed: number) {
      time = elapsed;
      beat = (beat + dt * (2.2 + 5 * Math.max(effort, stride))) % (Math.PI * 200);
      pose();
    },
    dispose: () => disposeTree(root),
  };
}
