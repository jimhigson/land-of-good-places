/**
 * **`check:penguin-house`: feeding time can be won and only by feeding all six,
 * and nobody can get stuck in there.** Built from the room itself
 * (`world/penguinHouse/room.ts`) in a physics world of its own.
 */
import './headless-canvas.mjs';
import { Box3, BoxGeometry, Group, Mesh, Vector3 } from 'three';
import { Rng } from '../src/core/mathUtils.ts';
import { SECRETS } from '../src/state/secrets.ts';
import { PENGUIN_HOUSE_IN_PARK } from '../src/world/penguinHouse/dimensions.ts';
import { gameStore } from '../src/state/store.ts';
import { quietly } from './park-harness.mts';
import { RealPlayer } from './realPlayer.mts';
import { Physics } from '../src/physics/Physics.ts';
import { FeedingGame } from '../src/world/penguinHouse/feedingGame.ts';
import { PENGUIN_ARRIVAL, PENGUIN_FLOOR_Y, PENGUIN_ORIGIN_X, PENGUIN_ORIGIN_Z, PENGUIN_ROOM_RADIUS, HALL_LAMPS, SLIDE_TOP_SPOT, KEEPER_SPOT, ZOO_KEEPER, amongPenguins, fenceZ, inWater, gripAt, penguinStandSpots, poolDepth, slidePath, toPicture, toRoom } from '../src/world/penguinHouse/layout.ts';
import { mirrorRime, RIME_FROM } from '../src/world/penguinHouse/rime.ts';
import { WATER_BOX } from '../src/world/penguinHouse/water.ts';
import { type Penguin, Penguins } from '../src/world/penguinHouse/Penguins.ts';
import { IceSlide, PENGUIN_SLIDE_SECRET } from '../src/world/penguinHouse/iceSlide.ts';
import { PetIceSlides } from '../src/world/penguinHouse/petSlides.ts';
import { furnishPenguinRoom } from '../src/world/penguinHouse/room.ts';
import { flakesOver } from '../src/world/penguinHouse/snowMachine.ts';
import { PAINT_SPOT, STALL_KEEPER, SUIT_SPOT, SUIT_STAND, stallToPicture } from '../src/world/penguinHouse/stallPlan.ts';
import { PENGUIN_SUIT } from '../src/world/penguinHouse/suit.ts';
import { CATCHES, dressedAsPenguin, FishForHer, fishSnack, LIES, MISSES_BY, WAITS } from '../src/world/penguinHouse/fishForHer.ts';
import { PENGUIN_SUIT_ITEM } from '../src/world/building/shops/catalogue.ts';
import { bitePoses } from '../src/entities/eatingPose.ts';
import { PenguinStall } from '../src/world/penguinHouse/stall.ts';
import { ZooKeeper } from '../src/world/penguinHouse/ZooKeeper.ts';

let failures = 0;
const say = (ok: boolean, line: string): void => {
  if (!ok) failures += 1;
  console.log(`  ${ok ? '✓' : '✗'} ${line}`);
};

const physics = new Physics();
const roomRoot = new Group();
roomRoot.position.set(PENGUIN_ORIGIN_X, PENGUIN_FLOOR_Y, PENGUIN_ORIGIN_Z);
const { picture, tops } = furnishPenguinRoom({ roomRoot, physics });
await PENGUIN_SUIT.load();
let painted = 0;
const stall = new PenguinStall(() => (painted += 1));
picture.add(stall.root);
stall.makeSolid(physics);
roomRoot.updateMatrixWorld(true);
const penguins = new Penguins(physics);
physics.step(1 / 60);

