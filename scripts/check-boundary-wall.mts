/**
 * **The park's boundary wall is solid as drawn, on every park the game ships**
 * — what `check:collider-fit` does not measure for the wall's stone
 * (`NOT_MEASURED_BY_FIT` in `lib/colliderFit.mts` says why), measured here
 * for what matters about it.
 *
 * ```
 * pnpm run check:boundary-wall                          # every shipped park
 * MUTATE=drop-run pnpm run check:boundary-wall          # control: one run of stone has no colliders
 * MUTATE=shift-collider pnpm run check:boundary-wall    # control: one stretch's collider 0.2 m east
 * ```
 *
 * On each park, in its own process (`parkManifest.ts` reads `LGP_SEED` once):
 *
 * 1. **Built from its drawing.** The stone is one mesh, and its colliders are
 *    the hulls of its own drawn corners, one per stretch between two sections
 *    (`Garden.ts`' `buildWallStone`). Every vertex of every stone collider
 *    must be a drawn vertex of the stone (to `ON_A_VERTEX`), and there must be
 *    as many stone colliders as the stone has stretches — so no collider has
 *    drifted off the drawing, and no stretch was left without one.
 * 2. **Stood in the ground.** Along both faces' foot, every 0.25 m, the foot
 *    is under the drawn grass: no daylight under the wall.
 * 3. **She cannot walk through it.** Her body, stood 5 m in from the edge on
 *    `BEARINGS` bearings, walked straight out for 3 s with **the park's undrawn
 *    edge leash switched off** — so the drawn masonry is the only thing that
 *    can hold her. Walking only: the wall is a jump high, and that the leash
 *    holds her in over it is `check:solids`' question. Two strides: a 60 fps
 *    frame at walking speed, and the longest step the game ever takes
 *    (`PLAYER_LONGEST_STEP`) — a gap she cannot walk into at a short step she
 *    may still tunnel into at a long one. Out through the arch's own span is
 *    the gate doing its job and is counted apart. So is over the stone's top,
 *    where the ground runs down onto the wall and a long stride carries her
 *    off the slope onto it (the leash's job — see `overTheTop`), but only
 *    where the top stands more than a step over the ground inside. Out
 *    anywhere else, at the stone's foot, fails.
 *    Fewer than `MOST_UNSTARTED` bearings without a floor to start on, or the
 *    walk proves nothing and fails too.
 *
 * Proved red, 15 Dec 2026 (see the commit that added this): `drop-run` lets
 * her out through the run it empties; `shift-collider` puts a collider's
 * vertices 0.2 m off the drawing.
 */
import './headless-canvas.mjs';
import { execFile } from 'node:child_process';
import { cpus } from 'node:os';
import { promisify } from 'node:util';
import { InstancedMesh, Matrix4, Mesh, Raycaster, Vector3 } from 'three';
import { SUPPORTED_PARK_SEEDS } from '../src/world/parkSeedPool.ts';

const BEARINGS = 720;
/** How near a drawn vertex a collider's vertex must be, metres: the float32 the drawing is stored in, and no more. */
const ON_A_VERTEX = 1e-3;
/** The most bearings that may find no floor to start on before the walk is not a test of the whole wall. */
const MOST_UNSTARTED = BEARINGS / 20;
/** A walk that ends within this of the wall's line, metres, was held by the stone: her body against a 0.7 m-thick wall stands ~0.65 m off its line. */
const AT_THE_STONE = 1;
/** The least share of walks the stone itself must hold, or the walk is mostly testing whatever stands in front of it. Set from what 16 parks measure (see the commit adding it). */
const LEAST_AT_THE_STONE = 0.5;
/** How far under the stone's top her feet may be at its line and still be crossing over it, metres: a through-walk is at its foot, 1.24 m down. */
const OVER_THE_TOP_SLACK = 0.3;
const MUTATE = process.env['MUTATE'] ?? '';
if (MUTATE && MUTATE !== 'drop-run' && MUTATE !== 'shift-collider') throw new Error(`check:boundary-wall: unknown MUTATE=${MUTATE}`);

