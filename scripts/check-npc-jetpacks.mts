/**
 * **Children with jet packs, and children going about together.** Jim, 30 Dec
 * 2026: *"Make some of the NPCs randomly get jet packs, like about 5% and they
 * fly quickly around the park instead of walking. Secondarily, make the NPCs
 * walk together, side by side sometimes, and also fly together in their jet
 * packs."*
 *
 * Asked of the built park, whichever `LGP_SEED` picks:
 *
 * 1. **How many fly**: about 5% of the crowd, and never fewer than two.
 * 2. **Every flight that could be planned**, between every two attractions,
 *    for one and for two abreast: how many find a way at all, and each carried
 *    along with a ball the width of a child, meeting nothing solid, in the park,
 *    under the ceiling, straight up off the ground and straight down onto it.
 * 3. **The living park, for some minutes** ({@link SECONDS}): no flyer's body
 *    is ever inside anything solid, moving rides too, nor out of the park; they
 *    are much faster than anybody walking; each lands where a child can stand
 *    and walk off; two are sent up together from `/jetpacks`'s own spot and keep
 *    beside each other; and those walking together are side by side most of the
 *    way, in file some of it, and never inside each other.
 * 4. **She stands still beside a pair out walking**: both of them stop to talk
 *    to her, and then they walk on together.
 *
 * Proved red with `--mutate=…`: `none` (no air to fly in), `blind` (the map of
 * the air says nothing stands anywhere), `ghost` (blind, and a flyer's body
 * goes through things), `anywhere` (she goes up and comes down under
 * anything), `file` (never room abreast), `merge` (every place is the same
 * place, nobody steps aside, and bodies pass through each other), `alone`
 * (nobody joins in when the one beside her stops to talk), `cold` (no pack's
 * fire is drawn).
 */
import './headless-canvas.mjs';
import { type BufferGeometry, type Mesh, PerspectiveCamera, Scene, type ShaderMaterial, Vector3, type WebGLRenderer } from 'three';
import { buildHeadlessPark, quietly } from './park-harness.mts';
import { InputSystem } from '../src/core/input/InputSystem.ts';
import { Rng } from '../src/core/mathUtils.ts';
import { CLOCK, THROWN } from '../src/art/effects/flyingSparks.ts';
import { WORN_PACKS } from '../src/art/models/jetpack.ts';
import { CrowdBody } from '../src/entities/npc/crowdBody.ts';
import { NPC_RADIUS, NPC_WALK_SPEED, type NpcCharacter } from '../src/entities/npc/NpcCharacter.ts';
import { NPC_COUNT, NpcSystem } from '../src/entities/npc/NpcSystem.ts';
import { AirMap } from '../src/entities/npc/together/airMap.ts';
import { FlightPath, type FlightPoint } from '../src/entities/npc/together/flightPath.ts';
import { APART, VISITORS_FLY_CEILING } from '../src/entities/npc/together/numbers.ts';
import { OpenSky } from '../src/entities/npc/together/openSky.ts';
import { Outing } from '../src/entities/npc/together/outing.ts';
import type { FrameContext } from '../src/core/types.ts';
import { PARK_BOUNDARY } from '../src/world/boundary.ts';
import { parkPointOfWorld, worldOf } from '../src/world/geo/parkPoint.ts';
import { SPACE_GARDEN } from '../src/world/spaces.ts';
import { altitudeAt, liftFromGround } from '../src/world/terrain.ts';
import { upFor } from '../src/world/up.ts';

const DT = 1 / 60;
const SECONDS = Number(process.env.SECONDS ?? 240);
/** Half her own body's width all round: anything met with this is well inside her way. */
const BALL = NPC_RADIUS;
/** Her middle, metres over her feet. */
const MIDDLE = 1;
/** A body this much smaller than hers, metres, touching something is hers inside it. */
const INSIDE_BY = 0.06;

const mutate = process.argv.find((arg) => arg.startsWith('--mutate='))?.slice('--mutate='.length) ?? '';
if (mutate === 'blind' || mutate === 'ghost') AirMap.prototype.topNear = () => 0;
if (mutate === 'anywhere') (OpenSky.prototype as unknown as { open(): boolean }).open = () => true;
if (mutate === 'alone') Outing.prototype.joinsIn = () => false;
if (mutate === 'file') (Outing.prototype as unknown as { roomAbreast(): boolean }).roomAbreast = () => false;

