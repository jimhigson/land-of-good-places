/**
 * **`check:keeb-kerb-pet-browser` — she asks the Keeb-Kerb wandering the arcade,
 * in a real browser, on a fresh profile** (#799).
 *
 * Jim, 2 Dec 2026: *"The pet can be collected by catching it walking around
 * inside the arcade."* So, with nothing but real input:
 *
 * 1. **Fresh profile, no Keeb-Kerb.** `/arcade-door` stands her outside the
 *    coin-door; nobody in her line is a Keeb-Kerb, and nothing has been saved.
 * 2. **She walks in.** ↑ held, real key events, through the door's own trigger
 *    — not a deep link into the room.
 * 3. **Keeb-Kerb is there, wandering**, and every time it is looked at for the
 *    rest of the visit it is its own radius clear of every cabinet, the
 *    doorway and every spot she is invited to stand (`arcadeFloorClear`, the
 *    plan the creature itself obeys; `test/arcade/wildKeebKerb.test.ts` runs
 *    its control and every frame).
 * 4. **She asks it to join her** (#1085; the scene itself is
 *    `check:invite-pets`): a mouse click on it, projected from the game's own
 *    camera, then one on its *"Invite to join"* chip. When it cannot be clicked
 *    from where she stands (off screen, or hidden behind the claw machine), she
 *    walks {@link WALK_TOWARDS_M} towards it on a click of the floor.
 *
 *    **She presses only what she means** ({@link aimAt}). Every chip floats
 *    over its thing, and the claw machine's *"Play"* hangs just above its top:
 *    exactly where a Keeb-Kerb hiding behind the machine is drawn. A click
 *    there used to start the claw game, which holds her at its controls; and a
 *    *"Invite to join"* found a moment earlier could turn into the Keeb-Kerb
 *    cabinet's *"Play"* under the pointer as she walked into its stand, and
 *    open the mini-game. Either way the chase spent the rest of its 240 s
 *    clicking a park nobody could see (CI on 5688e7b0: 106 clicks, 5 presses,
 *    108 walks, nothing caught). So a click meant for the park reaches only the
 *    park, a press meant for *"Invite to join"* reaches only that chip, and if she
 *    is ever in a game anyway the check says so at once rather than timing out.
 * 5. **It is hers and in her line**: a parade member is `pet.keebKerb`, the
 *    autosave writes it to her inventory following her, and it is gone from the room.
 * 6. **It never comes back**: not in the room over the next
 *    {@link STAYS_GONE_MS}, and not after a reload of the saved game, straight
 *    back into the room.
 *
 * `CHECK_KEEB_KERB_URL` is the server (`with-dev-server` sets it): the dev
 * server, because this reads the dev-only `window.game`. Screenshots go to
 * `CHECK_KEEB_KERB_PET_SHOTS` (default `/tmp/check-keeb-kerb-pet`).
 */
import { mkdirSync } from 'node:fs';
import { chromium, type Page } from 'playwright-core';
import { launchServedBrowser } from './lib/devServerSocket.mts';
import { CANONICAL_PARK_SEED } from '../src/world/parkSeedPool.ts';
import { ARCADE_ORIGIN_X, ARCADE_ORIGIN_Z, arcadeFloorClear, arcadeFloorKeepOuts } from '../src/world/arcade/layout.ts';
import { KEEB_KERB_PET } from '../src/world/building/shops/keebKerbPet.ts';

const BASE = (process.env.CHECK_KEEB_KERB_URL ?? 'http://127.0.0.1:5841').replace(/\/$/, '');
const SHOTS = process.env.CHECK_KEEB_KERB_PET_SHOTS ?? '/tmp/check-keeb-kerb-pet';
const SEED = CANONICAL_PARK_SEED;
const PET_ID = KEEB_KERB_PET.id;
/** A cold dev server builds the park on first visit; the other served checks allow the same. */
const BOOT_TIMEOUT_MS = 240_000;
/**
 * Holding ↑ from the doormat crosses the door's band in 4 to 7 s locally. The
 * budget is wall time on a machine that may be starved of frames, so it is
 * generous; it is a walk of a few metres, not something to race.
 */
