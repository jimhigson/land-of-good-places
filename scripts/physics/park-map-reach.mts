/**
 * **The park map's "can she walk there?", asked of the physics world** (#891).
 *
 * `ParkMap.isReachable` now asks whether her body rests on the floor under a
 * tapped point, clear of everything but people (`Physics.restsAt`), and
 * `ParkMap.floorAt` finds that floor by a ray down. This lays a 2 m grid over
 * the real seed-5 park and asks both of every point, through `ParkMap`'s own
 * methods, then reads the answers against what is there:
 *
 * - **Open lawn says yes.** A control, first: the lattice must find plenty of
 *   it, or every "no" below is a map that refuses everything.
 * - **Every yes is somewhere her body stays.** A body her size is let go a
 *   hand over the floor at every point said yes, and the physics stepped for
 *   half a second: it must come to rest within {@link STAYS} of where it was
 *   let go, in plan — not pushed out of something it was put in, not slid
 *   off something it cannot stand on.
 * - **Every tree and lamp post says no**, asked at the middle of its foot —
 *   taken from the physics world's own colliders, never from the map.
 * - **Nothing closer to the park's edge than she is wide says yes** — the
 *   edge from the boundary itself (`PARK_BOUNDARY.distanceToEdge`).
 *
 * `--mutate=blind` makes the map's physics question always yes: it must go red.
 */
import '../headless-canvas.mjs';
import { Quaternion, Vector3 } from 'three';
import { buildHeadlessPark, quietly } from '../park-harness.mts';
import { ParkMap } from '../../src/ui/ParkMap.ts';
import { PLAYER_RADIUS } from '../../src/core/constants.ts';
import { KID_HEIGHT } from '../../src/art/models/kidHeight.ts';
import { terrainHeight } from '../../src/world/terrain.ts';
import { PARK_BOUNDARY } from '../../src/world/boundary.ts';
import { CrowdBody } from '../../src/entities/npc/crowdBody.ts';

const BLIND = process.argv.includes('--mutate=blind');
const STEP = 2;
/**
 * How far in plan a body let go at a yes may end from where it was let go,
 * metres. A body put inside something is pushed out of it by the depth it was
 * in; one set on a rounded top (a bush she steps up onto) slides a little way
 * off it, up to 0.29 m on seed 5 — somewhere she still walks to.
 */
const STAYS = 0.35;
/** Frames a let-go body is stepped for: half a second at 60 Hz. */
const SETTLE_FRAMES = 30;

const park = quietly(() => buildHeadlessPark());
const { world } = park;
const physics = world.physics;
// The crowd's bodies would get in the probe's way; the question is about the park.
world.npcs.dispose();
if (BLIND) physics.restsAt = (() => ({ x: 0, y: 0, z: 0, floor: null })) as unknown as typeof physics.restsAt;

// `ParkMap`'s own methods, on a map with no screen: its questions need only the world.
const map = Object.create(ParkMap.prototype) as Record<string, unknown>;
map['deps'] = { world };
map['onBuildingGround'] = (): null => null;
const floorAt = (ParkMap.prototype as unknown as Record<string, (...a: number[]) => number>)['floorAt']!.bind(map);
const isReachable = (ParkMap.prototype as unknown as Record<string, (...a: number[]) => boolean>)['isReachable']!.bind(map);

const her = { radius: PLAYER_RADIUS, height: KID_HEIGHT };

