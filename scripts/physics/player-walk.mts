/**
 * **Her, on her body, in the real park** (#891): the game's own `Player`,
 * driven frame by frame through `Player.update` and the physics step, exactly
 * as `Game.tick` runs them.
 *
 * Walks: across open ground (she must stay on it, at walking speed), a hop
 * on the spot (apex), and at the boundary wall (she must stop at it).
 */
import '../headless-canvas.mjs';
import { Vector3 } from 'three';
import { buildHeadlessPark, quietly } from '../park-harness.mts';
import { IsoCamera } from '../../src/core/IsoCamera.ts';
import { Player } from '../../src/entities/Player.ts';
import { JUMP_APEX_HEIGHT } from '../../src/entities/Player.ts';
import { altitudeAt, terrainHeight } from '../../src/world/terrain.ts';
import { PLAYER_MAX_SPEED } from '../../src/core/constants.ts';
import { PARK_BOUNDARY } from '../../src/world/boundary.ts';
import { boundsOf } from './lib/physicsSolids.mts';

const park = quietly(() => buildHeadlessPark());
const physics = park.world.physics;
physics.flush();
const camera = new IsoCamera();
const input = {
  moveX: 0, moveY: 0, manualMoveActive: false, sprint: false, jump: false, jumpPressed: false,
  isDown(a: string) { return (a === 'sprint' && this.sprint) || (a === 'jump' && this.jump); },
  justPressed(a: string) { return a === 'jump' && this.jumpPressed; },
  setNavigationMove() {}, setNavigationSprint() {},
};
const player = quietly(() => new Player(park.world.physics, camera, new Vector3(0, 0, 0)));
let elapsed = 0;
let frame = 0;
function step(dt: number, dirX: number, dirZ: number, jump = false): void {
  const length = Math.hypot(dirX, dirZ);
  if (length > 1e-9) {
    const r = camera.right, f = camera.forward;
    const ux = dirX / length, uz = dirZ / length;
    const det = r.x * f.z - f.x * r.z;
    input.moveX = (ux * f.z - f.x * uz) / det;
    input.moveY = (r.x * uz - ux * r.z) / det;
  } else { input.moveX = 0; input.moveY = 0; }
  input.jump = jump; input.jumpPressed = jump;
  elapsed += dt; frame += 1;
  player.update({ dt, elapsed, input, playerPosition: player.position, cameraForward: camera.forward, frame } as never);
  physics.step();
}
const DT = 1 / 60;
const p = player.position;
const report = (label: string) => console.log(`${label.padEnd(28)} (${p.x.toFixed(2)}, ${p.y.toFixed(3)}, ${p.z.toFixed(2)}) altitude ${altitudeAt(p.x, p.y, p.z).toFixed(3)} airborne ${player.isAirborne}`);

// 1. Walk 3 s along +X over open ground: from the first spot on a ring round
// the plaza where her body, swept 25 m along +X a step's height up, meets
// nothing but the ground. (The park's middle is the fountain, solid since
// #891, so a walk from (0, 0) measured the basin wall.)
const R = physics.R;
physics.stepWorld();
let open: { x: number; z: number } | null = null;
for (let i = 0; i < 72 && !open; i += 1) {
  const a = (i / 72) * Math.PI * 2;
  const x = Math.cos(a) * 25;
  const z = Math.sin(a) * 25;
  const y = terrainHeight(x, z) + 0.65 + 1.06;
  const hit = physics.world.castShape(
    { x, y, z }, { x: 0, y: 0, z: 0, w: 1 }, { x: 1, y: 0, z: 0 }, new R.Capsule(0.44, 0.62), 0, 25, true,
    R.QueryFilterFlags.EXCLUDE_SENSORS, undefined, undefined, undefined,
    (c) => physics.infoOf(c)?.what !== 'ground' && !/^(child|companion): /.test(physics.infoOf(c)?.what ?? ''),
  );
  if (hit) continue;
  // …and open sky over it, for the hop: her body swept 2 m straight up.
  const overhead = physics.world.castShape(
    { x, y, z }, { x: 0, y: 0, z: 0, w: 1 }, { x: 0, y: 1, z: 0 }, new R.Capsule(0.44, 0.62), 0, 2, true,
    R.QueryFilterFlags.EXCLUDE_SENSORS, undefined, undefined, undefined,
    (c) => physics.infoOf(c)?.what !== 'ground',
  );
  if (!overhead) open = { x, z };
}
if (!open) throw new Error('no clear 25 m run along +x, open overhead, from the ring round the plaza');
player.teleport(open.x, open.z, Math.PI / 2);
for (let i = 0; i < 30; i += 1) step(DT, 0, 0);
report(`stood at (${open.x.toFixed(1)}, ${open.z.toFixed(1)})`);

// 2. A hop on the spot, there: open sky over her.
const base = altitudeAt(p.x, p.y, p.z);
let apex = 0;
step(DT, 0, 0, true);
for (let i = 0; i < 90; i += 1) { step(DT, 0, 0); apex = Math.max(apex, altitudeAt(p.x, p.y, p.z) - base); }
report('after a hop');
console.log(`  apex ${apex.toFixed(3)} m (the game's jump: ${JUMP_APEX_HEIGHT.toFixed(3)} m)`);

