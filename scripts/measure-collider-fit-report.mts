/**
 * **Ranks `measure-collider-fit.mts`'s documents worst-first, by kind** —
 * issue #832's list. Give it the JSON files, one per seed:
 *
 * node --no-warnings scripts/measure-collider-fit-report.mts out/seed-*.json
 *
 * Four tables, each worst-first, each a different way a collider can fail to
 * be where its mesh is drawn:
 *
 * 1. **Walk surfaces**: a platform's height against the drawn top under it —
 *    `lean` the angle between them, `worst` the height error over it.
 * 2. **Side drift**: the engine asks every side question at her feet against
 *    a footprint that is the same at every height, so a drawn side that leans
 *    in the world (`worldLean`) is matched at one height only. `drift` is how
 *    far that lean carries the drawn section across the band her feet use
 *    beside it — ankle to a jump's apex, or to its top if lower — which no
 *    such footprint can follow; `spread` is the same thing measured
 *    directly, the median over its perimeter. `her°` is the lean against her
 *    own up: ≈ 0 when it leans with her, ≈ the tilt when drawn plumb. Each
 *    solid is classed by its fit: **with the planet** (world lean within
 *    {@link WITH_PLANET}° and a fifth of the tilt, her lean under
 *    {@link WITH_PLANET}°), **plumb** (world lean under {@link LEAN_FLOOR}°
 *    where the tilt is at least {@link TILT_FLOOR}°), or **other** — a shape
 *    the fit reads as a lean (a curved rim, a battered coping), listed by
 *    count only.
 * 3. **Top lean**: a collider's top against its drawn top, where the drawn top
 *    is level in world `y` while the engine's top is level about the planet
 *    (`|lean − tilt|` within {@link PLUMB_TOP}): a top drawn plumb.
 * 4. **Placement**: the drawn cross-section's displacement from the footprint
 *    at her ankle, metres — where it was registered, not how it leans.
 *
 * Kinds whose side measures are read off a mesh shared with several other
 * kinds (a station drawn as one merged mesh) are marked `merged`: their
 * placement and size read the neighbours too, and are not to be trusted
 * without a look. Lean, read off face normals, survives that.
 */
import { readFileSync } from 'node:fs';
import { APEX, TILT_FLOOR, kindOf, sideClass, sideDrift, surfaceLabel, type FitDocument, type FitSolid } from './lib/colliderFit.mts';

/** A drawn top this close to world-level, where the planet tilts, is drawn plumb. */
const PLUMB_TOP = 1.5;
const MERGED_KINDS = 3;

type Solid = FitSolid;
type Doc = FitDocument;

const docs: Doc[] = process.argv.slice(2).map((path) => JSON.parse(readFileSync(path, 'utf8')) as Doc);
if (!docs.length) throw new Error('give it the per-seed JSON documents');
const seeds = docs.map((doc) => doc.seed).sort((a, b) => a - b);
const at = (seed: number, x: number, z: number): string => `seed ${seed} (${x.toFixed(1)}, ${z.toFixed(1)})`;
const pad = (text: string, width: number): string => (text.length >= width ? text.slice(0, width) : text + ' '.repeat(width - text.length));
const num = (value: number, digits = 2): string => (value >= 0 ? ' ' : '') + value.toFixed(digits);

console.log(`measure-collider-fit: ${docs.length} park(s), seeds ${seeds.join(', ')}${docs.some((d) => d.mutate) ? ` — MUTATED: ${[...new Set(docs.map((d) => d.mutate))].join(', ')}` : ''}`);

// Which side meshes stand for many kinds: a merged mesh.
const kindsByMesh = new Map<string, Set<string>>();
for (const doc of docs) for (const solid of doc.solids) for (const mesh of solid.side?.meshes ?? []) {
  const kinds = kindsByMesh.get(mesh) ?? new Set<string>();
  kinds.add(kindOf(solid));
  kindsByMesh.set(mesh, kinds);
}
const merged = (solid: Solid): boolean => (solid.side?.meshes ?? []).some((mesh) => (kindsByMesh.get(mesh)?.size ?? 0) >= MERGED_KINDS);