interface ParkResult {
  seed: number;
  lines: string[];
  fails: string[];
  triangles: number;
}

if (process.argv.includes('--one')) {
  process.stdout.write(`RESULT ${JSON.stringify(await onePark())}\n`);
  process.exit(0);
}

// ------------------------------------------------------------------ the parks

const seeds = [...new Set(SUPPORTED_PARK_SEEDS)].sort((a, b) => a - b);
const started = performance.now();
const run = promisify(execFile);
const results: ParkResult[] = [];
const queue = [...seeds].reverse();
/** A park per child process, several at once; never fewer than two lanes, at most three (a park is ~0.5 GB). */
const lanes = Math.max(2, Math.min(3, cpus().length));
await Promise.all(
  Array.from({ length: lanes }, async () => {
    for (let seed = queue.pop(); seed !== undefined; seed = queue.pop()) {
      const { stdout } = await run(process.execPath, ['--no-warnings', '--import', './scripts/ts-extension-resolver-register.mjs', 'scripts/check-boundary-wall.mts', '--one'], {
        env: { ...process.env, LGP_SEED: String(seed) },
        encoding: 'utf8',
        maxBuffer: 64 * 1024 * 1024,
      });
      const line = stdout.split('\n').find((l) => l.startsWith('RESULT '));
      if (!line) throw new Error(`check:boundary-wall: seed ${seed} gave no result`);
      const result = JSON.parse(line.slice('RESULT '.length)) as ParkResult;
      if (result.seed !== seed) throw new Error(`check:boundary-wall: asked for seed ${seed}, measured seed ${result.seed}`);
      results.push(result);
    }
  }),
);
results.sort((a, b) => a.seed - b.seed);
for (const result of results) for (const line of result.lines) console.log(`seed ${result.seed}: ${line}`);
const fails = results.flatMap((result) => result.fails.map((fail) => `seed ${result.seed}: ${fail}`));
const seconds = ((performance.now() - started) / 1000).toFixed(0);
const triangles = results.map((r) => r.triangles);
if (fails.length > 0) {
  console.error(`\ncheck:boundary-wall — ${fails.length} failure(s)${MUTATE ? ` [MUTATE=${MUTATE}]` : ''}:`);
  for (const fail of fails) console.error(`  ${fail}`);
  process.exit(1);
}
console.log(
  `check:boundary-wall OK${MUTATE ? ` [MUTATE=${MUTATE} — a control that stayed green proves nothing]` : ''} — ${results.length} parks in ${seconds} s: ` +
    `every stone collider on its drawing, the foot under the grass, and ${BEARINGS} walks at each of two strides stopped by the wall ` +
    `(wall ${Math.min(...triangles)}-${Math.max(...triangles)} triangles).`,
);

// ------------------------------------------------------------------ one park

