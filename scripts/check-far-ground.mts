/**
 * **The ground past the park reaches the horizon, joins the park without a
 * seam, and is rebuilt rarely** — `world/farGround.ts`, measured on the park
 * as built.
 *
 * ```
 * pnpm run check:far-ground
 * MUTATE=exact pnpm run check:far-ground    # control: every cap exactly the eye's need, no slack — must pass (3)
 * MUTATE=short pnpm run check:far-ground    # control: every cap 2° short of the need — must go red on (3)
 * MUTATE=nudge pnpm run check:far-ground    # control: one rim vertex 1 mm out — must go red on (1)
 * MUTATE=trees-drop pnpm run check:far-ground   # control: half of every choice of trees not drawn — must go red on (3)
 * MUTATE=trees-all pnpm run check:far-ground    # control: every tree drawn, horizon or not — must go red on (3)
 * MUTATE=trees-loose pnpm run check:far-ground  # control: each patch's cone from its bounding sphere, as it was before 21 Dec — must go red on (3)
 * ```
 *
 * 1. **The join is the disc's own rim.** The far ground's first ring and the
 *    terrain disc's last are the same vertices to the last bit, with the same
 *    normals — so there is no crack to see sky through, no overlap to flicker
 *    (`check:coplanar` is the sweep for the latter across the whole park; this
 *    is the exact statement at the one place the two meshes meet).
 * 2. **It never reaches into the park.** Every far-ground vertex is at least
 *    as far round the ball from the park's centre as the rim vertex on its own
 *    bearing, so not one far triangle lies over the disc.
 * 3. **The drawn cap always reaches the horizon.** For each eye — a grid over
 *    and round the park at heights from a child's to a few hundred metres, and
 *    the three paths of (4) — the far ground is asked to follow it exactly as
 *    a draw would, and then every cell any corner of which that eye can see
 *    over the curve of the ball must be among the cells drawn. The sight test
 *    here is written from the geometry (a point is hidden when the straight
 *    line to it passes through the ball), not borrowed from the module.
 *    **The road and the trees the same way** (`farScenery.ts`). Every stretch
 *    of the road round the planet with a corner in sight is drawn — a stretch
 *    missing would be an end to it, and the road has none. Every far tree
 *    whose top is in sight and whose canopy is in the camera's view is drawn,
 *    at one level or the other; and no patch of trees is drawn when every
 *    tree in it is past the horizon even at the tallest a far tree can be —
 *    what is over the horizon is never drawn. Trees are chosen by patch, so
 *    a drawn patch may hold a tree or two just over the horizon; how many is
 *    printed.
 * 4. **Rebuilds are rare.** Three synthetic camera paths — the follow camera
 *    on a walk across the park and round its edge, a balloon-like loop out
 *    past the wall and in towards the middle while climbing and sinking, and a
 *    turn of a 20 m wheel — each sampled every 0.5 m of the eye's travel, and
 *    the rebuilds counted. At most one per {@link METRES_PER_REBUILD} metres
 *    travelled, on every path. The browser numbers, on the game's own cameras,
 *    are in the PR and come from `?perf=1`'s `farGround` record.
 *
 * Synthetic paths, deliberately: the game's cameras are measured in a browser
 * (they are built of a running player, a running ride, and an input), and
 * this is the part of the claim a node process can make exactly.
 */
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { BufferAttribute, Frustum, Matrix4, Mesh, PerspectiveCamera, Sphere, Vector3, type InstancedMesh } from 'three';
import { SUPPORTED_PARK_SEEDS } from '../src/world/parkSeedPool.ts';

const MUTATE = process.env['MUTATE'] ?? '';
if (MUTATE && !['exact', 'short', 'nudge', 'trees-drop', 'trees-all', 'trees-loose'].includes(MUTATE)) throw new Error(`check:far-ground: unknown MUTATE=${MUTATE}`);
/** At most one rebuild per this many metres of the eye's travel, on every path. */
const METRES_PER_REBUILD = 150;

