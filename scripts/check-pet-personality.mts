/**
 * **Do her pets keep out of her way, and have lives of their own?** — Jim,
 * 25 Dec 2026 (#1057): *"when the player turns around, they should never
 * occupy a space in front of the player while stationary … they should only
 * fall into a line behind the player when the player is actually walking a
 * distance that is more than a little bit, otherwise they should wander as
 * they please here and there, but not go more than maybe 10 metres from the
 * player"*.
 *
 * ```
 * pnpm run check:pet-personality [-- --measure] [--json=<file>] [--quick]
 * ```
 *
 * The real park and the real pets (`pet-rig.mts`), out on the lawn and in one
 * room indoors, with 1, 3 and 8 out. She stands; turns to face each pet in
 * turn; walks at each; potters a step this way and that; stands about; then
 * walks a long way. `--measure` reports and asserts nothing, for the same file
 * on an older build (the control).
 *
 * What it asserts, and why each number is what it is:
 *
 * - **In front of her**: no pet stands still in the space in front of her — the
 *   width of the two bodies, out to {@link FRONT_REACH} past hers — for longer
 *   than {@link FRONT_LONGEST}.
 * - **Never held up**: her own body's report that somebody took most of a
 *   step ({@link held}) — how long at a stretch, and what share of the time
 *   she spends walking.
 * - **How far they stray**, once she has stood a while.
 * - **When the line forms**: not while she potters; and on a long walk.
 */
import './headless-canvas.mjs';
import { writeFileSync } from 'node:fs';

const MEASURE = process.argv.includes('--measure');
const QUICK = process.argv.includes('--quick');
/** The long walk, a quarter of a second at a time, on stderr. */
const TRACE = process.argv.includes('--trace');
const JSON_OUT = process.argv.find((a) => a.startsWith('--json='))?.slice('--json='.length) ?? null;

if (process.argv.includes('--off')) {
  // The control: nobody gets out of her way.
  (await import('../src/entities/parade/ParadeMember.ts')).GIVE_WAY.enabled = false;
  process.stderr.write('check:pet-personality: --off: give-way switched OFF (control)\n');
}
const { Vector3, camera, PLAYER_RADIUS, KID_HEIGHT, PARADE_MEMBER_RADIUS, DEFAULT_RULES, world, physics, player, navGrid, navigator, parade, step, thumb, letGo, held, letOut } = await import('./pet-rig.mts');
const { PetPrompt, PICK_ANGLE } = await import('../src/world/PetPrompt.ts');
const prompt = new PetPrompt({ player, parade } as never);
/** Which pet the action button offers to call back, now. */
let offered: string | null = null;
const { LOBBY } = await import('../src/world/hotel/layout.ts');
const { terrainHeight } = await import('../src/world/terrain.ts');

/** How far ahead of her body counts as the space in front of her, metres: her next stride or two. */
const FRONT_REACH = 1.5;
/** Noticing (up to a frame each of eight), choosing and getting going from a standstill, or squeezing by another pet: a second is a beat, more is in her way. */
const FRONT_LONGEST = 1;
/** A brush in passing, not a stop: a child notices about a quarter of a second. */
const HELD_LONGEST = 0.25;
const HELD_SHARE = 0.02;
/** A scene waits this long at most for its floor, seconds. */
const SCENE_CLEAR = 3;
/** Jim's "maybe 10 metres", and "occasionally they go a little further, that is fine". */
const STRAY_USUAL = 10;
const STRAY_MOST = 14;
/** Of those out, the share in her line: some fall in sooner than others, and one may wander off again to look at something. */
const LINE_POTTERING = 0.5;
/** Facing one within reach of its button: long enough to press, seconds, of the two she looks; and for how many of them. */
const CALL_SECONDS = 1;
const CALLABLE = 0.7;
const LINE_WALKED = 0.5;
/** Slower than this it is standing still, metres a second. */
const STILL = 0.2;
const DT = 1 / 60;