const failures: string[] = [];
const check = (ok: boolean, message: string): void => {
  if (!ok) failures.push(message);
};

const { world } = buildHeadlessPark();
const { npcs, physics } = world;
const { outings } = npcs;
if (!outings) throw new Error('nobody goes about together: the part is not here (lib/eagerInteriors.mts)');
if (mutate === 'none') outings.air = null;
if (mutate === 'merge') {
  (NpcSystem.prototype as unknown as { stepAside(): void }).stepAside = () => undefined;
  const own = (Outing.prototype as unknown as { place(dt: number): void }).place;
  (Outing.prototype as unknown as { place(dt: number): void }).place = function (this: { places: Vector3[]; at: Vector3 }, dt) {
    own.call(this, dt);
    for (const place of this.places) place.copy(this.at);
  };
}
if (mutate === 'ghost' || mutate === 'merge') {
  const through = (body: CrowdBody, x: number, y: number, z: number): void => {
    body.body.place(body.feet.x + x, body.feet.y + y, body.feet.z + z);
  };
  if (mutate === 'ghost') {
    CrowdBody.prototype.fly = function (flight, dt) {
      through(this, flight.x * dt, flight.y * dt, flight.z * dt);
    };
  } else {
    CrowdBody.prototype.walk = function (vx, vz, dt) {
      const x = this.feet.x + vx * dt;
      const z = this.feet.z + vz * dt;
      this.body.place(x, outings.grid.floorNear(x, z, this.feet.y), z);
      this.body.grounded = true;
      this.body.supported = true;
      this.body.velocity.set(vx, 0, vz);
    };
  }
}

// ------------------------------------------------------------ 1. how many

const flyers = outings.children.filter((one) => one.jetpack).map((one) => one.character);
const share = flyers.length / NPC_COUNT;
check(flyers.length >= 2, `${flyers.length} of ${NPC_COUNT} children have a jet pack: there are to be at least two`);
check(flyers.length === 2 || (share >= 0.03 && share <= 0.08), `${flyers.length} of ${NPC_COUNT} children have a jet pack, ${(share * 100).toFixed(1)}%: about 5% was asked for`);
check(flyers.every((one) => one.avatar.jetpack !== undefined && !one.usesWheelchair), 'a flyer has no pack on, or is in a wheelchair');

// ------------------------------------------------- 2. every flight there is

const _up = new Vector3();
const _a = new Vector3();
const _b = new Vector3();
const point: FlightPoint = { x: 0, z: 0, height: 0 };
/** Her middle over the ground at (x, z), `height` up. */
const middleAt = (x: number, z: number, height: number, target: Vector3): Vector3 => liftFromGround(x, z, height + MIDDLE, target);
const meets = (a: Vector3, b: Vector3): string | null => {
  const met = physics.sweepMeets(BALL, a.x, a.y, a.z, b.x, b.y, b.z, { people: false });
  return met ? (physics.infoOf(met.collider)?.what ?? 'something') : null;
};

