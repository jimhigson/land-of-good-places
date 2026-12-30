/**
 * **`check:invite-pets` — every way she gets a pet asks it to join her** (#1085),
 * in a real browser. Jim, 25 Dec 2026: *"the player asks them
 * ['Do you want to join my adventure?'] Then they nod. In this the camera should move down to show them both
 * from the side, and be non-interactive while this is playing."*
 *
 * Each source (`/invite?ask=`) on its own fresh profile, with a different device
 * hammering away all through the scene:
 *
 * 1. the scene plays, its beats in order, and is no longer than {@link LONGEST};
 * 2. from the question to the end of the nod **both of them are wholly in the
 *    picture** and most of each is really seen: rays from the camera, against
 *    everything drawn, not the scene's own reckoning (`shot.ts`);
 * 3. the camera is **down at their height and to their side**, **both faces** are seen (the
 *    front of each head, by rays), and the pet's head or body really goes down;
 * 4. **nothing pressed does anything**: she does not move, no book, map, menu or
 *    game opens, and nothing pressed happens afterwards either;
 *    On the roof the other four wild pets are stood round the two of them as she
 *    asks: they walk off first, and are all still there; and they go about again after;
 * 5. it ends with that pet in her line, once, and her own zoom back;
 * 6. the Cute-o-dex's button (or key) pressed **straight after** "Invite to join",
 *    before the game has had another frame, does nothing either (#1145). That
 *    frame is {@link LATE_FRAME_MS} late, to be sure of it. (A pad is only looked
 *    at once a frame, so it has no such moment.)
 *
 * And one page is closed halfway through: the pet is hers when it opens again.
 *
 * What it does not cover: the other parks (the fountain on all of them is
 * `theAxolotlIsAskedInPlainView`, `test/procgen/invariants.ts`), and an egg's
 * pet, which hatches into her hands and is not asked.
 *
 * Proved red on seed 5, 25 Dec 2026, a mutation at a time:
 * - `input.swallow()` out of `Game.tick`: she walks 15.05 m, and the park pauses;
 * - `uiRoot.inert` out of it: the C key opens the Cute-o-dex over the scene;
 * - `PITCHES = [62]` in `shot.ts`: the camera is 3.3 m over her head;
 * - `OPEN` turned about, so both look away from it: 0 of 3 places on either face;
 * - `GRASS_LYING = 1.6` in `scene.ts`: 37% of the bunny is seen;
 * - `this.stage.holdButtons()` out of `PetInvites.ask`: the Cute-o-dex opens while it plays, and it never ends (27 Dec 2026, #1145);
 * - `this.nod(…)` out of `scene.ts`: the puff dips 0.009 m;
 * - the wild pets left out of `keepOff` in `Game.ts`: SEE_BELOW;
 * - the arriving pet left out of `savedGame()`: closed halfway, it is not hers.
 */
import { mkdirSync } from 'node:fs';
import { chromium, type Page } from 'playwright-core';
import { launchServedBrowser } from './lib/devServerSocket.mts';
import { CANONICAL_PARK_SEED } from '../src/world/parkSeedPool.ts';

const BASE = (process.env.CHECK_KEEB_KERB_URL ?? 'http://127.0.0.1:5841').replace(/\/$/, '');
const SHOTS = process.env.CHECK_INVITE_PETS_SHOTS ?? '/tmp/check-invite-pets';
const ONLY = process.env.CHECK_INVITE_PETS_ONLY?.split(',');
const DEVICES = ['keys', 'pad', 'mouse', 'touch'] as const;
/** Every case with this one device, in place of its own. */
const WITH = DEVICES.find((one) => one === process.env.CHECK_INVITE_PETS_DEVICE);
const BOOT_TIMEOUT_MS = 240_000;
/** How late the game's next frame is made after she asks, for a second press to land before it. */
const LATE_FRAME_MS = 400;
/** `CHECK_INVITE_PETS_CPU_THROTTLE=n` slows the page n times (CDP), to reproduce a slow runner here. */
const THROTTLE = Number(process.env.CHECK_INVITE_PETS_CPU_THROTTLE ?? 1);
/** `CHECK_INVITE_PETS_ROUND=degrees` turns the ring the other wild pets are stood in. */
const ROUND = (Number(process.env.CHECK_INVITE_PETS_ROUND ?? 0) * Math.PI) / 180;
/** The scene, press to card, in the park's own seconds. */
const LONGEST = 7;
/** How much of each must be seen: the axolotl is asked half under the water. */
const SEEN = 0.7;
/** Jim's own words, 25 Dec 2026. */
const ASKED = 'Do you want to join my adventure?';
/** At their height: no steeper than this, degrees, nor this far over the top of her head, metres. */
const LOW = 25;
const OVER_HER = 0.8;
const SEEN_AFLOAT = 0.45;

