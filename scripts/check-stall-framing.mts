/**
 * **At every mall stall, on every shape of screen: is what matters in the
 * picture, and in plain sight?**
 *
 * ```
 * pnpm run check:stall-framing
 * ```
 *
 * Jim, 27 December 2026: *"we need some generic camera positioning rules here
 * that takes into account the position of everything for sale and the player,
 * and awareness of which parts of the player's body need to be visible after
 * they purchase something"*.
 *
 * It opens each stall as the game does, lets its own camera arrive, and looks
 * at what is drawn rather than at what the camera was told: a grid of rays
 * through each thing's own meshes, which must be on the screen, clear of the ✕
 * and of the chip along the foot, and not behind anything. Three pictures each:
 * the welcome, choosing, and one of each kind of thing just bought.
 *
 * `STALL_FRAMING_BREAK=near|away|tall` breaks it on purpose: the camera half as
 * far off, looking from behind the stall, and a wall before it all.
 */
import './headless-dom.mjs';
import { BoxGeometry, Matrix4, Mesh, MeshBasicMaterial, Object3D, PerspectiveCamera, Raycaster, Vector2, Vector3 } from 'three';
import { buildHeadlessPark, quietly } from './park-harness.mts';
import { KID_HEAD_HEIGHT } from '../src/art/models/kid.ts';
import { IsoCamera } from '../src/core/IsoCamera.ts';
import { STILL_BREATH } from '../src/core/cameraBreath.ts';
import type { FrameContext } from '../src/core/types.ts';
import { HeldBalloons } from '../src/entities/HeldBalloon.ts';
import { Player } from '../src/entities/Player.ts';
import { WornHat } from '../src/entities/WornHat.ts';
import { WornJetpack } from '../src/entities/WornJetpack.ts';
import { Shopping } from '../src/Shopping.ts';
import { gameStore } from '../src/state/index.ts';
import { itemsForShop, type ShopId, type ShopItem } from '../src/world/building/shops/catalogue.ts';
import { SHOP_SCALE, SHOP_UNITS } from '../src/world/building/layout.ts';
import { COUNTER_DEPTH, COUNTER_Z } from '../src/world/building/shops/stallSizes.ts';
import { PLAYER_RADIUS } from '../src/core/constants.ts';

const SCREENS = [
  [390, 844],
  [844, 390],
  [768, 1024],
  [1280, 720],
] as const;
/** What the ✕ takes of the top right corner, and the chip of the foot, CSS pixels (`base.css`). */
const CORNER = 73;
const CHIP = 66;
const STEP = 1 / 30;
/** Rays across a thing, and down it. */
const RAYS = 13;
/** Nothing further off is in the way, metres. */
const NEAR = 11;
/** The smallest thing for sale, its longer side as a share of the screen's narrower: on an upright screen, and on a wide one. */
const SMALLEST = { upright: 0.12, wide: 0.15 };

const breakMode = process.env['STALL_FRAMING_BREAK'];
const problems: string[] = [];

const { world } = quietly(() => buildHeadlessPark());
// The camera looks for its picture a few milliseconds a frame: with the clock stopped it finds it in one, however busy the machine is.
performance.now = () => 0;
const camera = new IsoCamera();
camera.breath = STILL_BREATH;
const player = quietly(() => new Player(world.physics, camera, new Vector3()));
const shops = world.building.shops;
shops.attachPlayer(player);
const uiRoot = document.createElement('div');
shops.mountUi(uiRoot);
const shopping = new Shopping(uiRoot, player, world, () => false);
const balloons = quietly(() => new HeldBalloons(player, world.physics));
const hat = new WornHat(() => player.model.hatAnchor, () => player.model.hairHidesHat, (on) => player.model.setHatWorn(on));
const jetpack = new WornJetpack(() => player.model.jetpackAnchor, (on) => player.model.setJetpackWorn(on));
player.wornHat = hat;
player.wornJetpack = jetpack;
const input = { moveX: 0, moveY: 0, manualMoveActive: false, isDown: () => false, justPressed: () => false, setNavigationMove() {}, setNavigationSprint() {} };

