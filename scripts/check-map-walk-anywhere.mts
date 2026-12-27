/**
 * **`check:map-walk-anywhere` — a tap on the park map walks her there, wherever
 * in the park it is.** Jim, 26 December 2026: *"on the map a lot of places when
 * tapped say unable to walk there. There should be almost nowhere that's not
 * walkable"*. 55% of the park was refused from the middle of it.
 *
 * ```
 * pnpm run check:served-map-walk-anywhere                      # starts its own server
 * MUTATE=refuse pnpm run check:served-map-walk-anywhere        # the fault it had, floors asked for at her own height: must go red
 * MUTATE=no-walk pnpm run check:served-map-walk-anywhere       # nobody sets off: must go red
 * ```
 *
 * On every park shipped (`parks/manifest.json`), from the middle, its highest ground:
 *
 * 1. **the map's own tap** (`ParkMap.pickAt`) on a {@link GRID} m grid over all
 *    of it, with the walk caught as she would set off: refused, sent where no
 *    way leads, and stopping short of the finger are each only
 *    a very small share. A tap on something used (a ride, a shop, a building's
 *    door) counts as taken and is not measured for distance. Controls: a spot
 *    outside the park is refused, and her own is not;
 * 2. **real taps, really walked**, one after another to spots spread over the
 *    park, her position at the end measured from the finger, with a slow phone's
 *    share of route-finding a frame ({@link SLOW_ROUTES_MS}): the long ones take
 *    seconds to answer, and she must not give up meanwhile.
 *
 * Not covered, said on every run: taps from inside a building (`check:map-indoors`).
 */
import { readFileSync, writeSync } from 'node:fs';
import { chromium } from 'playwright-core';
import { launchServedBrowser } from './lib/devServerSocket.mts';

const BASE = (process.env['CHECK_MAP_WALK_ANYWHERE_URL'] ?? 'http://127.0.0.1:5173').replace(/\/$/, '');
const MUTATE = process.env['MUTATE'] ?? '';
if (!['', 'refuse', 'no-walk'].includes(MUTATE)) throw new Error(`MUTATE=${MUTATE}: the mutations are 'refuse' and 'no-walk'`);

const GRID = 2;
/** Shares of the park, per cent. */
const REFUSED_PERCENT = 0.5;
const NO_WAY_PERCENT = 0.5;
/** Further than {@link SHORT_M} from the finger: only beside the railway, which nobody walks on. */
const SHORT_M = 2;
const SHORT_PERCENT = 2;
const WALKS = 12;
/** The navigator's own arrival, a stride, and the middle of a cell. */
const ARRIVED_M = 1.2;
/** Route-finding a frame while she walks, milliseconds: a tenth of the game's own. */
const SLOW_ROUTES_MS = 0.2;
const WALK_WORLD_SECONDS = 90;

let failures = 0;
const say = (ok: boolean, line: string): void => {
  if (!ok) failures += 1;
  writeSync(1, `  ${ok ? '✓' : '✗'} ${line}\n`);
};

const seeds = Object.keys((JSON.parse(readFileSync(new URL('../parks/manifest.json', import.meta.url), 'utf8')) as { seeds: object }).seeds).map(Number);
if (seeds.length === 0) throw new Error('parks/manifest.json has no parks, so this measured nothing');
process.stderr.write('check:map-walk-anywhere: taps made from inside a building are not measured here (check:map-indoors).\n');

