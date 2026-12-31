import { BufferAttribute, Color, Matrix4, Mesh, type BufferGeometry } from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { modelBytes } from '../../core/modelFile';
import { expandQuantizedPart, readGlbParts } from '../style/glb';
import { solid, toonMaterial } from '../style/materials';
import stallUrl from '../assets/penguinStall.glb?url';

/** The Penguin House's stall (`art/sculta/penguin_stall.sculta`): one mesh, and its pots of paint one more. */
const COLOURS = { stall_snow: 0xf4f9ff, stall_ice: 0x9fdcf5, awning_blue: 0x4f7fd0, awning_white: 0xfffdf7 } as const;
const PAINTS = [0x3d4a78, 0xfffdf7, 0xffa75c] as const;

let parts: ReturnType<typeof readGlbParts> | null = null;
function shape(name: keyof typeof COLOURS | 'pot', colour: number, x = 0, z = 0): BufferGeometry {
  parts ??= readGlbParts(modelBytes(stallUrl));
  const part = parts.get(name);
  if (!part) throw new Error(`the penguin stall: the model has no part named '${name}'. Re-run pnpm run sculpt:penguin-stall.`);
  const { geometry, position } = expandQuantizedPart(part);
  const flat = geometry.toNonIndexed().applyMatrix4(new Matrix4().makeTranslation(position.x + x, position.y, position.z + z));
  const paint = new Color(colour).toArray();
  flat.setAttribute('color', new BufferAttribute(new Float32Array(Array.from({ length: flat.getAttribute('position').count }, () => paint).flat()), 3));
  return flat;
}
const joined = (name: string, pieces: BufferGeometry[]): Mesh => {
  const whole = mergeGeometries(pieces);
  if (!whole) throw new Error(`the penguin stall: ${name} would not merge`);
  const mesh = solid(new Mesh(whole, toonMaterial(0xffffff, { vertexColors: true })));
  mesh.name = name;
  return mesh;
};

export function createPenguinStall(): Mesh {
  return joined('penguin-stall', (Object.keys(COLOURS) as (keyof typeof COLOURS)[]).map((name) => shape(name, COLOURS[name])));
}

/** Three pots, at `at`, their bottoms on the ground. */
export function createPaintPots(at: readonly { readonly x: number; readonly z: number }[]): Mesh {
  return joined('penguin-stall-paints', at.map(({ x, z }, i) => shape('pot', PAINTS[i % PAINTS.length]!, x, z)));
}