async function onePark(): Promise<ParkResult> {
  const { buildHeadlessPark, quietly } = await import('./park-harness.mts');
  const { CharacterBody } = await import('../src/physics/CharacterBody.ts');
  const { worldShape } = await import('../src/physics/colliderOutline.ts');
  const { BOUNDARY_MASONRY_SOLIDS, BOUNDARY_WALL_OWNER, PARK_BOUNDARY, edgeRadiusAt } = await import('../src/world/boundary.ts');
  const { PARK_SEED_ASKED } = await import('../src/world/parkManifest.ts');
  const { BUILDING_STEP_UP, PLAYER_LONGEST_STEP, PLAYER_MAX_SPEED, PLAYER_RADIUS } = await import('../src/core/constants.ts');
  const { KID_HEIGHT } = await import('../src/art/models/kidHeight.ts');
  const { terrainHeight, unplaceFromSphere, upAt } = await import('../src/world/terrain.ts');
  const { PARK_EDGE_SOLID, STONE_SOLID_PIECES } = await import('../src/world/Garden.ts');
  const { isInGateArchSpan } = await import('../src/world/entrance/gateArch.ts');
  const { ENTRANCE_GATE_OPENING_REACH } = await import('../src/world/entrance/layout.ts');

  const lines: string[] = [];
  const fails: string[] = [];
  const park = quietly(() => buildHeadlessPark());
  const physics = park.world.physics;
  physics.flush();

  const wall = park.world.garden.group.getObjectByName('boundary-wall');
  const stone = wall?.getObjectByName('boundary-stone');
  if (!wall || !(stone instanceof Mesh)) {
    return { seed: PARK_SEED_ASKED, lines, fails: ['no boundary-wall group with a boundary-stone mesh in the built garden'], triangles: 0 };
  }
  wall.updateMatrixWorld(true);

  // What it costs to draw: every mesh under the wall, an instanced one counting every instance.
  let triangles = 0;
  wall.traverse((object) => {
    if (!(object instanceof Mesh)) return;
    const geometry = object.geometry;
    const perInstance = (geometry.index ? geometry.index.count : geometry.getAttribute('position').count) / 3;
    triangles += perInstance * (object instanceof InstancedMesh ? object.count : 1);
  });

  // --- 1. built from its drawing -------------------------------------------
  const isStone = (info: ReturnType<typeof physics.infoOf>): boolean =>
    info?.owner === BOUNDARY_WALL_OWNER && info.what === BOUNDARY_MASONRY_SOLIDS.block;
  const stoneColliders: Parameters<typeof worldShape>[0][] = [];
  physics.world.forEachCollider((c) => {
    if (isStone(physics.infoOf(c))) stoneColliders.push(c);
  });
  if (MUTATE === 'shift-collider' && stoneColliders[0]) {
    const t = stoneColliders[0].translation();
    stoneColliders[0].setTranslation({ x: t.x + 0.2, y: t.y, z: t.z });
    lines.push('MUTATE=shift-collider: the first stone collider moved 0.2 m east of its drawing');
  }
  const position = stone.geometry.getAttribute('position');
  const drawn = new Map<string, Vector3[]>();
  const cell = (x: number, y: number, z: number): string => `${Math.round(x * 100)},${Math.round(y * 100)},${Math.round(z * 100)}`;
  for (let i = 0; i < position.count; i += 1) {
    const v = new Vector3().fromBufferAttribute(position, i).applyMatrix4(stone.matrixWorld);
    const key = cell(v.x, v.y, v.z);
    drawn.set(key, [...(drawn.get(key) ?? []), v]);
  }
  const nearestDrawn = (p: Vector3): number => {
    let best = Infinity;
    const [cx, cy, cz] = [Math.round(p.x * 100), Math.round(p.y * 100), Math.round(p.z * 100)];
    for (let dx = -1; dx <= 1; dx += 1) {
      for (let dy = -1; dy <= 1; dy += 1) {
        for (let dz = -1; dz <= 1; dz += 1) {
          for (const v of drawn.get(`${cx + dx},${cy + dy},${cz + dz}`) ?? []) best = Math.min(best, v.distanceTo(p));
        }
      }
    }
    // None within a centimetre's cells: then how far it really is, the slow way, so a failure carries the number.
    if (best === Infinity) for (const list of drawn.values()) for (const v of list) best = Math.min(best, v.distanceTo(p));
    return best;
  };
  let vertices = 0;
  let worstOff = 0;
  let worstAt = '';
  const point = new Vector3();
  for (const c of stoneColliders) {
    const shape = worldShape(c);
    if (!shape) {
      fails.push(`a stone collider whose shape cannot be read (type ${c.shapeType()})`);
      continue;
    }
    for (let k = 0; k + 2 < shape.points.length; k += 3) {
      point.set(shape.points[k]!, shape.points[k + 1]!, shape.points[k + 2]!);
      vertices += 1;
      const off = nearestDrawn(point);
      if (off > worstOff) {
        worstOff = off;
        worstAt = `(${point.x.toFixed(2)}, ${point.y.toFixed(2)}, ${point.z.toFixed(2)})`;
      }
    }
  }
  const stretches = (stone.geometry.userData[STONE_SOLID_PIECES] as readonly unknown[] | undefined)?.length ?? 0;
  const offText = `${worstOff.toFixed(6)} m`;
  lines.push(`${stoneColliders.length} stone colliders for ${stretches} drawn stretches; ${vertices} collider vertices, the furthest ${offText} from a drawn vertex${worstAt ? ` at ${worstAt}` : ''}`);
  if (stoneColliders.length !== stretches) fails.push(`${stoneColliders.length} stone colliders for ${stretches} drawn stretches`);
  if (vertices === 0) fails.push('no stone collider vertices to hold against the drawing');
  if (!(worstOff <= ON_A_VERTEX)) fails.push(`a stone collider vertex ${offText} off the drawn stone (over ${ON_A_VERTEX} m) at ${worstAt}`);

  // --- 2. stood in the ground ----------------------------------------------
  const terrain = park.world.garden.group.getObjectByName('terrain');
  if (!(terrain instanceof Mesh)) {
    fails.push('no terrain mesh to hold the footing against');
  } else {
    const pieces = stone.geometry.userData[STONE_SOLID_PIECES] as readonly (readonly number[])[];
    const ray = new Raycaster();
    const a = new Vector3();
    const b = new Vector3();
    const p = new Vector3();
    const up = new Vector3();
    let highest = -Infinity;
    let deepest = Infinity;
    let samples = 0;
    let highestAt = '';
    for (const piece of pieces) {
      // The foot of the out-of-park face and of the park face, from one section to the next.
      for (const [from, to] of [[piece[0]!, piece[4]!], [piece[2]!, piece[6]!]] as const) {
        a.fromBufferAttribute(position, from).applyMatrix4(stone.matrixWorld);
        b.fromBufferAttribute(position, to).applyMatrix4(stone.matrixWorld);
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
            highestAt = `(${p.x.toFixed(2)}, ${p.z.toFixed(2)})`;
          }
          deepest = Math.min(deepest, over);
        }
      }
    }
    lines.push(`footing: ${samples} samples along the foot, ${(-highest).toFixed(3)}-${(-deepest).toFixed(3)} m under the drawn grass (shallowest at ${highestAt})`);
    if (samples < pieces.length) fails.push(`footing: only ${samples} samples found the ground under ${pieces.length} stretches`);
    if (highest > 0) fails.push(`footing: daylight under the wall, its foot ${highest.toFixed(3)} m over the grass at ${highestAt}`);
  }

  // --- 3. she cannot walk through it ---------------------------------------
  physics.world.forEachCollider((c) => {
    const what = physics.infoOf(c)?.what ?? '';
    if (what.startsWith('child: ') || what.startsWith('companion: ')) c.setEnabled(false);
    if (what === PARK_EDGE_SOLID) c.setEnabled(false);
  });
  const foot = new Vector3();
  const pastEdge = (feet: Vector3): number => {
    unplaceFromSphere(feet, foot);
    return -PARK_BOUNDARY.distanceToEdge(foot.x, foot.z);
  };
  const body = new CharacterBody(physics, { radius: PLAYER_RADIUS, height: KID_HEIGHT }, 'walker');
  const was = new Vector3();
  const crossing = new Vector3();
  /**
   * **Was she over the stone, not through it, where she crossed its line?**
   * The wall is a jump high, not a ceiling: where the ground runs down onto it
   * from inside the park, a long stride carries her off the slope and onto
   * its top, and over — and there the undrawn leash holds her in, which
   * `check:solids` pushes her body against at heights up to 10 m. That is not
   * a hole in the stone. A hole is her feet below its top: a gap between two
   * colliders, or a stride tunnelling one, both cross at the stone's foot,
   * 1.24 m under it. So: the drawn stone's top straight under her crossing,
   * and her feet against it; and, so that a wall sunk or cut low cannot pass
   * as "over the top", how far that top stands over the ground a metre inside
   * — under a step (`BUILDING_STEP_UP`) she could simply walk onto it, which
   * fails. `null` when she was below the top, or there is no stone under her.
   */
  const downRay = new Raycaster();
  const overTheTop = (feet: Vector3, bearing: number): { feet: number; rise: number } | null => {
    const up = upAt(feet.x, feet.y, feet.z, new Vector3());
    const down = up.clone().negate();
    downRay.set(feet.clone().addScaledVector(up, 4), down);
    const top = downRay.intersectObject(stone, false)[0]?.point;
    if (!top) return null;
    const over = feet.clone().sub(top).dot(up);
    if (over < -OVER_THE_TOP_SLACK) return null;
    if (!(terrain instanceof Mesh)) return { feet: over, rise: 0 };
    const inside = top.clone().add(new Vector3(-Math.cos(bearing), 0, -Math.sin(bearing)));
    downRay.set(inside.addScaledVector(up, 6), down);
    const ground = downRay.intersectObject(terrain, false)[0]?.point;
    return { feet: over, rise: ground ? top.clone().sub(ground).dot(up) : 0 };
  };
  const strides = [
    { label: 'walk at 60 fps', dt: 1 / 60, speed: PLAYER_MAX_SPEED },
    { label: `longest step (${PLAYER_LONGEST_STEP.toFixed(3)} m)`, dt: PLAYER_LONGEST_STEP / (PLAYER_MAX_SPEED * 1.5), speed: PLAYER_MAX_SPEED * 1.5 },
  ] as const;
  /** Her walk straight out from 5 m inside the edge on bearing `a`, for 3 s: where it crossed the edge's line, if it did, and where it ended. */
  const walkOut = (a: number, stride: (typeof strides)[number]): { crossed: [number, number] | null; furthest: number; ended: number } | null => {
    const r = edgeRadiusAt(PARK_BOUNDARY, a) - 5;
    const x = Math.cos(a) * r;
    const z = Math.sin(a) * r;
    const spot = body.standingSpot(x, terrainHeight(x, z), z, 2);
    if (!spot) return null;
    body.place(spot.x, spot.y, spot.z);
    let crossed: [number, number] | null = null;
    let furthest = -Infinity;
    was.copy(body.feet);
    let wasPast = pastEdge(was);
    for (let t = 0; t < 3; t += stride.dt) {
      body.velocity.set(Math.cos(a) * stride.speed, 0, Math.sin(a) * stride.speed);
      body.move(stride.dt);
      physics.step(stride.dt);
      const past = pastEdge(body.feet);
      if (past > 0 && !crossed) {
        crossed = [foot.x, foot.z];
        // Her feet where she crossed the wall's line, between the frame before and this one.
        crossing.lerpVectors(was, body.feet, wasPast < 0 ? -wasPast / (past - wasPast) : 0);
      }
      furthest = Math.max(furthest, past);
      was.copy(body.feet);
      wasPast = past;
    }
    return { crossed, furthest, ended: wasPast };
  };
  physics.stepWorld();

  if (MUTATE === 'drop-run') {
    // One run of stone, between two pillars, with no colliders: the first run
    // of these bearings' that her walk meets (on some parks the railway or a
    // hedge stands in front of the stone at 45°, and a run she never reaches
    // would leave the control green for the wrong reason).
    const pillars = wall.getObjectByName('boundary-pillars');
    const bearings: number[] = [];
    if (pillars instanceof InstancedMesh) {
      const m = new Matrix4();
      const at = new Vector3();
      for (let i = 0; i < pillars.count; i += 1) {
        pillars.getMatrixAt(i, m);
        at.setFromMatrixPosition(m).applyMatrix4(pillars.matrixWorld);
        bearings.push(Math.atan2(at.z, at.x));
      }
    }
    const target = [45, 135, -45, -135, 0, 90, -90, 180]
      .map((deg) => (deg * Math.PI) / 180)
      .find((a) => {
        const walk = walkOut(a, strides[0]);
        return walk !== null && walk.crossed === null && walk.ended > -AT_THE_STONE;
      });
    if (target === undefined) throw new Error('MUTATE=drop-run: none of the eight bearings tried meets the stone');
    const before = Math.max(...bearings.filter((b) => b < target));
    const after = Math.min(...bearings.filter((b) => b > target));
    let dropped = 0;
    for (const c of stoneColliders) {
      const t = worldShape(c);
      if (!t) continue;
      let x = 0;
      let z = 0;
      for (let k = 0; k + 2 < t.points.length; k += 3) {
        x += t.points[k]!;
        z += t.points[k + 2]!;
      }
      const bearing = Math.atan2(z, x);
      if (bearing > before && bearing < after) {
        c.setEnabled(false);
        dropped += 1;
      }
    }
    lines.push(`MUTATE=drop-run: ${dropped} stone colliders off, the run between the pillars at bearings ${((before * 180) / Math.PI).toFixed(1)}° and ${((after * 180) / Math.PI).toFixed(1)}°`);
    physics.stepWorld();
  }

  for (const stride of strides) {
    let tries = 0;
    let unstarted = 0;
    let throughGate = 0;
    const out: string[] = [];
    const overTop: string[] = [];
    const low: string[] = [];
    let atTheStone = 0;
    for (let b = 0; b < BEARINGS; b += 1) {
      const a = (b / BEARINGS) * Math.PI * 2;
      const walk = walkOut(a, stride);
      if (!walk) {
        unstarted += 1;
        continue;
      }
      tries += 1;
      const { crossed, furthest } = walk;
      if (!crossed) {
        if (walk.ended > -AT_THE_STONE) atTheStone += 1;
        continue;
      }
      // Between the pier faces, anywhere along the opening the wall leaves:
      // the edge crosses the gate at a slant, so she may cross it metres
      // before or after the arch's own line and still be out through the arch.
      if (isInGateArchSpan(crossed[0], crossed[1], 0.2, ENTRANCE_GATE_OPENING_REACH)) {
        throughGate += 1;
        continue;
      }
      const top = overTheTop(crossing, a);
      if (top) {
        if (top.rise < BUILDING_STEP_UP) {
          low.push(`bearing ${((a * 180) / Math.PI).toFixed(1)}° at (${crossed[0].toFixed(2)}, ${crossed[1].toFixed(2)}): the stone's top only ${top.rise.toFixed(2)} m over the ground a metre inside`);
        } else {
          overTop.push(`bearing ${((a * 180) / Math.PI).toFixed(1)}° at (${crossed[0].toFixed(2)}, ${crossed[1].toFixed(2)}), feet ${top.feet.toFixed(2)} m over the stone, its top ${top.rise.toFixed(2)} m over the ground a metre inside`);
        }
        continue;
      }
      out.push(`bearing ${((a * 180) / Math.PI).toFixed(1)}° crossed the edge at (${crossed[0].toFixed(2)}, ${crossed[1].toFixed(2)}), ${furthest.toFixed(2)} m out`);
    }
    lines.push(
      `${stride.label}: ${tries} walks of ${BEARINGS} bearings (${unstarted} with no floor to start on); ${throughGate} out through the arch, ` +
        `${overTop.length + low.length} over the stone's top (the leash's job: check:solids), ${out.length} out through the wall; ` +
        `${atTheStone} held at the stone, ${tries - atTheStone - throughGate - overTop.length - low.length - out.length} stopped short of it by something else (the stone not tested on those)`,
    );
    if (atTheStone < tries * LEAST_AT_THE_STONE) {
      fails.push(`${stride.label}: only ${atTheStone} of ${tries} walks were held at the stone — the walk is not testing the wall`);
    }
    for (const line of overTop) lines.push(`  over the top, run off falling ground: ${line}`);
    if (low.length > 0) fails.push(`${stride.label}: ${low.length} walks stepped onto the wall's top, first ${low.slice(0, 3).join('; ')}`);
    if (out.length > 0) fails.push(`${stride.label}: ${out.length} walks out through the wall, first ${out.slice(0, 3).join('; ')}`);
    if (unstarted > MOST_UNSTARTED) fails.push(`${stride.label}: ${unstarted} of ${BEARINGS} bearings had no floor to start on — the walk does not cover the wall`);
  }
  lines.push(`wall: ${triangles} triangles`);
  return { seed: PARK_SEED_ASKED, lines, fails, triangles };
}