type Device = (typeof DEVICES)[number];
const SOURCES: readonly { readonly ask: string; readonly id: RegExp; readonly device: Device; readonly counter?: true; readonly chair?: true }[] = [
  { ask: 'bunny', id: /^pet\.bunny$/, device: 'keys' },
  { ask: 'kitten', id: /^pet\.kitten$/, device: 'pad' },
  { ask: 'mouse', id: /^pet\.mouse$/, device: 'mouse', chair: true },
  { ask: 'puff', id: /^pet\.puff$/, device: 'touch' },
  { ask: 'ripika', id: /^pet\.ripikaWild$/, device: 'keys' },
  { ask: 'keebKerb', id: /^pet\.keebKerb$/, device: 'pad' },
  { ask: 'axolotl', id: /^pet\.axolotl$/, device: 'touch' },
  { ask: 'stall', id: /^pet\./, device: 'mouse', counter: true },
  { ask: 'toys', id: /^pet\.ripika$/, device: 'keys', counter: true },
  { ask: 'nursery', id: /^pet\.snake/, device: 'touch', counter: true },
];

/** Another wild pet is walked, or nudged off its neighbour, no further than this in a frame past its trot, metres: further is a jump. */
const JUMPED = 0.3;
/** Those she asks on the castle's roof, among the others of its kind. */
const ON_ROOF: readonly string[] = ['bunny', 'kitten', 'mouse', 'puff', 'ripika'];

mkdirSync(SHOTS, { recursive: true });
let failures = 0;
const fail = (line: string): void => {
  failures += 1;
  console.error(`  FAIL ${line}`);
};

/** What the page wrote down, a line a frame of the scene. */
interface Record {
  readonly beats: string[];
  readonly seconds: number;
  /** The furthest either went past the picture's edge while she asks and it nods, as a share of half of it. */
  readonly past: number;
  /** What she says, and how far that is past the edge, the same way. */
  readonly said: string;
  readonly saidPast: number;
  /** The least of each that was seen, asked once a beat. */
  readonly herSeen: number;
  readonly petSeen: number;
  readonly pitch: number;
  /** How far the camera is over the top of her head, metres: below 0 is under it. */
  readonly over: number;
  /** The least of each face seen, of three places up the front of it. */
  readonly herFace: number;
  readonly petFace: number;
  /** How square on it is: 0 straight along the two of them, 1 from the side. */
  readonly side: number;
  /** The most any part of the pet went down as it nodded, metres. */
  readonly nod: number;
  /** How far she moved once she had stopped to ask. */
  readonly strayed: number;
  /** Anything that opened while it played. */
  readonly opened: string[];
  /** What was in front of either of them. */
  readonly inFront: string[];
  /** The furthest another wild pet went in a frame, over what a walk takes it, metres, and any that vanished. */
  readonly leapt: number;
  readonly lost: string[];
  /** Those that were still in the way as she asked. */
  readonly stood: string[];
}

