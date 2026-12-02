/**
 * **`check:keeb-kerb` — every level of The Adventures of Keeb-Kerb is
 * well-formed, kind, and winnable** (issue #791).
 *
 * Plays the real simulation (`src/minigames/keebKerb/sim.ts`) in Node, at its
 * own fixed step, so it is deterministic and takes a second or two. What it
 * holds, per level:
 *
 * 1. **It parses**: every screen the right size, one start, one goal.
 * 2. **The top row is open**: no ground and no star block in it, anywhere. Floating
 *    is unlimited, so open air along the ceiling is what guarantees there is
 *    always a way over everything.
 * 2b. **A plain creature never wears a power's colour**: its hue is at least
 *    {@link MIN_HUE_APART} degrees from every power's, so the ones carrying a
 *    power stand out by colour as well as by what they wear.
 * 3. **Flags are never far apart**: start → flag → … → goal, no stretch longer
 *    than {@link MAX_CHECKPOINT_GAP} metres, so a fall never costs much.
 * 4. **A scripted run finishes it**: walk right and press jump every
 *    {@link TAP_PERIOD} s (jump, then float) — the way a six-year-old who has
 *    found the float button plays — reaching the goal inside
 *    {@link LEVEL_TIME_LIMIT} s of game time.
 * 5. **The genre's moves work on its own enemies and blocks**: inhale the first
 *    enemy and swallow it, spit a star that pops an enemy or breaks a star
 *    block, and a fall into a pit bubbles her back to the last flag touched.
 * 6. **Copy abilities work the way Jim asked** (2 December): sucking in a
 *    creature that carries one only fills her cheeks; X spits it, Down
 *    swallows it and only then gives the ability. With an ability a tap of X
 *    uses it on the let-go and holding X inhales (without zapping the target
 *    first); swallowing another swaps, the old one popping out as a star that
 *    can be sucked back in; Q drops one. Each of the four does what it says.
 * 6b. **Every creature carrying a power can be had**: in every level, from
 *    somewhere she can stand within {@link CATCH_REACH} m of where it is
 *    drawn, facing it and holding X sucks it in. A power a six-year-old can
 *    see but never reach is a promise the level breaks.
 * 7. **Each power transforms the whole of her** (Jim, 2 December: *"not
 *    just a hat"*): the game's real hero model, posed in Node with each power,
 *    is repainted in its own two check colours (different from hers and from
 *    every other power's), and seen from the front its silhouette differs
 *    from every other look by at least {@link MIN_SILHOUETTE_CHANGE} (one
 *    minus the overlap of the 10 cm cells its surfaces pass through). Losing
 *    the power puts back exactly the approved colours and silhouette.
 *
 * The browser half — the real keyboard and thumb buttons, the completion event
 * and the programs — is `check:keeb-kerb-browser`.
 */
import { LEVELS } from '../src/minigames/keebKerb/levels.ts';
import { KEEB_KERB_LEVELS } from '../src/minigames/keebKerb/api.ts';
import {
  STEP,
  TILE_EMPTY,
  TILE_ONE_WAY,
  TILE_SOLID,
  TILE_STAR,
  createSim,
  stepSim,
  tileAt,
  type Enemy,
  type KeebInput,
  type Sim,
} from '../src/minigames/keebKerb/sim.ts';
import { ABILITIES, ABILITY, type Ability } from '../src/minigames/keebKerb/abilities.ts';
import { TUNING } from '../src/minigames/keebKerb/tuning.ts';
import { createHero, type HeroPose } from '../src/minigames/keebKerb/hero.ts';
import { KEEB_KERB_LOOK } from '../src/minigames/keebKerb/look.ts';
import { isOutlineMesh } from '../src/art/style/materials.ts';
import { Color, Mesh, Vector3 } from 'three';

/** Game seconds a scripted run gets per level. The meadow takes about 26. */
const LEVEL_TIME_LIMIT = 90;
/** How often the scripted run presses jump. */
const TAP_PERIOD = 0.24;
/** The longest stretch, in metres, between where she could start again. */
const MAX_CHECKPOINT_GAP = 40;
/**
 * How different two looks' front silhouettes must be: 1 − the overlap
 * (intersection over union) of the 10 cm cells their surfaces pass through.
 * Measured 2 December: every pair 0.37 or more, Leaf against Boing 0.60.
 */
