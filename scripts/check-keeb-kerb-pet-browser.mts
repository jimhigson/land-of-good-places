/**
 * **`check:keeb-kerb-pet-browser` — she catches Keeb-Kerb wandering the arcade,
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
 * 4. **She catches it** the way she catches a bunny on the roof: a mouse click
 *    on it (projected from the game's own camera), then a click on the
 *    *"Catch it!"* chip where the chip is drawn — it rides on the running
 *    creature, so it is clicked where it is, the way a finger does, not waited
 *    on to hold still — and again, a lunge at a time, if it bolted before she
 *    got there. Each lunge is given {@link LUNGE_MS}, about what a child waits
 *    before tapping again.
 * 5. **It is hers and in her line**: a parade member is `pet.keebKerb`, the
 *    autosave writes it to her inventory unstowed, and it is gone from the room.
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
import { CANONICAL_PARK_SEED } from '../src/world/parkSeedPool.ts';
import { ARCADE_ORIGIN_X, ARCADE_ORIGIN_Z, arcadeFloorClear, arcadeFloorKeepOuts } from '../src/world/arcade/layout.ts';
import { KEEB_KERB_PET } from '../src/world/building/shops/keebKerbPet.ts';

const BASE = (process.env.CHECK_KEEB_KERB_URL ?? 'http://127.0.0.1:5841').replace(/\/$/, '');
const SHOTS = process.env.CHECK_KEEB_KERB_PET_SHOTS ?? '/tmp/check-keeb-kerb-pet';
const SEED = CANONICAL_PARK_SEED;
const PET_ID = KEEB_KERB_PET.id;
/** A cold dev server builds the park on first visit; the other served checks allow the same. */
const BOOT_TIMEOUT_MS = 240_000;
/** Holding ↑ from the doormat crosses the door's band in under two seconds. */
const WALK_IN_MS = 12_000;
/** How long the room has to show a Keeb-Kerb once she is in it: its first appearance is 1.5 s. */
const APPEARS_MS = 12_000;
/** How long she watches it before chasing, and how far it must cover in that time to count as wandering. */
const WATCH_MS = 4_000;
const WANDERS_M = 2;
/** How long the chase may take: tap, chip, walk, and again if it bolted. */
const CHASE_MS = 120_000;
/** How long she follows one lunge before tapping it again. */
const LUNGE_MS = 1_500;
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
    };
  });
}