/** Watches the scene from inside the page, every frame, after it has moved. */
async function watch(page: Page): Promise<void> {
  await page.evaluate(() => {
    const g = (globalThis as any).game;
    const scene = g.engine.scene;
    const V = g.player.position.constructor;
    const note = { beats: [] as string[], seconds: 0, past: -9, said: '', saidPast: -9, herSeen: 1, petSeen: 1, pitch: 0, over: -9, herFace: 3, petFace: 3, side: 1, nod: 0, strayed: 0, opened: [] as string[], inFront: [] as string[], leapt: 0, lost: [] as string[], stood: [] as string[] };
    (globalThis as any).inviteNote = note;
    const raycaster = new g.selection.raycaster.constructor();
    const from = new V();
    let still: any = null;
    let level: number[] = [];
    /** Every drawn mesh of a body, and points all over it as drawn. */
    const meshesOf = (root: any): any[] => {
      const found: any[] = [];
      root.traverseVisible((node: any) => node.isMesh && node.material?.visible !== false && node.material?.colorWrite !== false && found.push(node));
      return found;
    };
    const corners = (meshes: any[]): any[] => {
      const points: any[] = [];
      for (const mesh of meshes) {
        const { count } = mesh.geometry.getAttribute('position');
        const step = Math.max(1, Math.floor(count / 60));
        for (let i = 0; i < count; i += step) points.push(mesh.getVertexPosition(i, new V()).applyMatrix4(mesh.matrixWorld));
      }
      return points;
    };
    const drawnThings = (): any[] => {
      const all: any[] = [];
      scene.traverseVisible((node: any) => {
        const materials = [node.material].flat();
        if (node.isMesh && materials.some((m: any) => m?.visible !== false && m?.colorWrite !== false && !(m?.transparent && m.opacity < 0.95))) all.push(node);
      });
      return all;
    };
    /** Of the rays that would meet `meshes` alone, the share that meet them first. */
    const seen = (meshes: any[], all: any[]): number => {
      const mine = new Set(meshes);
      const box = corners(meshes).map((p) => p.project(g.camera.camera));
      const xs = box.map((p) => p.x);
      const ys = box.map((p) => p.y);
      let met = 0;
      let first = 0;
      for (let i = 1; i < 8; i += 1) {
        for (let j = 1; j < 8; j += 1) {
          const x = Math.min(...xs) + ((Math.max(...xs) - Math.min(...xs)) * i) / 8;
          const y = Math.min(...ys) + ((Math.max(...ys) - Math.min(...ys)) * j) / 8;
          raycaster.setFromCamera({ x, y } as any, g.camera.camera);
          const own = raycaster.intersectObjects(meshes, false)[0];
          if (!own) continue;
          met += 1;
          raycaster.far = own.distance - 0.02;
          const before = raycaster.intersectObjects(all.filter((mesh) => !mine.has(mesh)), false)[0];
          if (!before) first += 1;
          else {
            const names: string[] = [];
            for (let node: any = before.object; node && names.length < 4; node = node.parent) if (node.name) names.push(node.name);
            const what = names.join(' of ') || before.object.type;
            if (!note.inFront.includes(what)) note.inFront.push(what);
          }
          raycaster.far = Infinity;
        }
      }
      return met === 0 ? 0 : first / met;
    };
    /** How many of three places up the front of a head the camera has a clear line to. */
    const faceSeen = (meshes: any[], head: any, all: any[], heights: number[]): number => {
      const forward = new V().setFromMatrixColumn(head.matrixWorld, 2).normalize();
      const up = new V().setFromMatrixColumn(head.matrixWorld, 1).normalize();
      const at = new V().setFromMatrixPosition(head.matrixWorld);
      const eye = new V().setFromMatrixPosition(g.camera.camera.matrixWorld);
      let clear = 0;
      for (const height of heights) {
        const middle = at.clone().addScaledVector(up, height);
        // In from in front of it, to the skin; then from the camera to there.
        raycaster.set(middle.clone().addScaledVector(forward, 3), forward.clone().negate());
        const skin = raycaster.intersectObjects(meshes, false)[0]?.point;
        if (!skin) continue;
        raycaster.set(eye, skin.clone().sub(eye).normalize());
        raycaster.far = eye.distanceTo(skin) - 0.05;
        if (raycaster.intersectObjects(all, false).length === 0) clear += 1;
        raycaster.far = Infinity;
      }
      return clear;
    };
    const invites = g.invites;
    const update = invites.update.bind(invites);
    let looked = '';
    const wild = new Map<any, { x: number; z: number; near: boolean }>();
    invites.update = (dt: number, elapsed: number) => {
      update(dt, elapsed);
      const playing = invites.playing;
      const phase = playing?.phase;
      if (!playing || !phase || phase === 'over') return;
      if (note.beats.at(-1) !== phase) note.beats.push(phase);
      const others = g.world.building.wildPets.live as any[];
      for (const one of [...wild.keys()]) if (!others.includes(one)) {
        // One further off than this may go home down its hole (`SAFE_DIVE_RANGE`).
        if (wild.get(one)!.near) note.lost.push(one.uid);
        wild.delete(one);
      }
      for (const one of others) {
        const { x, z } = one.handle.root.position;
        const was = wild.get(one);
        if (was) note.leapt = Math.max(note.leapt, Math.hypot(x - was.x, z - was.z) - 3 * dt);
        wild.set(one, { x, z, near: one.handle.root.getWorldPosition(new V()).distanceTo(g.player.position) < 8 });
      }
      if (phase === 'card' || phase === 'home') return;
      note.seconds += dt;
      if (g.cuteODex.isOpen) note.opened.push('the Cute-o-dex');
      if (g.parkMap.isOpen) note.opened.push('the map');
      if (g.miniGames.active) note.opened.push('a mini-game');
      if (g.world.arcade.clawMachine?.isPlaying) note.opened.push('the claw machine');
      if (g.player.riding) note.opened.push('a ride');
      // A counter's own panel has it stopped for the frame she chooses in.
      if (dt === 0 && note.seconds > 0) note.opened.push('the pause menu');
      if (phase !== 'ask' && phase !== 'nod') return;
      still ??= g.player.position.clone();
      note.strayed = Math.max(note.strayed, g.player.position.distanceTo(still));
      scene.updateMatrixWorld(true);
      g.camera.camera.updateMatrixWorld();
      const pet = meshesOf(playing.pet);
      const her = meshesOf(g.player.group);
      for (const point of [...corners(pet), ...corners(her)]) {
        point.project(g.camera.camera);
        note.past = Math.max(note.past, Math.abs(point.x) - 1, Math.abs(point.y) - 1);
      }
      const { sprite } = playing.bubble;
      note.said = playing.bubble.currentText ?? '';
      const middle = new V().setFromMatrixPosition(sprite.matrixWorld);
      const size = new V().setFromMatrixScale(sprite.matrixWorld);
      for (const [x, y] of [[-1, -1], [1, 1]]) {
        const corner = middle.clone();
        corner.addScaledVector(new V().setFromMatrixColumn(g.camera.camera.matrixWorld, 0), (x! * size.x) / 2);
        corner.addScaledVector(new V().setFromMatrixColumn(g.camera.camera.matrixWorld, 1), (y! * size.y) / 2);
        corner.project(g.camera.camera);
        note.saidPast = Math.max(note.saidPast, Math.abs(corner.x) - 1, Math.abs(corner.y) - 1);
      }
      // How far any part of it dips: a head on a neck, or the whole of one that is all head.
      const parts = pet.map((mesh) => (mesh.geometry.boundingBox ?? (mesh.geometry.computeBoundingBox(), mesh.geometry.boundingBox)).getCenter(new V()).applyMatrix4(mesh.matrixWorld).y);
      if (phase === 'ask') level = parts;
      else parts.forEach((y, i) => (note.nod = Math.max(note.nod, level[i]! - y)));
      if (looked === phase) return;
      looked = phase;
      const all = drawnThings();
      const { wildPets } = g.world.building;
      for (const one of wildPets.live) if (wildPets.onStage(one, one.radius)) note.stood.push(`${one.uid} at ${phase}`);
      note.herSeen = Math.min(note.herSeen, seen(her, all));
      note.petSeen = Math.min(note.petSeen, seen(pet, all));
      const { handle } = playing.guest;
      const tall = handle.height;
      // Up from the neck, or from the feet of one that is all head.
      const petHead = handle.head ?? handle.body;
      const from0 = new V().setFromMatrixPosition(petHead.matrixWorld).distanceTo(new V().setFromMatrixPosition(playing.pet.matrixWorld));
      note.herFace = Math.min(note.herFace, faceSeen(her, g.player.model.head, all, [0.25, 0.4, 0.55]));
      note.petFace = Math.min(note.petFace, faceSeen(pet, petHead, all, [0.35, 0.45, 0.55].map((share) => Math.max(0.05, share * tall - from0 * 0.6))));
      const { eye, pitchDegrees } = playing.picture;
      // Along her own up, which leans with the ground.
      note.over = eye.clone().sub(g.player.position).dot(new V().setFromMatrixColumn(g.player.group.matrixWorld, 1).normalize()) - g.player.topHeight;
      note.pitch = pitchDegrees;
      const line = from.setFromMatrixPosition(playing.pet.matrixWorld).sub(g.player.position);
      const out = eye.clone().sub(g.player.position).addScaledVector(line, -0.5);
      note.side = 1 - Math.abs(line.x * out.x + line.z * out.z) / (Math.hypot(line.x, line.z) * Math.hypot(out.x, out.z));
    };
  });
}

