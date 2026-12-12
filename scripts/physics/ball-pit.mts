/**
 * **Can she wade down into the ball pit, and out again?** (#891) The pit is
 * sunk `BALL_PIT_DEPTH` into the ground: the drawn grass stops at its bowl's wall
 * (`Garden.ts`, `cutRoundHole`), and its floor is solid. Her floor is what is
 * drawn, so before the grass was cut she walked over the balls at grass
 * height.
 *
 * 1. **Looking down the bowl** along its own up, every 0.15 m out to 1 m past
 *    the wall on 48 bearings, for the floor and the ground: inside the
 *    grass's edge the floor comes first, at the floor's depth; outside it the
 *    ground, at grass height; nowhere neither.
 * 2. **The drawn ground is closed round the hole**: its open edges (welded by
 *    position — the seam and the middle are drawn twice) are its outer rim and
 *    the hole's sides, and nothing else.
 * 3. **Walking**: on 24 bearings, from 3 m outside the wall to the middle and
 *    back out, over the rim, which is solid to her and low enough to step
 *    over. She must get down to the floor in the middle and out again.
 *    The ginormous slide's chute ends in the pit and is solid, and a slide's
 *    leg or a fairy-light pole can stand beside the rim, so a walk straight in
 *    or out that meets one goes round it: towards a neighbouring bearing, up
 *    to 45° either side. She must get in and out on every bearing, straight
 *    or round; the walks that went round are counted, with what stopped the
 *    straight one.
 *
 * Control (`--control`): a disc of grass laid back over the pit, as it once
 * was drawn, and one triangle taken out of the ground next to the hole. Every
 * section must fail.
 *
 * Seed 5 (the harness's default park).
 */
import '../headless-canvas.mjs';
import { BufferGeometry, Mesh, Quaternion, Vector3 } from 'three';
import { buildHeadlessPark, quietly } from '../park-harness.mts';
import { CharacterBody } from '../../src/physics/CharacterBody.ts';
import { PLAYER_MAX_SPEED, PLAYER_RADIUS } from '../../src/core/constants.ts';
import { KID_HEIGHT } from '../../src/art/models/kidHeight.ts';
import { terrainHeight, tiltToSphere, upAt } from '../../src/world/terrain.ts';
import {
  BALL_PIT_DEPTH,
    BALL_PIT_WALL_FOOT_RADIUS,
  BALL_PIT_WALL_SIDES,
  BALL_PIT_X,
  BALL_PIT_Z,
} from '../../src/world/building/layout.ts';

const CONTROL = process.argv.includes('--control');
const park = quietly(() => buildHeadlessPark());
const physics = park.world.physics;
const R = physics.R;
physics.flush();
physics.world.forEachCollider((c) => {
  if (/^(child|companion): /.test(physics.infoOf(c)?.what ?? '')) c.setEnabled(false);
});

const foot = new Vector3(BALL_PIT_X, terrainHeight(BALL_PIT_X, BALL_PIT_Z), BALL_PIT_Z);
const up = upAt(foot.x, foot.y, foot.z);
const e1 = new Vector3(1, 0, 0).addScaledVector(up, -up.x).normalize();
const e2 = new Vector3().crossVectors(up, e1);
const at = (r: number, a: number, along: number): Vector3 =>
  foot.clone().addScaledVector(e1, Math.cos(a) * r).addScaledVector(e2, Math.sin(a) * r).addScaledVector(up, along);
const depth = (p: { x: number; y: number; z: number }): number => new Vector3(p.x, p.y, p.z).sub(foot).dot(up);

// The drawn bowl stands on the axis the hole was cut round.
const pitGroup = park.world.building.ballPit.group;
pitGroup.updateWorldMatrix(true, false);
const drawnFoot = new Vector3().setFromMatrixPosition(pitGroup.matrixWorld);
const drawnFrame = pitGroup.getWorldQuaternion(new Quaternion());
const turned = drawnFrame.angleTo(tiltToSphere(foot.x, foot.y, foot.z));
// flat-ok: reporting how far the pit's own up leans from world Y — the lean is the point
console.log(`the drawn bowl: ${drawnFoot.distanceTo(foot).toFixed(4)} m from the hole's foot, turned ${(turned * 180 / Math.PI).toFixed(4)}° from the hole's frame (the pit leans ${(up.angleTo(new Vector3(0, 1, 0)) * 180 / Math.PI).toFixed(1)}° from world up)`);
let failed = drawnFoot.distanceTo(foot) > 0.01 || turned > 1e-3 ? 1 : 0;

