/**
 * **`check:ferris-choice` — she picks her car on the Space Ferris Wheel**, in a
 * real browser on the running game (Jim, 28 Dec 2026: *"When getting on you
 * should be able to choose which kind of car"*).
 *
 * With touch alone (a phone upright and on its side), a mouse alone, keys alone
 * and a controller alone: on `/ferris` she runs up to the booth, a stride at a
 * time and seen doing it, and talks to its keeper (Jim, 29 Dec 2026: *"the
 * player should run up to the booth first so the camera can show them both
 * talking"*), both faces in the picture and nothing in front of them, each line
 * moved on by one press; then come the four cars, all of each on the
 * screen and big enough for a finger; backing out leaves her standing at the
 * wheel with her controls; and each kind chosen is the kind that comes round to
 * the launch pad and that she then sits in. Once she has heard the keeper as
 * far as the cars, every later ride goes from the run straight to the question
 * (*"shorter version after the first time"*), a reload later too; left early, or
 * in a save from before, she hears it all; and `?talk=full` and `?talk=short`
 * give either. Leaving in the middle of the talk
 * gives her and the camera back; a tap elsewhere as she runs calls it off; held
 * up on the way, they talk all the same. From the choice until the ride has her
 * she walks in to her car, and nothing she presses meanwhile stops it. The view
 * goes in to her seat and out of it without going through the wheel, and her
 * pets are out beside her when she gets off. `/ferris?car=moon` does not ask.
 */
import { chromium, type BrowserContext, type Page } from 'playwright-core';
import { CAR_KINDS, carKindAt, type CarKind } from '../src/minigames/ferrisWheel/carPlan.ts';
import { launchServedBrowser } from './lib/devServerSocket.mts';
import { uncovered } from './lib/drawing.mts';
import { SAVE_KEY } from '../src/state/slots.ts';

type State = Awaited<ReturnType<BrowserContext['storageState']>>;

const BASE = (process.env.CHECK_FERRIS_CHOICE_URL ?? 'http://127.0.0.1:5173').replace(/\/$/, '');
const BOOT_MS = 240_000;
const WAIT_MS = Number(process.env.CHECK_FERRIS_CHOICE_WAIT ?? 120_000);
/** CSS pixels: twice what a finger needs. */
const BIG = 88;
/** How many of her pets come along; how near the first is as she gets off, and each after it to the one before, metres. */
const PETS = 3;
const PET_BESIDE = 2.5;
const PET_AFTER = 1.6;
/** From choosing a car to being on the ride, by the game's own clock (a slow machine draws it slower), seconds: the wheel brings the furthest in 5.3. */
const SEATED_WITHIN = 7;

/** Only these of the ways, and that many times over the cars: for chasing one down. */
const ONLY = process.env.CHECK_FERRIS_CHOICE_ONLY?.split(',');
const TIMES = Number(process.env.CHECK_FERRIS_CHOICE_TIMES ?? 1);

const failures: string[] = [];
const say = (ok: boolean, line: string): void => {
  console.log(`${ok ? 'ok  ' : 'FAIL'} ${line}`);
  if (!ok) failures.push(line);
};

interface Now {
  readonly up: boolean;
  readonly lit: string | null;
  readonly riding: boolean;
  readonly held: boolean;
  readonly car: number;
}
const now = (page: Page): Promise<Now> =>
  page.evaluate(() => {
    const { game } = window as unknown as { game: any };
    const ride = game.world.ferrisWheel;
    return {
      up: document.querySelector('.picture-choice') !== null,
      lit: (document.activeElement as HTMLElement | null)?.dataset.choice ?? null,
      riding: ride.isRiding && ride.rideView !== null,
      held: game.player.riding,
      car: ride.car,
    };
  });

interface Pad {
  timestamp: number;
  axes: number[];
  buttons: { pressed: boolean; touched: boolean; value: number }[];
}
const plugPad = (page: Page): Promise<void> =>
  page.evaluate(() => {
    const pad = { index: 0, id: 'check', connected: true, mapping: 'standard', timestamp: 1, axes: [0, 0, 0, 0], buttons: Array.from({ length: 17 }, () => ({ pressed: false, touched: false, value: 0 })) };
    (window as unknown as { checkPad: typeof pad }).checkPad = pad;
    navigator.getGamepads = () => [pad as unknown as Gamepad];
    window.dispatchEvent(Object.assign(new Event('gamepadconnected'), { gamepad: pad }));
  });