// ------------------------------------------------------- every shipped park
// Each in its own process: `parkManifest.ts` reads `LGP_SEED` once, at import.
if (!process.argv.includes('--one')) {
  const seeds = [...new Set(SUPPORTED_PARK_SEEDS)].sort((a, b) => a - b);
  const run = promisify(execFile);
  const queue = [...seeds].reverse();
  const outputs = new Map<number, { code: number; text: string }>();
  await Promise.all(
    Array.from({ length: 2 }, async () => {
      for (let seed = queue.pop(); seed !== undefined; seed = queue.pop()) {
        const args = ['--no-warnings', '--import', './scripts/ts-extension-resolver-register.mjs', 'scripts/check-far-ground.mts', '--one'];
        const options = { env: { ...process.env, LGP_SEED: String(seed) }, encoding: 'utf8' as const, maxBuffer: 64 * 1024 * 1024 };
        try {
          const { stdout, stderr } = await run(process.execPath, args, options);
          outputs.set(seed, { code: 0, text: stdout + stderr });
        } catch (error) {
          const e = error as { code?: number; stdout?: string; stderr?: string };
          outputs.set(seed, { code: e.code ?? 1, text: (e.stdout ?? '') + (e.stderr ?? '') });
        }
      }
    }),
  );
  let red = 0;
  for (const seed of seeds) {
    const { code, text } = outputs.get(seed)!;
    for (const line of text.split('\n')) {
      if (/^(\(\d\)|FAIL|check:far-ground|    \(4\))/.test(line)) console.log(`seed ${seed}: ${line}`);
    }
    if (code !== 0) red += 1;
  }
  const meantRed = MUTATE !== '' && MUTATE !== 'exact';
  if (red > 0) {
    console.error(`check:far-ground: ${red} of ${seeds.length} parks failed${MUTATE ? ` (MUTATE=${MUTATE})` : ''}`);
    process.exit(1);
  }
  console.log(`check:far-ground: ok on all ${seeds.length} shipped parks${meantRed ? ` — but MUTATE=${MUTATE} was meant to go red` : MUTATE ? ` (MUTATE=${MUTATE})` : ''}`);
  process.exit(meantRed ? 1 : 0);
}

// ------------------------------------------------------------------ one park
const { buildHeadlessPark } = await import('./park-harness.mts');
const { PLANET_CENTRE_WORLD_Y, PLANET_RADIUS } = await import('../src/world/geo/index.ts');
const { GROUND_WAVE_MAX_DIP, terrainHeight, upAt } = await import('../src/world/terrain.ts');
const { TERRAIN_SEGMENTS_AROUND } = await import('../src/core/constants.ts');
const { terrainEdgeRadius } = await import('../src/world/boundary.ts');
const { FarGround, groundInSightAngle, inSightAngle } = await import('../src/world/farGround.ts');
type FarGround = InstanceType<typeof FarGround>;
const { FarTrees, farTreePatch, FAR_TREE_TALLEST_RADIUS } = await import('../src/world/farTrees.ts');
type FarTrees = InstanceType<typeof FarTrees>;
const { ROAD_COLUMNS } = await import('../src/world/entrance/Entrance.ts');

let failures = 0;
const fail = (message: string): void => {
  failures += 1;
  if (failures <= 20) console.error(`FAIL: ${message}`);
};

// The controls on (3): the cap chosen afresh at every frame, at exactly what
// the eye needs (`exact`, which must pass — the need alone reaches the
// horizon, so the slack is slack) or 2° short of it (`short`, which must fail
// — the instrument can see a cap that stops short of the horizon).
if (MUTATE === 'exact' || MUTATE === 'short') {
  const shortBy = MUTATE === 'short' ? (2 * Math.PI) / 180 : 0;
  const eye = new Vector3();
  FarGround.prototype.follow = function (this: FarGround, camera) {
    const e = camera.matrixWorld.elements;
    eye.set(e[12] as number, (e[13] as number) - PLANET_CENTRE_WORLD_Y, e[14] as number);
    const radius = eye.length();
    this.choose(eye.divideScalar(radius), groundInSightAngle(radius) - shortBy);
  };
}