// ------------------------------------------------------------ feeding time
console.log('Feeding time');
const HAND = { x: 0.4, y: 1.6, z: fenceZ(0) + 0.6 };
const DT = 1 / 30;
type Thrower = (game: FeedingGame, rng: Rng) => { x: number; z: number } | null;
/** Where a child might throw, from the worst thrower to the best. */
const THROWERS: Record<string, Thrower> = {
  'throws anywhere': (_, rng) => ({ x: rng.range(-9, 4), z: rng.range(-7, 1.5) }),
  'always the same place': () => ({ x: -3, z: 0 }),
  'straight at a hungry one': (game, rng) => rng.pick(game.hungry as Penguin[]),
  'waits for each to be eaten': (game, rng) => (game.fish.length === 0 ? rng.pick(game.hungry as Penguin[]) : null),
};
const LONGEST = 240;
for (const [what, thrower] of Object.entries(THROWERS)) {
  const took: number[] = [];
  const threw: number[] = [];
  const last = new Map<string, number>();
  let early = 0;
  for (let seed = 1; seed <= 8; seed += 1) {
    const rng = new Rng(seed * 7919);
    penguins.settle();
    for (let t = 0; t < seed * 3; t += DT) {
      penguins.update(DT, { x: 0, z: 3.2, slide: null });
      physics.step(DT);
    }
    const game = new FeedingGame(penguins);
    game.start();
    let t = 0;
    let thrown = 0;
    let final = '';
    let next = 0;
    while (t < LONGEST && !game.won) {
      if (t >= next && game.ready) {
        const at = thrower(game, rng);
        if (at && game.throwTo(HAND, at.x, at.z)) thrown += 1;
        next = t + rng.range(0.5, 1.6);
      }
      if (game.hungry.length === 1) final = game.hungry[0]!.look.id;
      game.update(DT);
      penguins.update(DT, { x: 0, z: 3.2, slide: null });
      physics.step(DT);
      t += DT;
      if (game.won && penguins.all.some(({ eaten }) => eaten === 0)) early += 1;
    }
    took.push(game.won ? t : Infinity);
    threw.push(thrown);
    last.set(final, (last.get(final) ?? 0) + 1);
    if (!game.won) console.log(`    seed ${seed}: still hungry: ${game.hungry.map((one) => `${one.look.id} ${one.doing} at (${one.x.toFixed(1)}, ${one.y.toFixed(1)}, ${one.z.toFixed(1)})`).join('; ')}; fish at ${game.fish.map(({ x, z }) => `(${x.toFixed(1)}, ${z.toFixed(1)})`).join(' ')}`);
    game.stop();
  }
  say(took.every(Number.isFinite), `${what}: all six fed in ${took.map((t) => t.toFixed(0)).join(', ')} s, with ${threw.join(', ')} fish; last to eat: ${[...last].map(([id, n]) => `${id} ${n}`).join(', ')}`);
  say(early === 0, `${what}: won with nobody hungry, ${early} times otherwise`);
}

// ------------------------------------------------- what they do all day
console.log('Between feeding times, with her at the wall for five minutes');
{
  penguins.settle();
  const [idle, longest, now, slid, wet] = [new Map<string, number>(), new Map<string, number>(), new Map<string, number>(), new Set<string>(), new Set<string>()];
  const was = new Map<string, { x: number; z: number }>();
  let frames = 0;
  let row = 0;
  for (let t = 0; t < 300; t += DT, frames += 1) {
    penguins.update(DT, { x: 0, z: 3.2, slide: null });
    physics.step(DT);
    let atWall = 0;
    for (const { look: { id }, x, z, doing } of penguins.all) {
      const before = was.get(id);
      const stood = before !== undefined && Math.hypot(x - before.x, z - before.z) / DT < 0.1;
      was.set(id, { x, z });
      idle.set(id, (idle.get(id) ?? 0) + (stood ? 1 : 0));
      now.set(id, stood ? (now.get(id) ?? 0) + DT : 0);
      longest.set(id, Math.max(longest.get(id) ?? 0, now.get(id)!));
      if (doing === 'slide') slid.add(id);
      if (doing === 'swim') wet.add(id);
      if (now.get(id)! > 1 && z > fenceZ(x) - 1.7) atWall += 1;
    }
    if (atWall >= 3) row += 1;
  }
  const share = [...idle].map(([id, n]) => [id, n / frames] as const);
  say(share.every(([, n]) => n < 0.3), `still for ${share.map(([id, n]) => `${id} ${(n * 100).toFixed(0)}%`).join(', ')} of it, 30% allowed`);
  say(Math.max(...longest.values()) < 9, `none of them for longer than ${Math.max(...longest.values()).toFixed(1)} s at a time, 9 allowed`);
  say(row === 0, `three or more in a row at the wall for ${(row * DT).toFixed(1)} s`);
  say(slid.size === 6 && wet.size === 6, `${slid.size} of 6 went down the slide and ${wet.size} swam`);
}