/** How far a head is to be from the card, CSS pixels: about half of one. */
const CLEAR = 25;
/** Until the game has looked at its keys and its controller twice more: it does so once a frame, however long that is. */
const looked = (page: Page): Promise<void> =>
  page.evaluate(async () => {
    for (let i = 0; i < 3; i += 1) await new Promise((done) => requestAnimationFrame(done));
  });
const pressPad = async (page: Page, index: number): Promise<void> => {
  for (const down of [true, false]) {
    await page.evaluate(([at, on]) => {
      const { checkPad } = window as unknown as { checkPad: Pad };
      checkPad.buttons[at as number] = { pressed: on as boolean, touched: on as boolean, value: on ? 1 : 0 };
      checkPad.timestamp += 1;
    }, [index, down] as const);
    await looked(page);
  }
};

/** Each way of working it: how to choose a kind, and how to go back. */
interface Way {
  /** On to the next thing the keeper says. */
  onwards(page: Page): Promise<void>;
  /** What an impatient child does while her car comes: presses the booth again, and tries to go somewhere. */
  fidget(page: Page): Promise<void>;
  /** Out of the talk. */
  leave(page: Page): Promise<void>;
  choose(page: Page, kind: CarKind): Promise<void>;
  back(page: Page): Promise<void>;
}
/** Steps the lit one along until it is this kind, as a child would. */
const stepTo = async (page: Page, kind: CarKind, along: () => Promise<void>, begin: () => Promise<void>): Promise<void> => {
  for (let i = 0; i < 10; i += 1) {
    const { lit } = await now(page);
    if (lit === kind) return;
    await (lit === null ? begin() : along());
    await looked(page);
  }
};
/** Which way a child would push from the lit one to this kind. */
const towards = (page: Page, kind: CarKind): Promise<'Up' | 'Down' | 'Left' | 'Right'> =>
  page.evaluate((to) => {
    const [a, b] = [document.activeElement!, document.querySelector(`[data-choice=${to}]`)!].map((one) => one.getBoundingClientRect());
    const [dx, dy] = [b!.left - a!.left, b!.top - a!.top];
    return Math.abs(dy) > a!.height / 2 ? (dy > 0 ? 'Down' : 'Up') : dx > 0 ? 'Right' : 'Left';
  }, kind);
const WAYS: Record<'touch' | 'mouse' | 'keys' | 'pad', Way> = {
  touch: {
    onwards: (page) => page.tap('.keeper-talk', { position: { x: 40, y: 200 } }),
    leave: (page) => page.tap('.keeper-talk-close'),
    async fidget(page) {
      const { width, height } = page.viewportSize()!;
      await page.touchscreen.tap(width / 2, height / 2);
      await page.touchscreen.tap(width * 0.15, height * 0.75);
    },
    choose: (page, kind) => page.tap(`[data-choice=${kind}]`),
    back: (page) => page.tap('.picture-choice-close'),
  },
  mouse: {
    onwards: (page) => page.click('.keeper-talk-next'),
    leave: (page) => page.click('.keeper-talk-close'),
    async fidget(page) {
      await page.mouse.click(640, 400);
      await page.mouse.click(200, 600);
    },
    choose: (page, kind) => page.click(`[data-choice=${kind}]`),
    // Beside the card.
    back: (page) => page.click('.picture-choice', { position: { x: 6, y: 300 } }),
  },
  keys: {
    onwards: (page) => page.keyboard.press('Enter', { delay: 80 }),
    leave: (page) => page.keyboard.press('Escape', { delay: 80 }),
    async fidget(page) {
      await page.keyboard.press('KeyE', { delay: 60 });
      await page.keyboard.press('KeyS', { delay: 200 });
    },
    async choose(page, kind) {
      await stepTo(page, kind, async () => page.keyboard.press(`Arrow${await towards(page, kind)}`, { delay: 80 }), () => page.keyboard.press('ArrowRight', { delay: 80 }));
      await page.keyboard.press('Enter', { delay: 80 });
    },
    back: (page) => page.keyboard.press('Escape', { delay: 80 }),
  },
  pad: {
    onwards: (page) => pressPad(page, 0),
    leave: (page) => pressPad(page, 1),
    async fidget(page) {
      await pressPad(page, 3);
      for (const push of [1, 0]) {
        await page.evaluate((to) => {
          const { checkPad } = window as unknown as { checkPad: Pad };
          checkPad.axes[1] = to;
          checkPad.timestamp += 1;
        }, push);
        await looked(page);
      }
    },
    async choose(page, kind) {
      await stepTo(page, kind, async () => pressPad(page, { Up: 12, Down: 13, Left: 14, Right: 15 }[await towards(page, kind)]), () => pressPad(page, 15));
      await pressPad(page, 0);
    },
    back: (page) => pressPad(page, 1),
  },
};

