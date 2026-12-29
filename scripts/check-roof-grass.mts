/**
 * **`check:roof-grass` — the long grass on the castle's roof stands on one
 * patch of earth, and bends round whoever goes through it.** Jim, 28 December
 * 2026: *"model the long grass on the roof better, with actual physics up to a
 * reasonable cpu load"*, and *"a single brown patch of earth under all the
 * grass, contiguous as a single surface"*.
 *
 * ```
 * pnpm run check:roof-grass
 * MUTATE=<name> pnpm run check:roof-grass   # each must go red: see MUTATIONS
 * ```
 *
 * The earth and the grass as the game builds them, in the headless park's own
 * castle, with its own solids. The CPU is counted, not timed: tufts worked out
 * and tufts pushed, which are the same on every machine. The roof is the same
 * in every park, so one park is enough.
 */
import './headless-canvas.mjs';
import { InstancedMesh, Matrix4, Mesh, Vector2, Vector3 } from 'three';
import { buildHeadlessPark, quietly } from './park-harness.mts';
import { FLATTEST_LEAN, TUFT_LEAN } from '../src/core/bladeBend.ts';
import { BUILDING_STEP_UP, PLAYER_RADIUS } from '../src/core/constants.ts';
import { CharacterBody } from '../src/physics/CharacterBody.ts';
import { CrowdBody } from '../src/entities/npc/crowdBody.ts';

/** The most tufts worked out in one frame, with everybody in the grass. */
const WORK_A_FRAME = 700;

/** What each mutation breaks. */
const MUTATIONS = {
  islands: 'the earth in two pieces',
  short: 'the earth stops short of its outermost grass',
  wide: 'the earth runs on under the planters',
  stiff: 'nobody pushes the grass',
  limp: 'the grass never springs back',
  restless: 'the grass never sleeps',
  costly: 'every tuft worked out every step',
  unpaused: 'time goes by in a pause',
  long: 'a long frame lived as one step',
} as const;
const MUTATE = process.env['MUTATE'] ?? '';
if (MUTATE && !(MUTATE in MUTATIONS)) throw new Error(`MUTATE=${MUTATE}: the mutations are ${Object.keys(MUTATIONS).join(', ')}`);
if (MUTATE) console.log(`  note: MUTATED on purpose (${MUTATIONS[MUTATE as keyof typeof MUTATIONS]}) — this run must go red`);

let failures = 0;
const say = (ok: boolean, line: string): void => {
  if (!ok) failures += 1;
  console.log(`  ${ok ? '✓' : '✗'} ${line}`);
};

const { world } = quietly(() => buildHeadlessPark());
const { physics } = world;
physics.flush();
physics.stepWorld();
const { CASTLE_ROOF } = await import('../src/world/building/floors.ts');
const { BURROW_RADIUS, roofBurrows, roofTufts, tuftGeometry } = await import('../src/world/building/roofMeadow.ts');
const { GrassSprings } = await import('../src/world/building/grassSprings.ts');
type RoofGrassMesh = import('../src/world/building/roofGrass.ts').RoofGrass;

const deck = CASTLE_ROOF.index;
const roof = world.building.interiorRoot;
roof.updateWorldMatrix(true, true);
const earth = roof.getObjectByName(`castle-roof-earth-${deck}`) as Mesh | undefined;
const grass = roof.getObjectByName(`castle-roof-grass-${deck}`) as RoofGrassMesh | undefined;
if (!earth?.isMesh || !(grass instanceof InstancedMesh)) throw new Error('check:roof-grass: the furnished roof has no earth or no grass');