if (CONTROL) {
  const disc = R.ColliderDesc.cylinder(0.02, BALL_PIT_WALL_FOOT_RADIUS)
    .setTranslation(foot.x - up.x * 0.02, foot.y - up.y * 0.02, foot.z - up.z * 0.02)
    // flat-ok: a cylinder collider's own axis is its local +Y, turned onto the pit's up
    .setRotation(new Quaternion().setFromUnitVectors(new Vector3(0, 1, 0), up));
  physics.addStatic(disc, 'control grass over the pit');
}
physics.stepWorld();

// 1. Looking down the bowl.
let wrong = 0;
let rays = 0;
const notes: string[] = [];
for (let b = 0; b < 48; b += 1) {
  const a = ((b + 0.5) / 48) * Math.PI * 2;
  for (let r = 0; r <= BALL_PIT_WALL_FOOT_RADIUS + 1; r += 0.15) {
    if (Math.abs(r - BALL_PIT_WALL_FOOT_RADIUS) < 0.03) continue; // on the edge itself, either is right
    const from = at(r, a, 2);
    // The floor and the ground only: whatever else stands in the bowl is not what is asked.
    const hit = physics.world.castRay(
      new R.Ray(from, up.clone().negate()), 4, true, R.QueryFilterFlags.EXCLUDE_SENSORS, undefined, undefined, undefined,
      (c) => /^(ball pit floor|ground|control grass)/.test(physics.infoOf(c)?.what ?? ''),
    );
    rays += 1;
    const what = hit ? physics.infoOf(hit.collider)?.what ?? '?' : 'nothing';
    const d = hit ? 2 - hit.timeOfImpact : NaN;
    const inside = r < BALL_PIT_WALL_FOOT_RADIUS;
    const ground = hit ? terrainHeight(from.x, from.z) : NaN;
    const ok = inside
      ? what === 'ball pit floor' && Math.abs(d + BALL_PIT_DEPTH) < 0.03
      : what === 'ground' && Math.abs(depth(at(r, a, d)) - depth({ x: from.x, y: ground, z: from.z })) < 0.1;
    if (!ok) {
      wrong += 1;
      if (notes.length < 6) notes.push(`  ${(a * 180 / Math.PI).toFixed(1)}°, ${r.toFixed(2)} m out: ${what} at ${Number.isFinite(d) ? d.toFixed(3) : '—'} m along up`);
    }
  }
}
console.log(`1. looking down the bowl: ${rays} rays, ${wrong} wrong (inside ${BALL_PIT_WALL_FOOT_RADIUS.toFixed(2)} m the floor at -${BALL_PIT_DEPTH} m; outside it the grass)`);
for (const n of notes) console.log(n);
if (wrong > 0) failed += 1;