const x0 = p.x;
let maxAlt = -Infinity, minAlt = Infinity;
for (let i = 0; i < 180; i += 1) {
  step(DT, 1, 0);
  const a = altitudeAt(p.x, p.y, p.z);
  if (i > 30) { maxAlt = Math.max(maxAlt, a); minAlt = Math.min(minAlt, a); }
}
report('walked 3 s along +x');
console.log(`  distance ${(p.x - x0).toFixed(2)} m (walk speed ${PLAYER_MAX_SPEED} m/s → ~${(PLAYER_MAX_SPEED * 3).toFixed(1)} m); altitude over terrain while walking ${minAlt.toFixed(3)}..${maxAlt.toFixed(3)}`);


// 3. Walk at the boundary wall from inside the park, along the first pillar's bearing.
let wall: { x: number; z: number } | null = null;
park.world.physics.world.forEachCollider((c) => {
  if (wall || park.world.physics.infoOf(c)?.what !== 'boundary wall') return;
  // The middle of its bounds: a stretch of stone is a hull of world-placed corners, translated nowhere.
  const bounds = boundsOf(R, c);
  if (bounds) wall = { x: (bounds.min.x + bounds.max.x) / 2, z: (bounds.min.z + bounds.max.z) / 2 };
});
const w = wall!;
const d = Math.hypot(w.x, w.z);
const ux = w.x / d, uz = w.z / d;
player.teleport(w.x - ux * 6, w.z - uz * 6);
for (let i = 0; i < 20; i += 1) step(DT, 0, 0);
report('6 m inside the wall');
let nearest = Infinity;
for (let i = 0; i < 240; i += 1) {
  step(DT, ux, uz);
  nearest = Math.min(nearest, PARK_BOUNDARY.distanceToEdge(p.x, p.z));
}
report('walked 4 s at the wall');
console.log(`  closest she came to the park's edge: ${nearest.toFixed(2)} m (negative = outside); now ${PARK_BOUNDARY.distanceToEdge(p.x, p.z).toFixed(2)} m, she started 6 m in`);
// The put-down at (0, 0): where did the teleport put her, before any frame?
player.teleport(0, 0, 0);
report('teleport (0, 0), no frame');

// 4. Walk at a child of the crowd: everybody is solid.
let child: { x: number; y: number; z: number; name: string } | null = null;
physics.world.forEachCollider((c) => {
  const what = physics.infoOf(c)?.what ?? '';
  const at = c.translation();
  // One standing in the park, well in from its edge (some arrive by bus, outside it).
  if (!child && what.startsWith('child: ') && PARK_BOUNDARY.distanceToEdge(at.x, at.z) > 8) child = { ...at, name: what };
});
const k = child!;
player.teleport(k.x - 5, k.z);
for (let i = 0; i < 20; i += 1) step(DT, 0, 0);
let closest = Infinity;
for (let i = 0; i < 120; i += 1) {
  step(DT, k.x - p.x, k.z - p.z);
  closest = Math.min(closest, Math.hypot(p.x - k.x, p.z - k.z));
}
report(`walked 2 s at ${k.name}`);
console.log(`  closest her middle came to hers: ${closest.toFixed(2)} m (her radius + a child's: ${(0.62 + 0.5).toFixed(2)} m)`);

// 5. Put down inside the boundary wall: she must come out where her body fits.
player.teleport(w.x, w.z);
// The deepest anything overlaps her body as it stands (her own collider, posed along her up).
const body = (player as unknown as { body: { collider: import('@dimforge/rapier3d-compat').Collider } }).body;
let deepest = 0;
physics.world.forEachCollider((c) => {
  if (c.handle === body.collider.handle || !c.isEnabled()) return;
  const contact = body.collider.contactCollider(c, 0);
  if (contact) deepest = Math.min(deepest, contact.distance);
});
const fits = deepest > -0.005;
report('teleported onto the wall');
console.log(`  moved ${Math.hypot(p.x - w.x, p.z - w.z).toFixed(2)} m from the wall's middle; deepest overlap ${(-deepest).toFixed(4)} m; her body clear there: ${fits}`);

// 5b. Control: her body stood in the wall's middle on the terrain, no put-down: the measure must see it.
{
  const raw = (player as unknown as { body: { place(x: number, y: number, z: number): void; collider: import('@dimforge/rapier3d-compat').Collider } }).body;
  raw.place(w.x, terrainHeight(w.x, w.z), w.z);
  let worst = 0;
  physics.world.forEachCollider((c) => {
    if (c.handle === raw.collider.handle || !c.isEnabled()) return;
    const contact = raw.collider.contactCollider(c, 0);
    if (contact) worst = Math.min(worst, contact.distance);
  });
  console.log(`  control (body stood in the wall, no put-down): deepest overlap ${(-worst).toFixed(3)} m`);
}
