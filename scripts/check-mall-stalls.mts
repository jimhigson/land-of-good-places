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
 * neighbours, presses it, and waits for it to be hers. The panel must stay shut,
 * and the visit is over after the one thing, which is then in the Cute-o-dex.
 *
 * `MALL_STALLS_BREAK=lost|off|dead|head|float|stay` breaks it on purpose (`stay`: no visit ends by itself): one thing taken off
 * its counter, one moved out of the picture, one whose press does nothing, a
 * shopkeeper stood in the candy floss machine, and a hat off its stand.
 *
 * It does not press with a finger, a key or a pad: what a press reaches is
 * `Selection`'s, the same for these as for the key ring stand.
 */
import './headless-dom.mjs';
import { Matrix4, Raycaster, Vector3, type InstancedMesh, type Mesh, type Object3D } from 'three';
import { buildHeadlessPark, quietly } from './park-harness.mts';
import { levelShape } from '../src/core/detail.ts';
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
// The camera looks for its picture a few milliseconds a frame: with the clock stopped it finds it in one, however busy the machine is.
performance.now = () => 0;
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

/** Longer than any treat takes to eat. */
const MEAL_SECONDS = 20;
const watching = new IsoCamera();
watching.breath = STILL_BREATH;
watching.resize(1024, 768);
/** Waits for the stall to have done with her by itself, offering her nothing more meanwhile. */
function visitEnds(what: string): void {
  let offered = '';
  let took = 0;
  for (; took < MEAL_SECONDS && shops.openStall; took += STEP) {
    if (breakMode !== 'stay') frame();
    // She is let go of once the camera has been to her.
    shops.openStall?.view.drive(watching, STEP);
    offered ||= (shops.openStall?.view.zones() ?? []).map(({ id }) => id).join();
  }
  if (shops.openStall) problems.push(`${what}: ${MEAL_SECONDS} s later she is still at the stall`);
  if (offered) problems.push(`${what}: something more was on offer before the visit ended: ${offered}`);
  // A press too many as it ends is not another visit.
  const unit = SHOP_UNITS.find(({ id }) => what.startsWith(`${id}:`))!;
  if (!shops.stall(unit.id)?.view.resting) problems.push(`${what}: its counter takes a press the moment she is done`);
}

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
    // Any press cuts the welcome short; then a moment, so the press is not of a thing as well.
    const welcomed = stall.view.greeting;
    if (welcomed && !stall.view.hurry()) problems.push(`${unit.id}: a press does not skip the welcome`);
    if (item === items[0] && !welcomed) problems.push(`${unit.id}: no welcome`);
    if (welcomed && stall.view.zones().length > 0) problems.push(`${unit.id}: the press that skipped the welcome could press a thing too`);
    for (let t = 0; t < 0.35; t += STEP) frame();
    if (stall.view.greeting) problems.push(`${unit.id}: still welcoming her after a press`);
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
      // Its own camera, from the first frame to there, as `Game.tick` drives it.
      stall.view.looks!.begin('choose');
      const still = new Vector3();
      for (let i = 0; i < 400 && !stall.view.looks!.arrived; i += 1) {
        const focus = stall.view.drive(camera, STEP);
        if (focus) camera.setFocusOverride(focus);
        camera.update({ dt: STEP, elapsed: i * STEP, frame: i, playerPosition: player.position, cameraForward: camera.forward, input: { justPressed: () => false } } as unknown as FrameContext, player.position, still);
      }
      if (!stall.view.looks!.arrived) problems.push(`${unit.id}, ${viewport.what}: its camera never gets there`);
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
      for (const act of ['off', 'on again']) {
        visitEnds(`${unit.id}: ${item.displayName}, before ${act}`);
        shopping.openShopById(unit.id);
        frame();
        stall.view.hurry();
        for (let t = 0; t < 0.35; t += STEP) frame();
        stall.view.zones().find((one) => one.id === zone.id)?.actions?.()[0]?.run();
        states.push(worn());
      }
      if (states.join() !== 'true,false,true') problems.push(`${unit.id}: ${item.displayName} on, off, on again went ${states.join(', ')}`);
    }
    if (hers && item.kind !== 'pet') {
      visitEnds(`${unit.id}: ${item.displayName}`);
      const got = item.kind === 'egg' ? gameStore.get().inventory.at(-1)!.id : item.id;
      if (!gameStore.get().collection[got]?.discovered) problems.push(`${unit.id}: ${got} is not in the Cute-o-dex`);
    }
    player.eating.stop();
    stall.view.close();
    frame();
    if (player.riding) problems.push(`${unit.id}: she is still held after leaving`);
  }
}

