/**
 * **The slide's steps meet the slide, on both roofs of every park, and she can
 * walk up them to it** (#1045).
 *
 * ```
 * pnpm run check:slide-steps
 * LGP_SEED=15 pnpm run check:slide-steps                    # one park
 * SLIDE_STEPS_MUTATE=low pnpm run check:slide-steps         # the drawn steps 0.4 m low, on both roofs: must go red
 * SLIDE_STEPS_MUTATE=wall pnpm run check:slide-steps        # a wall across the flight in the roof garden: must go red
 * SLIDE_STEPS_MUTATE=rail pnpm run check:slide-steps        # no rails for her to be held by: must go red
 * ```
 *
 * The castle's roof as the park sees it and the roof garden she stands on are
 * two places. On each, the **drawn, built meshes** are read, by rays along the
 * local up — never `slide/steps.ts`'s numbers, which made them:
 *
 * 1. The roof is above the slide's start or below it: how far the chute's floor
 *    starts over the roof's paving.
 * 2. Going on from the platform along the way the steps climb, the next thing
 *    underfoot is the chute, with no gap, and no more than {@link LEVEL} up or
 *    down.
 * 3. The foot of the flight stands on the paving ({@link LEVEL} again).
 * 4. The two climbs are the same height ({@link SAME}).
 * 5. The guard over the roof garden's battlement stands higher than a jump from
 *    the top of the platform's handrail can lift her feet.
 *
 * Then the real `Player`, on the roof garden as the lift puts her there, is
 * walked twice to the slide and must be **sent down it** each time: by the
 * game's own `TapNavigator` to where a tap on the slide sends her
 * (`Building.slideTopTapped`, asked of the drawn chute through the game's own
 * camera), and by a stick held straight up the steps from their foot. And
 * walked under the platform she must not be.
 *
 * And she passes somebody on them, and is never pushed off their side
 * (`lib/slideStepsOnFoot.mts`).
 *
 * ## Proved red: park 15 (`parks/15.json`), 25 Dec 2026, steps 5.61 m high
 *
 * ```
 * SLIDE_STEPS_MUTATE=low
 *   castle: the slide starts 0.42 m over the top of the steps (at most 0.12 m)
 *   castle: the foot of the steps is -0.36 m over the roof's floor (at most 0.12 m)
 *   (and the same two in the roof garden)
 * SLIDE_STEPS_MUTATE=wall
 *   a tap on the slide from the lift did not get her down it: she ended at (19.92, 0.01 up, 7.05) on the roof garden
 *   walked straight up the steps from their foot she did not get down the slide: she ended at (19.79, 0.72 up, 8.65)
 * ```
 */
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';

/** Underfoot, the platform to the chute, or the flight's foot to the paving, metres: a lip she never feels. */
const LEVEL = 0.12;
/** The two roofs' climbs differ by no more than this, metres: the castle's paving is bent round the planet in flat pieces, up to 6 cm off it. */
const SAME = 0.1;
/** How high a jump lifts her feet, metres: 1.28 measured (`check:benches`), and a hair. */
const JUMP_APEX = 1.35;
const DT = 1 / 60;

interface Park {
  readonly seed: number;
  readonly outside: Flight;
  readonly inside: Flight;
  readonly failures: string[];
}
interface Flight {
  /** The platform over the paving, and the chute's floor over the platform. */
  readonly rise: number;
  readonly lip: number;
}

if (process.env['SLIDE_STEPS_CHILD']) {
  process.stdout.write(`SLIDE_STEPS ${JSON.stringify(await measure())}\n`);
  process.exit(0);
}