let elapsed = 100;
let frames = 0;
/** One frame, in the order the game has them. */
async function step(): Promise<void> {
  // What the shop's till sets going is told to the rest of the game between frames.
  await Promise.resolve();
  elapsed += STEP;
  frames += 1;
  const context = { dt: STEP, elapsed, frame: frames, input, playerPosition: player.position, cameraForward: camera.forward } as unknown as FrameContext;
  player.update(context);
  shops.update(STEP, elapsed);
  shopping.update(context);
  hat.update(context);
  jetpack.update(context);
  const view = shops.openStall?.view;
  if (view) {
    const focus = view.drive(camera, STEP);
    if (focus) camera.setFocusOverride(focus);
  }
  camera.update(context, player.position, new Vector3());
  camera.camera.updateMatrixWorld(true);
  balloons.update(context, camera.camera, view?.looks?.shot ? (view.looks.shot.yawDegrees * Math.PI) / 180 : null);
  player.group.updateMatrixWorld(true);
}
/** Until it is so, or too long. */
async function until(so: () => boolean, seconds: number, what: string): Promise<void> {
  for (let t = 0; t < seconds; t += STEP) {
    if (so()) return;
    await step();
  }
  if (!so()) problems.push(`${what}: not so after ${seconds} s`);
}

const shown = (object: Object3D | null): boolean => object === null || (object.visible && shown(object.parent));
function meshesOf(object: Object3D): Mesh[] {
  const out: Mesh[] = [];
  object.updateWorldMatrix(true, true);
  object.traverse((part) => {
    const mesh = part as Mesh;
    // The ink round a thing is not the thing.
    if (mesh.isMesh && shown(mesh) && mesh.geometry.getAttribute('position') && !/\bink\b|outline/i.test(mesh.name)) out.push(mesh);
  });
  return out;
}

const ray = new Raycaster();
const at = new Vector3();
const ndc = new Vector2();
/** The shapes round a stall that could be in the way. */
let around: Mesh[] = [];
function gatherRound(stall: Object3D, middle: Vector3): void {
  around = meshesOf(stall).filter((mesh) => {
    if (!mesh.geometry.boundingSphere) mesh.geometry.computeBoundingSphere();
    const { center, radius } = mesh.geometry.boundingSphere!;
    if ((mesh as unknown as { isInstancedMesh?: boolean }).isInstancedMesh) return at.setFromMatrixPosition(mesh.matrixWorld).distanceTo(middle) < NEAR;
    return at.copy(center).applyMatrix4(mesh.matrixWorld).distanceTo(middle) < NEAR + radius * mesh.matrixWorld.getMaxScaleOnAxis();
  });
  if (breakMode === 'tall') {
    const wall = new Mesh(new BoxGeometry(3, 6, 0.1), new MeshBasicMaterial());
    wall.name = 'a wall put there';
    wall.position.copy(camera.camera.position).lerp(middle, 0.3);
    wall.lookAt(camera.camera.position);
    wall.updateMatrixWorld(true);
    around.push(wall);
  }
}

interface Seen {
  /** Of what there is to see of it: how much is on the screen, under the ✕ or the chip, and behind something. */
  readonly on: number;
  readonly covered: number;
  readonly behind: number;
  readonly what: string;
  readonly longer: number;
}