// Nothing on a counter is in the shopkeeper, however they move, nor in another thing, turned as far as it turns.
// Jim, 27 December 2026: "At the candy floss stall, the attendance head merges into the machine".
/** How far into any part of `b` a corner of `a` is, metres, both as drawn. */
const inside = (a: Object3D, b: Object3D): number => {
  let deepest = 0;
  const point = new Vector3();
  const into = new Matrix4();
  b.updateWorldMatrix(true, true);
  a.updateWorldMatrix(true, true);
  b.traverse((hull) => {
    const shape = hull as Mesh;
    if (!shape.isMesh || !shape.geometry.getAttribute('position')) return;
    shape.geometry.computeBoundingBox();
    const box = shape.geometry.boundingBox!;
    const middle = box.getCenter(new Vector3());
    const half = box.getSize(new Vector3()).multiplyScalar(0.5);
    into.copy(shape.matrixWorld).invert();
    const size = shape.matrixWorld.getMaxScaleOnAxis();
    a.traverse((part) => {
      const mesh = part as InstancedMesh;
      const points = mesh.isMesh ? mesh.geometry.getAttribute('position') : null;
      if (!points) return;
      const one = new Matrix4();
      for (let n = 0; n < (mesh.isInstancedMesh ? mesh.count : 1); n += 1) {
        if (mesh.isInstancedMesh) mesh.getMatrixAt(n, one);
        for (let i = 0; i < points.count; i += 1) {
          point.fromBufferAttribute(points, i).applyMatrix4(one).applyMatrix4(mesh.matrixWorld).applyMatrix4(into).sub(middle);
          // Rounded: her head is a ball, not the box round it.
          const out = Math.hypot(point.x / half.x, point.y / half.y, point.z / half.z);
          if (out < 1) deepest = Math.max(deepest, (1 - out) * Math.min(half.x, half.y, half.z) * size);
        }
      }
    });
  });
  return deepest;
};
/** A shopkeeper's sleeve may brush what is on the counter, metres. */
const BRUSH = 0.03;
const deepest = new Map<string, number>();
let pairs = 0;
let closest = { deep: 0, what: 'none' };
for (const unit of SHOP_UNITS) {
  const { keeper, detail } = shops.standing(unit.id)!;
  if (breakMode === 'head' && unit.id === 'candyFloss') keeper.root.position.set(0.5, 0.22, 0.95);
  const things = detail.children
    .flatMap((part) => (part.name.startsWith('goods:') ? part.children.filter((one) => one.name.startsWith('good:')) : part === keeper.root ? [] : [part]))
    .map((shape, i) => ({ what: shape.name || `fitting ${i + 1}`, shape }));
  things.push({ what: 'its roof', shape: detail.parent!.getObjectByName(`stall-dress:${unit.id}`)! });
  // Bobbing, swaying and nodding, over a while.
  for (let i = 0; i < 24; i += 1) {
    elapsed += 0.37;
    shops.update(STEP, elapsed);
    for (const { what, shape } of things) {
      const deep = inside(shape, keeper.root);
      pairs += 1;
      if (deep > closest.deep) closest = { deep, what: `${unit.id}: ${what}` };
      if (deep > BRUSH) deepest.set(`${unit.id}: ${what}`, Math.max(deep, deepest.get(`${unit.id}: ${what}`) ?? 0));
    }
  }
}
for (const [what, deep] of deepest) problems.push(`${what} is ${(deep * 100).toFixed(0)} cm into the shopkeeper`);
console.log(`  ${pairs} looks at a shopkeeper beside a thing: the deepest into one is ${(closest.deep * 100).toFixed(1)} cm (${closest.what}), ${BRUSH * 100} allowed`);

