import { modelBytes } from '../../core/modelFile';
import {
  BackSide,
  Color,
  Group,
  type BufferGeometry,
  InstancedMesh,
  Matrix4,
  Mesh,
  MeshBasicMaterial,
  Quaternion,
  Sphere,
  Vector3,
  type Material,
  type Object3D,
} from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { decal, inkTint, markShared, toonMaterial } from '../style/materials';
import type { GlbPart } from '../style/glb';
import { PALETTE } from '../../core/palette';
import clawMachineUrl from '../assets/clawMachine.glb?url';
import { CLAW_MACHINE_STYLES, type ClawNodeStyle } from './clawMachineStyles';
import { arcadeBaked, arcadeGlbParts, arcadePaint, arcadePlaced } from './arcadeParts';
import { canvasOf, finish, star, words } from './arcadeRoomAssets';
import { notToon } from '../style/notToon';

/**
 * **The claw machine's model (#825)** — the Artist's `clawMachine.glb`
 * (`art/blend/CLAW_MACHINE_CONTRACT.md`), in the machine's own frame
 * (`clawMachineDimensions.ts`: origin on the floor at the footprint's middle,
 * +Z out through the front glass towards her, +Y up), with the nodes
 * `world/arcade/clawMachine.ts` moves handed back by name.
 *
 * - **Everything that never moves is baked** into one body, one outline and
 *   one glow mesh per colour — the cabinet, the marquee, the rails, the chute
 *   and the static pile — the arcade cabinets' way (`arcadeParts.ts`).
 * - **What moves is its own node**, its origin its pivot as the contract
 *   gives it. The prongs come flat in the glb; here they are hung under the
 *   claw at their rest offset, so moving the claw carries them and closing
 *   one is only its own turn (`rotation.set(close, yaw, 0, 'YXZ')`, which is
 *   its rest turn then the close: {@link ClawProng.rest}).
 * - **At rest, what moves is baked too** ({@link ClawMachineModel.bakeRest}):
 *   while nobody plays, the gantry, the claw, the stick, the button and the
 *   prize door stand still for minutes at a time, so they are drawn as one
 *   more body and outline (two draws) rather than as nineteen meshes and inks.
 * - **The glass** is drawn last, see-through, writing no depth, with no ink:
 *   the four panes one mesh (they share one paint), their shine another.
 * - **The marquee** is painted "Claw!" on a canvas, on every side.
 *
 * Loaded with the arcade's room, in its lazy chunk.
 */

/** One of the claw's three prongs: its node (origin at its hinge, under the claw) and its rest turn, which closing is applied on top of. */
export interface ClawProng {
  readonly node: Object3D;
  readonly rest: Quaternion;
}

/**
 * **Every grabbable capsule, drawn at once**: one instanced mesh for the
 * bottoms, one for the lids, each with its ink sharing its `instanceMatrix`
 * (`snake.ts`'s way) — four draws however many capsules, where a mesh each
 * was four per capsule and pushed the arcade's room past its draw budget
 * (`check:render-budget`). A lid's colour is its instance colour.
 */
export interface ClawCapsulesModel {
  /** Machine-local; holds the instanced meshes. */
  readonly root: Group;
  /** The instanced meshes, for anything that has to name what moves. */
  readonly meshes: readonly Object3D[];
  /**
   * Capsule `i`: its middle at (x, y, z), machine-local, its lid turned up on
   * its hinge at the back of the seam by `lid` radians (0 shut, up to
   * `CLAW_CAPSULE_LID_OPEN`); `shown` false takes it out of the picture.
   */
  place(i: number, x: number, y: number, z: number, lid: number, shown: boolean): void;
  /** Hands this frame's placements to the renderer — only if one of them changed. */
  commit(): void;
  /**
   * **The capsules as they now lie, as plain meshes** — one painted half and
   * its ink per half, each lid in its own colour — for a bake to merge
   * ({@link ClawMachineModel.bakeRest}), which cannot see instances.
   */
  pose(): Object3D;
}

