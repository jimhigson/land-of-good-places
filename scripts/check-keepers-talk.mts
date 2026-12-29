/**
 * **The candy floss keeper tells of the rainbow candy floss, clear of
 * everything, and their mouth moves as they do.**
 *
 * ```
 * pnpm run check:served-keepers-talk                        # serves the game itself
 * CHECK_KEEPERS_TALK_URL=http://127.0.0.1:5953 pnpm run check:keepers-talk
 * ```
 *
 * Jim, 28 Dec 2026: *"the rainbow one should be shown as something the
 * shopkeeper introduces to you … when they are talking their mouth should cycle
 * through a few shapes for speech"*.
 *
 * In a real browser, on four shapes of screen, with it on sale and not: the
 * right words, with its picture; she can choose while they are up; and the
 * bubble is on the screen and over no good, not the keeper's face, not the
 * chip and not the ✕. The mouth is several shapes meanwhile. It is said once when that
 * changes while she is there. And she takes one, or leaves by Escape, while the
 * keeper still speaks: the words go with her, and the mouth is at rest.
 *
 * `KEEPERS_TALK_BREAK=high|still|stays` breaks it on purpose: the bubble halfway
 * up the screen, the words never told to the mouth, and never hushed as she goes.
 */
import { chromium } from 'playwright-core';
import { launchServedBrowser } from './lib/devServerSocket.mts';
import { CANONICAL_PARK_SEED } from '../src/world/parkSeedPool.ts';
import { NO_RAINBOW, RAINBOW_CAME, RAINBOW_GONE, RAINBOW_TODAY } from '../src/world/building/shops/rainbowNews.ts';

const BASE = (process.env.CHECK_KEEPERS_TALK_URL ?? 'http://127.0.0.1:5173').replace(/\/$/, '');
const breakMode = process.env.KEEPERS_TALK_BREAK;
const BOOT_TIMEOUT_MS = 240_000;
/** A runner without a graphics card draws a few frames a second; a pass does not wait for it. */
const SOON_MS = 120_000;
const SCREENS = [
  [1280, 800],
  [768, 1024],
  [844, 390],
  [390, 844],
] as const;

interface Vec {
  x: number;
  y: number;
  z: number;
  clone(): Vec;
  set(x: number, y: number, z: number): Vec;
  project(camera: object): Vec;
}
interface Box {
  min: Vec;
  max: Vec;
}
interface Part {
  name: string;
  visible: boolean;
  parent: Part | null;
  matrixWorld: object;
  geometry?: { boundingBox: Box | null; computeBoundingBox(): void };
  material?: { map?: object };
  traverse(visit: (part: Part) => void): void;
  getObjectByName(name: string): Part | undefined;
}
/** The game, as far as this looks into it. */
interface Peek {
  /** The pictures the keeper's face has shown while the words are up. */
  mouths: Set<unknown>;
  game: {
    camera: { camera: object };
    whileRainbowFloss(on: boolean): void;
    world: {
      stallView: { newsBubble: { hush(): void; update(): void }; greeting: boolean; saying: string | null; looks: { arrived: boolean; shot: { seen: number } | null }; zones(): { actions?: () => unknown[] }[] } | null;
      building: { shops: { standing(id: string): { keeper: { root: Part; head: Part } } } };
    };
  };
}

const problems: string[] = [];
const fail = (where: string, what: string): void => void problems.push(`${where}: ${what}`);