// 2. The drawn ground is closed round the hole.
let terrain: Mesh | null = null;
park.world.garden.group.traverse((o) => { if (!terrain && o.name === 'terrain' && (o as Mesh).isMesh) terrain = o as Mesh; });
if (!terrain) throw new Error('no drawn terrain in the park');
const geometry = (terrain as Mesh).geometry as BufferGeometry;
const pos = geometry.getAttribute('position');
const index = [...(geometry.getIndex()!.array as ArrayLike<number>)];
if (CONTROL) index.splice(index.length - 3, 3);
const key = (i: number) => `${Math.round(pos.getX(i) * 1e3)},${Math.round(pos.getZ(i) * 1e3)}`;
const count = new Map<string, number>();
for (let t = 0; t < index.length; t += 3) {
  const corners = [key(index[t]!), key(index[t + 1]!), key(index[t + 2]!)];
  // The middle ring is one point drawn 129 times: its triangles have two corners there and no area.
  if (new Set(corners).size < 3) continue;
  for (let k = 0; k < 3; k += 1) {
    const p = corners[k]!, q = corners[(k + 1) % 3]!;
    const edge = p < q ? `${p}|${q}` : `${q}|${p}`;
    count.set(edge, (count.get(edge) ?? 0) + 1);
  }
}
let rim = 0, hole = 0, other = 0, overfull = 0;
for (const [edge, n] of count) {
  if (n > 2) overfull += 1;
  if (n !== 1) continue;
  const [p, q] = edge.split('|').map((s) => s.split(',').map((v) => Number(v) / 1e3)) as [[number, number], [number, number]];
  const mid = new Vector3((p[0] + q[0]) / 2, terrainHeight((p[0] + q[0]) / 2, (p[1] + q[1]) / 2), (p[1] + q[1]) / 2);
  const across = mid.clone().sub(foot);
  across.addScaledVector(up, -across.dot(up));
  if (across.length() < BALL_PIT_WALL_FOOT_RADIUS + 0.01) hole += 1;
  else if (Math.hypot(mid.x, mid.z) > 100) rim += 1;
  else other += 1;
}
console.log(`2. the drawn ground's open edges: ${rim} on its outer rim, ${hole} round the hole (it has ${BALL_PIT_WALL_SIDES} sides), ${other} anywhere else; ${overfull} edges shared by more than two triangles`);
if (hole !== BALL_PIT_WALL_SIDES || other !== 0 || overfull !== 0) failed += 1;

