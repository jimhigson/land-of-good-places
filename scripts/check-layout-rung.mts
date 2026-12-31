/**
 * **`check:layout-rung` — the layout's doormat rung, proved red on purpose.**
 *
 * ```
 * pnpm run check:layout-rung
 * ```
 *
 * `parkLayout.ts` asks, after every whole-park draw, whether a child could
 * reach every doormat on the park as it stands (plots and boundary), on the
 * same `NavGrid` the children walk; a refusal redraws the refused entry, then
 * the plots it collided with, then the whole park. A rung nobody has watched
 * fire is indistinguishable from one that cannot, so this check makes it
 * fire two ways, every run:
 *
 * 1. **Geometry.** The real park's placement is probed (control: zero
 *    refusals, on a seed that solves). Then a door is put outside the
 *    boundary — `poi.nospot`, the boundary named. Then four walls ring a
 *    doormat with their faces beyond the router's arrival exemption —
 *    `poi.stranded`, every wall named and nothing else. Then a plot is put
 *    squarely on a doormat *inside* that exemption — and must NOT refuse,
 *    because a footprint is not solid (seed 1's ball pit). Blockers
 *    come from the plot table by geometry, so a plot this names is one the
 *    solver would redraw.
 * 2. **Machinery.** A child process solves the canonical layout with
 *    `LGP_LAYOUT_REFUSE=hotel:40` (refuse the hotel's doormat the first
 *    forty times it is probed; a forced refusal names the nearest plot as a
 *    pretend blocker and says `forced`) and its trace must show all three
 *    rungs — the hotel's own redraws, that blocker's redraws, decision zero
 *    — and still end `solved`. The hook is a `globalThis.process.env` read, which does
 *    not exist in a browser, so this is not a switch a shipped park can reach.
 *
 *    **The child has to force the decision, and importing is not forcing.**
 *    Under backtracking `PARK_LAYOUT` is a `lazyView` over
 *    `planPart('layout')`: importing `parkLayout.ts` decides nothing, so the
 *    child this clause used to spawn — a bare `import()` — solved no layout,
 *    injected no refusal, and scored 0/0/0/0 on a ladder that was working
 *    perfectly. Five clauses had been passing vacuously and then went red
 *    together for a reason that had nothing to do with the ladder. So the
 *    child now *reads* the view, and {@link tracedNothing} below turns "the
 *    trace is empty" into its own named failure rather than letting it be
 *    counted as four zeroes.
 *
 * Reads the geometry it proves against off the layout it built, and prints
 * it, so the transcript in a PR carries the input with the verdict.
 */
import { spawnSync } from 'node:child_process';

import { PARK_LAYOUT, type PlacedEntry } from '../src/world/parkLayout.ts';
import { probeDoormats } from '../procgen/world/parkLayout.ts';
import { PARK_BOUNDARY } from '../src/world/boundary.ts';
import { ARRIVAL_EXEMPT_NEAR } from '../src/world/streetRules.ts';
import { loadPhysics } from '../src/physics/rapier.ts';

// The doormat probe builds a physics world to stand her in; Rapier's wasm loads once, here.
await loadPhysics();

const failures: string[] = [];
const said: string[] = [];

const placed = [...PARK_LAYOUT.entries.values()];

// ------------------------------------------------------------- 1. geometry

// Control first: the park that solved must probe clean, or the mutations
// below prove nothing.
const control = probeDoormats(placed);
said.push(`control: ${placed.length} doormats on seed ${PARK_LAYOUT.seed}, ${control.length} refusal(s)`);
if (control.length > 0) {
  failures.push(
    `control failed: the solved layout probes with ${control.length} refusal(s): ` +
      control.map((r) => `${r.entry} ${r.kind}`).join(', '),
  );
}

const hotel = placed.find((entry) => entry.id === 'hotel');
if (!hotel) throw new Error('check:layout-rung: no hotel in the layout');

/** A synthetic square plot, as the solver would carry it. */
function plot(id: string, x: number, z: number, half: number): PlacedEntry {
  return {
    id,
    x,
    z,
    footprint: { kind: 'rect', halfX: half, halfZ: half },
    boundingRadius: half * Math.SQRT2,
    entranceX: x,
    entranceZ: z + half + 1.4,
    signYaw: 0,
  };
}

