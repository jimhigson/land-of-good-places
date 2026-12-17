/**
 * **Watches the crowd play in the ball pit** (`npc/activities/ballPitPlay.ts`):
 * stands her beside the pit on a dev server, runs the world on the check clock
 * (`?clock=`), and after every step notes each child's turn in the pit — when
 * it starts, every kick and how many balls it sent, when she is back out —
 * and how long anybody has stood inside the pit's wall.
 *
 *   BASE=http://127.0.0.1:<port> SEED=5 SECONDS=300 [SHOT=/path.png] node scripts/physics/npc-ball-pit.mts
 *
 * With `SHOT`, the world stops at the first kick and the frame is saved.
 * A probe, not a check: it prints what it measured and exits 0, or 1 if a
 * child is found inside the pit with no turn there under way.
 */
import { chromium } from 'playwright-core';
import { launchServedBrowser } from '../lib/devServerSocket.mts';

const BASE = process.env.BASE ?? 'http://127.0.0.1:5173';
const SEED = Number(process.env.SEED ?? 5);
const SECONDS = Number(process.env.SECONDS ?? 300);
const SHOT = process.env.SHOT ?? '';
/** How far from the pit's middle she stands, metres. */
const STAND = Number(process.env.STAND ?? 13);
/** How long a page may take to boot, ms: a loaded machine needs a good while. */
const WAIT = Number(process.env.WAIT_MS ?? 900_000);

