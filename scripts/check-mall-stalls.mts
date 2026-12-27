/**
 * **Can she have everything the mall sells, from the stall itself?**
 *
 * ```
 * pnpm run check:mall-stalls
 * ```
 *
 * The mall's stalls have no list (`world/building/shops/MallStall.ts`): a thing
 * the catalogue sells that is not on its counter, or is off the edge of a
 * phone, or does nothing when pressed, cannot be had at all. So this goes
 * through the real catalogue with the real `Shopping`, stall by stall: looks
 * in, finds each thing inside the frame of each screen and a finger from its
 * neighbours, presses it, and waits for it to be hers. The panel must stay shut.
 *
 * `MALL_STALLS_BREAK=lost|off|dead` breaks it on purpose: one thing taken off
 * its counter, one moved out of the picture, one whose press does nothing.
 *
 * It does not press with a finger, a key or a pad: what a press reaches is
 * `Selection`'s, the same for these as for the key ring stand.
 */
import './headless-dom.mjs';
import { Vector3 } from 'three';
import { buildHeadlessPark, quietly } from './park-harness.mts';
import { IsoCamera } from '../src/core/IsoCamera.ts';
import { STILL_BREATH } from '../src/core/cameraBreath.ts';
import type { FrameContext } from '../src/core/types.ts';
import { Player } from '../src/entities/Player.ts';
import { Shopping } from '../src/Shopping.ts';
import { gameStore } from '../src/state/index.ts';
import type { PetGuest } from '../src/world/petInvite/invites.ts';
import { itemsForShop, rainbowFlossWindow, type ShopId, type ShopItem } from '../src/world/building/shops/catalogue.ts';
import { SHOP_UNITS } from '../src/world/building/layout.ts';
import { PHONE_VIEWPORT, TAP_FINGER_PIXELS } from '../src/world/tapSpacing.ts';

const VIEWPORTS = [
  { what: 'phone upright', width: PHONE_VIEWPORT.width, height: PHONE_VIEWPORT.height },
  { what: 'phone sideways', width: PHONE_VIEWPORT.height, height: PHONE_VIEWPORT.width },
  { what: 'tablet', width: 1024, height: 768 },
  { what: 'desktop', width: 1920, height: 1080 },
] as const;
const STEP = 1 / 30;
/** Longer than any of them takes to reach her. */
const PATIENCE_SECONDS = 6;

const breakMode = process.env['MALL_STALLS_BREAK'];
const problems: string[] = [];

const { world } = quietly(() => buildHeadlessPark());
const player = quietly(() => new Player(world.physics, new IsoCamera(), new Vector3()));
const invited: PetGuest[] = [];
const shops = world.building.shops;
shops.attachPlayer(player);
const uiRoot = document.createElement('div');
shops.mountUi(uiRoot);
const shopping = new Shopping(uiRoot, player, world, (guest) => invited.push(guest) > 0);

let elapsed = 0;
function frame(): void {
  elapsed += STEP;
  shops.update(STEP, elapsed);
  shopping.update({ dt: STEP, elapsed } as unknown as FrameContext);
}

/** What she has of `item`, worn or on her shelf. */
const owned = (item: ShopItem): number => gameStore.get().inventory.filter((one) => one.id === item.id).length;

// The rainbow floss comes and goes: the first day that has it, in its hour.
let day = 1;
while (!rainbowFlossWindow(day)) day += 1;
const [from, to] = rainbowFlossWindow(day)!;
gameStore.setTimeOfDay((from + to) / 2, day, false);