const { air } = outings;
let planned = 0;
let found = 0;
let metres = 0;
if (air) {
  air.beginFrame(Infinity);
  const places = npcs.planner.destinationsIn(SPACE_GARDEN).filter((place) => place.space === SPACE_GARDEN);
  const rng = new Rng(4);
  const hits: string[] = [];
  for (const many of [1, 2]) {
    const skies = places.map((place) => {
      const sky = new OpenSky(air, physics, outings.grid, VISITORS_FLY_CEILING);
      sky.look(place.x, place.z, many, 1);
      while (sky.state === 'looking') sky.step();
      return sky;
    });
    const without = places.filter((_, i) => skies[i]!.state !== 'ready');
    check(without.length <= places.length * 0.2, `nowhere to land for ${many} near ${without.map((place) => place.id).join(', ')}`);
    for (const from of skies) {
      for (const to of skies) {
        if (from.state !== 'ready' || to.state !== 'ready' || from === to) continue;
        planned += 1;
        const path = new FlightPath(air, PARK_BOUNDARY, rng, VISITORS_FLY_CEILING);
        path.plan(from.x, from.z, to.x, to.z, many > 1);
        while (path.state === 'looking') path.look();
        if (path.state !== 'ready') continue;
        found += 1;
        metres += path.length;
        const [first, last] = [path.pointAt(0, point).height, path.pointAt(path.length, { x: 0, z: 0, height: 0 }).height];
        for (const [sky, height, which] of [[from, first, 'up'], [to, last, 'down']] as const) {
          for (let i = 0; i < many; i += 1) {
            const side = APART * (i - (many - 1) / 2);
            const x = sky.x + sky.facingZ * side;
            const z = sky.z - sky.facingX * side;
            const met = meets(middleAt(x, z, 0.2, _a), middleAt(x, z, height, _b));
            if (met) hits.push(`straight ${which} at (${x.toFixed(1)}, ${z.toFixed(1)}): ${met}`);
          }
        }
        middleAt(from.x, from.z, first, _a);
        for (let s = 1; s < path.length; s += 1) {
          path.pointAt(s, point);
          if (point.height > VISITORS_FLY_CEILING + 0.01) hits.push(`${point.height.toFixed(1)} m up at (${point.x.toFixed(0)}, ${point.z.toFixed(0)}), over the ceiling of ${VISITORS_FLY_CEILING}`);
          if (PARK_BOUNDARY.distanceToEdge(point.x, point.z) < BALL) hits.push(`out of the park at (${point.x.toFixed(0)}, ${point.z.toFixed(0)})`);
          middleAt(point.x, point.z, point.height, _b);
          const met = meets(_a, _b);
          if (met) hits.push(`along the way at (${point.x.toFixed(0)}, ${point.z.toFixed(0)}), ${point.height.toFixed(1)} m up: ${met}`);
          _a.copy(_b);
        }
      }
    }
  }
  check(hits.length === 0, `${hits.length} places where a planned flight meets something, the first of them: ${hits.slice(0, 5).join('; ')}`);
  check(found >= planned * 0.9, `only ${found} of ${planned} flights found a way`);
}

// ------------------------------------------------------- 3. the living park

const input = new InputSystem();
const cameraForward = new Vector3(0, 0, 1);
const playerPosition = new Vector3(0, 0, 0);
let frame = 0;
const tick = (): void => {
  const context: FrameContext = { dt: DT, elapsed: frame * DT, input, playerPosition, cameraForward, frame } as FrameContext;
  quietly(() => world.update(context));
  physics.step(DT);
  frame += 1;
};

const inside: string[] = [];
const outside: string[] = [];
const landings: string[] = [];
const overlaps: string[] = [];
const flights = new Map<NpcCharacter, number>(flyers.map((one) => [one, 0]));
const wasFlying = new Set<NpcCharacter>();
const speeds: number[] = [];
const last = new Map<NpcCharacter, Vector3>(flyers.map((one) => [one, one.position.clone()]));
let flyingFrames = 0;
let landed = 0;
let highest = 0;
const parties = new Set<Outing>();
let walkFrames = 0;
let sideBySide = 0;
let inFile = 0;
/** Frames the park's fire was drawn with somebody up, and those where any had just come out. */
if (mutate === 'cold') WORN_PACKS.clear();
let fireLooks = 0;
let fireSeen = 0;
const fires = world.packFires.root.children[0] as Mesh<BufferGeometry, ShaderMaterial>;
const thrown = (fires.geometry.getAttribute('aThrown') as unknown as { data: { array: Float32Array } }).data.array;
const looker = new PerspectiveCamera(50, 1, 0.1, 500);
looker.position.set(0, 60, 60); // flat-ok: only somewhere to look from
const nowhere = new Scene();
let pairInTheAir = 0;
let pairBeside = 0;

