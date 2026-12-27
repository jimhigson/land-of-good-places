import { BufferAttribute, Color, Group, Mesh, type BufferGeometry } from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { modelBytes } from '../../core/modelFile';
import keebDinnerUrl from '../../art/assets/keebDinner.glb?url';
import { readGlbParts } from '../../art/style/glb';
import { toonMaterial } from '../../art/style/materials';
import { DINNER_COLOURS, DINNER_GLOWS, type DinnerColour } from './colours';

/**
 * What stands in Keeb-Kerb's room and what there is to eat, from
 * `art/sculta/keeb_dinner.sculta`. A thing is all its parts joined into one mesh,
 * its colours in its corners (and a second mesh for what glows), so a dish is
 * one draw.
 */

interface Thing {
  readonly plain: BufferGeometry | null;
  readonly glowing: BufferGeometry | null;
}

const things: ReadonlyMap<string, Thing> = (() => {
  const plain = new Map<string, BufferGeometry[]>();
  const glowing = new Map<string, BufferGeometry[]>();
  for (const [name, part] of readGlbParts(modelBytes(keebDinnerUrl))) {
    const [thing, word] = name.split('_') as [string, DinnerColour];
    const value = DINNER_COLOURS[word];
    if (value === undefined) throw new Error(`keebDinner.glb: '${name}' names no colour in keebDinner/colours.ts`);
    const colour = new Color(value);
    const geometry = part.geometry.index ? part.geometry : part.geometry.clone();
    const count = geometry.getAttribute('position').count;
    const colours = new Float32Array(count * 3);
    for (let i = 0; i < count; i += 1) colour.toArray(colours, i * 3);
    geometry.setAttribute('color', new BufferAttribute(colours, 3));
    const into = DINNER_GLOWS.has(word) ? glowing : plain;
    into.set(thing, [...(into.get(thing) ?? []), geometry]);
  }
  const joined = (name: string, geometries: BufferGeometry[] | undefined): BufferGeometry | null => {
    if (!geometries) return null;
    const merged = mergeGeometries(geometries);
    if (!merged) throw new Error(`keebDinner.glb: the parts of '${name}' do not join`);
    return merged;
  };
  return new Map([...new Set([...plain.keys(), ...glowing.keys()])].map((name) => [name, { plain: joined(name, plain.get(name)), glowing: joined(name, glowing.get(name)) }]));
})();

export interface DinnerProps {
  /** One of the things, new. Its shape and paint are shared: only {@link dispose} lets go of them. */
  make(name: string): Group;
  dispose(): void;
}

export function createDinnerProps(): DinnerProps {
  const paint = toonMaterial(0xffffff, { vertexColors: true });
  const light = toonMaterial(0xffffff, { vertexColors: true, glow: 0.85 });
  return {
    make(name) {
      const thing = things.get(name);
      if (!thing) throw new Error(`keebDinner.glb has no '${name}'`);
      const group = new Group();
      group.name = `keebDinner:${name}`;
      if (thing.plain) group.add(new Mesh(thing.plain, paint));
      if (thing.glowing) group.add(new Mesh(thing.glowing, light));
      return group;
    },
    dispose() {
      // The shapes are kept for her next visit; three lets go of what it drew them with.
      for (const { plain, glowing } of things.values()) for (const one of [plain, glowing]) one?.dispose();
      paint.dispose();
      light.dispose();
    },
  };
}
