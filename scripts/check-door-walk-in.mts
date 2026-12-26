/**
 * **`check:door-walk-in` — through every building's door she walks straight in,
 * and nothing holds her** (#1129).
 *
 * ```
 * pnpm run check:served-door-walk-in                                # starts its own server
 * MUTATE=facing pnpm run check:served-door-walk-in                  # walks her the way she faces by then: must go red
 * ```
 *
 * A door's iris opens and the game walks her on into the room
 * (`Game.walkOnThroughDoor`). It used to walk her the way she was facing *by
 * then*, and the key that brought her in is often still held behind the iris:
 * it turned her to the park's bearing, 45 degrees off the room's, and in the
 * Reptile House that is the stall's counter, which held her for up to 7 s.
 *
 * At each door of `World.leavableBuildings`, on a phone, a pet out, the key held
 * from the park until the game takes over: she is sent along the way the door
 * faced her, arrives, and is not {@link HELD_SECONDS} about it. So the walk in
 * is clear of whatever stands there, for her width, as it is played. If she got
 * further in than that by herself, she is left there, not walked back.
 */
import { writeSync } from 'node:fs';
import { chromium } from 'playwright-core';
import { launchServedBrowser } from './lib/devServerSocket.mts';

const BASE = (process.env['CHECK_DOOR_WALK_IN_URL'] ?? 'http://127.0.0.1:5173').replace(/\/$/, '');
const MUTATE = process.env['MUTATE'] ?? '';
if (!['', 'facing'].includes(MUTATE)) throw new Error(`MUTATE=${MUTATE}: the only mutation is 'facing'`);

/** The walk is 1.8 m, 0.3 to 0.5 s; the stuck rescue comes at 1.8 s (`TapNavigator`). Game seconds. */
const HELD_SECONDS = 1.2;
/** How far off the door's own line she may be sent, degrees. */
const OFF_LINE_DEGREES = 5;
/** How short of the spot she may stop, metres: the navigator's own arrival, and a frame. */
const SHORT_M = 0.7;
const DOORS = 5;

let failures = 0;
const say = (ok: boolean, line: string): void => {
  if (!ok) failures += 1;
  writeSync(1, `  ${ok ? '✓' : '✗'} ${line}\n`);
};

