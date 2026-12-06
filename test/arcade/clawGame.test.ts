import { describe, expect, it } from 'vitest';
import { MAX_FRAME_DELTA } from '../../src/core/constants';
import {
  CLAW_GRAB_REACH,
  CLAW_TIP_DROP,
  CLAW_WIN_CHANCE,
  ClawGame,
  clawCapsuleSpots,
  type ClawEvent,
} from '../../src/world/arcade/clawGame';
import {
  CLAW_CHUTE_RADIUS,
  CLAW_CHUTE_X,
  CLAW_CHUTE_Z,
  CLAW_GLASS_MAX_X,
  CLAW_GLASS_MAX_Z,
  CLAW_GLASS_MIN_X,
  CLAW_GLASS_MIN_Z,
  CLAW_LOWEST_Y,
  CLAW_PIT_FLOOR_Y,
  CLAW_PLAY_MAX_X,
  CLAW_PLAY_MAX_Z,
  CLAW_PLAY_MIN_X,
  CLAW_PLAY_MIN_Z,
  CLAW_PRIZE_RADIUS,
} from '../../src/world/arcade/clawMachineDimensions';

/**
 * **The claw machine's round, played in Node (#825)** — Jim: *"it isn't too
 * hard to win (not like real life)"*. `clawGame.ts` is pure, so a thousand
 * rounds take a blink, and what it promises is measured on rounds actually
 * played rather than read off its constants:
 *
 * - she wins most tries, and never misses twice running, whatever the dice;
 * - nearly everywhere she can drop is in reach of a capsule;
 * - a round goes aim → drop → close → lift → carry → release → reveal → done;
 * - a drop over the chute closes on nothing and gives her another go.
 */

const CAPSULE_Y = CLAW_PIT_FLOOR_Y + CLAW_PRIZE_RADIUS + 0.05;
const DT = 1 / 60;

