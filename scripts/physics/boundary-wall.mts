/**
 * **The park's boundary wall: what it costs to draw, and whether she can walk
 * through it.** One seed per run (`LGP_SEED`).
 *
 * 1. **Cost.** Every mesh under `boundary-wall`: triangles (an instanced mesh
 *    counts every instance), draw calls in the main pass (one per mesh; each
 *    casts a shadow too, so the shadow pass draws the same number again), and
 *    the colliders filed under the wall's owner, by name.
 *
 * 2. **Solidity.** Her body, stood 5 m in from the edge on `--bearings=N`
 *    bearings (default 720), walked straight out for 3 s with **the park's
 *    undrawn edge leash switched off** — so the drawn stone is the only thing
 *    that can hold her. Walking only, no jumps: the wall is a jump high, and
 *    that the leash holds her in over it is `edge-walks.mts`' question, not
 *    this one. Two strides: a 60 fps frame at walking speed (0.12 m a step),
 *    and the longest step the game ever takes (`PLAYER_LONGEST_STEP`, a
 *    sprint through the slowest frame it allows, 0.93 m) — a gap she cannot
 *    walk into at a short step she may still tunnel into at a long one.
 *    Crossing the edge through the arch's own clear span is the gate doing its
 *    job and is counted apart.
 *
 * `--control`: the wall's stone switched off too, so every walk that is not
 * stopped by something else must get out. Run it first: a probe that cannot
 * see her get out proves nothing about the wall.
 */
import '../headless-canvas.mjs';
import { buildHeadlessPark, quietly } from '../park-harness.mts';
import { CharacterBody } from '../../src/physics/CharacterBody.ts';
import { PARK_BOUNDARY, edgeRadiusAt, isBoundaryMasonry } from '../../src/world/boundary.ts';
import { PARK_SEED_ASKED } from '../../src/world/parkManifest.ts';
import { PLAYER_LONGEST_STEP, PLAYER_MAX_SPEED, PLAYER_RADIUS } from '../../src/core/constants.ts';
import { KID_HEIGHT } from '../../src/art/models/kidHeight.ts';
import { altitudeAt, terrainHeight, unplaceFromSphere, upAt } from '../../src/world/terrain.ts';
import { STONE_SOLID_PIECES } from '../../src/world/Garden.ts';
import { isInGateArchSpan } from '../../src/world/entrance/gateArch.ts';
import { ENTRANCE_GATE_OPENING_REACH } from '../../src/world/entrance/layout.ts';
import { InstancedMesh, Mesh, Raycaster, Vector3 } from 'three';

const BEARINGS = Number(process.argv.find((a) => a.startsWith('--bearings='))?.split('=')[1] ?? 720);
const CONTROL = process.argv.includes('--control');

const started = performance.now();
const park = quietly(() => buildHeadlessPark());
const physics = park.world.physics;
physics.flush();
console.log(`seed ${PARK_SEED_ASKED}: park built in ${((performance.now() - started) / 1000).toFixed(1)} s`);

// --- 1. cost -------------------------------------------------------------
const wall = park.world.garden.group.getObjectByName('boundary-wall');
if (!wall) throw new Error('no boundary-wall group in the built garden');
let triangles = 0;
let drawCalls = 0;
let shadowCasters = 0;
wall.traverse((object) => {
  if (!(object instanceof Mesh)) return;
  const geometry = object.geometry;
  const perInstance = (geometry.index ? geometry.index.count : geometry.getAttribute('position').count) / 3;
  const instances = object instanceof InstancedMesh ? object.count : 1;
  triangles += perInstance * instances;
  drawCalls += 1;
  if (object.castShadow) shadowCasters += 1;
  console.log(
    `  mesh ${object.name || `<${geometry.type}>`}: ${perInstance} tri x ${instances} = ${perInstance * instances} tri, ` +
      `${geometry.getAttribute('position').count} vertices`,
  );
});
const colliders = new Map<string, number>();
let colliderTotal = 0;
physics.world.forEachCollider((c) => {
  const info = physics.infoOf(c);
  if (info?.owner !== 'boundary wall') return;
  colliders.set(info.what, (colliders.get(info.what) ?? 0) + 1);
  colliderTotal += 1;
});
console.log(`wall: ${triangles} triangles, ${drawCalls} draw calls (+${shadowCasters} in the shadow pass), ${colliderTotal} colliders under its owner`);
for (const [what, n] of colliders) console.log(`  collider ${what}: ${n}`);