// The controls on (3)'s trees: half of every choice left undrawn (the
// instrument must see trees missing), or the choosing switched off so every
// tree is drawn (it must see patches drawn wholly past the horizon).
if (MUTATE === 'trees-drop') {
  const choose = FarTrees.prototype.chooseFor;
  FarTrees.prototype.chooseFor = function (this: FarTrees, camera) {
    choose.call(this, camera);
    for (const mesh of this.meshes) mesh.count = Math.floor(mesh.count / 2);
  };
}

const park = buildHeadlessPark();
if (MUTATE === 'trees-all') park.world.farScenery.trees.stopCulling();
if (MUTATE === 'trees-loose') {
  // The cone as it was first written: the angle the patch's bounding sphere
  // subtends from the planet's centre. The sphere is a tree's height deep, so
  // this cone is about a degree too wide, and drew patches wholly over the
  // horizon — what (3) must see.
  const chooser = park.world.farScenery.trees as unknown as { patchSphere: Float32Array; patchAngle: Float32Array };
  for (let p = 0; p < chooser.patchAngle.length; p += 1) {
    const r = chooser.patchSphere[p * 4 + 3]!;
    if (r === 0) continue;
    const d = Math.hypot(chooser.patchSphere[p * 4]!, chooser.patchSphere[p * 4 + 1]! - PLANET_CENTRE_WORLD_Y, chooser.patchSphere[p * 4 + 2]!);
    chooser.patchAngle[p] = Math.asin(Math.min(1, r / d));
  }
}
const far = park.world.garden.farGround;
const terrain = park.world.garden.group.getObjectByName('terrain') as Mesh | undefined;
if (!terrain) throw new Error('no terrain mesh in the garden');

const farPosition = far.mesh.geometry.getAttribute('position') as BufferAttribute;
const farNormal = far.mesh.geometry.getAttribute('normal') as BufferAttribute;
const discPosition = terrain.geometry.getAttribute('position') as BufferAttribute;
const discNormal = terrain.geometry.getAttribute('normal') as BufferAttribute;
const around = TERRAIN_SEGMENTS_AROUND;
const rimStart = terrain.userData['rimStart'] as number;
if (!Number.isInteger(rimStart)) throw new Error('the terrain mesh does not say where its rim starts');

if (MUTATE === 'nudge') farPosition.setX(17, farPosition.getX(17) + 0.001);

// ---------------------------------------------------------------- 1. the join
let seamChecked = 0;
for (let segment = 0; segment < around; segment += 1) {
  for (const axis of [0, 1, 2] as const) {
    const a = farPosition.getComponent(segment, axis);
    const b = discPosition.getComponent(rimStart + segment, axis);
    if (a !== b) fail(`rim vertex ${segment} axis ${axis}: far ground ${a}, disc ${b} — the meshes do not share it`);
    const na = farNormal.getComponent(segment, axis);
    const nb = discNormal.getComponent(rimStart + segment, axis);
    if (na !== nb) fail(`rim normal ${segment} axis ${axis}: far ground ${na}, disc ${nb} — the light breaks at the join`);
  }
  seamChecked += 1;
}
// The disc's rim really is at the edge radius — so (1) compared the rim, not some inner ring.
const rim0 = Math.hypot(discPosition.getX(rimStart), discPosition.getZ(rimStart));
if (Math.abs(rim0 - terrainEdgeRadius()) > 1e-3) fail(`the disc's rim stands at ${rim0} m, not the edge radius ${terrainEdgeRadius()} m`);
console.log(`(1) join: ${seamChecked} rim vertices shared with the disc, positions and normals bit-exact, at ${rim0.toFixed(2)} m`);

// -------------------------------------------------------- 2. not over the park
const polar = (i: number): number => {
  const x = farPosition.getX(i);
  const y = farPosition.getY(i) - PLANET_CENTRE_WORLD_Y;
  const z = farPosition.getZ(i);
  return Math.acos(y / Math.hypot(x, y, z));
};
let inside = 0;
for (let i = around; i < farPosition.count; i += 1) {
  if (polar(i) < polar(i % around) - 1e-9) {
    inside += 1;
    if (inside <= 3) fail(`far vertex ${i} is ${(polar(i) * 180 / Math.PI).toFixed(3)}° from the park's centre, inside the rim's ${(polar(i % around) * 180 / Math.PI).toFixed(3)}° on its bearing`);
  }
}
console.log(`(2) not over the park: ${farPosition.count - around} vertices past the rim, ${inside} inside it`);