// ------------------------------------------------------- her pets on the slide
console.log('A pet of hers, on the slide by itself');
{
  let [at, home, down, lowest, over] = [new Vector3(), 0, 0, Infinity, 0];
  const shape = new Group();
  const start = toRoom(-3, 4.4);
  shape.position.set(PENGUIN_ORIGIN_X + start.x, PENGUIN_FLOOR_Y, PENGUIN_ORIGIN_Z + start.z);
  let on = false;
  const pet = {
    root: shape, ownBox: new Box3(new Vector3(-0.2, 0, -0.3), new Vector3(0.2, 0.5, 0.3)), drawn: true,
    get onSlide() { return on; },
    carriedAt(feet: Readonly<Vector3>): void {
      on = true;
      shape.position.copy(feet);
      const p = toPicture(feet.x - PENGUIN_ORIGIN_X, feet.z - PENGUIN_ORIGIN_Z);
      const y = feet.y - PENGUIN_FLOOR_Y;
      lowest = Math.min(lowest, y);
      // Low over the wall of ice is through it.
      if (Math.abs(p.z - fenceZ(p.x)) < 0.25 && y < 0.9) over += 1;
    },
  };
  let dry: readonly Vector3[] = [];
  const slides = new PetIceSlides(penguins, () => { down += 1; });
  slides.line = { freeToSlide: () => (on ? [] : [pet]), hopHome: (_, spots) => { on = false; home += 1; dry = spots; at = shape.position.clone(); shape.position.set(PENGUIN_ORIGIN_X + start.x, PENGUIN_FLOOR_Y, PENGUIN_ORIGIN_Z + start.z); } };
  penguins.settle();
  for (let t = 0; t < 240; t += DT) {
    slides.update(DT, { x: 0, z: 3.2 }, true, null);
    penguins.update(DT, { x: 0, z: 3.2, slide: slides.sliding });
    physics.step(DT);
  }
  const inside = dry.filter((p) => { const { x, z } = toPicture(p.x - PENGUIN_ORIGIN_X, p.z - PENGUIN_ORIGIN_Z); return amongPenguins(x, z, -0.6); });
  say(down >= 3 && home >= down, `in four minutes it slid into the pool ${down} times and went home ${home} times, last from ${(at.y - PENGUIN_FLOOR_Y).toFixed(1)} m`);
  say(over === 0 && lowest > -0.4, `through the wall for ${over} frames, never lower than ${lowest.toFixed(2)} m`);
  say(dry.length > 0 && inside.length === 0, `${dry.length} places for it to come down on, ${inside.length} of them on the penguins' side`);
}