const { PARK_SEED_POOL } = await import('../src/world/parkSeedPool.ts');
const seeds = process.env['LGP_SEED'] ? [Number(process.env['LGP_SEED'])] : [...PARK_SEED_POOL];
const run = promisify(execFile);
const failures: string[] = [];
let measured = 0;
const waiting = [...seeds];
const results: Park[] = [];
await Promise.all(
  Array.from({ length: 3 }, async () => {
    for (let seed = waiting.shift(); seed !== undefined; seed = waiting.shift()) {
      try {
        const { stdout, stderr } = await run(process.execPath, [...process.execArgv, new URL(import.meta.url).pathname], {
          env: { ...process.env, LGP_SEED: String(seed), SLIDE_STEPS_CHILD: '1' },
          maxBuffer: 64 * 1024 * 1024,
        });
        for (const said of stderr.split('\n')) if (/^(ok  |FAIL) /.test(said)) console.log(said);
        const line = stdout.split('\n').find((l) => l.startsWith('SLIDE_STEPS '));
        if (!line) throw new Error('said nothing');
        results.push(JSON.parse(line.slice('SLIDE_STEPS '.length)) as Park);
      } catch (error) {
        failures.push(`park ${seed}: could not be measured: ${error instanceof Error ? error.message.slice(0, 2000) : String(error)}`);
      }
    }
  }),
);
for (const park of results.sort((a, b) => a.seed - b.seed)) {
  measured += 1;
  const flight = (f: Flight): string => `${f.rise.toFixed(2)} m up, chute ${(f.lip * 100).toFixed(1)} cm over the platform`;
  console.log(`${park.failures.length === 0 ? '✓' : '✗'} park ${park.seed}: castle ${flight(park.outside)}; roof garden ${flight(park.inside)}`);
  failures.push(...park.failures.map((f) => `park ${park.seed}: ${f}`));
}
if (failures.length > 0) {
  console.error(`\n✗ check:slide-steps: ${failures.length} failure(s) on ${seeds.length} park(s):\n  - ${failures.join('\n  - ')}`);
  process.exit(1);
}
console.log(`\n✓ check:slide-steps: on ${measured} of ${seeds.length} parks the steps meet the slide on both roofs, and she walks up them and down it`);