const MIN_SILHOUETTE_CHANGE = 0.25;
/** Degrees of hue between a level's plain creatures and any power's colour. Was 3 (clouds, Bubble), 4 (candy, Boing) and 2 (night, Spark). */
const MIN_HUE_APART = 12;
/** How far, across, from where a power's creature is drawn she may stand to suck it in. */
const CATCH_REACH = 3.2;

const failures: string[] = [];
const fail = (line: string): void => {
  failures.push(line);
};

function run(sim: Sim, seconds: number, inputAt: (time: number, sim: Sim) => KeebInput, until?: (sim: Sim) => boolean): number {
  const steps = Math.round(seconds / STEP);
  for (let i = 0; i < steps; i++) {
    stepSim(sim, inputAt(i * STEP, sim));
    if (until?.(sim)) return (i + 1) * STEP;
  }
  return seconds;
}

const tapJumpRight = (time: number): KeebInput => ({
  move: 1,
  jump: Math.floor(time / (TAP_PERIOD / 2)) % 2 === 0,
  action: false,
});

if (LEVELS.length !== KEEB_KERB_LEVELS.length) fail(`${LEVELS.length} levels built, ${KEEB_KERB_LEVELS.length} named in api.ts`);

for (const [index, definition] of LEVELS.entries()) {
  const name = `level ${index + 1} (${definition.id})`;
  let sim: Sim;
  try {
    sim = createSim(definition);
  } catch (error) {
    fail(`${name}: does not parse — ${(error as Error).message}`);
    continue;
  }
  const level = sim.level;

  // 2. The top row is open.
  const blocked: number[] = [];
  for (let tx = 0; tx < level.width; tx++) {
    const tile = tileAt(level, tx, level.height - 1);
    if (tile === TILE_SOLID || tile === TILE_STAR) blocked.push(tx);
  }
  if (blocked.length > 0) fail(`${name}: the top row is blocked at columns ${blocked.join(', ')} — floating over must always be possible`);

  // 2b. Plain creatures never wear a power's colour.
  const hue = (hex: number): number => new Color(hex).getHSL({ h: 0, s: 0, l: 0 }).h * 360;
  for (const ability of ABILITIES) {
    const apart = Math.abs(hue(definition.theme.enemy) - hue(ABILITY[ability].colour));
    const degrees = Math.min(apart, 360 - apart);
    if (degrees < MIN_HUE_APART) {
      fail(`${name}: its plain creatures (#${definition.theme.enemy.toString(16)}) are ${degrees.toFixed(0)}° of hue from ${ABILITY[ability].name}'s colour (#${ABILITY[ability].colour.toString(16)}), need ${MIN_HUE_APART}°`);
    }
  }

  // 3. Flags are never far apart.
  const stops = [...level.checkpoints.map((checkpoint) => checkpoint.x), level.goal.x].sort((a, b) => a - b);
  let widest = 0;
  for (let i = 1; i < stops.length; i++) widest = Math.max(widest, stops[i]! - stops[i - 1]!);
  if (widest > MAX_CHECKPOINT_GAP) fail(`${name}: ${widest.toFixed(1)} m between flags (limit ${MAX_CHECKPOINT_GAP})`);

  // 4. A scripted run finishes it.
  const took = run(sim, LEVEL_TIME_LIMIT, tapJumpRight, (s) => s.won);
  if (!sim.won) {
    fail(`${name}: the scripted run did not reach the goal in ${LEVEL_TIME_LIMIT} s — stopped at x=${sim.hero.x.toFixed(2)}, y=${sim.hero.y.toFixed(2)} of ${level.width} m (goal at x=${level.goal.x})`);
  }
  console.log(
    `${sim.won ? 'ok  ' : 'FAIL'} ${name}: ${level.width} m, ${level.checkpoints.length - 1} flag(s), widest stretch ${widest.toFixed(1)} m, ` +
      `${level.enemies.length} enemies, ${level.starBlocks.length} star blocks, scripted run ${took.toFixed(1)} s`,
  );
}

