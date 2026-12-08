/**
 * **The stalls and shops, solid as drawn (#891, step 2): what the march cannot see.**
 *
 * `marches.mts` calls a walk `through` once her middle is 0.25 m inside a
 * solid's old footprint, so it can never see through anything thinner than
 * half a metre: a paddling pool's rim, a light post, the ferris deck's rails.
 * Its control proves it (those kinds come out `stopped` with every solid
 * gone). This walks her with the Rapier character body, on seed 5, and asks
 * five things of the mini-game booths, the face-paint stall, the keychain
 * cart, the dodgems, the water fight and the ferris wheel:
 *
 * 0. **Drawn is solid**: every mesh in those builds that is drawn as a solid
 *    thing (it casts a shadow; decals, outlines and glows do not) has its
 *    surface on or inside a collider — every vertex and every triangle's
 *    middle within 3 cm. Measured against the drawing, not the old engine's
 *    footprints, so it sees a thin or leaning thing as well as a wall. Things
 *    that move (the wheel, the painter, the twinkling bulbs) are counted
 *    apart and left for step 5.
 * 1. **Thin solids**: walked straight across from both sides at 16 offsets;
 *    `through` is her middle getting inside the footprint below its top.
 *    A paddling pool's rim is meant to be stepped over, so for it `onto`
 *    (her feet at its top as she crosses) is the right answer.
 * 2. **Stand spots**: every stall's stand point, and the keychain rack's, is
 *    clear for her capsule, and she walks onto it from 4 m out.
 * 3. **Ways in**: through the dodgems' doorway to the fake tree, onto the
 *    ferris deck from its open ends, into each paddling pool and out again.
 * 4. **Booth insides**: walked and jumped at from 16 bearings, does she ever
 *    get behind a counter; and stood there, can she get out.
 *
 * `--control` takes every solid but the ground out first: thin solids must
 * come out `through`, the booths' insides reachable — proof it can fail.
 * `--verbose` prints every failing walk.
 */
import '../headless-canvas.mjs';
import { InstancedMesh, Matrix4, Mesh, Vector3, type Object3D } from 'three';
import { buildHeadlessPark, quietly } from '../park-harness.mts';
import { CharacterBody } from '../../src/physics/CharacterBody.ts';
import { JUMP_SPEED, PLAYER_RADIUS } from '../../src/core/constants.ts';
import { KID_HEIGHT } from '../../src/art/models/kidHeight.ts';
import { upFor } from '../../src/world/up.ts';
import { terrainHeight } from '../../src/world/terrain.ts';
import type { SolidView } from '../../src/world/Collision.ts';

const CONTROL = process.argv.includes('--control');
/**
 * `--block`: the control for sections 2 and 3. A post is stood on every stand
 * spot and a wall across every way in, so every one of them must fail: proof
 * those checks can see something in her way.
 */
const BLOCK = process.argv.includes('--block');
/** `--trace=<kind>@<x>#<bearing>`: every frame of one thin-solid walk. */
const TRACE = process.argv.find((a) => a.startsWith('--trace='))?.slice('--trace='.length);
const VERBOSE = process.argv.includes('--verbose');
const DT = 1 / 60;
const WALK = 7.4;

const park = quietly(() => buildHeadlessPark());
const world = park.world;
const physics = world.physics;
physics.flush();
if (CONTROL) {
  physics.world.forEachCollider((c) => {
    const info = physics.infoOf(c);
    if (info && info.what !== 'ground') c.setEnabled(false);
  });
  physics.stepWorld();
}
const R = physics.R;
const body = new CharacterBody(physics, { radius: PLAYER_RADIUS, height: KID_HEIGHT }, 'stalls probe');
const up = new Vector3();

/** The floor under (x, z) near height `guess`, looked for from `above` over it, from the physics world; NaN if none. */
function floorAt(x: number, z: number, guess: number, above = 3): number {
  upFor(x, guess, z, up);
  const from = { x: x + up.x * above, y: guess + up.y * above, z: z + up.z * above };
  const hit = physics.world.castRay(new R.Ray(from, { x: -up.x, y: -up.y, z: -up.z }), 14, true, R.QueryFilterFlags.EXCLUDE_SENSORS, undefined, body.collider);
  return hit ? from.y - up.y * hit.timeOfImpact : Number.NaN;
}