// ------------------------------------------------------- the snow and the water
console.log('The snow and the sheet of water');
{
  const CELL = 1.5;
  const flakes = flakesOver(tops);
  const snowed = new Set(flakes.map(({ x, z }) => `${Math.floor(x / CELL)},${Math.floor(z / CELL)}`));
  let [cells, white] = [0, 0];
  const { data, width } = mirrorRime(WATER_BOX).image as { data: Uint8Array; width: number };
  const frosted = (x: number, z: number): boolean => {
    const [i, j] = [((x - WATER_BOX.x) / WATER_BOX.halfX + 1) / 2, ((z - WATER_BOX.z) / WATER_BOX.halfZ + 1) / 2].map((at) => Math.min(width - 1, Math.max(0, Math.floor(at * width))));
    return data[(j! * width + i!) * 2]! / 255 > RIME_FROM.light;
  };
  const clear = { people: 0, penguins: 0 };
  const [floor, mirror] = [{ people: 0, penguins: 0 }, { people: 0, penguins: 0 }];
  for (let i = -10; i < 10; i += 1) for (let j = -10; j < 10; j += 1) {
    if (Math.hypot((i + 0.5) * CELL, (j + 0.5) * CELL) > PENGUIN_ROOM_RADIUS - 0.7) continue;
    cells += 1;
    if (snowed.has(`${i},${j}`)) white += 1;
  }
  say(white / cells > 0.8, `of the hall's ${cells} squares ${CELL} m wide, a flake comes down on ${((white / cells) * 100).toFixed(0)}% in every round of puffs; 80% wanted; ${flakes.length} flakes`);
  for (let x = -PENGUIN_ROOM_RADIUS; x < PENGUIN_ROOM_RADIUS; x += 0.1) for (let z = -PENGUIN_ROOM_RADIUS; z < PENGUIN_ROOM_RADIUS; z += 0.1) {
    if (Math.hypot(x, z) > PENGUIN_ROOM_RADIUS || poolDepth(x, z) > 0) continue;
    // What stands on it is not floor.
    if (tops(x, z) > 0.12) continue;
    const side = amongPenguins(x, z) ? 'penguins' : 'people';
    floor[side] += 1;
    if (inWater(x, z)) mirror[side] += 1;
    if (inWater(x, z) && !frosted(x, z)) clear[side] += 1;
  }
  const all = (mirror.people + mirror.penguins) / (floor.people + floor.penguins);
  const [people, theirs] = [mirror.people / floor.people, mirror.penguins / floor.penguins];
  say(Math.abs(all - 0.45) < 0.04 && people > 1 / 3 && theirs > 1 / 3, `the sheet covers ${(all * 100).toFixed(1)}% of the floor there is to walk on, about 45% wanted: ${(people * 100).toFixed(0)}% of the people's side and ${(theirs * 100).toFixed(0)}% of the penguins', a third of each at the least`);
  const [plain, ours, birds] = [(clear.people + clear.penguins) / (mirror.people + mirror.penguins), clear.people / mirror.people, clear.penguins / mirror.penguins];
  say(plain > 0.5 && plain < 0.68 && Math.min(ours, birds) > 0.4, `${(plain * 100).toFixed(0)}% of the sheet is clear mirror, half to two thirds wanted, and the rest frosted: ${(ours * 100).toFixed(0)}% of the people's side and ${(birds * 100).toFixed(0)}% of the penguins' clear, 40% of each at the least`);
}

// --------------------------------------------------------------- the ice slide
console.log('Her on the ice slide');
// Nobody moves the penguins from here on: down off the steps, or whoever was last on them stands in her way for good.
penguins.settle();
physics.step(1 / 60);
/** How high the bottom of the trough is by a place on it. */
const path = slidePath();
function iceUnder({ x, z }: { x: number; z: number }): number {
  let best = Infinity;
  let y = 0;
  for (const p of path) {
    const far = Math.hypot(p.x - x, p.z - z);
    if (far < best) [best, y] = [far, p.y];
  }
  return y;
}
const lies = new Vector3();
{
  const OX = PENGUIN_ORIGIN_X;
  const OZ = PENGUIN_ORIGIN_Z;
  const slide = new IceSlide(physics, () => undefined);
  const found = (): boolean => gameStore.get().collection[PENGUIN_SLIDE_SECRET]?.discovered === true;
  for (const wheelchair of [false, true]) {
    for (const fps of [60, 30, 120]) {
      gameStore.setWheelchair(wheelchair);
      const her = quietly(() => new RealPlayer(physics, OX, OZ));
      const { player } = her;
      const already = found();
      her.teleportTo(OX + SLIDE_TOP_SPOT.x, PENGUIN_FLOOR_Y + SLIDE_TOP_SPOT.y!, OZ + SLIDE_TOP_SPOT.z);
      const onward = toRoom(1, 0);
      let t = 0;
      let slid = false;
      let from = 0;
      let down = 0;
      let high = 0;
      let fastest = 0;
      let off = 0;
      const foot = { x: 0, y: 0, z: 0 };
      while (t < 30) {
        const dt = 1 / fps;
        t += dt;
        const walk = !slid;
        her.push(dt, walk ? onward.x * 3 : 0, walk ? onward.z * 3 : 0, false, false);
        slide.update(dt, player);
        physics.step(dt);
        if (slide.sliding) {
          if (!slid) from = t;
          slid = true;
          if (slide.going) down = t - from;
          slide.lyingAt(lies);
          const there = toPicture(lies.x - OX, lies.z - OZ);
          if (slide.going) high = Math.max(high, lies.y - PENGUIN_FLOOR_Y - iceUnder(there));
          fastest = Math.max(fastest, slide.going?.speed ?? 0);
          off = Math.max(off, slide.offLine);
        } else if (slid) break;
      }
      const at = toPicture(player.position.x - OX, player.position.z - OZ);
      Object.assign(foot, { x: at.x, y: player.position.y - PENGUIN_FLOOR_Y, z: at.z });
      const inPoolNow = poolDepth(at.x, at.z) > 0;
      say(slid && !player.riding && inPoolNow && down < 4.2 && fastest > 10 && off < 1.4, `${wheelchair ? 'in her wheelchair, ' : ''}${fps} fps: down in ${down.toFixed(1)} s, ${fastest.toFixed(1)} m/s at the fastest, ${off.toFixed(2)} m from the ice's middle and ${high.toFixed(2)} m over it at the most; got up at (${foot.x.toFixed(1)}, ${foot.y.toFixed(1)}, ${foot.z.toFixed(1)})`);
      if (!already) say(found(), 'the secret is hers');
      her.teleportTo(0, 0, 0);
    }
  }
}