interface MemberView {
  readonly uid: string;
  readonly itemId: string;
  readonly root: { position: { x: number; y: number; z: number }; visible: boolean };
  readonly bodyRadius: number;
  readonly waiting: boolean;
  readonly linePlace: { x: number; y: number; z: number };
  /** Its own mind, on a build that has given it one. */
  readonly wander?: { readonly inLine: boolean; readonly looks: number };
  readonly leaps?: number;
}
const members = (): readonly MemberView[] => (parade as unknown as { members: MemberView[] }).members;
const radiusOf = (m: MemberView): number => Math.max(m.bodyRadius, PARADE_MEMBER_RADIUS);
const out = (m: MemberView): boolean => !m.waiting && m.root.visible;

interface Tally {
  frontLongest: number;
  /** Seconds a pet stood still in front of her, over all of them, while she stood. */
  frontSeconds: number;
  frontTimes: number;
  standSeconds: number;
  walkSeconds: number;
  heldSeconds: number;
  heldTimes: number;
  heldLongest: number;
  /** Metres from her, every pet, ten times a second, once she has stood 4 s. */
  strays: number[];
  /** Metres each pet walked while she stood about, by catalogue id, and its distances. */
  idle: Map<string, { walked: number; seconds: number; away: number[] }>;
  /** Share of pets on their place in her line at the end of a potter, and of a long walk. */
  lineAfterPotter: number[];
  lineAfterWalk: number[];
  /** Metres she had walked when each pet first fell in, by catalogue id. */
  fellIn: Map<string, number[]>;
  backpack: number;
  leaps: number;
  /** Pets near her that she turned to face, and those the button still offered long enough to press. */
  faced: number;
  callable: number;
  /** …and those where another pet, standing the same way, was offered instead. */
  otherCallable: number;
  /** Into the backpack where she could see it. */
  seenBagged: number;
  /** Things stopped at and looked at. */
  looks: number;
  furthestOnWalk: number;
  /** The longest a pet moved in one frame, metres, while on screen: a jump she could see. */
  jump: number;
}
const tally = (): Tally => ({ frontLongest: 0, frontSeconds: 0, frontTimes: 0, standSeconds: 0, walkSeconds: 0, heldSeconds: 0, heldTimes: 0, heldLongest: 0, strays: [], idle: new Map(), lineAfterPotter: [], lineAfterWalk: [], fellIn: new Map(), backpack: 0, leaps: 0, faced: 0, callable: 0, otherCallable: 0, seenBagged: 0, looks: 0, furthestOnWalk: 0, jump: 0 });

let t = tally();
let heldFor = 0;
const frontFor = new Map<string, number>();
const last = new Map<string, { x: number; z: number }>();
const wasWaiting = new Map<string, boolean>();
const leaps = new Map<string, number>();
const looks = new Map<string, number>();

const eye = new Vector3();
const onScreen = (at: { x: number; y: number; z: number }): boolean => {
  eye.set(at.x, at.y, at.z).project(camera.camera);
  return Math.abs(eye.x) <= 1 && Math.abs(eye.y) <= 1 && eye.z <= 1;
};
/** One frame, watched. */
function frame(walking: boolean): void {
  held.now = false;
  step(DT);
  if (walking) t.walkSeconds += DT;
  else t.standSeconds += DT;
  if (held.now) {
    if (heldFor === 0) t.heldTimes += 1;
    heldFor += DT;
    t.heldSeconds += DT;
    t.heldLongest = Math.max(t.heldLongest, heldFor);
  } else heldFor = 0;
  offered = prompt.zones(DT)[0]?.id ?? null;
  const p = player.position;
  const fx = Math.sin(player.facing);
  const fz = Math.cos(player.facing);
  for (const m of members()) {
    const leapt = m.leaps ?? 0;
    if (leapt > (leaps.get(m.uid) ?? leapt)) t.leaps += 1;
    leaps.set(m.uid, leapt);
    const looked = m.wander?.looks ?? 0;
    t.looks += Math.max(0, looked - (looks.get(m.uid) ?? looked));
    looks.set(m.uid, looked);
    const at = m.root.position;
    const was = last.get(m.uid);
    const moved = was ? Math.hypot(at.x - was.x, at.z - was.z) : 0;
    if (m.waiting && wasWaiting.get(m.uid) === false) {
      t.backpack += 1;
      if (onScreen(at)) t.seenBagged += 1;
    }
    if (out(m) && wasWaiting.get(m.uid) === false) t.jump = Math.max(t.jump, moved);
    wasWaiting.set(m.uid, m.waiting);
    last.set(m.uid, { x: at.x, z: at.z });
    const dx = at.x - p.x;
    const dz = at.z - p.z;
    const along = dx * fx + dz * fz;
    const across = Math.abs(dx * fz - dz * fx);
    const r = radiusOf(m);
    const inFront = out(m) && along > 0 && along - r - PLAYER_RADIUS < FRONT_REACH && across < r + PLAYER_RADIUS;
    if (!walking && inFront && moved / DT < STILL) {
      const so = (frontFor.get(m.uid) ?? 0) + DT;
      if (so === DT) t.frontTimes += 1;
      frontFor.set(m.uid, so);
      t.frontSeconds += DT;
      t.frontLongest = Math.max(t.frontLongest, so);
    } else frontFor.set(m.uid, 0);
  }
}
function forget(): void {
  last.clear();
  wasWaiting.clear();
  leaps.clear();
  looks.clear();
  frontFor.clear();
  heldFor = 0;
}
function run(seconds: number, walking: boolean, each?: (at: number) => void): void {
  for (let i = 0; i < Math.round(seconds / DT); i += 1) {
    frame(walking);
    each?.(i * DT);
  }
}