// It asks where things are and what is said, never how it looks: CI's processor would draw a picture a second, and the camera be minutes on its way.
const browser = await launchServedBrowser(chromium, { draws: 'when pictured', args: ['--mute-audio', ...(process.platform === 'darwin' ? ['--use-angle=metal', '--ignore-gpu-blocklist'] : [])] });
let looked = 0;
let fewest = Infinity;
let nearest = Infinity;
try {
  for (const [width, height] of SCREENS) {
    for (const onSale of [false, true]) {
      const where = `${width}x${height}, ${onSale ? 'on sale' : 'not on sale'}`;
      const page = await (await browser.newContext({ viewport: { width, height } })).newPage();
      await page.goto(`${BASE}/castle?stall=candyFloss&rainbow=${onSale ? 1 : 0}&seed=${CANONICAL_PARK_SEED}`);
      await page.waitForFunction(() => (window as unknown as Peek).game?.world?.stallView?.greeting, null, { timeout: BOOT_TIMEOUT_MS });
      if (breakMode === 'high') await page.addStyleTag({ content: '.stall-news { bottom: 45% !important; }' });
      if (breakMode === 'still') await page.evaluate(() => Object.defineProperty((window as unknown as Peek).game.world.stallView, 'saying', { get: () => null }));
      const up = '.stall-news[data-show="true"]';
      const words = (): Promise<string> => page.locator(up).innerText({ timeout: SOON_MS }).catch(() => '');
      // From the first frame the words are up: on a slow machine the rest of this comes after they are said.
      await page.evaluate((selector) => {
        const it = window as unknown as Peek;
        const face = it.game.world.building.shops.standing('candyFloss').keeper.head.getObjectByName('facePatch');
        it.mouths = new Set();
        const watch = (): void => {
          if (document.querySelector(selector)) it.mouths.add(face?.material?.map);
          requestAnimationFrame(watch);
        };
        watch();
      }, up);
      const wanted = onSale ? RAINBOW_TODAY : NO_RAINBOW;
      const said = await words();
      if (said.trim() !== wanted) fail(where, `the keeper says '${said}', not '${wanted}'`);
      await page.waitForFunction(() => (window as unknown as Peek).game.world.stallView?.looks.arrived, null, { timeout: SOON_MS });

      const seen = await page.evaluate((selector) => {
        const { game } = window as unknown as Peek;
        const bubble = document.querySelector(selector)?.getBoundingClientRect();
        const { keeper } = game.world.building.shops.standing('candyFloss');
        let floor = keeper.root;
        while (!floor.getObjectByName('good:floss.pink')) floor = floor.parent!;
        const things: { what: string; left: number; right: number; top: number; bottom: number }[] = [];
        const add = (what: string, part: Part | undefined): void => {
          const spot = { what, left: Infinity, right: -Infinity, top: Infinity, bottom: -Infinity };
          part?.traverse((mesh) => {
            if (!mesh.geometry || !mesh.visible || !part.visible) return;
            if (!mesh.geometry.boundingBox) mesh.geometry.computeBoundingBox();
            const { min, max } = mesh.geometry.boundingBox!;
            for (const x of [min.x, max.x]) for (const y of [min.y, max.y]) for (const z of [min.z, max.z]) {
              const at = (min.clone().set(x, y, z) as Vec & { applyMatrix4(m: object): Vec }).applyMatrix4(mesh.matrixWorld).project(game.camera.camera);
              spot.left = Math.min(spot.left, ((at.x + 1) / 2) * innerWidth);
              spot.right = Math.max(spot.right, ((at.x + 1) / 2) * innerWidth);
              spot.top = Math.min(spot.top, ((1 - at.y) / 2) * innerHeight);
              spot.bottom = Math.max(spot.bottom, ((1 - at.y) / 2) * innerHeight);
            }
          });
          if (part?.visible) things.push(spot);
        };
        for (const good of ['pink', 'blue', 'rainbow']) add(`the ${good} candy floss`, floor.getObjectByName(`good:floss.${good}`));
        add("the keeper's face", keeper.head.getObjectByName('facePatch'));
        for (const [what, css] of [['the chip', '.action-chip'], ['the ✕', '.keychain-view-close .shop-close']] as const)
          for (const element of document.querySelectorAll(css)) {
            const { left, right, top, bottom, width: wide } = element.getBoundingClientRect();
            if (wide > 0 && element.checkVisibility({ visibilityProperty: true })) things.push({ what, left, right, top, bottom });
          }
        return {
          bubble: bubble && { left: bubble.left, right: bubble.right, top: bubble.top, bottom: bubble.bottom },
          picture: !!document.querySelector(`${selector} .stall-news-picture > *`),
          choices: game.world.stallView!.zones().filter((zone) => (zone.actions?.() ?? []).length > 0).length,
          things,
          inSight: game.world.stallView!.looks.shot?.seen ?? 0,
        };
      }, up);
      const { bubble } = seen;
      if (!bubble) fail(where, 'no bubble is up');
      else {
        looked += 1;
        if (!(bubble.left >= 0 && bubble.right <= width && bubble.top >= 0 && bubble.bottom <= height)) fail(where, `the bubble is not wholly on the screen: ${JSON.stringify(bubble)}`);
        for (const { what, left, right, top, bottom } of seen.things) {
          const apart = Math.max(left - bubble.right, bubble.left - right, top - bubble.bottom, bubble.top - bottom);
          nearest = Math.min(nearest, apart);
          if (!(apart >= 0)) fail(where, `the bubble is ${(-apart).toFixed(0)} px over ${what}`);
        }
      }
      // `stallShot.ts`: every good, the whole round of the keeper's face, and her.
      if (!(seen.inSight > 0.999)) fail(where, `the camera finds nowhere to see it all, ${(seen.inSight * 100).toFixed(0)}% at best`);
      if (!seen.picture) fail(where, 'the bubble has no picture');
      const goods = onSale ? 3 : 2;
      if (seen.choices !== goods) fail(where, `${seen.choices} things can be chosen while it is up, not ${goods}`);
      // Those, the face, a chip and the ✕.
      if (seen.things.length !== goods + 3) fail(where, `measured ${seen.things.map(({ what }) => what).join(', ')}`);

      // Until enough of them, or the words go.
      await page.waitForFunction((selector) => (window as unknown as Peek).mouths.size >= 3 || !document.querySelector(selector), up, { timeout: SOON_MS });
      const mouths = await page.evaluate(() => (window as unknown as Peek).mouths.size);
      fewest = Math.min(fewest, mouths);
      if (!(mouths >= 3)) fail(where, `${mouths} shapes of the mouth while the words are up, 3 wanted`);

      if (width === SCREENS[0][0]) {
        await page.evaluate((on) => (window as unknown as Peek).game.whileRainbowFloss(on), !onSale);
        const next = onSale ? RAINBOW_GONE : RAINBOW_CAME;
        await page.getByText(next).waitFor({ timeout: SOON_MS }).catch(async () => fail(where, `it changed, and the keeper says '${await words()}', not '${next}'`));
      }
      else {
        // Said again, so that it is still being said; and she takes one, or leaves.
        await page.evaluate((on) => (window as unknown as Peek).game.whileRainbowFloss(on), !onSale);
        const next = onSale ? RAINBOW_GONE : RAINBOW_CAME;
        await page.getByText(next).waitFor({ timeout: SOON_MS }).catch(() => fail(where, `it changed, and nobody says '${next}'`));
        if (breakMode === 'stays')
          await page.evaluate(() => {
            const { newsBubble } = (window as unknown as Peek).game.world.stallView!;
            newsBubble.hush = newsBubble.update = () => {};
          });
        await page.keyboard.press(onSale ? 'KeyE' : 'Escape');
        await page.waitForFunction(() => (window as unknown as Peek).game.world.stallView === null, null, { timeout: SOON_MS }).catch(() => fail(where, `she ${onSale ? 'took one' : 'pressed Escape'}, and her visit does not end`));
        await page.waitForTimeout(500);
        const after = await page.evaluate(async (selector) => {
          const face = (window as unknown as Peek).game.world.building.shops.standing('candyFloss').keeper.head.getObjectByName('facePatch');
          const pictures = new Set<unknown>();
          const from = performance.now();
          while (performance.now() < from + 2000) {
            pictures.add(face?.material?.map);
            await new Promise(requestAnimationFrame);
          }
          return { up: document.querySelector(selector) !== null, pictures: pictures.size };
        }, up);
        if (after.up) fail(where, 'her visit is over, and the bubble is still up');
        // The smile, and a blink.
        if (after.pictures > 2) fail(where, `her visit is over, and the mouth still moves: ${after.pictures} pictures of the face in two seconds`);
      }
      await page.context().close();
    }
  }
} finally {
  await browser.close();
}
console.log(`check:keepers-talk: ${looked} bubbles looked at on ${SCREENS.map((size) => size.join('x')).join(', ')}, ${nearest.toFixed(0)} px or more from what is round them; ${fewest} or more shapes of the mouth.`);
if (looked !== SCREENS.length * 2) fail('all', `only ${looked} bubbles were looked at`);
for (const problem of problems) console.error(`  ${problem}`);
process.exit(problems.length === 0 ? 0 : 1);
