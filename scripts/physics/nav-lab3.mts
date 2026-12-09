/**
 * **Lab (#891, route map): the physics-read lattice, timed on a real park.**
 *
 * Seed `LGP_SEED` (default canonical). Prints the first read of the physics
 * world's shapes (`RouteShapes`), her lattice's whole lay (first, and best of
 * three with the shapes already read), and a census of what it laid.
 * Compare with `nav-lab2.mts` run on a commit before the route map moved
 * (47-50 ms for today's lay on seed 5, quiet machine).
 */
import '../headless-canvas.mjs';
import { buildHeadlessPark, quietly } from '../park-harness.mts';
import { playerNavGrid } from '../../src/world/playerLattice.ts';
import { RouteShapes } from '../../src/physics/shapes.ts';
import { GARDEN_PLAY_BOUNDARY } from '../../src/world/boundary.ts';

const park = quietly(() => buildHeadlessPark());
const { world } = park;
world.npcs.dispose();
const physics = world.physics;
physics.flush();

// The park's shapes were read while the world was built (the crowd's grid):
// a fresh reader times that first read again, best of three.
let t = performance.now();
const reads: number[] = [];
for (let round = 0; round < 3; round += 1) {
  const fresh = new (RouteShapes as unknown as new (p: typeof physics) => RouteShapes)(physics);
  t = performance.now();
  fresh.sync();
  reads.push(performance.now() - t);
}
const shapes = RouteShapes.of(physics);
console.log(`shapes: first read ${reads.map((r) => r.toFixed(0)).join(', ')} ms — ${shapes.pieceCount} pieces, ${shapes.floorCount} floors`);

const rounds: number[] = [];
let grid = playerNavGrid(world);
for (let round = 0; round < 4; round += 1) {
  grid = playerNavGrid(world);
  t = performance.now();
  grid.layNow(GARDEN_PLAY_BOUNDARY);
  rounds.push(performance.now() - t);
}
console.log(`lay: rounds ${rounds.map((r) => r.toFixed(0)).join(', ')} ms; best of the last three ${Math.min(...rounds.slice(1)).toFixed(0)} ms`);

let cells = 0;
let blocked = 0;
const levels = new Map<number, number>();
grid.forEachCellCentre((x, z, isBlocked) => {
  cells += 1;
  if (isBlocked) {
    blocked += 1;
    return;
  }
  const n = grid.levelsAt(x, z).length;
  levels.set(n, (levels.get(n) ?? 0) + 1);
});
console.log(`cells ${cells}, blocked ${blocked}; levels per free cell: ${[...levels.entries()].sort((a, b) => a[0] - b[0]).map(([n, c]) => `${n}:${c}`).join(' ')}`);