const WALK_IN_MS = 30_000;
/** How long the room has to show a Keeb-Kerb once she is in it. It is there from the room's first frame (`WildPets.nextEmergence`: no burrows), so this only covers its body's fetch on a slow machine. */
const APPEARS_MS = 12_000;
/** How long she watches it before chasing, and how far it must cover in that time to count as wandering. */
const WATCH_MS = 8_000;
const WANDERS_M = 1;
/**
 * How long the chase may take: tap, chip, walk, and again if it bolted. A
 * chase has luck in it by design, and CI draws slower than wall time, so this
 * is generous rather than a tight fit to what was seen locally.
 */
const CHASE_MS = 240_000;
/**
 * How long she follows one lunge before pressing again: twice a second, the
 * way a child who means it taps. Each press re-aims her at where it is now
 * (`Selection.commitZone`), so she pursues it rather than visiting where it
 * was. At 1.5 s a lunge, local catches took anything from 5 to 94 s.
 */
const LUNGE_MS = 500;
/**
 * When it cannot be clicked from where she stands — off the bottom of the
 * screen, which the south of the room is while she is in the north — she is
 * walked this far towards it by a click on the floor, which is always on
 * screen this close to her, and the camera brings it back into view.
 */
const WALK_TOWARDS_M = 3;
/**
 * The headings she tries for that walk, degrees off the straight line to it:
 * straight first, then wider either side, until one is open floor that a click
 * walks her across rather than a thing a click would select.
 */
const WALK_FAN_DEG = [0, 30, -30, 60, -60, 90, -90, 120, -120] as const;
/** Where on the creature she aims, metres over the floor: its middle, as before. */
const CREATURE_MIDDLE_Y = 0.6;
/** Clicks keep this far inside the canvas, CSS pixels, and below the Menu button. */
const SCREEN_INSET_PX = 40;
const MENU_CLEAR_PX = 100;
/** How long the room must stay empty after the catch: the roof would have grown three more by then. */
const STAYS_GONE_MS = 12_000;
/** The autosave runs every 5 s (`SaveSystem`); two of those and some. */
const SAVED_MS = 15_000;

mkdirSync(SHOTS, { recursive: true });
const failures: string[] = [];
const fail = (line: string): void => {
  failures.push(line);
  console.error(`  FAIL ${line}`);
};
const ok = (line: string): void => console.log(`  ok   ${line}`);

interface Room {
  inside: boolean;
  her: { x: number; z: number };
  wild: { kind: string; x: number; z: number; radius: number }[];
  line: string[];
  /** A game she is in instead of the park — the claw machine's, or a mini-game's — or `null`. */
  playing: string | null;
}

async function room(page: Page): Promise<Room> {
  return page.evaluate(() => {
    const g = (globalThis as { game?: any }).game;
    const p = g.player.position;
    return {
      inside: g.world.arcade.playerIsInside === true,
      her: { x: p.x, z: p.z },
      wild: g.world.arcadeWildlife.out.map((one: any) => ({ kind: one.kind, x: one.x, z: one.z, radius: one.radius })),
      line: g.parade.members.map((member: any) => member.itemId as string),
      playing: g.world.arcade.clawMachine?.isPlaying === true ? 'the claw machine' : g.miniGames.active === true ? 'a mini-game' : null,
    };
  });
}

async function savedInventory(page: Page): Promise<{ id: string; following?: boolean }[] | null> {
  return page.evaluate(() => {
    const raw = localStorage.getItem('lgp:save');
    if (!raw) return null;
    return (JSON.parse(raw)?.game?.inventory ?? []) as { id: string; following?: boolean }[];
  });
}