/** A pad in her hands, as the browser would say it. */
const FAKE_PAD = (): void => {
  const pad = {
    id: 'Xbox 360 Controller (STANDARD GAMEPAD Vendor: 045e Product: 028e)',
    index: 0,
    connected: true,
    mapping: 'standard',
    axes: [0, 0, 0, 0],
    buttons: Array.from({ length: 17 }, () => ({ pressed: false, value: 0, touched: false })),
    timestamp: 1,
  };
  (globalThis as any).checkPad = pad;
  navigator.getGamepads = () => [pad as unknown as Gamepad, null, null, null];
};

/** One go at everything the device has, and all of it let go of again. */
async function hammer(page: Page, device: Device, go: number, wide: number, high: number): Promise<void> {
  if (device === 'keys') {
    const key = ['KeyE', 'Space', 'KeyC', 'KeyM', 'Escape', 'Enter', 'KeyF', 'Tab', 'KeyP'][go % 9]!;
    await page.keyboard.down('ArrowUp');
    await page.keyboard.press(key, { delay: 30 });
    await page.keyboard.up('ArrowUp');
  } else if (device === 'pad') {
    await page.evaluate(
      async (button) => {
        const pad = (globalThis as any).checkPad;
        pad.axes[1] = -1;
        pad.buttons[button].pressed = true;
        pad.buttons[button].value = 1;
        pad.timestamp += 1;
        await new Promise((done) => setTimeout(done, 60));
        pad.axes[1] = 0;
        pad.buttons[button].pressed = false;
        pad.buttons[button].value = 0;
        pad.timestamp += 1;
      },
      [0, 1, 2, 3, 4, 5, 8, 9, 12, 13][go % 10]!,
    );
  } else {
    // The buttons along the top first, then the middle of the park, the pet and the hop button.
    const [x, y] = [[0.06, 0.05], [0.1, 0.05], [0.95, 0.05], [0.5, 0.5], [0.3, 0.6], [0.7, 0.75], [0.85, 0.9]][go % 7]!;
    const at = [Math.max(28, x! * wide), Math.max(28, y! * high)] as const;
    if (device === 'touch') await page.touchscreen.tap(...at);
    else await page.mouse.click(...at);
  }
}