// ---------------------------------------------------------------- 1. the earth
{
  const at = earth.geometry.attributes['position']!;
  const index = [...earth.geometry.index!.array];
  if (MUTATE === 'short' || MUTATE === 'wide') {
    // Every corner moved in or out along the edge's own side.
    const by = MUTATE === 'short' ? -0.3 : 0.5;
    const flat = Array.from({ length: at.count }, (_, i) => new Vector2(at.getX(i), at.getZ(i)));
    const turn = Math.sign(flat.reduce((sum, p, i) => sum + p.cross(flat[(i + 1) % flat.length]!), 0));
    flat.forEach((p, i) => {
      const way = flat[(i + 1) % flat.length]!.clone().sub(flat[(i + flat.length - 1) % flat.length]!).normalize();
      at.setXYZ(i, p.x + way.y * by * turn, at.getY(i), p.y - way.x * by * turn);
    });
  }
  if (MUTATE === 'islands') index.splice(Math.floor(index.length / 6) * 3, 30);

  const triangles = index.length / 3;
  const parent = new Map<number, number>();
  const rootOf = (v: number): number => (parent.get(v) === v ? v : rootOf(parent.get(v)!));
  for (const v of index) parent.set(v, v);
  const edges = new Map<string, number>();
  let area = 0;
  let down = 0;
  let high = -Infinity;
  const corner = (i: number): Vector3 => new Vector3().fromBufferAttribute(at, i);
  for (let t = 0; t < triangles; t += 1) {
    const [a, b, c] = [index[t * 3]!, index[t * 3 + 1]!, index[t * 3 + 2]!];
    const up = corner(b).sub(corner(a)).cross(corner(c).sub(corner(a)));
    if (up.y <= 0) down += 1;
    area += up.length() / 2;
    parent.set(rootOf(a), rootOf(b));
    parent.set(rootOf(b), rootOf(c));
    for (const [p, q] of [[a, b], [b, c], [c, a]] as const) {
      const key = p < q ? `${p},${q}` : `${q},${p}`;
      edges.set(key, (edges.get(key) ?? 0) + 1);
    }
  }
  for (const v of parent.keys()) high = Math.max(high, at.getY(v));
  const pieces = new Set([...parent.keys()].map(rootOf)).size;
  const round = new Map<number, number[]>();
  for (const [key, times] of edges) {
    if (times !== 1) continue;
    const [p, q] = key.split(',').map(Number) as [number, number];
    round.set(p, [...(round.get(p) ?? []), q]);
    round.set(q, [...(round.get(q) ?? []), p]);
  }
  const crowded = [...edges.values()].filter((times) => times > 2).length;
  // Every edge there is, walked once round: more than one is a hole or an island.
  let loops = 0;
  const outline: Vector2[] = [];
  const unwalked = new Set(round.keys());
  for (const start of round.keys()) {
    if (!unwalked.has(start)) continue;
    loops += 1;
    let from = -1;
    for (let v = start; unwalked.delete(v); ) {
      if (loops === 1) outline.push(new Vector2(at.getX(v), at.getZ(v)));
      const next = round.get(v)!.find((w) => w !== from && unwalked.has(w));
      from = v;
      if (next === undefined) break;
      v = next;
    }
  }
  const drawnRound = Math.abs(outline.reduce((sum, p, i) => sum + p.cross(outline[(i + 1) % outline.length]!), 0) / 2);
  say(pieces === 1 && loops === 1 && crowded === 0, `the earth is ${pieces} piece(s) with ${loops} edge(s) round it, must be one of each: ${triangles} triangles, ${area.toFixed(1)} m²`);
  say(down === 0 && Math.abs(area - drawnRound) < 0.01, `it lies flat and nowhere over itself: ${down} triangles face down, ${area.toFixed(2)} m² of them inside an edge round ${drawnRound.toFixed(2)} m²`);
  say(high > 0.005 && high < BUILDING_STEP_UP / 10, `it is ${(high * 1000).toFixed(0)} mm over the paving: clear of it, and nothing to trip on`);

  const inside = (x: number, z: number): boolean => {
    let odd = false;
    outline.forEach((p, i) => {
      const q = outline[(i + 1) % outline.length]!;
      // flat-ok: a Vector2 of the roof plan: its y is z
      if (p.y > z !== q.y > z && x < ((q.x - p.x) * (z - p.y)) / (q.y - p.y) + p.x) odd = !odd;
    });
    return odd;
  };
  const toEdge = (x: number, z: number): number =>
    outline.reduce((best, p, i) => {
      const q = outline[(i + 1) % outline.length]!;
      // flat-ok: a Vector2 of the roof plan: its y is z
      const [dx, dz] = [q.x - p.x, q.y - p.y];
      const t = Math.max(0, Math.min(1, ((x - p.x) * dx + (z - p.y) * dz) / (dx * dx + dz * dz)));
      return Math.min(best, Math.hypot(x - p.x - dx * t, z - p.y - dz * t));
    }, Infinity);
  const place = new Matrix4();
  let nearest = Infinity;
  let bare = 0;
  for (let i = 0; i < grass.count; i += 1) {
    grass.getMatrixAt(i, place);
    const [x, z] = [place.elements[12]!, place.elements[14]!];
    if (!inside(x, z)) bare += 1;
    else nearest = Math.min(nearest, toEdge(x, z));
  }
  say(bare === 0 && nearest > 0.3, `${grass.count} tufts, ${bare} off the earth, the nearest to its edge ${nearest.toFixed(2)} m in (at least 0.3)`);
  const holes = roofBurrows(deck);
  const out = holes.filter((b) => !inside(b.x, b.z) || toEdge(b.x, b.z) < BURROW_RADIUS + 0.1).length;
  say(holes.length > 0 && out === 0, `${holes.length} burrows, ${out} with their mound over the edge`);

  // Anything solid standing on the earth: asked all over it, just over the floor.
  const origin = new Vector3().setFromMatrixPosition(earth.matrixWorld);
  const met = new Map<string, number>();
  let asked = 0;
  const probe = new physics.R.Cylinder(0.05, 0.06);
  const xs = outline.map((p) => p.x);
  const zs = outline.map((p) => p.y);
  const ask = (x: number, z: number): void => {
    asked += 1;
    physics.world.intersectionsWithShape({ x: origin.x + x, y: origin.y + 0.2, z: origin.z + z }, { x: 0, y: 0, z: 0, w: 1 }, probe, (c) => {
      const what = physics.infoOf(c)?.what ?? 'something';
      if (!c.isSensor()) met.set(what, (met.get(what) ?? 0) + 1);
      return true;
    });
  };
  for (let x = Math.min(...xs); x <= Math.max(...xs); x += 0.12) {
    for (let z = Math.min(...zs); z <= Math.max(...zs); z += 0.12) if (inside(x, z)) ask(x, z);
  }
  for (const p of outline) ask(p.x, p.y);
  say(asked > 5000 && met.size === 0, `${asked} places on the earth asked for anything solid${met.size ? `: met ${[...met].map(([what, n]) => `${what} ${n} times`).join(', ')}` : ', none has any'}`);
}

