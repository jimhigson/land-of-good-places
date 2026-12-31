import { modelPart } from '../../core/modelFile';
import { Box3, Group, Mesh, Quaternion, Vector3, type Object3D } from 'three';
import wheelchairUrl from '../assets/wheelchair.glb?later&url';
import { readGlbParts, type GlbPart } from '../style/glb';
import { addOutline, markShared, solid, toonMaterial } from '../style/materials';
import { PALETTE } from '../../core/palette';
import { lerp } from '../../core/mathUtils';

/**
 * **The wheelchair** — hers, if she chooses one in the character creator, and
 * about one in ten of the park's children's. Authored in Sculta.
 *
 * Jim, 19 December 2026: *"some NPCs should be wheelchair users, and also in
 * the character select screen, can choose a wheelchair. The backpack should be
 * on the chair in this case."*
 *
 * ## Where the numbers live
 *
 * * **`art/sculta/wheelchair.sculta`** owns every shape number. The wheel and
 *   caster radii, where each axle is and where the backrest's back is are all
 *   measured off the shipped `.glb` here, never typed again.
 * * **This file** owns colour, the pose a child sits in it with
 *   ({@link poseInWheelchair}) and how its wheels turn ({@link WheelchairHandle.roll}).
 * * **`art/models/kid.ts`** owns putting a child in it — `KidOptions.wheelchair`
 *   builds one under her root, and `KidHandle.wheelchair` hangs her bag on its
 *   back or takes it off again.
 *
 * ## Sat as she always is
 *
 * The chair is sized round the kid rig rather than the rig round the chair: her
 * hips stay at `KID_HIP_HEIGHT` and her body is never lifted, so every number
 * measured off her standing (eye height, the Rail Race's duck clearances, a
 * name label) is still true of her sitting in it. And it all fits inside her
 * collider (`PLAYER_RADIUS`, 0.62 m) and inside one Rail Race lane (1.10 m), so
 * no door, seat or gap she could get through on foot is too narrow for her now.
 *
 * ## The chair's bytes are a chunk of their own
 *
 * Its `.glb` is about 186 KB as it was packed then, and in `kid.ts`'s import graph it put
 * the boot set over `check:boot-chunk`'s budget. So, like the Sky Cruiser's car
 * (`world/coaster/cruiserCarModel.ts`), it is {@link WHEELCHAIR_GLB}: fetched
 * with the game by `main.ts`'s `loadGame()`, because a park's crowd has chairs
 * in it from the first frame, and by the character creator's preview the first
 * time she picks one there. Everything measured off it is read on first use,
 * and building a chair before it is here throws, saying so. Node builds the
 * park synchronously, so every headless builder provides it
 * (`scripts/lib/eagerInteriors.mts`).
 */
export const WHEELCHAIR_GLB = modelPart('the wheelchair', wheelchairUrl);

let readParts: Map<string, GlbPart> | null = null;

/** The chair's nodes, read from {@link WHEELCHAIR_GLB} the first time anything asks. */
function chairParts(): Map<string, GlbPart> {
  if (readParts) return readParts;
  const glb = WHEELCHAIR_GLB.loaded;
  if (!glb) {
    throw new Error(
      `wheelchair: ${WHEELCHAIR_GLB.name} has not loaded. main.ts's loadGame() fetches it with the game, the ` +
        "character creator's preview before it builds her in one, and a Node check through scripts/lib/eagerInteriors.mts.",
    );
  }
  const parts = readGlbParts(glb.bytes());
  for (const part of parts.values()) markShared(part.geometry);
  assertEveryNodeIsPainted(parts);
  readParts = parts;
  return parts;
}

/** What each still node is painted, and how thick its ink line is. */
const STILL_PARTS: Readonly<Record<string, { readonly colour: number; readonly outline: number }>> = {
  frame: { colour: PALETTE.markerSky, outline: 0.01 },
  footrest: { colour: PALETTE.markerSky, outline: 0.012 },
  grips: { colour: PALETTE.markerPink, outline: 0.01 },
  seat: { colour: PALETTE.stonePink, outline: 0.014 },
  back: { colour: PALETTE.stonePink, outline: 0.014 },
};

/**
 * The turning nodes, `<name>_0` on her right and `<name>_1` on her left — the
 * two placements of one shared mesh (`inst` in the `.sculta`), each node's
 * translation its own axle.
 */