export interface ClawMachineModel {
  /** Everything, machine-local. */
  readonly root: Group;
  /** The static body, baked. */
  readonly body: Object3D;
  /** The bridge bar: moves in z only. */
  readonly railX: Object3D;
  /** Moves in x and z; its origin is where the cable leaves it. */
  readonly carriage: Object3D;
  /** Origin at its top; scaled in y by length / `CLAW_CABLE_REST`. */
  readonly cable: Object3D;
  /** The head: origin at its top, where the cable ends. Moves in x, y and z, and carries the prongs. */
  readonly claw: Object3D;
  /** Hung under {@link claw}; each closes by turning about its own local +X (positive closes). */
  readonly prongs: readonly ClawProng[];
  /** The joystick's shaft and its ball, one pivot at the base: tilt both alike. */
  readonly joystick: readonly Object3D[];
  /** The big drop button: pivot at its base on the ledge; pressed by scaling y down. */
  readonly dropButton: Object3D;
  /** The prize door: pivot on its top hinge; a negative turn about x swings it out to her. */
  readonly chuteFlap: Object3D;
  /** The panes and their shine, see-through to the close-up's sightlines. */
  readonly glass: readonly Object3D[];
  /**
   * **The moving parts as they stand now, baked** into one body and one
   * outline (and a glow, if any part glows): drawn in their place while they
   * stand still, which is most of the time. Built from the live nodes in the
   * pose they hold when it is called — so call it with them at rest, and the
   * swap between the two cannot move anything by a millimetre.
   */
  bakeRest(extra?: Object3D): Object3D;
  /** A capsule's middle's height, lying on the pile — the template capsule's, as the Artist dropped it. */
  readonly capsuleY: number;
  /** How many colours a capsule's lid comes in. */
  readonly capsuleColours: number;
  /** The grabbable capsules, one per entry of `colours` (a lid colour index each). */
  createCapsules(colours: readonly number[]): ClawCapsulesModel;
}

const GLB = 'clawMachine.glb';

/** The moving nodes and the ones drawn their own way: everything else is baked. */
const MOVING = new Set([
  'rail-x',
  'carriage',
  'claw-cable',
  'claw',
  'claw-prong-0',
  'claw-prong-1',
  'claw-prong-2',
  'joystick',
  'joystick-ball',
  'drop-button',
  'chute-flap',
  'prize-capsule-top',
  'prize-capsule-bottom',
  'marquee-panel',
]);
const GLASS = new Set(['glass-front', 'glass-back', 'glass-left', 'glass-right', 'shine']);
/** The lid colours a capsule comes in: the pile's own four. */
const LID_ROWS = ['prize-pile-top-0', 'prize-pile-top-1', 'prize-pile-top-2', 'prize-pile-top-3'] as const;

let cachedParts: Map<string, GlbPart> | null = null;
function parts(): Map<string, GlbPart> {
  cachedParts ??= arcadeGlbParts(modelBytes(clawMachineUrl), CLAW_MACHINE_STYLES, GLB);
  return cachedParts;
}

function part(name: string): GlbPart {
  const found = parts().get(name);
  if (!found) throw new Error(`clawMachineAssets: ${GLB} has no node '${name}'`);
  return found;
}

function style(name: string): ClawNodeStyle {
  const row = CLAW_MACHINE_STYLES[name];
  if (!row) throw new Error(`clawMachineAssets: no row for '${name}' in clawMachineStyles.ts`);
  return row;
}

/** A node as built, painted and inked by its row. */
function placed(name: string, colour?: number): Mesh {
  const row = style(name);
  return arcadePlaced(part(name), colour === undefined ? row : { ...row, colour });
}

/** A see-through pane: drawn after the rest, writing no depth, no ink. */
const glassMaterials = new Map<string, Material>();
function glassPane(name: string): Mesh {
  const row = style(name);
  const key = `${row.colour}:${row.opacity ?? 1}:${row.glow === true}`;
  let material = glassMaterials.get(key);
  if (!material) {
    material = markShared(
      row.glow
        ? toonMaterial(row.colour, { transparent: true, opacity: row.opacity ?? 1, glow: 0.9 })
        : toonMaterial(row.colour, { transparent: true, opacity: row.opacity ?? 1, depthWrite: false }),
    );
    glassMaterials.set(key, material);
  }
  const glbPart = part(name);
  const mesh = decal(new Mesh(glbPart.geometry, material));
  mesh.name = name;
  mesh.position.copy(glbPart.position);
  mesh.quaternion.copy(glbPart.quaternion);
  mesh.scale.copy(glbPart.scale);
  mesh.renderOrder = 2;
  return mesh;
}

