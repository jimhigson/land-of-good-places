import { InstancedMesh, Mesh, Quaternion, Raycaster, Vector3, type Object3D } from 'three';
import type { AssetHandle } from '../../art/style/asset';
import { PET_SPOTS, type Room } from './room';
import type { Shot, View } from './shots';
import { ease, swell, type Flight } from './timetable';

/**
 * **A bit for each of her pets** (Jim, 29 Dec 2026: *"if the user has a pet,
 * they should also get some of the cookie and other consolation food"*). It
 * flies over to its mouth, is held there, and is less after each bite.
 */

/** What each kind's face is painted on: its mouth is a third of the way up that. One with none of these, a plush star, is all face. */
const FACE = /^(ripika\.skull|pet\.critter-head|pet\.puff-ball|rr-snake-head|bakedFace)$/;
const MOUTH_UP = 0.33;
/** How big it is after each bite. */
const LEFT = [1, 0.72, 0.46, 0] as const;

/** The last picture is of her pets alone: what stands in front of them is put away for it by the stage. `level`: how high the floor is. */
export function endOnPets(shots: readonly Shot[], pets: number, from: number, level = 0): readonly Shot[] {
  if (pets === 0) return shots;
  const spots = PET_SPOTS.slice(0, pets);
  const xs = spots.map(([x]) => x);
  const [left, right] = [Math.min(...xs), Math.max(...xs)];
  const view: View = { at: [(left + right) / 2, level + 1.5, spots.reduce((sum, [, z]) => sum + z, 0) / pets], wide: right - left + 1.8, tall: 2.4 + (pets - 1) * 0.25, round: 0, up: 0.1 };
  return [...shots.filter((shot) => shot.from < from), { from, start: { ...view, wide: view.wide + 0.2, tall: view.tall + 0.2 }, end: view }];
}

export interface Mouth {
  /** What it is on, and moves with. */
  readonly on: Object3D;
  /** The front of it, in that one's own frame. */
  readonly at: Readonly<Vector3>;
  /** From that one's own frame to the head's, whose +Z is out of its face. */
  readonly ahead: Quaternion;
  /** How far out from there the front of the face is, metres, this far across and up; -Infinity where there is none. */
  front(across: number, up: number): number;
}

/** How big it is drawn, corner to corner, metres. */
function sizeOf(mesh: Mesh): number {
  mesh.geometry.computeBoundingBox();
  const { min, max } = mesh.geometry.boundingBox!.clone().applyMatrix4(mesh.matrixWorld);
  return min.distanceTo(max);
}

/** Where a pet's mouth is, on the front of what is drawn there. It must be facing +Z, and not have moved when `front` is asked. */
export function mouthOf({ root }: AssetHandle): Mouth {
  root.updateWorldMatrix(true, true);
  const meshes: Mesh[] = [];
  let face: Mesh | null = null;
  root.traverse((object) => {
    // Not a snake's coils: they are never where they were.
    if (!(object instanceof Mesh) || object instanceof InstancedMesh || !object.visible) return;
    meshes.push(object);
    if (!face && FACE.test(object.name)) face = object;
  });
  const on = (face as Mesh | null) ?? meshes.reduce((most, mesh) => (sizeOf(mesh) > sizeOf(most) ? mesh : most));
  on.geometry.computeBoundingBox();
  const { min, max } = on.geometry.boundingBox!.clone().applyMatrix4(on.matrixWorld);
  const from = new Vector3((min.x + max.x) / 2, min.y + (max.y - min.y) * MOUTH_UP, max.z + 3); // flat-ok: a story's own flat room, off the planet
  const ray = new Raycaster();
  const front = (across: number, up: number): number => {
    ray.ray.origin.copy(from).add(corner.set(across, up, 0));
    ray.ray.direction.set(0, 0, -1);
    return ray.intersectObjects(meshes, false)[0]?.point.z ?? -Infinity;
  };
  const z = front(0, 0);
  return { on, at: on.worldToLocal(from.clone().setZ(z)), ahead: on.getWorldQuaternion(new Quaternion()).invert(), front: (across, up) => front(across, up) - z };
}