const TURNING_PARTS: Readonly<Record<string, { readonly colour: number; readonly outline: number }>> = {
  tyre: { colour: PALETTE.ink, outline: 0.012 },
  wheel: { colour: PALETTE.markerLemon, outline: 0 },
  caster: { colour: PALETTE.ink, outline: 0.01 },
};

const SIDES = ['0', '1'] as const;

function part(name: string): GlbPart {
  const parts = chairParts();
  const found = parts.get(name);
  if (!found) {
    throw new Error(
      `wheelchair: '${name}' is not a node in wheelchair.glb. The file has: ${[...parts.keys()].sort().join(', ')}.`,
    );
  }
  return found;
}

/** Every node is painted: a node with no colour would ship grey. */
function assertEveryNodeIsPainted(parts: ReadonlyMap<string, GlbPart>): void {
  const known = new Set([
    ...Object.keys(STILL_PARTS),
    ...Object.keys(TURNING_PARTS).flatMap((name) => SIDES.map((side) => `${name}_${side}`)),
  ]);
  const unpainted = [...parts.keys()].filter((name) => !known.has(name));
  const missing = [...known].filter((name) => !parts.has(name));
  if (unpainted.length > 0 || missing.length > 0) {
    throw new Error(
      `wheelchair: the painting tables and wheelchair.glb disagree — unpainted nodes: ${unpainted.join(', ') || 'none'}; ` +
        `painted but absent: ${missing.join(', ') || 'none'}.`,
    );
  }
}

/** A node's bounds in the chair's frame: its vertices through its node transform. */
function boundsOf(name: string): Box3 {
  const { geometry, position, quaternion, scale } = part(name);
  const points = geometry.getAttribute('position');
  const box = new Box3();
  const v = new Vector3();
  for (let i = 0; i < points.count; i += 1) {
    box.expandByPoint(v.fromBufferAttribute(points, i).multiply(scale).applyQuaternion(quaternion).add(position));
  }
  return box;
}

/** Radius of a turning part, measured off its own geometry about its own axle. */
function radiusOf(name: string): number {
  const geometry = part(`${name}_0`).geometry;
  if (!geometry.boundingBox) geometry.computeBoundingBox();
  return geometry.boundingBox!.max.y; // flat-ok: the part's own frame, about its own axle
}

/** The big wheels' radius, to the outside of the tyre. */
export function wheelchairWheelRadius(): number {
  return radiusOf('tyre');
}
/** The little front wheels'. */
export function wheelchairCasterRadius(): number {
  return radiusOf('caster');
}

let backrestRearZ: number | undefined;
/**
 * **Where the back of the backrest is**, along her facing (her back is −Z). Her
 * bag hangs against this face — see `kid.ts`'s `KidHandle.wheelchair`.
 */
export function wheelchairBackrestRearZ(): number {
  backrestRearZ ??= boundsOf('back').min.z;
  return backrestRearZ;
}

/** The chair's own bounds, every node — what checks and the Rail Race's flat-bed size against. */
export function wheelchairBounds(): Box3 {
  return [...chairParts().keys()].map(boundsOf).reduce((all, box) => all.union(box), new Box3());
}

export interface WheelchairHandle {
  /** The chair. Hangs off a kid's `root`, so it stays still while her body bobs. */
  readonly root: Group;
  /**
   * Behind the backrest: where her bag hangs. A child of {@link root}, moved
   * back by `kid.ts` so the bag she wears sits against the backrest's back.
   */
  readonly bagMount: Group;
  /** Every drawn mesh of the chair — for whoever needs to tell its parts from hers. */
  readonly meshes: readonly Mesh[];
  /**
   * Turns the wheels to `rolled` metres travelled along her facing (backwards
   * is negative). Absolute, not a delta, so it never drifts.
   */
  roll(rolled: number): void;
}

const _spin = new Quaternion();
const _xAxis = new Vector3(1, 0, 0);

/** One turning node: its mesh, the turn it was placed with, and its radius. */
interface Turning {
  readonly node: Object3D;
  readonly rest: Quaternion;
  readonly radius: number;
}

/**
 * Builds one chair. The geometry is shared between every chair in the game
 * (`markShared`); the materials are this chair's own.
 */