/** Every look at the wandering creature, for clause 3: where it stood and whether the plan calls that clear. */
const looks: { x: number; z: number; radius: number; clear: boolean }[] = [];
function look(r: Room): void {
  for (const one of r.wild) {
    if (one.kind !== 'keebKerb') continue;
    const x = one.x - ARCADE_ORIGIN_X;
    const z = one.z - ARCADE_ORIGIN_Z;
    looks.push({ x, z, radius: one.radius, clear: arcadeFloorClear(x, z, one.radius) });
  }
}

/** What a click may reach: the park (the canvas), or the *"Invite to join"* chip and nothing else. */
type Aim = 'park' | 'catch';

/**
 * **She presses only what she means.** Installs, once, a capture-phase guard
 * on the page's pointer and mouse events that lets a click through only to
 * what {@link aimAt} last named: the canvas, for a tap on the park, or a
 * *"Invite to join"* chip. Anything else under the pointer when the event lands — a
 * *"Play"* chip floating over the claw machine where the creature is drawn, or
 * a chip row that changed under the pointer between finding the chip and
 * clicking it — is withheld, as a child withholds a press on a button she did
 * not come for. Real events throughout; the guard only declines to deliver
 * the ones that would land somewhere she did not aim. Withheld presses are
 * counted and printed on every run, so a chase that leans on the guard says so.
 */
async function guardAim(page: Page): Promise<void> {
  await page.evaluate(() => {
    const aim: { want: string | null; withheld: Record<string, number> } = { want: null, withheld: {} };
    const meant = (target: EventTarget | null): boolean => {
      if (aim.want === 'park') return target instanceof HTMLCanvasElement;
      const chip = target instanceof Element ? target.closest('.action-chip') : null;
      return chip !== null && (chip.textContent ?? '').includes('Invite to join');
    };
    for (const type of ['pointerdown', 'mousedown', 'pointerup', 'mouseup', 'click']) {
      window.addEventListener(
        type,
        (event) => {
          if (aim.want === null || meant(event.target)) return;
          event.stopImmediatePropagation();
          event.preventDefault();
          if (type !== 'pointerdown') return;
          const target = event.target instanceof Element ? event.target : null;
          const chip = target?.closest('.action-chip') ?? null;
          const what = chip ? `the "${(chip.textContent ?? '').replace(/\s+/g, ' ').trim()}" chip` : (target?.tagName.toLowerCase() ?? 'nothing');
          const key = `${aim.want === 'park' ? 'a tap on the park' : 'a "Invite to join" press'} that would have landed on ${what}`;
          aim.withheld[key] = (aim.withheld[key] ?? 0) + 1;
        },
        true,
      );
    }
    (globalThis as { petCheckAim?: typeof aim }).petCheckAim = aim;
  });
}

/** Names what the next click is for (see {@link guardAim}). */
async function aimAt(page: Page, want: Aim): Promise<void> {
  await page.evaluate((want) => {
    (globalThis as unknown as { petCheckAim: { want: string } }).petCheckAim.want = want;
  }, want);
}

/** The presses {@link guardAim} has withheld so far, by what she aimed at and what they would have reached. */
async function withheld(page: Page): Promise<Record<string, number>> {
  return page.evaluate(() => (globalThis as unknown as { petCheckAim: { withheld: Record<string, number> } }).petCheckAim.withheld);
}

/**
 * Where on the page the creature's middle is drawn, **if she can see it
 * there**: the game's own tap rule (`Selection`'s ray, nearest pick box first)
 * would pick it. Behind the claw machine the ray finds the machine first, and
 * a click there would select the machine — so it is not clicked; she walks.
 */
