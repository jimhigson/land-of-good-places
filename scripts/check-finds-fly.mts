/**
 * **`check:finds-fly` — whatever she finds flies to the Cute-o-dex, and nothing stops for it**, in a real browser. Jim,
 * 31 Dec 2026: *"putting an item into cute-o-dex holds up gameplay a bit too much - let's make it more like the repeated
 * item entries, where it just animates an icon onto the cute-o-dex item without a modal, then later the player can go to
 * it to see the item"*.
 *
 * 1. at **every stall in the castle's mall and the key ring stand**, with real presses: what she takes flies to the book's
 *    button, whose number goes up by one as it lands; the book never opens and the park is never paused;
 * 2. **walking**, five finds at once (a flower, a hat, a book, a secret and a selfie): all five fly, and she walks on as she did;
 * 3. **on a ride and in a mini-game** nothing opens either, and what she found there flies once the button is back;
 * 4. after a **reload** the number and what is new are as they were; the book opens at a new thing, says "New!" on every
 *    one of them and on nothing else, and once she has looked at them, says it no more, after another reload too.
 *
 * What a save from before says is new (nothing) is `test/store/collect-repeat.test.ts`'s; a selfie's own find is
 * `check:selfie`'s and an invited pet's `check:invite-pets`'.
 *
 * `FINDS_BREAK=opens` opens the book for a find, `FINDS_BREAK=pauses` pauses the park while one flies, `FINDS_BREAK=lost`
 * lets none fly, `FINDS_BREAK=forgets` forgets what is new before the reload; each must turn this red.
 */
import { chromium, type Page } from 'playwright-core';
import { launchServedBrowser } from './lib/devServerSocket.mts';
import { flown, watchFlights } from './lib/flights.mts';
import { SHOP_UNITS } from '../src/world/building/layout.ts';
import { CANONICAL_PARK_SEED } from '../src/world/parkSeedPool.ts';

const BASE = (process.env.CHECK_FINDS_FLY_URL ?? 'http://127.0.0.1:5173').replace(/\/$/, '');
const BREAK = process.env.FINDS_BREAK ?? '';
const BOOT_MS = 240_000;
/** A find's own moment (an egg hatching, a floss eaten) and its flight, on a slow machine. */
const FLY_MS = 90_000;

const failures: string[] = [];
const expect = (good: boolean, what: string): void => {
  if (good) console.log(`  ok  ${what}`);
  else {
    failures.push(what);
    console.error(`  FAIL ${what}`);
  }
};

interface Watch {
  opened: number;
  paused: number;
  frames: number;
}