// --- 2. footing ----------------------------------------------------------
// Where the stone's foot is against the drawn ground: along both faces'
// bottom edges every 0.25 m, how far over the grass the foot stands, measured
// along the up there to the terrain mesh as drawn. Positive would be daylight
// under the wall.
const stone = wall.getObjectByName('boundary-stone');
if (stone instanceof Mesh) {
  const terrain = park.world.garden.group.getObjectByName('terrain');
  if (!(terrain instanceof Mesh)) throw new Error('no terrain mesh to measure the footing against');
  const pieces = stone.geometry.userData[STONE_SOLID_PIECES] as number[][];
  const position = stone.geometry.getAttribute('position');
  const ray = new Raycaster();
  const a = new Vector3();
  const b = new Vector3();
  const p = new Vector3();
  const up = new Vector3();
  let highest = -Infinity;
  let deepest = Infinity;
  let samples = 0;
  let worstAt = '';
  for (const piece of pieces) {
    for (const [from, to] of [[piece[0]!, piece[4]!], [piece[2]!, piece[6]!]] as const) {
      a.fromBufferAttribute(position, from);
      b.fromBufferAttribute(position, to);
      const n = Math.max(1, Math.ceil(a.distanceTo(b) / 0.25));
      for (let k = 0; k <= n; k += 1) {
        p.lerpVectors(a, b, k / n);
        upAt(p.x, p.y, p.z, up);
        ray.set(p.clone().addScaledVector(up, 6), up.clone().negate());
        const hit = ray.intersectObject(terrain, false)[0];
        if (!hit) continue;
        const over = p.clone().sub(hit.point).dot(up);
        samples += 1;
        if (over > highest) {
          highest = over;
          worstAt = `(${p.x.toFixed(2)}, ${p.z.toFixed(2)})`;
        }
        deepest = Math.min(deepest, over);
      }
    }
  }
  console.log(
    `footing: ${samples} samples along the stone's foot; it stands between ${(-highest).toFixed(3)} m and ` +
      `${(-deepest).toFixed(3)} m under the drawn grass (shallowest at ${worstAt})${highest > 0 ? ' — DAYLIGHT UNDER THE WALL' : ''}`,
  );
} else {
  console.log('footing: no single stone mesh (the wall is laid as blocks) — not measured');
}

// --- 3. solidity ---------------------------------------------------------
physics.world.forEachCollider((c) => {
  const info = physics.infoOf(c);
  const what = info?.what ?? '';
  if (what.startsWith('child: ') || what.startsWith('companion: ')) c.setEnabled(false);
  if (what === 'park edge (not drawn)') c.setEnabled(false);
  if (CONTROL && isBoundaryMasonry(info)) c.setEnabled(false);
});
physics.stepWorld();

const _foot = new Vector3();
const pastEdge = (feet: Vector3): number => {
  unplaceFromSphere(feet, _foot);
  return -PARK_BOUNDARY.distanceToEdge(_foot.x, _foot.z);
};

const body = new CharacterBody(physics, { radius: PLAYER_RADIUS, height: KID_HEIGHT }, 'walker');
const strides = [
  { label: 'walk, 60 fps', dt: 1 / 60, speed: PLAYER_MAX_SPEED },
  { label: `longest step (${PLAYER_LONGEST_STEP.toFixed(3)} m)`, dt: PLAYER_LONGEST_STEP / (PLAYER_MAX_SPEED * 1.5), speed: PLAYER_MAX_SPEED * 1.5 },
];
let anyOut = 0;
for (const stride of strides) {
  let tries = 0;
  let noStart = 0;
  let throughGate = 0;
  const out: string[] = [];
  for (let b = 0; b < BEARINGS; b += 1) {
    const a = (b / BEARINGS) * Math.PI * 2;
    const r = edgeRadiusAt(PARK_BOUNDARY, a) - 5;
    const x = Math.cos(a) * r;
    const z = Math.sin(a) * r;
    const spot = body.standingSpot(x, terrainHeight(x, z), z, 2);
    if (!spot) {
      noStart += 1;
      continue;
    }
    body.place(spot.x, spot.y, spot.z);
    tries += 1;
    let crossed: [number, number] | null = null;
    let furthest = -Infinity;
    let highest = 0;
    for (let t = 0; t < 3; t += stride.dt) {
      body.velocity.set(Math.cos(a) * stride.speed, 0, Math.sin(a) * stride.speed);
      body.move(stride.dt);
      physics.step(stride.dt);
      const past = pastEdge(body.feet);
      if (past > 0 && !crossed) crossed = [_foot.x, _foot.z];
      furthest = Math.max(furthest, past);
      if (!crossed) highest = Math.max(highest, altitudeAt(body.feet.x, body.feet.y, body.feet.z));
    }
    if (!crossed) continue;
    // Between the pier faces, anywhere along the opening the wall leaves: the
    // edge crosses the gate at a slant, so she may cross it metres before or
    // after the arch's own line and still be walking out through the arch.
    if (isInGateArchSpan(crossed[0], crossed[1], 0.2, ENTRANCE_GATE_OPENING_REACH)) {
      throughGate += 1;
      continue;
    }
    out.push(
      `  bearing ${((a * 180) / Math.PI).toFixed(1)}°: crossed the edge at (${crossed[0].toFixed(2)}, ${crossed[1].toFixed(2)}), ` +
        `got ${furthest.toFixed(2)} m past it; feet at most ${highest.toFixed(2)} m over the ground before crossing`,
    );
  }
  anyOut += out.length;
  for (const line of out.slice(0, 12)) console.log(line);
  if (out.length > 12) console.log(`  ... ${out.length - 12} more`);
  console.log(
    `${CONTROL ? 'CONTROL (stone and leash off) ' : '(leash off) '}${stride.label}: ${tries} walks from ${BEARINGS} bearings ` +
      `(${noStart} with no floor to start on); ${throughGate} out through the arch's span; ${out.length} out through the wall`,
  );
}
process.exit(CONTROL ? 0 : anyOut === 0 ? 0 : 1);
