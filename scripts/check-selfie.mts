/**
 * **`check:selfie` — "Save a selfie" takes one and saves it** (#1072), in a real
 * browser on the running game, with real presses.
 *
 * Jim: *"the player get a picture of their face, with the park or whatever is
 * behind them showing, smiling, with their pets jumping into the frame too. It
 * shows the photo and gives the option to save or skip. If save, it is saved to
 * the current device like a file download as an image file."*
 *
 * With one pet and with eight, on a computer and an upright phone:
 *
 * 1. the button takes one, and **every pet is in the photo**, all but an edge
 *    of it, and **none over her face**;
 * 2. Save downloads a JPEG of {@link WIDTH} by {@link HEIGHT}, named without her
 *    name, that is a picture (not one flat colour) with her face in the middle;
 * 3. afterwards she, her pets, the camera and the park are as they were, and
 *    nothing of it is left on screen;
 * 4. Skip saves nothing, by keys and by pad too, and Enter alone saves;
 * 5. with no pets it is a photo of her alone;
 * 6. **the phone in her hand is the camera**: it is in view and in her hand on
 *    every frame until the view goes into it, by when none of it is in the
 *    picture; the view then is the phone's own lens, to the millimetre; and it
 *    is in view again on the way out;
 * 7. where a press would take none (asleep), there is no button, and in
 *    Keeb-Kerb, where LB is the game's own, LB takes none.
 *
 * 8. at the default spawn, by trees, walls and stalls, and with another child in front of her, **she and the phone are in
 *    sight all the way in**, the phone once her arm is out (`lib/selfieSight.mts`; the way out is the same one back).
 *
 * 9. **what is on the screen is the photo's shape**, black above and below it on an
 *    upright phone and at its sides on a computer (how long her arm looks there is `test/selfie/bands.test.ts`'s).
 *
 * 10. **on a ride** (the Skyride) the button is there, one is taken from her seat while the ride goes on, and the ride's own view is back after;
 * 12. **the pose is held until the shutter is pressed**: ten seconds with no photo, the park going on, and nothing of a
 *    tap on the picture or a walking key; the shutter and SELFIE are where nothing covers them, on the black where there
 *    is enough; one press gives one photo, by the button, Space, Enter, P, A, Y and LB each by itself, and what
 *    pressed it goes on to press nothing else; Escape, B and the ✕ leave without one; and another child
 *    who comes between her and the lens is not drawn until it is over.
 *
 * 11. **at the fireworks** there are fireworks in the photo, which is a secret, and the one on the Skyride was not.
 *
 * 12. **in the dark, and outside at night, one flash** (`selfie/phoneLight.ts`): in the castle's hall and by the gate at
 *    ten at night her face is well lit in the photo and what is far behind her still dark, and it goes once; at one in the afternoon there is none.
 *
 * 13. **the Selfies page** (`state/selfies.ts`): by the park sign, the castle and the fountain a selfie goes into the book, which
 *    opens to show it by its name; with a wall between them and her, or with her facing it, it does not.
 *
 * `SELFIE_BREAK=anything` finds whatever it is asked for in every photo, and `SELFIE_BREAK=unlooked` nothing;
 * `SELFIE_BREAK=noflash` has no light in the flash, `SELFIE_BREAK=always` flashes by day, `SELFIE_BREAK=never` not outside at night, `SELFIE_BREAK=strobe` twice, and `SELFIE_BREAK=evenly` lights all the park with it;
 * `SELFIE_BREAK=itself` takes the photo unasked, `SELFIE_BREAK=walkers` draws whoever comes between, `SELFIE_BREAK=twice` counts every press twice; `SELFIE_BREAK=stopped` stops the park for one on a ride, and `SELFIE_BREAK=nosparks` never draws a firework; `SELFIE_BREAK=nobands` draws on the whole screen; `SELFIE_BREAK=straight` lets nothing be gone round or fade; `SELFIE_BREAK=crowd` puts every pet in the middle, `SELFIE_BREAK=leave` leaves
 * them where the photo had them, `SELFIE_BREAK=anywhere` lets one start
 * wherever she is, `SELFIE_BREAK=nophone` hides the phone half-way in,
 * `SELFIE_BREAK=apart` holds it a hand's breadth from the lens; each must turn this red.
 */
import { mkdirSync, readFileSync } from 'node:fs';
import { chromium, type Page } from 'playwright-core';
import { launchServedBrowser } from './lib/devServerSocket.mts';
import { betweenBands } from '../src/selfie/photoShape.ts';
import { selfieSights } from './lib/selfieSight.mts';
import { PHONE_GRIP } from '../src/art/models/selfiePhonePlan.ts';
import { CANONICAL_PARK_SEED } from '../src/world/parkSeedPool.ts';

const BASE = (process.env.CHECK_SELFIE_URL ?? 'http://127.0.0.1:5173').replace(/\/$/, '');
const SHOTS = process.env.CHECK_SELFIE_SHOTS ?? '/tmp/check-selfie';
const BREAK = process.env.SELFIE_BREAK ?? '';
/**
 * **Six parts, on as many runners as `package.json` gives them** (`SELFIE_PART`): the photos (1 to 6, 9); in
 * sight everywhere but by the big wheel (8); by the wheel (8), asleep and in
 * Keeb-Kerb (7); and on rides (10, 11), with every control by itself (4); the flash (12); and the Selfies page (13). Whole, it ran out the clock there (30 Dec 2026). With none given, all.
 */
const PARTS = ['photos', 'sights', 'wheel', 'rides', 'flash', 'page'] as const;
const PART = process.env.SELFIE_PART ?? '';
if (PART !== '' && !(PARTS as readonly string[]).includes(PART)) {
  console.error(`check:selfie: SELFIE_PART=${PART} is not one of ${PARTS.join(', ')}`);
  process.exit(1);
}
const runs = (part: (typeof PARTS)[number]): boolean => PART === '' || PART === part;
const BOOT_MS = 240_000;
// CI draws in software, and the picture is a whole frame at the photo's size: 60 s ran out there once the
// lines were drawn over everything (#1136, job 160794061811). It asks what is in the photo, never how fast.
const WAIT_MS = 180_000;
const WIDTH = 2048;
const HEIGHT = 1536;

const failures: string[] = [];
const expect = (ok: boolean, words: string): void => {
  if (!ok) failures.push(words);
};
mkdirSync(SHOTS, { recursive: true });

/** Her arm is out by this share of the way (`Selfie.ts`'s own): until then the phone comes up past whatever she stands among. */
const ARM_OUT = 0.42;

/** What the page answers with; the game is `window.game` in the served build. */
interface Seen {
  readonly pets: readonly { readonly uid: string; readonly left: number; readonly right: number; readonly top: number; readonly bottom: number }[];
  readonly face: { readonly x: number; readonly y: number; readonly radius: number };
}

