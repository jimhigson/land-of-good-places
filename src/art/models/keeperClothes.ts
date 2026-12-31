import { Color, Group, Matrix4, Mesh, type BufferGeometry } from 'three';
import { modelBytes } from '../../core/modelFile';
import { readGlbParts } from '../style/glb';
import { toonMaterial } from '../style/materials';
import type { KeeperCoat } from './keeper';
import clothesUrl from '../assets/keeperClothes.glb?url';

/**
 * **A warm coat** (`art/sculta/keeper_clothes.sculta`), for the Penguin House's
 * two keepers. Their hat is the penguin suit's hood (`penguinSuit.ts`).
 */
type Part = 'coat' | 'coat_fur' | 'sleeve' | 'sleeve_fur';
let parts: ReturnType<typeof readGlbParts> | null = null;
function shape(name: Part): BufferGeometry {
  parts ??= readGlbParts(modelBytes(clothesUrl));
  const part = parts.get(name);
  if (!part) throw new Error(`keeper clothes: the model has no part named '${name}'. Re-run pnpm run sculpt:penguin-house.`);
  return part.geometry.clone().applyMatrix4(new Matrix4().compose(part.position, part.quaternion, part.scale));
}

/** A thick coat of this colour, with cream fur. */
export function warmCoat(colour: number): KeeperCoat {
  const pair = (cloth: Part, fur: Part): Group => {
    const both = new Group();
    both.add(new Mesh(shape(cloth), toonMaterial(colour)), new Mesh(shape(fur), toonMaterial(0xfff3df)));
    return both;
  };
  return { key: new Color(colour).getHexString(), body: () => pair('coat', 'coat_fur'), sleeve: () => pair('sleeve', 'sleeve_fur') };
}