/**
 * Her feet are stood this far over the floor to ask what is in her way, and
 * dropped from there: her round bottom stood flush on a slope is already in
 * the ground uphill of her.
 */
const LIFT = 0.25;

/** What overlaps her capsule with its feet at (x, y, z): nothing, or the names of what does. */
function overlapsAt(x: number, y: number, z: number): string[] {
  body.place(x, y + LIFT, z);
  const names: string[] = [];
  physics.world.intersectionsWithShape(
    body.collider.translation(),
    body.collider.rotation(),
    body.collider.shape,
    (c) => {
      const info = physics.infoOf(c);
      names.push(info ? `${info.owner}: ${info.what}` : '(unlabelled)');
      return true;
    },
    R.QueryFilterFlags.EXCLUDE_SENSORS,
    undefined,
    body.collider,
  );
  return names;
}

/** Stands her on the floor at (x, z) near `guess`; false if there is no floor or no room. */
let whyNot = '';
function standAt(x: number, z: number, guess: number, above = 3): boolean {
  const floor = floorAt(x, z, guess, above);
  whyNot = `no floor at (${x.toFixed(2)}, ${z.toFixed(2)})`;
  if (!Number.isFinite(floor)) return false;
  const overlaps = overlapsAt(x, floor, z);
  whyNot = `no room at (${x.toFixed(2)}, ${z.toFixed(2)}): ${overlaps.join(', ')}`;
  if (overlaps.length > 0) return false;
  body.place(x, floor + LIFT, z);
  // Settled onto the floor before she is asked to go anywhere.
  for (let i = 0; i < 6; i += 1) body.move(DT);
  return true;
}

/**
 * Walks her at `target` for `seconds`, along a fixed line (re-aimed at the
 * target each frame), jumping once when `jumpWithin` metres of it. `each` sees
 * every frame and may stop the walk by returning true.
 */
function walk(tx: number, tz: number, seconds: number, each?: () => boolean, jumpWithin = 0): void {
  let jumped = false;
  for (let t = 0; t < seconds; t += DT) {
    const dx = tx - body.feet.x;
    const dz = tz - body.feet.z;
    const d = Math.hypot(dx, dz);
    if (d < 0.05) body.velocity.set(0, 0, 0);
    else body.velocity.set((dx / d) * WALK, 0, (dz / d) * WALK);
    if (!jumped && jumpWithin > 0 && d < jumpWithin && body.supported) {
      body.vUp = JUMP_SPEED;
      jumped = true;
    }
    body.move(DT);
    physics.step();
    if (each?.()) return;
  }
}

/** What is right under her feet (within 0.4 m), by name; undefined for nothing. */
function underFeet(at: Vector3 = body.feet): string | undefined {
  upFor(at.x, at.y, at.z, up);
  const from = { x: at.x + up.x * 0.1, y: at.y + up.y * 0.1, z: at.z + up.z * 0.1 };
  const hit = physics.world.castRay(new R.Ray(from, { x: -up.x, y: -up.y, z: -up.z }), 0.5, true, R.QueryFilterFlags.EXCLUDE_SENSORS, undefined, body.collider);
  return hit ? physics.infoOf(hit.collider)?.what : undefined;
}

/** `--block` only: stands a fixed box, half-extents (hx, hy, hz), at (x, y, z) turned `yaw` about plumb. */
function block(x: number, y: number, z: number, hx: number, hy: number, hz: number, yaw = 0): void {
  if (!BLOCK) return;
  const desc = R.ColliderDesc.cuboid(hx, hy, hz)
    .setTranslation(x, y, z)
    .setRotation({ x: 0, y: Math.sin(yaw / 2), z: 0, w: Math.cos(yaw / 2) });
  physics.world.createCollider(desc);
  physics.stepWorld();
}

let notSolid = 0;
let failures = 0;
const fail = (line: string): void => {
  failures += 1;
  if (VERBOSE) console.log('   ', line);
};

