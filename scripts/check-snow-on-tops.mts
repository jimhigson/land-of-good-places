import { type Material, type Mesh, MeshToonMaterial, type Object3D, RGFormat, ShaderLib } from 'three';
import { buildHeadlessPark, quietly } from './park-harness.mts';
import { snowTop } from '../src/art/style/snowTops';
import { createCatBus } from '../src/world/entrance/catBus';
import { laySnowOnTops, MOVES, NO_SNOW, STATUE } from '../src/world/snowOnTops';

/**
 * **`check:snow-on-tops` — snow gathers on what stands out of doors, and on
 * nobody and nothing indoors**, asked of every material in the built park, by
 * the light ramp it is drawn with (`art/style/snowTops.ts`).
 *
 * - The trees, near and far, the bushes, each building, lamps, walls, benches,
 *   stations and the statue have it.
 * - No living thing has, though it may share a material with a thing that does.
 * - No room has.
 * - Every name in the lists of what has none, or a thin coat, is of something
 *   there: one that is renamed would quietly turn white.
 *
 * It cannot see the picture: that the shader whitens by the way up was looked at.
 */
const { world } = quietly(() => buildHeadlessPark());
quietly(() => world.letSnowSettle());

/** Each name in one of the lists by itself: `a|b(c|d)` is a, bc and bd. */
function namesIn(list: RegExp): RegExp[] {
  const each = (source: string): string[] => {
    const parts: string[] = [];
    let depth = 0;
    let from = 0;
    for (let i = 0; i <= source.length; i += 1) {
      if (i === source.length || (source[i] === '|' && depth === 0)) {
        const part = source.slice(from, i);
        const open = part.indexOf('(');
        if (open < 0) parts.push(part);
        else {
          const close = part.lastIndexOf(')');
          for (const inner of each(part.slice(open + 1, close))) parts.push(part.slice(0, open) + inner + part.slice(close + 1));
        }
        from = i + 1;
      } else if (source[i] === '(') depth += 1;
      else if (source[i] === ')') depth -= 1;
    }
    return parts;
  };
  return each(list.source.slice(1)).map((name) => new RegExp(`^${name}`));
}
const NAMES = [...namesIn(NO_SNOW), ...namesIn(MOVES)];
if (NAMES.length < 20) throw new Error(`check:snow-on-tops: only ${NAMES.length} names were read from the lists`);

const complaints: string[] = [];
const holdsOf = (material: Material): number => {
  const ramp = material instanceof MeshToonMaterial ? material.gradientMap : null;
  return ramp?.format === RGFormat ? ((ramp.image as { data: Uint8Array }).data[1] ?? 0) / 255 : 0;
};
const materialsOf = (object: Object3D): Material[] => ([] as (Material | undefined)[]).concat((object as Partial<Mesh>).material).filter((one) => one !== undefined);
const pathOf = (object: Object3D): string => (object.parent ? `${pathOf(object.parent)}/` : '') + (object.name || object.type);

/** Who and what must have none, whatever the lists say. */
const NEVER = [/^kid$/, /^shopkeeper$/, /^ripika$/, /^biscuit$/, /^pet\./, /^keeb-house-host$/, /water$/, /^spooky-ghosts/];
// The living, and whatever else is to have none.
const seen = new Map<RegExp, number>();
let bareParts = 0;
let snowy = 0;
const walk = (object: Object3D, none: boolean, statue: boolean): void => {
  for (const name of NAMES) if (name.test(object.name)) seen.set(name, (seen.get(name) ?? 0) + 1);
  const bare = none || (!statue && [NO_SNOW, ...NEVER].some((name) => name.test(object.name)));
  for (const material of materialsOf(object)) {
    if (holdsOf(material) > 0) snowy += 1;
    if (!bare) continue;
    bareParts += 1;
    if (holdsOf(material) > 0) complaints.push(`${pathOf(object)} would whiten (${holdsOf(material).toFixed(2)})`);
  }
  for (const child of object.children) walk(child, bare, statue || object.name === STATUE);
};
for (const root of world.parkRoots) walk(root, false, false);
walk(world.npcs.group, true, false);
// The bus is there only when she arrives by it, so it is asked for its name.
const bus = quietly(() => createCatBus()).root.name;
for (const name of NAMES) if (name.test(bus)) seen.set(name, 1);
if (!NO_SNOW.test(bus)) complaints.push(`the cat bus, ${bus}, would whiten`);
for (const name of NAMES) if (!seen.has(name)) complaints.push(`nothing in the park is called ${name}`);

// What must have it.
const MUST = ['tree-canopies', 'tree-cones', 'bushes', 'far-trees-canopies', 'far-trees-canopies-far', 'lamp-post', 'boundary-stone', 'building-facade', 'hotel.tower', 'reptileHouse.exterior', 'library.exterior', 'arcade-exterior', 'planetarium-exterior', 'keebHouse:dome', 'spooky-roof', 'ticket-booth-awning', 'chip-stall:awning', 'chip-stall:chips', 'cs-deck', 'ride-lift-shaft', 'shell-far', 'track-sleepers', 'track-sleepers-flat', 'railRace:station', 'bus-shelter', 'fireworksPicnic:table', STATUE] as const;
for (const name of MUST) {
  let most = -1;
  for (const root of world.parkRoots) root.traverse((object) => {
    if (object.name === name) object.traverse((part) => { for (const material of materialsOf(part)) most = Math.max(most, holdsOf(material)); });
  });
  if (most < 1) complaints.push(most < 0 ? `there is no ${name} to look at` : `${name} holds ${most.toFixed(2)} of the snow, and stands out of doors`);
}

// The rooms. What a room shares with something out of doors is as the thing outside is: none lies while she is in a room.
let inside = 0;
const outside = new Set<Material>();
for (const root of world.parkRoots) root.traverse((object) => materialsOf(object).forEach((one) => outside.add(one)));
for (const [name, root] of Object.entries({ castle: world.building.interiorRoot, hotel: world.hotel.hotelRoot, library: world.library.roomRoot, arcade: world.arcade.roomRoot, planetarium: world.planetarium.roomRoot, 'reptile house': world.reptileHouse.hallRoot })) {
  root.traverse((object) => {
    for (const material of materialsOf(object)) {
      inside += 1;
      if (holdsOf(material) > 0 && !outside.has(material)) complaints.push(`${name}: ${pathOf(object)} would whiten`);
    }
  });
}

laySnowOnTops(0.5);
if (snowTop.now.x !== 0.5 || ShaderLib.toon!.uniforms['snowTop']?.value !== snowTop.now) complaints.push('the shader is not told how much snow lies');
if (!ShaderLib.toon!.fragmentShader.includes('#include <emissivemap_fragment>')) complaints.push('three.js no longer has the place the snow is put in');

if (complaints.length > 0) {
  console.error(`check:snow-on-tops: FAILED, ${complaints.length}`);
  for (const complaint of complaints.slice(0, 40)) console.error(`  - ${complaint}`);
  process.exit(1);
}
console.log(`check:snow-on-tops: ${NAMES.length} names; ${snowy} parts take snow, ${bareParts} are kept clear of it, ${inside} parts of rooms have none; ${MUST.length} kinds of thing out of doors are held to it.`);
process.exit(0);