/**
 * The panes, one mesh per paint: four panes of one glass are one draw, and the
 * shine over them another. Merged in the machine's frame, each pane where the
 * glb stands it. Order within one draw does not matter: the panes are one
 * colour at one opacity, and that blend is the same whichever lands first.
 */
function glassMeshes(): Mesh[] {
  const byPaint = new Map<Material, { names: string[]; geometries: BufferGeometry[] }>();
  for (const name of GLASS) {
    const pane = glassPane(name);
    pane.updateMatrix();
    const flat = pane.geometry.index ? pane.geometry.toNonIndexed() : pane.geometry.clone();
    for (const attribute of Object.keys(flat.attributes)) if (attribute !== 'position' && attribute !== 'normal') flat.deleteAttribute(attribute);
    flat.applyMatrix4(pane.matrix);
    const material = pane.material as Material;
    const entry = byPaint.get(material) ?? { names: [], geometries: [] };
    entry.names.push(name);
    entry.geometries.push(flat);
    byPaint.set(material, entry);
  }
  return [...byPaint].map(([material, { names, geometries }]) => {
    const merged = mergeGeometries(geometries, false);
    if (!merged) throw new Error(`clawMachineAssets: the glass (${names.join(', ')}) would not merge`);
    merged.computeBoundingSphere();
    const mesh = decal(new Mesh(merged, material));
    mesh.name = names.length === 1 ? (names[0] ?? 'glass') : 'claw-glass';
    mesh.renderOrder = 2;
    return mesh;
  });
}

/** The marquee's words, on every side: "Claw!" between two stars. */
let marqueeTexture: ReturnType<typeof finish> | null = null;
function marqueePanel(): Mesh {
  if (!marqueeTexture) {
    const width = 1024;
    const height = 144;
    const { canvas, ctx } = canvasOf(width, height, PALETTE.signBoard);
    words(ctx, 'Claw!', width / 2, height / 2 + 4, height * 0.7, width * 0.6, PALETTE.markerPink);
    star(ctx, width * 0.14, height / 2, height * 0.3, PALETTE.flowerYellow);
    star(ctx, width * 0.86, height / 2, height * 0.3, PALETTE.flowerYellow);
    marqueeTexture = finish(canvas);
  }
  const glbPart = part('marquee-panel');
  // Lit by itself, as the arcade's cabinet marquees are: the canvas reads as painted.
  const mesh = decal(new Mesh(glbPart.geometry, markShared(toonMaterial(0xffffff, { map: marqueeTexture, glow: 0.9 }))));
  mesh.name = 'marquee-panel';
  return mesh;
}

