import { readdirSync, readFileSync } from 'node:fs';
import { Color, Light, Mesh, MeshToonMaterial, Vector3, type Material, type Object3D } from 'three';
import { PALETTE } from '../src/core/palette';
import { GLOW } from '../src/art/style/materials';
import { InputSystem } from '../src/core/input/InputSystem';
import { buildHeadlessPark, quietly } from './park-harness.mts';

/**
 * **`check:water-light`: no water in the park is brighter than the light on it.**
 *
 * Jim, 27 December 2026, of the fountain after dark: *"the water at night looks
 * too blue and not normally lit. I think it should use standard lighting"*. It
 * gave out two thirds of a bright blue of its own, and had a blue light in it
 * with no lamp drawn.
 *
 * With every light on it out, a surface shows only what it gives out itself
 * (its emissive, or its `glow`). For water that must be nothing, at noon and at
 * night. Water is found by its colour and by its name, never by who made it, so
 * water made some other way is still found.
 *
 * ```
 * pnpm run check:water-light
 * MUTATE=glow pnpm run check:water-light    # control: the pools given a glow
 * ```
 */

const NAMED = /water|lagoon|\bpond\b|splash|droplet|logFlume:(rings|waves|drops|near drops)/i;
/**
 * No water: the Water Fight's own toys and signs, the picture on the glass, and
 * the floor and walls of the hotel's sea-blue floor, which are painted.
 * Rain in the air is left to `weather/rain.ts`, which is no surface.
 */
const NOT_WATER = /fight(?!:plot)|sign|booth|ticket|wet picture|hotel\.ocean|hotel\.wall|rain-splashes/i;
const COLOURS = new Set<number>([PALETTE.waterTop, PALETTE.waterDeep]);
/** The waters she walks past: the check is not reading the park without them. */
const MUST_FIND = ['fountain-water', 'logFlume:water', 'logFlume:pool water', 'effect.waterDroplets', 'waterfight:plot', 'hotel.pond', 'enclosure:lagoon'];

const park = quietly(() => buildHeadlessPark());
const faults: string[] = [];
const found = new Map<string, number>();

const nameOf = (object: Object3D): string => {
  for (let at: Object3D | null = object; at; at = at.parent) if (at.name) return at.name;
  return '(no name)';
};
const isWater = (object: Mesh, material: Material): boolean => {
  if (NOT_WATER.test(nameOf(object))) return false;
  if (material instanceof MeshToonMaterial && COLOURS.has(material.color.getHex())) return true;
  return NAMED.test(object.name || (object.parent?.name ?? ''));
};

/** What it shows with no light on it at all, 0 to 1. */
function ownLight(material: Material): number {
  if (!(material instanceof MeshToonMaterial)) return 1; // drawn unlit: as bright at midnight as at noon
  const given = new Color().copy(material.emissive).multiplyScalar(material.emissiveIntensity);
  if (material.defines?.['TOON_GLOW'] !== undefined) given.multiply(material.color);
  return Math.max(given.r, given.g, given.b);
}

const context = {
  dt: 1 / 60,
  elapsed: 0,
  frame: 0,
  input: new InputSystem(),
  playerPosition: new Vector3(2, 0, 8),
  cameraForward: new Vector3(0, 0, 1),
};
for (const hour of [13, 21.5]) {
  park.world.dayNight.setTimeOfDay(hour / 24);
  for (let i = 0; i < 5; i += 1) {
    context.frame += 1;
    context.elapsed += context.dt;
    quietly(() => park.world.update(context as never));
  }
  park.scene.traverse((object) => {
    if (!(object instanceof Mesh)) return;
    for (const material of (Array.isArray(object.material) ? object.material : [object.material]) as Material[]) {
      if (!isWater(object, material)) continue;
      if (process.env['MUTATE'] === 'glow' && object.name === 'logFlume:pool water') (material as MeshToonMaterial).emissive.setScalar(GLOW);
      const name = nameOf(object);
      found.set(name, (found.get(name) ?? 0) + 1);
      const own = ownLight(material);
      if (own > 0.001) faults.push(`${name} at ${hour}: gives out ${own.toFixed(2)} of its own light, where 0 is allowed`);
    }
  });
}
park.world.fountain.group.traverse((object) => {
  if (object instanceof Light) faults.push(`the fountain has a ${object.type} in it with no lamp drawn there`);
});
for (const name of MUST_FIND) if (!found.has(name)) faults.push(`found no water called ${name}: this check is not reading the park`);

process.stderr.write(`check:water-light: ${found.size} waters measured by day and night: ${[...found.keys()].join(', ')}\n`);
// The Water Fight's own garden is built when she plays, so every file is read as well.
/** A film on the telly, where nothing is lit by the park. */
const ON_THE_TELLY = 'world/hotel/tv/axolotlShow.ts';
const LIT_WATER = /\w*[mM]aterial\(\s*PALETTE\.water\w+,\s*\{[^}]*\b(glow|emissive)\b[^}]*\}/g;
const files = (readdirSync('src', { recursive: true }) as string[]).filter((name) => name.endsWith('.ts') && name !== ON_THE_TELLY);
for (const file of files) for (const [made] of readFileSync(`src/${file}`, 'utf8').matchAll(LIT_WATER)) faults.push(`src/${file}: ${made}: make it with \`waterMaterial\``);
if (files.length < 500) faults.push(`only ${files.length} source files read`);

if (faults.length > 0) {
  console.error(`check:water-light FAILED: ${faults.length} fault(s)`);
  for (const fault of new Set(faults)) console.error(`  ${fault}`);
  process.exit(1);
}
console.log('check:water-light OK: no water gives out light of its own.');