// ------------------------------------------------- 3. the cap reaches the horizon
const occluder = PLANET_RADIUS - GROUND_WAVE_MAX_DIP;
const index = far.mesh.geometry.getIndex() as BufferAttribute;
const cells = (farPosition.count / around - 1) * around;
const camera = new PerspectiveCamera();
const corner = new Vector3();
const eyeFromCentre = new Vector3();
const drawn = new Uint8Array(cells);

/** Is the point `p` (from the centre) in sight of `eye` (from the centre) over the ball? */
function inSight(eye: Vector3, p: Vector3): boolean {
  // The segment eye→p passes through the ball iff its closest point to the
  // centre is inside it and that closest point lies between them.
  const dx = p.x - eye.x;
  // flat-ok: a line-of-sight test in the ball's own centred frame (a ray against a sphere), not a height above ground.
  const dy = p.y - eye.y;
  const dz = p.z - eye.z;
  const length2 = dx * dx + dy * dy + dz * dz;
  const t = Math.min(1, Math.max(0, -(eye.x * dx + eye.y * dy + eye.z * dz) / length2));
  const cx = eye.x + dx * t;
  const cy = eye.y + dy * t;
  const cz = eye.z + dz * t;
  return cx * cx + cy * cy + cz * cz >= occluder * occluder || t <= 0 || t >= 1;
}

let eyesChecked = 0;
let cellsSeen = 0;
let missing = 0;

// The road round the planet: rows of ROAD_COLUMNS + 1 corners, a stretch between each two rows.
const road = park.world.farScenery.road.mesh;
const roadPosition = road.geometry.getAttribute('position') as BufferAttribute;
const roadIndex = road.geometry.getIndex() as BufferAttribute;
const roadRow = ROAD_COLUMNS + 1;
const roadStretches = roadPosition.count / roadRow - 1;
const roadDrawn = new Uint8Array(roadStretches);
let roadSeen = 0;
let roadMissing = 0;