interface Talking {
  readonly phase: string | null;
  readonly line: number;
  readonly words: string | null;
  /** How much of the two of them nothing is in front of. */
  readonly seen: number;
  /** Her head and the keeper's on the screen, CSS pixels. */
  readonly heads: readonly { readonly x: number; readonly y: number }[];
  readonly at: readonly [number, number];
  readonly held: boolean;
  readonly camera: number;
}
/** How long the game has been going, by its own clock. */
const gameSeconds = (page: Page): Promise<number> => page.evaluate(() => (window as unknown as { game: any }).game.elapsed as number);
/** Waits until the game has played `seconds` more: what moves in it is `seconds` further on, on a machine that draws two frames a second too. */
const playedOn = async (page: Page, seconds: number): Promise<void> => {
  const until = (await gameSeconds(page)) + seconds;
  await page.waitForFunction((at) => (window as unknown as { game: any }).game.elapsed >= at, until, { timeout: WAIT_MS });
};
const talking = (page: Page): Promise<Talking> =>
  page.evaluate(() => {
    const { game } = window as unknown as { game: any };
    const talk = game.boothTalk.playing;
    const { keeper, saying } = game.world.stalls.talkerAt('spaceFerrisWheel');
    const eye = game.camera.camera;
    const { width, height } = document.querySelector('#game-canvas')!.getBoundingClientRect();
    const Vector = game.player.position.constructor;
    const heads = [game.player.model.head, keeper.head].map((head) => {
      const at = head.getWorldPosition(new Vector()).project(eye);
      return { x: ((at.x + 1) / 2) * width, y: ((1 - at.y) / 2) * height };
    });
    const { x, z } = game.player.position;
    return { phase: talk?.phase ?? null, line: talk?.line ?? -1, words: saying, seen: talk?.picture?.seen ?? 0, heads, at: [x, z], held: game.boothTalk.active, camera: game.camera.targetZoom } as const;
  });
const until = (page: Page, ...phases: string[]): Promise<boolean> =>
  page.waitForFunction((any) => any.includes((window as unknown as { game: any }).game.boothTalk.playing?.phase), phases, { timeout: WAIT_MS }).then(() => true, () => false);
/** Through all that is said, to the cars. Returns what the keeper said. */
const hearOut = async (page: Page, way: Way): Promise<string[]> => {
  const heard: string[] = [];
  await until(page, 'talk', 'choose');
  for (let i = 0; i < 12; i += 1) {
    await looked(page);
    const { phase, line, words } = await talking(page);
    if (phase !== 'talk') break;
    if (words) heard.push(words);
    await way.onwards(page);
    await page.waitForFunction((was) => {
      const talk = (window as unknown as { game: any }).game.boothTalk.playing;
      return !talk || talk.phase !== 'talk' || talk.line !== was;
    }, line, { timeout: WAIT_MS });
  }
  return heard;
};

const ask = async (page: Page, way: Way): Promise<string[]> => {
  await page.evaluate(() => void (window as unknown as { game: any }).game.world.ferrisWheel.requestBoard());
  const heard = await hearOut(page, way);
  await page.waitForSelector('.picture-choice', { timeout: WAIT_MS });
  await looked(page);
  return heard;
};

