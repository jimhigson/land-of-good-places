import { BufferAttribute, Color, Matrix4, type BufferGeometry } from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import castleShowUrl from '../../../art/assets/castleShow.glb?later&url';
import { expandQuantizedPart, readGlbParts } from '../../../art/style/glb';
import { farLevels } from '../../../core/detail';
import { modelPart } from '../../../core/modelFile';
import { SHOW_COLOURS, type ShowColour } from './colours';

/** The kit's bytes, fetched with the game by `main.ts`'s `loadGame()`. */
export const CASTLE_SHOW_GLB = modelPart('the displays in the castle', castleShowUrl);

type Things = ReadonlyMap<string, readonly { readonly colour: ShowColour; readonly geometry: BufferGeometry }[]>;
let things: Things | null = null;

function kit(): Things {
  if (things) return things;
  const glb = CASTLE_SHOW_GLB.loaded;
  if (!glb) throw new Error(`castleShow: ${CASTLE_SHOW_GLB.name} have not loaded (main.ts's loadGame(), or scripts/lib/eagerInteriors.mts)`);
  const found = new Map<string, { colour: ShowColour; geometry: BufferGeometry }[]>();
  for (const [name, packed] of readGlbParts(glb.bytes())) {
    const part = expandQuantizedPart(packed);
    const [thing, word] = name.split('_') as [string, ShowColour];
    if (SHOW_COLOURS[word] === undefined) throw new Error(`castleShow.glb: '${name}' names no colour in castleShow/colours.ts`);
    found.set(thing, [...(found.get(thing) ?? []), { colour: word, geometry: part.geometry.applyMatrix4(new Matrix4().compose(part.position, part.quaternion, part.scale)) }]);
  }
  return (things = found);
}

/** Gives every corner of `geometry` one colour. Returns it. */
export function painted(geometry: BufferGeometry, value: number): BufferGeometry {
  const colour = new Color(value);
  const count = geometry.getAttribute('position').count;
  const colours = new Float32Array(count * 3);
  for (let i = 0; i < count; i += 1) colour.toArray(colours, i * 3);
  geometry.setAttribute('color', new BufferAttribute(colours, 3));
  return geometry;
}

/** One of the kit's things as one new shape, its colours in its corners: feet at the origin, facing +Z. */
export function showThing(name: string, cloth: number = SHOW_COLOURS.cloth): BufferGeometry {
  return showPart(name, () => true, cloth);
}

/** {@link showThing}, for whoever cuts it about: just as sculpted, with no cheaper shapes for far off. */
export function wholeThing(name: string): BufferGeometry {
  return joined(name, () => true, SHOW_COLOURS.cloth);
}

/** {@link showThing}, of only the parts painted in the colours `takes` says yes to. */
export function showPart(name: string, takes: (colour: ShowColour) => boolean, cloth: number = SHOW_COLOURS.cloth): BufferGeometry {
  return farLevels(joined(name, takes, cloth));
}

function joined(name: string, takes: (colour: ShowColour) => boolean, cloth: number): BufferGeometry {
  const parts = kit().get(name)?.filter(({ colour }) => takes(colour));
  if (!parts?.length) throw new Error(`castleShow.glb has no such part of '${name}': run \`pnpm run sculpt:castle-show\``);
  const whole = mergeGeometries(parts.map(({ colour, geometry }) => painted(geometry.clone(), colour === 'cloth' ? cloth : SHOW_COLOURS[colour])));
  if (!whole) throw new Error(`castleShow.glb: the parts of '${name}' do not join`);
  return whole;
}