// ---------------------------------------------------------------- 2. the grass
const tall = (() => {
  const tuft = tuftGeometry();
  tuft.computeBoundingBox();
  // flat-ok: one tuft's own geometry, before anything places it
  return tuft.boundingBox!.max.y;
})();
const tufts = roofTufts(deck);
const field = (): InstanceType<typeof GrassSprings> => {
  const made = new GrassSprings(tufts, tall);
  if (MUTATE === 'stiff') made.body = () => undefined;
  if (MUTATE === 'limp') {
    const live = made.update.bind(made);
    made.update = (dt) => {
      const was = made.lean.slice();
      live(dt);
      was.forEach((v, i) => (made.lean[i] = Math.abs(made.lean[i]!) < Math.abs(v) ? v : made.lean[i]!));
    };
  }
  if (MUTATE === 'restless') Object.defineProperty(made, 'sleep', { value: () => undefined });
  return made;
};
const leanOf = (f: InstanceType<typeof GrassSprings>, i: number): number => Math.hypot(f.lean[i * 2]!, f.lean[i * 2 + 1]!);
/** The middle of the lawn's thickest part, and a walk through it. */
const middle = { x: -2.75, z: -10 };
const her = {};

{
  // She rustles as she goes, and standing still she does not.
  const quiet = field();
  let rustles = 0;
  let walked = 0;
  quiet.onRustle = () => (rustles += 1);
  for (let i = 0; i < 60; i += 1) {
    quiet.body(her, middle.x - 3 + Math.min(i, 30) * 0.1, middle.z, 0, 2.1, PLAYER_RADIUS);
    quiet.update(1 / 60);
    if (i === 32) walked = rustles;
  }
  say(walked >= 2 && walked <= 4 && rustles === walked, `3 m through it is ${walked} rustles, and standing in it ${rustles - walked}`);

  // A walk through, at her own pace, at 60 and at 120 frames a second.
  const walk = (fps: number): { f: InstanceType<typeof GrassSprings>; at: Float32Array } => {
    const f = field();
    for (let i = 0; i <= 0.7 * fps; i += 1) {
      f.body(her, middle.x - 3 + (i / fps) * 6, middle.z, 0, 2.1, PLAYER_RADIUS);
      f.update(1 / fps);
    }
    return { f, at: f.lean.slice() };
  };
  const { f, at } = walk(60);
  const x = middle.x - 3 + 0.7 * 6;
  let among = 0;
  let towards = 0;
  let least = Infinity;
  tufts.forEach((t, i) => {
    const [dx, dz] = [t.x - x, t.z - middle.z];
    const away = Math.hypot(dx, dz);
    // Before her and beside her: behind her it is still coming up.
    if (dx < 0) return;
    if (away < PLAYER_RADIUS) {
      among += 1;
      least = Math.min(least, leanOf(f, i));
      if (at[i * 2]! * dx + at[i * 2 + 1]! * dz < 0 && leanOf(f, i) < 1.2) towards += 1;
    }
  });
  say(among >= 2 && towards === 0 && least > 0.2, `walking: ${among} tufts inside her width lean ${least.toFixed(2)} rad or more, ${towards} of them into her`);
  const other = walk(120).at;
  const apart = at.reduce((most, v, i) => Math.max(most, Math.abs(v - other[i]!)), 0);
  say(apart < 0.12, `at 60 and at 120 frames a second no tuft differs by more than ${apart.toFixed(3)} rad`);

  // She has gone: it comes to rest upright, and sleeps.
  let seconds = 0;
  for (; seconds < 12 && f.awake > 0; seconds += 1 / 60) {
    f.update(1 / 60);
  }
  const left = f.lean.reduce((worst, v) => Math.max(worst, Math.abs(v)), 0);
  say(f.awake === 0 && left < 0.03, `at rest after ${seconds.toFixed(1)} s: ${f.awake} tufts awake, the most any still leans ${left.toFixed(3)} rad`);
  const before = f.work;
  for (let i = 0; i < 600; i += 1) f.update(1 / 60);
  say(f.work === before, `asleep, ten seconds more work out ${f.work - before} tufts`);
}

