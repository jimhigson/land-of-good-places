/**
 * **Do her pets keep out of her way?** — the instrument for Jim's ask of
 * 21 Dec 2026: *"the pets need more of an effort to stay behind you and not
 * get in the player's way. they should actively move out of the player's way
 * when they are trying to walk past them, not merely stay as passive, and not
 * always move behind - sometimes they should move away to get out of the
 * player's way. Also, if the player is not moving it is fine for them to
 * wonder around a bit."*
 *
 * ```
 * pnpm run measure:pets-give-way [-- --json=<file>] [--quick]
 * ```
 *
 * The real park (headless, `park-harness.mts`), nobody else in it (the crowd's
 * children and their pets out of the world), the **real** `Player` on her own
 * body, the **real** `Parade` with her own pets (1 to 4), the real `NavGrid`
 * and `TapNavigator`, stepped in `Game.tick`'s order through the game's own
 * stride loop, with the physics world stepped last. Wired as `Game` wires it,
 * and nothing about movement modelled here.
 *
 * Every walk is on an open, level patch of the park found by asking the
 * physics where her body rests, from several bearings, with:
 *
 * - **keyboard**: the stick held along a bearing — straight on, turning back
 *   through her own line, turning back after a stop, turning a corner, a
 *   zig-zag — and through pets put **directly in her path ahead** of her, in
 *   a row and staggered across it;
 * - **tap-walk**: `TapNavigator.navigateTo` to a spot behind her, through her
 *   line, and through pets put in her path;
 * - **idle**: she stands still, and then walks off forwards, back through
 *   them, and to the side.
 *
 * What it reports, per family and over all, for the PR's before/after:
 *
 * - **held up**: frames her own body told the world a pet took most of her
 *   walk (`Physics.noteHeldUp` from her move) — the engine's own word for
 *   "in her way" — and how many separate times that happened;
 * - **touches**: frames a pet's body is within 3 cm of hers, in plan, and how
 *   many separate touches;
 * - **slowed**: seconds she was asked to walk and went at under 80% of what
 *   she was asked, with a pet touching her front half; and the distance she
 *   lost against the same walk with no pets out (keyboard) or the time lost
 *   arriving (tap);
 * - **closest ahead**: the least clear air, metres, between a pet's body and
 *   the swept width of her body along her way ahead, for pets within 1.2 m
 *   ahead of her (negative: she walks into it), and how many such meetings;
 * - **stray**: how far from her middle any pet got while she stood still.
 *
 * **The control** (CLAUDE.md: run a control on the instrument first): on
 * `main` before the change, pets stand passive and step aside only once she
 * is held up, so this must count held-up frames and touches there; a run
 * that reports none on `main` is measuring nothing.
 */
import './headless-canvas.mjs';
import { writeFileSync } from 'node:fs';