// 5. The moves, on the meadow's own first enemy and star blocks.
{
  const meadow = LEVELS[0]!;
  const sim = createSim(meadow);
  const firstWalker = sim.level.enemies.find((enemy) => enemy.kind === 'walker' && enemy.ability === null);
  if (!firstWalker) {
    fail('meadow: no walker to inhale');
  } else {
    // Walk towards it until it is a couple of metres ahead, then hold inhale.
    run(sim, 20, () => ({ move: 1, jump: false, action: false }), (s) => firstWalker.x - s.hero.x < 2.6);
    const gap = firstWalker.x - sim.hero.x;
    const events: string[] = [];
    run(sim, 2.5, (time) => ({ move: 0, jump: false, action: time > 0.02 }), (s) => {
      events.push(...s.events.map((event) => event.kind));
      return s.hero.full;
    });
    if (!sim.hero.full) fail(`meadow: holding inhale ${gap.toFixed(2)} m from a Mumble (at x=${sim.hero.x.toFixed(2)}) did not swallow it in 2.5 s (events: ${[...new Set(events)].join(', ') || 'none'})`);
    // Let go, press again: a star.
    run(sim, 0.1, () => ({ move: 0, jump: false, action: false }));
    let spat = false;
    run(sim, 0.1, () => ({ move: 0, jump: false, action: true }), (s) => {
      spat ||= s.events.some((event) => event.kind === 'spit');
      return spat;
    });
    if (!spat) fail('meadow: pressing the action button while full did not spit a star');
    if (sim.hero.full) fail('meadow: still full after spitting');
  }

  // A star at the star blocks breaks them.
  const blocks = createSim(meadow);
  const block = blocks.level.starBlocks[0];
  if (!block) {
    fail('meadow: no star block to break');
  } else {
    // Stand her level with the block, two tiles to its left, full, facing it.
    const hero = blocks.hero;
    hero.x = block.tx - 2 + 0.5;
    hero.y = block.ty;
    hero.vy = 0;
    hero.full = true;
    hero.facing = 1;
    let broke = 0;
    run(blocks, 0.6, (time) => ({ move: 0, jump: false, action: time < 0.05 }), (s) => {
      broke += s.events.filter((event) => event.kind === 'block').length;
      return false;
    });
    if (broke === 0) fail(`meadow: a star spat at the star block at (${block.tx}, ${block.ty}) did not break it`);
  }

  // A fall bubbles her home to the last flag touched, and nothing is lost.
  const pit = createSim(meadow);
  const flag = pit.level.checkpoints[1];
  if (!flag) {
    fail('meadow: no flag after the start');
  } else {
    pit.hero.x = flag.x;
    pit.hero.y = flag.y;
    run(pit, 0.2, () => ({ move: 0, jump: false, action: false }));
    if (!flag.reached) fail(`meadow: standing on the flag at x=${flag.x} did not reach it`);
    // Drop her into the first pit after it.
    let pitX = -1;
    for (let tx = Math.floor(flag.x); tx < pit.level.width; tx++) {
      if (tileAt(pit.level, tx, 1) !== TILE_SOLID && tileAt(pit.level, tx, 0) !== TILE_SOLID) {
        pitX = tx + 0.5;
        break;
      }
    }
    if (pitX < 0) {
      fail('meadow: no pit after the flag to fall into');
    } else {
      pit.hero.x = pitX;
      pit.hero.y = 1;
      const kinds: string[] = [];
      run(pit, 3, () => ({ move: 0, jump: false, action: false }), (s) => {
        kinds.push(...s.events.map((event) => event.kind));
        return s.hero.bubble === 0 && kinds.includes('fall');
      });
      if (!kinds.includes('fall')) fail(`meadow: dropped into the pit at x=${pitX}, she never fell`);
      // flat-ok: Keeb-Kerb's sim is its own flat side-on plane (x across, y up, metres), not the planet
      else if (Math.abs(pit.hero.x - flag.x) > 0.01 || Math.abs(pit.hero.y - flag.y) > 0.01) {
        fail(`meadow: after the fall she came back at (${pit.hero.x.toFixed(2)}, ${pit.hero.y.toFixed(2)}), not the flag at (${flag.x}, ${flag.y})`);
      }
    }
  }
  console.log(`${failures.length === 0 ? 'ok  ' : '    '} the moves: inhale, swallow, spit, break a star block, bubble home from a pit`);
}