{
  // Standing still in it: held down, and asleep.
  const f = field();
  for (let i = 0; i < 300; i += 1) {
    f.body(her, middle.x, middle.z, 0, 2.1, PLAYER_RADIUS);
    f.update(1 / 60);
  }
  const under = tufts.map((t, i) => ({ i, away: Math.hypot(t.x - middle.x, t.z - middle.z) })).filter((t) => t.away < PLAYER_RADIUS);
  const least = Math.min(...under.map(({ i }) => leanOf(f, i)));
  say(under.length > 0 && least > 0.25 && f.awake === 0, `standing still: ${under.length} tufts held down (${least.toFixed(2)} rad or more), ${f.awake} awake`);
  const through = under.filter(({ i }) => f.lean[i * 2]! * (tufts[i]!.x - middle.x) + f.lean[i * 2 + 1]! * (tufts[i]!.z - middle.z) < 0 && leanOf(f, i) < 1.3).length;
  say(through === 0, `${through} of them stand through her: each leans away from her or lies flat under her`);
  const along = tufts.filter((t, i) => Math.hypot(t.x - middle.x, t.z - middle.z) > PLAYER_RADIUS + 0.35 && leanOf(f, i) > 0.04).length;
  say(along >= 3, `${along} more that she does not touch lean because their neighbours do`);
  // Up in the air over it, it is let go: it swings past upright, a little, and stands.
  const most = tufts.reduce((best, _, i) => (leanOf(f, i) > leanOf(f, best) ? i : best), 0);
  const [wx, wz] = [f.lean[most * 2]!, f.lean[most * 2 + 1]!];
  let past = 0;
  for (let i = 0; i < 600; i += 1) {
    f.body(her, middle.x, middle.z, tall + 0.1, tall + 2.2, PLAYER_RADIUS);
    f.update(1 / 60);
    past = Math.min(past, (f.lean[most * 2]! * wx + f.lean[most * 2 + 1]! * wz) / Math.hypot(wx, wz));
  }
  say(past < -0.05 && past > -0.6, `let go, the most bent tuft swings ${(-past).toFixed(2)} rad past upright`);
  say(Math.max(...under.map(({ i }) => leanOf(f, i))) < 0.03, `and lifted ${(tall + 0.1).toFixed(1)} m off the ground, they stand again`);
}