export function createWheelchair(): WheelchairHandle {
  const root = new Group();
  root.name = 'wheelchair';
  const meshes: Mesh[] = [];

  const place = (name: string, colour: number, outline: number): Mesh => {
    const glb = part(name);
    const mesh = solid(new Mesh(glb.geometry, toonMaterial(colour)));
    mesh.name = `wheelchair.${name}`;
    mesh.position.copy(glb.position);
    mesh.quaternion.copy(glb.quaternion);
    mesh.scale.copy(glb.scale);
    if (outline > 0) addOutline(mesh, outline);
    root.add(mesh);
    meshes.push(mesh);
    return mesh;
  };

  for (const [name, { colour, outline }] of Object.entries(STILL_PARTS)) place(name, colour, outline);

  for (const [name, { colour, outline }] of Object.entries(TURNING_PARTS)) {
    for (const side of SIDES) place(`${name}_${side}`, colour, outline);
  }

  const bagMount = new Group();
  bagMount.name = 'wheelchair.bagMount';
  root.add(bagMount);

  return {
    root,
    bagMount,
    meshes,
    roll: wheelchairRoller((name) => root.getObjectByName(name)),
  };
}

/**
 * **Turns a chair's wheels**, wherever its nodes are: the chair
 * {@link createWheelchair} built, or a crowd child's skeleton copy of one
 * (`entities/npc/kidCrowd.ts`), whose stand-ins carry the same names. `find`
 * looks a node up by its mesh name (`wheelchair.tyre_0`, …); each node's turn
 * *now* is taken as its rest, so call this before anything has rolled it.
 *
 * The returned function takes metres rolled along her facing, absolute.
 */
export function wheelchairRoller(find: (name: string) => Object3D | undefined): (rolled: number) => void {
  const turning: Turning[] = [];
  for (const name of Object.keys(TURNING_PARTS)) {
    const radius = radiusOf(name);
    for (const side of SIDES) {
      const node = find(`wheelchair.${name}_${side}`);
      if (!node) throw new Error(`wheelchair: no 'wheelchair.${name}_${side}' to turn.`);
      turning.push({ node, rest: node.quaternion.clone(), radius });
    }
  }
  return (rolled: number): void => {
    // About the chair's own across axis, through each axle: forward is a
    // positive turn about +X (the top of the wheel goes forward). Turned
    // before the node's own placement turn, so the left wheel — placed half
    // a turn round — rolls the same way as the right.
    for (const wheel of turning) {
      _spin.setFromAxisAngle(_xAxis, rolled / wheel.radius);
      wheel.node.quaternion.copy(wheel.rest).premultiply(_spin);
    }
  };
}

// ---------------------------------------------------------------------------
// The pose
// ---------------------------------------------------------------------------

/** The joints {@link poseInWheelchair} writes — the player's model and a crowd rig alike. */
export interface WheelchairPoseTarget {
  readonly body: {
    position: { y: number };
    rotation: { x: number; z: number };
    scale: { set(x: number, y: number, z: number): unknown };
  };
  readonly head: { position: { y: number }; rotation: { x: number; z: number } };
  readonly leftArm: { rotation: { x: number; z: number } };
  readonly rightArm: { rotation: { x: number; z: number } };
  readonly leftLeg: { rotation: { x: number } };
  readonly rightLeg: { rotation: { x: number } };
}

/**
 * Her legs, forward over the seat's front edge and down to the footrest. Not
 * quite matching — ART_DIRECTION.md's "nothing is plumb".
 */
const LEG_LEFT = -1.0;
const LEG_RIGHT = -0.94;

/**
 * Her hands on the push rims: arms turned out just enough to reach them
 * (the rims sit inboard of the wheels, at her shoulders' width plus a hand).
 */
const ARM_OUT = 0.12;
/**
 * One push, as a swing of the arms about the shoulder: from the hands back on
 * the rims ({@link PUSH_BACK}) to the hands forward ({@link PUSH_FORWARD}).
 * Measured against the rig so the hand stays on the rim all the way: the
 * shoulder is 0.72 m up, the arm 0.32 m, and the rims 0.25 m round axles
 * 0.30 m up and 8 cm behind her — at these two angles the hand is 0.19 m and
 * 0.30 m from the axle, both on the rim within a hand's width.
 */
const PUSH_BACK = 0.6;
const PUSH_FORWARD = -0.6;
/** Where her hands rest on the rims while she is still. */
const PUSH_REST = 0.05;

/** How far she leans into a push, and how far back a wheelie tips the chair. */
const PUSH_LEAN = 0.1;
const WHEELIE = 0.32;