// ------------------------------------------------------------------- places
const HER = { radius: PLAYER_RADIUS, height: KID_HEIGHT };
interface Place { readonly name: string; readonly x: number; readonly y: number; readonly z: number; readonly r: number }
function openness(x: number, z: number, floor: (x: number, z: number) => number, most: number): { y: number; r: number } | null {
  const fits = (fx: number, fz: number): { y: number } | null => {
    const ground = floor(fx, fz);
    const spot = physics.restsAt(HER, fx, ground + 0.5, fz, 1, DEFAULT_RULES.maxClimbDeg, { people: false });
    // flat-ok: how far she settled in one column, against a loose limit
    if (!spot || Math.abs(spot.y - ground) > 0.35) return null;
    if (world.train.onTheLine(spot.x, spot.y, spot.z, PLAYER_RADIUS + 1)) return null;
    if (!navGrid.canStandAt(spot.x, spot.z, spot.y)) return null;
    return spot;
  };
  const middle = fits(x, z);
  if (!middle) return null;
  let r = 0;
  grow: for (let rr = 0.5; rr <= most; rr += 0.5) {
    for (let k = 0; k < 16; k += 1) {
      const a = (k / 16) * Math.PI * 2;
      if (!fits(x + Math.sin(a) * rr, z + Math.cos(a) * rr)) break grow;
    }
    r = rr;
  }
  return { y: middle.y, r };
}
function widest(name: string, xs: number[], zs: number[], floor: (x: number, z: number) => number, least: number): Place {
  let best: Place | null = null;
  for (const x of xs) {
    for (const z of zs) {
      const o = openness(x, z, floor, 8);
      if (o && (!best || o.r > best.r)) best = { name, x, y: o.y, z, r: o.r };
    }
  }
  if (!best || best.r < least) throw new Error(`check:pet-personality: ${name}: the widest clear spot is ${String(best?.r ?? 0)} m round, ${String(least)} wanted`);
  return best;
}
const span = (from: number, to: number, by: number): number[] => Array.from({ length: Math.floor((to - from) / by) + 1 }, (_, i) => from + i * by);
const lawn = widest('lawn', span(-80, 80, 4), span(-80, 80, 4), terrainHeight, 5);
player.teleportTo(LOBBY.originX, 0, LOBBY.originZ + LOBBY.halfZ - 4, Math.PI);
for (let i = 0; i < 30; i += 1) step(DT);
const lobbyFloor = player.position.y;
const lobby = widest('hotel lobby', span(LOBBY.originX - 12, LOBBY.originX + 12, 1), span(LOBBY.originZ - LOBBY.halfZ + 1, LOBBY.originZ + LOBBY.halfZ - 1, 1), () => lobbyFloor, 1.5);
for (const p of [lawn, lobby]) process.stderr.write(`check:pet-personality: ${p.name} at (${p.x.toFixed(1)}, ${p.y.toFixed(2)}, ${p.z.toFixed(1)}), open ${String(p.r)} m round\n`);

