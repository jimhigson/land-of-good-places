import { InstancedMesh, Mesh, type Material, type Object3D } from 'three';
import { LAID, laidOf, noInkOf, type NoInk } from '../src/core/inkLook';
import { buildHeadlessPark, quietly } from './park-harness.mts';

/**
 * **Everything solid in the park has its ink line, but for a short list by name.**
 *
 * Jim, 26 December 2026: *"Medium black is my favourite if we can get all items
 * included ie the fairy lights and their poles."* The line is drawn round every
 * opaque thing whose material does not say why it has none (`withoutInk`,
 * `core/inkLook.ts`), so a thing can only go missing by saying so. This holds
 * the whole list to what is written here, both ways: something new going
 * without a line fails, and so does the ground getting one. The paths are laid in
 * the ground and have a line round their outside only (`laidOnGround`).
 *
 * ```
 * pnpm run check:ink
 * MUTATE=poles pnpm run check:ink     # control: the fairy lights' poles are left out
 * MUTATE=ground pnpm run check:ink    # control: the ground is inked
 * MUTATE=paths pnpm run check:ink     # control: the paths have no edge
 * ```
 */

/** Why something goes without: its material says so, or it is laid in the ground as something with no line. */
type Why = NoInk | 'road' | 'gravel';
const reasonFor = (material: Material): Why | null => {
  const laid = laidOf(material);
  return noInkOf(material) ?? (laid !== null && LAID[laid] === 0 ? (laid as Why) : null);
};

/** What goes without, by name, and why. */
const WITHOUT: Readonly<Record<string, Why>> = {
  terrain: 'ground',
  'far-ground': 'ground',
  'track-ballast': 'gravel',
  // The igloo's inside is behind everything, as the ground is under it: with a line, every joint of it had two.
  'penguin-house-blocks': 'ground',
  'penguin-house-dome': 'ground',
  'penguin-house-drops': 'effect',
};
/** Whatever goes without inside one of these, too: their grounds, waters and effects are parts with no names of their own. */
const WITHOUT_WITHIN: Readonly<Record<string, readonly Why[]>> = {
  entrance: ['road'],
  'far-scenery': ['ground', 'road'],
  'waterfight:plot': ['ground', 'water'],
  'logFlume:splash': ['effect', 'water'],
  railRace: ['effect'],
  'the-reptile-house-inside': ['floor'],
};
/** Asked for by name: these must be there, solid, and have a line. */
const WITH = ['path-surface', 'path-kerb', 'entrance-gateway-path', 'fairy-pole-', 'fairy-knob-', 'fairy-bulbs', 'lamp-post'];

const park = quietly(() => buildHeadlessPark());
const complaints: string[] = [];
const left = new Map<string, number>();
const seen = new Set<string>();
let lined = 0;

const within = (object: Object3D, reason: Why): boolean => {
  for (let at: Object3D | null = object; at; at = at.parent) if (WITHOUT_WITHIN[at.name]?.includes(reason)) return true;
  return false;
};

park.scene.traverse((object) => {
  if (!(object instanceof Mesh)) return;
  const asked = WITH.find((name) => object.name.startsWith(name));
  for (const material of [object.material].flat() as Material[]) {
    if (process.env['MUTATE'] === 'poles' && asked === 'fairy-pole-') material.userData['noInk'] = 'effect';
    if (process.env['MUTATE'] === 'ground' && object.name === 'terrain') delete material.userData['noInk'];
    if (process.env['MUTATE'] === 'paths' && object.name === 'path-surface') material.userData['laid'] = 'road';
    if (material.transparent) continue;
    const reason = reasonFor(material);
    // Two numbers here would draw a line between a path and its own border.
    const laid = laidOf(material);
    if (object.name.startsWith('path-') && (laid === null || LAID[laid] !== LAID.path)) complaints.push(`${object.name} is not laid as a path, so its edge is wrong`);
    if (WITHOUT[object.name] !== undefined) seen.add(object.name);
    if (reason === null) {
      if (WITHOUT[object.name] !== undefined) complaints.push(`${object.name} would be drawn with lines across it: it is ${WITHOUT[object.name]}`);
      if (asked && material.depthWrite) seen.add(asked);
      lined += object instanceof InstancedMesh ? object.count : 1;
      continue;
    }
    left.set(`${reason}: ${object.name || '(no name)'}`, (left.get(`${reason}: ${object.name || '(no name)'}`) ?? 0) + 1);
    if (WITHOUT[object.name] !== reason && !within(object, reason)) {
      complaints.push(`${object.name || `something in ${object.parent?.name}`} has no line ("${reason}"), and is not on this check's list`);
    }
  }
});
for (const name of [...WITH, ...Object.keys(WITHOUT)]) if (!seen.has(name)) complaints.push(`no ${name} was found ${WITH.includes(name) ? 'with a line' : 'to look at'}`);

console.log(`check:ink: ${lined} solid things have a line. Without one, ${left.size}:`);
for (const [what, count] of [...left].sort()) console.log(`  ${what}${count > 1 ? ` x${count}` : ''}`);
if (complaints.length > 0) {
  console.error('check:ink: FAILED');
  for (const complaint of new Set(complaints)) console.error(`  - ${complaint}`);
  process.exitCode = 1;
}