function look(from: PerspectiveCamera, width: number, height: number, subject: readonly Mesh[], others: readonly Mesh[], chip: boolean): Seen {
  let [left, right, top, foot] = [Infinity, -Infinity, Infinity, -Infinity];
  const instance = new Matrix4();
  for (const mesh of subject) {
    const points = mesh.geometry.getAttribute('position');
    const many = (mesh as unknown as { isInstancedMesh?: boolean }).isInstancedMesh ? (mesh as unknown as { count: number }).count : 1;
    for (let n = 0; n < many; n += 1) {
      if (many > 1) (mesh as unknown as { getMatrixAt(i: number, into: Matrix4): void }).getMatrixAt(n, instance);
      else instance.identity();
      for (let i = 0; i < points.count; i += 1) {
        at.fromBufferAttribute(points, i).applyMatrix4(instance).applyMatrix4(mesh.matrixWorld).project(from);
        const x = ((at.x + 1) / 2) * width;
        const y = ((1 - at.y) / 2) * height;
        left = Math.min(left, x);
        right = Math.max(right, x);
        top = Math.min(top, y);
        foot = Math.max(foot, y);
      }
    }
  }
  let all = 0;
  let on = 0;
  let covered = 0;
  let behind = 0;
  const blockers = new Map<string, number>();
  for (let i = 0; i < RAYS; i += 1) {
    for (let j = 0; j < RAYS; j += 1) {
      const x = left + ((i + 0.5) / RAYS) * (right - left);
      const y = top + ((j + 0.5) / RAYS) * (foot - top);
      ray.setFromCamera(ndc.set((x / width) * 2 - 1, 1 - (y / height) * 2), from);
      ray.far = Infinity;
      const hit = ray.intersectObjects(subject as Mesh[], false)[0];
      if (!hit) continue;
      all += 1;
      if (x < 0 || x > width || y < 0 || y > height) continue;
      on += 1;
      if ((x > width - CORNER && y < CORNER) || (chip && y > height - CHIP)) covered += 1;
      ray.far = hit.distance - 0.03;
      const before = ray.intersectObjects(others as Mesh[], false)[0];
      if (!before) continue;
      behind += 1;
      let named: Object3D | null = before.object;
      while (named && !named.name) named = named.parent;
      blockers.set(named?.name ?? '?', (blockers.get(named?.name ?? '?') ?? 0) + 1);
    }
  }
  const worst = [...blockers].sort((a, b) => b[1] - a[1])[0]?.[0] ?? '';
  return { on: on / all, covered: covered / all, behind: behind / all, what: worst, longer: Math.max(right - left, foot - top) };
}

/** The picture as it is, or as it is broken on purpose. */
function pictured(): PerspectiveCamera {
  const from = camera.camera.clone();
  if (breakMode === 'near') from.position.lerp(shops.openStall!.view.viewFocus as Vector3, 0.6);
  if (breakMode === 'away') from.rotateY(Math.PI / 5);
  from.updateMatrixWorld(true);
  return from;
}

/** Of the balloon seller's bunch, how many balloons are wholly on the screen, clear of the ✕ and the chip, with nothing but each other before them; and that none is before a good or a face. */
function lookAtBunch(where: string, width: number, height: number, chip: boolean, notHidden: readonly { readonly what: string; readonly meshes: readonly Mesh[] }[]): void {
  const { bunch } = shops.held!;
  const own = new Set(meshesOf(bunch.group));
  const others = [...new Set([...around, ...meshesOf(player.group)])].filter((mesh) => !own.has(mesh));
  const from = pictured();
  const middle = new Vector3();
  const across = new Vector3();
  let whole = 0;
  for (const balloon of bunch.bunch.balloons) {
    bunch.group.localToWorld(balloon.middle(middle));
    const size = balloon.size.radius * bunch.group.getWorldScale(across).x;
    at.copy(middle).project(from);
    const x = ((at.x + 1) / 2) * width;
    const y = ((1 - at.y) / 2) * height;
    at.copy(middle).add(across.setFromMatrixColumn(from.matrixWorld, 0).normalize().multiplyScalar(size)).project(from);
    const r = Math.abs(((at.x + 1) / 2) * width - x);
    const inside = x - r > 0 && x + r < width && y - r > 0 && y + r < height - (chip ? CHIP : 0) && !(x + r > width - CORNER && y - r < CORNER);
    ray.setFromCamera(ndc.set((x / width) * 2 - 1, 1 - (y / height) * 2), from);
    ray.far = middle.distanceTo(from.position) - size;
    if (inside && ray.intersectObjects(others, false).length === 0) whole += 1;
  }
  looked += 1;
  const all = bunch.bunch.balloons.length;
  bunchSeen.push(`${whole}/${all}`);
  if (!(whole >= (all * 2) / 3)) problems.push(`${where}: only ${whole} of the seller's ${all} balloons are wholly in the picture, two thirds wanted`);
  for (const { what, meshes } of notHidden) {
    const { behind } = look(from, width, height, meshes, [...own], chip);
    if (!(behind <= 0.03)) problems.push(`${where}: ${Math.round(behind * 100)}% of ${what} is behind the seller's bunch, 3% allowed`);
  }
}
const bunchSeen: string[] = [];
const her0 = new Vector3();
let besideMiddle = 0;