// The trees: every one as planted, and what each choice draws.
const trees = park.world.farScenery.trees;
const planted = trees.planted();
const treePatch = planted.map((tree) => farTreePatch(new Vector3(tree.foot.x, tree.foot.y - PLANET_CENTRE_WORLD_Y, tree.foot.z).normalize()));
const treeUp = planted.map((tree) => new Vector3(tree.canopy.x, tree.canopy.y - PLANET_CENTRE_WORLD_Y, tree.canopy.z).normalize());
const treeTop = planted.map((tree, i) => new Vector3(tree.canopy.x, tree.canopy.y - PLANET_CENTRE_WORLD_Y, tree.canopy.z).addScaledVector(treeUp[i]!, tree.reach));
const drawnKey = (x: number, y: number, z: number): string => `${Math.fround(x)},${Math.fround(y)},${Math.fround(z)}`;
const plantedKey = planted.map((tree) => drawnKey(tree.canopy.x, tree.canopy.y, tree.canopy.z));
// Each patch's cone, measured here from its own planted trees: the middle
// (their canopies' mean, from the planet's centre) and how far round it any
// part of a tree reaches — its canopy's reach at the canopy, its trunk's
// radius at the foot, each tree on its own radial. A drawn patch whose cone
// lies wholly past the horizon for the tallest far tree is one the choosing
// should have left out: that is what (3) refuses. CONE_SLACK, 1e-5 rad (2 mm
// on the ground), is float32's rounding, which the choosing stores in.
const CONE_SLACK = 1e-5;
const patchMiddle = new Map<number, Vector3>();
planted.forEach((tree, i) => {
  const sum = patchMiddle.get(treePatch[i]!) ?? new Vector3();
  sum.add(new Vector3(tree.canopy.x, tree.canopy.y - PLANET_CENTRE_WORLD_Y, tree.canopy.z));
  patchMiddle.set(treePatch[i]!, sum);
});
for (const middle of patchMiddle.values()) middle.normalize();
const patchCone = new Map<number, number>();
planted.forEach((tree, i) => {
  const p = treePatch[i]!;
  const canopyDistance = Math.hypot(tree.canopy.x, tree.canopy.y - PLANET_CENTRE_WORLD_Y, tree.canopy.z);
  const footDistance = Math.hypot(tree.foot.x, tree.foot.y - PLANET_CENTRE_WORLD_Y, tree.foot.z);
  const off = Math.acos(Math.min(1, Math.max(-1, patchMiddle.get(p)!.dot(treeUp[i]!))));
  const spread = Math.max(Math.asin(Math.min(1, tree.reach / canopyDistance)), Math.asin(Math.min(1, tree.trunkRadius / footDistance)));
  patchCone.set(p, Math.max(patchCone.get(p) ?? 0, off + spread));
});
const frustum = new Frustum();
const viewProjection = new Matrix4();
const canopySphere = new Sphere();
const lookAt = new Vector3();
let treesSeen = 0;
let treesMissing = 0;
let treesDrawn = 0;
let treesDrawnPastHorizon = 0;
let patchesDrawnPastHorizon = 0;
function follow(x: number, y: number, z: number): void {
  camera.position.set(x, y, z);
  camera.updateMatrixWorld(true);
  far.follow(camera);
}
function coverage(x: number, y: number, z: number, label: string): void {
  follow(x, y, z);
  eyesChecked += 1;
  drawn.fill(0);
  const count = far.mesh.geometry.drawRange.count;
  // A cell's first index is its first vertex, ring * around + segment: its cell number.
  for (let k = 0; k < Math.min(count, index.count); k += 6) drawn[index.getX(k)] = 1;
  eyeFromCentre.set(x, y - PLANET_CENTRE_WORLD_Y, z);
  for (let cell = 0; cell < cells; cell += 1) {
    const ring = Math.floor(cell / around);
    const segment = cell % around;
    const next = (segment + 1) % around;
    let seen = false;
    for (const v of [ring * around + segment, ring * around + next, (ring + 1) * around + segment, (ring + 1) * around + next]) {
      corner.set(farPosition.getX(v), farPosition.getY(v) - PLANET_CENTRE_WORLD_Y, farPosition.getZ(v));
      if (inSight(eyeFromCentre, corner)) {
        seen = true;
        break;
      }
    }
    if (!seen) continue;
    cellsSeen += 1;
    if (!drawn[cell]) {
      missing += 1;
      if (missing <= 5) fail(`${label}: eye (${x.toFixed(1)}, ${y.toFixed(1)}, ${z.toFixed(1)}) sees cell ${cell} (ring ${ring}) and it is not drawn`);
    }
  }

  // The road: a stretch's first index is its first row's first corner.
  roadDrawn.fill(0);
  const roadCount = Math.min(road.geometry.drawRange.count, roadIndex.count);
  for (let k = 0; k < roadCount; k += ROAD_COLUMNS * 6) roadDrawn[Math.floor(roadIndex.getX(k) / roadRow)] = 1;
  for (let stretch = 0; stretch < roadStretches; stretch += 1) {
    let seen = false;
    for (const v of [stretch * roadRow, stretch * roadRow + ROAD_COLUMNS, (stretch + 1) * roadRow, (stretch + 1) * roadRow + ROAD_COLUMNS]) {
      corner.set(roadPosition.getX(v), roadPosition.getY(v) - PLANET_CENTRE_WORLD_Y, roadPosition.getZ(v));
      if (inSight(eyeFromCentre, corner)) {
        seen = true;
        break;
      }
    }
    if (!seen) continue;
    roadSeen += 1;
    if (!roadDrawn[stretch]) {
      roadMissing += 1;
      if (roadMissing <= 5) fail(`${label}: eye (${x.toFixed(1)}, ${y.toFixed(1)}, ${z.toFixed(1)}) sees stretch ${stretch} of the road round the planet and it is not drawn — an end to the road`);
    }
  }

  // The trees, through a camera turned a different way at every eye.
  const turn = eyesChecked * 2.399963;
  lookAt.set(x + Math.cos(turn), y - 0.3, z + Math.sin(turn));
  camera.lookAt(lookAt);
  camera.updateMatrixWorld(true);
  camera.updateProjectionMatrix();
  trees.chooseFor(camera);
  viewProjection.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse);
  frustum.setFromProjectionMatrix(viewProjection);
  const drawnTrees = new Set<string>();
  for (const mesh of [trees.meshes[1], trees.meshes[3]] as InstancedMesh[]) {
    const array = mesh.instanceMatrix.array;
    for (let i = 0; i < mesh.count; i += 1) drawnTrees.add(drawnKey(array[i * 16 + 12]!, array[i * 16 + 13]!, array[i * 16 + 14]!));
  }
  const eyeRadius = eyeFromCentre.length();
  const tallestHorizon = inSightAngle(eyeRadius, FAR_TREE_TALLEST_RADIUS);
  const eyeUp = eyeFromCentre.clone().divideScalar(eyeRadius);
  const patchDrawnCount = new Map<number, number>();
  for (let i = 0; i < planted.length; i += 1) {
    const tree = planted[i]!;
    const inView = inSight(eyeFromCentre, treeTop[i]!);
    const drawnHere = drawnTrees.has(plantedKey[i]!);
    if (inView) {
      canopySphere.center.copy(tree.canopy);
      canopySphere.radius = tree.reach;
      if (frustum.intersectsSphere(canopySphere)) {
        treesSeen += 1;
        if (!drawnHere) {
          treesMissing += 1;
          if (treesMissing <= 5) fail(`${label}: eye (${x.toFixed(1)}, ${y.toFixed(1)}, ${z.toFixed(1)}) sees the far tree at (${tree.canopy.x.toFixed(1)}, ${tree.canopy.y.toFixed(1)}, ${tree.canopy.z.toFixed(1)}) and it is not drawn`);
        }
      }
    }
    if (!drawnHere) continue;
    treesDrawn += 1;
    if (!inView) treesDrawnPastHorizon += 1;
    const p = treePatch[i]!;
    patchDrawnCount.set(p, (patchDrawnCount.get(p) ?? 0) + 1);
  }
  // Could any part of the patch be in sight, at the tallest a far tree can be?
  for (const [p, count] of patchDrawnCount) {
    const off = Math.acos(Math.min(1, Math.max(-1, eyeUp.dot(patchMiddle.get(p)!))));
    const past = off - patchCone.get(p)! - tallestHorizon;
    if (past <= CONE_SLACK) continue;
    patchesDrawnPastHorizon += 1;
    if (patchesDrawnPastHorizon <= 5) fail(`${label}: eye (${x.toFixed(1)}, ${y.toFixed(1)}, ${z.toFixed(1)}) has patch ${p} of far trees drawn (${count} trees) and the whole patch is ${(past * PLANET_RADIUS).toFixed(2)} m of ground past the horizon`);
  }
}