const browser = await launchServedBrowser(chromium, { headless: true, draws: 'when pictured', args: process.platform === 'darwin' ? ['--use-angle=metal'] : [] });
try {
  const context = await browser.newContext({ viewport: { width: 1000, height: 700 } });
  const page = await context.newPage();
  const errors: string[] = [];
  page.on('pageerror', (error) => errors.push(error.message));
  await watchFlights(page);

  /** The park at `path`, ready to be played, every frame of it watched. */
  const open = async (path: string): Promise<void> => {
    await page.goto(`${BASE}${path}${path.includes('?') ? '&' : '?'}seed=${CANONICAL_PARK_SEED}`);
    await ready();
  };
  const ready = async (): Promise<void> => {
    await page.waitForFunction(() => (window as any).game?.world && !(window as any).game.revealHold.holding, null, { timeout: BOOT_MS });
    await page.evaluate(async (broken) => {
      const { game } = window as any;
      const state = '/src/state/index.ts';
      const { gameStore } = await import(state);
      (window as any).store = gameStore;
      const dex = game.cuteODex;
      if (broken === 'opens') dex.fly = () => (dex.flights.shift(), dex.openBook());
      if (broken === 'lost') dex.fly = () => {};
      if (broken === 'pauses') {
        const fly = dex.fly.bind(dex);
        dex.fly = () => (fly(), gameStore.setPaused(true), setTimeout(() => gameStore.setPaused(false), 600));
      }
      const watch = ((window as any).watch = { opened: 0, paused: 0, frames: 0 });
      const look = (): void => {
        watch.frames += 1;
        if (dex.isOpen) watch.opened += 1;
        if (gameStore.get().paused) watch.paused += 1;
        requestAnimationFrame(look);
      };
      look();
    }, BREAK);
  };
  const watched = (): Promise<Watch> =>
    page.evaluate(() => {
      const { watch } = window as any;
      const was = { ...watch };
      watch.opened = watch.paused = watch.frames = 0;
      return was;
    });
  const number = (): Promise<number> => page.evaluate(() => Number(document.querySelector('.pill-count')?.textContent));
  const undisturbed = (seen: Watch): boolean => seen.frames > 0 && seen.opened === 0 && seen.paused === 0;
  const told = (seen: Watch): string => `the book open for ${seen.opened} and the park paused for ${seen.paused} of ${seen.frames} frames`;

  /** Presses E until the stall has given her something new, and waits for it to land. */
  const take = async (where: string): Promise<void> => {
    const before = await number();
    await page.waitForFunction(() => (window as any).game.world.stallView !== null || (window as any).game.selection.actions.length > 0, null, { timeout: FLY_MS });
    await watched();
    const had = await page.evaluate(() => Object.keys((window as any).store.get().collection).length);
    for (let press = 0; press < 20; press += 1) {
      await page.keyboard.press('KeyE', { delay: 60 });
      await page.waitForTimeout(500);
      if ((await page.evaluate(() => Object.keys((window as any).store.get().collection).length)) > had) break;
    }
    await page.waitForFunction(() => (window as any).landed.length > 0 && !(window as any).game.player.riding, null, { timeout: BREAK === '' ? FLY_MS : 20_000 }).catch(() => {});
    const flew = BREAK === 'lost' ? [] : await flown(page, 600, 20_000);
    const seen = await watched();
    const after = await number();
    // The first key ring is a secret as well.
    const finds = new Set(flew).size;
    expect(finds > 0 && after === before + finds && undisturbed(seen), `${where}: [${flew.join(', ')}] flew, the number ${before} → ${after}; ${told(seen)}`);
    if (seen.opened > 0) await page.evaluate(() => (window as any).game.cuteODex.close());
  };

  console.log(`check:finds-fly — ${BASE}, seed ${CANONICAL_PARK_SEED}${BREAK ? `, broken: ${BREAK}` : ''}`);
  await open('/keychain-stall');
  await take('the key ring stand');

  await open(`/castle?deck=${SHOP_UNITS[0]!.deck}`);
  for (const { id } of SHOP_UNITS) {
    // The T-shirt stall gives her a drawing of her own, which is no find.
    if (id === 'shirt') continue;
    const there = await page.evaluate((unit) => {
      const { game } = window as any;
      const { shops } = game.world.building;
      const stand = game.world.shopStands().find((one: any) => one.id === unit) ?? shops.stall(unit)?.unit;
      if (!shops.stall(unit)) return false;
      const zone = game.world.interactZones().find((one: any) => one.id.includes(unit));
      if (zone) game.player.position.set(zone.standX, game.player.position.y, zone.standZ);
      game.shopping.openShopById(unit);
      return stand !== undefined || zone !== undefined;
    }, id);
    if (!there) {
      expect(false, `${id}: there is no such stall`);
      continue;
    }
    await take(id);
    await page.waitForTimeout(700);
  }

  // Walking, five at once.
  await open('/spawn?pos=0,30');
  await flown(page, 300);
  await page.keyboard.down('KeyD');
  await page.waitForTimeout(700);
  const finds = ['flower.blue', 'hat.crown', 'book', 'secret', 'selfie'];
  const pace = await page.evaluate(async () => {
    const { game, store } = window as any;
    const [ui, books, shop] = ['/src/state/index.ts', '/src/world/library/readBooks.ts', '/src/world/building/shops/catalogue.ts'];
    const { discoverSecret, grantSelfie, SECRETS } = await import(ui);
    const { markBookRead } = await import(books);
    const { shopItem } = await import(shop);
    const { BOOKS } = await import(/* @vite-ignore */ String('/src/world/library/books.ts'));
    const speedOver = async (ms: number): Promise<number> => {
      let far = 0;
      let last = game.player.position.clone();
      const from = performance.now();
      while (performance.now() - from < ms) {
        await new Promise((done) => requestAnimationFrame(done));
        far += game.player.position.distanceTo(last);
        last = game.player.position.clone();
      }
      return (far / (performance.now() - from)) * 1000;
    };
    const before = await speedOver(700);
    store.collectFlower('blue');
    store.buy({ ...shopItem('hat.crown'), price: 0 });
    markBookRead(BOOKS[0]);
    discoverSecret(SECRETS[0].id);
    grantSelfie('selfie.parkSign');
    return { before, during: await speedOver(1500) };
  });
  await page.keyboard.up('KeyD');
  const walkFlew = BREAK === 'lost' ? [] : await flown(page);
  const walkSeen = await watched();
  expect(new Set(walkFlew).size === finds.length && undisturbed(walkSeen), `walking: [${walkFlew.join(', ')}] flew; ${told(walkSeen)}`);
  // Uphill or round a bush she is slower; stood still she is not walking.
  expect(pace.before > 1 && pace.during > pace.before * 0.5, `walking: at ${pace.before.toFixed(1)} m/s before and ${pace.during.toFixed(1)} m/s as they flew`);
  const kept = await page.evaluate(() => Object.values((window as any).store.get().collection).filter((one: any) => one.fresh).map((one: any) => one.id as string));
  const numberBefore = await number();

  // Reload.
  await page.waitForTimeout(500);
  if (BREAK === 'forgets') await page.evaluate(() => ((window as any).store.seenInBook(Object.keys((window as any).store.get().collection)), (window as any).game.saveSystem.flush()));
  await page.reload();
  await ready();
  const back = await page.evaluate(() => Object.values((window as any).store.get().collection).filter((one: any) => one.fresh).map((one: any) => one.id as string));
  const numberAfter = await number();
  expect(kept.length >= finds.length && back.sort().join() === kept.sort().join(), `after a reload what is new is what was: [${back.join(', ')}], and was [${kept.join(', ')}]`);
  expect(numberAfter === numberBefore, `after a reload the number is ${numberAfter}, and was ${numberBefore}`);

  // The book, opened until nothing in it is new.
  const everNew = new Set<string>();
  let openings = 0;
  for (; openings < finds.length + 2; openings += 1) {
    const left = await page.evaluate(() => Object.values((window as any).store.get().collection).filter((one: any) => one.fresh).map((one: any) => one.id as string));
    if (left.length === 0) break;
    await page.keyboard.press('KeyC');
    await page.waitForFunction(() => (window as any).game.cuteODex.shelfProbe()?.ready(), null, { timeout: BOOT_MS });
    await page.waitForTimeout(900);
    const shown = await page.evaluate(() => {
      const dex = (window as any).game.cuteODex;
      const ids = dex.cubbies.map((cubby: any) => cubby.entry.id as string);
      const probe = dex.shelfProbe();
      const at = probe.openingRect(dex.selectedId);
      const { top, bottom } = probe.geometry();
      return { chosen: dex.selectedId as string, marked: ids.filter((id: string) => probe.cubby(id)?.fresh), inView: at !== null && at.y >= top && at.y + at.h <= bottom };
    });
    shown.marked.forEach((id: string) => everNew.add(id));
    expect(shown.marked.sort().join() === left.sort().join() && left.includes(shown.chosen) && shown.inView, `opened, it is at ${shown.chosen}${shown.inView ? '' : ', off the screen'}, and "New!" is on [${shown.marked.join(', ')}]`);
    await page.keyboard.press('KeyC');
    await page.waitForFunction(() => !(window as any).game.cuteODex.isOpen);
  }
  expect(openings > 0 && openings <= finds.length, `all of it looked at in ${openings} goes`);
  await page.evaluate(() => (window as any).game.saveSystem.flush());
  await page.reload();
  await ready();
  const still = await page.evaluate(() => Object.values((window as any).store.get().collection).filter((one: any) => one.fresh).length);
  expect(still === 0, `and after another reload ${still} are new`);

  // On a ride, and in a mini-game.
  for (const [path, on] of [
    ['/skyride', () => (window as any).game?.world?.coaster?.isRiding === true],
    ['/keeb-kerb?level=1', () => (window as any).game?.miniGames?.phase === 'play'],
  ] as const) {
    await open(path);
    await page.waitForFunction(on, null, { timeout: BOOT_MS });
    await page.waitForTimeout(500);
    await watched();
    await page.evaluate(() => (Reflect.deleteProperty((window as any).store.get().collection, 'flower.red'), (window as any).store.collectFlower('red')));
    await page.waitForTimeout(2500);
    const during = await watched();
    const buttonThere = await page.evaluate(() => document.querySelector('.pill--dex')!.checkVisibility({ visibilityProperty: true, opacityProperty: true }));
    const early = await page.evaluate(() => (window as any).landed.length as number);
    expect(during.opened === 0 && (path !== '/skyride' || during.paused === 0) && early > 0 === buttonThere, `${path}: ${told(during)}; the button is ${buttonThere ? 'there, and it flew' : 'not there, and it waits'}`);
    if (path !== '/skyride' || buttonThere) continue;
    await page.evaluate(() => (window as any).game.world.coaster.endRide());
    const flew = BREAK === 'lost' ? [] : await page.waitForFunction(() => (window as any).landed.length > 0, null, { timeout: FLY_MS }).then(() => flown(page), () => []);
    expect(flew.includes('flower.red'), `${path}: off it, [${flew.join(', ')}] flew`);
  }
  expect(errors.length === 0, `no page errors${errors.length ? `: ${errors.slice(0, 3).join(' | ')}` : ''}`);
} catch (error) {
  failures.push(`stopped there — ${String(error).split('\n')[0]}`);
  console.error(`  FAIL ${failures.at(-1)}`);
} finally {
  await browser.close();
}
if (failures.length > 0) {
  console.error(`check:finds-fly FAILED — ${failures.length} problem(s)`);
  process.exit(1);
}
console.log('check:finds-fly OK');