// ------------------------------------------------------------ copy abilities
{
  const before = failures.length;
  const meadow = LEVELS[0]!;
  const IDLE: KeebInput = { move: 0, jump: false, action: false };
  const press = (extra: Partial<KeebInput>): KeebInput => ({ ...IDLE, ...extra });
  /** The meadow's first screen, flat ground at y = 2, with every creature put away. */
  const sandbox = (): Sim => {
    const sim = createSim(meadow);
    for (const enemy of sim.level.enemies) {
      enemy.state = 'gone';
      enemy.respawn = 1e9;
    }
    sim.hero.x = 2;
    sim.hero.y = 2;
    sim.hero.facing = 1;
    return sim;
  };
  /** Brings one creature out — the one carrying `ability`, or a plain walker — standing still at `x`. */
  const summon = (sim: Sim, ability: Ability | null, x: number): Enemy | null => {
    const enemy = sim.level.enemies.find((e) => e.ability === ability && (ability !== null || e.kind === 'walker'));
    if (!enemy) return null;
    enemy.state = 'alive';
    enemy.x = x;
    enemy.y = 2;
    enemy.vx = 0;
    enemy.vy = 0;
    enemy.dizzy = 1e9;
    return enemy;
  };
  const kindsIn = (sim: Sim, seconds: number, input: KeebInput | ((time: number) => KeebInput), until?: (s: Sim) => boolean): string[] => {
    const kinds: string[] = [];
    run(sim, seconds, (time) => (typeof input === 'function' ? input(time) : input), (s) => {
      kinds.push(...s.events.map((event) => event.kind));
      return until?.(s) ?? false;
    });
    return kinds;
  };
  /** One press of X, let go on the next step. */
  const tapX = (sim: Sim): string[] => [...kindsIn(sim, STEP, press({ action: true })), ...kindsIn(sim, STEP, IDLE)];
  const bubbles = (sim: Sim): number => sim.shots.filter((shot) => shot.active && shot.kind === 'bubble').length;

  // 1. Sucking Bubbo in fills her cheeks and gives nothing yet.
  const a = sandbox();
  if (!summon(a, 'bubble', 4.6)) fail('abilities: the meadow has no Bubbo');
  kindsIn(a, 2, press({ action: true }), (s) => s.hero.full);
  kindsIn(a, 0.05, IDLE);
  if (!a.hero.full || a.hero.mouthful !== 'bubble') fail(`abilities: holding X at Bubbo left full=${a.hero.full}, holding '${a.hero.mouthful}'`);
  if (a.hero.ability !== null) fail(`abilities: sucking Bubbo in gave '${a.hero.ability}' before Down was pressed`);

  // 2. …X spits it instead: a star, and no power.
  const spat = sandbox();
  summon(spat, 'bubble', 4.6);
  kindsIn(spat, 2, press({ action: true }), (s) => s.hero.full);
  kindsIn(spat, 0.05, IDLE);
  const spitKinds = tapX(spat);
  if (!spitKinds.includes('spit') || spat.hero.full || spat.hero.ability !== null) {
    fail(`abilities: X while holding Bubbo did not spit it (spit: ${spitKinds.includes('spit')}, full ${spat.hero.full}, ability '${spat.hero.ability}')`);
  }

  // 3. …Down swallows it, and only now is Bubble hers.
  const gulpKinds = kindsIn(a, 0.05, press({ down: true }));
  kindsIn(a, 0.05, IDLE);
  if (a.hero.ability !== 'bubble' || a.hero.full || !gulpKinds.includes('gulp') || !gulpKinds.includes('gain')) {
    fail(`abilities: Down while holding Bubbo gave '${a.hero.ability}' (full ${a.hero.full}, events ${[...new Set(gulpKinds)].join(', ') || 'none'})`);
  }

  // 4. A tap of X uses Bubble on the let-go, not on the press, and the bubble pops a Mumble.
  const mumble = summon(a, null, 6.5);
  kindsIn(a, STEP, press({ action: true }));
  const onPress = bubbles(a);
  kindsIn(a, STEP, IDLE);
  const onRelease = bubbles(a);
  if (onPress !== 0 || onRelease !== 1) fail(`abilities: a tap of X with Bubble blew ${onPress} bubble(s) on the press and ${onRelease} by the let-go, expected 0 then 1`);
  kindsIn(a, 1.2, IDLE, () => mumble?.state === 'gone');
  if (mumble && mumble.state !== 'gone') fail(`abilities: a blown bubble did not pop the Mumble ${(mumble.x - a.hero.x).toFixed(2)} m ahead`);

  // 5. Holding X with Bubble inhales Zippit without bubbling it first; Down swaps, and Bubble pops out as a star.
  kindsIn(a, 0.3, IDLE);
  const popsBefore = a.pops;
  summon(a, 'spark', a.hero.x + 2.6);
  kindsIn(a, 2, press({ action: true }), (s) => s.hero.full);
  kindsIn(a, 0.05, IDLE);
  if (!a.hero.full || a.hero.mouthful !== 'spark') fail(`abilities: holding X with Bubble did not suck Zippit in (full ${a.hero.full}, holding '${a.hero.mouthful}')`);
  if (a.pops !== popsBefore || bubbles(a) > 0) fail(`abilities: holding X to inhale Zippit blew a bubble or popped something first (pops ${popsBefore} -> ${a.pops})`);
  kindsIn(a, 0.05, press({ down: true }));
  kindsIn(a, 0.05, IDLE);
  if (a.hero.ability !== 'spark' || !a.dropped.active || a.dropped.ability !== 'bubble') {
    fail(`abilities: swallowing Zippit with Bubble gave '${a.hero.ability}', dropped star ${a.dropped.active ? a.dropped.ability : 'none'}; expected Spark, and Bubble's star out`);
  }

  // 6. The star can be sucked back in and swallowed: Bubble again, and Spark pops out in its place.
  // flat-ok: Keeb-Kerb's sim is its own flat side-on plane (x across, y up, metres), not the planet
  kindsIn(a, 1.5, IDLE, (s) => s.dropped.vy === 0 && s.dropped.y <= 2.01);
  a.hero.facing = a.dropped.x < a.hero.x ? -1 : 1;
  kindsIn(a, 2.5, press({ action: true }), (s) => s.hero.full);
  kindsIn(a, 0.05, IDLE);
  if (!a.hero.full || a.hero.mouthful !== 'bubble') fail(`abilities: holding X at Bubble's star ${Math.abs(a.dropped.x - a.hero.x).toFixed(2)} m away did not suck it in (full ${a.hero.full}, holding '${a.hero.mouthful}')`);
  kindsIn(a, 0.05, press({ down: true }));
  if (a.hero.ability !== 'bubble') fail(`abilities: swallowing Bubble's star gave '${a.hero.ability}'`);

  // 7. Q drops it: no power, and its star out.
  kindsIn(a, 0.05, IDLE);
  kindsIn(a, 0.05, press({ drop: true }));
  if (a.hero.ability !== null || !a.dropped.active || a.dropped.ability !== 'bubble') fail(`abilities: drop left '${a.hero.ability}', star ${a.dropped.active ? a.dropped.ability : 'none'}`);

  // 8. Spark zaps a Mumble close by.
  const z = sandbox();
  z.hero.ability = 'spark';
  const near = summon(z, null, z.hero.x + 1.3);
  tapX(z);
  kindsIn(z, TUNING.sparkTime, IDLE, () => near?.state === 'gone');
  if (near && near.state !== 'gone') fail('abilities: a Spark zap did not pop a Mumble 1.3 m away');

  // 9. Leaf spins her forward, faster than she walks.
  const l = sandbox();
  l.hero.ability = 'leaf';
  const startX = l.hero.x;
  tapX(l);
  kindsIn(l, TUNING.leafTime * 0.9, IDLE);
  const spun = l.hero.x - startX;
  if (spun < TUNING.walkSpeed * TUNING.leafTime) fail(`abilities: a Leaf spin carried her ${spun.toFixed(2)} m in ${TUNING.leafTime} s, no further than walking`);

  // 10. Boing bounces higher than a jump, and a stomp from the air pops a Mumble where she lands.
  const b = sandbox();
  b.hero.ability = 'boing';
  tapX(b);
  let top = b.hero.y;
  kindsIn(b, 0.6, IDLE, (s) => {
    top = Math.max(top, s.hero.y);
    return s.hero.vy < 0;
  });
  const apex = (TUNING.jumpSpeed * TUNING.jumpSpeed) / (2 * TUNING.gravity);
  // flat-ok: Keeb-Kerb's sim is its own flat side-on plane (x across, y up, metres), not the planet
  if (top - 2 < apex * 1.3) fail(`abilities: a Boing bounce rose ${(top - 2).toFixed(2)} m, not much above a jump's ${apex.toFixed(2)} m`);
  const landing = summon(b, null, b.hero.x + 1.6);
  const stompKinds = tapX(b);
  const fallKinds = kindsIn(b, 1.5, IDLE, (s) => s.events.some((event) => event.kind === 'shock'));
  if (!stompKinds.includes('stomp') || !fallKinds.includes('shock')) fail(`abilities: X in the air with Boing did not stomp and shake (events ${[...new Set([...stompKinds, ...fallKinds])].join(', ')})`);
  if (landing && landing.state !== 'gone') fail('abilities: a Boing stomp did not pop a Mumble 1.6 m from where she landed');

  console.log(
    `${failures.length === before ? 'ok  ' : '    '} copy abilities: suck in, spit or Down to swallow, tap to use, hold to swap, the star back, drop; Bubble, Spark, Leaf, Boing`,
  );
}