/** A point `metres` above the ground at plan (x, z), along the local up. */
function above(x: number, z: number, metres: number): Vector3 {
  const ground = new Vector3(x, terrainHeight(x, z), z);
  return ground.addScaledVector(upAt(ground.x, ground.y, ground.z), metres);
}

// A grid over and round the park, at heights from a child's eye to the sky.
for (const height of [1, 14, 55, 150, 400]) {
  for (let gx = -160; gx <= 160; gx += 40) {
    for (let gz = -160; gz <= 160; gz += 40) {
      const p = above(gx, gz, height);
      coverage(p.x, p.y, p.z, `grid h=${height}`);
    }
  }
}
// /view's example, and far out on the other side of the planet.
coverage(0, 250, -300, '/view example');
coverage(0, -700, 0, 'under the far pole');

// ------------------------------------------------------------- 4. the paths
interface Path {
  readonly name: string;
  readonly at: (t: number) => Vector3;
}
const FOLLOW_HEIGHT = 90 * Math.sin((38 * Math.PI) / 180);
const FOLLOW_BACK = 90 * Math.cos((38 * Math.PI) / 180);
const followEye = (x: number, z: number): Vector3 => above(x, z, FOLLOW_HEIGHT).add(new Vector3(0, 0, FOLLOW_BACK));
const paths: Path[] = [
  {
    // Across the park and once round inside its edge.
    name: 'walk (follow camera)',
    at: (t) => {
      if (t < 0.3) return followEye(0, -80 + (t / 0.3) * 160);
      const a = ((t - 0.3) / 0.7) * Math.PI * 2;
      return followEye(Math.sin(a) * 70, Math.cos(a) * 70);
    },
  },
  {
    // Three times out past the wall and in towards the middle, 14 m to 40 m up.
    name: 'balloon loop',
    at: (t) => {
      const a = t * Math.PI * 2;
      const r = 62 + 46 * Math.cos(a * 3);
      return above(Math.cos(a) * r, Math.sin(a) * r, 14 + 26 * Math.abs(Math.sin(a * 5)));
    },
  },
  {
    // A turn of a 20 m wheel whose hub stands 22 m up, 40 m from the middle.
    name: 'wheel turn',
    at: (t) => {
      const a = t * Math.PI * 2;
      const hub = above(40, 20, 22);
      return hub.add(new Vector3(Math.cos(a) * 20, -Math.sin(a) * 20, 0));
    },
  },
];