let looked = 0;
const smallest = new Map<string, string[]>();
/** Everything in `need` is in the picture, in sight. */
function expect(where: string, width: number, height: number, chip: boolean, need: readonly { readonly what: string; readonly meshes: readonly Mesh[]; readonly on: number; readonly clear: number }[], alsoThere: readonly Mesh[]): Seen[] {
  const from = pictured();
  const { seen: found } = shops.openStall!.view.looks!.shot!;
  if (!(found > 0.999)) problems.push(`${where}: nowhere shows all that is to be seen, ${Math.round(found * 100)}% of it at best`);
  const every = [...new Set([...around, ...need.flatMap(({ meshes }) => meshes), ...alsoThere])];
  return need.map(({ what, meshes, on, clear }) => {
    if (meshes.length === 0) {
      problems.push(`${where}: there is no ${what} drawn at all`);
      return { on: 0, covered: 0, behind: 0, what: '', longer: 0 };
    }
    const mine = new Set(meshes);
    const seen = look(from, width, height, meshes, every.filter((mesh) => !mine.has(mesh)), chip);
    looked += 1;
    // A ray or two may graze an edge.
    const say = (share: number): string => `${Math.round(share * 100)}%`;
    if (!(seen.on >= on - 0.02)) problems.push(`${where}: only ${say(seen.on)} of ${what} is on the screen, ${say(on)} wanted`);
    // Somebody who may be partly out of the picture may as well be partly under those.
    if (!(seen.on - seen.covered >= on - 0.04)) problems.push(`${where}: ${say(seen.covered)} of ${what} is under the ✕ or the chip`);
    if (!(1 - seen.behind >= clear)) problems.push(`${where}: ${say(seen.behind)} of ${what} is behind ${seen.what}, ${say(1 - clear)} allowed`);
    return seen;
  });
}

/** One of each kind she can be seen to have, and every hat: they are all shapes. */
const kinds = (items: readonly ShopItem[]): ShopItem[] => items.filter((item, i) => item.kind !== 'pet' && !item.rare && (item.kind === 'hat' || items.findIndex((one) => one.kind === item.kind) === i));