// The probe exempts, for each door, every plot within ARRIVAL_EXEMPT_NEAR of
// it — the router's own arrival exemption, and the lesson of seed 1 (a
// footprint is not solid; the castle's door stands inside the walkable ball
// pit by design). So a synthetic plot must stand beyond that reach to be an
// obstacle here at all, and "nowhere to stand" can only come from the
// boundary.

// (a) a door outside the park: nowhere within reach to stand, blocker the boundary.
const outside: PlacedEntry = {
  ...hotel,
  id: 'outsider',
  entranceX: 0,
  entranceZ: PARK_BOUNDARY.extent.maxZ + 20,
};
const squashed = probeDoormats([...placed, outside]).filter((r) => r.entry === 'outsider');
said.push(
  `a door 20 m outside the boundary at (0, ${outside.entranceZ.toFixed(1)}): ` +
    (squashed[0]
      ? `${squashed[0].kind}, blockers=[${squashed[0].blockers.join(',')}], non-plot=[${squashed[0].nonPlotBlockers.join(',')}]`
      : 'NO REFUSAL'),
);
if (!squashed[0]) failures.push('a door outside the boundary produced no refusal');
else {
  if (squashed[0].kind !== 'poi.nospot') failures.push(`expected poi.nospot, got ${squashed[0].kind}`);
  if (!squashed[0].nonPlotBlockers.includes('boundary')) failures.push('the boundary is not named for a door outside it');
}

// (b) four long thin plots ringing the hotel's doormat, their faces 12 m out —
// beyond the arrival exemption, so genuine obstacles — leave standable ground
// inside and no way in: `poi.stranded`, and every wall of the ring named.
const face = ARRIVAL_EXEMPT_NEAR + 5;
const ring: PlacedEntry[] = [
  { ...plot('ring-n', hotel.entranceX, hotel.entranceZ - face - 1, 1), footprint: { kind: 'rect', halfX: face + 2, halfZ: 1 } },
  { ...plot('ring-s', hotel.entranceX, hotel.entranceZ + face + 1, 1), footprint: { kind: 'rect', halfX: face + 2, halfZ: 1 } },
  { ...plot('ring-e', hotel.entranceX + face + 1, hotel.entranceZ, 1), footprint: { kind: 'rect', halfX: 1, halfZ: face + 2 } },
  { ...plot('ring-w', hotel.entranceX - face - 1, hotel.entranceZ, 1), footprint: { kind: 'rect', halfX: 1, halfZ: face + 2 } },
];
const boxed = probeDoormats([...placed, ...ring]).filter((r) => r.entry === 'hotel');
said.push(
  `four walls ringing the hotel doormat with faces ${face} m out: ` +
    (boxed[0] ? `${boxed[0].kind}, blockers=[${boxed[0].blockers.join(',')}]` : 'NO REFUSAL'),
);
if (!boxed[0]) failures.push('a doormat ringed by four walls produced no refusal');
else {
  if (boxed[0].kind !== 'poi.stranded') failures.push(`expected poi.stranded (standable but unreachable), got ${boxed[0].kind}`);
  const named = new Set(boxed[0].blockers);
  for (const wall of ring) {
    if (!named.has(wall.id)) failures.push(`ring wall ${wall.id} is not named as a blocker`);
  }
  // Only the ring bounds the stranded ground — unless a real plot of this
  // layout stands inside the ring itself, which bounds it too and is rightly
  // named (seed 5's accepted park puts the ball pit 12 m from the hotel's
  // doormat once the Library's plot is in the park). Any plot named from
  // outside the ring is still a false blocker and fails.
  const synthetic = new Set(ring.map((wall) => wall.id));
  const reachOf = (entry: PlacedEntry): { halfX: number; halfZ: number } =>
    entry.footprint.kind === 'circle'
      ? { halfX: entry.footprint.radius, halfZ: entry.footprint.radius }
      : { halfX: entry.footprint.halfX, halfZ: entry.footprint.halfZ };
  const insideRing = new Set(
    placed
      .filter((entry) => {
        const { halfX, halfZ } = reachOf(entry);
        return Math.abs(entry.x - hotel.entranceX) - halfX < face && Math.abs(entry.z - hotel.entranceZ) - halfZ < face;
      })
      .map((entry) => entry.id),
  );
  said.push(`  plots of this layout standing inside the ring (and so bounding it too): ${[...insideRing].join(', ') || 'none'}`);
  for (const id of named) {
    if (!synthetic.has(id) && !insideRing.has(id)) failures.push(`'${id}' is named as bounding the ring, but it stands outside it — only the ring and what is inside it do`);
  }
}