const args = ['--mute-audio', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'];
const browser = await launchServedBrowser(chromium, { channel: 'chromium', headless: true, args });
let failed = false;
try {
  const page = await browser.newPage({ viewport: { width: 1100, height: 760 } });
  const errors: string[] = [];
  page.on('pageerror', (error) => errors.push(error.message));
  page.on('console', (message) => {
    if (message.type() === 'error') console.log(`page console error: ${message.text().slice(0, 200)}`);
  });
  /** Waits for the check clock to stop, saying where it is every half minute. */
  const stopped = async (): Promise<void> => {
    const until = Date.now() + WAIT;
    while (Date.now() < until) {
      const state = await page.evaluate(() => (window as any).__checkClock?.state() ?? null).catch(() => null);
      if (state?.stopped) return;
      console.log(`  waiting: clock ${state ? `${state.seconds.toFixed(1)} of ${state.stopAt.toFixed(1)} s, held ${JSON.stringify(state.heldBy)}` : 'not there yet'}`);
      await page.waitForTimeout(30_000);
    }
    throw new Error('the check clock never stopped');
  };

  // Where the pit is on this park: `PIT=x,z` from an earlier run, or asked of the built park.
  const given = (process.env.PIT ?? '').split(',').map(Number);
  let pitAt: { x: number; z: number };
  if (given.length === 2 && given.every(Number.isFinite)) {
    pitAt = { x: given[0]!, z: given[1]! };
  } else {
    await page.goto(`${BASE}/spawn?seed=${SEED}&clock=0.2`, { timeout: WAIT });
    await stopped();
    pitAt = await page.evaluate(() => {
      const group = (window as any).game.world.building.ballPit.group;
      group.updateWorldMatrix(true, false);
      const e = group.matrixWorld.elements;
      return { x: e[12] as number, z: e[14] as number };
    });
  }
  // The wall's foot and the lawn round it, from their owners through the dev server.
  const sizes = async (): Promise<{ wall: number; near: number }> =>
    page.evaluate(async () => {
      const size = await import(/* @vite-ignore */ '/src/world/building/ballPitSize.ts' as string);
      const play = await import(/* @vite-ignore */ '/src/entities/npc/activities/ballPitPlay.ts' as string);
      return { wall: size.BALL_PIT_WALL_FOOT_RADIUS as number, near: play.BALL_PIT_PLAY_NEAR as number };
    });
  const pit = { ...pitAt, wall: 0, near: 0 };
  // She stands on the side of the pit towards the park's middle, facing it.
  const out = Math.hypot(pit.x, pit.z) || 1;
  const stand = { x: pit.x - (pit.x / out) * STAND, z: pit.z - (pit.z / out) * STAND };
  const facing = (Math.atan2(pit.x - stand.x, pit.z - stand.z) * 180) / Math.PI;
  const url = `/spawn?seed=${SEED}&pos=${stand.x.toFixed(1)},${stand.z.toFixed(1)}&facing=${facing.toFixed(0)}`;
  console.log(`park ${SEED}: pit at (${pit.x.toFixed(1)}, ${pit.z.toFixed(1)}); she stands at ${url}`);

  await page.goto(`${BASE}${url}&clock=0.2`, { timeout: WAIT });
  await stopped();
  Object.assign(pit, await sizes());
  await page.evaluate(
    ({ pit, wall, stopAtKick }) => {
      const w = window as any;
      const clock = w.__checkClock;
      const npcs = w.game.world.npcs;
      const log: string[] = [];
      const inside = new Map<number, number>();
      const idleInside = new Map<number, number>();
      const nearNow = new Set<number>();
      const state = { log, firstIn: -1, turns: 0, kicks: 0, ballsKicked: 0, longestInside: 0, longestIdleInside: 0, nearVisits: 0, nearSeconds: 0, strandedAt: [] as string[], lastPhase: [] as string[], stoppedAtKick: false };
      w.__pitProbe = state;
      // Count the balls each kick sends: wrap the pit's own kick.
      const ballPit = w.game.world.building.ballPit;
      const kick = ballPit.kick.bind(ballPit);
      ballPit.kick = (feet: any, forward: any) => {
        const n = kick(feet, forward);
        state.ballsKicked += n;
        return n;
      };
      clock.afterStep = () => {
        const t = clock.state().seconds;
        const characters = npcs.characters;
        for (let i = 0; i < characters.length; i += 1) {
          const play = npcs.wanderDrivers[i]?.ballPit;
          if (!play) continue;
          const phase: string = play.phase;
          const was = state.lastPhase[i] ?? 'none';
          if (phase !== was) {
            log.push(`${t.toFixed(1)} s child ${i}: ${was} -> ${phase}`);
            if (was === 'none') {
              state.turns += 1;
              if (state.firstIn < 0) state.firstIn = t;
            }
            state.lastPhase[i] = phase;
          }
          if (play.kickAt >= 0 && play.kickLanded && !play.__counted) {
            play.__counted = true;
            state.kicks += 1;
            log.push(`${t.toFixed(1)} s child ${i}: kick`);
            if (stopAtKick && !state.stoppedAtKick) {
              state.stoppedAtKick = true;
              clock.stepsWanted = clock.stepsTaken;
            }
          }
          if (play.kickAt < 0) play.__counted = false;
          const p = characters[i].position;
          const r = Math.hypot(p.x - pit.x, p.z - pit.z);
          // On the lawn round it, with no turn under way: where a child may decide to go in.
          const onLawn = phase === 'none' && r >= wall && r <= pit.near;
          if (onLawn) {
            state.nearSeconds += 1 / 60;
            if (!nearNow.has(i)) state.nearVisits += 1;
            nearNow.add(i);
          } else {
            nearNow.delete(i);
          }
          if (r < wall) {
            const since = inside.get(i) ?? t;
            inside.set(i, since);
            state.longestInside = Math.max(state.longestInside, t - since);
            // In the pit with no turn under way: walked in on her route, or left there.
            if (phase === 'none') {
              const idle = idleInside.get(i) ?? t;
              idleInside.set(i, idle);
              state.longestIdleInside = Math.max(state.longestIdleInside, t - idle);
              if (t - idle > 20 && !state.strandedAt.includes(`child ${i}`)) state.strandedAt.push(`child ${i}`);
            } else {
              idleInside.delete(i);
            }
          } else {
            inside.delete(i);
            idleInside.delete(i);
          }
        }
      };
    },
    { pit, wall: pit.wall, stopAtKick: SHOT !== '' },
  );
  await page.evaluate((s) => (window as any).__checkClock.extend(s), SECONDS);
  await stopped();
  const result = await page.evaluate(() => {
    const s = (window as any).__pitProbe;
    return { ...s, at: (window as any).__checkClock.state().seconds };
  });
  if (SHOT) {
    // Two drawn frames of the moment it stopped at.
    await page.evaluate(() => new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(done))), undefined);
    await page.screenshot({ path: SHOT, timeout: WAIT });
    console.log(`screenshot: ${SHOT}`);
  }
  for (const line of result.log) console.log(`  ${line}`);
  console.log(
    `park ${SEED}: ${result.at.toFixed(1)} s of the world; first child in at ${result.firstIn < 0 ? 'never' : `${result.firstIn.toFixed(1)} s`}; ` +
      `${result.turns} turns, ${result.kicks} kicks, ${result.ballsKicked} balls kicked; ` +
      `children came onto the lawn round it ${result.nearVisits} times, ${result.nearSeconds.toFixed(0)} child-seconds there; ` +
      `longest anybody stood inside the wall ${result.longestInside.toFixed(1)} s, ` +
      `with no turn under way ${result.longestIdleInside.toFixed(1)} s; ` +
      `inside with no turn under way for over 20 s: ${result.strandedAt.length === 0 ? 'nobody' : result.strandedAt.join(', ')}`,
  );
  if (result.strandedAt.length > 0) failed = true;
  for (const error of errors) console.log(`page error: ${error}`);
  await page.close();
} finally {
  await browser.close();
}
process.exit(failed ? 1 : 0);