async function creatureUnderFinger(page: Page, x: number, z: number): Promise<{ x: number; y: number } | null> {
  return page.evaluate(
    ({ x, z, y, inset, menu }) => {
      const g = (globalThis as { game?: any }).game;
      const camera = g.camera.camera;
      const canvas = document.querySelector('canvas');
      if (!canvas) return null;
      camera.updateMatrixWorld();
      const v = g.player.position.clone().set(x, y, z).project(camera);
      if (v.z > 1) return null;
      const rect = canvas.getBoundingClientRect();
      const px = rect.left + ((v.x + 1) / 2) * rect.width;
      const py = rect.top + ((1 - v.y) / 2) * rect.height;
      if (px < rect.left + inset || px > rect.right - inset || py < rect.top + menu || py > rect.bottom - inset) return null;
      // A chip or a label drawn over it is what a finger there would touch.
      if (!(document.elementFromPoint(px, py) instanceof HTMLCanvasElement)) return null;
      const selection = g.selection;
      selection.raycaster.setFromCamera(selection.ndc.set(v.x, v.y), camera);
      const picked = selection.pickRay(selection.raycaster.ray);
      return typeof picked?.id === 'string' && picked.id.startsWith('wildPet:') ? { x: px, y: py } : null;
    },
    { x, z, y: CREATURE_MIDDLE_Y, inset: SCREEN_INSET_PX, menu: MENU_CLEAR_PX },
  );
}

/**
 * A click on the floor that walks her towards the creature: {@link WALK_TOWARDS_M}
 * along the first heading of a fan about the straight line ({@link WALK_FAN_DEG})
 * whose spot is on screen, has the park drawn under it, and is open floor to the
 * game's own tap rule — so it walks rather than selects. Straight at it is
 * tried first; when the claw machine stands in the way a click on it would
 * select the machine and she would never move, so she goes round, as a child
 * taps the floor beside a thing rather than the thing.
 */
async function floorTowards(page: Page, her: { x: number; z: number }, to: { x: number; z: number }): Promise<{ x: number; y: number } | null> {
  return page.evaluate(
    ({ her, to, metres, fan, inset, menu }) => {
      const g = (globalThis as { game?: any }).game;
      const camera = g.camera.camera;
      const canvas = document.querySelector('canvas');
      if (!canvas) return null;
      camera.updateMatrixWorld();
      const rect = canvas.getBoundingClientRect();
      const selection = g.selection;
      const away = Math.hypot(to.x - her.x, to.z - her.z);
      const step = Math.min(metres, away);
      const heading = Math.atan2(to.x - her.x, to.z - her.z);
      for (const degrees of fan) {
        const a = heading + (degrees * Math.PI) / 180;
        const v = g.player.position.clone().set(her.x + Math.sin(a) * step, 0, her.z + Math.cos(a) * step).project(camera);
        if (v.z > 1) continue;
        const px = rect.left + ((v.x + 1) / 2) * rect.width;
        const py = rect.top + ((1 - v.y) / 2) * rect.height;
        if (px < rect.left + inset || px > rect.right - inset || py < rect.top + menu || py > rect.bottom - inset) continue;
        if (!(document.elementFromPoint(px, py) instanceof HTMLCanvasElement)) continue;
        selection.raycaster.setFromCamera(selection.ndc.set(v.x, v.y), camera);
        if (selection.pickRay(selection.raycaster.ray) !== null) continue;
        return { x: px, y: py };
      }
      return null;
    },
    { her, to, metres: WALK_TOWARDS_M, fan: WALK_FAN_DEG, inset: SCREEN_INSET_PX, menu: MENU_CLEAR_PX },
  );
}

/**
 * A screenshot for whoever reads a failure. Evidence, not an assertion: a
 * loaded machine that cannot draw one in time says so on stderr and the check
 * goes on to the things it does assert.
 */
async function shot(page: Page, name: string): Promise<void> {
  await page.screenshot({ path: `${SHOTS}/${name}.png`, timeout: 20_000 }).catch((error: unknown) => {
    process.stderr.write(`  note: no screenshot ${name}.png (${error instanceof Error ? error.message.split('\n')[0] : String(error)})\n`);
  });
}