const high = ({ position: { x, y, z } }: NpcCharacter): number => altitudeAt(x, y, z);
const watch = (): void => {
  for (const one of flyers) {
    const { x, y, z } = one.position;
    upFor(x, y, z, _up);
    if (one.flying) {
      flyingFrames += 1;
      if (!wasFlying.has(one)) flights.set(one, flights.get(one)! + 1);
      wasFlying.add(one);
      const up = high(one);
      highest = Math.max(highest, up);
      const shape = { radius: one.body.shape.radius - INSIDE_BY, height: one.body.shape.height - INSIDE_BY * 2 };
      const clear = physics.standsClear(shape, x + _up.x * INSIDE_BY, y + _up.y * INSIDE_BY, z + _up.z * INSIDE_BY, { people: false, exclude: one.body.body.collider });
      if (!clear) inside.push(`${one.name} at ${(frame * DT).toFixed(1)} s, (${x.toFixed(1)}, ${z.toFixed(1)}), ${up.toFixed(1)} m up`);
      const foot = worldOf(parkPointOfWorld(x, y, z), 0, _a);
      if (PARK_BOUNDARY.distanceToEdge(foot.x, foot.z) < 0) outside.push(`${one.name} at (${x.toFixed(1)}, ${z.toFixed(1)})`);
      if (up > 3) speeds.push(last.get(one)!.distanceTo(one.position) / DT);
    } else if (wasFlying.delete(one)) {
      landed += 1;
      if (!outings.grid.isOpenAt(x, z, y) || !physics.standsClear(one.body.shape, x, y + 0.05, z, { people: false, exclude: one.body.body.collider })) landings.push(`${one.name} at (${x.toFixed(1)}, ${z.toFixed(1)}), ${altitudeAt(x, y, z).toFixed(1)} m up`); // flat-ok: a nudge off the floor, 5 cm
    }
    last.get(one)!.copy(one.position);
  }
  if (flyers.some((one) => one.flying && high(one) > 3)) {
    // What is handed to the picture as it is drawn.
    fires.onBeforeRender({} as WebGLRenderer, nowhere, looker, fires.geometry, fires.material, null as never);
    fireLooks += 1;
    const now = (frame * DT) % CLOCK;
    let fresh = false;
    for (let o = 0; o < thrown.length; o += THROWN) fresh ||= thrown[o + 7]! > 0 && now - thrown[o + 6]! < 0.2;
    if (fires.visible && fresh) fireSeen += 1;
  }
  for (const outing of outings.all) {
    const { members } = outing;
    if (members.length < 2) continue;
    for (let i = 1; i < members.length; i += 1) {
      const gap = members[i]!.position.distanceTo(members[i - 1]!.position);
      if (gap < NPC_RADIUS * 2 - INSIDE_BY) overlaps.push(`${members[i]!.name} and ${members[i - 1]!.name}, ${gap.toFixed(2)} m`);
    }
    const beside = members.every((one) => one.position.distanceTo(outing.placeOf(one) as Vector3) < 1);
    if (outing.phase === 'fly') {
      pairInTheAir += 1;
      if (beside) pairBeside += 1;
    }
    if (outing.phase !== 'walk') continue;
    parties.add(outing);
    walkFrames += 1;
    if (outing.abreast && beside) sideBySide += 1;
    if (!outing.abreast) inFile += 1;
  }
};

const shown = npcs.showTogether(true, () => undefined);
if (mutate !== 'none') check(shown, '`/jetpacks` found nowhere in this park to put two flyers');
for (let i = 0; i < SECONDS / DT; i += 1) {
  tick();
  watch();
}

// ------------------------------------------- 4. stood still beside a pair

/** Pairs she stood by, those that both stopped to talk, and those that then walked on together. */
let stoodBy = 0;
let bothTalked = 0;
let walkedOn = 0;
/** What a child's driver keeps about chatting. */
interface Chatting {
  readonly chatBubbleText: string | null;
  readonly chat: { cooldown: number; readonly slot: { readonly full: boolean } };
}
const { wanderDrivers } = npcs as unknown as { wanderDrivers: Chatting[] };
const chatOf = (one: NpcCharacter): Chatting => wanderDrivers[npcs.children.indexOf(one)]!;
const saying = (one: NpcCharacter): boolean => chatOf(one).chatBubbleText !== null;
for (let i = 0; i < 300 / DT && stoodBy < 6; i += 1) {
  tick();
  const pair = outings.all.find((outing) => outing.phase === 'walk' && !outing.byAir && outing.members.length === 2);
  if (!pair) continue;
  const [one, other] = [...pair.members] as [NpcCharacter, NpcCharacter];
  // Beside them, a little ahead.
  const x = pair.at.x + Math.sin(one.facingAngle) * 3 + 1;
  const z = pair.at.z + Math.cos(one.facingAngle) * 3;
  const y = outings.grid.floorNear(x, z, pair.at.y);
  if (!outings.grid.isOpenAt(x, z, y)) continue;
  if (chatOf(one).chat.slot.full) continue;
  // One is ready for a chat, and the other would not be for a minute but for her friend.
  chatOf(one).chat.cooldown = 0;
  chatOf(other).chat.cooldown = 60;
  playerPosition.set(x, y, z);
  stoodBy += 1;
  let both = false;
  let went = false;
  for (let j = 0; j < 40 / DT; j += 1) {
    tick();
    both ||= saying(one) && saying(other);
    if (both && !saying(one) && !saying(other) && pair.phase === 'walk' && pair.abreast) went = true;
    if (went) break;
  }
  if (both) bothTalked += 1;
  if (went) walkedOn += 1;
}
if (mutate !== 'none') {
  check(stoodBy >= 3, `only ${stoodBy} pairs to stand beside in 300 s`);
  check(bothTalked >= stoodBy * 0.6, `she stood still beside ${stoodBy} pairs, and both of them stopped to talk in ${bothTalked}`);
  check(walkedOn >= bothTalked * 0.6, `${bothTalked} pairs talked to her, and ${walkedOn} of them walked on together`);
}