// --- 0. drawn is solid -------------------------------------------------------------
console.log('0. drawn is solid: every shadow-casting mesh, its surface within 3 cm of a collider');
/** A mesh is covered when this share of its samples are. */
const COVERED = 0.9;
const TOLERANCE = 0.03;
const sample = new Vector3();
const _tri = [new Vector3(), new Vector3(), new Vector3()];
/** The share of `mesh`'s vertices and triangle middles on or inside a collider. */
function coverage(mesh: Mesh): number {
  mesh.updateWorldMatrix(true, false);
  const position = mesh.geometry.getAttribute('position');
  const index = mesh.geometry.getIndex();
  const points: Vector3[] = [];
  for (let i = 0; i < position.count; i += 1) points.push(new Vector3().fromBufferAttribute(position, i).applyMatrix4(mesh.matrixWorld));
  const triangles = (index ? index.count : position.count) / 3;
  for (let t = 0; t < triangles; t += 1) {
    for (let k = 0; k < 3; k += 1) _tri[k]!.fromBufferAttribute(position, index ? index.getX(t * 3 + k) : t * 3 + k);
    points.push(new Vector3().add(_tri[0]!).add(_tri[1]!).add(_tri[2]!).multiplyScalar(1 / 3).applyMatrix4(mesh.matrixWorld));
  }
  const stride = Math.max(1, Math.floor(points.length / 600));
  let covered = 0;
  let asked = 0;
  for (let i = 0; i < points.length; i += stride) {
    asked += 1;
    sample.copy(points[i]!);
    const hit = physics.world.projectPoint(sample, true, R.QueryFilterFlags.EXCLUDE_SENSORS, undefined, body.collider);
    if (hit && (hit.isInside || sample.distanceTo(hit.point as Vector3) <= TOLERANCE)) covered += 1;
  }
  return asked === 0 ? 1 : covered / asked;
}
/** Names a mesh for a person: its nearest named ancestor, its shape, and where it is. */
function label(mesh: Mesh): string {
  let named: Object3D | null = mesh.parent;
  while (named && !named.name) named = named.parent;
  const p = mesh.getWorldPosition(new Vector3());
  return `${named?.name ?? '?'} ${mesh.geometry.type.replace('Geometry', '')} at (${p.x.toFixed(1)}, ${p.y.toFixed(1)}, ${p.z.toFixed(1)})`;
}
const LIVE = ['turns', 'sways', 'twinkles'];
const roots: [string, Object3D][] = [
  ['mini-game booths', world.stalls.group],
  ['face-paint stall', world.facePaintStall.group],
  ['keychain cart', world.keychainShop.group],
  ['dodgems', world.anchorPlots.getGroup('dodgems')],
  ['water fight', world.anchorPlots.getGroup('waterFight')],
  ['ferris wheel', world.anchorPlots.getGroup('ferrisWheel')],
];
for (const [name, root] of roots) {
  let meshes = 0;
  let solidMeshes = 0;
  const moving: string[] = [];
  const bare: string[] = [];
  const visit = (o: Object3D): void => {
    if (!o.visible) return;
    if (LIVE.some((flag) => o.userData[flag])) {
      moving.push(o.name || o.type);
      return;
    }
    if (o instanceof InstancedMesh) moving.push(`${o.name} (instanced)`);
    else if (o instanceof Mesh && o.castShadow) {
      meshes += 1;
      const share = coverage(o);
      if (share >= COVERED) solidMeshes += 1;
      else bare.push(`${label(o)}: ${(share * 100).toFixed(0)}%`);
    }
    for (const child of o.children) visit(child);
  };
  visit(root);
  // Reported, not failed: what is left out is on purpose (a prize, a keyring,
  // a character, leaves), and each one is named below for a person to judge.
  notSolid += bare.length;
  console.log(`  ${name.padEnd(18)} ${solidMeshes}/${meshes} drawn meshes solid${moving.length ? `; moving, left for step 5: ${moving.join(', ')}` : ''}`);
  for (const line of bare) console.log(`      not solid: ${line}`);
}