function seededStream(start: number): () => number {
  let state = start >>> 0;
  return () => {
    state = (state + 0x6d2b79f5) >>> 0;
    let t = state;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
// Deterministic: the park build spends Math.random on every UUID.
Math.random = seededStream(0x51ed);

const QUICK = process.argv.includes('--quick');
const JSON_OUT = process.argv.find((a) => a.startsWith('--json='))?.slice('--json='.length) ?? null;
const ONLY = process.argv.find((a) => a.startsWith('--only='))?.slice('--only='.length) ?? null;

const { Vector3 } = await import('three');
const { buildHeadlessPark, quietly } = await import('./park-harness.mts');
const { Player } = await import('../src/entities/Player.ts');
const { TapNavigator } = await import('../src/entities/TapNavigator.ts');
const { FrameStrides } = await import('../src/entities/frameStrides.ts');
const { playerNavGrid } = await import('../src/world/playerLattice.ts');
const { PLAYER_RADIUS } = await import('../src/core/constants.ts');
const { KID_HEIGHT } = await import('../src/art/models/kidHeight.ts');
const { gameStore } = await import('../src/state/index.ts');
const { SAVE_VERSION } = await import('../src/state/save.ts');
const { shopItem } = await import('../src/world/building/shops/catalogue.ts');
const { Parade } = await import('../src/entities/parade/Parade.ts');
const { PARADE_MEMBER_RADIUS } = await import('../src/core/constants.ts');
const { DEFAULT_RULES } = await import('../src/physics/CharacterBody.ts');
const { terrainHeight } = await import('../src/world/terrain.ts');

// `--off`: this build's give-way and pottering switched off (`GIVE_WAY`), a
// control in the same build as the measurement; absent on a build without them.
if (process.argv.includes('--off')) {
  const member = (await import('../src/entities/parade/ParadeMember.ts')) as { GIVE_WAY?: { enabled: boolean; potter: boolean } };
  if (!member.GIVE_WAY) throw new Error('measure:pets-give-way: --off asked of a build with no GIVE_WAY switch');
  member.GIVE_WAY.enabled = false;
  member.GIVE_WAY.potter = false;
  process.stderr.write('measure:pets-give-way: --off: give-way and pottering switched OFF (control)\n');
}

const park = quietly(() => buildHeadlessPark());
const world = park.world;
const physics = world.physics;
const camera = park.camera;
const player = quietly(() => new Player(physics, camera, new Vector3(0, 0, 0)));
park.scene.add(player.group);
quietly(() => world.attachPlayer(player));
if (player.riding) quietly(() => player.endRide({ x: 0, y: terrainHeight(0, 0), z: 0 } as never));
if (player.riding) throw new Error('measure:pets-give-way: she is still riding after endRide — nothing below could move her');
const navGrid = quietly(() => playerNavGrid(world));

/** The input surface `Player` and `TapNavigator` use: a thumb on the stick, or the navigator's own move. */
const input = {
  thumbX: 0,
  thumbY: 0,
  navX: 0,
  navY: 0,
  manualMoveActive: false,
  sprint: false,
  jumpAsked: false,
  jumpNow: false,
  get moveX(): number {
    return this.manualMoveActive ? this.thumbX : this.navX;
  },
  get moveY(): number {
    return this.manualMoveActive ? this.thumbY : this.navY;
  },
  pressVirtual(action: string): void {
    if (action === 'jump') this.jumpAsked = true;
  },
  beginFrame(): void {
    this.jumpNow = this.jumpAsked;
    this.jumpAsked = false;
  },
  setNavigationMove(x: number, y: number): void {
    const length = Math.hypot(x, y);
    this.navX = length > 1 ? x / length : x;
    this.navY = length > 1 ? y / length : y;
  },
  setNavigationSprint(active: boolean): void {
    this.sprint = active;
  },
  holdMovement(): void {},
  isDown(action: string): boolean {
    return action === 'sprint' && this.sprint;
  },
  justPressed(action: string): boolean {
    return action === 'jump' && this.jumpNow;
  },
};
const navigator = quietly(() => new TapNavigator(player, camera, input as never, navGrid));
const strides = new FrameStrides();

// Nobody else in the park: every child of the crowd and their pets out of the world.
let outOfThePark = 0;
physics.flush();
physics.world.forEachCollider((collider) => {
  const what = physics.infoOf(collider)?.what ?? '';
  if (what.startsWith('child: ') || what.startsWith('pet of ')) {
    collider.setEnabled(false);
    outOfThePark += 1;
  }
});
if (outOfThePark === 0) throw new Error('measure:pets-give-way: found no crowd to take out of the park — has its naming changed?');

// Her four pets, bought as a child buys them.
gameStore.hydrate({ v: SAVE_VERSION, at: 0, purchases: 0, game: {}, flags: {} });
gameStore.earn(10000);
const PET_IDS = ['pet.bunny', 'pet.kitten', 'pet.mouse', 'pet.puff'];
for (const id of PET_IDS) {
  const spec = shopItem(id);
  if (!spec || gameStore.buy(spec).outcome !== 'kept') throw new Error(`measure:pets-give-way: could not buy ${id}`);
}
gameStore.setCarried(null);
const petUids = gameStore.get().inventory.filter((item) => PET_IDS.includes(item.id)).map((item) => item.uid);
if (petUids.length !== PET_IDS.length) throw new Error(`measure:pets-give-way: bought ${petUids.length} pets of ${PET_IDS.length}`);

const parade = quietly(() => new Parade(player, world, camera));
park.scene.add(parade.group);
parade.setNavGrid(navGrid);
world.attachParade(parade);
// Wired as `Game` wires it, where the build has the wiring.
const wiring = parade as unknown as { watchWayAhead?: (way: (out: number[], reach: number) => number) => void };
const navWay = navigator as unknown as { wayAhead?: (out: number[], reach: number) => number };
const wired = typeof wiring.watchWayAhead === 'function' && typeof navWay.wayAhead === 'function';
if (wired) wiring.watchWayAhead!((out, reach) => navWay.wayAhead!(out, reach));
process.stderr.write(`measure:pets-give-way: ${outOfThePark} of the crowd out of the park; her tap route ${wired ? 'IS' : 'is NOT'} handed to her line (Game's wiring ${wired ? 'present' : 'absent on this build'})\n`);

// ---------------------------------------------------------------- private reads
interface MemberView {
  readonly uid: string;
  readonly root: { position: InstanceType<typeof Vector3>; visible: boolean };
  readonly bodyRadius: number;
  readonly waiting: boolean;
  readonly offset: number;
  readonly linePlace: InstanceType<typeof Vector3>;
  placeAt(x: number, y: number, z: number, facing: number): void;
}
const members = (): readonly MemberView[] => {
  const line = (parade as unknown as { members: MemberView[] }).members;
  for (const m of line) watchHops(m);
  return line;
};

/**
 * **Why each hop into her backpack happened**: from giving way with nowhere
 * to go (and the reason its last spot was refused — `ParadeMember.refused`,
 * the member's own answer, never re-derived here), or from another rule
 * (stepping aside with no room, stuck, lost). Wrapped onto each member once.
 */
const hopWhy = new Map<string, number>();
/** Only hops during a scenario count: putting her line down round her at each start sends some in on purpose (`formUpAroundHer`). */
let inRun = false;
const watched = new WeakSet<object>();
function watchHops(m: MemberView): void {
  if (watched.has(m)) return;
  watched.add(m);
  const raw = m as unknown as { giveWay?: (...a: unknown[]) => void; waitForRoom: (...a: unknown[]) => void; refused?: string };
  let inGiveWay = false;
  // A build without giving way (main, the control) has no such method.
  if (raw.giveWay) {
    const giveWay = raw.giveWay.bind(m);
    raw.giveWay = (...a: unknown[]): void => {
      inGiveWay = true;
      try {
        giveWay(...a);
      } finally {
        inGiveWay = false;
      }
    };
  }
  const waitForRoom = raw.waitForRoom.bind(m);
  raw.waitForRoom = (...a: unknown[]): void => {
    if (!m.waiting && inRun) {
      // Who asked, off the stack: the member's own method one frame up.
      const caller = /at (?:ParadeMember|Parade)\.(\w+)/.exec(new Error().stack?.split('\n').slice(2).join('\n') ?? '')?.[1] ?? '?';
      const why = inGiveWay ? `giving way, nowhere: ${raw.refused ?? '?'}` : `another rule: ${caller}`;
      hopWhy.set(why, (hopWhy.get(why) ?? 0) + 1);
    }
    waitForRoom(...a);
  };
}
const desired = (player as unknown as { desiredVelocity: InstanceType<typeof Vector3> }).desiredVelocity;
const herBody = (player as unknown as { body: { move: (...args: unknown[]) => void } }).body;
const nav = navigator as unknown as { route: Float32Array; routeIndex: number; routeLength: number; target: InstanceType<typeof Vector3> };

/** Held up by a pet: her own move told the world somebody took most of her walk. */
let inHerMove = false;
let heldThisFrame = false;
const realMove = herBody.move.bind(herBody);
herBody.move = (...args: unknown[]): void => {
  inHerMove = true;
  try {
    realMove(...args);
  } finally {
    inHerMove = false;
  }
};
const realNote = physics.noteHeldUp.bind(physics);
physics.noteHeldUp = ((by, walker) => {
  if (inHerMove) heldThisFrame = true;
  realNote(by, walker);
}) as typeof physics.noteHeldUp;

// ---------------------------------------------------------------- the arena
const HER = { radius: PLAYER_RADIUS, height: KID_HEIGHT };
/** The least open radius accepted, metres; the park is busy, and walks longer than this meet its furniture on every walk alike, with or without pets. */
const ARENA_LEAST = 6;
/** How far out an arena is asked to be open, metres: past this, a bigger one is no better. */
const ARENA_MOST = 10;
/**
 * **The most open patch in the park**: her body stands on the ground (within a
 * kerb of the terrain — the ground is a sphere, so never "level with its
 * middle"), clear of everything, off the railway and on her tap-walk's map,
 * at every bearing out to as far as it goes. A 4 m grid over the park's
 * middle, the widest first found; refuses one under {@link ARENA_LEAST}.
 */
function findArena(): { x: number; y: number; z: number; r: number } {
  const fits = (x: number, z: number): { x: number; y: number; z: number } | null => {
    const ground = terrainHeight(x, z);
    const spot = physics.restsAt(HER, x, ground + 1, z, 2, DEFAULT_RULES.maxClimbDeg, { people: false });
    if (!spot || Math.abs(spot.y - ground) > 0.35) return null;
    if (!physics.standsClear(HER, spot.x, spot.y, spot.z, { people: false })) return null;
    if (world.train.onTheLine(spot.x, spot.y, spot.z, PLAYER_RADIUS + 1)) return null;
    if (!navGrid.canStandAt(spot.x, spot.z, spot.y)) return null;
    return spot;
  };
  let best: { x: number; y: number; z: number; r: number } | null = null;
  for (let gx = -80; gx <= 80; gx += 4) {
    for (let gz = -80; gz <= 80; gz += 4) {
      const middle = fits(gx, gz);
      if (!middle) continue;
      let r = 0;
      grow: for (let rr = 1; rr <= ARENA_MOST; rr += 1) {
        for (let k = 0; k < 24; k += 1) {
          const a = (k / 24) * Math.PI * 2;
          if (!fits(middle.x + Math.sin(a) * rr, middle.z + Math.cos(a) * rr)) break grow;
        }
        r = rr;
      }
      if (!best || r > best.r) best = { x: middle.x, y: middle.y, z: middle.z, r };
    }
  }
  if (!best || best.r < ARENA_LEAST) {
    throw new Error(`measure:pets-give-way: the most open patch in the park is ${String(best?.r ?? 0)} m round; ${String(ARENA_LEAST)} m wanted`);
  }
  return best;
}
const arena = findArena();
process.stderr.write(`measure:pets-give-way: arena at (${arena.x.toFixed(1)}, ${arena.y.toFixed(2)}, ${arena.z.toFixed(1)}), open ${String(arena.r)} m round\n`);

// ---------------------------------------------------------------- one run
const DT = 1 / 60;
const context = { dt: DT, timeScale: 1, elapsed: 0, input: input as never, playerPosition: player.position, cameraForward: camera.forward, frame: 0 };

type Phase =
  | { readonly kind: 'walk'; readonly turn: number; readonly seconds: number }
  | { readonly kind: 'stand'; readonly seconds: number }
  | { readonly kind: 'tap'; readonly turn: number; readonly metres: number; readonly limit: number };
interface Scenario {
  readonly family: string;
  readonly name: string;
  /** Pets put down ahead of her before the first phase: along her first heading, metres out, and across it (+ left). */
  readonly ahead?: readonly { readonly along: number; readonly across: number }[];
  readonly phases: readonly Phase[];
}

interface Tally {
  runs: number;
  frames: number;
  heldFrames: number;
  heldEpisodes: number;
  touchFrames: number;
  touchEpisodes: number;
  slowedSeconds: number;
  lostMetres: number;
  lostSeconds: number;
  closestAhead: number;
  meetings: number;
  strayMax: number;
  idleSeconds: number;
  intoBackpack: number;
  unfinished: number;
}
const newTally = (): Tally => ({ runs: 0, frames: 0, heldFrames: 0, heldEpisodes: 0, touchFrames: 0, touchEpisodes: 0, slowedSeconds: 0, lostMetres: 0, lostSeconds: 0, closestAhead: Infinity, meetings: 0, strayMax: 0, idleSeconds: 0, intoBackpack: 0, unfinished: 0 });

/** The stick held along world `(dx, dz)`, solved against the camera's ground basis. */
function thumb(dx: number, dz: number): void {
  const r = camera.right;
  const f = camera.forward;
  const length = Math.hypot(dx, dz) || 1;
  const ux = dx / length;
  const uz = dz / length;
  const det = r.x * f.z - f.x * r.z;
  input.thumbX = (ux * f.z - f.x * uz) / det;
  input.thumbY = (r.x * uz - ux * r.z) / det;
  input.manualMoveActive = true;
}
function letGo(): void {
  input.thumbX = 0;
  input.thumbY = 0;
  input.manualMoveActive = false;
}

/** Her way ahead, as x,z pairs from her feet: along her stick, or her tap route, out to `reach` metres. */
function wayAhead(reach: number, out: number[]): void {
  out.length = 0;
  const p = player.position;
  out.push(p.x, p.z);
  if (navigator.isNavigating) {
    let left = reach;
    let x = p.x;
    let z = p.z;
    const points: number[] = [];
    for (let i = nav.routeIndex; i < nav.routeLength; i += 1) points.push(nav.route[i * 2]!, nav.route[i * 2 + 1]!);
    points.push(nav.target.x, nav.target.z);
    for (let i = 0; i < points.length && left > 0; i += 2) {
      const nx = points[i]!;
      const nz = points[i + 1]!;
      const d = Math.hypot(nx - x, nz - z);
      if (d < 1e-6) continue;
      const t = Math.min(1, left / d);
      x += (nx - x) * t;
      z += (nz - z) * t;
      out.push(x, z);
      left -= d * t;
    }
    return;
  }
  const speed = Math.hypot(desired.x, desired.z);
  if (speed < 1e-6) return;
  out.push(p.x + (desired.x / speed) * reach, p.z + (desired.z / speed) * reach);
}

/** Along and across a polyline from its start: the nearest point's arc length, and the distance off it. */
function project(way: readonly number[], x: number, z: number): { along: number; off: number } {
  let best = { along: 0, off: Infinity };
  let travelled = 0;
  for (let i = 0; i + 3 < way.length; i += 2) {
    const ax = way[i]!;
    const az = way[i + 1]!;
    const bx = way[i + 2]!;
    const bz = way[i + 3]!;
    const len = Math.hypot(bx - ax, bz - az);
    if (len < 1e-9) continue;
    const t = Math.max(0, Math.min(1, ((x - ax) * (bx - ax) + (z - az) * (bz - az)) / (len * len)));
    const off = Math.hypot(ax + (bx - ax) * t - x, az + (bz - az) * t - z);
    // Before the start, measured from her middle: the first segment's own projection, unclamped.
    const along = i === 0 && t === 0 ? ((x - ax) * (bx - ax) + (z - az) * (bz - az)) / len : travelled + t * len;
    if (off < best.off) best = { along, off };
    travelled += len;
  }
  return best;
}

const way: number[] = [];
const MEET_AHEAD = 1.2;
const TOUCH = 0.03;

function frame(): void {
  context.dt = DT;
  context.elapsed += DT;
  context.frame += 1;
  input.beginFrame();
  heldThisFrame = false;
  strides.step(context as never, navigator, player, parade);
  parade.update(context as never);
  physics.step(DT);
}

/** Puts her at the arena's middle facing `facing`, her line formed up behind her (or out of the park with `count` 0). */
function startAt(facing: number, count: number): void {
  navigator.cancel();
  letGo();
  for (let i = 0; i < petUids.length; i += 1) gameStore.setFollowing(petUids[i]!, i < count);
  // The poof of any that went in: never part of a run.
  for (let i = 0; i < 30; i += 1) frame();
  player.teleportTo(arena.x, arena.y, arena.z, facing);
  physics.step(0);
  parade.formUpAroundHer();
  physics.step(0);
  for (let i = 0; i < 6; i += 1) frame();
}

function runScenario(scenario: Scenario, bearing: number, count: number, tally: Tally, baseline: { metres: number; seconds: number } | null): { metres: number; seconds: number } {
  startAt(bearing, count);
  const fx = Math.sin(bearing);
  const fz = Math.cos(bearing);
  if (scenario.ahead) {
    const line = members();
    // Each put down clear of those already down: two bodies set overlapping
    // pop up onto each other and stand in the air, with no floor under them
    // to step aside onto — a layout no line ever walks into (measured 21 Dec:
    // a row 0.9 m apart of pets up to 0.6 m round, 56 hops "no floor").
    // So a spot moves on along her heading until its body clears theirs.
    const down: { x: number; z: number; r: number }[] = [];
    scenario.ahead.forEach((spot, i) => {
      const member = line[i];
      if (!member) return;
      const r = Math.max(member.bodyRadius, PARADE_MEMBER_RADIUS);
      let along = spot.along;
      const at = (): { x: number; z: number } => ({ x: player.position.x + fx * along + fz * spot.across, z: player.position.z + fz * along - fx * spot.across });
      while (down.some((d) => Math.hypot(at().x - d.x, at().z - d.z) < r + d.r + 0.15)) along += 0.05;
      const { x, z } = at();
      down.push({ x, z, r });
      member.placeAt(x, terrainHeight(x, z), z, bearing + Math.PI);
    });
    physics.step(0);
  }
  inRun = true;
  let metres = 0;
  let seconds = 0;
  let unfinished = 0;
  let wasHeld = false;
  let wasTouching = false;
  const wasWaiting = new Map<string, boolean>();
  for (const m of members()) wasWaiting.set(m.uid, m.waiting);
  let lastX = player.position.x;
  let lastZ = player.position.z;
  for (const phase of scenario.phases) {
    let t = 0;
    let idleFor = 0;
    const heading = bearing + (phase.kind === 'stand' ? 0 : phase.turn);
    const hx = Math.sin(heading);
    const hz = Math.cos(heading);
    if (phase.kind === 'walk') thumb(hx, hz);
    else letGo();
    if (phase.kind === 'tap') {
      const tx = player.position.x + hx * phase.metres;
      const tz = player.position.z + hz * phase.metres;
      const ty = physics.restsAt(HER, tx, terrainHeight(tx, tz) + 1, tz, 2, DEFAULT_RULES.maxClimbDeg, { people: false })?.y ?? terrainHeight(tx, tz);
      navigator.navigateTo(tx, ty, tz);
    }
    const length = phase.kind === 'tap' ? phase.limit : phase.seconds;
    while (t < length - 1e-9) {
      frame();
      t += DT;
      tally.frames += 1;
      const p = player.position;
      const stepped = Math.hypot(p.x - lastX, p.z - lastZ);
      lastX = p.x;
      lastZ = p.z;
      const moving = phase.kind === 'walk' || (phase.kind === 'tap' && navigator.isNavigating);
      if (moving) {
        metres += stepped;
        seconds += DT;
      }
      // Held up, and touching.
      if (heldThisFrame) {
        tally.heldFrames += 1;
        if (!wasHeld) tally.heldEpisodes += 1;
      }
      wasHeld = heldThisFrame;
      const askedX = desired.x;
      const askedZ = desired.z;
      const asked = Math.hypot(askedX, askedZ);
      let touching = false;
      let frontTouch = false;
      for (const m of members()) {
        if (m.waiting || !m.root.visible) continue;
        const r = Math.max(m.bodyRadius, PARADE_MEMBER_RADIUS);
        const dx = m.root.position.x - p.x;
        const dz = m.root.position.z - p.z;
        const gap = Math.hypot(dx, dz) - PLAYER_RADIUS - r;
        if (gap < TOUCH) {
          touching = true;
          if (asked > 1e-6 && dx * askedX + dz * askedZ > 0) frontTouch = true;
        }
      }
      if (touching) {
        tally.touchFrames += 1;
        if (!wasTouching) tally.touchEpisodes += 1;
      }
      wasTouching = touching;
      if (moving && asked > 0.5 && stepped / DT < asked * 0.8 && frontTouch) tally.slowedSeconds += DT;
      // Her way ahead: who is in it, within a stride or so of her.
      if (moving && asked > 0.5) {
        wayAhead(MEET_AHEAD + PLAYER_RADIUS + 0.6, way);
        for (const m of members()) {
          if (m.waiting || !m.root.visible) continue;
          const r = Math.max(m.bodyRadius, PARADE_MEMBER_RADIUS);
          const { along, off } = project(way, m.root.position.x, m.root.position.z);
          // Ahead of her front: its middle past her own, and its near edge no further than MEET_AHEAD from her body.
          if (along <= 0 || along - r - PLAYER_RADIUS > MEET_AHEAD) continue;
          const clear = off - PLAYER_RADIUS - r;
          if (clear < tally.closestAhead) tally.closestAhead = clear;
          if (clear < 0) tally.meetings += DT;
        }
      }
      // Standing still: how far they stray.
      if (phase.kind === 'stand') {
        idleFor += DT;
        if (idleFor > 2) {
          tally.idleSeconds += DT;
          for (const m of members()) {
            if (m.waiting || !m.root.visible) continue;
            tally.strayMax = Math.max(tally.strayMax, Math.hypot(m.root.position.x - p.x, m.root.position.z - p.z));
          }
        }
      }
      for (const m of members()) {
        if (m.waiting && !wasWaiting.get(m.uid)) tally.intoBackpack += 1;
        wasWaiting.set(m.uid, m.waiting);
      }
      if (phase.kind === 'tap' && !navigator.isNavigating) break;
    }
    if (phase.kind === 'tap' && navigator.isNavigating) {
      unfinished += 1;
      navigator.cancel();
    }
  }
  letGo();
  inRun = false;
  tally.runs += 1;
  tally.unfinished += unfinished;
  if (baseline) {
    tally.lostMetres += Math.max(0, baseline.metres - metres);
    tally.lostSeconds += Math.max(0, seconds - baseline.seconds);
  }
  return { metres, seconds };
}

// ---------------------------------------------------------------- the walks
const PI = Math.PI;
const row = (n: number): { along: number; across: number }[] => Array.from({ length: n }, (_, i) => ({ along: 2.2 + i * 0.9, across: 0 }));
const SCENARIOS: Scenario[] = [
  { family: 'keyboard', name: 'straight on', phases: [{ kind: 'walk', turn: 0, seconds: 1.6 }] },
  { family: 'keyboard', name: 'turn back through her line', phases: [{ kind: 'walk', turn: 0, seconds: 1.0 }, { kind: 'walk', turn: PI, seconds: 1.4 }] },
  { family: 'keyboard', name: 'stop, then back through her line', phases: [{ kind: 'walk', turn: 0, seconds: 1.0 }, { kind: 'stand', seconds: 1.0 }, { kind: 'walk', turn: PI, seconds: 1.4 }] },
  { family: 'keyboard', name: 'slow U-turn', phases: [{ kind: 'walk', turn: 0, seconds: 0.8 }, { kind: 'walk', turn: (3 * PI) / 4, seconds: 0.25 }, { kind: 'walk', turn: PI, seconds: 1.2 }] },
  { family: 'keyboard', name: 'corner left', phases: [{ kind: 'walk', turn: 0, seconds: 1.0 }, { kind: 'walk', turn: PI / 2, seconds: 1.2 }] },
  { family: 'keyboard', name: 'zig-zag', phases: [0, PI * 0.8, -PI * 0.2, PI, 0.1, PI * 1.1].map((turn) => ({ kind: 'walk' as const, turn, seconds: 0.45 })) },
  { family: 'in her path', name: 'a row straight ahead', ahead: row(4), phases: [{ kind: 'walk', turn: 0, seconds: 1.4 }] },
  { family: 'in her path', name: 'staggered across her path', ahead: [{ along: 2.4, across: 0.15 }, { along: 3.0, across: -0.35 }, { along: 3.6, across: 0.5 }, { along: 4.4, across: -0.05 }], phases: [{ kind: 'walk', turn: 0, seconds: 1.4 }] },
  { family: 'in her path', name: 'one just off her line', ahead: [{ along: 3, across: 0.6 }, { along: 4.5, across: -0.7 }, { along: 5.5, across: 0.9 }, { along: 6.5, across: -1.0 }], phases: [{ kind: 'walk', turn: 0, seconds: 1.4 }] },
  { family: 'tap-walk', name: 'tap behind her, through her line', phases: [{ kind: 'walk', turn: 0, seconds: 1.0 }, { kind: 'tap', turn: PI, metres: 8, limit: 5 }] },
  { family: 'tap-walk', name: 'tap through a row ahead', ahead: row(4), phases: [{ kind: 'tap', turn: 0, metres: 8, limit: 5 }] },
  { family: 'tap-walk', name: 'tap through pets staggered ahead', ahead: [{ along: 2.4, across: 0.15 }, { along: 3.0, across: -0.35 }, { along: 3.6, across: 0.5 }, { along: 4.4, across: -0.05 }], phases: [{ kind: 'tap', turn: 0, metres: 8, limit: 5 }] },
  { family: 'idle', name: 'stand, then on ahead', phases: [{ kind: 'walk', turn: 0, seconds: 0.7 }, { kind: 'stand', seconds: 12 }, { kind: 'walk', turn: 0, seconds: 1.2 }] },
  { family: 'idle', name: 'stand, then back through them', phases: [{ kind: 'walk', turn: 0, seconds: 0.7 }, { kind: 'stand', seconds: 12 }, { kind: 'walk', turn: PI, seconds: 1.2 }] },
  { family: 'idle', name: 'stand, then off to the side', phases: [{ kind: 'walk', turn: 0, seconds: 0.7 }, { kind: 'stand', seconds: 12 }, { kind: 'walk', turn: -PI / 2, seconds: 1.2 }] },
  { family: 'idle', name: 'stand, then tap back through them', phases: [{ kind: 'walk', turn: 0, seconds: 0.7 }, { kind: 'stand', seconds: 12 }, { kind: 'tap', turn: PI, metres: 7, limit: 5 }] },
];
const BEARINGS = QUICK ? [0.3] : [0.3, 0.3 + PI / 2, 0.3 + PI, 0.3 + (3 * PI) / 2, 1.1];
const COUNTS = QUICK ? [2, 4] : [1, 2, 3, 4];

const byFamily = new Map<string, Tally>();
const byCount = new Map<number, Tally>();
const total = newTally();
const merge = (into: Tally, from: Tally): void => {
  for (const key of Object.keys(from) as (keyof Tally)[]) {
    if (key === 'closestAhead') into.closestAhead = Math.min(into.closestAhead, from.closestAhead);
    else if (key === 'strayMax') into.strayMax = Math.max(into.strayMax, from.strayMax);
    else into[key] += from[key];
  }
};
const started = performance.now();
for (const scenario of SCENARIOS) {
  if (ONLY && !scenario.name.includes(ONLY) && scenario.family !== ONLY) continue;
  const family = newTally();
  for (const bearing of BEARINGS) {
    // The same walk with nobody out: what she would have covered, and when she would have arrived.
    const alone = runScenario(scenario, bearing, 0, newTally(), null);
    for (const count of COUNTS) {
      const tally = newTally();
      runScenario(scenario, bearing, count, tally, alone);
      merge(family, tally);
      let perCount = byCount.get(count);
      if (!perCount) byCount.set(count, (perCount = newTally()));
      merge(perCount, tally);
    }
  }
  const f = byFamily.get(scenario.family) ?? newTally();
  merge(f, family);
  byFamily.set(scenario.family, f);
  merge(total, family);
  process.stdout.write(`  ${scenario.family.padEnd(12)} ${scenario.name.padEnd(36)} ${describe(family)}\n`);
}

function describe(t: Tally): string {
  const closest = Number.isFinite(t.closestAhead) ? t.closestAhead.toFixed(2) : 'none';
  return [
    `held ${t.heldEpisodes} (${t.heldFrames} f)`,
    `touch ${t.touchEpisodes} (${t.touchFrames} f)`,
    `slowed ${t.slowedSeconds.toFixed(2)} s`,
    `lost ${t.lostMetres.toFixed(2)} m / ${t.lostSeconds.toFixed(2)} s`,
    `closest ahead ${closest} m`,
    `in her path ${t.meetings.toFixed(2)} s`,
    t.idleSeconds > 0 ? `stray ≤ ${t.strayMax.toFixed(2)} m` : '',
    `backpack ${t.intoBackpack}`,
    t.unfinished ? `UNFINISHED ${t.unfinished}` : '',
  ].filter(Boolean).join(' | ');
}

process.stdout.write('\nBy family:\n');
for (const [name, t] of byFamily) process.stdout.write(`  ${name.padEnd(12)} ${t.runs} runs  ${describe(t)}\n`);
process.stdout.write('By pets out:\n');
for (const [count, t] of byCount) process.stdout.write(`  ${String(count).padEnd(12)} ${t.runs} runs  ${describe(t)}\n`);
process.stdout.write(`ALL         ${total.runs} runs, ${(total.frames * DT).toFixed(0)} s walked  ${describe(total)}\n`);
process.stdout.write('Every hop into her backpack during a scenario, and why:\n');
if (hopWhy.size === 0) process.stdout.write('  none\n');
for (const [why, n] of [...hopWhy].sort((a, b) => b[1] - a[1])) process.stdout.write(`  ${String(n).padStart(5)}  ${why}\n`);
process.stderr.write(`measure:pets-give-way: ${((performance.now() - started) / 1000).toFixed(1)} s\n`);
if (JSON_OUT) writeFileSync(JSON_OUT, JSON.stringify({ wired, arena, total, byFamily: Object.fromEntries(byFamily), byCount: Object.fromEntries(byCount), hopWhy: Object.fromEntries(hopWhy) }, null, 2));
process.exit(total.unfinished > 0 ? 1 : 0);