// (c) the exemption itself, proved: a plot squarely on the doormat but within
// the arrival reach is NOT an obstacle — the ball pit case — so no refusal.
const onDoormat: PlacedEntry = {
  id: 'pit',
  x: hotel.entranceX,
  z: hotel.entranceZ,
  footprint: { kind: 'circle', radius: 3 },
  boundingRadius: 3,
  entranceX: hotel.entranceX,
  entranceZ: hotel.entranceZ + 4.4,
  signYaw: 0,
};
const exempted = probeDoormats([...placed, onDoormat]).filter((r) => r.entry === 'hotel');
said.push(`a 3 m plot on the hotel doormat (inside the ${ARRIVAL_EXEMPT_NEAR} m arrival exemption): ${exempted.length} refusal(s)`);
if (exempted.length > 0) failures.push('a plot within the arrival exemption refused the door it stands on — seed 1 again');

// ------------------------------------------------------------ 2. machinery

// The trace is on stderr (vitest hides stdout on passing runs; this is a plain
// Node script and reads both). `hotel:40` refuses the hotel's doormat the
// first forty times it is probed: twelve attempts on its own candidates (rung
// 1), then the pretend blocker's twelve (rung 2), then decision zero (rung 3)
// and a fresh draw that is refused a few more times — all three rungs must
// appear and the solve must still end. The geometry half above is what proves
// real blockers are named; this proves the ladder climbs.
//
// **On park seed 12** (30 Dec 2026, the gentle hills): all forty refusals, 14
// rung-1 and 25 rung-2 redraws, decision zero once, four layouts solved, and it
// ends. Seed 17, which it was from 28 Dec (below), ran out of pieces on the
// hills at restart 13. Measured the same day: 9, 14, 16 and 18 to 23 run out; 2
// ends without decision zero; 8 and 12 reach every rung and end, 12 sooner.
//
// **It was park seed 17** (28 Dec 2026): all forty
// refusals, 14 rung-1 and 25 rung-2 redraws, decision zero once,
// two layouts solved. Seed 14, which it was from #946 (below), ran out of pieces
// once the park had grown: its Rail Race kept meeting its own station's landing
// and restart after restart was refused. Measured the same day: 2, 8, 9 and 14
// run out; 12 and 17 reach every rung and end.
//
// **It was park seed 14, not the canonical park** (#946). Forced refusals alter
// the generator, so the child solves from restart 0 and walks every restart
// the train and the cruiser refuse, under the real piece budget. On the
// combined layout (the Spooky House, both stations, the ferris booth and the
// multilevel paths) seed 5 never got there: 24 M pieces spent by restart 11,
// the train searching (`ParkSolveExhausted`, budget 'pieces'; seed 5 ships
// restart 20). Measured the same way, forced, on the combined layout: seed 14
// reaches every rung (40 refusals, 21 rung-1 and 18 rung-2 redraws, decision
// zero once) and ends solved at restart 12 on 14 M pieces; seed 9 did too
// on 18.7 M. Seeds 3, 4 and 15 never reached decision zero (rung 2 absorbed
// the forty, or the hotel dead-ended on draws), and seeds 5 and 7 ran out of
// budget. So this swaps the seed rather than the budget or the forty.
//
// **It need not be a park there is** (eight parks, not sixteen, since 25 Dec
// 2026). It is a number the generator is run on here, solved in Node
// with refusals forced; no park file is read, so nothing needs it to be a park
// a child can be given. No kept seed can take its place, measured that day:
// 0, 1, 6, 10 and 13 take all forty refusals without reaching decision zero,
// and 11 reaches it but its solve does not end (5 and 15: above).
const MACHINERY_SEED = 12;
const child = spawnSync(
  process.execPath,
  [
    '--no-warnings',
    '--import',
    './scripts/ts-extension-resolver-register.mjs',
    '--input-type=module',
    '-e',
    // Reading `.entries` forces the lazy view, which drives the real park
    // solve — the layout's own rungs run inside `layoutRestartSearch`, and
    // decision zero is `parkPlan.ts`'s driver drawing the next restart. A bare
    // `import()` decides nothing (see the note on the machinery half above).
    'await (await import("./src/physics/rapier.ts")).loadPhysics(); const m = await import("./src/world/parkLayout.ts"); void m.PARK_LAYOUT.entries.size;',
  ],
  {
    env: { ...process.env, LGP_SEED: String(MACHINERY_SEED), LGP_LAYOUT_REFUSE: 'hotel:40' },
    encoding: 'utf8',
    maxBuffer: 64 * 1024 * 1024,
  },
);
const traceLines = `${child.stdout}\n${child.stderr}`
  .split('\n')
  .filter((line) => line.startsWith('layout-trace:'));
