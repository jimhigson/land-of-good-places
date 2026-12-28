/**
 * **At every stall, does each arrow go to the thing that lies that way in the picture?**
 *
 * ```
 * pnpm run check:stall-arrows
 * ```
 *
 * Jim, 27 December 2026: *"keyboard navigation on the hat stall doesn't follow
 * the natural order of the directions you'd expect - it should follow how they
 * are projected on-screen"*.
 *
 * It opens each stall as the game does, on a laptop and on an upright phone,
 * lets its camera arrive, and presses all four directions from each thing on the
 * game's own `Selection`. It prints where each goes, and wants: the hats' by
 * name; every thing reached from every other; and a plain step back again.
 *
 * `STALL_ARROWS_BREAK=1` turns up and down about: it must fail.
 */
import './headless-dom.mjs';
import { Vector3 } from 'three';
import { buildHeadlessPark, quietly } from './park-harness.mts';
import { STILL_BREATH } from '../src/core/cameraBreath.ts';
import { IsoCamera } from '../src/core/IsoCamera.ts';
import type { FrameContext } from '../src/core/types.ts';
import { Player } from '../src/entities/Player.ts';
import { Shopping } from '../src/Shopping.ts';
import { SHOP_UNITS } from '../src/world/building/layout.ts';
import type { InteractZone } from '../src/world/interact.ts';
import { Selection } from '../src/world/Selection.ts';

const SCREENS = [
  ['laptop', 1280, 800],
  ['upright', 390, 844],
] as const;
const WAYS = { left: [-1, 0], right: [1, 0], up: [0, -1], down: [0, 1] } as const;
type Way = keyof typeof WAYS;
const BACK: Readonly<Record<Way, Way>> = { left: 'right', right: 'left', up: 'down', down: 'up' };
const NAMES = Object.keys(WAYS) as Way[];
const STEP = 1 / 30;
/** A step no further to the side than this much of its length is a plain one, and goes back again. */
const PLAIN = 0.4;
const broken = process.env['STALL_ARROWS_BREAK'] === '1';

type Wanted = Readonly<Record<string, Partial<Record<Way, string>>>>;
/** The hat stall's, seen over her shoulder from its left: the steps climb away to the right. `-` is nothing that way. */
const LAPTOP_HATS: Wanted = {
  'hat.sun': { right: 'hat.flower', up: 'hat.ripikaHat', down: 'hat.party', left: '-' },
  'hat.flower': { left: 'hat.sun', right: 'hat.cap', up: 'hat.puff', down: 'hat.party' },
  'hat.cap': { left: 'hat.flower', right: 'hat.bobble', up: 'hat.puff', down: 'hat.crown' },
  'hat.party': { right: 'hat.crown', up: 'hat.flower', down: '-' },
  'hat.crown': { left: 'hat.party', right: 'hat.bobble', up: 'hat.cap' },
  'hat.bobble': { left: 'hat.crown', up: 'hat.cap', right: '-' },
  'hat.ripikaHat': { right: 'hat.puff', down: 'hat.sun', up: '-', left: '-' },
  'hat.puff': { left: 'hat.ripikaHat', right: 'hat.cap', down: 'hat.flower', up: '-' },
};
/** And as an upright phone has it: steeper still, so right of the top step is the step below's end. */
const UPRIGHT_HATS: Wanted = {
  'hat.sun': { right: 'hat.crown', up: 'hat.ripikaHat', down: 'hat.party', left: '-' },
  'hat.flower': { left: 'hat.sun', right: 'hat.bobble', up: 'hat.puff', down: 'hat.party' },
  'hat.cap': { left: 'hat.ripikaHat', right: 'hat.bobble', up: 'hat.puff', down: 'hat.crown' },
  'hat.party': { right: 'hat.crown', up: 'hat.flower', down: '-' },
  'hat.crown': { right: 'hat.bobble', up: 'hat.cap', down: 'hat.party' },
  'hat.bobble': { left: 'hat.flower', up: 'hat.cap', right: '-' },
  'hat.ripikaHat': { right: 'hat.cap', up: 'hat.puff', down: 'hat.sun', left: '-' },
  'hat.puff': { left: 'hat.ripikaHat', right: 'hat.cap', down: 'hat.flower', up: '-' },
};

