import { BufferAttribute, Color, Matrix4, Mesh, type BufferGeometry } from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { modelBytes } from '../../core/modelFile';
import { PALETTE } from '../../core/palette';
import statueLightUrl from '../assets/statueLight.glb?url';
import { readGlbParts } from '../style/glb';
import { addSmoothOutline, solid, toonMaterial } from '../style/materials';

const COLOURS: Readonly<Record<string, number>> = {
  foot: PALETTE.stonePink,
  yoke: PALETTE.markerSky,
  drum: PALETTE.markerSky,
  hood: PALETTE.markerLemon,
  lens: PALETTE.fairyWarm,
};

/**
 * **A small spotlight that stands on the ground**, modelled in Sculta
 * (`art/sculta/statue_light.sculta`, `pnpm run sculpt:statue-light`): `count`
 * of them, each one mesh of one shared shape, its colours on its corners.
 */
export function createStatueLights(count: number): Mesh[] {
  const colour = new Color();
  const painted: BufferGeometry[] = [];
  for (const part of readGlbParts(modelBytes(statueLightUrl)).values()) {
    const paint = COLOURS[part.name];
    if (paint === undefined) throw new Error(`statueLight: no colour for the part '${part.name}'`);
    const whole = part.geometry.index ? part.geometry.toNonIndexed() : part.geometry.clone();
    for (const attribute of Object.keys(whole.attributes)) if (attribute !== 'position' && attribute !== 'normal') whole.deleteAttribute(attribute);
    whole.applyMatrix4(new Matrix4().compose(part.position, part.quaternion, part.scale));
    colour.set(paint);
    const colours = new Float32Array(whole.getAttribute('position').count * 3);
    for (let i = 0; i < colours.length; i += 3) colour.toArray(colours, i);
    whole.setAttribute('color', new BufferAttribute(colours, 3));
    painted.push(whole);
  }
  const geometry = mergeGeometries(painted);
  const material = toonMaterial(0xffffff, { vertexColors: true });
  return Array.from({ length: count }, () => {
    const lamp = solid(new Mesh(geometry, material));
    addSmoothOutline(lamp, 0.014);
    return lamp;
  });
}