/** A small seeded generator, so a failure is the same failure on every run. */
function seeded(seed: number): () => number {
  let state = seed >>> 0;
  return () => {
    state = (state + 0x6d2b79f5) >>> 0;
    let t = state;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** Glides to (x, z), drops, and steps until she may aim again or the round is done. The events, and the phases passed through. */
function playRound(game: ClawGame, x: number, z: number): { events: ClawEvent[]; phases: string[] } {
  const events: ClawEvent[] = [];
  const phases: string[] = [game.phase];
  game.aimAt(x, z);
  for (let i = 0; i < 600 && (Math.abs(game.clawX - x) > 1e-6 || Math.abs(game.clawZ - z) > 1e-6); i += 1) game.update(DT);
  expect(game.drop(), 'Drop refused while aiming').toBe(true);
  for (let i = 0; i < 60 * 60; i += 1) {
    for (const event of game.update(DT)) events.push({ ...event });
    if (phases[phases.length - 1] !== game.phase) phases.push(game.phase);
    if (game.phase === 'done' || (game.phase === 'aim' && events.some((event) => event.kind === 'ready'))) break;
  }
  return { events, phases };
}

describe('the claw machine is generous (#825)', () => {
  it('a won round goes aim, drop, close, lift, carry, release, reveal, done — and the capsule comes out to her', () => {
    const game = new ClawGame({ capsuleY: CAPSULE_Y, random: () => 0, colours: 4 });
    const spot = clawCapsuleSpots()[5];
    expect(spot).toBeDefined();
    const { events, phases } = playRound(game, spot?.x ?? 0, spot?.z ?? 0);
    expect(phases).toEqual(['aim', 'drop', 'close', 'lift', 'carry', 'release', 'reveal', 'done']);
    const kinds = events.map((event) => event.kind);
    expect(kinds).toEqual(['dropped', 'grabbed', 'in-the-chute', 'out-of-the-door', 'opened', 'won']);
    expect(game.wins).toBe(1);
    expect(game.won?.state).toBe('open');
  });

  it('the claw goes down to its capsule with its tips level with the capsule\'s middle, never under the floor', () => {
    const game = new ClawGame({ capsuleY: CAPSULE_Y, random: () => 0, colours: 4 });
    const spot = clawCapsuleSpots()[0];
    game.aimAt((spot?.x ?? 0) + 0.1, (spot?.z ?? 0) + 0.1);
    for (let i = 0; i < 300; i += 1) game.update(DT);
    game.drop();
    let lowest = Infinity;
    for (let i = 0; i < 600 && game.phase !== 'lift'; i += 1) {
      game.update(DT);
      lowest = Math.min(lowest, game.clawY);
    }
    expect(lowest).toBeCloseTo(CAPSULE_Y + CLAW_TIP_DROP, 6);
    expect(lowest).toBeGreaterThanOrEqual(CLAW_LOWEST_Y);
    // It drifted over its capsule on the way down.
    expect(Math.hypot(game.clawX - (spot?.x ?? 0), game.clawZ - (spot?.z ?? 0))).toBeLessThan(1e-6);
  });

  it(`wins most tries over 400 rounds with real dice, and never slips twice running (CLAW_WIN_CHANCE ${CLAW_WIN_CHANCE})`, () => {
    for (const seed of [1, 2, 3]) {
      const game = new ClawGame({ capsuleY: CAPSULE_Y, random: seeded(seed), colours: 4 });
      const spots = clawCapsuleSpots();
      let wins = 0;
      let slips = 0;
      let slipsRunning = 0;
      let worstRun = 0;
      for (let round = 0; round < 400; round += 1) {
        const spot = spots[round % spots.length];
        const { events } = playRound(game, spot?.x ?? 0, spot?.z ?? 0);
        const kinds = events.map((event) => event.kind);
        if (kinds.includes('won')) {
          wins += 1;
          slipsRunning = 0;
          game.reset();
        } else if (kinds.includes('slipped')) {
          slips += 1;
          slipsRunning += 1;
          worstRun = Math.max(worstRun, slipsRunning);
        } else {
          throw new Error(`round ${round} neither won nor slipped: ${kinds.join(', ')}`);
        }
      }
      process.stderr.write(`clawGame: seed ${seed}: ${wins} wins, ${slips} near misses in 400 rounds (${((100 * wins) / 400).toFixed(1)}%), longest run of misses ${worstRun}\n`);
      expect(worstRun).toBeLessThanOrEqual(1);
      expect(wins / 400).toBeGreaterThan(0.75);
      // …and the near miss does happen now and then: it is part of the fun.
      expect(slips).toBeGreaterThan(0);
    }
  });

  it('even dice that always say "slip" give her a win every other try', () => {
    const game = new ClawGame({ capsuleY: CAPSULE_Y, random: () => 0.999, colours: 4 });
    const spot = clawCapsuleSpots()[3];
    const outcomes: string[] = [];
    for (let round = 0; round < 6; round += 1) {
      const { events } = playRound(game, spot?.x ?? 0, spot?.z ?? 0);
      const won = events.some((event) => event.kind === 'won');
      outcomes.push(won ? 'won' : events.some((event) => event.kind === 'slipped') ? 'slipped' : 'empty');
      if (won) game.reset();
    }
    expect(outcomes).toEqual(['slipped', 'won', 'slipped', 'won', 'slipped', 'won']);
  });

  it('a near miss lands on the rim inside the glass, clear of the chute and every other capsule', () => {
    const game = new ClawGame({ capsuleY: CAPSULE_Y, random: () => 0.999, colours: 4 });
    for (const [n, spot] of clawCapsuleSpots().entries()) {
      game.reset();
      // Fresh dice state: a slip is allowed again after a reset that followed a win.
      const fresh = new ClawGame({ capsuleY: CAPSULE_Y, random: () => 0.999, colours: 4 });
      const { events } = playRound(fresh, spot.x, spot.z);
      const slipped = events.find((event) => event.kind === 'slipped');
      expect(slipped, `capsule ${n} did not slip`).toBeDefined();
      const capsule = fresh.capsules[n];
      expect(capsule?.state).toBe('pit');
      const x = capsule?.x ?? NaN;
      const z = capsule?.z ?? NaN;
      expect(Math.hypot(x - CLAW_CHUTE_X, z - CLAW_CHUTE_Z)).toBeGreaterThanOrEqual(CLAW_CHUTE_RADIUS + CLAW_PRIZE_RADIUS);
      expect(x - CLAW_PRIZE_RADIUS).toBeGreaterThanOrEqual(CLAW_GLASS_MIN_X);
      expect(x + CLAW_PRIZE_RADIUS).toBeLessThanOrEqual(CLAW_GLASS_MAX_X);
      expect(z - CLAW_PRIZE_RADIUS).toBeGreaterThanOrEqual(CLAW_GLASS_MIN_Z);
      expect(z + CLAW_PRIZE_RADIUS).toBeLessThanOrEqual(CLAW_GLASS_MAX_Z);
      for (const other of fresh.capsules) {
        if (other === capsule) continue;
        expect(Math.hypot(other.x - x, other.z - z), `capsule ${n} landed on capsule ${other.index}`).toBeGreaterThanOrEqual(2 * CLAW_PRIZE_RADIUS - 1e-9);
      }
    }
  });

  it('a drop over the chute closes on nothing, and she can aim again', () => {
    const game = new ClawGame({ capsuleY: CAPSULE_Y, random: () => 0, colours: 4 });
    const { events, phases } = playRound(game, CLAW_CHUTE_X, CLAW_CHUTE_Z);
    expect(events.map((event) => event.kind)).toEqual(['dropped', 'empty', 'ready']);
    expect(phases[phases.length - 1]).toBe('aim');
    expect(game.canDrop).toBe(true);
  });

  it('the pit is laid so nearly every spot she can drop on is in reach of a capsule', () => {
    const spots = clawCapsuleSpots();
    // Every capsule inside the glass, off the chute's wall, and clear of every other.
    for (const [n, spot] of spots.entries()) {
      expect(Math.hypot(spot.x - CLAW_CHUTE_X, spot.z - CLAW_CHUTE_Z)).toBeGreaterThan(CLAW_CHUTE_RADIUS + CLAW_PRIZE_RADIUS);
      expect(spot.x - CLAW_PRIZE_RADIUS).toBeGreaterThanOrEqual(CLAW_GLASS_MIN_X);
      expect(spot.x + CLAW_PRIZE_RADIUS).toBeLessThanOrEqual(CLAW_GLASS_MAX_X);
      for (const other of spots.slice(n + 1)) expect(Math.hypot(other.x - spot.x, other.z - spot.z)).toBeGreaterThan(2 * CLAW_PRIZE_RADIUS);
    }
    let points = 0;
    let inReach = 0;
    for (let x = CLAW_PLAY_MIN_X; x <= CLAW_PLAY_MAX_X + 1e-9; x += 0.02) {
      for (let z = CLAW_PLAY_MIN_Z; z <= CLAW_PLAY_MAX_Z + 1e-9; z += 0.02) {
        points += 1;
        if (spots.some((spot) => Math.hypot(spot.x - x, spot.z - z) <= CLAW_GRAB_REACH)) inReach += 1;
      }
    }
    const share = inReach / points;
    process.stderr.write(`clawGame: ${spots.length} capsules; ${inReach} of ${points} drop points (${(100 * share).toFixed(1)}%) are within ${CLAW_GRAB_REACH} m of one\n`);
    expect(share).toBeGreaterThan(0.9);
  });
});

/**
 * **Every won round opens its capsule, at the frame times a browser really gives (#851).** The
 * reveal's "opened" (the prize, its name, its chime) fired on the frame its capsule's clock
 * crossed `CLAW_REVEAL_OPEN_AT`, and that crossing was found by taking the frame's `dt` back off
 * the clock. In floating point that can land exactly on the threshold, and then no frame crosses:
 * the capsule hopped out, sat closed for its whole reveal, and the round was won with no prize.
 * A browser's frames make it likely rather than freak: they come on a vsync and their stamps are
 * coarsened to 0.1 ms, so the clock's true value often hits 0.5 s exactly (30 frames at 60 Hz),
 * and from there it is a coin toss on the last bit. The same arithmetic could fire it twice, on two
 * frames running. Both were seen in `check:claw-machine-browser`, 3 of 72 wins under a noisy CPU:
 * "in-the-chute", "out-of-the-door", "won", and no "opened"; and "opened" twice, 2 ms apart.
 *
 * Each round here is played on the loop's own `dt` (`core/Loop.ts`: stamps differenced, in
 * seconds, clamped to `MAX_FRAME_DELTA`), the stamps on a 60 or 120 Hz vsync from a seeded phase,
 * coarsened to 0.1 ms, with a seeded share of vsyncs missed as a busy device misses them.
 */
describe('the reveal opens on every win, whatever the frame times (#851)', () => {
  /** A won round on browser-shaped frames: the events it gave. */
  function wonRoundOn(hz: number, missed: number, seed: number): ClawEvent[] {
    const random = seeded(seed);
    const game = new ClawGame({ capsuleY: CAPSULE_Y, random: () => 0, colours: 4 });
    const spot = clawCapsuleSpots()[5];
    const phase = 1000 + random() * 20_000;
    let vsync = Math.floor(random() * 1000);
    const stamp = (n: number): number => Math.round((phase + (n * 1000) / hz) * 10) / 10;
    let last = stamp(vsync);
    const frame = (): readonly ClawEvent[] => {
      vsync += 1;
      while (random() < missed) vsync += 1;
      const now = stamp(vsync);
      const dt = Math.min(Math.max((now - last) / 1000, 0), MAX_FRAME_DELTA);
      last = now;
      return game.update(dt);
    };
    game.aimAt(spot?.x ?? 0, spot?.z ?? 0);
    for (let i = 0; i < 2000 && (Math.abs(game.clawX - (spot?.x ?? 0)) > 1e-6 || Math.abs(game.clawZ - (spot?.z ?? 0)) > 1e-6); i += 1) frame();
    expect(game.drop(), 'Drop refused while aiming').toBe(true);
    const events: ClawEvent[] = [];
    for (let i = 0; i < 20_000 && game.phase !== 'done'; i += 1) for (const event of frame()) events.push({ ...event });
    return events;
  }

  it('opens exactly once, before it is won, on 60 and 120 Hz, steady and missing frames', () => {
    let rounds = 0;
    const unopened: string[] = [];
    for (const hz of [60, 120]) {
      for (const missed of [0, 0.25]) {
        for (let seed = 1; seed <= 150; seed += 1) {
          const kinds = wonRoundOn(hz, missed, seed).map((event) => event.kind);
          rounds += 1;
          const opened = kinds.filter((kind) => kind === 'opened').length;
          if (!kinds.includes('won') || opened !== 1 || kinds.indexOf('opened') > kinds.indexOf('won')) unopened.push(`${hz} Hz, ${missed * 100}% missed, seed ${seed}: ${kinds.join(' ')}`);
        }
      }
    }
    process.stderr.write(`clawGame: ${rounds} won rounds on browser-shaped frames, ${rounds - unopened.length} opened their capsule once before the win\n`);
    expect(unopened.slice(0, 5), `${unopened.length} of ${rounds} rounds did not open exactly once before the win`).toEqual([]);
  });
});