const browser = await launchServedBrowser(chromium, { channel: 'chromium', args: ['--mute-audio'] });
try {
  for (const seed of seeds) {
    const page = await (await browser.newContext({ viewport: { width: 900, height: 900 } })).newPage();
    await page.goto(`${BASE}/spawn?pos=0,0&seed=${seed}&clock=1`, { waitUntil: 'domcontentloaded' });
    await page.waitForFunction(() => (window as any).game?.player && !(window as any).game.revealHold?.holding && (window as any).__checkClock.stopped, undefined, { timeout: 300_000 });
    const seen = await page.evaluate(async ({ grid, mutate, walks, routesMs }) => {
      const w = window as any;
      const g = w.game;
      const paths = ['/src/world/boundary.ts', '/src/world/terrain.ts'] as const;
      const { PARK_BOUNDARY: edge } = await import(paths[0]);
      const { terrainHeight } = await import(paths[1]);
      const { map, nav, her, commit } = { map: g.parkMap, nav: g.tapNavigator, her: g.player.position, commit: g.selection.commitZone };
      map.openMap();
      const { walkOn } = nav;
      const { pickAt, showRefusal } = map;
      let got: any = null;
      if (mutate === 'refuse') {
        map.pickAt = function (px: number, py: number, ...rest: number[]) {
          const [x, z] = this.canvasToPlane(px, py);
          if (nav.navGrid.isOpenAt(x, z, her.y)) pickAt.call(this, px, py, ...rest);
          else this.showRefusal(0, 0, 'mutation');
        };
      }
      const tap = (x: number, z: number): any => {
        got = null;
        const [px, py] = map.planeToCanvas(x, z);
        map.pickAt(px, py, 0, 0);
        return got;
      };
      map.showRefusal = () => { got = { kind: 'refused' }; };
      g.selection.commitZone = () => { got = { kind: 'used' }; };
      nav.walkOn = (x: number, y: number, z: number) => { got = { kind: 'walk', x, y, z }; };
      // Laid now, so that no tap waits for it.
      nav.navGrid.canReach(her.x, her.z, her.y, her.x, her.z, her.y);
      const out = { points: 0, refused: 0, used: 0, noWay: 0, silent: 0, short: 0, most: 0, walk: [] as { x: number; z: number; toX: number; toZ: number }[], outside: '', own: '' };
      const reach = Math.ceil(edge.maxRadius);
      out.outside = tap(reach + 40, 0)?.kind ?? 'nothing';
      const spots: { x: number; z: number; toX: number; toZ: number }[] = [];
      for (let x = -reach; x <= reach; x += grid) {
        for (let z = -reach; z <= reach; z += grid) {
          if (!edge.contains(x, z)) continue;
          out.points += 1;
          const went = tap(x, z);
          if (!went) out.silent += 1;
          else if (went.kind === 'refused') out.refused += 1;
          else if (went.kind === 'used') out.used += 1;
          else {
            // A door's height is its building's, metres off its step on a slope; the route takes the ground there.
            const way = (y: number): boolean => nav.navGrid.canReach(her.x, her.z, her.y, went.x, went.z, y);
            if (!way(went.y) && !way(terrainHeight(went.x, went.z))) out.noWay += 1;
            const [px, py] = map.planeToCanvas(x, z);
            // On a picture she is sent to its door, however far.
            if (map.buildingTapped(px, py, x, z) || map.pictures.some((each: any) => each.silhouette.contains(px, py, 12))) continue;
            const off = Math.hypot(went.x - x, went.z - z);
            if (off > 2) out.short += 1;
            out.most = Math.max(out.most, off);
            spots.push({ x, z, toX: went.x, toZ: went.z });
          }
        }
      }
      // The furthest from each other, begun with the furthest from her: the far parts of the park.
      let from: { x: number; z: number }[] = [{ x: her.x, z: her.z }];
      while (out.walk.length < walks && spots.length > 0) {
        let best = spots[0]!;
        let far = -1;
        for (const s of spots) {
          const d = Math.min(...from.map((f) => Math.hypot(f.x - s.x, f.z - s.z)));
          if (d > far) { far = d; best = s; }
        }
        out.walk.push(best);
        from = [...from, best];
      }
      const mine = tap(her.x, her.z);
      out.own = mine?.kind ?? 'nothing';
      map.showRefusal = showRefusal;
      g.selection.commitZone = commit;
      nav.routes.budgetMs = routesMs;
      nav.walkOn = mutate === 'no-walk' ? () => undefined : walkOn;
      return out;
    }, { grid: GRID, mutate: MUTATE, walks: WALKS, routesMs: SLOW_ROUTES_MS });

    const share = (count: number): string => `${count} (${((100 * count) / seen.points).toFixed(2)}%)`;
    writeSync(1, `park ${seed}: ${seen.points} taps, ${seen.used} on something she uses\n`);
    say(seen.points > 1000 && seen.outside === 'refused' && seen.own !== 'refused', `controls: ${seen.points} points; outside the park ${seen.outside}, her own spot ${seen.own}`);
    say((100 * (seen.refused + seen.silent)) / seen.points <= REFUSED_PERCENT, `refused ${share(seen.refused)}, answered by nothing ${share(seen.silent)} (${REFUSED_PERCENT}% allowed)`);
    say((100 * seen.noWay) / seen.points <= NO_WAY_PERCENT, `sent where no way leads ${share(seen.noWay)} (${NO_WAY_PERCENT}% allowed)`);
    say((100 * seen.short) / seen.points <= SHORT_PERCENT, `sent more than ${SHORT_M} m from the finger ${share(seen.short)} (${SHORT_PERCENT}% allowed), ${seen.most.toFixed(1)} m the most`);

    let walked = 0;
    const lines: string[] = [];
    for (const spot of seen.walk) {
      const began = await page.evaluate(({ x, z }) => {
        const w = window as any;
        const { game } = w;
        if (!game.parkMap.open) game.parkMap.openMap();
        const canvas = game.parkMap.canvas as HTMLCanvasElement;
        const at = game.parkMap.clientPointOf(x, z);
        const init = { pointerId: 81, pointerType: 'mouse', isPrimary: true, clientX: at.x, clientY: at.y, bubbles: true };
        canvas.dispatchEvent(new PointerEvent('pointerdown', init));
        canvas.dispatchEvent(new PointerEvent('pointerup', init));
        return { x: game.player.position.x, z: game.player.position.z };
      }, spot);
      let end = { x: began.x, z: began.z, walking: true };
      for (let seconds = 0; seconds < WALK_WORLD_SECONDS && (end.walking || seconds < 3); seconds += 1) {
        await page.evaluate(() => (window as any).__checkClock.extend(1));
        await page.waitForFunction(() => (window as any).__checkClock.stopped, undefined, { timeout: 120_000 });
        end = await page.evaluate(() => {
          const { player, tapNavigator } = (window as any).game;
          return { x: player.position.x, z: player.position.z, walking: tapNavigator.isNavigating as boolean };
        });
      }
      const off = Math.hypot(end.x - spot.toX, end.z - spot.toZ);
      if (!end.walking && off <= ARRIVED_M) walked += 1;
      else lines.push(`from (${began.x.toFixed(0)}, ${began.z.toFixed(0)}) to (${spot.x}, ${spot.z}): ${end.walking ? 'still walking' : 'stopped'} ${off.toFixed(1)} m off`);
    }
    say(seen.walk.length === WALKS && walked === WALKS, `walked to the end of ${walked} of ${seen.walk.length} taps spread over the park${lines.length ? `; not: ${lines.join('; ')}` : ''}`);
    await page.context().close();
  }
} finally {
  await browser.close();
}
writeSync(1, failures ? `check:map-walk-anywhere: ${failures} FAILED\n` : 'check:map-walk-anywhere: ok\n');
process.exit(failures ? 1 : 0);