const press = async (page: Page, device: Device, label: string): Promise<boolean> => {
  const chip = page.locator('.action-chip', { hasText: label }).first();
  if (!(await chip.isVisible())) return false;
  const box = await chip.boundingBox();
  if (!box) return false;
  const at = [box.x + box.width / 2, box.y + box.height / 2] as const;
  if (device === 'touch') await page.touchscreen.tap(...at);
  else await page.mouse.click(...at);
  return true;
};

const state = (page: Page): Promise<{ line: string[]; owned: string[]; zoom: number; asking: boolean; holds: boolean; card: boolean; phase: string | null }> =>
  page.evaluate(() => {
    const g = (globalThis as any).game;
    return {
      line: g.parade.members.map((member: any) => member.itemId as string),
      owned: (JSON.parse(localStorage.getItem('lgp:save') ?? 'null')?.game?.inventory ?? []).filter((item: any) => item.following).map((item: any) => item.id as string),
      zoom: g.camera.targetZoom,
      asking: g.invites.active,
      holds: g.invites.holds,
      card: g.invites.playing?.cardTime === true && g.cuteODex.isOpen,
      phase: g.invites.playing?.phase ?? null,
    };
  });

/** A pad's Start, which opens the Cute-o-dex: its place in {@link hammer}'s list. */
const PAD_BOOK = 7;

/** The press of `device` that opens the Cute-o-dex, worked out now: there is no time to ask the page once she has pressed. */
async function bookPress(page: Page, device: Device): Promise<() => Promise<void>> {
  if (device === 'keys') return () => page.keyboard.press('KeyC');
  if (device === 'pad') return () => hammer(page, 'pad', PAD_BOOK, 0, 0);
  const box = await page.locator('.pill--dex').boundingBox();
  if (!box) throw new Error('the Cute-o-dex has no button on the screen to press');
  const at = [box.x + box.width / 2, box.y + box.height / 2] as const;
  return () => (device === 'touch' ? page.touchscreen.tap(...at) : page.mouse.click(...at));
}