async function savedInventory(page: Page): Promise<{ id: string; stowed?: boolean }[] | null> {
  return page.evaluate(() => {
    const raw = localStorage.getItem('lgp:save');
    if (!raw) return null;
    return (JSON.parse(raw)?.game?.inventory ?? []) as { id: string; stowed?: boolean }[];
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

/** Where on the page a world point is drawn, through the game's own camera. */
async function screenPoint(page: Page, x: number, y: number, z: number): Promise<{ x: number; y: number } | null> {
  return page.evaluate(
    ({ x, y, z }) => {
      const g = (globalThis as { game?: any }).game;
      const camera = g.camera.camera;
      const canvas = document.querySelector('canvas');
      if (!canvas) return null;
      camera.updateMatrixWorld();
      const v = g.player.position.clone().set(x, y, z).project(camera);
      if (Math.abs(v.x) > 1 || Math.abs(v.y) > 1 || v.z > 1) return null;
      const rect = canvas.getBoundingClientRect();
      return { x: rect.left + ((v.x + 1) / 2) * rect.width, y: rect.top + ((1 - v.y) / 2) * rect.height };
    },
    { x, y, z },
  );
}

const browser = await chromium.launch({ headless: true });
try {
  const context = await browser.newContext({ viewport: { width: 1280, height: 800 } });
  const page = await context.newPage();
  const errors: string[] = [];
  page.on('pageerror', (error) => errors.push(error.message));

  // 1. Fresh profile, outside the door.
  console.log(`check:keeb-kerb-pet-browser — ${BASE}, seed ${SEED}, fresh profile`);
  await page.goto(`${BASE}/arcade-door?seed=${SEED}`);
  await page.waitForFunction(
    () => {
      const g = (globalThis as { game?: any }).game;
      return !!g?.world?.arcade && !!g.player && !!g.world.arcadeWildlife && !g.world.arcade.isChanging;
    },
    undefined,
    { timeout: BOOT_TIMEOUT_MS, polling: 200 },
  );
  await page.waitForTimeout(2500);
  let r = await room(page);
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
      ok(`a wild Keeb-Kerb is in the room at (${first.x.toFixed(1)}, ${first.z.toFixed(1)}), ${((Date.now() - lookStarted) / 1000).toFixed(1)} s after she came in`);
      if (r.wild.length !== 1) fail(`the room has ${r.wild.length} creatures out, expected one Keeb-Kerb: ${JSON.stringify(r.wild)}`);
      await page.screenshot({ path: `${SHOTS}/1-wandering.png` });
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

      // 4. She catches it: click it, then "Catch it!", again if it bolted.
      let taps = 0;
      let chips = 0;
      const chaseStarted = Date.now();
      while (Date.now() - chaseStarted < CHASE_MS) {
        r = await room(page);
        look(r);
        if (r.line.includes(PET_ID)) break;
        const target = r.wild.find((one) => one.kind === 'keebKerb');
        if (!target) {
          await page.waitForTimeout(100);
          continue;
        }
        const at = await screenPoint(page, target.x, 0.6, target.z);
        if (!at) {
          await page.waitForTimeout(200);
          continue;
        }
        await page.mouse.click(at.x, at.y);
        taps += 1;
        const chip = page.locator('.action-chip', { hasText: 'Catch it!' }).first();
        const shown = await chip
          .waitFor({ state: 'visible', timeout: 1500 })
          .then(() => true)
          .catch(() => false);
        const box = shown ? await chip.boundingBox().catch(() => null) : null;
        if (!box) continue;
        await page.mouse.click(box.x + box.width / 2, box.y + box.height / 2);
        chips += 1;
        // Let her lunge, the way a child waits; look at it all the while.
        const walkUntil = Date.now() + LUNGE_MS;
        while (Date.now() < walkUntil) {
          await page.waitForTimeout(100);
          r = await room(page);
          look(r);
          if (r.line.includes(PET_ID)) break;
        }
      }
      r = await room(page);
      if (!r.line.includes(PET_ID)) {
        fail(`no Keeb-Kerb in her line after ${CHASE_MS / 1000} s of chasing (${taps} taps on it, ${chips} "Catch it!" presses; line: ${r.line.join(', ')})`);
      } else {
        ok(`caught: Keeb-Kerb is in her line after ${taps} taps on it and ${chips} "Catch it!" presses, ${((Date.now() - chaseStarted) / 1000).toFixed(1)} s`);
        await page.waitForTimeout(1500);
        await page.screenshot({ path: `${SHOTS}/2-caught.png` });
      }

      // 5. Gone from the room, and saved as hers.
      if (r.wild.length > 0) fail(`caught, yet still in the room: ${JSON.stringify(r.wild)}`);
      const savedBy = Date.now() + SAVED_MS;
      let saved = await savedInventory(page);
      while (Date.now() < savedBy && !saved?.some((item) => item.id === PET_ID)) {
        await page.waitForTimeout(500);
        saved = await savedInventory(page);
      }
      const mine = saved?.filter((item) => item.id === PET_ID) ?? [];
      if (mine.length !== 1) fail(`the save holds ${mine.length} ${PET_ID} (saved: ${saved === null ? 'nothing' : saved.map((item) => item.id).join(', ')})`);
      else if (mine[0]!.stowed === true) fail('saved, but stowed in her backpack rather than walking with her');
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

  // After a reload of the saved game, straight back into the room.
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
  await page.screenshot({ path: `${SHOTS}/3-after-reload.png` });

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