for (const [width, height] of SCREENS) {
  camera.resize(width, height);
  for (const unit of SHOP_UNITS) {
    const where = `${unit.id}, ${width}x${height}`;
    // Long enough away to be welcomed again.
    elapsed += 100;
    await step();
    shopping.openShopById(unit.id);
    await step();
    const stall = shops.openStall!;
    const { view } = stall;
    const keeper = shops.standing(unit.id)!.keeper;
    const floor = keeper.root.parent!.parent!.parent!.parent!;
    // The room she is in is the one that is drawn.
    for (let room: Object3D | null = floor; room; room = room.parent) room.visible = true;
    const middle = keeper.root.getWorldPosition(new Vector3());
    await until(() => view.looks!.arrived, 6, `${where}, the welcome arriving`);
    if (!view.greeting) problems.push(`${where}: the shopkeeper does not say hello`);
    gatherRound(floor, middle);
    const her = (): Mesh[] => [...meshesOf(player.group), ...meshesOf(balloons.group)];
    expect(`${where}, welcome`, width, height, false, [{ what: "the shopkeeper's head", meshes: meshesOf(keeper.head), on: 1, clear: 0.9 }], her());
    if (unit.id === 'balloon') lookAtBunch(`${where}, welcome`, width, height, false, [{ what: "the shopkeeper's face", meshes: meshesOf(keeper.head) }]);

    await until(() => !view.greeting && view.looks!.arrived && view.zones().length > 0, 8, `${where}, choosing`);
    for (let t = 0; t < 1; t += STEP) await step();
    gatherRound(floor, middle);
    // Before the middle of the counter, and close to it: the counter is along the stall's own X.
    keeper.root.parent!.worldToLocal(her0.copy(player.position)).multiplyScalar(SHOP_SCALE);
    const off = her0.z - (COUNTER_Z + COUNTER_DEPTH / 2) * SHOP_SCALE;
    besideMiddle = Math.max(besideMiddle, Math.abs(her0.x));
    if (!(Math.abs(her0.x) <= 0.1 && off > PLAYER_RADIUS && off < PLAYER_RADIUS + 0.4)) problems.push(`${where}: she stands ${her0.x.toFixed(2)} m to the side of the counter's middle and ${off.toFixed(2)} m out from it`);
    const goods = view.zones().filter((zone) => (zone.actions?.() ?? []).length > 0).map((zone) => ({ what: zone.label, meshes: meshesOf(floor.getObjectByName(`good:${zone.id.split(':')[1]}`)!), on: 0.99, clear: 0.75 }));
    const choosing = expect(
      `${where}, choosing`,
      width,
      height,
      true,
      [...goods, { what: "the shopkeeper's head", meshes: meshesOf(keeper.head), on: 0.98, clear: 0.55 }, { what: "the child's head", meshes: meshesOf(player.model.head), on: 0.6, clear: 0.6 }],
      her(),
    );
    if (unit.id === 'balloon') lookAtBunch(`${where}, choosing`, width, height, true, [...goods, { what: "the shopkeeper's face", meshes: meshesOf(keeper.head) }, { what: 'the name', meshes: meshesOf(floor.getObjectByName('shop-stage:balloon')!).filter((mesh) => /board|name/i.test(`${mesh.name} ${mesh.parent?.name}`)) }]);
    const least = choosing.slice(0, goods.length).reduce((a, b) => (a.longer < b.longer ? a : b)).longer;
    smallest.set(unit.id, [...(smallest.get(unit.id) ?? []), `${Math.round((least / width) * 100)}%`]);
    const enough = height > width ? SMALLEST.upright : SMALLEST.wide;
    if (!(least / Math.min(width, height) >= enough)) problems.push(`${where}: the smallest thing for sale is ${least.toFixed(0)} px, under ${(enough * 100).toFixed(0)}% of ${Math.min(width, height)}`);

    for (const item of kinds(itemsForShop(unit.id as ShopId))) {
      const to = `${where}, ${item.displayName} just bought`;
      // One thing a visit: she looks in again for each.
      if (!view.isOpen) {
        shopping.openShopById(unit.id);
        await until(() => !view.greeting && view.looks!.arrived && view.zones().length > 0, 8, `${where}, looking in again`);
      }
      const press = view.zones().find((zone) => zone.id.endsWith(`:${item.id}`))?.actions?.()[0];
      if (!press) {
        problems.push(`${to}: it cannot be pressed`);
        continue;
      }
      press.run();
      if (item.kind === 'egg') {
        await until(() => view.looks!.arrived, 3, `${to}, the egg`);
        gatherRound(floor, middle);
        expect(`${to}, the egg`, width, height, false, [{ what: 'the egg', meshes: goods[0]!.meshes, on: 1, clear: 0.95 }], her());
      }
      await until(() => !stall.busy && view.showing && view.looks!.arrived, 8, `${to}, shown`);
      // She has turned by now, and has not turned back.
      for (let t = 0; t < 0.9; t += STEP) await step();
      if (!view.showing) problems.push(`${to}: it was not shown for long enough to be looked at`);
      gatherRound(floor, middle);
      const has = item.kind === 'balloon' ? balloons.group : item.kind === 'hat' ? player.model.hatAnchor : item.kind === 'jetpack' ? player.model.jetpackAnchor : player.model.holdAnchor;
      const arm = item.kind === 'balloon' && player.stringHand < 0 ? player.model.leftArm : player.model.rightArm;
      const need = [{ what: item.kind === 'egg' ? 'what was in it' : 'it', meshes: meshesOf(has), on: 0.99, clear: item.kind === 'hat' ? 0.4 : 0.55 }];
      if (item.kind !== 'jetpack') need.push({ what: 'her head', meshes: meshesOf(player.model.head), on: 0.97, clear: 0.45 });
      if (item.kind !== 'jetpack' && item.kind !== 'hat') need.push({ what: 'her hand', meshes: meshesOf(arm), on: 0.95, clear: 0.2 });
      // An egg's present may be a hat or a balloon: wherever it goes, it is not in her hand.
      if (item.kind !== 'egg') {
        expect(to, width, height, false, need, her());
        // It faces her way out of the picture: her face, not the back of her head.
        const face = at.copy(camera.camera.position).sub(player.position).setY(0).normalize().dot(new Vector3(Math.sin(player.facing), 0, Math.cos(player.facing))) * (item.kind === 'jetpack' ? -1 : 1);
        if (!(face > 0.8)) problems.push(`${to}: she is not turned to show it (${face.toFixed(2)} of the way, 0.8 wanted)`);
        // Food, to the last bite: she faces out of the picture, all of her head in it.
        let bites = 0;
        for (let t = 0; player.eating.active && t < 20; t += STEP) {
          await step();
          if (++bites % 15 !== 0 || !player.eating.active) continue;
          if (!view.showing) {
            problems.push(`${to}: the camera leaves her while she is still eating`);
            break;
          }
          expect(`${to}, eating`, width, height, false, [{ what: 'her head', meshes: meshesOf(player.model.head), on: 0.97, clear: 0.45 }, ...(meshesOf(player.model.holdAnchor).length > 0 ? [{ what: 'the food', meshes: meshesOf(player.model.holdAnchor), on: 0.97, clear: 0.2 }] : [])], her());
        }
        if ((unit.id === 'candyFloss' || unit.id === 'iceCream') && bites === 0) problems.push(`${to}: she never ate it`);
      }
      await until(() => !view.isOpen && !shopping.busy, 8, `${to}, let go of`);
    }
    view.close();
    await step();
    // Nothing left in her hands for the next.
    for (const item of gameStore.get().inventory) if (item.kind === 'balloon') gameStore.setFollowing(item.uid, false);
    gameStore.setWornHat(null);
    gameStore.setWornJetpack(null);
    await step();
  }
}

console.log(`check:stall-framing: ${looked} things looked at, at ${SHOP_UNITS.length} stalls on ${SCREENS.map(([w, h]) => `${w}x${h}`).join(', ')}; she is ${player.topHeight.toFixed(2)} m tall (head at ${KID_HEAD_HEIGHT}).`);
console.log(`  the smallest thing for sale, its longer side as a share of the screen's width: ${[...smallest].map(([id, all]) => `${id} ${all.join(' ')}`).join('; ')}`);
console.log(`  she chooses from ${besideMiddle.toFixed(2)} m or less off the middle of the counter`);
console.log(`  the balloon seller's bunch, wholly in the picture, at the welcome and choosing: ${bunchSeen.join(' ')}`);
if (problems.length > 0 || looked < SCREENS.length * SHOP_UNITS.length * 4) {
  for (const problem of problems) console.error(`  ✗ ${problem}`);
  process.exit(1);
}
process.exit(0);
