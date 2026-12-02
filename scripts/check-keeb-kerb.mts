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
 * 3. **Flags are never far apart**: start → flag → … → goal, no stretch longer
 *    than {@link MAX_CHECKPOINT_GAP} metres, so a fall never costs much.
 * 4. **A scripted run finishes it**: walk right and press jump every
 *    {@link TAP_PERIOD} s (jump, then float) — the way a six-year-old who has
 *    found the float button plays — reaching the goal inside
 *    {@link LEVEL_TIME_LIMIT} s of game time.
 * 5. **The genre's moves work on its own enemies and blocks**: inhale the first
 *    enemy and swallow it, spit a star that pops an enemy or breaks a star
 *    block, and a fall into a pit bubbles her back to the last flag touched.
 *
 * The browser half — the real keyboard and thumb buttons, the completion event
 * and the programs — is `check:keeb-kerb-browser`.
 */
import { LEVELS } from '../src/minigames/keebKerb/levels.ts';
import { KEEB_KERB_LEVELS } from '../src/minigames/keebKerb/api.ts';
import {
  STEP,
  TILE_SOLID,
  TILE_STAR,
  createSim,
  stepSim,
  tileAt,
  type KeebInput,
  type Sim,
} from '../src/minigames/keebKerb/sim.ts';

/** Game seconds a scripted run gets per level. The meadow takes about 26. */
const LEVEL_TIME_LIMIT = 90;
/** How often the scripted run presses jump. */
const TAP_PERIOD = 0.24;
/** The longest stretch, in metres, between where she could start again. */
const MAX_CHECKPOINT_GAP = 40;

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

if (failures.length > 0) {
  console.error(`\ncheck:keeb-kerb FAILED (${failures.length}):`);
  for (const line of failures) console.error(`  - ${line}`);
  process.exit(1);
}
console.log(`\ncheck:keeb-kerb: ${LEVELS.length} levels well-formed and finished by a scripted run; the moves work.`);