// ------------------------------------------------------------------ the story
const face = (angle: number): void => {
  (player as unknown as { facingAngle: number }).facingAngle = angle;
};
async function start(place: Place, facing: number, count: number): Promise<void> {
  navigator.cancel();
  letGo();
  await letOut(count);
  player.teleportTo(place.x, place.y, place.z, facing);
  physics.step(0);
  parade.formUpAroundHer();
  physics.step(0);
  for (let i = 0; i < 6; i += 1) step(DT);
  forget();
}
/** In her line: following her, and within the follow spring's lag of its place in it. */
const fallenIn = (m: MemberView): boolean => out(m) && m.wander?.inLine !== false && Math.hypot(m.root.position.x - m.linePlace.x, m.root.position.z - m.linePlace.z) < 1.6;
/** The share of those out that are in her line. */
const inLine = (): number => members().filter(fallenIn).length / Math.max(1, members().length);
/** Walks her `metres` toward `heading` in a straight line; gives up after three times as long as it should take. */
function walk(heading: number, seconds: number): void {
  thumb(Math.sin(heading), Math.cos(heading));
  run(seconds, true);
  letGo();
}

function turnToEach(): void {
  run(3, false);
  for (const uid of members().map((m) => m.uid)) {
    const m = members().find((other) => other.uid === uid);
    if (!m) continue;
    const near = out(m) && Math.hypot(m.root.position.x - player.position.x, m.root.position.z - player.position.z) < 3.5;
    const toIt = (): number => Math.atan2(m.root.position.x - player.position.x, m.root.position.z - player.position.z);
    face(toIt());
    let shown = 0;
    let other = 0;
    let again = false;
    run(2, false, () => {
      // One close in front of her makes way as she turns to it (28 Dec 2026, a mouse 1.4 m off: 38 degrees aside
      // in 0.3 s, before the button has it). She looks after it, once, in the same two seconds.
      const off = toIt() - player.facing;
      if (!again && offered === null && Math.abs(Math.atan2(Math.sin(off), Math.cos(off))) > PICK_ANGLE) {
        again = true;
        face(toIt());
      }
      if (offered !== null && offered !== `pet:${m.uid}`) other += DT;
      if (offered === `pet:${m.uid}`) shown += DT;
    });
    if (near) {
      t.faced += 1;
      if (shown >= CALL_SECONDS) t.callable += 1;
      else if (other >= CALL_SECONDS) t.otherCallable += 1;
      if (TRACE) {
        const dx = m.root.position.x - player.position.x;
        const dz = m.root.position.z - player.position.z;
        const off = Math.atan2(dx, dz) - player.facing;
        process.stderr.write(`turned to ${m.itemId}: offered ${shown.toFixed(2)} s, another ${other.toFixed(2)} s; ends ${Math.hypot(dx, dz).toFixed(1)} m off, ${((Math.atan2(Math.sin(off), Math.cos(off)) * 180) / Math.PI).toFixed(0)} degrees, leaps ${String(m.leaps ?? 0)}\n`);
      }
    }
  }
}
function walkAtEach(place: Place): void {
  for (const uid of members().map((m) => m.uid)) {
    const m = members().find((other) => other.uid === uid);
    if (!m || !out(m)) continue;
    const heading = Math.atan2(m.root.position.x - player.position.x, m.root.position.z - player.position.z);
    // Only as far as the clear ground goes: a wall is not a pet.
    let room = 0;
    while (room < 6 && Math.hypot(player.position.x + Math.sin(heading) * (room + 0.5) - place.x, player.position.z + Math.cos(heading) * (room + 0.5) - place.z) < place.r) room += 0.5;
    walk(heading, Math.max(0.2, Math.min(0.8, room / 7)));
    run(0.7, false);
  }
}
function potter(place: Place): void {
  for (let i = 0; i < 10; i += 1) {
    const home = Math.hypot(player.position.x - place.x, player.position.z - place.z) > 1.5;
    const heading = home ? Math.atan2(place.x - player.position.x, place.z - player.position.z) : i * 2.4;
    walk(heading, 0.25);
    run(0.8, false);
  }
  t.lineAfterPotter.push(inLine());
}
function standAbout(seconds: number): void {
  let nth = 0;
  const from = new Map<string, { x: number; z: number }>();
  run(seconds, false, (at) => {
    nth += 1;
    for (const m of members()) {
      if (!out(m)) continue;
      const kept = t.idle.get(m.itemId) ?? { walked: 0, seconds: 0, away: [] };
      t.idle.set(m.itemId, kept);
      const was = from.get(m.uid);
      if (was) kept.walked += Math.hypot(m.root.position.x - was.x, m.root.position.z - was.z);
      from.set(m.uid, { x: m.root.position.x, z: m.root.position.z });
      kept.seconds += DT;
      if (at > 4 && nth % 6 === 0) {
        const away = Math.hypot(m.root.position.x - player.position.x, m.root.position.z - player.position.z);
        t.strays.push(away);
        kept.away.push(away);
      }
    }
  });
}
/** A long tap-walk, to the furthest clear ground of a ring of tries. */
function longWalk(place: Place, metres: number, turn: number): void {
  const at = player.position;
  let goal: { x: number; y: number; z: number } | null = null;
  for (let reach = metres; reach >= 8 && !goal; reach -= 4) {
    for (let k = 0; k < 12 && !goal; k += 1) {
      const a = turn + (k / 12) * Math.PI * 2;
      const x = at.x + Math.sin(a) * reach;
      const z = at.z + Math.cos(a) * reach;
      const floor = place.name === 'lawn' ? terrainHeight(x, z) : place.y;
      const o = openness(x, z, () => floor, 0.5);
      if (o && o.r >= 0.5) goal = { x, y: o.y, z };
    }
  }
  if (!goal) throw new Error(`check:pet-personality: nowhere to walk to from the ${place.name}`);
  navigator.navigateTo(goal.x, goal.y, goal.z);
  let walked = 0;
  let x = at.x;
  let z = at.z;
  const fell = new Set<string>();
  let lined = 0;
  for (let i = 0; i < 60 * 30 && navigator.isNavigating; i += 1) {
    frame(true);
    lined = inLine();
    if (TRACE && i % 15 === 0) process.stderr.write(`${(i * DT).toFixed(2)} s, walked ${walked.toFixed(1)}: ${members().map((m) => `${m.itemId.slice(4, 10)} ${m.waiting ? 'BAG' : m.wander?.inLine ? 'line' : 'roam'} ${Math.hypot(m.root.position.x - x, m.root.position.z - z).toFixed(1)}/${Math.hypot(m.root.position.x - m.linePlace.x, m.root.position.z - m.linePlace.z).toFixed(1)}`).join('  ')}\n`);
    walked += Math.hypot(player.position.x - x, player.position.z - z);
    x = player.position.x;
    z = player.position.z;
    for (const m of members()) {
      if (!out(m)) continue;
      t.furthestOnWalk = Math.max(t.furthestOnWalk, Math.hypot(m.root.position.x - x, m.root.position.z - z));
      if (fell.has(m.uid) || !fallenIn(m)) continue;
      fell.add(m.uid);
      const list = t.fellIn.get(m.itemId) ?? [];
      t.fellIn.set(m.itemId, list);
      list.push(walked);
    }
  }
  t.lineAfterWalk.push(lined);
}