const browser = await launchServedBrowser(chromium, { channel: 'chromium', args: ['--mute-audio'] });
try {
  const page = await (await browser.newContext({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true })).newPage();
  await page.goto(`${BASE}/spawn?pos=0,0&seed=5`, { waitUntil: 'domcontentloaded' });
  await page.waitForFunction(() => (window as any).game?.player && !(window as any).game.revealHold?.holding, undefined, { timeout: 300_000 });
  const doors = await page.evaluate((mutate) => {
    const g = (window as any).game;
    const w = window as any;
    const player = g.player;
    const teleportTo = player.teleportTo;
    player.teleportTo = function (...args: unknown[]) {
      teleportTo.apply(this, args);
      w.__put = { x: this.position.x, z: this.position.z, facing: this.facing };
    };
    const walkOn = g.walkOnThroughDoor;
    g.walkOnThroughDoor = function (metres: number, at: any, facing: number) {
      // She lets go on the frame the game takes over: the longest she can hold.
      for (const code of ['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight']) window.dispatchEvent(new KeyboardEvent('keyup', { code, key: code, bubbles: true }));
      w.__walk = null;
      if (mutate === 'facing') walkOn.call(this, metres, player.position, player.facing);
      else walkOn.call(this, metres, at, facing);
      // Not walked: she must be that far in already.
      const p = { x: player.position.x, z: player.position.z };
      const now = g.frameContext.elapsed;
      w.__walk ??= { to: p, from: p, at: p, began: now, ended: now, already: (p.x - at.x) * Math.sin(facing) + (p.z - at.z) * Math.cos(facing), metres };
    };
    const walkFor = g.tapNavigator.walkFor;
    g.tapNavigator.walkFor = function (points: any[], ...rest: unknown[]) {
      w.__walk = { to: { x: points[0].x, z: points[0].z }, from: { x: player.position.x, z: player.position.z }, began: g.frameContext.elapsed, ended: null };
      return walkFor.call(this, points, ...rest);
    };
    const update = g.camera.update;
    g.camera.update = function (...args: unknown[]) {
      const walk = w.__walk;
      if (walk && walk.ended === null && !g.tapNavigator.active) {
        walk.ended = g.frameContext.elapsed;
        walk.at = { x: player.position.x, z: player.position.z };
      }
      return update.apply(this, args);
    };
    return g.world.leavableBuildings.map((each: any) => each.anchor) as string[];
  }, MUTATE);
  say(doors.length >= DOORS, `${doors.length} buildings with a door (${doors.join(', ')}), at least ${DOORS} wanted`);

  for (const door of doors) {
    const keys = await page.evaluate((anchor) => {
      const g = (window as any).game;
      const out = g.world.leavableBuildings.find((each: any) => each.anchor === anchor).building.wayOut();
      if (!out) return null;
      (window as any).__walk = null;
      g.player.teleportTo(out.x, out.y, out.z, out.facing + Math.PI);
      g.camera.snapTo(g.player.position);
      const dx = Math.sin(out.facing + Math.PI);
      const dz = Math.cos(out.facing + Math.PI);
      const right = dx * g.camera.right.x + dz * g.camera.right.z;
      const up = dx * g.camera.forward.x + dz * g.camera.forward.z;
      return [...(Math.abs(right) < 0.38 ? [] : [right > 0 ? 'ArrowRight' : 'ArrowLeft']), ...(Math.abs(up) < 0.38 ? [] : [up > 0 ? 'ArrowUp' : 'ArrowDown'])];
    }, door);
    if (!keys) {
      say(false, `${door}: no door into the park, so its walk in was not measured`);
      continue;
    }
    await page.waitForTimeout(800);
    for (const key of keys) await page.keyboard.down(key);
    const ended = await page.waitForFunction(() => (window as any).__walk?.ended != null, undefined, { timeout: 60_000 }).then(() => true, () => false);
    for (const key of keys) await page.keyboard.up(key);
    if (!ended) {
      say(false, `${door}: she was never walked in, or never finished, in 60 s (${await page.evaluate(() => JSON.stringify((window as any).__walk))})`);
      break;
    }
    const seen = await page.evaluate(() => {
      const w = window as any;
      return { put: w.__put, walk: w.__walk, pets: w.game.parade.companions.length };
    });
    const { put, walk, pets } = seen;
    if (walk.already !== undefined) {
      say(walk.already >= walk.metres, `${door}: ${pets} pet(s) out, not walked, being ${walk.already.toFixed(2)} m in already (${walk.metres} wanted)`);
    }
    const way = Math.atan2(walk.to.x - put.x, walk.to.z - put.z) - put.facing;
    const off = Math.abs((Math.atan2(Math.sin(way), Math.cos(way)) * 180) / Math.PI);
    const seconds = walk.ended - walk.began;
    const short = Math.hypot(walk.at.x - walk.to.x, walk.at.z - walk.to.z);
    const drift = Math.hypot(walk.from.x - put.x, walk.from.z - put.z);
    if (walk.already === undefined) say(
      pets > 0 && off <= OFF_LINE_DEGREES && seconds <= HELD_SECONDS && short <= SHORT_M,
      `${door}: ${pets} pet(s) out, drifted ${drift.toFixed(2)} m behind the iris, sent ${off.toFixed(0)} degrees off the door's line (${OFF_LINE_DEGREES} allowed), ` +
        `there in ${seconds.toFixed(2)} s (${HELD_SECONDS}), ${short.toFixed(2)} m short (${SHORT_M})`,
    );
    // Out again by its own door, so the next one starts from the park.
    await page.waitForFunction(() => (window as any).game.doorShot === null, undefined, { timeout: 30_000 });
    await page.evaluate(async (anchor) => {
      const { building } = (window as any).game.world.leavableBuildings.find((each: any) => each.anchor === anchor);
      await new Promise<void>((resolve) => {
        const leave = (): void => {
          if (!building.leaveNow(() => resolve())) setTimeout(leave, 200);
        };
        leave();
      });
    }, door);
    await page.waitForFunction(() => (window as any).game.doorShot === null, undefined, { timeout: 30_000 });
  }
} finally {
  await browser.close();
}
writeSync(1, failures ? `check:door-walk-in: ${failures} FAILED\n` : 'check:door-walk-in: ok\n');
process.exit(failures ? 1 : 0);