// --------------------------------------------------------------- the icy floor
console.log('Gliding');
{
  const her = quietly(() => new RealPlayer(physics, PENGUIN_ORIGIN_X, PENGUIN_ORIGIN_Z));
  const { player } = her;
  const world = (x: number, z: number): { x: number; z: number } => {
    const there = toRoom(x, z);
    return { x: PENGUIN_ORIGIN_X + there.x, z: PENGUIN_ORIGIN_Z + there.z };
  };
  const spot = (): { x: number; z: number } => toPicture(player.position.x - PENGUIN_ORIGIN_X, player.position.z - PENGUIN_ORIGIN_Z);
  /** Runs her from `from` towards `to` for `far` metres, lets go, and says how much further she went. */
  const run = (from: { x: number; z: number }, to: { x: number; z: number }, far: number, sprint: boolean, fps: number, ice: boolean): number => {
    const a = world(from.x, from.z);
    const b = world(to.x, to.z);
    her.teleportTo(a.x, PENGUIN_FLOOR_Y, a.z);
    const start = player.position.clone();
    let letGo: { x: number; z: number } | null = null;
    for (let t = 0; t < 8; t += 1 / fps) {
      player.grip = ice ? gripAt(spot(), player.position.y - PENGUIN_FLOOR_Y) : 1;
      if (!letGo && player.position.distanceTo(start) > far) letGo = { x: player.position.x, z: player.position.z };
      her.step(1 / fps, letGo ? 0 : b.x - a.x, letGo ? 0 : b.z - a.z, sprint);
      if (letGo && player.velocity.length() < 1e-3) break;
    }
    return letGo ? Math.hypot(player.position.x - letGo.x, player.position.z - letGo.z) : Number.NaN;
  };
  const across = [{ x: -4, z: 9.4 }, { x: 7, z: 9.4 }] as const;
  for (const fps of [30, 60, 120]) {
    const [walk, sprint, plain] = [run(...across, 4, false, fps, true), run(...across, 5, true, fps, true), run(...across, 4, false, fps, false)];
    say(walk > 1.1 && walk < 2 && sprint > walk && sprint < 4 && plain < 1, `${fps} fps: she glides ${walk.toFixed(2)} m from a walk and ${sprint.toFixed(2)} m from a sprint; without ice ${plain.toFixed(2)} m`);
  }
  // Let go at the edge of the trodden snow, sprinting at the door.
  const door = toPicture(PENGUIN_ARRIVAL.x, PENGUIN_ARRIVAL.z);
  const back = 7 / Math.hypot(door.x, door.z);
  const inside = { x: door.x * (1 - back), z: door.z * (1 - back) };
  const glide = run(inside, door, 7 - 2.7, true, 60, true);
  const left = Math.hypot(spot().x, spot().z);
  say(left < PENGUIN_ROOM_RADIUS - 1.5, `sprinting at the door and letting go ${glide.toFixed(2)} m of glide leaves her ${(PENGUIN_ROOM_RADIUS - left).toFixed(2)} m inside the wall`);

  // ---------------------------------------------------------------- the stall
  console.log('The stall');
  {
    const counter = { x: -0.66, z: 0.5 };
    const into: string[] = [];
    let ways = 0;
    for (const [what, at, near] of [['the counter', counter, 0.35], ['the suit', SUIT_STAND, 0.3], ['the keeper', STALL_KEEPER, 0.3]] as const) {
      const mid = stallToPicture(at);
      for (let k = 0; k < 16; k += 1) {
        const [s, c] = [Math.sin((k * Math.PI) / 8), Math.cos((k * Math.PI) / 8)];
        const from = world(mid.x + s * 4, mid.z + c * 4);
        const inward = toRoom(-s, -c);
        const ground = physics.groundBelow(from.x, PENGUIN_FLOOR_Y + 1, from.z, 3);
        if (!ground || Math.hypot(mid.x + s * 4, mid.z + c * 4) > PENGUIN_ROOM_RADIUS - 1 || mid.z + c * 4 < fenceZ(mid.x + s * 4) + 0.6) continue;
        ways += 1;
        her.put(new Vector3(from.x, ground.y + 0.05, from.z));
        let closest = Infinity;
        for (let i = 0; i < 120; i += 1) {
          player.grip = 1;
          her.push(1 / 40, inward.x, inward.z);
          physics.step(1 / 40);
          closest = Math.min(closest, Math.hypot(spot().x - mid.x, spot().z - mid.z));
        }
        if (closest < near) into.push(`${what} from ${((k * 180) / 8).toFixed(0)} degrees (${closest.toFixed(2)} m, up ${(player.position.y - PENGUIN_FLOOR_Y).toFixed(2)})`);
      }
    }
    say(ways > 20 && into.length === 0, `walked at from ${ways} sides, nobody gets inside it: ${into.join(', ') || 'none'}`);
    for (const spotOf of [PAINT_SPOT, SUIT_SPOT]) {
      const at = { x: PENGUIN_ORIGIN_X + spotOf.x, z: PENGUIN_ORIGIN_Z + spotOf.z };
      const stands = her.insides.body.standingSpot(at.x, PENGUIN_FLOOR_Y, at.z, 0.4);
      const reached = stall.zones.some(({ standX, standZ, standRadius }) => Math.hypot(at.x - standX, at.z - standZ) < standRadius);
      say(stands !== null && reached, `she can stand before ${spotOf.what}, and is offered it there`);
    }
    const [suitZone, paintZone] = stall.zones;
    const press = (): string => {
      const [action] = suitZone!.actions();
      quietly(() => action?.run());
      return action?.label ?? 'nothing';
    };
    const worn = (): boolean => gameStore.get().inventory.some(({ id, uid }) => id === 'hat.penguinSuit' && uid === gameStore.get().wornHatUid);
    const did = [press(), worn(), press(), worn(), press(), worn()];
    say(did.filter((_, i) => i % 2).join() === 'true,false,true' && gameStore.get().inventory.filter(({ id }) => id === 'hat.penguinSuit').length === 1, `collected it is on her, then off, then on again, and she has one: ${did.join(', ')}`);
    paintZone!.actions()[0]!.run();
    say(painted === 1, 'and the paints ask what to paint');
  }

  // ------------------------------------------------------------ the street lamps
  console.log('The street lamps');
  for (const lamp of HALL_LAMPS) {
    const at = world(lamp.x, lamp.z);
    let nearest = Infinity;
    let reached = 0;
    for (let k = 0; k < 8; k += 1) {
      const [sin, cos] = [Math.sin((k * Math.PI) / 4), Math.cos((k * Math.PI) / 4)];
      her.teleportTo(at.x + sin * 1.3, PENGUIN_FLOOR_Y, at.z + cos * 1.3);
      for (let t = 0; t < 1; t += 1 / 60) {
        her.step(1 / 60, -sin, -cos, false);
        nearest = Math.min(nearest, Math.hypot(player.position.x - at.x, player.position.z - at.z));
      }
      if (nearest < 1.2) reached += 1;
    }
    const spots = [...penguinStandSpots(), PAINT_SPOT, SUIT_SPOT].map((spot) => Math.hypot(PENGUIN_ORIGIN_X + spot.x - at.x, PENGUIN_ORIGIN_Z + spot.z - at.z));
    // From the camera, what stands in front of the keeper or their bubble is before them and less than the bubble's half width aside.
    const hides = lamp.z > ZOO_KEEPER.z - 0.5 && Math.abs(lamp.x - ZOO_KEEPER.x) < 3.7;
    say(nearest > 0.3 && nearest < 1.2 && reached === 8 && Math.min(...spots) > 1.4 && !hides, `the one at (${lamp.x}, ${lamp.z}): she comes no nearer to its middle than ${nearest.toFixed(2)} m, from 8 sides; ${Math.min(...spots).toFixed(1)} m from the nearest place she stands, 1.4 at the least; ${hides ? 'in front of' : 'clear of'} the zoo keeper and their bubble`);
  }

  // ------------------------------------------------------------- never stuck
  console.log('Never stuck');
  const rng = new Rng(77);
  /** Whether a child who only pushes this way and that, and jumps, gets `far` away from here. */
  const getsAway = (x: number, y: number, z: number, far: number): boolean => {
    player.rideHolder?.letGo();
    her.put(new Vector3(x, y, z));
    const from = player.position.clone();
    for (let go = 0; go < 60; go += 1) {
      const turn = rng.range(0, Math.PI * 2);
      for (let i = 0; i < 40; i += 1) {
        player.grip = gripAt(spot(), player.position.y - PENGUIN_FLOOR_Y);
        her.push(1 / 40, Math.sin(turn), Math.cos(turn), false, i % 20 === 4);
        onIce.update(1 / 40, player);
        physics.step(1 / 40);
        if (Math.hypot(player.position.x - from.x, player.position.z - from.z) > far) return true;
      }
    }
    return false;
  };
  const onIce = new IceSlide(physics, () => undefined);
  const stuck: string[] = [];
  let tried = 0;
  for (let x = -13.5; x <= 13.5; x += 0.75) {
    for (let z = -13.5; z <= 13.5; z += 0.75) {
      if (Math.hypot(x, z) > PENGUIN_ROOM_RADIUS - 0.9) continue;
      const at = world(x, z);
      const ground = physics.groundBelow(at.x, PENGUIN_FLOOR_Y + 7.5, at.z, 12);
      // Where her body fits, there or within a hand of it.
      const fits = ground && her.insides.body.standingSpot(at.x, ground.y, at.z, 0.4);
      if (!fits) continue;
      tried += 1;
      if (!getsAway(fits.x, fits.y + 0.05, fits.z, 3.5)) stuck.push(`(${x}, ${(fits.y - PENGUIN_FLOOR_Y).toFixed(2)}, ${z})`);
    }
  }
  say(tried > 500 && stuck.length === 0, `${tried} places all over the room, each left again by pushing about and jumping; stuck at: ${stuck.join(' ') || 'none'}`);
  // The control: four walls she cannot jump, and it must say stuck.
  const pit = new Group();
  for (const [x, z, w, d] of [[1, 0, 0.2, 2.2], [-1, 0, 0.2, 2.2], [0, 1, 2.2, 0.2], [0, -1, 2.2, 0.2]] as const) {
    const wall = new Mesh(new BoxGeometry(w, 4, d));
    wall.position.set(x, 1, z);
    pit.add(wall);
  }
  const free = world(-1, 9.6);
  pit.position.set(free.x, PENGUIN_FLOOR_Y, free.z);
  pit.updateMatrixWorld(true);
  physics.solid(pit, 'mesh', 'the control');
  physics.step(1 / 60);
  say(!getsAway(free.x, PENGUIN_FLOOR_Y + 0.05, free.z, 3.5), 'control: walled in, it says she is stuck');
}