/** To where she can ask one, and the press that does. */
async function ask(page: Page, source: (typeof SOURCES)[number], zoomed?: (before: number) => void): Promise<boolean> {
  await page.goto(`${BASE}/invite?ask=${source.ask}&seed=${CANONICAL_PARK_SEED}${source.chair ? '&wheelchair=1' : ''}`);
  const label = source.ask === 'nursery' ? 'Invite a snake' : source.ask === 'stall' ? 'See the pets!' : source.ask === 'toys' ? 'See the toys!' : 'Invite to join';
  const until = Date.now() + BOOT_TIMEOUT_MS;
  await page.waitForFunction((label) => (globalThis as any).game?.selection?.actions?.some((action: any) => action.label.includes(label)), label, { timeout: BOOT_TIMEOUT_MS });
  await watch(page);
  if (THROTTLE > 1) await (await page.context().newCDPSession(page)).send('Emulation.setCPUThrottlingRate', { rate: THROTTLE });
  // The game's next frame after she asks, late; and said, so the second press lands before it.
  // The page itself is not kept busy: a finger's tap is only a press once the page has gone round again.
  let asking = (): void => {};
  const asked = new Promise<void>((done) => (asking = done));
  page.on('console', (message) => message.text() === 'check:asking' && asking());
  await page.evaluate(([ms, crowd, round]) => {
    const { invites, loop, player, world } = (globalThis as any).game;
    const was = invites.ask.bind(invites);
    invites.ask = (guest: unknown): boolean => {
      const answer = was(guest);
      if (answer) {
        // The other wild pets, stood round the two of them: where one had wandered by chance on CI.
        const at = (guest as any).handle.root.getWorldPosition(player.position.clone());
        crowd.forEach((kind, i) => {
          const turn = round + (i * 2 * Math.PI) / crowd.length;
          world.building.wildPets.bringOut(kind, (at.x + player.position.x) / 2 + Math.sin(turn) * 1.6, (at.z + player.position.z) / 2 + Math.cos(turn) * 1.6);
        });
        // `bringOut` has one stand for a minute, for a link: these go about as any would.
        for (const one of world.building.wildPets.live) one.spurt = Math.min(one.spurt, 1);
        loop.stop();
        setTimeout(() => loop.start(), ms);
        console.log('check:asking');
      }
      return answer;
    };
  }, [LATE_FRAME_MS, ON_ROOF.includes(source.ask) ? ON_ROOF.filter((kind) => kind !== source.ask) : [], ROUND] as const);
  zoomed?.((await state(page)).zoom);
  const openBook = await bookPress(page, source.device);
  const second = asked.then(openBook);
  while (Date.now() < until && !(await state(page)).asking) {
    await press(page, source.device, label);
    if (source.counter) {
      // A stall's pets sit on its counter, each asked by its chip ("Invite Little Bunny!", #1238); the nursery's are a panel's rows.
      const row = page.locator(source.ask === 'nursery' ? 'button[aria-label^="Invite "][aria-label$=" to join"]' : '.action-chip[aria-label^="Invite "][aria-label$="!"]').first();
      // The toy stall's pet is one of its toys: along the counter with the arrows, to where it is.
      const out = (): Promise<unknown> => page.waitForFunction(() => (globalThis as any).game.world.stallView?.zones().length > 0, undefined, { timeout: 5000 });
      if (source.ask === 'toys' && (await out().then(() => true, () => false)))
        for (let along = 0; along < 9 && !(await row.isVisible()); along += 1) {
          await page.keyboard.press((['ArrowLeft', 'ArrowDown', 'ArrowRight'] as const)[along % 3]!, { delay: 60 });
          await page.waitForTimeout(250);
        }
      // Not open yet: a press while the door's iris was still shut. Pressed again.
      if (!(await row.waitFor({ state: 'visible', timeout: 5000 }).then(() => true, () => false))) continue;
      await row.click();
    }
    await page.waitForTimeout(400);
  }
  if (!(await state(page)).asking) return false;
  await second;
  return true;
}