export interface WheelchairPose {
  /** The push cycle's phase, radians: one push per turn. Her walk phase. */
  readonly phase: number;
  /** 0 still, 1 at full speed: how much of a push she is giving. Her gait. */
  readonly gait: number;
  /** Idle breathing, metres. */
  readonly breathe: number;
  /** The head's resting height — `CharacterModel.headHeight` or the crowd rig's own. */
  readonly headHeight: number;
}

/**
 * **A child sat in her chair, pushing.** One owner for the player, the
 * character creator's preview and the crowd, as `ridePose.ts` is for a rider.
 *
 * Writes a complete pose, not a patch, over whatever the walk cycle left:
 * the body still (no bob, no squash, no sway), the legs forward, both arms
 * pushing together on the rims in time with her speed, and a little lean into
 * each push. The hop's wheelie is {@link tipWheelie}, separately, because it
 * turns her whole model and a crowd child's root is her place in the world.
 */
export function poseInWheelchair(target: WheelchairPoseTarget, pose: WheelchairPose): void {
  const { phase, gait, breathe, headHeight } = pose;
  // 0 with the hands back, 1 with them forward: an even push and return.
  const stroke = 0.5 - 0.5 * Math.cos(phase);
  const swing = lerp(PUSH_REST, lerp(PUSH_BACK, PUSH_FORWARD, stroke), Math.min(1, gait * 1.4));

  target.body.position.y = breathe;
  target.body.scale.set(1, 1, 1);
  target.body.rotation.x = -PUSH_LEAN * stroke * gait;
  target.body.rotation.z = 0;
  target.head.position.y = headHeight;
  target.head.rotation.z = 0;
  target.head.rotation.x = 0.04 * stroke * gait + breathe * 2;

  target.leftArm.rotation.x = swing;
  target.rightArm.rotation.x = swing;
  target.leftArm.rotation.z = -ARM_OUT;
  target.rightArm.rotation.z = ARM_OUT;
  sitLegsInWheelchair(target);
}

/**
 * Her legs as they rest in the chair, feet on the footrest — on their own for
 * a pose that owns everything else (the Rail Race's, on the flat-bed).
 */
export function sitLegsInWheelchair(target: Pick<WheelchairPoseTarget, 'leftLeg' | 'rightLeg'>): void {
  target.leftLeg.rotation.x = LEG_LEFT;
  target.rightLeg.rotation.x = LEG_RIGHT;
}

/** The big wheels' axle, in the chair's frame (both share one height and depth). */
function axle(): Vector3 {
  return part('tyre_0').position;
}

/**
 * **A cheerful wheelie**, for a hop: the whole of her, chair and all, tipped
 * back by `amount` (0 on the ground, 1 at the top of a hop), turned about the
 * big wheels' axle so their tyres stay where they were and the casters lift.
 *
 * Written onto `root`, the model's own root inside the player's oriented group
 * — `root` turns about her feet, so it is moved by however far that turn would
 * have carried the axle. Zero puts `root` back exactly at rest.
 */
export function tipWheelie(
  root: { rotation: { x: number }; position: { y: number; z: number } },
  amount: number,
): void {
  const tip = -WHEELIE * amount;
  const at = axle();
  root.rotation.x = tip;
  const c = Math.cos(tip);
  const s = Math.sin(tip);
  root.position.y = at.y - (at.y * c - at.z * s);
  root.position.z = at.z - (at.y * s + at.z * c);
}

/** How much of a flying child's lean her chair takes: she is sat in it, all in one piece. */
const CHAIR_LEAN = 0.6;
/** The middle of her in her chair, metres over the ground: what she leans about. */
const CHAIR_MIDDLE = 0.8;

/** **Her and her chair leant as one**, flying: `pitch` forwards and `roll` to her right, radians. Onto `root`, after {@link tipWheelie}. */
export function leanWheelchair(root: { rotation: { x: number; z: number }; position: { x: number; y: number; z: number } }, pitch: number, roll: number): void {
  const x = pitch * CHAIR_LEAN;
  const z = roll * CHAIR_LEAN;
  root.rotation.x += x;
  root.rotation.z = z;
  root.position.x = Math.sin(z) * CHAIR_MIDDLE;
  root.position.y += (1 - Math.cos(x) * Math.cos(z)) * CHAIR_MIDDLE;
  root.position.z -= Math.sin(x) * CHAIR_MIDDLE;
}
