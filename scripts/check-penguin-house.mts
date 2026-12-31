/**
 * **`check:penguin-house`: feeding time can be won and only by feeding all six,
 * and nobody can get stuck in there.** Built from the room itself
 * (`world/penguinHouse/room.ts`) in a physics world of its own.
 */
import './headless-canvas.mjs';
import { BoxGeometry, Group, Mesh, Vector3 } from 'three';
import { Rng } from '../src/core/mathUtils.ts';
import { SECRETS } from '../src/state/secrets.ts';
import { PENGUIN_HOUSE_IN_PARK } from '../src/world/penguinHouse/dimensions.ts';
import { gameStore } from '../src/state/store.ts';
import { PENGUIN_SLIDE_SECRET } from '../src/world/penguinHouse/iceSlide.ts';
import { quietly } from './park-harness.mts';
import { RealPlayer } from './realPlayer.mts';
import { Physics } from '../src/physics/Physics.ts';
import { FeedingGame } from '../src/world/penguinHouse/feedingGame.ts';
import { PENGUIN_ARRIVAL, PENGUIN_FLOOR_Y, PENGUIN_ORIGIN_X, PENGUIN_ORIGIN_Z, PENGUIN_ROOM_RADIUS, SLIDE_TOP_SPOT, fenceZ, gripAt, poolDepth, slidePath, toPicture, toRoom } from '../src/world/penguinHouse/layout.ts';
import type { Penguin } from '../src/world/penguinHouse/Penguins.ts';
import { PAINT_SPOT, STALL_KEEPER, SUIT_SPOT, SUIT_STAND, stallToPicture } from '../src/world/penguinHouse/stallPlan.ts';
import { PENGUIN_SUIT } from '../src/world/penguinHouse/suit.ts';
import { furnishPenguinRoom, IceSlide, Penguins, PenguinStall } from '../src/world/penguinHouse/room.ts';

let failures = 0;
const say = (ok: boolean, line: string): void => {
  if (!ok) failures += 1;
  console.log(`  ${ok ? '✓' : '✗'} ${line}`);
};

const physics = new Physics();
const roomRoot = new Group();
roomRoot.position.set(PENGUIN_ORIGIN_X, PENGUIN_FLOOR_Y, PENGUIN_ORIGIN_Z);
const { picture } = furnishPenguinRoom({ roomRoot, physics });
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

// --------------------------------------------------------------- the ice slide
console.log('Her on the ice slide');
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
      say(slid && !player.riding && inPoolNow && down < 11 && fastest > 5 && off < 0.98, `${wheelchair ? 'in her wheelchair, ' : ''}${fps} fps: down in ${down.toFixed(1)} s, ${fastest.toFixed(1)} m/s at the fastest, ${off.toFixed(2)} m from the ice's middle and ${high.toFixed(2)} m over it at the most; got up at (${foot.x.toFixed(1)}, ${foot.y.toFixed(1)}, ${foot.z.toFixed(1)})`);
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
  const across = [{ x: -5, z: 9 }, { x: 6, z: 9 }] as const;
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

// --------------------------------------------------------------- the secret's card
console.log('The secret');
say(SECRETS.some(({ id }) => id === PENGUIN_SLIDE_SECRET) === PENGUIN_HOUSE_IN_PARK, `its card is ${PENGUIN_HOUSE_IN_PARK ? 'on the page' : 'not on the page while the house is not in the park'}`);

process.exitCode = failures > 0 ? 1 : 0;
console.log(failures === 0 ? 'check:penguin-house: ok' : `check:penguin-house: ${failures} clause(s) FAILED`);