// -------------------------------------------------------------------- runs
const counts = QUICK ? [3] : [1, 3, 8];
const bearings = QUICK ? [0.3] : [0.3, 0.3 + (2 * Math.PI) / 3, 0.3 + (4 * Math.PI) / 3];
const results: { place: string; count: number; tally: Tally }[] = [];
let costSeconds = 0;
let costFrames = 0;
const paradeUpdate = parade.update.bind(parade);
parade.update = (context: never): void => {
  const at = performance.now();
  paradeUpdate(context);
  if (members().length === 8) {
    costSeconds += performance.now() - at;
    costFrames += 1;
  }
};
for (const place of [lawn, lobby]) {
  for (const count of counts) {
    t = tally();
    for (const bearing of bearings) {
      await start(place, bearing, count);
      turnToEach();
      walkAtEach(place);
      await start(place, bearing, count);
      potter(place);
      standAbout(QUICK ? 15 : 30);
      longWalk(place, 60, bearing);
    }
    results.push({ place: place.name, count, tally: t });
    process.stdout.write(`${describe(place.name, count, t)}\n`);
  }
}

function percentile(list: readonly number[], p: number): number {
  if (list.length === 0) return 0;
  const sorted = [...list].sort((a, b) => a - b);
  return sorted[Math.min(sorted.length - 1, Math.floor(p * sorted.length))]!;
}
function mean(list: readonly number[]): number {
  return list.length === 0 ? 0 : list.reduce((a, b) => a + b, 0) / list.length;
}
function describe(place: string, count: number, r: Tally): string {
  return [
    `${place}, ${String(count)} out:`,
    `  stood still in front of her ${String(r.frontTimes)} times, ${r.frontSeconds.toFixed(1)} s in ${r.standSeconds.toFixed(0)} s of her standing, longest ${r.frontLongest.toFixed(2)} s`,
    `  held up ${String(r.heldTimes)} times, ${r.heldSeconds.toFixed(2)} s in ${r.walkSeconds.toFixed(0)} s of her walking, longest ${r.heldLongest.toFixed(2)} s`,
    `  from her while she stands: median ${percentile(r.strays, 0.5).toFixed(1)} m, 95% ${percentile(r.strays, 0.95).toFixed(1)} m, most ${percentile(r.strays, 1).toFixed(1)} m`,
    `  in line: ${(100 * mean(r.lineAfterPotter)).toFixed(0)}% after pottering, ${(100 * mean(r.lineAfterWalk)).toFixed(0)}% after a long walk; furthest behind on it ${r.furthestOnWalk.toFixed(1)} m`,
    `  into her backpack ${String(r.backpack)} times (${String(r.seenBagged)} in view), callable ${String(r.callable)} of ${String(r.faced)} she turned to (another instead ${String(r.otherCallable)}), over her head ${String(r.leaps)}, stopped to look at ${String(r.looks)} things; biggest jump in a frame ${r.jump.toFixed(2)} m`,
    ...[...r.idle].map(([id, k]) => `    ${id.padEnd(18)} strolls ${((60 * k.walked) / k.seconds).toFixed(0).padStart(3)} m/min, usually ${mean(k.away).toFixed(1)} m from her (most ${percentile(k.away, 1).toFixed(1)}), falls in after ${(r.fellIn.get(id) ?? []).map((m) => m.toFixed(0)).join('/') || '-'} m`),
  ].join('\n');
}
process.stdout.write(`the parade with 8 out: ${(costSeconds / Math.max(1, costFrames)).toFixed(3)} ms a frame, mean of ${String(costFrames)}\n`);
// A scene with her in it (`Parade.keepOffStage`): she faces somebody, the camera off to one side.
/** The longest a scene waits for one of her pets to be on its floor before it begins, seconds. */
const SCENE_WAIT = 30;
/** Scenes in each place, facing another way each time and begun a little later: with one, whether a pet came back was chance (main, 30 Dec 2026: none in that one, 15 of 80 over many). */
const SCENES = 10;
const scenes: { place: string; onIt: number; clearIn: number; backOn: number; cameBack: boolean }[] = [];
if (typeof (parade as { keepOffStage?: unknown }).keepOffStage === 'function') {
  for (const [place, k] of [lawn, lobby].flatMap((at) => Array.from({ length: SCENES }, (_, nth) => [at, nth] as const))) {
    t = tally();
    await start(place, 0.3 + k * 0.7, 8);
    run(2 + k * 0.37, false);
    const stage = parade as unknown as { keepOffStage(stage: { points: number[]; radius: number } | null): void; stageClear: boolean };
    const { x, z } = player.position;
    const f = player.facing;
    const points = [x + Math.sin(f) * 2.5, z + Math.cos(f) * 2.5, x, z, x + Math.sin(f + 1.2) * 4, z + Math.cos(f + 1.2) * 4];
    stage.keepOffStage({ points, radius: 1.2 });
    // Begun with one of hers on its floor, or it is asked to clear nothing. Where they stand two seconds in is
    // chance, and moved with the lawn when the park grew (nobody there, main's CI, 26 Dec 2026): so it waits for
    // one to stroll onto it, {@link SCENE_WAIT} at most, and fails below if none does.
    for (let waited = 0; stage.stageClear && waited < SCENE_WAIT; waited += 0.25) {
      stage.keepOffStage(null);
      run(0.25, false);
      stage.keepOffStage({ points, radius: 1.2 });
    }
    const onIt = stage.stageClear ? 0 : 1;
    let clearIn = Infinity;
    let backOn = 0;
    run(20, false, (at) => {
      if (clearIn === Infinity) {
        if (stage.stageClear) clearIn = at;
      } else if (!stage.stageClear) backOn += DT;
    });
    stage.keepOffStage(null);
    longWalk(place, 24, 0.3);
    const joined = members().filter((m) => m.wander?.inLine).length / Math.max(1, members().length);
    scenes.push({ place: `${place.name}, scene ${String(k + 1)}`, onIt, clearIn, backOn, cameBack: joined >= 0.5 });
    process.stdout.write(`${place.name}, scene ${String(k + 1)}: a scene's floor with 8 out is clear in ${clearIn.toFixed(2)} s, then stood on for ${backOn.toFixed(2)} s of the rest of 20; ${(100 * joined).toFixed(0)}% following her on a walk afterwards\n`);
  }
}
/**
 * Six goes more with all eight out, for telling them apart alone: over three it was mostly chance which was
 * the busiest (28 Dec 2026, the lobby: 54 m a minute and 33, asked for twice; over nine, 53 and 21).
 */