// 3. Walking in and out.
const body = new CharacterBody(physics, { radius: PLAYER_RADIUS, height: KID_HEIGHT }, 'her');
const DT = 1 / 60;
function walkTo(target: Vector3, seconds: number, each: () => void): void {
  for (let t = 0; t < seconds; t += DT) {
    const dx = target.x - body.feet.x, dz = target.z - body.feet.z;
    const d = Math.hypot(dx, dz);
    if (d < 0.2) return;
    body.velocity.set((dx / d) * PLAYER_MAX_SPEED, 0, (dz / d) * PLAYER_MAX_SPEED);
    body.move(DT);
    physics.step();
    each();
  }
}
let gotDown = 0, gotOut = 0;
const roundTheChute: string[] = [];
const OUT = BALL_PIT_WALL_FOOT_RADIUS + 3;
/** How far out from the pit's axis she has got, along the ground. */
const outFromAxis = (): number => {
  const across = body.feet.clone().sub(foot);
  across.addScaledVector(up, -across.dot(up));
  return across.length();
};
/** What is in her way where she stands: the solids within 0.3 m of her body. */
const inHerWay = (): string => {
  const hits = new Set<string>();
  const shape = body.collider.shape as InstanceType<typeof R.Capsule>;
  physics.world.intersectionsWithShape(body.collider.translation(), body.collider.rotation(), new R.Capsule(shape.halfHeight, shape.radius + 0.3), (c) => {
    const what = physics.infoOf(c)?.what;
    if (c !== body.collider && what && !/^(ground|ball pit floor)$/.test(what)) hits.add(what);
    return true;
  });
  return [...hits].join(', ') || 'nothing';
};
for (let b = 0; b < 24; b += 1) {
  const a = ((b + 0.5) / 24) * Math.PI * 2;
  // Where she sets off from, 3 m out on this bearing — or, if the park has
  // built something there (the slide's mouth stands 3 m out at 232.5° on
  // park 4), the nearest bearing either side that she can stand on: what is
  // asked is whether she can get in and out past the wall, not whether the
  // lawn on every bearing is empty.
  let start = at(OUT, a, 0);
  let spot: { x: number; y: number; z: number } | null = null;
  let builtOn = '';
  for (const t of [0, 1, -1, 2, -2, 3, -3]) {
    const from = at(OUT, a + (t * Math.PI) / 12, 0);
    spot = body.standingSpot(from.x, terrainHeight(from.x, from.z), from.z, 1);
    if (spot) {
      start = from;
      break;
    }
    if (t === 0) {
      const there = new Set<string>();
      const shape = body.collider.shape as InstanceType<typeof R.Capsule>;
      const centre = { x: from.x, y: terrainHeight(from.x, from.z) + shape.halfHeight + shape.radius, z: from.z };
      physics.world.intersectionsWithShape(centre, body.collider.rotation(), new R.Capsule(shape.halfHeight + 0.5, shape.radius + 0.5), (c) => {
        const what = physics.infoOf(c)?.what;
        if (c !== body.collider && what && !/^(ground|ball pit floor)$/.test(what)) there.add(what);
        return true;
      });
      builtOn = [...there].join(', ') || 'nothing solid';
    }
  }
  if (!spot) {
    console.log(`  ${(a * 180 / Math.PI).toFixed(1)}°: nowhere to stand 3 m out within 45° either side (on the bearing itself: ${builtOn})`);
    continue;
  }
  if (builtOn) roundTheChute.push(`set off from beside ${builtOn} at ${(a * 180 / Math.PI).toFixed(1)}°`);
  body.place(spot.x, spot.y, spot.z);
  // How low her feet got inside the bowl: outside it the ground round the pit
  // can dip below the pit's floor (it does by 0.47 m, 9 m out on park 2), so
  // only her steps inside the wall's foot say whether she got down onto it.
  // Since the rim is solid (11 Dec 2026), what stands beside it — a slide's
  // leg, a fairy-light pole — can block a bearing; she goes round it, as she
  // does on the way out.
  const inFrom = (target: Vector3): boolean => {
    body.place(spot.x, spot.y, spot.z);
    let lowest = Infinity;
    walkTo(target, 6, () => {
      if (outFromAxis() < BALL_PIT_WALL_FOOT_RADIUS) lowest = Math.min(lowest, depth(body.feet));
    });
    return Math.abs(lowest + BALL_PIT_DEPTH) < 0.05;
  };
  if (inFrom(at(0, a, 0))) gotDown += 1;
  else {
    const stoppedIn = `stopped ${outFromAxis().toFixed(2)} m out by ${inHerWay()}`;
    const turn = [1, -1, 2, -2, 3, -3].find((t) => inFrom(at(2, a + (t * Math.PI) / 12, 0)));
    if (turn !== undefined) {
      gotDown += 1;
      roundTheChute.push(`in at ${(a * 180 / Math.PI).toFixed(1)}° (straight in ${stoppedIn}; in at ${(turn * 15).toFixed(0)}°)`);
    } else console.log(`  in: ${(a * 180 / Math.PI).toFixed(1)}°, ${stoppedIn}, and at every turn up to 45°`);
    walkTo(at(0, a, 0), 6, () => {});
  }
  const middle = body.feet.clone();
  walkTo(start, 6, () => {});
  if (outFromAxis() > OUT - 0.5) {
    gotOut += 1;
    continue;
  }
  const stoppedBy = inHerWay();
  for (const turn of [1, -1, 2, -2, 3, -3]) {
    body.place(middle.x, middle.y, middle.z);
    walkTo(at(OUT, a + (turn * Math.PI) / 12, 0), 6, () => {});
    if (outFromAxis() > OUT - 0.5) {
      gotOut += 1;
      roundTheChute.push(`${(a * 180 / Math.PI).toFixed(1)}° (straight out stopped by ${stoppedBy}; out at ${(turn * 15).toFixed(0)}°)`);
      break;
    }
  }
}
console.log(`3. walking: down onto the floor ${gotDown}/24, out again ${gotOut}/24 (${roundTheChute.length} round something beside the pit)`);
for (const n of roundTheChute) console.log(`  round: ${n}`);
if (gotDown < 24 || gotOut < 24) failed += 1;

console.log(`\n${CONTROL ? 'CONTROL (grass laid over the pit, a triangle out of the ground): ' : ''}${failed} section(s) failing`);
if (CONTROL ? failed < 3 : failed > 0) process.exitCode = 1;