export function createClawMachine(): ClawMachineModel {
  const root = new Group();
  root.name = 'claw-machine';

  // The static parts, baked.
  const still = new Group();
  for (const name of parts().keys()) {
    if (MOVING.has(name) || GLASS.has(name)) continue;
    still.add(placed(name));
  }
  const body = arcadeBaked(still, 'claw-machine-body');
  root.add(body, marqueePanel());

  // What moves.
  const railX = placed('rail-x');
  const carriage = placed('carriage');
  const cable = placed('claw-cable');
  const claw = placed('claw');
  const clawRest = part('claw').position;
  const prongs: ClawProng[] = ['claw-prong-0', 'claw-prong-1', 'claw-prong-2'].map((name) => {
    const node = placed(name);
    // Hung under the claw at its rest offset (the contract: prong at claw + (prongRest − clawRest)).
    node.position.sub(clawRest);
    claw.add(node);
    return { node, rest: node.quaternion.clone() };
  });
  const joystick = [placed('joystick'), placed('joystick-ball')];
  const dropButton = placed('drop-button');
  const chuteFlap = placed('chute-flap');
  root.add(railX, carriage, cable, claw, ...joystick, dropButton, chuteFlap);

  const glass = glassMeshes();
  root.add(...glass);
  const moving: Object3D[] = [railX, carriage, cable, claw, ...joystick, dropButton, chuteFlap];

  const bottomRest = part('prize-capsule-bottom').position;
  const lidOffset = part('prize-capsule-top').position.clone().sub(bottomRest);
  const lidColours = LID_ROWS.map((name) => style(name).colour);

  return {
    root,
    body,
    railX,
    carriage,
    cable,
    claw,
    prongs,
    joystick,
    dropButton,
    chuteFlap,
    glass,
    capsuleY: bottomRest.y,
    capsuleColours: lidColours.length,
    bakeRest(extra?: Object3D): Object3D {
      // Clones in the pose they hold, under a group standing where the root's
      // own children do, so the bake lands exactly on them — and `extra` (the
      // capsules' pose) with them, in the same frame.
      const pose = new Group();
      for (const node of moving) pose.add(node.clone(true));
      for (const node of pose.children) node.visible = true;
      if (extra) pose.add(extra);
      return arcadeBaked(pose, 'claw-machine-at-rest');
    },
    createCapsules(colours: readonly number[]): ClawCapsulesModel {
      return capsules(colours.map((colour) => lidColours[colour % lidColours.length] ?? lidColours[0] ?? 0xffffff), lidOffset);
    },
  };
}

/** One capsule half, instanced `count` times: its paint and its ink, the ink sharing the paint's matrices. */
interface InstancedHalf {
  readonly body: InstancedMesh;
  readonly ink: InstancedMesh | null;
  /** The ink's own shape (the welded hull), for a half drawn on its own. */
  readonly hull: Mesh | null;
}

/** An ink of this colour, for a capsule half posed for a bake: one per colour, shared. */
const poseInks = new Map<number, MeshBasicMaterial>();
function poseInk(colour: number): MeshBasicMaterial {
  let ink = poseInks.get(colour);
  if (!ink) {
    ink = markShared(notToon('ink', new MeshBasicMaterial({ color: colour, side: BackSide })));
    poseInks.set(colour, ink);
  }
  return ink;
}

/** Instance `i` of `half` as a plain mesh, in `paint` with its ink in `ink`, standing where the instance does. */
function posedHalf(half: InstancedHalf, i: number, paint: Material, ink: number): Mesh {
  const mesh = new Mesh(half.body.geometry, paint);
  half.body.getMatrixAt(i, mesh.matrix);
  mesh.matrix.decompose(mesh.position, mesh.quaternion, mesh.scale);
  if (half.hull) mesh.add(new Mesh(half.hull.geometry, poseInk(ink)));
  return mesh;
}

function instancedHalf(name: string, count: number, white: boolean): InstancedHalf {
  // Built the ordinary way once, for its painted material and its welded ink hull.
  const source = placed(name, white ? 0xffffff : undefined);
  const body = new InstancedMesh(source.geometry, source.material as Material, count);
  body.name = `${name}s`;
  body.castShadow = true;
  body.receiveShadow = true;
  const hull = source.children.find((child): child is Mesh => child instanceof Mesh) ?? null;
  if (!hull) return { body, ink: null, hull: null };
  const ink = new InstancedMesh(
    hull.geometry,
    markShared(notToon('ink', new MeshBasicMaterial({ color: white ? 0xffffff : (hull.material as MeshBasicMaterial).color.getHex(), side: BackSide }))),
    count,
  );
  ink.name = `${name}s-ink`;
  ink.instanceMatrix = body.instanceMatrix;
  ink.renderOrder = -1;
  ink.castShadow = false;
  ink.receiveShadow = false;
  return { body, ink, hull };
}

/** How far a capsule's drawn shape, ink and open lid included, reaches from its middle: generous, for the bounds. */
const CAPSULE_REACH = 0.3;