const apart = QUICK ? [] : results.filter(({ count }) => count === 8);
for (const one of apart) {
  t = tally();
  const place = one.place === lawn.name ? lawn : lobby;
  for (let go = 0; go < 6; go += 1) {
    const bearing = 0.65 + (go * Math.PI) / 3;
    await start(place, bearing, 8);
    potter(place);
    standAbout(30);
    longWalk(place, 60, bearing);
  }
  for (const [id, k] of t.idle) {
    const was = one.tally.idle.get(id);
    if (was) one.tally.idle.set(id, { ...k, walked: was.walked + k.walked, seconds: was.seconds + k.seconds, away: [...was.away, ...k.away] });
  }
}
if (JSON_OUT) {
  writeFileSync(JSON_OUT, JSON.stringify(results.map(({ place, count, tally: r }) => ({ place, count, ...r, strays: undefined, idle: [...r.idle].map(([id, k]) => ({ id, walked: k.walked, seconds: k.seconds, usual: mean(k.away) })), fellIn: [...r.fellIn] })), null, 2));
}
if (MEASURE) process.exit(0);

const failures: string[] = [];
const must = (ok: boolean, line: string): void => {
  if (!ok) failures.push(line);
};
for (const { place, count, tally: r } of results) {
  const where = `${place}, ${String(count)} out`;
  must(r.standSeconds > 10 && r.walkSeconds > 3 && r.strays.length > 100, `${where}: watched only ${r.standSeconds.toFixed(1)} s standing, ${r.walkSeconds.toFixed(1)} s walking, ${String(r.strays.length)} distances: the check is not measuring anything`);
  must(r.frontLongest <= FRONT_LONGEST, `${where}: a pet stood still in front of her for ${r.frontLongest.toFixed(2)} s, ${String(FRONT_LONGEST)} at most`);
  must(r.heldLongest <= HELD_LONGEST, `${where}: a pet held her up for ${r.heldLongest.toFixed(2)} s, ${String(HELD_LONGEST)} at most`);
  must(r.heldSeconds <= HELD_SHARE * r.walkSeconds, `${where}: pets held her up for ${r.heldSeconds.toFixed(2)} s of ${r.walkSeconds.toFixed(1)} s walking, ${(100 * HELD_SHARE).toFixed(0)}% at most`);
  must(percentile(r.strays, 0.95) <= STRAY_USUAL, `${where}: 95% of the time within ${percentile(r.strays, 0.95).toFixed(1)} m of her, ${String(STRAY_USUAL)} wanted`);
  must(percentile(r.strays, 1) <= STRAY_MOST, `${where}: a pet got ${percentile(r.strays, 1).toFixed(1)} m from her while she stood, ${String(STRAY_MOST)} at most`);
  must(mean(r.lineAfterPotter) <= LINE_POTTERING, `${where}: ${(100 * mean(r.lineAfterPotter)).toFixed(0)}% in her line after only pottering, ${(100 * LINE_POTTERING).toFixed(0)}% at most`);
  must(mean(r.lineAfterWalk) >= LINE_WALKED, `${where}: ${(100 * mean(r.lineAfterWalk)).toFixed(0)}% in her line after a long walk, ${(100 * LINE_WALKED).toFixed(0)}% at least`);
  must(r.seenBagged === 0, `${where}: a pet shrank into her backpack in view ${String(r.seenBagged)} times`);
  // The button keeps hold of the pet it is already offering while she turns to
  // one close beside it (`PetPrompt`'s KEEP_ANGLE), so now and then it is the
  // neighbour: never nobody with a few out, and mostly the one she turned to.
  if (r.faced > 0) {
    must(r.callable + r.otherCallable >= (count < 8 ? 1 : CALLABLE) * r.faced, `${where}: of ${String(r.faced)} pets she turned to face, only ${String(r.callable + r.otherCallable)} left her one to call back`);
    if (count < 8) must(r.callable >= CALLABLE * r.faced, `${where}: of ${String(r.faced)} pets she turned to face, only ${String(r.callable)} could be called back`);
  }
  must(r.looks > 0, `${where}: nobody stopped to look at anything`);
  for (const [id, k] of r.idle) must(k.walked > 1, `${where}: ${id} walked only ${k.walked.toFixed(1)} m in ${k.seconds.toFixed(0)} s of her standing about`);
}
// Told apart: with everybody out, the one that goes about most goes about far more than the one that does least.
for (const { place, count, tally: r } of results) {
  if (count < 8) continue;
  const rates = [...r.idle.values()].map((k) => (60 * k.walked) / k.seconds);
  const usual = [...r.idle.values()].map((k) => mean(k.away));
  must(Math.max(...rates) >= 2 * Math.min(...rates), `${place}: the busiest pet strolls ${Math.max(...rates).toFixed(0)} m/min and the laziest ${Math.min(...rates).toFixed(0)}: no telling them apart`);
  must(Math.max(...usual) >= 1.4 * Math.min(...usual), `${place}: the furthest-off pet keeps ${Math.max(...usual).toFixed(1)} m away and the nearest ${Math.min(...usual).toFixed(1)}: no telling them apart`);
}
if (QUICK) process.stderr.write('check:pet-personality: --quick: 3 pets, one bearing; personalities not compared\n');
must(scenes.length === 2 * SCENES, `${String(scenes.length)} scenes were asked to be clear, ${String(2 * SCENES)} wanted`);
for (const scene of scenes) {
  must(scene.onIt > 0, `${scene.place}: nobody was on the scene's floor to begin with, so the clause asks nothing`);
  must(scene.clearIn <= SCENE_CLEAR, `${scene.place}: a scene's floor took ${scene.clearIn.toFixed(2)} s to clear, ${String(SCENE_CLEAR)} at most`);
  must(scene.backOn === 0, `${scene.place}: a pet was back on a scene's floor for ${scene.backOn.toFixed(2)} s`);
  must(scene.cameBack, `${scene.place}: her pets did not fall in again once the scene was over`);
}
if (failures.length > 0) {
  process.stderr.write(`check:pet-personality: ${String(failures.length)} FAILED\n${failures.map((f) => `  ${f}`).join('\n')}\n`);
  process.exit(1);
}
process.stdout.write(`check:pet-personality: ok, ${String(results.length)} runs\n`);
process.exit(0);