const problems: string[] = [];
const { world } = quietly(() => buildHeadlessPark());
// The camera finds its picture in one frame, however busy the machine is.
performance.now = () => 0;
const camera = new IsoCamera();
camera.breath = STILL_BREATH;
const player = quietly(() => new Player(world.physics, camera, new Vector3()));
const uiRoot = document.createElement('div');
const { shops } = world.building;
const places = [shops, world.keychainShop, world.chipStall];
for (const place of places) {
  place.attachPlayer(player);
  place.mountUi(uiRoot);
}
const shopping = new Shopping(uiRoot, player, world, () => false);
const selection = new Selection(player, camera, { dataset: {} } as unknown as HTMLCanvasElement, {
  zones: () => world.stallView?.zones() ?? [],
  blocked: () => false,
  walkTo: () => undefined,
  walking: () => false,
  flash: () => undefined,
  choosing: () => true,
});
const input = { moveX: 0, moveY: 0, manualMoveActive: false, isDown: () => false, justPressed: () => false, setNavigationMove() {}, setNavigationSprint() {} };

let elapsed = 100;
let frame = 0;
let context: FrameContext;
async function step(): Promise<void> {
  await Promise.resolve();
  elapsed += STEP;
  frame += 1;
  context = { dt: STEP, elapsed, frame, input, playerPosition: player.position, cameraForward: camera.forward } as unknown as FrameContext;
  player.update(context);
  shops.update(STEP, elapsed);
  world.keychainShop.update(context);
  world.chipStall.update(context);
  shopping.update(context);
  const stall = world.stallView;
  if (stall && !stall.looks) camera.setZoomTarget(stall.viewZoom(camera));
  const focus = stall?.looks ? stall.drive(camera, STEP) : stall?.viewFocus;
  if (focus) camera.setFocusOverride(focus);
  camera.update(context, player.position, new Vector3());
  camera.camera.updateMatrixWorld(true);
  for (const { group } of [world.keychainShop, world.chipStall]) group.updateMatrixWorld(true);
}

/** The middle of a thing on the screen, in hundredths of half its height, up being up. */
function middle(zone: InteractZone): readonly [number, number] {
  const at = (selection as unknown as { middleOnScreen(zone: InteractZone, into: Vector3): Vector3 | null }).middleOnScreen(zone, new Vector3());
  return at ? [Math.round(at.x * 100), Math.round(at.y * 100)] : [NaN, NaN];
}
const short = (id: string): string => id.slice(id.lastIndexOf(':') + 1);
/** The zone itself, chosen as a tap would; nothing remembered of the last step. */
const choose = (zone: InteractZone): void => (selection as unknown as { choose(zone: InteractZone): void }).choose(zone);
function press(way: Way): string {
  const [dx, dy] = WAYS[way];
  const was = selection.selected?.id;
  selection.step(dx, broken ? -dy : dy);
  selection.update(context);
  const now = selection.selected?.id;
  return !now || now === was ? '-' : short(now);
}