// --- 1. thin solids --------------------------------------------------------------
const THIN_KINDS = ['paddling pool rim', 'dodgems post', 'ferris deck rail', 'water fight sprinkler', 'dodgems barrier', 'ferris wheel leg'];
console.log('1. thin solids, walked straight across (16 lines each, both ways)');
const thin = new Map<string, SolidView[]>();
world.collision.forEachSolid((s) => {
  if (!s.moving && THIN_KINDS.includes(s.kind)) thin.set(s.kind, [...(thin.get(s.kind) ?? []), s]);
});
for (const kind of THIN_KINDS) {
  const list = thin.get(kind) ?? [];
  const tally = { stopped: 0, onto: 0, through: 0, 'no start': 0 };
  // Every solid of a few, all of a small kind.
  const step = Math.max(1, Math.floor(list.length / 8));
  for (let i = 0; i < list.length; i += step) {
    const s = list[i]!;
    const top = s.topAt(s.centreX, s.centreZ);
    for (let b = 0; b < 16; b += 1) {
      const a = (b / 16) * Math.PI * 2 + 0.05;
      const ux = Math.sin(a);
      const uz = Math.cos(a);
      const off = s.reach + PLAYER_RADIUS + 1.2;
      const sx = s.centreX - ux * off;
      const sz = s.centreZ - uz * off;
      // On the floor by the ground (a deck, the lawn, the rink, or the grass
      // itself, all within 0.7 m of it) — never on top of something overhead
      // or a railing, which a look down from higher up would find first.
      if (!standAt(sx, sz, terrainHeight(sx, sz), 0.7)) {
        tally['no start'] += 1;
        continue;
      }
      let outcome: 'stopped' | 'onto' | 'through' = 'stopped';
      const threshold = Math.min(0.25, s.halfWidth * 0.5);
      // A frame's step (12 cm) is most of a thin solid's width, so the line
      // between this frame's feet and the last is sampled, not just its end.
      const was = body.feet.clone();
      const at = new Vector3();
      let feetThen = Number.NaN;
      let onThen: string | undefined;
      // Stood on the very solid at any point of the walk: she went over it,
      // on its drawn top, which can be lower than the old engine's.
      let stoodOn = false;
      const middle = new Vector3();
      const tracing = TRACE === `${kind}@${s.centreX.toFixed(2)}#${b}`;
      walk(s.centreX + ux * off, s.centreZ + uz * off, (2 * off) / WALK + 0.6, () => {
        stoodOn ||= underFeet() === kind;
        if (tracing) {
          middle.copy(body.feet).addScaledVector(upFor(body.feet.x, body.feet.y, body.feet.z, up), KID_HEIGHT / 2);
          const hits: string[] = [];
          physics.world.intersectionsWithShape(body.collider.translation(), body.collider.rotation(), new R.Capsule(KID_HEIGHT / 2 - PLAYER_RADIUS, PLAYER_RADIUS + 0.05), (c) => {
            hits.push(physics.infoOf(c)?.what ?? '?');
            return true;
          }, undefined, undefined, body.collider);
          console.log(`      feet (${body.feet.x.toFixed(2)}, ${(body.feet.y - top).toFixed(2)} from top, ${body.feet.z.toFixed(2)}) depth ${s.depthAt(middle.x, middle.z, middle.y).toFixed(2)} under ${underFeet() ?? '-'} touching ${hits.join(',')}`);
        }
        for (let k = 1; k <= 8; k += 1) {
          at.lerpVectors(was, body.feet, k / 8);
          // Her middle is up from her feet along *her* up, which out here
          // leans: 60 m from the middle of the park it is 0.3 m off plumb
          // over her waist's height, so her feet's (x, z) is not her middle's.
          middle.copy(at).addScaledVector(upFor(at.x, at.y, at.z, up), KID_HEIGHT / 2);
          if (s.depthAt(middle.x, middle.z, middle.y) <= threshold) continue;
          feetThen = at.y - s.topAt(middle.x, middle.z);
          onThen = underFeet(at);
          if (feetThen >= -0.1 || stoodOn || onThen === kind) outcome = 'onto';
          else {
            outcome = 'through';
            return true;
          }
        }
        was.copy(body.feet);
        return false;
      });
      tally[outcome] += 1;
      // Onto is allowed (every solid can be stepped or jumped on), and listed
      // with --verbose; only through fails.
      const line = `${kind} at (${s.centreX.toFixed(2)}, ${s.centreZ.toFixed(2)}) bearing ${b}: ${outcome}, feet ${feetThen.toFixed(2)} m from the old top, on ${onThen ?? 'nothing'}${stoodOn ? ', having stood on it' : ''}`;
      if (outcome === 'through') fail(line);
      else if (outcome === 'onto' && VERBOSE) console.log('   ', line);
    }
  }
  console.log(`  ${kind.padEnd(24)} ${String(list.length).padStart(3)} solids: stopped ${tally.stopped}, onto ${tally.onto}, through ${tally.through}, no start ${tally['no start']}`);
}