/** The back of `bit` as it is held, a grid of points on it, about its middle. */
function backOf(bit: Object3D, held: Quaternion): readonly Readonly<Vector3>[] {
  bit.position.set(0, 0, 0);
  bit.quaternion.copy(held);
  bit.updateWorldMatrix(false, true);
  const meshes = bit.children.filter((child) => child instanceof Mesh);
  const back: Vector3[] = [];
  const ray = new Raycaster();
  for (let x = -5; x <= 5; x += 1) {
    for (let y = -5; y <= 5; y += 1) {
      ray.ray.origin.set(x * 0.025, y * 0.025, -2);
      ray.ray.direction.set(0, 0, 1);
      const hit = ray.intersectObjects(meshes, false)[0];
      if (hit) back.push(hit.point);
    }
  }
  return back;
}

export interface Shared {
  /**
   * Everything where it is at `at`. `from` says where a bit is before it goes,
   * and `shown` how much of it is there by then. After the pets have been posed.
   */
  pose(at: number, from: (into: Vector3, turn: Quaternion) => void, shown: number): void;
  /** How much they are chewing, 0 to 1. */
  chewing(at: number): number;
}

export interface Sharing {
  /** One of `keebDinner.glb`'s or `keebStories.glb`'s: its origin in its middle. */
  readonly name: string;
  readonly size: number;
  /** When the `i`th goes over. */
  readonly flight: (i: number) => Flight;
  /** Three. */
  readonly bites: readonly number[];
  /** How it is held: turned from lying flat, radians, its top towards us. */
  readonly tipped: number;
}

const X = new Vector3(1, 0, 0);
const corner = new Vector3();
const start = new Vector3();
const startTurn = new Quaternion();
const end = new Vector3();
const out = new Vector3();
const turn = new Quaternion();
const facing = new Quaternion();

export function shareOut(room: Room, pets: readonly AssetHandle[], { name, size, flight, bites, tipped }: Sharing): Shared {
  const held = new Quaternion().setFromAxisAngle(X, tipped);
  let back: readonly Readonly<Vector3>[] | null = null;
  const shares = pets.map((pet, i) => {
    const mouth = mouthOf(pet);
    const bit = room.put(name, 0, 0, 0);
    back ??= backOf(bit, held);
    // Up against its face and no nearer, for each size it is.
    const off = LEFT.map((left) => Math.max(...back!.map(({ x, y, z }) => mouth.front(x * left * size, y * left * size) - z * left * size)));
    return { pet, mouth, bit, off, flight: flight(i) };
  });
  return {
    pose(at, from, shown) {
      const eaten = bites.filter((bite) => at >= bite).length;
      for (const [i, { pet, mouth, bit, off, flight: over }] of shares.entries()) {
        // One is there to be seen; the others come out from behind it.
        bit.visible = eaten < bites.length && (i === 0 ? shown > 0 : at > over.from);
        if (!bit.visible) continue;
        const u = ease(at, over.from, over.to);
        const left = LEFT[eaten]! * size;
        bit.scale.setScalar(u < 1 ? shown * (1 + (size - 1) * u) : left);
        from(start, startTurn);
        pet.root.updateWorldMatrix(true, true);
        mouth.on.getWorldQuaternion(facing).multiply(mouth.ahead);
        out.set(0, 0, 1).applyQuaternion(facing);
        mouth.on.localToWorld(end.copy(mouth.at)).addScaledVector(out, off[eaten]!);
        bit.position.lerpVectors(start, end, u);
        // Up over everybody, and in from the front.
        bit.position.y += Math.sin(u * Math.PI) * 1.2;
        bit.position.addScaledVector(out, Math.sin(u * Math.PI) * 0.2);
        bit.quaternion.slerpQuaternions(startTurn, turn.multiplyQuaternions(facing, held), u);
      }
    },
    chewing: (at) => (shares.length === 0 ? 0 : swell(at, bites[0]! - 0.1, bites.at(-1)! + 0.7, 0.15)),
  };
}