const DT = 1 / 60;
const probe = new CrowdBody(physics, her, 'park map probe');
probe.setEnabled(false);
let worstMoved = 0;
let asked = 0;
let yes = 0;
const failures: string[] = [];
const { minX, maxX, minZ, maxZ } = PARK_BOUNDARY.extent;
for (let x = minX; x <= maxX; x += STEP) {
  for (let z = minZ; z <= maxZ; z += STEP) {
    if (!PARK_BOUNDARY.contains(x, z)) continue;
    const ground = terrainHeight(x, z);
    const y = floorAt(x, z, ground);
    asked += 1;
    if (!isReachable(x, y, z)) continue;
    yes += 1;
    if (PARK_BOUNDARY.distanceToEdge(x, z) < PLAYER_RADIUS) {
      failures.push(`(${x.toFixed(1)}, ${z.toFixed(1)}) said yes ${PARK_BOUNDARY.distanceToEdge(x, z).toFixed(2)} m from the park's edge`);
    }
    // Independently: her body, let go a hand over that floor, stays there.
    probe.setEnabled(true);
    probe.hold(x, y + 0.1, z);
    for (let frame = 0; frame < SETTLE_FRAMES; frame += 1) {
      probe.walk(0, 0, DT);
      physics.step(DT);
    }
    const moved = Math.hypot(probe.feet.x - x, probe.feet.z - z);
    worstMoved = Math.max(worstMoved, moved);
    if (moved > STAYS) {
      const under = physics.groundBelow(x, y + 0.3, z, 0.6);
      failures.push(`(${x.toFixed(1)}, ${z.toFixed(1)}) said yes on ${under ? physics.infoOf(under.collider)?.what : 'nothing'}, but her body let go there ended ${moved.toFixed(2)} m away`);
    }
    probe.setEnabled(false);
  }
}

// Every tree and lamp post, from the physics world's own colliders, never the map's.
let trunks = 0;
let trunkYes = 0;
const posts: { x: number; z: number; what: string }[] = [];
interface RawCollider {
  translation(): { x: number; y: number; z: number };
  rotation(): { x: number; y: number; z: number; w: number };
  shape: { vertices?: Float32Array };
}
const turn = new Quaternion();
const corner = new Vector3();
(physics as unknown as { world: { forEachCollider: (f: (c: RawCollider) => void) => void } }).world.forEachCollider((collider) => {
  const what = physics.infoOf(collider as never)?.what;
  if (what !== 'tree' && what !== 'lamp post') return;
  // Its middle in plan: the middle of its lowest tenth (the trunk, the post's
  // foot), from its own hull's points — a baked hull's translation is the origin.
  const vertices = collider.shape.vertices;
  if (!vertices) return;
  const at = collider.translation();
  const r = collider.rotation();
  turn.set(r.x, r.y, r.z, r.w);
  const points: Vector3[] = [];
  for (let i = 0; i < vertices.length; i += 3) {
    points.push(corner.set(vertices[i]!, vertices[i + 1]!, vertices[i + 2]!).applyQuaternion(turn).add(at).clone());
  }
  const lowest = Math.min(...points.map((p) => p.y));
  const highest = Math.max(...points.map((p) => p.y));
  const foot = points.filter((p) => p.y <= lowest + (highest - lowest) * 0.1);
  const xs = foot.map((p) => p.x);
  const zs = foot.map((p) => p.z);
  const x = (Math.min(...xs) + Math.max(...xs)) / 2;
  const z = (Math.min(...zs) + Math.max(...zs)) / 2;
  // Only a piece standing on the ground: a lamp's lantern is a hull of its
  // own, hung over the path, and the path under it is somewhere she walks.
  if (lowest > terrainHeight(x, z) + 0.3) return;
  posts.push({ x, z, what });
});
for (const post of posts) {
  if (!PARK_BOUNDARY.contains(post.x, post.z)) continue;
  trunks += 1;
  const y = floorAt(post.x, post.z, terrainHeight(post.x, post.z));
  if (isReachable(post.x, y, post.z)) {
    trunkYes += 1;
    if (trunkYes <= 5) failures.push(`the ${post.what} at (${post.x.toFixed(1)}, ${post.z.toFixed(1)}) said yes`);
  }
}

console.log(`park-map-reach: asked ${asked} points on a ${STEP} m grid: ${yes} yes, the furthest a body let go at one moved ${worstMoved.toFixed(3)} m (allowed ${STAYS}); ${trunks} trees and lamp posts asked at their middles, ${trunkYes} yes`);
if (yes < asked * 0.4) failures.push(`control: only ${yes} of ${asked} points are walkable — a map that refuses everything`);
if (trunks < 50) failures.push(`control: only ${trunks} trees and lamp posts found to ask about`);
if (failures.length) {
  for (const failure of failures) console.error(`  FAIL ${failure}`);
  console.error(`park-map-reach FAILED (${failures.length})`);
  process.exit(1);
}
console.log('park-map-reach OK');