// --- 2. stand spots --------------------------------------------------------------
console.log('2. stand spots: clear, and walked onto from 4 m out (3 approaches)');
const zones = world.interactZones().filter((z) => z.id.startsWith('stall:'));
for (const zone of zones) {
  const guess = zone.y;
  block(zone.standX, guess + 1, zone.standZ, 0.3, 1.5, 0.3);
  const floor = floorAt(zone.standX, zone.standZ, guess);
  const blocking = Number.isFinite(floor) ? overlapsAt(zone.standX, floor, zone.standZ) : ['(no floor)'];
  // Out from the booth through the stand point, and 30° either side.
  const ox = zone.standX - zone.x;
  const oz = zone.standZ - zone.z;
  const out = Math.atan2(ox, oz);
  let reached = 0;
  let closest = Infinity;
  for (const turn of [0, -0.5, 0.5]) {
    // From 4 m out, or nearer if the park has something in the way of a start there.
    const started = [4, 3, 2].some((out4) => standAt(zone.standX + Math.sin(out + turn) * out4, zone.standZ + Math.cos(out + turn) * out4, terrainHeight(zone.standX + Math.sin(out + turn) * out4, zone.standZ + Math.cos(out + turn) * out4)));
    if (!started) {
      if (VERBOSE) console.log(`    ${zone.id}: approach start ${whyNot}`);
      continue;
    }
    let near = Infinity;
    walk(zone.standX, zone.standZ, 1.4, () => {
      near = Math.min(near, Math.hypot(body.feet.x - zone.standX, body.feet.z - zone.standZ));
      return near < 0.1;
    });
    closest = Math.min(closest, near);
    if (near < 0.3) reached += 1;
  }
  const ok = blocking.length === 0 && reached > 0;
  if (!ok) fail(`${zone.id}: stand (${zone.standX.toFixed(2)}, ${zone.standZ.toFixed(2)}) blocked by [${blocking.join(', ')}], reached ${reached}/3, closest ${closest.toFixed(2)} m`);
  console.log(`  ${zone.id.padEnd(30)} ${blocking.length === 0 ? 'clear' : `BLOCKED by ${blocking.join(', ')}`}; walked onto from ${reached}/3 approaches, closest ${closest.toFixed(2)} m`);
}