// Everything for sale touches what is under it, as drawn and whichever way it has turned, and is not sunk in it.
// Jim, 27 December 2026: "the trilla hat is floating above its stand".
/** Metres. */
const TOUCHES = 0.01;
/** The gap between a good and what is under it, metres: under 0 is sunk in. */
function gapUnder(good: Object3D, stall: Object3D, under: readonly Object3D[]): number {
  const corners = [new Vector3(), new Vector3(), new Vector3()] as const;
  const at = new Vector3();
  const down = new Vector3().setFromMatrixColumn(stall.matrixWorld, 1).normalize().negate();
  const ray = new Raycaster();
  const lowerDown = (point: Vector3): number => -point.dot(down);
  let gap = Infinity;
  good.traverse((part) => {
    const mesh = part as Mesh;
    if (!mesh.isMesh) return;
    const shape = levelShape(mesh.geometry, 0);
    const points = shape.getAttribute('position');
    for (let i = 0; i < (shape.index?.count ?? points.count); i += 3) {
      corners.forEach((corner, k) => corner.fromBufferAttribute(points, shape.index?.getX(i + k) ?? i + k).applyMatrix4(mesh.matrixWorld));
      for (const [a, b] of SPREAD) {
        at.set(0, 0, 0).addScaledVector(corners[0], a).addScaledVector(corners[1], b).addScaledVector(corners[2], 1 - a - b);
        // From over it, so one sunk in is seen to be.
        ray.set(at.clone().addScaledVector(down, -LOOK_FROM), down);
        ray.far = LOOK_FROM + 0.5;
        const top = ray.intersectObjects([...under], true)[0];
        if (top) gap = Math.min(gap, lowerDown(at) - lowerDown(top.point));
      }
    }
  });
  return gap;
}
const LOOK_FROM = 0.12;
/** Its corners, and points across each face. */
const SPREAD = [[1, 0], [0, 1], [0, 0], [0.5, 0.5], [0.5, 0], [0, 0.5], [1 / 3, 1 / 3]] as const;
let stood = 0;
let furthest = { gap: 0, what: 'none' };
for (const unit of SHOP_UNITS) {
  const { detail, keeper } = shops.standing(unit.id)!;
  const stall = detail.parent!;
  stall.updateWorldMatrix(true, true);
  const goods = detail.children.find((part) => part.name === `goods:${unit.id}`)!;
  const forSale = goods.children.filter((part) => part.name.startsWith('good:'));
  const under: Object3D[] = [];
  stall.traverseVisible((part) => {
    if (!(part as Mesh).isMesh) return;
    for (let up: Object3D | null = part; up && up !== stall; up = up.parent) if (up === keeper.root || forSale.includes(up)) return;
    under.push(part);
  });
  for (const good of forSale) {
    if (breakMode === 'float' && good.name === 'good:hat.puff') good.position.y += 0.03;
    for (const turn of [0, 0.6, -0.6, 1.6, -1.6]) {
      good.rotation.y = turn;
      good.updateWorldMatrix(true, true);
      const gap = gapUnder(good, stall, under);
      if (Math.abs(gap) > Math.abs(furthest.gap)) furthest = { gap, what: good.name };
      if (Math.abs(gap) > TOUCHES) problems.push(`${unit.id}: ${good.name}, turned ${turn}, is ${Number.isFinite(gap) ? `${(Math.abs(gap) * 100).toFixed(1)} cm ${gap > 0 ? 'over' : 'into'} what is under it` : 'over nothing at all'}`);
    }
    good.rotation.y = 0;
    stood += 1;
  }
}
console.log(`  ${stood} things for sale stand on something: the worst is ${(furthest.gap * 100).toFixed(1)} cm off it (${furthest.what}), ${TOUCHES * 100} allowed`);

const total = SHOP_UNITS.reduce((sum, unit) => sum + itemsForShop(unit.id as ShopId).length, 0);
console.log(`check:mall-stalls: ${taken} of ${total} things at ${SHOP_UNITS.length} stalls pressed and had, on ${VIEWPORTS.length} screens; the closest two are ${tightest.pixels.toFixed(0)} px apart (${tightest.what}).`);
if (problems.length > 0 || taken !== total) {
  for (const problem of problems) console.error(`  ✗ ${problem}`);
  process.exit(1);
}