/** Every pet's box and her face in the photo, −1 to 1 each way, as the photo's own lens has them. */
const measure = (page: Page): Promise<Seen> =>
  page.evaluate(async () => {
    // Asked of the served source, by the page.
    const three = '/node_modules/.vite/deps/three.js';
    const { Box3, Vector3 } = (await import(three)) as typeof import('three');
    const game = (window as unknown as { game: any }).game;
    const selfie = game.selfie;
    const lens = selfie.photoLens.clone();
    lens.aspect = 4 / 3;
    lens.fov = (2 * Math.atan(1.36 / selfie.reach) * 180) / Math.PI;
    lens.updateProjectionMatrix();
    lens.updateMatrixWorld(true);
    const pets = selfie.posed.map(({ uid, root }: { uid: string; root: import('three').Object3D }) => {
      root.updateWorldMatrix(true, true);
      let [left, right, top, bottom] = [Infinity, -Infinity, -Infinity, Infinity];
      root.traverseVisible((node) => {
        const mesh = node as import('three').Mesh;
        const position = mesh.isMesh ? mesh.geometry.getAttribute('position') : null;
        if (!position) return;
        const at = new Vector3();
        for (let i = 0; i < position.count; i += 7) {
          at.fromBufferAttribute(position as import('three').BufferAttribute, i).applyMatrix4(mesh.matrixWorld).project(lens);
          left = Math.min(left, at.x);
          right = Math.max(right, at.x);
          top = Math.max(top, at.y);
          bottom = Math.min(bottom, at.y);
        }
      });
      return { uid, left, right, top, bottom };
    });
    void Box3;
    const face = selfie.face.clone().project(lens);
    return { pets, face: { x: face.x, y: face.y, radius: 0.3 } };
  });

/** Everything that must be as it was. */
const park = (page: Page): Promise<string> =>
  page.evaluate(() => {
    const { game } = window as unknown as { game: any };
    const round = (values: number[]): string => values.map((value) => value.toFixed(3)).join(',');
    return [
      `she ${round(game.player.position.toArray())} ${round(game.player.group.quaternion.toArray())}`,
      `selfie ${String(game.selfie)} camera ${String(game.cameraOverride)}`,
      `left on screen ${document.querySelectorAll('.selfie-flash, .selfie-print').length}`,
    ].join('; ');
  });
interface Stood {
  readonly uid: string;
  /** Over the ground it is on, metres. */
  readonly up: number;
  readonly scale: number;
}
/** Notes where each pet stands on the last frame before a selfie and the first one after: they wander, so no other frames compare. */
const watchPets = (page: Page): Promise<void> =>
  page.evaluate(async () => {
    const terrain = '/src/world/terrain.ts';
    const { altitudeAt } = await import(terrain);
    const seen = window as unknown as { game: any; petsBefore: Stood[]; petsAfter: Stood[] | null };
    let during = false;
    const look = (): void => {
      if (seen.game.selfie) during = true;
      else {
        const now = seen.game.parade.companions.filter((pet: any) => !pet.waiting).map((pet: any) => ({ uid: pet.uid, up: altitudeAt(pet.root.position.x, pet.root.position.y, pet.root.position.z), scale: pet.root.scale.y }));
        if (!during) seen.petsBefore = now;
        else {
          seen.petsAfter = now;
          return;
        }
      }
      requestAnimationFrame(look);
    };
    look();
  });

/** One frame of the move, as {@link watchPhone} saw it. */
interface PhoneSeen {
  readonly phase: string;
  readonly along: number;
  readonly out: boolean;
  /** Any of the phone's corners in the frame. */
  readonly inFrame: boolean;
  /** From her fist to where the phone is held, metres. */
  readonly fromHand: number;
  /** From the phone's lens to the photo's, and to the view: metres and radians. */
  readonly toLens: readonly [number, number];
  readonly toView: readonly [number, number];
}
/** Notes, on every frame of the next selfie, where the phone, her hand and the view are. */
const watchPhone = (page: Page): Promise<void> =>
  page.evaluate(
    async ([grip, broken]) => {
      const three = '/node_modules/.vite/deps/three.js';
      const { Box3, Vector3, Quaternion } = (await import(three)) as typeof import('three');
      const seen = window as unknown as { game: any; phoneSeen: PhoneSeen[] };
      seen.phoneSeen = [];
      let watched: unknown = null;
      const wait = (): void => {
        const { selfie } = seen.game;
        if (!selfie || selfie === watched) return void requestAnimationFrame(wait);
        watched = selfie;
        const update = selfie.update.bind(selfie);
        selfie.update = (dt: number) => {
          update(dt);
          if (selfie.state === 'over') return;
          const phone = selfie.heldPhone as import('three').Mesh;
          if (broken === 'nophone' && selfie.along > 0.4) phone.visible = false;
          if (broken === 'apart') phone.position.y += 0.1; // flat-ok: only a break, to be caught
          phone.updateMatrixWorld(true);
          const { model } = seen.game.player;
          const side = selfie.hand as number;
          const fist = (side > 0 ? model.rightArm : model.leftArm).localToWorld(new Vector3(0, -0.32, 0));
          phone.geometry.computeBoundingBox();
          const { min, max } = phone.geometry.boundingBox ?? new Box3();
          let inFrame = false;
          for (const x of [min.x, max.x]) {
            for (const y of [min.y, max.y]) {
              for (const z of [min.z, max.z]) {
                const at = phone.localToWorld(new Vector3(x, y, z)).applyMatrix4(selfie.camera.matrixWorldInverse);
                if (at.z > -selfie.camera.near) continue;
                at.applyMatrix4(selfie.camera.projectionMatrix);
                if (Math.abs(at.x) < 1 && Math.abs(at.y) < 1) inFrame = true;
              }
            }
          }
          const turn = phone.getWorldQuaternion(new Quaternion());
          const apart = (camera: import('three').Camera): [number, number] => [camera.position.distanceTo(phone.position), camera.quaternion.angleTo(turn)];
          seen.phoneSeen.push({
            phase: selfie.state,
            along: selfie.along,
            out: phone.visible,
            inFrame,
            fromHand: phone.localToWorld(new Vector3(side * grip.aside, grip.up, grip.back)).distanceTo(fist),
            toLens: apart(selfie.photoLens),
            toView: apart(selfie.camera),
          });
        };
      };
      wait();
    },
    [PHONE_GRIP, BREAK] as const,
  );

type Pad = { timestamp: number; buttons: unknown[] };
const plugPad = (page: Page): Promise<void> =>
  page.evaluate(() => {
    const pad = { index: 0, id: 'check', connected: true, mapping: 'standard', timestamp: 1, axes: [0, 0, 0, 0], buttons: Array.from({ length: 17 }, () => ({ pressed: false, touched: false, value: 0 })) };
    (window as unknown as { checkPad: typeof pad }).checkPad = pad;
    navigator.getGamepads = () => [pad as unknown as Gamepad];
    window.dispatchEvent(Object.assign(new Event('gamepadconnected'), { gamepad: pad }));
  });
const pressPad = async (page: Page, index: number): Promise<void> => {
  for (const down of [true, false]) {
    await page.evaluate(([at, on]) => {
      const { checkPad } = window as unknown as { checkPad: Pad };
      checkPad.buttons[at as number] = { pressed: on, touched: on, value: on ? 1 : 0 };
      checkPad.timestamp += 1;
    }, [index, down] as const);
    await page.waitForTimeout(150);
  }
};
const taking = (page: Page): Promise<boolean> => page.evaluate(() => (window as unknown as { game: any }).game.selfie !== null);
/** `SELFIE_BREAK=anywhere`: nothing refuses her one. */
const letAnywhere = async (page: Page): Promise<void> => {
  if (BREAK === 'anywhere') await page.evaluate(() => void ((window as unknown as { game: any }).game.selfieMayStart = () => true));
};