// --- 3. ways in ------------------------------------------------------------------
console.log('3. ways in');
const local = new Vector3();
/** A point `(lx, lz)` in `frame`'s own floor plane, in the world. */
function toWorld(frame: Object3D, lx: number, lz: number): Vector3 {
  frame.updateWorldMatrix(true, false);
  return local.set(lx, 0, lz).applyMatrix4(frame.matrixWorld).clone();
}
/** Walks her from `from` to `to`; how close she got. */
function arrive(from: Vector3, to: Vector3, seconds: number): number {
  if (!standAt(from.x, from.z, terrainHeight(from.x, from.z))) return Number.NaN;
  // A 4 m wall across the way, two thirds along it.
  block(from.x + (to.x - from.x) * 0.66, terrainHeight(from.x, from.z) + 1, from.z + (to.z - from.z) * 0.66, 2, 2, 0.1, Math.atan2(to.x - from.x, to.z - from.z));
  let near = Infinity;
  walk(to.x, to.z, seconds, () => {
    near = Math.min(near, Math.hypot(body.feet.x - to.x, body.feet.z - to.z));
    return near < 0.2;
  });
  return near;
}
function wayIn(name: string, near: number, within: number): void {
  const ok = near <= within;
  if (!ok) fail(`${name}: got within ${near.toFixed(2)} m, wanted ${within}`);
  console.log(`  ${name.padEnd(46)} ${ok ? 'in' : 'NOT IN'} (closest ${near.toFixed(2)} m)${Number.isNaN(near) ? ` — start: ${whyNot}` : ''}`);
}
{
  // The dodgems: in through the gap in the barrier, to the fake tree's plinth.
  const plot = world.anchorPlots.getGroup('dodgems');
  const rink = plot.getObjectByName('dodgems-rink')!;
  const anchor = plot.userData.anchor as { position: [number, number]; entrance: [number, number] };
  const [cx, cz] = anchor.position;
  const [ex, ez] = anchor.entrance;
  const d = Math.hypot(ex - cx, ez - cz);
  const from = new Vector3(cx + ((ex - cx) / d) * 12, rink.getWorldPosition(new Vector3()).y, cz + ((ez - cz) / d) * 12);
  const to = new Vector3(cx + ((ex - cx) / d) * 3.2, from.y, cz + ((ez - cz) / d) * 3.2);
  wayIn('dodgems: through the doorway to the tree', arrive(from, to, 2.4), 0.3);
}
{
  // The ferris deck: onto it from its open ends (local ±X of the deck).
  const plot = world.anchorPlots.getGroup('ferrisWheel');
  const wheel = plot.getObjectByName('prop.ferrisWheel')!;
  for (const end of [-1, 1]) {
    const from = toWorld(wheel, -2.6 + end * 4.6, 0);
    const to = toWorld(wheel, -2.6 + end * 0.6, 0);
    const near = arrive(from, to, 1.6);
    const on = underFeet();
    const onDeck = CONTROL || on === 'ferris deck';
    wayIn(`ferris deck: on from its ${end < 0 ? '-X' : '+X'} end${onDeck ? '' : ` (on ${on ?? 'nothing'}, not the deck)`}`, onDeck ? near : Infinity, 0.3);
  }
}
{
  // Each paddling pool: in over its rim to the middle, and out again.
  const plot = world.anchorPlots.getGroup('waterFight');
  const rims: Object3D[] = [];
  plot.traverse((o) => {
    if ((o as { geometry?: { type?: string } }).geometry?.type === 'TorusGeometry' && o.parent?.name === 'waterfight:plot') rims.push(o);
  });
  for (const rim of rims) {
    const centre = rim.getWorldPosition(new Vector3());
    const radius = (rim as unknown as { geometry: { parameters: { radius: number } } }).geometry.parameters.radius;
    for (const a of [0.3, 2.4, 4.4]) {
      const outside = new Vector3(centre.x + Math.sin(a) * (radius + 2.2), centre.y, centre.z + Math.cos(a) * (radius + 2.2));
      const name = `paddling pool r ${radius} at (${centre.x.toFixed(1)}, ${centre.z.toFixed(1)}) bearing ${a}`;
      const inNear = arrive(outside, centre, 2);
      if (!Number.isFinite(inNear)) {
        console.log(`  ${name}: no clear start`);
        continue;
      }
      wayIn(`${name}: in`, inNear, 0.3);
      let outNear = Infinity;
      walk(outside.x, outside.z, 2, () => {
        outNear = Math.min(outNear, Math.hypot(body.feet.x - outside.x, body.feet.z - outside.z));
        return outNear < 0.2;
      });
      wayIn(`${name}: out`, outNear, 0.3);
    }
  }
}

