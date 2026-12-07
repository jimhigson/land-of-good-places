/**
 * SPIKE, measurement 5: every interior — the hotel's rooms, every castle
 * floor, the reptile house, the library, the arcade.
 *
 * In each space, up to 12 clear starts beside its solids, each a 6 s random
 * walk: a new stick bearing every 0.5 s, sprint and hop at random, at 60 fps
 * and at 12 fps. Both engines get the identical script (seeded per run).
 *
 * Read: the deepest she goes into a solid below its top (`bodyDepth`, the
 * solids as `CollisionWorld` holds them); whether she fell through a floor
 * (feet more than 1 m under the lowest floor at the start); whether she left
 * the space; at the end, jitter at rest, and an 8-way escape test.
 */
import { setup, RAPIER, rng } from './setup.mts';
import { TodayBody, RapierBody, oneAtATime, clearStart, bodyDepth, IN_SOMETHING, Restless, type Body } from './bodies.mts';
import { spaceAt, HOTEL_ROOM_Z } from '../../src/world/spaces.ts';
import { circleBoundary, type ParkBoundary } from '../../src/world/boundary.ts';
import { CASTLE_FLOORS } from '../../src/world/building/floors.ts';
import { castleFloorBounds } from '../../src/world/building/floorBounds.ts';
import { HOTEL_ORIGIN_X, HOTEL_PLAY_RADIUS } from '../../src/core/constants.ts';
import { ARCADE_ORIGIN_X, ARCADE_ORIGIN_Z, ARCADE_PLAY_RADIUS } from '../../src/world/arcade/layout.ts';
import { LIBRARY_ORIGIN_X, LIBRARY_ORIGIN_Z, LIBRARY_PLAY_RADIUS } from '../../src/world/library/layout.ts';
import { REPTILE_HOUSE_ORIGIN_X, REPTILE_HOUSE_ORIGIN_Z, REPTILE_HOUSE_PLAY_RADIUS } from '../../src/world/reptileHouse/layout.ts';

// The rooms' leashes — what `setPlayBounds` binds her to in each — so both
// engines are held in the room the way the game holds her.
const leash = new Map<string, ParkBoundary>();
for (const floor of CASTLE_FLOORS) leash.set(floor.space, castleFloorBounds(floor));
for (const [space, roomZ] of HOTEL_ROOM_Z) leash.set(space, circleBoundary(HOTEL_PLAY_RADIUS, HOTEL_ORIGIN_X, roomZ));
leash.set('arcade', circleBoundary(ARCADE_PLAY_RADIUS, ARCADE_ORIGIN_X, ARCADE_ORIGIN_Z));
leash.set('library', circleBoundary(LIBRARY_PLAY_RADIUS, LIBRARY_ORIGIN_X, LIBRARY_ORIGIN_Z));
leash.set('reptileHouse', circleBoundary(REPTILE_HOUSE_PLAY_RADIUS, REPTILE_HOUSE_ORIGIN_X, REPTILE_HOUSE_ORIGIN_Z));
const { park, kw } = await setup({ rooms: [...leash.values()] });
const collision = park.world.collision;
const sample = park.sample;
const floorAt = (x: number, z: number): number => sample(x, z, sample(x, z, 1e6) + 0.1);
const lowestAt = (x: number, z: number): number => sample(x, z, -1e6);

const anchors = new Map<string, [number, number][]>();
collision.forEachSolid((s) => {
  if (s.moving) return;
  const space = spaceAt(s.centreX, s.centreZ);
  if (space === 'garden') return;
  const list = anchors.get(space) ?? [];
  list.push([s.centreX + (s.reach + 1) * 0.7, s.centreZ + (s.reach + 1) * 0.7]);
  list.push([s.centreX - (s.reach + 1) * 0.7, s.centreZ - (s.reach + 1) * 0.7]);
  anchors.set(space, list);
});

interface Start { space: string; x: number; z: number; y: number; seed: number }
const starts: Start[] = [];
const pick = rng(55);
for (const [space, list] of [...anchors.entries()].sort(([a], [b]) => a.localeCompare(b))) {
  let found = 0;
  for (let tries = 0; tries < 400 && found < 12; tries += 1) {
    const [x, z] = list[Math.floor(pick() * list.length)] as [number, number];
    if (spaceAt(x, z) !== space) continue;
    if (!leash.get(space)?.contains(x, z)) continue;
    const y = floorAt(x, z);
    // A real floor: off the edge of a room the sampler answers the planet's
    // middle (-220), which the game's play bounds keep her from reaching.
    if (!Number.isFinite(y) || y < -100) continue;
    const near = collision.near(x, z, 3);
    if (!clearStart(near, x, z, y)) continue;
    starts.push({ space, x, z, y, seed: 1000 + starts.length });
    found += 1;
  }
}
process.stderr.write(`${starts.length} starts in ${anchors.size} interior spaces: ${[...anchors.keys()].sort().join(', ')}\n`);