// ------------------------------------------------- where a lay's time goes
{
  const { forEachPavedDisc } = await import('../../src/world/paving.ts');
  const phases = new Map<string, number>();
  for (let round = 0; round < 3; round += 1) {
    const g = playerNavGrid(world) as unknown as Record<string, any>;
    const b = GARDEN_PLAY_BOUNDARY;
    let at = performance.now();
    const mark = (name: string): void => {
      const now = performance.now();
      phases.set(name, Math.min(phases.get(name) ?? Infinity, now - at));
      at = now;
    };
    g.frameLattice(b);
    const last = g.cells - 1;
    mark('frame');
    g.stampBoundary(b, 0, last, 0, last, g.blocked);
    mark('boundary');
    const lay = g.beginLay(shapes, 0, last, 0, last, g.blocked);
    mark(`begin (${lay.floors.length} floors, ${lay.pieces.length} pieces)`);
    for (const f of lay.floors) g.layFloor(lay, shapes, f);
    mark('floors');
    const total = lay.width * lay.depth;
    for (let i = 0; i < total; i += 1) g.mergeLevels(lay, i);
    lay.start[total] = lay.count;
    mark('levels');
    lay.lift = new Float32Array(lay.count);
    for (let i = 0; i < total; i += 1) g.liftLevels(lay, i);
    mark('lift');
    for (const p of lay.pieces) g.layPiece(lay, shapes, p);
    mark('pieces');
    forEachPavedDisc((x: number, z: number, r: number) => g.stampCircle(x, z, r, g.paved));
    mark('paving');
    g.takeNodes(lay);
    mark('nodes');
    g.finishBuild(b);
    mark('finish');
  }
  console.log(`phases (best of 3): ${[...phases.entries()].map(([k, v]) => `${k} ${v.toFixed(1)}`).join(', ')}`);
}
{
  const g = playerNavGrid(world) as unknown as Record<string, any>;
  const b = GARDEN_PLAY_BOUNDARY;
  g.frameLattice(b);
  const last = g.cells - 1;
  g.stampBoundary(b, 0, last, 0, last, g.blocked);
  const lay = g.beginLay(shapes, 0, last, 0, last, g.blocked);
  for (const f of lay.floors) g.layFloor(lay, shapes, f);
  const total = lay.width * lay.depth;
  for (let i = 0; i < total; i += 1) g.mergeLevels(lay, i);
  lay.start[total] = lay.count;
  lay.lift = new Float32Array(lay.count);
  for (let i = 0; i < total; i += 1) g.liftLevels(lay, i);
  const kinds = shapes.kind.data;
  const byKind = new Map<number, { n: number; ms: number; upright: number }>();
  for (const p of lay.pieces) {
    const k = kinds[p] ?? 0;
    const e = byKind.get(k) ?? { n: 0, ms: 0, upright: 0 };
    const t0 = performance.now();
    g.layPiece(lay, shapes, p);
    e.ms += performance.now() - t0;
    e.n += 1;
    e.upright += shapes.upright.data[p] ?? 0;
    byKind.set(k, e);
  }
  console.log(`pieces by kind (0 solid, 1 sheet, 2 closure): ${[...byKind.entries()].map(([k, e]) => `${k}: ${e.n} (${e.upright} upright) ${e.ms.toFixed(1)} ms`).join('; ')}`);
  // Which colliders own the sheets in the garden?
  const owners = new Map<string, number>();
  const blocks = (shapes as unknown as { blocks: Map<number, { pieceFrom: number; pieceTo: number }> }).blocks;
  const rawWorld = (physics as unknown as { world: { getCollider: (h: number) => any } }).world;
  const inLay = new Set(lay.pieces);
  for (const [handle, block] of blocks) {
    let n = 0;
    for (let p = block.pieceFrom; p < block.pieceTo; p += 1) if (inLay.has(p) && kinds[p] === 1) n += 1;
    if (n === 0) continue;
    const what = physics.infoOf(rawWorld.getCollider(handle))?.what ?? '?';
    owners.set(what, (owners.get(what) ?? 0) + n);
  }
  console.log(`sheets by owner: ${[...owners.entries()].sort((a, b) => b[1] - a[1]).slice(0, 12).map(([k, n]) => `${k} ${n}`).join(', ')}`);
}
{
  let calls = 0;
  const original = shapes.bandOutline.bind(shapes);
  (shapes as unknown as { bandOutline: (p: number, l: number, h: number) => number }).bandOutline = (p, l, h) => {
    calls += 1;
    return original(p, l, h);
  };
  const grid = playerNavGrid(world);
  const t0 = performance.now();
  grid.layNow(GARDEN_PLAY_BOUNDARY);
  console.log(`cuts made in one lay: ${calls} (${(performance.now() - t0).toFixed(0)} ms with the counter)`);
  (shapes as unknown as { bandOutline: unknown }).bandOutline = original;
}
{
  const g = playerNavGrid(world) as unknown as Record<string, any>;
  g.frameLattice(GARDEN_PLAY_BOUNDARY);
  const last = g.cells - 1;
  const lay = g.beginLay(shapes, 0, last, 0, last, g.blocked);
  const sizes: number[] = [];
  const verts: number[] = [];
  for (const p of lay.pieces) {
    if (shapes.kind.data[p] !== 0) continue;
    sizes.push(shapes.hullCount.data[p] ?? 0);
    verts.push(shapes.vertCount.data[p] ?? 0);
  }
  sizes.sort((a, b) => a - b);
  verts.sort((a, b) => a - b);
  const q = (a: number[], f: number): number => a[Math.floor(f * (a.length - 1))] ?? 0;
  console.log(`solid outlines: points p50 ${q(sizes, 0.5)} p90 ${q(sizes, 0.9)} max ${q(sizes, 1)}; vertices p50 ${q(verts, 0.5)} p90 ${q(verts, 0.9)} max ${q(verts, 1)}; sum of vertices ${verts.reduce((a, b) => a + b, 0)}`);
}