// ------------------------------------------------ every power can be had
{
  const before = failures.length;
  let creatures = 0;
  for (const [index, definition] of LEVELS.entries()) {
    const name = `level ${index + 1} (${definition.id})`;
    const count = createSim(definition).level.enemies.length;
    for (let which = 0; which < count; which++) {
      const probe = createSim(definition);
      const target = probe.level.enemies[which]!;
      if (target.ability === null) continue;
      creatures++;
      const ability = target.ability;
      const tx = Math.floor(target.x);
      const ty = Math.floor(target.y);
      /** Where she could stand on the column `x`: the top of the first floor at or below the creature's row (or up to one row above it). */
      const floorUnder = (x: number): number | null => {
        const column = Math.floor(x);
        for (let row = ty + 1; row >= Math.max(0, ty - 4); row--) {
          const tile = tileAt(probe.level, column, row);
          const above = tileAt(probe.level, column, row + 1);
          const roomy = tileAt(probe.level, column, row + 2);
          if ((tile === TILE_SOLID || tile === TILE_ONE_WAY || tile === TILE_STAR) && above === TILE_EMPTY && roomy === TILE_EMPTY) return row + 1;
        }
        return null;
      };
      const tried: string[] = [];
      let caught = false;
      for (let offset = 1; offset <= CATCH_REACH && !caught; offset += 0.5) {
        for (const side of [-1, 1] as const) {
          const x = tx + 0.5 + side * offset;
          const floor = floorUnder(x);
          if (floor === null) continue;
          const sim = createSim(definition);
          for (const [i, enemy] of sim.level.enemies.entries()) {
            if (i === which) continue;
            enemy.state = 'gone';
            enemy.respawn = 1e9;
          }
          sim.hero.x = x;
          sim.hero.y = floor;
          sim.hero.vx = 0;
          sim.hero.vy = 0;
          sim.hero.facing = side === -1 ? 1 : -1;
          run(sim, 2.5, () => ({ move: 0, jump: false, action: true }), (s) => s.hero.full);
          tried.push(`(${x.toFixed(1)}, ${floor})`);
          if (sim.hero.full && sim.hero.mouthful === ability) {
            caught = true;
            break;
          }
        }
      }
      if (!caught) {
        fail(`${name}: the ${ability} creature drawn at (${target.x.toFixed(1)}, ${target.y.toFixed(1)}) cannot be sucked in from anywhere she can stand within ${CATCH_REACH} m — tried ${tried.join(' ') || 'nowhere: no floor near it'}`);
      }
    }
  }
  console.log(`${failures.length === before ? 'ok  ' : '    '} every power can be had: all ${creatures} creatures carrying one, in every level, can be sucked in from where she can stand`);
}