const makers: Record<string, () => Body> = {
  today: () => new TodayBody(collision, sample),
  rapier: oneAtATime(() => new RapierBody(RAPIER, kw.world)),
};

for (const [name, make] of Object.entries(makers)) {
  let runs = 0, inside = 0, fell = 0, left = 0, frozen = 0, jitter = 0, sliding = 0, deepest = 0;
  const notes: string[] = [];
  const bySpace = new Map<string, { runs: number; inside: number; fell: number }>();
  for (const st of starts) {
    for (const fps of [60, 12]) {
      const dt = 1 / fps;
      collision.setPlayBounds(leash.get(st.space) as ParkBoundary);
      const script = rng(st.seed);
      const body = make();
      body.place(st.x, st.y, st.z);
      const lowest = lowestAt(st.x, st.z);
      let worst = -Infinity, what = '', fellThrough = false, out = false;
      let bx = 0, bz = 0, sprint = false, hop = false;
      for (let t = 0, frame = 0; t < 6; t += dt, frame += 1) {
        if (frame % Math.round(0.5 / dt) === 0) {
          const a = script() * Math.PI * 2;
          bx = Math.cos(a);
          bz = Math.sin(a);
          sprint = script() < 0.4;
          hop = script() < 0.3;
        }
        body.step(dt, bx, bz, sprint, hop && frame % Math.round(0.5 / dt) === 1);
        const near = collision.near(body.x, body.z, 3);
        const d = bodyDepth(near, body);
        if (d.depth > worst) { worst = d.depth; what = d.what; }
        if (body.feet < lowest - 1) fellThrough = true;
        if (spaceAt(body.x, body.z) !== st.space) out = true;
      }
      const rest = new Restless();
      for (let t = 0; t < 1; t += dt) {
        body.step(dt, 0, 0, false, false);
        if (t >= 0.5) rest.see(body);
      }
      // Escape: 8 directions, walking then hopping, from where she rests.
      const rx = body.x, rz = body.z, ry = body.feet;
      let escaped = false;
      for (let k = 0; k < 8 && !escaped; k += 1) {
        for (const h of [false, true]) {
          const e = make();
          e.place(rx, ry, rz, body.airborne);
          let far = 0;
          for (let t = 0; t < 1; t += dt) {
            e.step(dt, Math.cos((k / 8) * Math.PI * 2), Math.sin((k / 8) * Math.PI * 2), false, h && t < dt * 1.5);
            far = Math.max(far, Math.hypot(e.x - rx, e.z - rz));
          }
          if (far > 0.5) { escaped = true; break; }
        }
      }
      runs += 1;
      const s = bySpace.get(st.space) ?? { runs: 0, inside: 0, fell: 0 };
      s.runs += 1;
      if (worst > IN_SOMETHING) { inside += 1; s.inside += 1; deepest = Math.max(deepest, worst); }
      if (fellThrough) { fell += 1; s.fell += 1; }
      bySpace.set(st.space, s);
      if (out) left += 1;
      if (!escaped) frozen += 1;
      if (rest.jitter) jitter += 1;
      if (rest.sliding) sliding += 1;
      if ((worst > IN_SOMETHING || fellThrough || !escaped || rest.jitter) && notes.length < 8) {
        notes.push(`${st.space} from /spawn?pos=${st.x.toFixed(2)},${st.y.toFixed(2)},${st.z.toFixed(2)} @${fps}fps: ${worst > IN_SOMETHING ? `${worst.toFixed(3)} m into ${what}` : ''}${fellThrough ? ' FELL THROUGH' : ''}${escaped ? '' : ' FROZEN'}${rest.jitter ? ` JITTER ${rest}` : ''}`);
      }
    }
  }
  console.log(`${name}: ${runs} runs; ${inside} went >5 cm into a solid (deepest ${deepest.toFixed(3)} m); ${fell} fell through a floor; ${left} left their space; ${frozen} frozen; at rest ${jitter} jittering, ${sliding} sliding`);
  console.log(`   by space: ${[...bySpace.entries()].map(([k, v]) => `${k} ${v.inside}/${v.runs}${v.fell ? ` fell ${v.fell}` : ''}`).join(', ')}`);
  for (const n of notes) console.log('   ', n);
}