// --- 1. walk surfaces ------------------------------------------------------------
{
  interface Row { label: string; count: number; worst: number; lean: number; tilt: number; where: string; maxLean: number; beyond: number; n: number }
  const rows = new Map<string, Row>();
  for (const doc of docs) for (const surface of doc.surfaces) {
    const label = surfaceLabel(surface);
    const row = rows.get(label) ?? { label, count: 0, worst: 0, lean: 0, tilt: 0, where: '', maxLean: 0, beyond: 0, n: 0 };
    row.count += 1;
    if (surface.top.anchored) {
      row.n += surface.top.n;
      row.beyond += surface.top.beyond;
      row.maxLean = Math.max(row.maxLean, surface.top.lean);
      if (Math.abs(surface.top.worst) > Math.abs(row.worst)) {
        row.worst = surface.top.worst;
        row.lean = surface.top.lean;
        row.tilt = surface.tilt;
        row.where = at(doc.seed, surface.top.worstAt[0], surface.top.worstAt[1]);
      }
    }
    rows.set(label, row);
  }
  console.log('\n1. WALK SURFACES — the height she is given against the drawn top under her (worst = drawn − given; lean = angle between them):');
  console.log(`   ${pad('surface', 28)} ${pad('count', 6)} ${pad('worst m', 8)} ${pad('lean°', 6)} ${pad('tilt°', 6)} ${pad('max lean°', 9)} where`);
  for (const row of [...rows.values()].sort((a, b) => Math.abs(b.worst) - Math.abs(a.worst))) {
    console.log(`   ${pad(row.label, 28)} ${pad(String(row.count), 6)} ${pad(num(row.worst), 8)} ${pad(row.lean.toFixed(1), 6)} ${pad(row.tilt.toFixed(1), 6)} ${pad(row.maxLean.toFixed(1), 9)} ${row.where}`);
  }
}

// --- per-kind gathering for solids ------------------------------------------------
interface KindRow {
  kind: string;
  count: number;
  outdoor: number;
  // side drift
  withPlanet: number;
  plumb: number;
  other: number;
  leaned: number;
  drift: number;
  driftWorld: number;
  driftTilt: number;
  driftHer: number | null;
  driftSpread: number;
  driftWhere: string;
  spreads: number[];
  // top lean (drawn plumb)
  plumbTops: number;
  plumbTopWorst: number;
  plumbTopLean: number;
  plumbTopWhere: string;
  // placement
  shifts: number[];
  shiftWorst: number;
  shiftToPlanet: number | null;
  shiftWhere: string;
  shiftMerged: boolean;
  // tops off their drawn top
  unanchored: number;
  soft: boolean;
  moving: boolean;
}
const kinds = new Map<string, KindRow>();
for (const doc of docs) for (const solid of doc.solids) {
  const kind = kindOf(solid);
  const row: KindRow = kinds.get(kind) ?? {
    kind, count: 0, outdoor: 0, withPlanet: 0, plumb: 0, other: 0, leaned: 0, drift: 0, driftWorld: 0, driftTilt: 0, driftHer: null, driftSpread: 0, driftWhere: '', spreads: [],
    plumbTops: 0, plumbTopWorst: 0, plumbTopLean: 0, plumbTopWhere: '', shifts: [], shiftWorst: 0, shiftToPlanet: null, shiftWhere: '', shiftMerged: false,
    unanchored: 0, soft: solid.soft, moving: solid.moving,
  };
  kinds.set(kind, row);
  row.count += 1;
  if (solid.space !== 'garden') continue;
  row.outdoor += 1;
  const side = solid.side;
  if (side && side.probes > side.miss) row.spreads.push(side.spread);
  const cls = sideClass(solid);
  if (side && cls !== null && side.worldLean !== null) {
    if (cls === 'with planet') row.withPlanet += 1;
    else if (cls === 'plumb' && solid.tilt >= TILT_FLOOR) row.plumb += 1;
    else if (cls === 'other') row.other += 1;
    const drift = sideDrift(solid);
    if (drift > 0 && (cls === 'with planet' || solid.sheared)) row.leaned += 1;
    if (drift > row.drift) {
      row.drift = drift;
      row.driftWorld = side.worldLean;
      row.driftTilt = solid.tilt;
      row.driftHer = side.lean;
      row.driftSpread = side.spread;
      row.driftWhere = at(doc.seed, solid.x, solid.z);
    }
  }
  if (side?.shift !== null && side?.shift !== undefined) {
    row.shifts.push(side.shift);
    if (side.shift > row.shiftWorst) {
      row.shiftWorst = side.shift;
      row.shiftToPlanet = side.shiftToPlanet;
      row.shiftWhere = at(doc.seed, solid.x, solid.z);
      row.shiftMerged = merged(solid);
    }
  }
  const top = solid.top;
  if (top && !top.anchored) row.unanchored += 1;
  if (top?.anchored && solid.tilt >= TILT_FLOOR && Math.abs(top.lean - solid.tilt) <= PLUMB_TOP) {
    row.plumbTops += 1;
    if (Math.abs(top.worst) > Math.abs(row.plumbTopWorst)) {
      row.plumbTopWorst = top.worst;
      row.plumbTopLean = top.lean;
      row.plumbTopWhere = at(doc.seed, top.worstAt[0], top.worstAt[1]);
    }
  }
}
const median = (values: number[]): number => (values.length ? [...values].sort((a, b) => a - b)[Math.floor(values.length / 2)]! : 0);
const flags = (row: KindRow): string => `${row.soft ? ' soft-topped' : ''}${row.moving ? ' moving' : ''}`;