const stalls: readonly (readonly [string, () => void])[] = [
  ...SHOP_UNITS.map(({ id }) => [id, () => shopping.openShopById(id)] as const),
  ['keyring', () => world.keychainShop.requestOpen()],
  ['chips', () => world.chipStall.requestOpen()],
  ['sauces', () => world.chipStall.requestOpen(true)],
];
let pressed = 0;
for (const [screen, width, height] of SCREENS) {
  camera.resize(width, height);
  for (const [name, open] of stalls) {
    const where = `${name}, ${screen}`;
    elapsed += 100;
    await step();
    open();
    for (let t = 0; t < 14; t += STEP) {
      await step();
      if ((world.stallView?.zones().length ?? 0) > 0 && t > 4) break;
    }
    const zones = (world.stallView?.zones() ?? []).filter((zone) => (zone.actions?.() ?? []).length > 0);
    if (name === 'sauces' && zones.length !== 5) problems.push(`${where}: ${zones.length} things to choose from, not four and the chips`);
    if (zones.length === 0) problems.push(`${where}: nothing to choose`);
    // What she stands nearest is settled, as it is by the time she can press.
    selection.update(context);
    const table = new Map<string, Record<Way, string>>();
    const notBack: string[] = [];
    const at = new Map(zones.map((zone) => [short(zone.id), middle(zone)]));
    for (const zone of zones) {
      const row = {} as Record<Way, string>;
      for (const way of NAMES) {
        choose(zone);
        selection.update(context);
        row[way] = press(way);
        pressed += 1;
        if (row[way] === '-') continue;
        const back = press(BACK[way]);
        if (back === short(zone.id)) continue;
        const line = `${short(zone.id)} ${way} ${row[way]} ${BACK[way]} ${back}`;
        notBack.push(line);
        const [ax, ay] = at.get(short(zone.id))!;
        const [bx, by] = at.get(row[way])!;
        const [along, across] = WAYS[way][0] !== 0 ? [Math.abs(bx - ax), Math.abs(by - ay)] : [Math.abs(by - ay), Math.abs(bx - ax)];
        if (across <= along * PLAIN) problems.push(`${where}: a plain step does not come back: ${line}`);
      }
      table.set(short(zone.id), row);
    }
    console.log(`\n${where} (${width}x${height})`);
    const wide = Math.max(8, ...[...table.keys()].map((id) => id.length)) + 2;
    console.log(`  ${['', ...NAMES].map((cell) => cell.padEnd(wide)).join('')}middle`);
    for (const [id, row] of table) console.log(`  ${[id, ...NAMES.map((way) => row[way])].map((cell) => cell.padEnd(wide)).join('')}${at.get(id)!.join(', ')}`);
    if (notBack.length > 0) console.log(`  not back where it began: ${notBack.join('; ')}`);

    for (const start of table.keys()) {
      const seen = new Set([start]);
      for (const id of seen) for (const next of Object.values(table.get(id)!)) if (next !== '-') seen.add(next);
      const missed = [...table.keys()].filter((id) => !seen.has(id));
      if (missed.length > 0) problems.push(`${where}: from ${start} no arrows lead to ${missed.join(', ')}`);
    }
    if (name === 'sauces') {
      const row = [...at].sort(([, [a]], [, [b]]) => a - b).map(([id]) => id);
      row.forEach((id, i) => {
        const { left, right } = table.get(id)!;
        if (left !== (row[i - 1] ?? '-') || right !== (row[i + 1] ?? '-')) problems.push(`${where}: from ${id} left is ${left} and right is ${right}, in the row ${row.join(' ')}`);
      });
    }
    if (name === 'hat') for (const [id, wanted] of Object.entries(screen === 'laptop' ? LAPTOP_HATS : UPRIGHT_HATS)) for (const [way, to] of Object.entries(wanted)) {
      const got = table.get(id)?.[way as Way];
      if (got !== to) problems.push(`${where}: ${way} from ${id} goes to ${got}, not ${to}`);
    }
    world.stallView?.close();
    camera.clearPoseOverride();
    await step();
  }
}
if (problems.length > 0) {
  console.error(`\ncheck:stall-arrows FAILED (${problems.length}):\n  ${problems.join('\n  ')}`);
  process.exit(1);
}
console.log(`\ncheck:stall-arrows: ${pressed} presses at ${stalls.length} stalls on ${SCREENS.length} screens go where the things lie.`);
process.exit(0);