for (const path of paths) {
  // Start every path from the cap the last one left, as a real session would.
  let travelled = 0;
  const before = far.stats().rebuilds;
  let previous = path.at(0);
  const samples = 4000;
  let checkMs = 0;
  for (let i = 0; i <= samples; i += 1) {
    const p = path.at(i / samples);
    travelled += p.distanceTo(previous);
    previous = p;
    const started = performance.now();
    follow(p.x, p.y, p.z);
    checkMs += performance.now() - started;
    if (i % 200 === 0) coverage(p.x, p.y, p.z, path.name);
  }
  const rebuilds = far.stats().rebuilds - before;
  const allowed = 1 + Math.floor(travelled / METRES_PER_REBUILD);
  console.log(
    `(4) ${path.name}: ${rebuilds} rebuild(s) over ${travelled.toFixed(0)} m of the eye's travel (at most ${allowed}); ` +
      `${((checkMs / (samples + 1)) * 1000).toFixed(1)} µs a frame on average, rebuilds included`,
  );
  // Under the (3) controls the cap is chosen every frame by design; (4) is not theirs to judge.
  const capControl = MUTATE === 'exact' || MUTATE === 'short';
  if (capControl) console.log(`    (4) not asserted under MUTATE=${MUTATE}: it rebuilds every frame on purpose`);
  else if (rebuilds > allowed) fail(`${path.name}: ${rebuilds} rebuilds over ${travelled.toFixed(0)} m — more than one per ${METRES_PER_REBUILD} m`);
}

console.log(
  `(3) horizon: ${eyesChecked} eyes, ${cellsSeen} cells in sight across them, ${missing} in sight and not drawn ` +
    `(the lattice has ${cells} cells; the cap now draws ${far.stats().cellsDrawn})`,
);
console.log(
  `(3) road: ${roadSeen} stretch-sightings across the eyes, ${roadMissing} in sight and not drawn (${roadStretches} stretches in the loop)`,
);
console.log(
  `(3) trees: ${planted.length} planted; ${treesSeen} tree-sightings in view across the eyes, ${treesMissing} not drawn; ` +
    `${treesDrawn} drawn, ${treesDrawnPastHorizon} of them over the horizon in a patch that reaches into sight; ${patchesDrawnPastHorizon} patch(es) drawn wholly past it`,
);
if (planted.length === 0) fail('no far tree was planted — (3) asserted nothing about trees');
if (roadSeen === 0) fail('no eye saw any of the road — (3) asserted nothing about it');

if (failures > 0) {
  console.error(`check:far-ground: ${failures} failure(s)${MUTATE ? ` (MUTATE=${MUTATE})` : ''}`);
  process.exit(1);
}
const meantRed = MUTATE !== '' && MUTATE !== 'exact';
console.log(`check:far-ground: ok${meantRed ? ` — but MUTATE=${MUTATE} was meant to go red` : MUTATE ? ` (MUTATE=${MUTATE})` : ''}`);
if (meantRed) process.exit(1);