/**
 * Whether `page` draws the park. On a runner with no graphics card one drawn frame is seconds, and a ride comes to
 * where it is wanted in hundreds of them: till there the game runs and its drawing is left out (`lib/drawing.mts`).
 */
const drawPark = async (page: Page, drawn: boolean): Promise<void> =>
  page.evaluate(async (on) => {
    const drawing = (window as unknown as { __drawing: { skipping: boolean } }).__drawing;
    drawing.skipping = !on;
    // The moving shadows and the lines come out of pictures of their own, drawn the frame before.
    if (on) for (let i = 0; i < 4; i += 1) await new Promise(requestAnimationFrame);
  }, drawn);
/** Every page `page` opens from here on starts with the park not drawn. */
const openUndrawn = (page: Page): Promise<unknown> => page.addInitScript(() => void ((window as unknown as { __drawing: { skipping: boolean } }).__drawing.skipping = true));

const photo = (page: Page): Promise<unknown> => page.waitForSelector('.selfie-photo img', { timeout: WAIT_MS });
/** Every shot of the shutter there has been: `Selfie.take`, counted. */
const shots = (page: Page): Promise<number> => page.evaluate(() => (window as unknown as { shots?: number }).shots ?? 0);
/** Until the camera is in and the pose is held. */
const held = async (page: Page): Promise<void> => {
  await page.waitForFunction(() => (window as unknown as { game: any }).game.selfie?.along === 1, null, { timeout: WAIT_MS });
  await page.waitForSelector('.selfie-shoot', { state: 'visible', timeout: WAIT_MS });
  await page.evaluate((broken) => {
    const seen = window as unknown as { game: any; shots?: number; counted?: true };
    if (seen.counted) return;
    seen.counted = true;
    const kind = Object.getPrototypeOf(seen.game.selfie);
    const { take } = kind;
    kind.take = function (this: unknown) {
      seen.shots = (seen.shots ?? 0) + 1;
      if (broken === 'twice' && seen.shots % 2) kind.take.call(this);
      take.call(this);
    };
  }, BREAK);
};
/** One press of `by`, and the one photo of it. */
const shoot = async (page: Page, by: string, press: () => Promise<void>): Promise<void> => {
  await held(page);
  const before = await shots(page);
  await press();
  await photo(page).catch(() => failures.push(`${by}: no photo`));
  await page.waitForTimeout(300);
  const after = await shots(page);
  expect(after - before === 1, `${by}: ${after - before} photos of one press`);
  expect((await page.locator('.selfie-print').count()) === 1, `${by}: the press that took it closed it as well`);
};
const over = async (page: Page, how: string): Promise<void> => {
  await page.waitForFunction(() => (window as unknown as { game: any }).game.selfie === null, null, { timeout: WAIT_MS }).catch(() => failures.push(`${how}: the selfie is still up`));
};

/** Each control by itself: every one that takes the photo, and every one that leaves without. */
const everyControl = async (page: Page): Promise<void> => {
  let at = 'P, right, Space';
  const saves: string[] = [];
  page.on('download', () => saves.push(at));
  await page.goto(`${BASE}/spawn?seed=${CANONICAL_PARK_SEED}`);
  await page.waitForSelector('#hud-menu .pill--selfie', { state: 'visible', timeout: BOOT_MS });
  await page.keyboard.press('KeyP');
  await shoot(page, 'P', () => page.keyboard.press('KeyP', { delay: 150 }));
  // Held till it is seen: the arrows are read once a frame, a frame may be a long one, and Space is for whichever button is chosen when it comes.
  await page.keyboard.down('ArrowRight');
  await page.waitForFunction(() => document.activeElement?.textContent?.includes('Skip'), null, { timeout: WAIT_MS }).catch(() => failures.push('P, right: Skip is not chosen'));
  await page.keyboard.up('ArrowRight');
  await page.keyboard.press('Space', { delay: 150 });
  await over(page, 'P, right, Space');
  // Held down well into the photo's own buttons being up.
  for (const key of ['Space', 'Enter']) {
    at = key;
    await page.keyboard.press('KeyP');
    await shoot(page, key, () => page.keyboard.press(key, { delay: 1500 }));
    await page.keyboard.press('Escape', { delay: 150 });
    await over(page, `${key}, Escape`);
  }
  at = 'a way out';
  const untaken = await shots(page);
  for (const [how, leave] of [
    ['Escape', () => page.keyboard.press('Escape', { delay: 150 })],
    ['the ✕', () => page.locator('.leave-x').click()],
  ] as const) {
    await page.keyboard.press('KeyP');
    await held(page);
    await leave();
    await over(page, how);
  }
  await plugPad(page);
  await pressPad(page, 4); // LB
  await held(page);
  await pressPad(page, 1); // B
  await over(page, 'B');
  expect((await shots(page)) === untaken, `a way out took a photo`);
  for (const [button, index] of [['LB', 4], ['Y', 3], ['A', 0]] as const) {
    at = button;
    await pressPad(page, 4);
    await shoot(page, button, () => pressPad(page, index));
    await pressPad(page, 1); // B
    await over(page, `${button}, B`);
  }
  expect(saves.length === 0, `skipping saved ${saves.length} files, at ${saves.join('; ')}`);
  if (failures.length === 0) console.log('check:selfie — P, Space, Enter, LB, Y and A each take one photo, and Escape, B and the ✕ none');
};