/**
 * **Catching it is a collect**, so the Cute-o-dex opens with Keeb-Kerb big
 * over the park and waits for a press (the collect reveal, `ui/DexReveal.ts`).
 * Sent home with a key, which {@link guardAim} does not hold back, and the book
 * then closed with Escape, so what follows is the park running again rather
 * than paused behind the book. Returns the name it showed, or null if none came.
 */
async function putTheRevealAway(page: Page): Promise<string | null> {
  // The phase goes in as an argument: the function runs in the page, where
  // nothing it closes over here exists.
  const phase = (want: string) =>
    // The card comes after the whole scene of asking, some 7 s of the game's
    // time, which CI draws several times slower than the clock.
    page.waitForFunction((w) => document.querySelector<HTMLElement>('.dex-reveal')?.dataset.phase === w, want, { timeout: 90_000 });
  const shown = await phase('big').then(
    () => true,
    (error: unknown) => {
      if (!(error instanceof Error && error.name === 'TimeoutError')) throw error;
      return false;
    },
  );
  if (!shown) return null;
  const name = (await page.textContent('.dex-reveal-name')) ?? '';
  // `DexReveal`'s ARM_SECONDS, in real time: a press sooner than this is ignored.
  await page.waitForTimeout(700);
  await page.keyboard.press('KeyX');
  await phase('off');
  await page.keyboard.press('Escape');
  await page.waitForFunction(() => document.querySelector<HTMLElement>('.cutodex')?.dataset.open !== 'true', undefined, { timeout: 10_000 });
  return name;
}

/**
 * Presses the *"Invite to join"* chip if one is offered within `timeoutMs`: by a
 * click where it is drawn, because it rides on the running creature and never
 * holds still for Playwright's `click()`. Never any other chip — standing at
 * Keeb-Kerb's cabinet offers "Play", which is not what she came for — and
 * {@link guardAim} holds that even when the row changes under the pointer
 * between finding the chip and the click landing.
 *
 * **Offered means she can press it**: the chip row shown, and the chip itself
 * what a finger at its middle touches. A row put away is `opacity: 0;
 * pointer-events: none` (`.action-chips[data-show='false']`), which Playwright
 * still calls visible — so a "Invite to join" left in a put-away row was "pressed"
 * by a click that fell through to the park and walked her there instead. With
 * the guard holding such clicks back, a chase on a row that stayed put away
 * pressed nothing 251 times in 240 s; before the guard, every one of those
 * presses was really a tap on the park, counted as a press.
 */
async function pressCatchIt(page: Page, timeoutMs: number): Promise<boolean> {
  const until = Date.now() + timeoutMs;
  for (;;) {
    const at = await page.evaluate(() => {
      for (const chip of document.querySelectorAll<HTMLElement>('.action-chip')) {
        if (!(chip.textContent ?? '').includes('Invite to join')) continue;
        if (chip.closest(".action-chips[data-show='false']")) continue;
        const box = chip.getBoundingClientRect();
        if (box.width === 0 || box.height === 0) continue;
        const x = box.left + box.width / 2;
        const y = box.top + box.height / 2;
        if (document.elementFromPoint(x, y)?.closest('.action-chip') !== chip) continue;
        (globalThis as unknown as { petCheckAim: { want: string } }).petCheckAim.want = 'catch';
        return { x, y };
      }
      return null;
    });
    if (at) {
      await page.mouse.click(at.x, at.y);
      return true;
    }
    if (Date.now() >= until) return false;
    await page.waitForTimeout(50);
  }
}