async function measure(): Promise<Park> {
  await import('./headless-canvas.mjs');
  const { BoxGeometry, Mesh, Raycaster, Vector3 } = await import('three');
  type Object3D = import('three').Object3D;
  type Vec = import('three').Vector3;
  const { buildHeadlessPark, quietly } = await import('./park-harness.mts');
  const { playerNavGrid } = await import('../src/world/playerLattice.ts');
  const { Player } = await import('../src/entities/Player.ts');
  const { TapNavigator } = await import('../src/entities/TapNavigator.ts');
  const { IsoCamera } = await import('../src/core/IsoCamera.ts');
  const { heightAlongUp, upFor } = await import('../src/world/up.ts');
  const { ROOF_GUARD_SOLID } = await import('../src/world/building/Shell.ts');

  const seed = Number(process.env['LGP_SEED']);
  const mutate = process.env['SLIDE_STEPS_MUTATE'];
  const { world, scene } = quietly(() => buildHeadlessPark());
  const failures: string[] = [];
  const building = world.building;

  const all: Object3D[] = [];
  scene.traverse((o) => {
    if (o.name === 'slide-steps') all.push(o);
  });
  if (all.length !== 2) throw new Error(`${all.length} flights of slide steps in the park, not 2`);
  if (mutate === 'low') for (const steps of all) steps.position.y -= 0.4;
  scene.updateMatrixWorld(true);
  const named = (name: string): Object3D => {
    const found = scene.getObjectByName(name);
    if (!found) throw new Error(`nothing in the park is called ${name}`);
    return found;
  };
  const roofFloor = building.shell.floorGroups.at(-1)!;
  const isInside = (o: Object3D): boolean => {
    for (let at: Object3D | null = o; at; at = at.parent) if (at === roofFloor) return true;
    return false;
  };
  const insideSteps = all.find(isInside)!;
  const outsideSteps = all.find((o) => !isInside(o))!;

  const ray = new Raycaster();
  const up = new Vector3();
  /** The height over `at`'s own level, along `up`, of the first drawn face of `parts` met coming down from 1.2 m over it. */
  const under = (at: Vec, parts: readonly Object3D[], along: Vec, reach = 12): number | null => {
    const from = at.clone().addScaledVector(along, 1.2);
    ray.set(from, along.clone().negate());
    ray.far = reach;
    const hit = parts.flatMap((p) => ray.intersectObject(p, true)).sort((a, b) => a.distance - b.distance)[0];
    return hit ? 1.2 - hit.distance : null;
  };
  /** A mesh's vertices, in the world. */
  const vertices = (mesh: Object3D): Vec[] => {
    const position = (mesh as InstanceType<typeof Mesh>).geometry.getAttribute('position');
    return Array.from({ length: position.count }, (_, i) => new Vector3().fromBufferAttribute(position, i).applyMatrix4(mesh.matrixWorld));
  };
  const middle = (points: readonly Vec[]): Vec => points.reduce((sum, p) => sum.add(p), new Vector3()).divideScalar(points.length);

  const flight = (where: string, steps: Object3D, chute: Object3D, paving: Object3D, flatUp: Vec | null): { rise: number; lip: number; forward: Vec; foot: Vec } => {
    const platform = steps.getObjectByName('slide-steps-platform')!;
    const stringers = vertices(steps.getObjectByName('slide-steps-stringers')!);
    const centre = middle(vertices(platform));
    if (flatUp) up.copy(flatUp);
    else upFor(centre.x, centre.y, centre.z, up);
    const along = up.clone();
    // Out on the planet, along the up at each point; indoors, y.
    const level = (p: Vec): number => heightAlongUp(p.x, p.y, p.z);
    // The way the flight climbs: from its lowest vertices to its highest.
    const levels = stringers.map(level);
    const lowest = Math.min(...levels);
    const highest = Math.max(...levels);
    const foot = middle(stringers.filter((_, i) => levels[i]! < lowest + 0.1));
    const forward = middle(stringers.filter((_, i) => levels[i]! > highest - 0.1)).sub(foot);
    forward.addScaledVector(along, -forward.dot(along)).normalize();
    // Up the middle of the flight, not the average of however its mesh is cut.
    const across = new Vector3().crossVectors(along, forward);
    centre.addScaledVector(across, foot.clone().sub(centre).dot(across));
    const top = under(centre, [platform], along);
    if (top === null) throw new Error(`${where}: nothing under the middle of the platform`);
    const onTop = centre.clone().addScaledVector(along, top);
    // On along the platform until the chute is underfoot.
    let lip = Number.NaN;
    for (let on = 0; on <= 2; on += 0.02) {
      const at = onTop.clone().addScaledVector(forward, on);
      const chuteHere = under(at, [chute], along);
      const platformHere = under(at, [platform], along);
      if (chuteHere !== null && chuteHere > -1 && (platformHere === null || chuteHere >= platformHere - 1e-4)) {
        lip = chuteHere;
        break;
      }
      if (platformHere === null || Math.abs(platformHere) > LEVEL) {
        failures.push(`${where}: ${on.toFixed(2)} m on from the platform's middle there is nothing underfoot, before the chute begins`);
        break;
      }
    }
    if (!(Math.abs(lip) <= LEVEL)) failures.push(`${where}: the slide starts ${lip.toFixed(2)} m over the top of the steps (at most ${LEVEL} m)`);
    // The paving a stride short of the foot, against the lowest of the flight.
    const short = foot.clone().addScaledVector(forward, -0.9);
    const floor = under(short, [paving], along);
    if (floor === null) throw new Error(`${where}: no paving under the foot of the steps`);
    const floorLevel = level(short) + floor;
    const drop = lowest - floorLevel;
    if (Math.abs(drop) > LEVEL) failures.push(`${where}: the foot of the steps is ${drop.toFixed(2)} m over the roof's floor (at most ${LEVEL} m)`);
    return { rise: level(onTop) - floorLevel, lip, forward, foot: short.addScaledVector(along, floor) };
  };

  const outside = flight('castle', outsideSteps, building.ginormousSlide.group, named('castle-roof-deck'), null);
  const paving = roofFloor.children.filter((c) => c !== insideSteps && c.name !== 'slide-roof-mouth');
  const deck = paving.find((c) => /floor|deck/i.test(c.name)) ?? roofFloor.children[0]!;
  const inside = flight('roof garden', insideSteps, roofFloor.getObjectByName('slide-roof-mouth')!, deck, new Vector3(0, 1, 0)); // flat-ok: the roof garden is indoors, where up is y
  if (Math.abs(outside.rise - inside.rise) > SAME) {
    failures.push(`the steps climb ${outside.rise.toFixed(2)} m on the castle and ${inside.rise.toFixed(2)} m in the roof garden`);
  }

  // Over the battlement: nothing she can jump from up there clears the guard.
  const railTop = Math.max(...vertices(insideSteps.getObjectByName('slide-steps-rails')!).map((p) => p.y));
  let guardTop = Number.POSITIVE_INFINITY;
  let guards = 0;
  world.physics.world.forEachCollider((c) => {
    if (world.physics.infoOf(c)?.what !== ROOF_GUARD_SOLID) return;
    guards += 1;
    guardTop = Math.min(guardTop, c.translation().y + c.halfExtents().y);
  });
  if (guards === 0) failures.push('no guard stands over the roof garden');
  if (railTop + JUMP_APEX > guardTop) {
    failures.push(`a jump from the platform's handrail lifts her to ${(railTop + JUMP_APEX).toFixed(2)} m, over the roof garden's guard at ${guardTop.toFixed(2)} m`);
  }

  const platformZ = middle(vertices(insideSteps.getObjectByName('slide-steps-platform')!)).z;

  // ------------------------------------------------------------- on foot
  const camera = new IsoCamera();
  camera.resize(1280, 800);
  const player = quietly(() => new Player(world.physics, camera, new Vector3()));
  scene.add(player.group);
  world.attachPlayer(player as never);
  if (player.riding) player.letGo();
  const input = {
    moveX: 0,
    moveY: 0,
    manualMoveActive: false,
    sprint: false,
    jumps: 0,
    hopForNavigation(): void {
      this.jumps += 1;
    },
    setNavigationMove(x: number, y: number): void {
      const length = Math.max(1, Math.hypot(x, y));
      this.moveX = x / length;
      this.moveY = y / length;
    },
    setNavigationSprint(): void {},
    isDown: (): boolean => false,
    justPressed: (): boolean => false,
    takeInteractPress: (): boolean => false,
    holdMovement(): void {},
    setMouseCaptureActive(): void {},
  };
  const grid = playerNavGrid(world);
  const navigator = quietly(() => new TapNavigator(player, camera, input as never, grid));
  let elapsed = 0;
  let boarded = false;
  const frame = (stick: Vec | null, navigate: boolean): void => {
    elapsed += DT;
    if (stick) {
      const r = camera.right;
      const f = camera.forward;
      const det = r.x * f.z - f.x * r.z;
      input.moveX = (stick.x * f.z - f.x * stick.z) / det;
      input.moveY = (r.x * stick.z - stick.x * r.z) / det;
    } else if (!navigate) {
      input.moveX = 0;
      input.moveY = 0;
    }
    const context = { dt: DT, timeScale: 1, elapsed, frame: Math.round(elapsed * 60), input, playerPosition: player.position, cameraForward: camera.forward };
    if (navigate) navigator.update(context as never);
    player.update(context as never);
    world.update(context as never);
    world.physics.step(DT);
    camera.update(context as never, player.position, player.velocity);
    // Every way onto the slide goes through here: she is taken off the roof.
    if (player.riding) boarded = true;
  };
  const settle = (seconds: number): void => {
    for (let t = 0; t < seconds; t += DT) frame(null, false);
  };
  /** On the roof garden, at a floor-local spot (or where the lift stands her). */
  const onto = async (at?: { x: number; z: number }): Promise<void> => {
    if (player.riding) player.letGo();
    const asked = quietly(() => building.enterCastleSpawn(roofIndex, at ?? { x: liftX, z: liftZ }));
    if (!asked) throw new Error('could not put her on the roof garden');
    // Its furnishings are fetched on entry.
    for (let i = 0; i < 400 && !(Math.abs(player.position.x - roofX) < 40 && Math.abs(player.position.z - roofZ) < 40 && !building.changingSpace); i += 1) {
      frame(null, false);
      if (i % 10 === 0) await new Promise((done) => setTimeout(done, 5));
    }
    settle(1.5);
    if (Math.abs(player.position.x - roofX) > 40) throw new Error('she never got to the roof garden');
    boarded = false;
    camera.snapTo(player.position);
    settle(0.2);
  };
  const { CASTLE_ROOF, floorX, floorZ } = await import('../src/world/building/floors.ts');
  const { LIFT_DOOR_Z, LIFT_STAND_X } = await import('../src/world/building/layout.ts');
  const roofIndex = CASTLE_ROOF.index;
  const roofX = floorX(CASTLE_ROOF, 0);
  const roofZ = floorZ(CASTLE_ROOF, 0);
  const liftX = LIFT_STAND_X + 1;
  const liftZ = LIFT_DOOR_Z;

  await onto();
  if (mutate === 'wall') {
    const wall = new Mesh(new BoxGeometry(3, 12, 0.3));
    wall.position.copy(inside.foot).addScaledVector(inside.forward, 2);
    scene.add(wall);
    wall.updateMatrixWorld(true);
    world.physics.solid(wall, 'box', 'a wall across the steps');
  }
  // A tap on the drawn chute, from beside the steps, where it is on her screen.
  const beside = { x: inside.foot.x - roofX - 3.2, z: inside.foot.z - roofZ };
  await onto(beside);
  const chuteAt = middle(vertices(roofFloor.getObjectByName('slide-roof-mouth')!.children.find((c) => (c as { isMesh?: boolean }).isMesh)!).filter((p) => p.z < inside.foot.z + inside.rise + 5));
  camera.camera.updateMatrixWorld(true);
  const screen = chuteAt.clone().project(camera.camera);
  const tapped = building.slideTopTapped(screen.x, screen.y, camera.camera);
  if (!tapped) failures.push(`a tap on the drawn slide at screen (${screen.x.toFixed(2)}, ${screen.y.toFixed(2)}) does not find it`);
  const zone = world.interactZones().find((z) => z.id === 'giantSlide');
  if (!zone) throw new Error('the slide has no zone');

  await onto();
  const goal = tapped ?? new Vector3(zone.standX, zone.y, zone.standZ);
  navigator.navigateTo(goal.x, goal.y, goal.z);
  for (let t = 0; t < 40 && !boarded; t += DT) frame(null, true);
  navigator.cancel();
  const where = (): string => `(${(player.position.x - roofX).toFixed(2)}, ${(player.position.y - inside.foot.y).toFixed(2)} up, ${(player.position.z - roofZ).toFixed(2)})`; // flat-ok: both on the roof garden, indoors, where up is y
  if (!boarded) failures.push(`a tap on the slide from the lift did not get her down it: she ended at ${where()} on the roof garden`);
  const jumped = input.jumps;

  // Under the platform is the roof's floor, not the slide.
  await onto({ x: inside.foot.x - roofX, z: platformZ - roofZ });
  settle(1);
  if (boarded) failures.push(`stood on the roof under the platform she was sent down the slide, from ${where()}`);

  await onto({ x: inside.foot.x - roofX, z: inside.foot.z - roofZ });
  for (let t = 0; t < 8 && !boarded; t += DT) frame(inside.forward, false);
  if (!boarded) failures.push(`walked straight up the steps from their foot she did not get down the slide: she ended at ${where()}`);
  if (jumped > 0) failures.push(`the walk up to the slide needed ${jumped} jump(s)`);

  await onto();
  if (mutate === 'rail') {
    let gone = 0;
    world.physics.world.forEachCollider((c) => {
      if (world.physics.infoOf(c)?.what !== 'slide steps rail') return;
      c.setEnabled(false);
      gone += 1;
    });
    if (gone === 0) throw new Error('no rail to take away');
  }
  const { slideStepsOnFoot } = await import('./lib/slideStepsOnFoot.mts');
  slideStepsOnFoot(world, (ok, what) => {
    process.stderr.write(`${ok ? 'ok  ' : 'FAIL'} ${what}\n`);
    if (!ok) failures.push(what);
  });

  return { seed, outside: { rise: outside.rise, lip: outside.lip }, inside: { rise: inside.rise, lip: inside.lip }, failures };
}