speeds.sort((a, b) => a - b);
const fast = speeds[speeds.length >> 1] ?? 0;
check([...flights.values()].every((many) => many >= Math.max(1, Math.floor(SECONDS / 120))), `flights in ${SECONDS} s: ${[...flights].map(([one, many]) => `${one.name} ${many}`).join(', ')}`);
check(landed > 0, 'nobody who flew ever landed');
check(fast > NPC_WALK_SPEED * 2, `they fly at ${fast.toFixed(1)} m/s, half the time slower than that: not quick against a walk of ${NPC_WALK_SPEED}`);
check(inside.length === 0, `a flyer's body was inside something solid for ${inside.length} frames of ${flyingFrames}: ${inside.slice(0, 4).join('; ')}`);
check(outside.length === 0, `a flyer was out of the park for ${outside.length} frames: ${outside.slice(0, 3).join('; ')}`);
check(landings.length === 0, `${landings.length} of ${landed} landings were where a child cannot stand: ${landings.slice(0, 4).join('; ')}`);
check(fireLooks > 0 && fireSeen > fireLooks * 0.9, `with somebody up in the air, fire came out of a jet pack in ${fireSeen} pictures of ${fireLooks}`);
check(pairInTheAir / 60 > 3, `two flew together for ${(pairInTheAir * DT).toFixed(1)} s`);
check(pairBeside > pairInTheAir * 0.8, `two flying together were both within a metre of their places ${((100 * pairBeside) / Math.max(1, pairInTheAir)).toFixed(0)}% of the time`);
check(parties.size >= 3, `${parties.size} parties walked together in ${SECONDS} s`);
check(sideBySide > walkFrames * 0.6, `those walking together were side by side ${((100 * sideBySide) / Math.max(1, walkFrames)).toFixed(0)}% of the time`);
check(overlaps.length === 0, `two in a party were inside each other for ${overlaps.length} frames: ${overlaps.slice(0, 3).join('; ')}`);

process.stderr.write(
  `check:npc-jetpacks: ${flyers.length} of ${NPC_COUNT} children fly (${(share * 100).toFixed(1)}%: ${flyers.map((one) => one.name).join(', ')}); ` +
    `${found} of ${planned} flights planned, ${(metres / 1000).toFixed(1)} km swept; in ${SECONDS} s ${[...flights.values()].reduce((a, b) => a + b, 0)} flights, ` +
    `${landed} landings, up to ${highest.toFixed(1)} m, ${fast.toFixed(1)} m/s; two together in the air ${(pairInTheAir * DT).toFixed(0)} s, beside each other ${((100 * pairBeside) / Math.max(1, pairInTheAir)).toFixed(0)}%; ` +
    `${parties.size} parties on foot, side by side ${((100 * sideBySide) / Math.max(1, walkFrames)).toFixed(0)}%, in file ${((100 * inFile) / Math.max(1, walkFrames)).toFixed(0)}%. ` +
    `She stood by ${stoodBy} pairs: ${bothTalked} both talked to her, ${walkedOn} walked on together. ` +
    `Nothing here says how it looks.\n`,
);
if (failures.length > 0) {
  console.error(`check:npc-jetpacks FAILED\n  - ${failures.join('\n  - ')}`);
  process.exit(1);
}
console.log('check:npc-jetpacks OK');
process.exit(0);