// ------------------------------------------------- dressed as a penguin herself
console.log('A fish for her');
{
  type Her = { x: number; z: number; up: number };
  const by: Her = { ...toPicture(KEEPER_SPOT.x, KEEPER_SPOT.z), up: 0 };
  /** Lets `seconds` go by. `her` says where she is, given how long it has been. */
  const spend = (seconds: number, her: (t: number, fish: FishForHer) => Her | null) => {
    const keeper = new ZooKeeper();
    picture.add(keeper.root);
    roomRoot.updateMatrixWorld(true);
    const calls: number[] = [];
    const caught: number[] = [];
    const landed: { x: number; z: number }[] = [];
    let t = 0;
    const fish = new FishForHer({ picture, keeper, call: () => calls.push(t), clear: () => true, landed: (at) => landed.push({ ...at }), caught: () => caught.push(t) });
    for (; t < seconds; t += DT) fish.update(DT, her(t, fish));
    fish.clear();
    fish.fish.removeFromParent();
    keeper.root.removeFromParent();
    return { calls, caught, landed };
  };
  const wear = (suit: boolean, paint: boolean): void => {
    gameStore.setWornHat(suit ? (gameStore.get().inventory.find(({ id }) => id === PENGUIN_SUIT_ITEM.id)?.uid ?? null) : null);
    gameStore.setFacePaint(paint ? 'penguin' : null);
  };
  quietly(() => gameStore.buy(PENGUIN_SUIT_ITEM));
  const still = (): Her => by;
  const without = ([[false, false], [true, false], [false, true]] as const).map(([suit, paint]) => {
    wear(suit, paint);
    return dressedAsPenguin() ? 99 : spend(60, still).calls.length;
  });
  say(without.every((n) => n === 0), `without both the suit and the paint she is thrown none (${without.join(', ')})`);
  wear(true, true);
  const first = spend(4, still);
  say(first.calls.length === 1 && first.caught.length === 1, `in both, stood by the zoo keeper, she is called and has one: called at ${first.calls.map((t) => t.toFixed(1)).join()} s, has it at ${first.caught.map((t) => t.toFixed(1)).join()} s`);
  // She goes after the ones that miss her at a walk, and stops 0.4 m short.
  const at = { ...by };
  const long = spend(300, (_, { flying, goingTo }) => {
    const to = flying ? goingTo : by;
    const far = Math.hypot(to.x - at.x, to.z - at.z);
    const step = Math.min(Math.max(0, far - (flying ? 0.4 : 0)), 2 * DT);
    if (far > 0) {
      at.x += ((to.x - at.x) / far) * step;
      at.z += ((to.z - at.z) / far) * step;
    }
    return at;
  });
  const gaps = long.calls.slice(1).map((t, i) => t - long.caught[i]!);
  say(long.caught.length >= 9 && long.caught.length >= long.calls.length - 1, `in five minutes she is thrown ${long.calls.length} and has ${long.caught.length}`);
  say(gaps.every((gap) => gap >= WAITS.least - 0.1 && gap <= WAITS.most + 0.1), `the next is ${Math.min(...gaps).toFixed(0)} to ${Math.max(...gaps).toFixed(0)} s after`);
  const stood = spend(300, still);
  say(stood.landed.length > 0 && stood.landed.every(({ x, z }) => Math.hypot(x - by.x, z - by.z) <= MISSES_BY + 1e-6 && !amongPenguins(x, z)), `stood still, ${stood.landed.length} of ${stood.calls.length} come down beside her, never over ${MISSES_BY} m off nor among the penguins (she has them within ${CATCHES} m; they lie ${LIES} s)`);
  const back = spend(20, (t) => (t < 4 || t > 9 ? by : null));
  say(back.calls.length === 2 && back.calls[1]! < 9.1 + WAITS.back, `when she comes back it is sooner: ${back.calls.map((t) => t.toFixed(1)).join(', ')} s, away from 4 to 9`);
  const none = [
    ['with something else on', () => null],
    ['at the paints', () => ({ ...toPicture(PAINT_SPOT.x, PAINT_SPOT.z), up: 0 })],
    ['at the suit', () => ({ ...toPicture(SUIT_SPOT.x, SUIT_SPOT.z), up: 0 })],
    ['far off', () => ({ x: ZOO_KEEPER.x, z: ZOO_KEEPER.z + 7, up: 0 })],
    ['behind them', () => ({ x: ZOO_KEEPER.x, z: ZOO_KEEPER.z - 2, up: 0 })],
  ] as const;
  const got = none.map(([, her]) => spend(60, her).calls.length);
  say(got.every((n) => n === 0), `she is thrown none ${none.map(([what], i) => `${what} (${got[i]})`).join(', ')}`);
  say(bitePoses(fishSnack().food).length === 1, 'it reaches her mouth from her hand, and goes down in one');
  wear(false, false);
}

// --------------------------------------------------------------- the secret's card
console.log('The secret');
say(SECRETS.some(({ id }) => id === PENGUIN_SLIDE_SECRET) === PENGUIN_HOUSE_IN_PARK, `its card is ${PENGUIN_HOUSE_IN_PARK ? 'on the page' : 'not on the page while the house is not in the park'}`);

process.exitCode = failures > 0 ? 1 : 0;
console.log(failures === 0 ? 'check:penguin-house: ok' : `check:penguin-house: ${failures} clause(s) FAILED`);