// On a Mac with a GPU, `CHECK_INVITE_PETS_ANGLE=metal` is many times quicker than drawing in software.
const ANGLE = process.env.CHECK_INVITE_PETS_ANGLE;
const browser = await launchServedBrowser(chromium, { draws: 'when pictured', headless: true, ...(ANGLE ? { channel: 'chromium', args: [`--use-angle=${ANGLE}`] } : {}) });
try {
  for (const own of SOURCES) {
    if (ONLY && !ONLY.includes(own.ask)) continue;
    const source = WITH ? { ...own, device: WITH } : own;
    const { device } = source;
    const [width, height] = device === 'touch' ? [390, 844] : [960, 600];
    const context = await browser.newContext({ viewport: { width, height }, hasTouch: device === 'touch', isMobile: device === 'touch' });
    const page = await context.newPage();
    const errors: string[] = [];
    page.on('pageerror', (error) => errors.push(error.message));
    if (device === 'pad') await page.addInitScript(FAKE_PAD);
    const what = `${source.ask} (${device}${device === 'touch' ? ', phone' : ''}${source.chair ? ', in her wheelchair' : ''})`;
    let beforeCounter: number | null = null;
    if (!(await ask(page, source, (zoom) => (beforeCounter = zoom)))) {
      fail(`${what}: pressed, and nothing asked it`);
      await context.close();
      continue;
    }
    // At a stall the scene begins from the counter's own close view, and her pet asked, she is let go to the park: to the zoom she had there.
    const zoom: number | null = source.ask === 'stall' || source.ask === 'toys' ? beforeCounter : await page.evaluate(() => (globalThis as any).game.invites.playing?.zoomBefore ?? null);
    let go = 0;
    const shots = new Set<string>();
    const until = Date.now() + 90_000;
    let now = await state(page);
    while (now.holds && Date.now() < until) {
      await hammer(page, device, go, width, height);
      go += 1;
      now = await state(page);
      if (now.phase && ['ask', 'nod', 'out'].includes(now.phase) && !shots.has(now.phase)) {
        shots.add(now.phase);
        await page.screenshot({ path: `${SHOTS}/${source.ask}-${device}-${now.phase}.png` });
      }
    }
    // Its card, if it has one, put away the way she would: one key, over and over, until
    // the book is shut (it goes on its shelf, then the book closes). Two keys in turn is
    // another thing: on a slow machine each E came when it was home and took it off the
    // shelf again, and each C put it back, for ever (seen 28 Dec 2026).
    for (let i = 0; i < 40 && (await state(page)).asking; i += 1) {
      await page.waitForTimeout(700);
      if ((await state(page)).card) await page.keyboard.press('KeyC');
    }
    await page.waitForTimeout(1200);
    const after = await state(page);
    const rest = await page.evaluate(() => {
      const g = (globalThis as any).game;
      return { x: g.player.position.x, z: g.player.position.z, map: g.parkMap.isOpen, book: g.cuteODex.isOpen, playing: g.miniGames.active || g.player.riding, inert: g.uiRoot.inert };
    });
    await page.waitForTimeout(1000);
    const moved = await page.evaluate((was) => Math.hypot((globalThis as any).game.player.position.x - was.x, (globalThis as any).game.player.position.z - was.z), rest);

    // The other wild pets go about again: each one still out walks somewhere, given half a minute.
    const goAbout = !ON_ROOF.includes(source.ask) || (await page.evaluate(() => {
      const { wildPets } = (globalThis as any).game.world.building;
      const was = wildPets.live.map((one: any) => ({ one, x: one.x, z: one.z }));
      (globalThis as any).wildStill = () => was.filter(({ one, x, z }: any) => wildPets.live.includes(one) && Math.hypot(one.x - x, one.z - z) < 0.5).length;
      return was.length;
    })) > 0 && (await page.waitForFunction(() => (globalThis as any).wildStill() === 0, undefined, { timeout: 30_000 * THROTTLE }).then(() => true, () => false));
    const note = await page.evaluate(() => (globalThis as any).inviteNote as Record);
    const bad: string[] = [];
    const order = note.beats.join(' ');
    if (!/^come ask nod( out)? card home$/.test(order)) bad.push(`its beats were "${order}"`);
    if (note.seconds > LONGEST) bad.push(`it took ${note.seconds.toFixed(1)} s, over ${LONGEST}`);
    if (note.past > 0) bad.push(`one of them is ${(note.past * 50).toFixed(0)}% of the picture past its edge`);
    if (note.said !== ASKED) bad.push(`she says "${note.said}"`);
    if (note.saidPast > 0) bad.push(`what she says is ${(note.saidPast * 50).toFixed(0)}% of the picture past its edge`);
    if (note.herSeen < SEEN) bad.push(`only ${(note.herSeen * 100).toFixed(0)}% of her is seen`);
    const least = source.ask === 'axolotl' ? SEEN_AFLOAT : SEEN;
    if (note.petSeen < least) bad.push(`only ${(note.petSeen * 100).toFixed(0)}% of the pet is seen`);
    if (note.pitch > LOW || note.over > OVER_HER) bad.push(`the camera is ${note.over.toFixed(1)} m over her head, looking ${note.pitch.toFixed(0)} degrees down: not at their height`);
    if (note.herFace < 2) bad.push(`her face is not seen (${note.herFace} of 3 places on it)`);
    if (note.petFace < 2) bad.push(`the pet's face is not seen (${note.petFace} of 3 places on it)`);
    if (note.side < 0.25) bad.push(`it is not seen from the side (${note.side.toFixed(2)})`);
    if (!(note.nod > 0.02)) bad.push(`it never nodded (${note.nod.toFixed(3)} m)`);
    if (go < 5) bad.push(`only ${go} presses while it played: that input does nothing is not measured`);
    if (note.lost.length > 0) bad.push(`${note.lost.join(' and ')} vanished while it played`);
    if (note.stood.length > 0) bad.push(`still in the way: ${note.stood.join(', ')}`);
    if (!goAbout) bad.push('the other wild pets did not go about again after it');
    if (note.leapt > JUMPED) bad.push(`another wild pet jumped ${note.leapt.toFixed(2)} m in one frame, past what it trots`);
    if (note.strayed > 0.05) bad.push(`she moved ${note.strayed.toFixed(2)} m while asking`);
    if (note.opened.length > 0) bad.push(`${[...new Set(note.opened)].join(' and ')} opened while it played`);
    if (rest.map || rest.book || rest.playing || rest.inert || moved > 0.1) bad.push(`something pressed during it happened after it (${JSON.stringify(rest)}, moved ${moved.toFixed(2)} m)`);
    if (after.asking) bad.push('it never ended');
    const starter = source.ask === 'toys' ? 1 : 0;
    const joined = after.line.filter((id) => source.id.test(id)).length - (source.ask === 'stall' ? after.line.filter((id) => id === 'pet.ripika').length : starter);
    if (joined !== 1) bad.push(`her line has ${joined} of it (${after.line.join(', ')})`);
    // A `?wheelchair=` link is never saved (`seatDebugWheelchair`).
    if (!source.chair && after.owned.length !== after.line.length) bad.push(`the save has ${after.owned.join(', ')} walking with her, and her line is ${after.line.join(', ')}`);
    if (zoom !== null && Math.abs(after.zoom - zoom) > 0.01) bad.push(`her zoom was ${zoom.toFixed(2)} and is ${after.zoom.toFixed(2)}`);
    if (errors.length > 0) bad.push(`page errors: ${errors.join(' | ')}`);
    if (note.herSeen < SEEN || note.petSeen < least || note.herFace < 2 || note.petFace < 2) bad.push(`in front of them: ${note.inFront.join('; ')}`);
    for (const line of bad) fail(`${what}: ${line}`);
    if (bad.length === 0) {
      console.log(
        `  ok   ${what}: ${note.seconds.toFixed(1)} s, ${go} presses ignored, her ${(note.herSeen * 100).toFixed(0)}% and it ${(note.petSeen * 100).toFixed(0)}% seen, ` +
          `${(-note.past * 50).toFixed(0)}% inside the edge, ${note.pitch.toFixed(0)} degrees down, faces ${note.herFace} and ${note.petFace} of 3, nodded ${note.nod.toFixed(2)} m, in her line`,
      );
    }
    await context.close();
  }

  // The page closed halfway: hers, and in her line, when it opens again.
  if (!ONLY || ONLY.includes('reload')) {
    const context = await browser.newContext({ viewport: { width: 960, height: 600 } });
    const page = await context.newPage();
    const asked = await ask(page, SOURCES[0]!);
    await page.waitForFunction(() => (globalThis as any).game.invites.playing?.phase === 'ask', undefined, { timeout: 30_000 });
    await page.goto(`${BASE}/spawn?pos=0,30&seed=${CANONICAL_PARK_SEED}`);
    await page.waitForFunction(() => (globalThis as any).game?.parade?.members?.length > 0, undefined, { timeout: BOOT_TIMEOUT_MS });
    await page.waitForTimeout(1500);
    const { line } = await state(page);
    if (!asked || line.filter((id) => id === 'pet.bunny').length !== 1) fail(`the page was closed while she asked, and her line came back as ${line.join(', ')}`);
    else console.log(`  ok   closed halfway and opened again: ${line.join(', ')}`);
    await context.close();
  }
} finally {
  await browser.close();
}

process.stderr.write('check:invite-pets: one park, and the pet an egg hatches is not asked; the fountain on every park is an invariant in test:procgen\n');
if (failures > 0) {
  console.error(`check:invite-pets — ${failures} failure(s); screenshots in ${SHOTS}`);
  process.exit(1);
}
console.log(`check:invite-pets — passed; screenshots in ${SHOTS}`);
