/**
 * **Whatever she opens before the model it is drawn with is here, opens when it is.**
 *
 * ```
 * pnpm run check:served-late-held                          # serves the game itself
 * CHECK_LATE_HELD_URL=http://127.0.0.1:5953 pnpm run check:late-held
 * ```
 *
 * The park opens without some models (`src/world/laterParts.ts`). In a real
 * browser, each of them is held back while she opens everything that is drawn
 * with one — a book's pictures, the rooms, what she wears, carries and is
 * followed by, the pictures in the Cute-o-dex, on chips and on the map, her
 * wardrobe, a selfie, a wild pet's invitation, Keeb-Kerb's dinner — and is let
 * go some seconds later. Nothing may throw, and everything must be there in the
 * end. Then she comes back to a save that has all of it on, straight into a
 * room that needs it too, with every one of them slow again.
 *
 * The first is held on the network. For the rest the parts are taken away again
 * in the page: what draws with one can only get it from its part, which is what
 * the types hold (`core/modelFile.ts`' `ModelFile`), so that is the same to it.
 */
import { basename } from 'node:path';
import { chromium, type Page } from 'playwright-core';
import { launchServedBrowser } from './lib/devServerSocket.mts';
import { CANONICAL_PARK_SEED } from '../src/world/parkSeedPool.ts';
import { LATER_PARTS } from '../src/world/laterParts.ts';
import { BOOKS } from '../src/world/library/books.ts';

const BASE = (process.env.CHECK_LATE_HELD_URL ?? 'http://127.0.0.1:5173').replace(/\/$/, '');
const SOON_MS = 240_000;
const HELD_MS = 3_000;
/** Late, and hers: one of each kind of thing that is drawn with a late model. */
const HERS = ['balloon.dalmatian', 'balloon.snake', 'hat.snake', 'pet.snakeMint', 'toy.noodlePlush'] as const;

const late = new Set(LATER_PARTS.flatMap((part) => part.files).map((file) => basename(file)));
const cast = BOOKS.map((book) => ({ id: book.id, models: [book.titlePicture, ...book.pages.map((page) => page.picture)].flatMap((picture) => picture.cast.map((actor) => actor.model as string)) }));
const tale = cast.find(({ models }) => models.includes('tortoise'));
const balloons = cast.find(({ models }) => models.includes('balloon'));
if (late.size < 4 || !tale || !balloons) throw new Error(`control: ${late.size} late models, and books with a tortoise and a balloon in: ${tale?.id}, ${balloons?.id}`);

const problems: string[] = [];
const say = (ok: boolean, what: string): void => {
  console.log(`${ok ? 'ok  ' : 'FAIL'} ${what}`);
  if (!ok) problems.push(what);
};

/* eslint-disable @typescript-eslint/no-explicit-any */
type Held = Window & { game: any; held: { hold(): Promise<void>; release(): void; opened: () => boolean; missing: () => string; import(path: string): Promise<any> } };