const browser = await launchServedBrowser(chromium, { draws: 'when pictured', headless: true });
try {
  const context = await browser.newContext({ viewport: { width: 1280, height: 800 } });
  const page = await context.newPage();
  const errors: string[] = [];
  page.on('pageerror', (error) => errors.push(error.message));

  // 1. Fresh profile, outside the door.
  // **Outside the door, and the boot's cover off**: the game holds one frame
  // while it makes its first shaders, 20 to 26 s of it on this software-drawn
  // browser on a busy machine (26 Dec 2026). Pressed before that, the walk in
  // spent its {@link WALK_IN_MS} on it: 3 runs of 6 took 29.6 s or never got in,
  // and all 8 watched were in within 5.2 s once it was over.
  console.log(`check:keeb-kerb-pet-browser — ${BASE}, seed ${SEED}, fresh profile`);
  await page.goto(`${BASE}/arcade-door?seed=${SEED}`);
  await page.waitForFunction(
    () => {
      const g = (globalThis as { game?: any }).game;
      return !!g?.world?.arcade && !!g.player && !!g.world.arcadeWildlife && !g.world.arcade.isChanging && !g.transitions.wiping && !g.revealHold.holding;
    },
    undefined,
    { timeout: BOOT_TIMEOUT_MS, polling: 200 },
  );
  await page.waitForTimeout(2500);
  let r = await room(page);
  /** Whether she caught it: the reload clauses only mean anything once she has. */
  let caught = false;
  if (r.inside) fail('/arcade-door put her inside the room, not at the door');
  if (r.line.includes(PET_ID)) fail(`a fresh profile already has a Keeb-Kerb in her line: ${r.line.join(', ')}`);
  else ok(`fresh profile: no Keeb-Kerb in her line (${r.line.join(', ') || 'nobody'})`);
  if (r.wild.length > 0) fail(`a Keeb-Kerb is out before she has seen the room: ${JSON.stringify(r.wild)}`);

  // 2. She walks in, holding ↑.
  const walkStarted = Date.now();
  await page.keyboard.down('ArrowUp');
  try {
    while (Date.now() - walkStarted < WALK_IN_MS) {
      await page.waitForTimeout(100);
      r = await room(page);
      if (r.inside) break;
    }
  } finally {
    await page.keyboard.up('ArrowUp');
  }
  if (!r.inside) {
    fail(`holding ↑ for ${WALK_IN_MS} ms did not walk her into the arcade (she is at ${r.her.x.toFixed(1)}, ${r.her.z.toFixed(1)})`);
  } else {
    ok(`walked in through the door in ${((Date.now() - walkStarted) / 1000).toFixed(1)} s`);

    // 3. Keeb-Kerb is there, and wandering.
    const lookStarted = Date.now();
    while (Date.now() - lookStarted < APPEARS_MS) {
      r = await room(page);
      if (r.wild.some((one) => one.kind === 'keebKerb')) break;
      await page.waitForTimeout(100);
    }
    const first = r.wild.find((one) => one.kind === 'keebKerb');
    if (!first) {
      fail(`no Keeb-Kerb wandering the room ${APPEARS_MS} ms after she walked in (out: ${JSON.stringify(r.wild)})`);
    } else {
      ok(`a Keeb-Kerb is in the room at (${first.x.toFixed(1)}, ${first.z.toFixed(1)}), ${((Date.now() - lookStarted) / 1000).toFixed(1)} s after she came in`);
      if (r.wild.length !== 1) fail(`the room has ${r.wild.length} creatures out, expected one Keeb-Kerb: ${JSON.stringify(r.wild)}`);
      await shot(page, '1-wandering');
      let path = 0;
      let last = { x: first.x, z: first.z };
      const watchStarted = Date.now();
      while (Date.now() - watchStarted < WATCH_MS) {
        await page.waitForTimeout(100);
        r = await room(page);
        look(r);
        const now = r.wild.find((one) => one.kind === 'keebKerb');
        if (!now) continue;
        path += Math.hypot(now.x - last.x, now.z - last.z);
        last = { x: now.x, z: now.z };
      }
      if (path < WANDERS_M) fail(`Keeb-Kerb covered only ${path.toFixed(2)} m in ${WATCH_MS} ms: standing, not wandering`);
      else ok(`it wanders: ${path.toFixed(1)} m in ${WATCH_MS / 1000} s`);

      // 4. She catches it: a "Invite to join" chip already offered is pressed; else
      // a click on it, then its chip; else (off screen, or the click did not
      // land on it) a walk towards it — again until it is hers.
      await guardAim(page);
      let taps = 0;
      let chips = 0;
      let walks = 0;
      // Asked, it is hers at once, but it joins her line only when the scene is
      // over, and the scene waits for the Cute-o-dex's card to be put away
      // (`petInvite/scene.ts`): so the chase ends at the asking, and the line is
      // looked at after the card. Waiting for the line first waited for ever.
      const asked = (): Promise<boolean> => page.evaluate(() => (globalThis as { game?: any }).game.invites.active === true);
      const lunge = async (): Promise<void> => {
        // Let her go, the way a child waits; look at it all the while.
        const until = Date.now() + LUNGE_MS;
        while (Date.now() < until) {
          await page.waitForTimeout(100);
          r = await room(page);
          look(r);
          if (r.line.includes(PET_ID) || r.playing) return;
        }
      };
      const chaseStarted = Date.now();
      while (Date.now() - chaseStarted < CHASE_MS) {
        r = await room(page);
        look(r);
        if (r.line.includes(PET_ID)) break;
        if (r.playing) break;
        const target = r.wild.find((one) => one.kind === 'keebKerb');
        if (!target) {
          await page.waitForTimeout(100);
          continue;
        }
        if (await pressCatchIt(page, 0)) {
          chips += 1;
          if (await asked()) break;
          await lunge();
          continue;
        }
        const at = await creatureUnderFinger(page, target.x, target.z);
        if (at) {
          await aimAt(page, 'park');
          await page.mouse.click(at.x, at.y);
          taps += 1;
          if (await pressCatchIt(page, 1000)) {
            chips += 1;
            if (await asked()) break;
            await lunge();
            continue;
          }
        }
        const towards = await floorTowards(page, r.her, target);
        if (towards) {
          await aimAt(page, 'park');
          await page.mouse.click(towards.x, towards.y);
          walks += 1;
        }
        await lunge();
      }
      const shownOff = (await asked()) ? await putTheRevealAway(page) : null;
      await page
        .waitForFunction((id) => (globalThis as { game?: any }).game.parade.members.some((member: any) => member.itemId === id), PET_ID, { timeout: 30_000 })
        .catch(() => {}); // said below, off the line itself
      r = await room(page);
      const held = Object.entries(await withheld(page));
      process.stderr.write(
        `  note: the chase withheld ${held.reduce((sum, [, n]) => sum + n, 0)} press(es) that would have reached something she did not aim at${held.map(([what, n]) => `\n        ${n} × ${what}`).join('')}\n`,
      );
      if (r.playing) {
        fail(`she ended up playing ${r.playing} mid-chase (${taps} clicks on it, ${chips} "Invite to join" presses, ${walks} walks towards it): a press reached something she did not aim at`);
      } else if (!r.line.includes(PET_ID)) {
        fail(`no Keeb-Kerb in her line after ${CHASE_MS / 1000} s of chasing (${taps} clicks on it, ${chips} "Invite to join" presses, ${walks} walks towards it; line: ${r.line.join(', ')})`);
      } else {
        caught = true;
        ok(`asked: Keeb-Kerb is in her line after ${taps} clicks on it, ${chips} "Invite to join" presses and ${walks} walks towards it, ${((Date.now() - chaseStarted) / 1000).toFixed(1)} s`);
        await page.waitForTimeout(1500);
        await shot(page, '2-caught');
        if (shownOff === null) fail('asked, but the Cute-o-dex never opened to show it off');
        else ok(`the Cute-o-dex showed "${shownOff}" off, and was put away`);
      }

      // 5 and 6 are about the catch, so they are asked only once she has made
      // it. CI on 5688e7b0 read "caught, yet still in the room" and "the room
      // grew another" off a chase that never caught anything.
      if (!caught) {
        process.stderr.write('  note: the after-the-catch clauses (gone from the room, saved, never regrown) were not run, because she never caught it\n');
      } else {
        // 5. Gone from the room, and saved as hers.
        if (r.wild.length > 0) fail(`hers, yet still in the room: ${JSON.stringify(r.wild)}`);
        const savedBy = Date.now() + SAVED_MS;
        let saved = await savedInventory(page);
        while (Date.now() < savedBy && !saved?.some((item) => item.id === PET_ID)) {
          await page.waitForTimeout(500);
          saved = await savedInventory(page);
        }
        const mine = saved?.filter((item) => item.id === PET_ID) ?? [];
        if (mine.length !== 1) fail(`the save holds ${mine.length} ${PET_ID} (saved: ${saved === null ? 'nothing' : saved.map((item) => item.id).join(', ')})`);
        else if (mine[0]!.following !== true) fail('saved, but on her shelf rather than walking with her');
        else ok('the autosave has it in her inventory, walking with her');

        // 6. It never comes back: not now, and not after a reload.
        let regrown: Room | null = null;
        const goneStarted = Date.now();
        while (Date.now() - goneStarted < STAYS_GONE_MS) {
          await page.waitForTimeout(250);
          r = await room(page);
          if (r.wild.length > 0) {
            regrown = r;
            break;
          }
        }
        if (regrown) fail(`the room grew another ${regrown.wild[0]!.kind} ${((Date.now() - goneStarted) / 1000).toFixed(1)} s after she caught hers`);
        else ok(`the room stayed empty for ${STAYS_GONE_MS / 1000} s after the catch`);
      }
    }
  }

  // After a reload of the saved game, straight back into the room — only
  // worth asking once she has caught it; otherwise the failure above says why.
  if (!caught) {
    process.stderr.write('  note: the reload clauses were not run, because she never caught it\n');
  } else {
    await page.goto(`${BASE}/arcade?seed=${SEED}`);
    await page.waitForFunction(
      () => {
        const g = (globalThis as { game?: any }).game;
        return g?.world?.arcade?.playerIsInside === true && !g.world.arcade.isChanging;
      },
      undefined,
      { timeout: BOOT_TIMEOUT_MS, polling: 200 },
    );
    let back = await room(page);
    const backStarted = Date.now();
    while (Date.now() - backStarted < STAYS_GONE_MS && back.wild.length === 0) {
      await page.waitForTimeout(250);
      back = await room(page);
    }
    if (back.wild.length > 0) fail(`after a reload the room has a Keeb-Kerb again: ${JSON.stringify(back.wild)}`);
    else ok(`after a reload, back in the room for ${STAYS_GONE_MS / 1000} s: no Keeb-Kerb wandering`);
    if (!back.line.includes(PET_ID)) fail(`after a reload Keeb-Kerb is not in her line (${back.line.join(', ')})`);
    else ok('after a reload Keeb-Kerb is still in her line');
    await shot(page, '3-after-reload');
  }

  // 3, over the whole visit.
  const inside = looks.filter((one) => !one.clear);
  if (looks.length === 0) fail('never once looked at a Keeb-Kerb in the room: clause 3 measured nothing');
  else if (inside.length > 0) {
    const worst = inside[0]!;
    fail(`${inside.length} of ${looks.length} looks had Keeb-Kerb inside a keep-out (cabinet, doorway or stand spot), first at room (${worst.x.toFixed(2)}, ${worst.z.toFixed(2)}), radius ${worst.radius.toFixed(2)}`);
  } else ok(`all ${looks.length} looks had it its own radius clear of all ${arcadeFloorKeepOuts().length} keep-outs`);

  if (errors.length > 0) fail(`page errors: ${errors.join(' | ')}`);
  await context.close();
} finally {
  await browser.close();
}

if (failures.length > 0) {
  console.error(`check:keeb-kerb-pet-browser — ${failures.length} failure(s); screenshots in ${SHOTS}`);
  process.exit(1);
}
console.log(`check:keeb-kerb-pet-browser — passed; screenshots in ${SHOTS}`);