// ------------------------------------------------------- the whole of her
{
  const before = failures.length;
  const hero = createHero();
  hero.setSize(1);
  const still: HeroPose = {
    facing: 0, time: 0, walk: 0, vy: 0, onGround: true, puff: 0, inhale: 0, full: 0, hidden: false,
    squash: 0, expression: 'calm', grin: 0, dt: 0, ability: null, busy: 0, spin: 0,
  };
  const hex = (colour: number): string => `#${colour.toString(16).padStart(6, '0')}`;
  const point = new Vector3();
  const colour = new Color();
  /** Wears `ability` (past its spin), then reads the checks' colours and the front silhouette. */
  const look = (ability: Ability | null): { checks: string; cells: Set<string> } => {
    for (let i = 0; i < 90; i++) hero.pose({ ...still, ability, time: 2 + i / 60, dt: 1 / 60 });
    hero.pose({ ...still, ability });
    hero.root.updateMatrixWorld(true);
    const checks = new Set<string>();
    const cells = new Set<string>();
    hero.root.traverseVisible((object) => {
      if (!(object instanceof Mesh) || isOutlineMesh(object)) return;
      const position = object.geometry.getAttribute('position');
      for (let i = 0; i < position.count; i++) {
        point.fromBufferAttribute(position, i).applyMatrix4(object.matrixWorld);
        cells.add(`${Math.floor(point.x / 0.1)},${Math.floor(point.y / 0.1)}`);
      }
      const paint = object.geometry.getAttribute('color');
      if (paint) for (let i = 0; i < paint.count; i++) checks.add(hex(colour.fromBufferAttribute(paint, i).getHex()));
    });
    return { checks: [...checks].sort().join(' '), cells };
  };
  const change = (a: Set<string>, b: Set<string>): number => {
    let shared = 0;
    for (const cell of a) if (b.has(cell)) shared++;
    return 1 - shared / (a.size + b.size - shared);
  };
  const approved = [hex(KEEB_KERB_LOOK.checkA), hex(KEEB_KERB_LOOK.checkB)].sort().join(' ');
  const plain = look(null);
  if (plain.checks !== approved) fail(`the whole of her: with no power her checks are ${plain.checks}, not the approved ${approved}`);
  const looks = new Map<string, { checks: string; cells: Set<string> }>([['no power', plain]]);
  for (const ability of ABILITIES) looks.set(ability, look(ability));
  const names = [...looks.keys()];
  for (const [i, a] of names.entries()) {
    for (const b of names.slice(i + 1)) {
      const one = looks.get(a)!;
      const other = looks.get(b)!;
      if (one.checks === other.checks) fail(`the whole of her: ${a} and ${b} paint her checks the same (${one.checks})`);
      const difference = change(one.cells, other.cells);
      if (difference < MIN_SILHOUETTE_CHANGE) {
        fail(`the whole of her: ${a} and ${b} look alike from the front: silhouettes differ by ${difference.toFixed(2)} (${one.cells.size} and ${other.cells.size} cells), need ${MIN_SILHOUETTE_CHANGE}`);
      }
    }
  }
  const back = look(null);
  if (back.checks !== approved) fail(`the whole of her: after losing Boing her checks are ${back.checks}, not the approved ${approved}`);
  const left = change(back.cells, plain.cells);
  if (left > 0) fail(`the whole of her: after losing Boing her silhouette is ${left.toFixed(2)} off her own (${back.cells.size} cells, was ${plain.cells.size})`);
  hero.dispose();
  const closest = Math.min(...names.flatMap((a, i) => names.slice(i + 1).map((b) => change(looks.get(a)!.cells, looks.get(b)!.cells))));
  console.log(
    `${failures.length === before ? 'ok  ' : '    '} the whole of her: each power repaints her checks and changes her silhouette (closest pair ${closest.toFixed(2)}, need ${MIN_SILHOUETTE_CHANGE}); losing it puts her back exactly`,
  );
}

if (failures.length > 0) {
  console.error(`\ncheck:keeb-kerb FAILED (${failures.length}):`);
  for (const line of failures) console.error(`  - ${line}`);
  process.exit(1);
}
console.log(`\ncheck:keeb-kerb: ${LEVELS.length} levels well-formed and finished by a scripted run; the moves and the copy abilities work, and each power transforms her.`);