const browser = await launchServedBrowser(chromium, { args: ['--mute-audio', ...(process.platform === 'darwin' ? ['--use-angle=metal', '--ignore-gpu-blocklist'] : [])] });
try {
  const context = await browser.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 1, serviceWorkers: 'block' });
  const page = await context.newPage();
  const errors: string[] = [];
  page.on('pageerror', (error) => errors.push(String(error)));
  page.on('console', (message) => {
    if (message.type() === 'error') errors.push(message.text());
  });

  let letGo = (): void => undefined;
  let gate = Promise.resolve();
  const holdTheNetwork = (): void => void (gate = new Promise((resolve) => (letGo = resolve)));
  const asked = new Set<string>();
  await page.route(
    (url) => late.has(basename(url.pathname)) && !url.search.includes('url'),
    async (route) => {
      asked.add(basename(new URL(route.request().url()).pathname));
      await gate;
      await route.continue();
    },
  );
  await page.addInitScript(() => {
    (window as unknown as Held).held = {
      import: (path) => import(/* @vite-ignore */ path),
      opened: () => false,
      missing: () => '',
      release: () => undefined,
      async hold() {
        const { LATER_PARTS: parts } = await this.import('/src/world/laterParts.ts');
        const open = new Promise<void>((resolve) => (this.release = resolve));
        for (const part of parts) {
          const own = part.value;
          part.value = null;
          part.load = () => open.then(() => ((part.value = own), own));
          void open.then(() => {
            part.value = own;
            delete part.load;
          });
        }
      },
    };
  });
  const inThePark = (): Promise<unknown> =>
    page.waitForFunction(
      () => {
        const { game } = window as unknown as Held;
        return game?.parkWarmup !== undefined && document.querySelector<HTMLElement>('#ui-root')?.style.visibility !== 'hidden' && !game.transitions.wiping;
      },
      null,
      { timeout: SOON_MS },
    );

  /** Opens it with everything late held back, and sees that it is there once they are let go. */
  async function opens(what: string, open: (page: Page) => Promise<unknown>, { network = false } = {}): Promise<void> {
    const before = errors.length;
    // Not the last one's answer: a slow page is asked before `open` has given its own.
    await page.evaluate(() => void ((window as unknown as Held).held.opened = () => false));
    if (!network) await page.evaluate(() => (window as unknown as Held).held.hold());
    await open(page);
    await page.waitForTimeout(HELD_MS);
    const early = await page.evaluate(() => (window as unknown as Held).held.opened());
    say(!early, `control: ${what}: not there while what it is drawn with is held back`);
    if (network) letGo();
    else await page.evaluate(() => (window as unknown as Held).held.release());
    const there = await page
      .waitForFunction(() => (window as unknown as Held).held.opened(), null, { timeout: network ? SOON_MS : 60_000 })
      .then(() => true, () => false);
    await page.waitForTimeout(300);
    const missing = there ? '' : await page.evaluate(() => (window as unknown as Held).held.missing());
    say(there, `${what}: there in the end${missing && ` (missing: ${missing})`}`);
    say(errors.length === before, `${what}: nothing thrown${errors.length > before ? `: ${errors[before]!.slice(0, 300)}` : ''}`);
  }
  const outside = async (): Promise<void> => {
    await page.evaluate(() => (window as unknown as Held).game.enterDebugSpawn(0, 60));
    await inThePark();
  };

  holdTheNetwork();
  await page.goto(`${BASE}/spawn?pos=0,60&seed=${CANONICAL_PARK_SEED}`);
  await inThePark();

  // ---- books: their pictures are painted once, so nothing may be missing from one
  const book = (id: string) => (at: Page): Promise<unknown> =>
    at.evaluate((which) => {
      const { game, held } = window as unknown as Held;
      held.opened = () => {
        const faces = game.bookReader.facesPainted();
        return faces.length > 0 && faces.every((face: unknown) => face !== null);
      };
      game.bookReader.openBook(which);
    }, id);
  const shut = (): Promise<unknown> => page.evaluate(() => (window as unknown as Held).game.bookReader.close());
  await opens(`the book ${tale.id}, with a tortoise in`, book(tale.id), { network: true });
  await shut();
  await page.waitForFunction(async () => (await (window as unknown as Held).held.import('/src/world/laterParts.ts')).LATER_PARTS.every((part: any) => part.loaded !== null), null, { timeout: SOON_MS });

  // ---- what is hers
  await opens('her balloons, snake hat, glasses, pet snake and plush', (at) =>
    at.evaluate(async (ids) => {
      const { game, held } = window as unknown as Held;
      const { gameStore } = await held.import('/src/state/index.ts');
      const { shopItem } = await held.import('/src/world/building/shops/catalogue.ts');
      gameStore.earn(500);
      for (const id of ids) gameStore.buy({ ...shopItem(id), price: 0 });
      const uid = (id: string): string => gameStore.get().inventory.find((one: any) => one.id === id).uid;
      gameStore.setGlasses('heart');
      game.player.rebuildModel?.();
      gameStore.setWornHat(uid('hat.snake'));
      const drawn = (name: string): boolean => {
        const root = game.engine.scene.getObjectByName(name);
        return root !== undefined && root.children.length > 0;
      };
      const all = ['balloon.dalmatian', 'balloon.snake', 'hat.snake', `parade:${uid('pet.snakeMint')}`, 'toy.noodlePlush'];
      held.missing = () => all.filter((name) => !drawn(name)).join(', ');
      held.opened = () => held.missing() === '';
    }, HERS),
  );
  await opens(`the book ${balloons.id}, with a balloon in and her in what she has on`, book(balloons.id));
  await shut();

  // ---- pictures of things: chips, the bag, the panel, the map and the Cute-o-dex are all this one
  await opens('the pictures of things: a balloon, a hat, a pet and its head, glasses, and her in all of it', (at) =>
    at.evaluate(async (ids) => {
      const { held } = window as unknown as Held;
      const { thingIcon, catalogueThing } = await held.import('/src/ui/thingIcon.ts');
      const { gameStore } = await held.import('/src/state/index.ts');
      const { kidLookOf } = await held.import('/src/entities/kidLook.ts');
      const { shopItem } = await held.import('/src/world/building/shops/catalogue.ts');
      const look = { ...kidLookOf(gameStore.get()), hair: 0x123456, glasses: 'heart', hatId: 'hat.snake' };
      const icons = [
        ...ids.map((id) => catalogueThing(id)),
        { kind: 'petHead', item: shopItem('pet.snakeMint') },
        { kind: 'glasses', glasses: 'star', frame: 'mint', lens: 'rose' },
        { kind: 'kid', look },
        { kind: 'kidHead', look },
      ].map((thing) => thingIcon(thing, 'star', 'big'));
      document.body.append(...icons);
      held.missing = () => icons.map((icon, i) => (icon.querySelector('img') ? '' : `${i} ${icon.outerHTML.slice(0, 80)}`)).filter(Boolean).join(', ');
      held.opened = () => {
        const done = held.missing() === '';
        if (done) for (const icon of icons) icon.remove();
        return done;
      };
    }, HERS),
  );
  await opens('the Cute-o-dex, at her pet snake', (at) =>
    at.evaluate(() => {
      const { game, held } = window as unknown as Held;
      const parts = held.import('/src/world/laterParts.ts');
      let here = false;
      void parts.then(({ LATER_PARTS: all }) => (held.opened = () => (here ||= all.every((part: any) => part.loaded !== null)) && game.cuteODex.isOpen));
      game.cuteODex.showThing('pet.snakeMint');
    }),
  );
  await page.evaluate(() => (window as unknown as Held).game.cuteODex.close());

  // ---- the rooms, through their doors
  const room = (which: 'reptileHouse' | 'library' | 'castle') => (at: Page): Promise<unknown> =>
    at.evaluate((name) => {
      const { game, held } = window as unknown as Held;
      const house = { reptileHouse: game.world.reptileHouse, library: game.world.library, castle: game.world.building }[name];
      held.opened = () => house.furnished !== false && house.playerIsInside && !game.transitions.wiping && (name !== 'reptileHouse' || house.stands.length > 0);
      if (name === 'reptileHouse') game.enterReptileSpawn();
      else if (name === 'library') game.enterLibrarySpawn();
      else game.enterCastleSpawn(0);
    }, which);
  await opens('the Library', room('library'));
  await outside();
  await opens('the Reptile House', room('reptileHouse'));
  await outside();
  await opens('the castle, with its balloon stall', room('castle'));
  await outside();
  await opens('the hotel, straight into her wardrobe there with a snake hat and glasses on', (at) =>
    at.evaluate(() => {
      const { game, held } = window as unknown as Held;
      game.world.hotel.requestEnterDressing();
      held.missing = () => {
        if (!game.dressUp) return 'the wardrobe';
        return ['hat.snake', 'glasses.heart'].filter((name) => !game.engine.scene.getObjectByName(name)?.children.length).join(', ');
      };
      held.opened = () => held.missing() === '';
    }),
  );
  const saved = await page.evaluate(() => {
    const { game } = window as unknown as Held;
    game.saveSystem.flush();
    return localStorage.getItem('lgp:save') !== null;
  });
  say(saved, 'control: there is a save to come back to');

  // ---- the save she comes back with, straight into a room, everything slow again
  const before = errors.length;
  holdTheNetwork();
  asked.clear();
  await page.goto(`${BASE}/reptile-house?seed=${CANONICAL_PARK_SEED}`);
  for (const until = Date.now() + SOON_MS; Date.now() < until && asked.size < 3; ) await page.waitForTimeout(200);
  await page.waitForTimeout(HELD_MS);
  letGo();
  await inThePark();
  const back = await page
    .waitForFunction(
      () => {
        const { game } = window as unknown as Held;
        const { scene } = game.engine;
        const drawn = (name: string): boolean => (scene.getObjectByName(name)?.children.length ?? 0) > 0;
        return game.world.reptileHouse.playerIsInside && game.world.reptileHouse.stands.length > 0 && drawn('hat.snake') && drawn('glasses.heart') && drawn('balloon.dalmatian');
      },
      null,
      { timeout: 60_000 },
    )
    .then(() => true, () => false);
  say(back, `she comes back into the Reptile House with all of it on (held back: ${[...asked].join(', ')})`);
  await opens('a selfie, dressed again meanwhile', (at) =>
    at.evaluate(() => {
      const { game, held } = window as unknown as Held;
      const took = game.takeSelfie();
      const parts = held.import('/src/world/laterParts.ts');
      void parts.then(({ LATER_PARTS: all }) => (held.opened = () => took && all.every((part: any) => part.loaded !== null)));
    }),
  );
  say(errors.length === before, `nothing thrown the second time${errors.length > before ? `: ${errors[before]!.slice(0, 300)}` : ''}`);
} finally {
  await browser.close();
}
if (problems.length > 0) {
  console.error(`check:late-held: ${problems.length} failed`);
  process.exit(1);
}
console.log('check:late-held: ok');
