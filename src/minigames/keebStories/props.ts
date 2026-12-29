import { BufferAttribute, Color, Group, Matrix4, Mesh, type BufferGeometry } from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { modelBytes } from '../../core/modelFile';
import keebDinnerUrl from '../../art/assets/keebDinner.glb?url';
import keebStoriesUrl from '../../art/assets/keebStories.glb?url';
import { readGlbParts } from '../../art/style/glb';
import { toonMaterial } from '../../art/style/materials';
import { colourOfKey, HOUSE_COLOURS, HOUSE_GLOWS, MIXED, type HouseColour } from './colours';

/**
 * What stands in Keeb-Kerb's room and what his stories are told with, from
 * `art/sculta/keeb_dinner.sculta` and `keeb_stories.sculta`. A thing is all its parts joined into one mesh,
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
  const painted = new Set<BufferGeometry>();
  const moves: [BufferGeometry, Matrix4][] = [];
  const colour = new Color();
  for (const [name, part] of [...readGlbParts(modelBytes(keebDinnerUrl)), ...readGlbParts(modelBytes(keebStoriesUrl))]) {
    const [thing, word] = name.split('_') as [string, HouseColour | typeof MIXED];
    const keys = word === MIXED ? part.geometry.getAttribute('color') : null;
    if (word === MIXED ? !keys : HOUSE_COLOURS[word] === undefined) throw new Error(`keebDinner.glb, keebStories.glb: '${name}' names no colour in keebStories/colours.ts`);
    // Sculta keeps two of one shape once, and moves the second to its place:
    // each has corners and colours of its own here.
    const geometry = painted.has(part.geometry) ? part.geometry.clone() : part.geometry;
    painted.add(part.geometry);
    moves.push([geometry, new Matrix4().compose(part.position, part.quaternion, part.scale)]);
    const count = geometry.getAttribute('position').count;
    const colours = new Float32Array(count * 3);
    for (let i = 0; i < count; i += 1) {
      const own = keys ? colourOfKey(colour.setRGB(keys.getX(i), 0, 0).convertLinearToSRGB().r) : (word as HouseColour);
      if (!own) throw new Error(`keebDinner.glb, keebStories.glb: '${name}' has a corner of no colour in keebStories/colours.ts`);
      colour.setHex(HOUSE_COLOURS[own]).toArray(colours, i * 3);
    }
    geometry.setAttribute('color', new BufferAttribute(colours, 3));
    const into = word !== MIXED && HOUSE_GLOWS.has(word) ? glowing : plain;
    into.set(thing, [...(into.get(thing) ?? []), geometry]);
  }
  // After every copy is taken, so that none is moved twice.
  for (const [geometry, move] of moves) geometry.applyMatrix4(move);
  const joined = (name: string, geometries: BufferGeometry[] | undefined): BufferGeometry | null => {
    if (!geometries) return null;
    const merged = mergeGeometries(geometries);
    if (!merged) throw new Error(`keebDinner.glb, keebStories.glb: the parts of '${name}' do not join`);
    return merged;
  };
  return new Map([...new Set([...plain.keys(), ...glowing.keys()])].map((name) => [name, { plain: joined(name, plain.get(name)), glowing: joined(name, glowing.get(name)) }]));
})();

export interface HouseProps {
  /** One of the things, new. Its shape and paint are shared: only {@link dispose} lets go of them. */
  make(name: string): Group;
  dispose(): void;
}

export function createHouseProps(): HouseProps {
  const paint = toonMaterial(0xffffff, { vertexColors: true });
  const light = toonMaterial(0xffffff, { vertexColors: true, glow: 0.85 });
  return {
    make(name) {
      const thing = things.get(name);
      if (!thing) throw new Error(`neither keebDinner.glb nor keebStories.glb has a '${name}'`);
      const group = new Group();
      group.name = `keebHouse:${name}`;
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