// --- 2. side drift ------------------------------------------------------------------
console.log(`\n2. SIDE DRIFT — drawn sides that lean with the planet, against a footprint the same at every height (drift m over her feet's band, ankle to ${APEX} m):`);
console.log(`   ${pad('kind', 30)} ${pad('with/plumb/other/out', 21)} ${pad('drift m', 8)} ${pad('world°', 7)} ${pad('tilt°', 6)} ${pad('spread m', 9)} ${pad('her°', 5)} ${pad('med spread', 10)} where`);
const counts = (r: KindRow): string => `${r.withPlanet}/${r.plumb}/${r.other}/${r.outdoor}`;
for (const row of [...kinds.values()].filter((r) => r.leaned > 0).sort((a, b) => b.drift - a.drift)) {
  console.log(`   ${pad(row.kind, 30)} ${pad(counts(row), 21)} ${pad(row.drift.toFixed(2), 8)} ${pad(row.driftWorld.toFixed(1), 7)} ${pad(row.driftTilt.toFixed(1), 6)} ${pad(row.driftSpread.toFixed(2), 9)} ${pad(row.driftHer === null ? '-' : row.driftHer.toFixed(1), 5)} ${pad(median(row.spreads).toFixed(2), 10)} ${row.driftWhere}${flags(row)}`);
}
const plumbKinds = [...kinds.values()].filter((r) => r.plumb > 0 && r.plumb >= r.withPlanet).sort((a, b) => b.plumb - a.plumb);
console.log(`   drawn plumb where the planet tilts (her lean ≈ the tilt; the footprint is right at every height her feet are): ${plumbKinds.map((r) => `${r.kind} ${r.plumb}`).join(', ') || 'none'}`);
const otherKinds = [...kinds.values()].filter((r) => r.other > 0 && r.other > r.withPlanet).sort((a, b) => b.other - a.other);
console.log(`   other (a shape the fit reads as a lean, not measured for drift): ${otherKinds.map((r) => `${r.kind} ${r.other}`).join(', ') || 'none'}`);

// --- 3. top lean --------------------------------------------------------------------
console.log(`\n3. TOP LEAN — collider tops whose drawn top is level in world y (|lean − tilt| ≤ ${PLUMB_TOP}°, tilt ≥ ${TILT_FLOOR}°): worst = drawn − collider top, m:`);
console.log(`   ${pad('kind', 30)} ${pad('count', 6)} ${pad('worst m', 8)} ${pad('lean°', 6)} where`);
for (const row of [...kinds.values()].filter((r) => r.plumbTops > 0).sort((a, b) => Math.abs(b.plumbTopWorst) - Math.abs(a.plumbTopWorst))) {
  console.log(`   ${pad(row.kind, 30)} ${pad(String(row.plumbTops), 6)} ${pad(num(row.plumbTopWorst), 8)} ${pad(row.plumbTopLean.toFixed(1), 6)} ${row.plumbTopWhere}${flags(row)}`);
}

// --- 4. placement -------------------------------------------------------------------
console.log('\n4. PLACEMENT — the drawn cross-section\'s displacement from the footprint at her ankle (toPlanet +1: drawn outward of the collider):');
console.log(`   ${pad('kind', 30)} ${pad('n', 5)} ${pad('worst m', 8)} ${pad('median m', 9)} ${pad('toPlanet', 8)} where`);
for (const row of [...kinds.values()].filter((r) => r.shifts.length > 0).sort((a, b) => b.shiftWorst - a.shiftWorst).slice(0, 60)) {
  console.log(`   ${pad(row.kind, 30)} ${pad(String(row.shifts.length), 5)} ${pad(row.shiftWorst.toFixed(2), 8)} ${pad(median(row.shifts).toFixed(2), 9)} ${pad(row.shiftToPlanet === null ? '-' : num(row.shiftToPlanet), 8)} ${row.shiftWhere}${row.shiftMerged ? ' merged' : ''}${flags(row)}`);
}

// --- coverage -----------------------------------------------------------------------
{
  let solids = 0;
  let outdoor = 0;
  let withSide = 0;
  let withLean = 0;
  let withTop = 0;
  let unanchored = 0;
  for (const doc of docs) for (const solid of doc.solids) {
    solids += 1;
    if (solid.space === 'garden') outdoor += 1;
    if (solid.side && solid.side.probes > solid.side.miss) withSide += 1;
    if (solid.side?.lean !== null && solid.side?.lean !== undefined) withLean += 1;
    if (solid.top?.anchored) withTop += 1;
    if (solid.top && !solid.top.anchored) unanchored += 1;
  }
  process.stderr.write(
    `coverage: ${solids} solids (${outdoor} outdoors); sides measured on ${withSide}, a lean fitted on ${withLean}; ` +
      `tops anchored to a drawn top on ${withTop}, and ${unanchored} tops with no drawn top within 0.3 m near their middle (not measured for lean)\n`,
  );
}