{
  // Quarter-second frames, running: never further than flat, nothing that is not a number.
  const f = field();
  if (MUTATE === 'long') {
    const step = (f as unknown as { step(share: number, steps: number): void }).step.bind(f);
    (f as unknown as { step(share: number, steps: number): void }).step = (share, steps) => {
      step(share, steps);
      f.lean.forEach((v, i) => (f.lean[i] = v * 1.2));
    };
  }
  let worst = 0;
  let bad = 0;
  for (let i = 0; i < 80; i += 1) {
    if (i < 40) f.body(her, middle.x + Math.sin(i) * 3, middle.z + Math.cos(i * 1.7) * 2, 0, 2.1, PLAYER_RADIUS);
    f.update(0.25);
    for (let t = 0; t < tufts.length; t += 1) {
      if (!Number.isFinite(leanOf(f, t))) bad += 1;
      worst = Math.max(worst, leanOf(f, t));
    }
  }
  for (let i = 0; i < 400; i += 1) f.update(1 / 60);
  const left = f.lean.reduce((most, v) => Math.max(most, Math.abs(v)), 0);
  say(bad === 0 && worst <= FLATTEST_LEAN + 1e-3 && left < 0.03, `at 0.25 s a frame the most any leans is ${worst.toFixed(2)} rad (flat is ${FLATTEST_LEAN}), ${bad} broken; afterwards it stands`);
}

{
  // Everybody in at once: her, six pets, four wild ones and three children, running.
  const f = field();
  const all = Array.from({ length: 14 }, (_, k) => ({ k }));
  let most = 0;
  const frames = 1200;
  for (let i = 0; i < frames; i += 1) {
    const s = i / 60;
    for (const one of all) {
      const at = one.k * 2.4 + s * (0.7 + (one.k % 3) * 0.2);
      f.body(one, middle.x + Math.cos(at) * (1 + (one.k % 4) * 1.4), middle.z + Math.sin(at * 1.3) * 2.6, 0, 1.5, 0.35 + (one.k % 3) * 0.13);
    }
    const before = f.work;
    if (MUTATE === 'costly') (f as unknown as { wakeRound(x: number, z: number, reach: number): void }).wakeRound(0, 0, 100);
    f.update(1 / 60);
    most = Math.max(most, f.work - before);
  }
  const mean = f.work / frames;
  // Counted on 28 December 2026 at a little under 0.1 µs each on an M4 Pro.
  say(mean > 100 && most < WORK_A_FRAME, `fourteen bodies in it: ${mean.toFixed(0)} tufts worked out a frame at 60 fps, ${most} at most (under ${WORK_A_FRAME})`);
}

{
  // The game's own: hers and a wild pet's, bodies of the physics engine's, put down in it, and the lean that is sent to the card.
  const origin = new Vector3().setFromMatrixPosition(grass.matrixWorld);
  const hers = new CharacterBody(physics, { radius: PLAYER_RADIUS, height: 2.1 }, 'check:roof-grass');
  hers.place(origin.x + middle.x, origin.y, origin.z + middle.z);
  const pet = { x: middle.x + 3, z: middle.z + 2 };
  const wild = new CrowdBody(physics, { radius: 0.45, height: 1.46 }, 'check:roof-grass wild pet');
  wild.putDown(origin.x + pet.x, origin.y, origin.z + pet.z, 0);
  physics.step(1 / 60);
  const nobody = MUTATE === 'stiff' ? ({ moversIn: () => undefined } as unknown as typeof physics) : physics;
  for (let i = 0; i < 20; i += 1) grass.update(1 / 60, nobody, origin);
  const sent = grass.geometry.attributes[TUFT_LEAN]!;
  for (const [who, at, wide] of [['her own body', middle, PLAYER_RADIUS], ["a wild pet's", pet, 0.45]] as const) {
    const near = tufts.map((t, i) => ({ i, away: Math.hypot(t.x - at.x, t.z - at.z) })).filter((t) => t.away < wide);
    const least = Math.min(...near.map(({ i }) => Math.hypot(sent.getX(i), sent.getY(i))));
    say(near.length > 0 && least > 0.2 && sent.version > 0, `${who}, put down in it: the ${near.length} tufts it stands in lean ${least.toFixed(2)} rad or more`);
  }
  const was = grass.springs.work;
  grass.update(MUTATE === 'unpaused' ? 1 / 60 : 0, physics, origin);
  say(grass.springs.work === was, 'paused, nothing is worked out');
  hers.dispose();
  wild.dispose();
}

if (failures > 0) {
  console.error(`check:roof-grass: ${failures} failure(s)`);
  process.exit(1);
}
console.log('check:roof-grass OK');