const browser = await launchServedBrowser(chromium, { channel: 'chromium', headless: true });
try {
  for (const { name, width, height, touch, pets } of [
    { name: 'computer', width: 1280, height: 800, touch: false, pets: 8 },
    { name: 'upright phone', width: 390, height: 844, touch: true, pets: 1 },
  ]) {
    if (!runs('photos')) break;
    const context = await browser.newContext({ viewport: { width, height }, hasTouch: touch, isMobile: touch, acceptDownloads: true });
    context.setDefaultTimeout(WAIT_MS);
    const page = await context.newPage();
    await openUndrawn(page);
    page.on('pageerror', (error) => failures.push(`${name}: the page threw — ${String(error)}`));
    let saves = 0;
    page.on('download', () => (saves += 1));
    await page.goto(`${BASE}/spawn?seed=${CANONICAL_PARK_SEED}`);
    await page.waitForSelector('#hud-menu .pill--selfie', { state: 'visible', timeout: BOOT_MS });
    await page.evaluate(async (count) => {
      const [state, catalogue] = ['/src/state/index.ts', '/src/world/building/shops/catalogue.ts'];
      const { gameStore } = await import(state!);
      const { ALL_CATALOGUE_ITEMS } = await import(catalogue!);
      gameStore.quietly(() => {
        const kinds = ALL_CATALOGUE_ITEMS.filter((item: { id: string }) => item.id.startsWith('pet.'));
        for (const kind of kinds.slice(1, count)) gameStore.givePetOnce(kind);
      });
    }, pets);
    await page.waitForFunction((count) => (window as unknown as { game: any }).game.parade.companions.length >= count, pets, { timeout: WAIT_MS });
    await page.waitForTimeout(3000);
    const before = await park(page);
    await watchPets(page);
    await watchPhone(page);

    const button = page.locator('#hud-menu .pill--selfie');
    if (touch) await button.tap();
    else await button.click();
    await held(page);
    if (BREAK === 'itself') setTimeout(() => void page.evaluate(() => (window as unknown as { game: any }).game.selfie.shoot()), 3000);
    const stoodAt = await page.evaluate(() => (window as unknown as { game: any }).game.elapsed);
    if (touch) await page.touchscreen.tap(width / 2, height / 2);
    else {
      await page.mouse.click(width / 2, height / 2);
      await page.keyboard.press('KeyW', { delay: 1000 });
    }
    // The tallest of the others comes to stand between her and the phone.
    const walker = await page.evaluate(async (broken) => {
      const { game } = window as unknown as { game: any };
      const { npcs } = game.world;
      if (broken === 'walkers') {
        npcs.makeRoom = () => {};
        npcs.inTheWay = null;
      }
      const tallest = npcs.all.reduce((a: any, b: any) => (b.drawnTop > a.drawnTop ? b : a));
      const { face, photoLens, up } = game.selfie;
      const at = face.clone().lerp(photoLens.position, 0.75).addScaledVector(up, game.player.position.distanceTo(face) * -1);
      tallest.stepThroughDoor(at.x, at.y, at.z, 0);
      const { member } = tallest.avatar;
      const { crowd } = npcs.kids;
      const commit = crowd.commit.bind(crowd);
      const seen = { small: 0, whole: 0 };
      crowd.commit = (one: any) => {
        if (one === member) one.root.scale.y < 0.01 ? (seen.small += 1) : (seen.whole += 1); // flat-ok: her size, not a height
        commit(one);
      };
      // She walks on, and in ten long frames she would be well out of the way.
      for (let i = 0; i < 10; i += 1) {
        tallest.stepThroughDoor(at.x, at.y, at.z, 0);
        await new Promise(requestAnimationFrame);
      }
      crowd.commit = commit;
      return seen;
    }, BREAK);
    expect(walker.small >= 8, `${name}: another child between her and the phone was drawn on ${walker.whole} of ${walker.whole + walker.small} frames`);
    await page.waitForTimeout(10_000);
    const [took, wentOn] = [await shots(page), (await page.evaluate(() => (window as unknown as { game: any }).game.elapsed)) - stoodAt];
    expect(took === 0 && (await page.evaluate(() => (window as unknown as { game: any }).game.selfie?.state)) === 'pose', `${name}: ${took} photos in ten seconds with no press of the shutter`);
    expect(wentOn > 2, `${name}: the park went on ${wentOn.toFixed(1)} s in ten`);
    const placed = await page.evaluate(() =>
      ['.selfie-shoot', '.selfie-mode', '.leave-x'].map((which) => {
        const one = document.querySelector(which)!;
        const { x, y, width, height } = one.getBoundingClientRect();
        const top = document.elementFromPoint(x + width / 2, y + height / 2);
        // The word lets a press through, to what is behind it.
        return { which, x, y, width, height, clear: which === '.selfie-mode' || (top !== null && one.contains(top)) };
      }),
    );
    const shut = betweenBands(width / height);
    const picture0 = { right: (width * (1 + shut.wide)) / 2, bottom: (height * (1 + shut.tall)) / 2 };
    for (const { which, x, y, width: w, height: h, clear } of placed) {
      expect(clear && x >= 0 && y >= 0 && x + w <= width && y + h <= height, `${name}: ${which} is covered or off the screen, at ${x.toFixed(0)}, ${y.toFixed(0)}`);
      if (which === '.leave-x') continue;
      if (touch) expect(y > picture0.bottom && Math.abs(x + w / 2 - width / 2) < 2, `${name}: ${which} is not in the middle of the black under the picture`);
      else expect(x + w / 2 > picture0.right, `${name}: ${which} is not on the black at the picture's right`);
    }
    expect(placed[0]!.width >= 64, `${name}: the shutter is ${placed[0]!.width.toFixed(0)} px across`);
    expect(placed[1]!.y + placed[1]!.height <= placed[0]!.y, `${name}: SELFIE is not above the shutter`);
    await drawPark(page, true);
    await shoot(page, `${name}, the shutter`, () => (touch ? page.locator('.selfie-shoot').tap() : page.locator('.selfie-shoot').click()));
    if (BREAK === 'crowd') {
      await page.evaluate(() => {
        const { game } = window as unknown as { game: any };
        const { selfie } = game;
        const pose = selfie.pose.bind(selfie);
        selfie.pose = () => {
          pose();
          for (const { root } of selfie.posed) root.position.copy(selfie.face);
        };
      });
      await page.waitForTimeout(500);
    }
    const seen = await measure(page);
    await page.screenshot({ path: `${SHOTS}/${name.replace(' ', '-')}.png` });
    expect(seen.pets.length === pets, `${name}: ${seen.pets.length} of her ${pets} pets are in it`);
    for (const pet of seen.pets) {
      const share = (Math.min(1, pet.right) - Math.max(-1, pet.left)) / (pet.right - pet.left);
      const tall = (Math.min(1, pet.top) - Math.max(-1, pet.bottom)) / (pet.top - pet.bottom);
      // Three quarters each way. The widest, the mouse, rocks from 78% to 88.5% of its width over 60 looks at one selfie,
      // so at 80% it passed or failed by the moment it was looked at (27 Dec 2026).
      expect(share > 0.75 && tall > 0.75, `${name}: ${pet.uid} is cut off — ${(share * 100).toFixed(0)}% of its width and ${(tall * 100).toFixed(0)}% of its height in the photo`);
      // The box of her eyes, nose and mouth.
      const { x, y, radius } = seen.face;
      const across = Math.min(pet.right, x + radius) - Math.max(pet.left, x - radius);
      const up = Math.min(pet.top, y + radius) - Math.max(pet.bottom, y - radius);
      expect(!(across > 0.02 && up > 0.02), `${name}: ${pet.uid} is over her face by ${across.toFixed(2)} by ${up.toFixed(2)}`);
    }
    const saving = page.waitForEvent('download', { timeout: WAIT_MS });
    // Where something fails before it is waited for, that is what to say.
    saving.catch(() => {});
    const save = page.locator('.selfie-button', { hasText: 'Save' });
    if (touch) await save.tap();
    else await save.click();
    const file = await saving;
    const path = `${SHOTS}/${name.replace(' ', '-')}.jpg`;
    await file.saveAs(path);
    const bytes = readFileSync(path);
    expect(/^Land of Good Places selfie \d{4}-\d\d-\d\d \d\d\.\d\d\.\d\d\.jpg$/.test(file.suggestedFilename()), `${name}: the file is called "${file.suggestedFilename()}"`);
    const picture = await page.evaluate(async (base64) => {
      const image = new Image();
      image.src = `data:image/jpeg;base64,${base64}`;
      await image.decode();
      const canvas = document.createElement('canvas');
      canvas.width = 64;
      canvas.height = 48;
      const pen = canvas.getContext('2d')!;
      pen.drawImage(image, 0, 0, 64, 48);
      const { data } = pen.getImageData(0, 0, 64, 48);
      const colours = new Set<number>();
      for (let i = 0; i < data.length; i += 4) colours.add(((data[i]! >> 5) << 6) | ((data[i + 1]! >> 5) << 3) | (data[i + 2]! >> 5));
      return { width: image.naturalWidth, height: image.naturalHeight, colours: colours.size };
    }, bytes.toString('base64'));
    expect(bytes[0] === 0xff && bytes[1] === 0xd8, `${name}: the file is not a JPEG`);
    expect(picture.width === WIDTH && picture.height === HEIGHT, `${name}: the photo is ${picture.width} by ${picture.height}, not ${WIDTH} by ${HEIGHT}`);
    expect(picture.colours > 20, `${name}: the photo has ${picture.colours} colours in it: nothing was drawn`);

    if (BREAK === 'leave') {
      await page.evaluate(() => {
        const { game } = window as unknown as { game: any };
        for (const { root } of game.selfie.posed) root.position.y += 5; // flat-ok: only a break, to be caught
        const kept = game.selfie.kept;
        for (const one of kept) one.position.copy(one.object.position);
        game.selfie.unpose = () => {};
        game.parade.update = () => {};
      });
    }
    await drawPark(page, false);
    await over(page, `${name}, Save`);
    await page.waitForTimeout(100);
    const phone = await page.evaluate(() => (window as unknown as { phoneSeen: PhoneSeen[] }).phoneSeen);
    for (const [way, frames] of [
      ['in', phone.filter(({ phase }) => phase === 'pose')],
      ['out', phone.filter(({ phase }) => phase === 'home').reverse()],
    ] as const) {
      const gone = frames.findIndex(({ out, along }) => !out && along > 0);
      const shown = gone < 0 ? frames : frames.slice(0, gone);
      expect(shown.filter(({ out, along }) => out && along > 0).length > 3, `${name}, ${way}: the phone was out on ${shown.length} frames`);
      expect(gone < 0 || !frames.slice(gone).some(({ inFrame }) => inFrame), `${name}, ${way}: the phone goes at ${frames[gone]?.along.toFixed(2)} of the way with some of it still in the picture`);
      const loose = Math.max(...shown.filter(({ along }) => along > 0.2).map(({ fromHand }) => fromHand));
      expect(loose < 0.002, `${name}, ${way}: the phone is ${loose.toFixed(3)} m out of her hand`);
    }
    const taken = phone.findLast(({ phase }) => phase === 'print' || phase === 'flash');
    for (const [what, [far, turned]] of Object.entries({ "the photo's lens": taken?.toLens ?? [NaN, NaN], 'the view': taken?.toView ?? [NaN, NaN] })) {
      expect(far < 0.001 && turned < 0.002, `${name}: ${what} is ${far.toFixed(4)} m and ${turned.toFixed(4)} radians from the phone's own`);
    }
    console.log(`check:selfie — ${name}: the phone in her hand on ${phone.filter(({ out }) => out).length} frames, and the view its own lens to ${((taken?.toView[0] ?? NaN) * 1000).toFixed(2)} mm`);
    console.log(`check:selfie — ${name}: held ten seconds with no photo, the park ${wentOn.toFixed(1)} s on; then one press, one photo`);
    const after = await park(page);
    expect(after === before, `${name}: not as it was — before "${before}", after "${after}"`);
    const { stood, now } = await page.evaluate(() => {
      const seen = window as unknown as { petsBefore: Stood[]; petsAfter: Stood[] };
      return { stood: seen.petsBefore, now: seen.petsAfter };
    });
    expect(stood.length > 0, `${name}: no pet was standing anywhere before it, so this proves nothing about where they are after`);
    for (const pet of stood) {
      const is = now.find((one) => one.uid === pet.uid);
      // It has had the park to wander about in meanwhile (`petWander.ts`): on the ground or in a hop off it, at its own size.
      const moved = is ? Math.abs(is.up - pet.up) : Infinity;
      expect(!!is && moved < 1.5 && Math.abs(is.scale - pet.scale) < 0.1, `${name}: ${pet.uid} is ${moved.toFixed(2)} m higher or lower over the ground than before the selfie, at ${is?.scale.toFixed(2)} its size`);
    }
    expect(saves === 1, `${name}: ${saves} files saved by one Save`);

    // Held where the bands are shut, with only the picture on the screen.
    await page.addStyleTag({ content: '.selfie-shutter, .leave-x { opacity: 0 }' });
    await page.evaluate(() => (window as unknown as { game: any }).game.takeSelfie());
    await page.waitForFunction(() => (window as unknown as { game: any }).game.selfie, null, { timeout: WAIT_MS });
    await page.evaluate((broken) => {
      const { selfie } = (window as unknown as { game: any }).game;
      if (broken === 'nobands') Object.defineProperty(selfie, 'between', { get: () => ({ wide: 1, tall: 1 }) });
      const update = selfie.update.bind(selfie);
      selfie.update = () => update(selfie.along < 1 ? 0.05 : 0);
    }, BREAK);
    await page.waitForFunction(() => (window as unknown as { game: any }).game.selfie.along === 1, null, { timeout: WAIT_MS });
    await drawPark(page, true);
    const wanted = betweenBands(width / height);
    const [side, lid] = [(1 - wanted.wide) / 2, (1 - wanted.tall) / 2];
    const dark = await page.evaluate(
      async ([base64, side, lid]) => {
        const image = new Image();
        image.src = `data:image/png;base64,${base64}`;
        await image.decode();
        const canvas = document.createElement('canvas');
        const [wide, tall] = [(canvas.width = image.naturalWidth), (canvas.height = image.naturalHeight)];
        const pen = canvas.getContext('2d')!;
        pen.drawImage(image, 0, 0);
        const { data } = pen.getImageData(0, 0, wide, tall);
        const black = (x: number, y: number): boolean => data[(y * wide + x) * 4]! + data[(y * wide + x) * 4 + 1]! + data[(y * wide + x) * 4 + 2]! === 0;
        const run = (length: number, at: (i: number) => boolean): number => {
          let i = 0;
          while (i < length && at(i)) i += 1;
          return i / length;
        };
        // Along a line just inside the picture's own left edge, and one just under its top.
        const [x, y] = [Math.round(side * wide) + 8, Math.round(lid * tall) + 8];
        return {
          left: run(wide, (i) => black(i, y)),
          right: run(wide, (i) => black(wide - 1 - i, y)),
          top: run(tall, (i) => black(x, i)),
          bottom: run(tall, (i) => black(x, tall - 1 - i)),
        };
      },
      [(await page.screenshot()).toString('base64'), side, lid] as const,
    );
    await page.evaluate(() => (window as unknown as { game: any }).game.selfie.end());
    await page.addStyleTag({ content: '.selfie-shutter, .leave-x { opacity: 1 !important }' });
    await drawPark(page, false);
    for (const [where, is, should] of [['left of', dark.left, side], ['right of', dark.right, side], ['above', dark.top, lid], ['below', dark.bottom, lid]] as const) {
      expect(Math.abs(is - should) < 0.005, `${name}: ${(is * 100).toFixed(1)}% of the screen is black ${where} the picture, not ${(should * 100).toFixed(1)}%`);
    }

    if (!touch) {
      // No pets with her at all, and kept with one press.
      await page.evaluate(async () => {
        const state = '/src/state/index.ts';
        const { gameStore } = await import(state);
        for (const pet of gameStore.get().inventory.filter((item: { following: boolean }) => item.following)) gameStore.setFollowing(pet.uid, false);
      });
      await page.waitForFunction(() => (window as unknown as { game: any }).game.parade.companions.length === 0, null, { timeout: WAIT_MS });
      await page.keyboard.press('KeyP');
      await shoot(page, 'P, alone', () => page.keyboard.press('KeyP', { delay: 150 }));
      const alone = await measure(page);
      expect(alone.pets.length === 0 && Math.abs(alone.face.x) < 0.2 && Math.abs(alone.face.y) < 0.4, `${name}: with no pets, ${alone.pets.length} pets, her face at ${alone.face.x.toFixed(2)}, ${alone.face.y.toFixed(2)}`);
      const kept = page.waitForEvent('download', { timeout: WAIT_MS });
      await page.keyboard.press('Enter', { delay: 150 });
      await kept;
      await over(page, 'P, Enter');
      expect(saves === 2, `${name}: Enter saved ${saves - 1} files`);
    }
    console.log(`check:selfie — ${name}: ${seen.pets.length} pets in the photo, ${picture.width} by ${picture.height}, ${picture.colours} colours, ${Math.round(bytes.length / 1024)} KB, "${file.suggestedFilename()}"`);
    await context.close();
  }

  const context = await browser.newContext({ viewport: { width: 1280, height: 800 } });
  context.setDefaultTimeout(WAIT_MS);
  const page = await context.newPage();
  page.on('pageerror', (error) => failures.push(`elsewhere: the page threw — ${String(error)}`));
  if (runs('sights') || runs('wheel')) {
    await page.goto(`${BASE}/spawn?seed=${CANONICAL_PARK_SEED}`);
    await page.waitForSelector('#hud-menu .pill--selfie', { state: 'visible', timeout: BOOT_MS });
    const sights = await selfieSights(page, BREAK, PART === '' ? undefined : PART === 'wheel');
    const least = PART === '' ? 12 : PART === 'wheel' ? 4 : 8;
    expect(sights.length >= least, `in sight: only ${sights.length} places had room for one, not ${least}`);
    for (const { place, steps } of sights) {

      // Behind something in the park's own view before it (on the big wheel's launch pad, under its cars), she is in sight by a quarter of the way.
      const from = (steps[0]?.[1] ?? 1) < 0.5 ? 0.25 : 0.05;
      const hidden = steps.filter(([along, head, phone]) => (along > from && head < 0.5) || (along > ARM_OUT && phone !== null && phone < 0.5));
      const [along, head, phone] = hidden[0] ?? [0, 1, 1];
      expect(hidden.length === 0, `${place}: hidden on ${hidden.length} of ${steps.length} steps in — first at ${along.toFixed(2)} of the way, ${(head * 100).toFixed(0)}% of her head and ${((phone ?? 1) * 100).toFixed(0)}% of the phone seen`);
    }
    console.log(`check:selfie — in sight all the way in, least of her head: ${sights.map(({ place, steps }) => `${place} ${(Math.min(...steps.slice(1).map(([, head]) => head)) * 100).toFixed(0)}%`).join(', ')}`);
  }

  if (runs('rides')) {
    // How many photos a press takes, and not what is in them.
    await openUndrawn(page);
    await everyControl(page);
  }
  for (const { path, holder } of [
    { path: 'skyride', holder: 'the coaster' },
    { path: 'fireworks', holder: 'the fireworks' },
  ]) {
    if (!runs('rides')) break;
    await page.goto(`${BASE}/${path}?seed=${CANONICAL_PARK_SEED}`);
    const pill = page.locator('.hud-bar--selfie .pill--selfie');
    await pill.waitFor({ state: 'visible', timeout: BOOT_MS }).catch(() => failures.push(`${path}: there is no button`));
    await page.evaluate((broken) => {
      const seen = window as unknown as { game: any; ride: { frames: number; stopped: number; held: string[]; moved: number } };
      const { game } = seen;
      const ride = (seen.ride = { frames: 0, stopped: 0, held: [] as string[], moved: 0 });
      if (broken === 'nosparks' && game.world.fireworks) {
        game.world.fireworks.sparks?.mesh.layers.disableAll();
      }
      let last: any = null;
      let during = false;
      let time = game.world.fireworks.clock;
      const look = (): void => {
        if (game.selfie) {
          during = true;
          if (broken === 'stopped') game.world.coaster.update = () => {};
          const at = game.player.position.clone();
          const now = game.world.fireworks.clock;
          const step = last ? at.distanceTo(last) : 1;
          if (last && step === 0 && now === time) ride.stopped += 1;
          ride.moved += last ? step : 0;
          ride.frames += 1;
          ride.held.push(game.player.rideHolder?.holding ?? 'nothing');
          [last, time] = [at, now];
        } else if (during) return;
        requestAnimationFrame(look);
      };
      look();
    }, BREAK);
    await pill.click();
    await held(page);
    // The shutter is hers to press when there is something in the sky.
    if (path === 'fireworks') await page.waitForFunction(() => (window as unknown as { game: any }).game.world.fireworks.clock > 16.5, null, { timeout: WAIT_MS });
    await drawPark(page, true);
    await shoot(page, path, () => page.locator('.selfie-shoot').click());
    await page.screenshot({ path: `${SHOTS}/${path}.png` });
    await drawPark(page, false);
    await page.keyboard.press('Escape');
    await over(page, path);
    const { ride, back, secret } = await page.evaluate(async () => {
      const { game, ride } = window as unknown as { game: any; ride: { frames: number; stopped: number; held: string[]; moved: number } };
      const state = '/src/state/index.ts';
      const { gameStore } = await import(state);
      return { ride: { ...ride, held: [...new Set(ride.held)] }, back: game.cameraOverride !== null && game.view === game.cameraOverride, secret: gameStore.get().collection['secret.sparklySelfie'] !== undefined };
    });
    expect(ride.held.join() === holder, `${path}: during it she was held by ${ride.held.join(', ')}`);
    expect(ride.frames > 5 && ride.stopped < ride.frames * 0.2, `${path}: it stood still on ${ride.stopped} of ${ride.frames} frames of a selfie`);
    expect(back, `${path}: its own view is not back afterwards`);
    expect(secret === (path === 'fireworks'), `${path}: the secret of fireworks in the photo is ${secret ? '' : 'not '}found`);
    console.log(`check:selfie — ${path}: ${ride.frames} frames of it, ${ride.stopped} still, ${ride.moved.toFixed(1)} m on, fireworks in the photo: ${String(secret)}`);
  }

  if (runs('flash')) {
    await openUndrawn(page);
    const place = `/selfie?seed=${CANONICAL_PARK_SEED}&pos=0,20&facing=0`;
    for (const { where, path, flashes } of [
      { where: 'by day', path: `${place}&timeOfDay=13:00`, flashes: 0 },
      { where: 'outside at night', path: `${place}&timeOfDay=22:00`, flashes: 1 },
      { where: "in the castle's hall", path: `/skyride-castle?seed=${CANONICAL_PARK_SEED}&selfie=1`, flashes: 1 },
    ]) {
      await page.goto(`${BASE}${path}`);
      await page.waitForFunction(() => !!(window as unknown as { game?: any }).game?.selfie, null, { timeout: BOOT_MS });
      if (path.startsWith('/skyride')) {
        // Held in the middle of the hall, however slowly it is drawn here.
        await page.waitForFunction(
          () => {
            const { coaster } = (window as unknown as { game?: any }).game?.world ?? {};
            const [span, at] = [coaster?.route?.castleSpan, coaster?.herCar?.distance];
            if (!span || !(at > (span.from + span.to) / 2 - 2 && at < span.to)) return false;
            coaster.update = () => {};
            return true;
          },
          null,
          { timeout: BOOT_MS, polling: 'raf' },
        );
      }
      await held(page);
      await page.evaluate((broken) => {
        const seen = window as unknown as { game: any; flash: { peaks: number; most: number; photo: HTMLCanvasElement | null } };
        const { selfie } = seen.game;
        const { light, host } = selfie;
        const flash = (seen.flash = { peaks: 0, most: 0, photo: null as HTMLCanvasElement | null });
        if (broken === 'noflash') light.fire = () => {};
        if (broken === 'always') host.night = () => true;
        if (broken === 'never') host.night = () => false;
        if (broken === 'evenly') {
          const shine = light.shine.bind(light);
          light.shine = (dt: number, lens: unknown, _far: number, up: number) => shine(dt, lens, 1000, up);
        }
        if (broken === 'strobe') setTimeout(() => light.fire(), 700);
        const picture = host.picture;
        host.picture = (camera: unknown, width: number, ...rest: unknown[]) => {
          const drawn = picture(camera, width, ...rest);
          if (width > 1000) flash.photo = drawn;
          return drawn;
        };
        let was = 0;
        const look = (): void => {
          const now = Number(document.querySelector<HTMLElement>('.selfie-flash')?.style.opacity ?? 0);
          if (now > was) flash.peaks += 1;
          flash.most = Math.max(flash.most, now);
          was = now;
          if (seen.game.selfie) requestAnimationFrame(look);
        };
        look();
      }, BREAK);
      await drawPark(page, true);
      await shoot(page, where, () => page.locator('.selfie-shoot').click());
      await page.screenshot({ path: `${SHOTS}/flash-${where.replaceAll(/[^a-z]+/g, '-')}.png` });
      await drawPark(page, false);
      // So a second one would have been seen.
      await page.waitForTimeout(1500);
      const { peaks, most, face, dark } = await page.evaluate(async () => {
        const { flash, game } = window as unknown as { flash: { peaks: number; most: number; photo: HTMLCanvasElement }; game: any };
        const three = '/node_modules/.vite/deps/three.js';
        const { Color, SRGBColorSpace } = (await import(three)) as typeof import('three');
        const small = document.createElement('canvas');
        [small.width, small.height] = [160, 120];
        const pen = small.getContext('2d')!;
        pen.drawImage(flash.photo, 0, 0, 160, 120);
        const lights = (x: number, y: number, w: number, h: number): number[] => {
          const { data } = pen.getImageData(x, y, w, h);
          const found: number[] = [];
          for (let i = 0; i < data.length; i += 4) {
            const { r, g, b } = new Color().setRGB(data[i]! / 255, data[i + 1]! / 255, data[i + 2]! / 255, SRGBColorSpace);
            found.push(0.2126 * r + 0.7152 * g + 0.0722 * b);
          }
          return found.sort((one, two) => one - two);
        };
        const skin = new Color(game.selfie.host.skin());
        const hers = lights(67, 72, 26, 29);
        const all = lights(0, 0, 160, 120);
        return { peaks: flash.peaks, most: flash.most, face: hers[hers.length >> 1]! / (0.2126 * skin.r + 0.7152 * skin.g + 0.0722 * skin.b), dark: all.filter((one) => one < 0.03).length / all.length };
      });
      expect(peaks === flashes, `${where}: ${peaks} flashes of one press, not ${flashes}`);
      expect(face > 0.4 && face < 0.85, `${where}: her face gives back ${face.toFixed(2)} of the light in the photo, not 0.4 to 0.85`);
      if (flashes) expect(dark > 0.1, `${where}: only ${(dark * 100).toFixed(0)}% of the photo is dark: the flash lights what is far behind her`);
      await page.keyboard.press('Escape');
      await over(page, where);
      const left = await page.evaluate(async () => {
        const shader = '/src/core/phoneLightShader.ts';
        return (await import(shader)).phoneLight.at.w as number;
      });
      expect(left === 0, `${where}: the phone still shines, ${left}, with no phone`);
      console.log(`check:selfie — ${where}: ${peaks} flashes, her face at ${face.toFixed(2)} of its own colour, ${(dark * 100).toFixed(0)}% of the photo dark`);
    }
  }

  if (runs('page')) {
    await page.goto(`${BASE}/spawn?seed=${CANONICAL_PARK_SEED}&timeOfDay=13:00`);
    await page.locator('#hud-menu .pill--selfie').waitFor({ state: 'visible', timeout: BOOT_MS });
    await drawPark(page, true);
    // Every photo goes round by the small picture and the same without the thing; the photo itself is not looked at here.
    /** One selfie on bearing `round` from the middle of the card's thing, her back to it or her face, a wall between or none; whether it went into the book. */
    const one = async (id: string, round: number, how: 'before it' | 'behind a wall' | 'facing it'): Promise<boolean | null> => {
      const stood = await page.evaluate(
        async ([wanted, bearing, way, broken]) => {
          const three = '/node_modules/.vite/deps/three.js';
          const { Box3, BoxGeometry, Frustum, Matrix4, Mesh, MeshBasicMaterial, Sphere, Vector3 } = (await import(three)) as typeof import('three');
          const state = '/src/state/index.ts';
          const { gameStore, SELFIES } = await import(state);
          const { game } = window as unknown as { game: any };
          // Nothing in the book but this may be new, or the reveals of the others come first.
          gameStore.quietly(() => {
            for (const card of SELFIES) if (card.id !== wanted) gameStore.collect(card.id, card.name, 'selfie', 'shelf');
          });
          // An earlier photo may have had more than its own thing in it.
          Reflect.deleteProperty(gameStore.get().collection, wanted);
          let scene = game.player.group;
          while (scene.parent) scene = scene.parent;
          const thing = scene.getObjectByName(SELFIES.find((card: any) => card.id === wanted).needs.seen[0]);
          const { center, radius } = new Box3().setFromObject(thing).getBoundingSphere(new Sphere());
          const angle = (bearing / 8) * Math.PI * 2;
          const off = radius + 3;
          game.enterDebugSpawn(center.x + Math.sin(angle) * off, center.z + Math.cos(angle) * off, undefined, way === 'facing it' ? angle + Math.PI : angle);
          await new Promise((done) => setTimeout(done, 600));
          const at = new Vector3().copy(game.player.position);
          // Not where she was asked to be: something is there.
          if (Math.hypot(at.x - center.x - Math.sin(angle) * off, at.z - center.z - Math.cos(angle) * off) > 1.5) return 'moved';
          const inPhoto = '/src/selfie/inPhoto.ts';
          await import(inPhoto);
          if (!game.takeSelfie()) return 'refused';
          while (!game.selfie) await new Promise((done) => setTimeout(done, 50));
          const { host } = game.selfie;
          const picture = host.picture;
          host.picture = (lens: any, width: number, height: number, exposure: number, again?: boolean) => {
            const drawn = picture(lens, width, height, exposure, again);
            if (again && broken === 'anything') drawn.getContext('2d').fillRect(0, 0, width, height);
            return again && broken === 'unlooked' ? (window as unknown as { was: HTMLCanvasElement }).was : ((window as unknown as { was: HTMLCanvasElement }).was = drawn);
          };
          // The view has gone into the phone: the lens is where it will be.
          while (!game.selfie.held) await new Promise((done) => setTimeout(done, 50));
          await new Promise((done) => setTimeout(done, 300));
          const { photoLens, face } = game.selfie;
          if (way === 'facing it') {
            // She may have turned right round for it, near one of the things worth a turn: then it is in the photo, and rightly.
            photoLens.updateMatrixWorld();
            const seen = new Frustum().setFromProjectionMatrix(new Matrix4().multiplyMatrices(photoLens.projectionMatrix, photoLens.matrixWorldInverse));
            if (seen.intersectsBox(new Box3().setFromObject(thing))) {
              return 'in it';
            }
          }
          if (way === 'behind a wall') {
            // Square across the lens, just behind her.
            const wall = new Mesh(new BoxGeometry(60, 60, 0.2), new MeshBasicMaterial({ color: 0x8899aa }));
            wall.name = 'the wall of the check';
            wall.position.copy(face).add(new Vector3().subVectors(face, photoLens.position).setLength(2.2));
            wall.lookAt(photoLens.position);
            scene.add(wall);
          }
          return true;
        },
        [id, round, how, BREAK] as const,
      );
      if (stood === 'in it') {
        await page.keyboard.press('Escape');
        await over(page, id);
      }
      if (stood === 'refused') throw new Error(`${id} ${how}: the button took none`);
      if (stood !== true) return null;
      await shoot(page, `${id} ${how}`, () => page.locator('.selfie-shoot').click());
      const got = await page.evaluate(async (wanted) => {
        const state = '/src/state/index.ts';
        return (await import(state)).gameStore.get().collection[wanted]?.discovered === true;
      }, id);
      await page.keyboard.press('Escape');
      await over(page, id);
      if (got) {
        const shown = await page
          .waitForFunction(() => (window as unknown as { game: any }).game.cuteODex.isOpen && document.body.innerText, null, { timeout: WAIT_MS })
          .then((text) => text.jsonValue() as Promise<string>)
          .catch(() => '');
        const name = await page.evaluate(async (wanted) => {
          const state = '/src/state/index.ts';
          const { gameStore, SELFIES } = await import(state);
          const { game } = window as unknown as { game: any };
          for (let i = 0; i < 80 && game.cuteODex.isOpen; i += 1) {
            // Put away first: one closed while it is up front comes up again.
            if (game.cuteODex.revealing) game.cuteODex.revealPress();
            else game.cuteODex.close();
            await new Promise((done) => setTimeout(done, 100));
          }
          Reflect.deleteProperty(gameStore.get().collection, wanted);
          return SELFIES.find((card: any) => card.id === wanted).name as string;
        }, id);
        expect(shown.toLowerCase().includes(name.toLowerCase()), `${id}: the book did not open to show “${name}”`);
      }
      await page.evaluate(() => {
        let scene = (window as unknown as { game: any }).game.player.group;
        while (scene.parent) scene = scene.parent;
        scene.getObjectByName('the wall of the check')?.removeFromParent();
      });
      return got;
    };
    for (const id of ['selfie.parkSign', 'selfie.castle', 'selfie.fountain']) {
      let round = 0;
      let tried = 0;
      while (round < 8) {
        const got = await one(id, round, 'before it');
        if (got !== null) tried += 1;
        if (got) break;
        round += 1;
      }
      expect(round < 8, `${id}: not in the book from any of ${tried} places round it`);
      if (round === 8) continue;
      expect((await one(id, round, 'behind a wall')) === false, `${id}: in the book with a wall between it and her`);
      let facing: boolean | null = null;
      for (let from = 0; from < 8 && facing === null; from += 1) facing = await one(id, from, 'facing it');
      expect(facing === false, `${id}: ${facing === null ? 'it was in the picture from every place round it' : 'in the book with it out of the picture'}`);
      console.log(`check:selfie — ${id}: in the book from place ${round}, the ${tried}th she could stand on; not behind a wall, nor facing it`);
    }
  }

  if (runs('wheel')) {
    await page.goto(`${BASE}/hotel-suite?seed=${CANONICAL_PARK_SEED}`);
    const button = page.locator('#hud-menu .pill--selfie');
    await button.waitFor({ state: 'visible', timeout: BOOT_MS });
    await letAnywhere(page);
    await page.evaluate(() => {
      const { hotel } = (window as unknown as { game: any }).game.world;
      hotel.interactZones().find((zone: { id: string }) => zone.id.startsWith('hotel-bed-')).actions()[0].run();
    });
    await page.waitForFunction(() => (window as unknown as { game: any }).game.world.hotel.isNapping, null, { timeout: WAIT_MS });
    await page.waitForTimeout(300);
    expect(!(await button.isVisible()), 'asleep: the button is there');
    await page.keyboard.press('KeyP');
    await page.waitForTimeout(300);
    expect(!(await taking(page)), 'asleep: P took a selfie');

    await page.goto(`${BASE}/keeb-kerb?level=1&seed=${CANONICAL_PARK_SEED}`);
    await page.waitForFunction(() => (window as unknown as { game?: any }).game?.miniGames.phase === 'play', null, { timeout: BOOT_MS });
    await letAnywhere(page);
    await plugPad(page);
    await pressPad(page, 4); // LB
    expect(!(await taking(page)), 'Keeb-Kerb: LB took a selfie');
  }
  await context.close();
  if (failures.length === 0 && runs('wheel')) console.log('check:selfie — asleep there is no button, and LB in Keeb-Kerb is its own');
} catch (error) {
  failures.push(`stopped there — ${String(error).split('\n')[0]}`);
} finally {
  await browser.close().catch(() => {});
}
if (failures.length > 0) {
  for (const failure of failures) console.error(`  ✗ ${failure}`);
  console.error(`check:selfie FAILED — ${failures.length} problem(s)`);
  process.exit(1);
}
console.log(`check:selfie OK — screenshots and the saved files in ${SHOTS}`);