function capsules(lids: readonly number[], lidOffset: Vector3): ClawCapsulesModel {
  const count = lids.length;
  const root = new Group();
  root.name = 'claw-capsules';
  const bottoms = instancedHalf('prize-capsule-bottom', count, false);
  const tops = instancedHalf('prize-capsule-top', count, true);
  const colour = new Color();
  for (const [i, lid] of lids.entries()) {
    tops.body.setColorAt(i, colour.setHex(lid));
    tops.ink?.setColorAt(i, colour.setHex(inkTint(lid)));
  }
  const meshes = [bottoms.body, bottoms.ink, tops.body, tops.ink].filter((mesh): mesh is InstancedMesh => mesh !== null);
  root.add(...meshes);

  const matrix = new Matrix4();
  const turn = new Matrix4();
  const hidden = new Matrix4().makeScale(0, 0, 0);
  const middles = lids.map(() => new Vector3());
  const shownAt = lids.map(() => true);
  // One sphere round wherever they all are, for the frustum, shared by all four.
  const bounds = new Sphere();
  const low = new Vector3();
  const high = new Vector3();
  for (const mesh of meshes) mesh.boundingSphere = bounds;
  /**
   * Whether any placement changed since the last {@link ClawCapsulesModel.commit}.
   * A frame in which nothing moved uploads nothing: the machine stands still
   * for minutes at a time, and re-sending its matrices every frame — in the
   * garden too, the arcade undrawn — is work nobody can see
   * (`check:undrawn-still`, which counted it: four changes a frame, the four
   * instanced meshes sharing two buffers).
   */
  let dirty = true;
  const current = new Matrix4();
  const write = (mesh: InstancedMesh, i: number, next: Matrix4): void => {
    mesh.getMatrixAt(i, current);
    // Compared as the buffer holds it — 32-bit: a 64-bit matrix that rounds to
    // the one already there is the one already there (compared unrounded,
    // every frame differed, and every frame uploaded).
    if (current.elements.every((value, k) => value === Math.fround(next.elements[k] ?? Number.NaN))) return;
    mesh.setMatrixAt(i, next);
    dirty = true;
  };
  return {
    root,
    meshes,
    place(i, x, y, z, lid, shown) {
      shownAt[i] = shown;
      middles[i]?.set(x, y, z);
      if (!shown) {
        write(bottoms.body, i, hidden);
        write(tops.body, i, hidden);
        return;
      }
      write(bottoms.body, i, matrix.makeTranslation(x, y, z));
      // The lid hangs on its hinge at the back of the seam: there, then turned.
      matrix.makeTranslation(x + lidOffset.x, y + lidOffset.y, z + lidOffset.z).multiply(turn.makeRotationX(-lid));
      write(tops.body, i, matrix);
    },
    pose() {
      const group = new Group();
      const bottomPaint = bottoms.body.material as Material;
      const bottomInk = bottoms.ink ? (bottoms.ink.material as MeshBasicMaterial).color.getHex() : 0;
      for (const [i, lid] of lids.entries()) {
        if (!shownAt[i]) continue;
        group.add(posedHalf(bottoms, i, bottomPaint, bottomInk), posedHalf(tops, i, arcadePaint(lid, false), inkTint(lid)));
      }
      return group;
    },
    commit() {
      if (!dirty) return;
      dirty = false;
      bottoms.body.instanceMatrix.needsUpdate = true;
      tops.body.instanceMatrix.needsUpdate = true;
      low.set(Infinity, Infinity, Infinity);
      high.set(-Infinity, -Infinity, -Infinity);
      for (const [i, middle] of middles.entries()) {
        if (!shownAt[i]) continue;
        low.min(middle);
        high.max(middle);
      }
      if (low.x > high.x) {
        low.set(0, 0, 0);
        high.set(0, 0, 0);
      }
      bounds.center.copy(low).add(high).multiplyScalar(0.5);
      bounds.radius = low.distanceTo(high) / 2 + CAPSULE_REACH;
    },
  };
}

/** The glass panes' combined box, machine-local — for the checks. */
export function clawGlassBounds(): { min: Vector3; max: Vector3 } {
  const min = new Vector3(Infinity, Infinity, Infinity);
  const max = new Vector3(-Infinity, -Infinity, -Infinity);
  for (const name of GLASS) {
    const geometry = part(name).geometry;
    geometry.computeBoundingBox();
    const box = geometry.boundingBox;
    if (!box) continue;
    min.min(box.min);
    max.max(box.max);
  }
  return { min, max };
}