let taken = 0;
let tightest = { pixels: Infinity, what: '' };
for (const unit of SHOP_UNITS) {
  const items = itemsForShop(unit.id as ShopId);
  if (items.length === 0) problems.push(`${unit.id}: the catalogue sells nothing here, so nothing was checked`);
  for (const item of items) {
    shopping.openShopById(unit.id);
    frame();
    const stall = shops.openStall;
    if (!stall || stall.unit.id !== unit.id) {
      problems.push(`${unit.id}: its counter does not open`);
      break;
    }
    if (shopping.uiOpen) problems.push(`${unit.id}: the panel came up`);
    let zones = stall.view.zones();
    if (breakMode === 'lost' && item.id === 'toy.star') zones = zones.filter((zone) => !zone.id.endsWith(item.id));
    if (breakMode === 'off' && item.id === 'toy.star') zones = zones.map((zone) => (zone.id.endsWith(item.id) ? { ...zone, x: zone.x + 3, z: zone.z + 3 } : zone));
    const zone = zones.find((one) => one.id.endsWith(`:${item.id}`));
    if (!zone) {
      problems.push(`${unit.id}: ${item.displayName} is in the catalogue and cannot be pressed on its counter`);
      stall.view.close();
      continue;
    }

    // Its middle in the picture, a finger in from the edge, and a finger from any other.
    for (const viewport of VIEWPORTS) {
      const camera = new IsoCamera();
      camera.breath = STILL_BREATH;
      camera.resize(viewport.width, viewport.height);
      const zoom = stall.view.viewZoom(camera);
      const pose = stall.view.pose!;
      camera.setShotOverride(pose.yawDegrees, pose.pitchDegrees, pose.distance);
      camera.snapShotZoom(zoom);
      // Let it arrive, as `Game.tick` drives it.
      const still = new Vector3();
      for (let i = 0; i < 120; i += 1) {
        camera.setFocusOverride(stall.view.viewFocus);
        camera.update({ dt: STEP, elapsed: i * STEP, frame: i, playerPosition: player.position, cameraForward: camera.forward, input: { justPressed: () => false } } as unknown as FrameContext, player.position, still);
      }
      camera.camera.updateMatrixWorld(true);
      const pixel = (at: { readonly x: number; readonly y?: number; readonly z: number }): readonly [number, number] => {
        const ndc = new Vector3(at.x, at.y ?? 0, at.z).project(camera.camera);
        return [((ndc.x + 1) / 2) * viewport.width, ((1 - ndc.y) / 2) * viewport.height];
      };
      const [px, py] = pixel(zone);
      const inside = Math.min(px, viewport.width - px, py, viewport.height - py);
      if (!(inside >= TAP_FINGER_PIXELS / 2)) {
        problems.push(`${unit.id}, ${viewport.what}: ${item.displayName} is at (${px.toFixed(0)}, ${py.toFixed(0)}) of ${viewport.width}x${viewport.height}, not half a finger (${TAP_FINGER_PIXELS / 2} px) inside it`);
      }
      for (const other of zones) {
        if (other === zone) continue;
        const [ox, oy] = pixel(other);
        const apart = Math.hypot(ox - px, oy - py);
        if (apart < tightest.pixels) tightest = { pixels: apart, what: `${zone.label} and ${other.label}, ${viewport.what}` };
        if (!(apart >= TAP_FINGER_PIXELS)) problems.push(`${unit.id}, ${viewport.what}: ${item.displayName} is ${apart.toFixed(0)} px from ${other.label}, less than a finger (${TAP_FINGER_PIXELS} px)`);
      }
    }

    const actions = zone.actions?.() ?? [];
    const press = actions[0];
    if (!press || !press.label.includes(item.displayName)) {
      problems.push(`${unit.id}: pressing ${item.displayName} offers ${press ? `"${press.label}"` : 'nothing'}, not itself`);
      stall.view.close();
      continue;
    }
    const before = { owned: owned(item), shelf: gameStore.get().inventory.length, invited: invited.length };
    if (!(breakMode === 'dead' && item.id === 'toy.star')) press.run();
    let hers = false;
    for (let t = 0; t < PATIENCE_SECONDS && !hers; t += STEP) {
      frame();
      if (item.kind === 'pet') hers = invited.length > before.invited && invited.at(-1)!.spec.id === item.id;
      // Eaten on the spot; and an egg is what came out of it.
      else if (item.kind === 'treat') hers = shopping.busy && !stall.busy;
      else if (item.kind === 'egg') hers = !stall.busy && gameStore.get().inventory.length > before.shelf && owned(item) === 0;
      else hers = owned(item) > before.owned;
    }
    if (shopping.uiOpen) problems.push(`${unit.id}: the panel came up for ${item.displayName}`);
    if (hers) taken += 1;
    else problems.push(`${unit.id}: ${item.displayName} was pressed and was not hers ${PATIENCE_SECONDS} s later`);

    // What is worn comes off, and goes on again, where it was had.
    if (hers && (item.kind === 'hat' || item.kind === 'jetpack')) {
      const worn = (): boolean => {
        const { wornHatUid, wornJetpackUid, inventory } = gameStore.get();
        const uid = item.kind === 'hat' ? wornHatUid : wornJetpackUid;
        return inventory.some((one) => one.id === item.id && one.uid === uid);
      };
      const states = [worn()];
      for (let i = 0; i < 2; i += 1) {
        zone.actions?.()[0]?.run();
        states.push(worn());
      }
      if (states.join() !== 'true,false,true') problems.push(`${unit.id}: ${item.displayName} on, off, on again went ${states.join(', ')}`);
    }
    // Until a treat is eaten, and she has turned back.
    for (let t = 0; t < PATIENCE_SECONDS && shopping.busy; t += STEP) frame();
    stall.view.close();
    frame();
    if (player.riding) problems.push(`${unit.id}: she is still held after leaving`);
  }
}

const total = SHOP_UNITS.reduce((sum, unit) => sum + itemsForShop(unit.id as ShopId).length, 0);
console.log(`check:mall-stalls: ${taken} of ${total} things at ${SHOP_UNITS.length} stalls pressed and had, on ${VIEWPORTS.length} screens; the closest two are ${tightest.pixels.toFixed(0)} px apart (${tightest.what}).`);
if (problems.length > 0 || taken !== total) {
  for (const problem of problems) console.error(`  ✗ ${problem}`);
  process.exit(1);
}