const has = (pattern: RegExp): number => traceLines.filter((line) => pattern.test(line)).length;
const refusals = has(/ refusal .*entry=hotel/);
const rungOne = has(/ redraw .*rung=1 entry=hotel/);
const rungTwo = has(/ redraw .*rung=2 /);
const decisionZero = has(/ decision-zero /);
const solved = has(/ solved /);
// Restarts named anywhere in the trace: decision zero is the driver drawing a
// different park from the same seed, so more than one restart appearing is the
// ladder's top rung observed rather than inferred.
const restarts = new Set(
  traceLines.flatMap((line) => [...line.matchAll(/restart=(\d+)/g)].map((match) => match[1])),
);
// **The absence guard.** Every count above is a count of matching lines, and
// "no lines at all" scores zero on every one of them — which is exactly how
// this half sat green while injecting nothing. An empty (or note-only) trace is
// therefore its own failure, named as such, and never four plausible zeroes.
const tracedNothing = traceLines.every((line) => / no solve ran in this process/.test(line));
said.push(
  `machinery (LGP_LAYOUT_REFUSE=hotel:40, park seed ${MACHINERY_SEED}): ${traceLines.length} trace line(s), ` +
    `${refusals} refusal(s), ${rungOne} rung-1 redraw(s), ${rungTwo} rung-2 redraw(s), ` +
    `${decisionZero} decision zero(s), ${restarts.size} restart(s) [${[...restarts].join(',')}], solved=${solved}` +
    (child.status === 0 ? '' : `, child exit ${child.status}`),
);
if (child.status !== 0) failures.push(`the forced-refusal solve exited ${child.status}: ${child.stderr.slice(-400)}`);
if (tracedNothing) {
  failures.push(
    `the machinery child forced no layout solve — ${traceLines.length} trace line(s), none of them a decision. ` +
      'Every count below would read 0 from an absence rather than from a refusal that did not happen: ' +
      'this clause is measuring nothing until that is fixed.',
  );
}
// A floor, not an exact count: how many probes happen before the fortieth
// depends on the canonical layout (a dead-end draw probes nothing), which the
// base moves under this check. Thirty is past rung 1 (12) and a full rung 2.
if (refusals < 30) failures.push(`expected at least 30 forced refusals of the hotel, saw ${refusals}`);
if (rungTwo < 1) failures.push('expected the pretend blocker to be redrawn on rung 2 once the hotel ran out');
if (rungOne < 11) failures.push(`expected the hotel to exhaust its candidates on rung 1 (11 redraws), saw ${rungOne}`);
if (decisionZero < 1) failures.push('expected decision zero to be reached after the hotel exhausted its supply');
// **The solve ends on a solved layout.** Not "exactly one solved line": in the
// round-robin plan a layout is solved, then a later feature may refuse it and
// name `layout`, which draws the next one, printing another `solved`. Measured
// under this switch on seed 5 (2 Oct 2026): 11 solved layouts, each re-drawn
// because the train, the cruiser, the duck bars or the path screen refused the
// one before by name. That is the ladder working, so the clause asks that the
// last layout decision was a solve and that the child finished — the property
// the old count stood in for when one layout was all a plan ever drew.
const lastDecision = [...traceLines].reverse().find((line) => / (solved|decision-zero) /.test(line)) ?? '';
if (solved < 1) failures.push('expected the forced-refusal solve to end on a solved layout, saw no solved line');
else if (!/ solved /.test(lastDecision)) failures.push(`expected the last layout decision to be a solve, it was: ${lastDecision}`);

// ------------------------------------------------------------------ verdict

for (const line of said) console.log(`  ${line}`);
if (failures.length > 0) {
  console.error(`check:layout-rung: ${failures.length} failure(s):`);
  for (const line of failures) console.error(`  ${line}`);
  process.exit(1);
}
console.log('check:layout-rung OK — the doormat rung refuses on geometry, names its blockers, and unwinds.');