const browser = await launchServedBrowser(chromium, { draws: 'when pictured', channel: 'chromium', headless: true, args: ['--mute-audio'] });
try {
  for (const { name, width, height, touch, way } of [
    { name: 'touch, upright', width: 390, height: 844, touch: true, way: 'touch' },
    { name: 'touch, on its side', width: 844, height: 390, touch: true, way: 'touch' },
    { name: 'mouse', width: 1280, height: 800, touch: false, way: 'mouse' },
    { name: 'keys', width: 1280, height: 800, touch: false, way: 'keys' },
    { name: 'controller', width: 1280, height: 800, touch: false, way: 'pad' },
  ] as const) {
    if (ONLY && !ONLY.includes(way)) continue;
    const context = await browser.newContext({ viewport: { width, height }, hasTouch: touch, isMobile: touch });
    const page = await context.newPage();
    // Every step of her run, from before the park is there to be seen.
    await page.addInitScript(() => {
      const run: { x: number; z: number; covered: boolean; dt: number }[] = [];
      (window as unknown as { __run: typeof run }).__run = run;
      let last = 0;
      const step = (now: number): void => {
        const { game } = window as unknown as { game?: any };
        if (game?.boothTalk?.active && run.length < 5000) {
          const { x, z } = game.player.position;
          run.push({ x, z, covered: game.revealHold.holding || game.transitions.wiping, dt: (now - last) / 1000 });
        }
        // Neither her own view nor her seat's: a camera on its way between them, which only goes through the wheel.
        const drawn = game?.cameraOverride ?? null;
        const views = window as unknown as { __between?: number; __views?: number };
        views.__views = (views.__views ?? 0) + 1;
        if (drawn !== null && drawn !== game?.world?.ferrisWheel?.rideView?.camera) views.__between = (views.__between ?? 0) + 1;
        // Her pets, a few frames after she is put down: a pet left standing soon goes for a stroll.
        const riding = game?.player?.riding ?? false;
        const pets = window as unknown as { __petsAt?: number[][]; __off?: number };
        pets.__off = riding ? 0 : (pets.__off ?? -1) < 0 ? -1 : pets.__off! + 1;
        if (pets.__off === 30) {
          const { x, z } = game.player.position;
          const out = game.parade.members.filter((pet: any) => pet.placed && !pet.waiting && pet.root.visible);
          (pets.__petsAt ??= []).push(out.map((pet: any) => Math.hypot(pet.root.position.x - x, pet.root.position.z - z)).sort((a: number, b: number) => a - b));
        }
        last = now;
        requestAnimationFrame(step);
      };
      requestAnimationFrame(step);
    });
    await page.goto(`${BASE}/ferris?pets=${PETS}`);
    await page.waitForFunction(() => (window as unknown as { game?: any }).game?.boothTalk?.active, null, { timeout: BOOT_MS });
    await uncovered(page, BOOT_MS);
    if (way === 'pad') await plugPad(page);
    say(await until(page, 'talk'), `${name}: she and the keeper talk`);
    const run = await page.evaluate(() => (window as unknown as { __run: { x: number; z: number; covered: boolean; dt: number }[] }).__run);
    const end = run.at(-1)!;
    const seenFrom = run.find((one) => !one.covered)!;
    const length = Math.hypot(end.x - seenFrom.x, end.z - seenFrom.z);
    const longest = Math.max(...run.slice(1).map((one, i) => Math.hypot(one.x - run[i]!.x, one.z - run[i]!.z)));
    const early = Math.max(0, ...run.filter((one) => one.covered).map((one) => Math.hypot(one.x - run[0]!.x, one.z - run[0]!.z)));
    say(early < 0.3, `${name}: she waits for the park to be uncovered (${early.toFixed(2)} m gone before it, of ${run.filter((one) => one.covered).length} frames)`);
    say(length > 3 && longest < 1, `${name}: she is seen running ${length.toFixed(1)} m to the booth (at least 3), never more than ${longest.toFixed(2)} m in a frame (under 1)`);
    // The camera is all the way in.
    await playedOn(page, 1.5);
    const both = await talking(page);
    const edge = 20;
    say(both.heads.every(({ x, y }) => x > edge && y > edge && x < width - edge && y < height - edge) && Math.abs(both.heads[0]!.x - both.heads[1]!.x) > 60 && both.seen === 1,
      `${name}: both heads are in the picture, at ${both.heads.map(({ x, y }) => `${x.toFixed(0)},${y.toFixed(0)}`).join(' and ')}, side by side, ${(both.seen * 100).toFixed(0)}% of them clear`);
    const before = both.camera;
    await WAYS[way].leave(page);
    await page.waitForFunction(() => !(window as unknown as { game: any }).game.boothTalk.active, null, { timeout: WAIT_MS });
    await looked(page);
    const gone = await talking(page);
    const free = await page.evaluate(async () => {
      const { game } = window as unknown as { game: any };
      const { x, z } = game.player.position;
      game.tapNavigator.navigateTo(x - 1, game.player.position.y, z + 2);
      const from = performance.now();
      while (Math.hypot(game.player.position.x - x, game.player.position.z - z) < 1 && performance.now() - from < 20_000) await new Promise((done) => requestAnimationFrame(done));
      game.tapNavigator.cancel();
      return Math.hypot(game.player.position.x - x, game.player.position.z - z);
    });
    say(!gone.held && gone.camera !== before && free >= 1 && (await page.$('.keeper-talk')) === null, `${name}: leaving in the middle of it gives her the camera back, and she walks ${free.toFixed(1)} m away`);

    await page.evaluate(() => void (window as unknown as { game: any }).game.world.ferrisWheel.requestBoard());
    const heard = await hearOut(page, WAYS[way]);
    say(heard.length >= 3 && /welcome to my space ferris wheel/i.test(heard[0]!) && heard.some((words) => /the only ferris wheel in the world that goes into SPACE/i.test(words)), `${name}: the keeper said ${heard.map((words) => JSON.stringify(words)).join(' ')}`);
    await page.waitForSelector('.picture-choice', { timeout: WAIT_MS });
    await playedOn(page, 0.7);
    await looked(page);
    const card = await page.$eval('.picture-choice-card', (one) => {
      const { left, top } = one.getBoundingClientRect();
      return { left, top, question: one.querySelector('.picture-choice-question')?.textContent ?? '' };
    });
    // Pressed through this quickly, her hop at the last words is not over as the cards come up.
    const { heads: beside } = await talking(page);
    say(card.question === 'Which car style would you like?' && beside.every(({ x, y }) => x > 0 && y > 0 && (x < card.left - CLEAR || y < card.top - CLEAR)),
      `${name}: ${JSON.stringify(card.question)}, with both heads at least ${CLEAR} px clear of the card (heads at ${beside.map(({ x, y }) => `${x.toFixed(0)},${y.toFixed(0)}`).join(' and ')}, the card from ${card.left.toFixed(0)},${card.top.toFixed(0)})`);

    const boxes = await page.$$eval('[data-choice], .picture-choice-close', (all) =>
      all.map((one) => {
        const { left, top, right, bottom } = one.getBoundingClientRect();
        const picture = one.querySelector('img');
        const [seen, name] = [picture?.getBoundingClientRect(), one.querySelector('.picture-choice-name')?.getBoundingClientRect()];
        const clear = !seen || !name || (seen.top >= top && seen.bottom <= name.top + 1 && name.bottom <= bottom);
        return { is: (one as HTMLElement).dataset.choice ?? null, left, top, right, bottom, picture: picture ? picture.naturalWidth : 0, clear };
      }),
    );
    const cars = boxes.filter((box) => box.is !== null);
    say(cars.length === CAR_KINDS.length && cars.every((box) => box.picture > 0 && box.clear), `${name}: ${cars.length} cars, each with its picture and its name clear under it${cars.filter((box) => !box.clear).map((box) => `; not the ${box.is}`).join('')}`);
    say(boxes.every((box) => box.left >= 0 && box.top >= 0 && box.right <= width && box.bottom <= height), `${name}: all of it is on the ${width}x${height} screen`);
    const least = Math.min(...cars.map((box) => Math.min(box.right - box.left, box.bottom - box.top)));
    say(least >= BIG, `${name}: the smallest is ${least.toFixed(0)} px across (at least ${BIG})`);

    await WAYS[way].back(page);
    await page.waitForSelector('.picture-choice', { state: 'detached', timeout: WAIT_MS });
    await looked(page);
    const left = await now(page);
    say(!left.up && !left.riding && !left.held, `${name}: backing out leaves her standing`);

    let again = 0;
    let slowest = 0;
    let restarted = 0;
    for (const kind of Array.from({ length: TIMES }, () => CAR_KINDS).flat()) {
      again += (await ask(page, WAYS[way])).length;
      await WAYS[way].choose(page, kind);
      const chosen = Date.now();
      const gameChosen = await gameSeconds(page);
      let asked = false;
      let held = false;
      while (!held && Date.now() - chosen < WAIT_MS) {
        await WAYS[way].fidget(page);
        const phase = (await talking(page)).phase;
        asked ||= phase !== null && phase !== 'in';
        held = (await now(page)).held;
      }
      slowest = Math.max(slowest, (await gameSeconds(page)) - gameChosen);
      restarted += asked ? 1 : 0;
      const sat = await page
        .waitForFunction(() => {
          const ride = (window as unknown as { game: any }).game.world.ferrisWheel;
          return ride.isRiding && ride.rideView !== null;
        }, null, { timeout: WAIT_MS })
        .then(() => true, () => false);
      const { car } = await now(page);
      if (!sat) console.log(await page.evaluate(() => {
        const { game } = window as unknown as { game: any };
        const { x, z } = game.player.position;
        return JSON.stringify({ x, z, coming: game.world.ferrisWheel.coming, bringing: game.world.anchorPlots.bringingFerrisCar, talk: game.boothTalk.playing?.phase ?? null, card: document.querySelector('.picture-choice') !== null, paused: game.world.parkAway });
      }));
      say(sat && carKindAt(car) === kind, `${name}: chose the ${kind}, sat in ${sat ? `the ${carKindAt(car)}` : 'nothing'}`);
      await page.evaluate(() => (window as unknown as { game: any }).game.world.ferrisWheel.endRide());
      await page.waitForFunction(() => !(window as unknown as { game: any }).game.player.riding, null, { timeout: WAIT_MS });
      await uncovered(page, WAIT_MS);
    }
    // The last one's are read a few frames after she is off.
    await playedOn(page, 2);
    const views = await page.evaluate(() => {
      const { __between = 0, __views = 0 } = window as unknown as { __between?: number; __views?: number };
      return { between: __between, all: __views };
    });
    const petsAt = await page.evaluate(() => (window as unknown as { __petsAt?: number[][] }).__petsAt ?? []);
    say(views.between === 0 && views.all > 100, `${name}: getting in and off, the view never goes through the wheel (${views.between} frames on the way between her view and her seat's, of ${views.all})`);
    say(petsAt.length === CAR_KINDS.length * TIMES && petsAt.every((pets) => pets.length === PETS && pets[0]! < PET_BESIDE && pets.at(-1)! < PET_BESIDE + (PETS - 1) * PET_AFTER), `${name}: each time she gets off, her ${PETS} pets are out beside her and behind one another (${petsAt.map((pets) => pets.map((off) => off.toFixed(1)).join('/')).join(', ')} m)`);
    say(restarted === 0 && slowest < SEATED_WITHIN, `${name}: fidgeting as her car comes never starts the talk again (${restarted} times), and the ride has her within ${slowest.toFixed(1)} s (under ${SEATED_WITHIN})`);
    say(again === 0, `${name}: after the first time the keeper only asks which car (${again} other things said over ${CAR_KINDS.length * TIMES} rides)`);
    await context.close();
  }

  // What she has heard, kept with her: how many things are said before the cars.
  {
    const hears = async (path: string, state: State | null, leave = false): Promise<{ said: number; state: State }> => {
      const context = await browser.newContext({ viewport: { width: 1280, height: 800 }, ...(state && { storageState: state }) });
      const page = await context.newPage();
      await page.goto(`${BASE}${path}`);
      await page.waitForFunction(() => (window as unknown as { game?: any }).game?.boothTalk?.active, null, { timeout: BOOT_MS });
      await until(page, 'talk', 'choose');
      let said = 0;
      if (leave) {
        await WAYS.mouse.leave(page);
        said = -1;
      } else {
        said = (await hearOut(page, WAYS.mouse)).length;
        await page.waitForSelector('.picture-choice', { timeout: WAIT_MS });
      }
      await page.evaluate(() => (window as unknown as { game: any }).game.saveSystem.flush());
      const after = await context.storageState();
      await context.close();
      return { said, state: after };
    };
    const flagless = (state: State): State => ({
      ...state,
      origins: state.origins.map((origin) => ({
        ...origin,
        localStorage: origin.localStorage.map(({ name, value }) => {
          if (name !== SAVE_KEY) return { name, value };
          const save = JSON.parse(value) as { flags: Record<string, unknown> };
          delete save.flags.ferrisTalkHeard;
          return { name, value: JSON.stringify(save) };
        }),
      })),
    });
    const early = await hears('/ferris', null, true);
    const first = await hears('/ferris', early.state);
    say(first.said >= 3, `left early, she hears it all the next time (${first.said} things)`);
    const later = await hears('/ferris', first.state);
    say(later.said === 0, `heard out, after a reload the keeper only asks which car (${later.said} other things)`);
    const old = await hears('/ferris', flagless(later.state));
    say(old.said >= 3, `in a save from before it, she hears it all once (${old.said} things)`);
    const full = await hears('/ferris?talk=full', later.state);
    const short = await hears('/ferris?talk=short', null);
    say(full.said >= 3 && short.said === 0, `/ferris?talk=full says ${full.said} things though she has heard them, /ferris?talk=short ${short.said} though she has not`);
  }

  // Called off, and held up.
  {
    const page = await browser.newPage({ viewport: { width: 1280, height: 800 } });
    await page.goto(`${BASE}/ferris`);
    await page.waitForFunction(() => (window as unknown as { game?: any }).game?.boothTalk?.playing, null, { timeout: BOOT_MS });
    await uncovered(page, BOOT_MS);
    await page.waitForFunction(() => (window as unknown as { game: any }).game.tapNavigator.isNavigating, null, { timeout: WAIT_MS });
    const off = await page.evaluate(async () => {
      const { game } = window as unknown as { game: any };
      const { x, y, z } = game.player.position;
      game.tapNavigator.navigateTo(x, y, z + 2);
      for (let i = 0; i < 5; i += 1) await new Promise((done) => requestAnimationFrame(done));
      return !game.boothTalk.active;
    });
    say(off, 'sent somewhere else as she runs, she goes there and nobody talks');
    // Off she goes, and gets nowhere.
    await page.evaluate(() => {
      const { game } = window as unknown as { game: any };
      const nav = game.tapNavigator;
      nav.cancel();
      nav.runTo = () => {};
      Object.defineProperty(nav, 'isNavigating', { get: () => true, configurable: true });
      game.world.ferrisWheel.requestBoard();
    });
    say(await until(page, 'talk'), 'held up on the way, they talk all the same');
    await page.close();
  }

  const page = await browser.newPage({ viewport: { width: 1280, height: 800 } });
  await page.goto(`${BASE}/ferris?car=moon`);
  await page.waitForFunction(() => (window as unknown as { game?: any }).game?.world?.ferrisWheel?.rideView, null, { timeout: BOOT_MS });
  const straight = await now(page);
  say(!straight.up && carKindAt(straight.car) === 'moon', '/ferris?car=moon puts her in the moon without asking');
} finally {
  await browser.close();
}
if (failures.length > 0) {
  console.error(`check:ferris-choice: ${failures.length} failed.`);
  process.exit(1);
}
console.log('check:ferris-choice: she gets the car she chose, whatever she chose it with.');