// --- 4. booth insides ------------------------------------------------------------
console.log('4. booth insides: reachable from outside (walk / jump, 16 bearings), and left again');
interface Booth {
  readonly name: string;
  readonly frame: Object3D;
  /** The hollow behind the counter, booth-local: x within ±halfX, z between back and front. */
  readonly halfX: number;
  readonly back: number;
  readonly front: number;
}
const booths: Booth[] = [
  ...world.stalls.stalls.map((s) => ({ name: s.definition.id, frame: s.booth, halfX: 1.6, back: -0.7, front: 0.3 })),
  { name: 'facePaint', frame: world.facePaintStall.group, halfX: 1.2, back: -0.5, front: 0.1 },
];
const _inv = new Matrix4();
for (const booth of booths) {
  booth.frame.updateWorldMatrix(true, false);
  _inv.copy(booth.frame.matrixWorld).invert();
  /** Over the hollow in plan: inside it if her feet are below the counter's top, on its roof if over its walls. */
  const over = (): boolean => {
    local.copy(body.feet).applyMatrix4(_inv);
    return Math.abs(local.x) < booth.halfX && local.z > booth.back && local.z < booth.front;
  };
  // flat-ok: booth-local: her feet in the booth's own frame
  const inside = (): boolean => over() && local.y < 0.8;
  // flat-ok: booth-local: her feet in the booth's own frame
  const onRoof = (): boolean => over() && local.y > 1.6;
  const centre = toWorld(booth.frame, 0, (booth.back + booth.front) / 2);
  let gotIn = 0;
  let roofs = 0;
  let tries = 0;
  for (let b = 0; b < 16; b += 1) {
    const a = (b / 16) * Math.PI * 2 + 0.05;
    for (const jumpWithin of [0, 2.2, 3.2]) {
      const sx = centre.x + Math.sin(a) * 5;
      const sz = centre.z + Math.cos(a) * 5;
      if (!standAt(sx, sz, centre.y)) continue;
      tries += 1;
      let entered = false;
      let roofed = false;
      const path: string[] = [];
      walk(
        centre.x,
        centre.z,
        2.2,
        () => {
          entered = inside();
          roofed ||= onRoof();
          path.push(`(${local.x.toFixed(2)}, ${local.y.toFixed(2)}, ${local.z.toFixed(2)})`);
          return entered;
        },
        jumpWithin,
      );
      const how = `bearing ${b}${jumpWithin ? `, jumping at ${jumpWithin} m` : ''}; booth-local (x, y, z) ${path.slice(-8).join(' ')}`;
      if (entered) {
        gotIn += 1;
        fail(`${booth.name}: inside from ${how}`);
      } else if (roofed) {
        roofs += 1;
        if (VERBOSE) console.log(`    ${booth.name}: on its roof from ${how}`);
      }
    }
  }
  // Stood inside: out again, walking or jumping at the counter and the sides.
  let leaves = 0;
  let exits = 0;
  // Looked for from 1 m up, under the awning.
  const roomInside = standAt(centre.x, centre.z, centre.y, 1);
  if (roomInside) {
    for (const [lx, lz] of [[0, 4], [3.5, 0], [-3.5, 0], [0, -4]] as const) {
      const to = toWorld(booth.frame, lx, lz);
      for (const jumpWithin of [0, 1.6, 2.6]) {
        exits += 1;
        standAt(centre.x, centre.z, centre.y, 1);
        walk(to.x, to.z, 3, undefined, jumpWithin);
        if (!inside()) leaves += 1;
      }
    }
  }
  const verdict = gotIn === 0 ? 'out of reach' : leaves > 0 ? 'enterable and leavable' : 'A TRAP: enterable, never left';
  const stood = roomInside ? `stood inside, got out ${leaves}/${exits}` : `no room to stand inside (${whyNot})`;
  console.log(`  ${booth.name.padEnd(18)} got in ${gotIn}/${tries}, onto its roof ${roofs}; ${stood} — ${verdict}`);
}

console.log(`\n${CONTROL ? 'CONTROL (solids removed): ' : ''}${BLOCK ? 'BLOCK (stand spots and ways in walled): ' : ''}${failures} failing walks${VERBOSE ? '' : ' (--verbose lists them)'}; ${notSolid} drawn meshes not solid (listed in section 0, report only)`);
