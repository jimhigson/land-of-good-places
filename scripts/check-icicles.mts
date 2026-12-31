import { InstancedMesh, Matrix4, Quaternion, Vector3 } from 'three';
import { KID_HEIGHT } from '../src/art/models/kidHeight.ts';
import { TALLEST_CHILD_HEIGHT } from '../src/art/models/kid.ts';
import { CAMERA_FACING_YAW } from '../src/core/constants.ts';
import { EAVES, growIcicles } from '../src/world/icicles.ts';
import { eaves } from '../src/world/snowOnTops.ts';
import { spaceAt, SPACE_GARDEN } from '../src/world/spaces.ts';
import { terrainHeight } from '../src/world/terrain.ts';
import { upFor } from '../src/world/up.ts';
import { buildHeadlessPark, quietly } from './park-harness.mts';

/**
 * **`check:icicles` — they hang in snow and not in the dry, and nobody walks
 * into one** (`src/world/icicles.ts`), measured on the matrices they are drawn with.
 *
 * - Dry: not drawn. In snow: drawn, from each kind of place there is. Half way:
 *   shorter. When it is gone: not drawn.
 * - From every tip a line straight down goes at least a child's height and her
 *   hat's, or under a ride's platform a bare-headed child's, before it meets
 *   anything she could stand on.
 * - Far from her, none.
 */
const { world } = quietly(() => buildHeadlessPark());
for (const root of world.parkRoots) root.updateMatrixWorld(true);
quietly(() => world.letSnowSettle());
const complaints: string[] = [];
const her = new Vector3();
const frame = (lying: number): InstancedMesh | null => growIcicles(world, { dt: 1 / 60, elapsed: 0, frame: 0, playerPosition: her } as never, lying, eaves);
let mesh: InstancedMesh | null = null;
for (let i = 0; i < 100_000 && !mesh; i += 1) mesh = frame(0);
if (!mesh) throw new Error('check:icicles: they were never hung');
if (mesh.visible) complaints.push('they are drawn in the dry');

const matrix = new Matrix4();
const at = new Vector3();
const turn = new Quaternion();
const size = new Vector3();
/** Every one of them that is drawn, wherever she has to be to see it. */
function all(lying: number): Map<string, { at: Vector3; long: number; tip: Vector3; faces: number }> {
  const found = new Map<string, { at: Vector3; long: number; tip: Vector3; faces: number }>();
  for (const x of [-100, -50, 0, 50, 100]) for (const z of [-100, -50, 0, 50, 100]) {
    if (spaceAt(x, z) !== SPACE_GARDEN) continue;
    her.set(x, terrainHeight(x, z), z);
    frame(0);
    frame(lying);
    for (let i = 0; mesh!.visible && i < mesh!.count; i += 1) {
      mesh!.getMatrixAt(i, matrix);
      matrix.decompose(at, turn, size);
      const up = upFor(at.x, at.y, at.z);
      const facing = Math.abs(new Vector3(0, 0, 1).applyQuaternion(turn).dot(new Vector3(Math.sin(CAMERA_FACING_YAW), 0, Math.cos(CAMERA_FACING_YAW))));
      found.set(at.toArray().map((v) => v.toFixed(2)).join(), { at: at.clone(), long: size.y, tip: at.clone().addScaledVector(up, -size.y), faces: facing });
    }
  }
  return found;
}
const full = all(1);
const half = all(0.5);
her.set(0, 0, 0);
frame(0);
if (mesh.visible) complaints.push('the snow is gone and they are still drawn');

const total = (some: ReturnType<typeof all>): number => [...some.values()].reduce((sum, { long }) => sum + long, 0);
if (full.size < 25) complaints.push(`only ${full.size} hang in the whole park in snow`);
if (!(total(half) > 0 && total(half) < 0.7 * total(full))) complaints.push(`half the snow, and they are ${total(half).toFixed(1)} m long in all, of ${total(full).toFixed(1)} m`);

let lowest = Infinity;
for (const { at: from, long, tip, faces } of full.values()) {
  const up = upFor(tip.x, tip.y, tip.z);
  const where = `the one at ${from.toArray().map((v) => v.toFixed(1)).join(', ')}, ${long.toFixed(2)} m long,`;
  const room = world.physics.stillBelow(tip.x, tip.y, tip.z, -up.x, -up.y, -up.z, 40) ?? 0;
  lowest = Math.min(lowest, room);
  if (room < KID_HEIGHT + 0.2) complaints.push(`${where} ends ${room.toFixed(2)} m over what is under it, and a child is ${KID_HEIGHT} m`);
  if (faces < 0.3) complaints.push(`${where} is on an edge that faces away from the camera`);
}
// Where a child in the tallest hat goes: the porch and the stations.
const places = new Map<number, number>();
for (const root of world.parkRoots) root.traverse((object) => {
  EAVES.forEach(({ on }, i) => {
    if (!on.test(object.name)) return;
    const box = object as InstancedMesh;
    box.geometry.computeBoundingBox();
    const local = new Matrix4().copy(object.matrixWorld).invert();
    for (const { at: from, tip } of full.values()) {
      if (!box.geometry.boundingBox!.clone().expandByScalar(0.3).containsPoint(from.clone().applyMatrix4(local))) continue;
      places.set(i, (places.get(i) ?? 0) + 1);
      const up = upFor(tip.x, tip.y, tip.z);
      const room = world.physics.stillBelow(tip.x, tip.y, tip.z, -up.x, -up.y, -up.z, 40) ?? 0;
      if (/entablature|station-canopy/.test(object.name) && room < TALLEST_CHILD_HEIGHT) complaints.push(`${object.name}: a tip is ${room.toFixed(2)} m over the ground, and the tallest child in her hat is ${TALLEST_CHILD_HEIGHT} m`);
    }
  });
});
EAVES.forEach(({ on }, i) => {
  if (!places.has(i)) complaints.push(`none hang from ${on}`);
});

if (complaints.length > 0) {
  console.error(`check:icicles: FAILED, ${complaints.length}\n${complaints.slice(0, 30).map((one) => `  - ${one}`).join('\n')}`);
  process.exit(1);
}
const triangles = ((mesh.geometry.index?.count ?? mesh.geometry.getAttribute('position').count) / 3) * full.size;
console.log(`check:icicles: ${full.size} clusters in the park, ${triangles} triangles if all were drawn, in one draw; none in the dry; the lowest tip is ${lowest.toFixed(2)} m over what is under it.`);
process.exit(0);
