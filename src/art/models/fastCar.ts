import { modelBytes } from '../../core/modelFile';
import { BufferAttribute, Color, Matrix4, Mesh, type BufferGeometry } from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { PALETTE } from '../../core/palette';
import { FAST_CARS, type FastCarPart } from '../../world/fastCoaster/dimensions';
import fastCarUrl from '../assets/fastCar.glb?url';
import { readGlbParts } from '../style/glb';
import { addSmoothOutline, inkTint, solid, toonMaterial } from '../style/materials';

/**
 * **The fast rollercoaster's streamlined train**, modelled in Sculta
 * (`art/sculta/fast_car.sculta`, built and measured by
 * `scripts/build-fast-car.mts`).
 *
 * A car is **one mesh**, its parts' colours painted on the corners: four cars
 * of five parts each would be twenty draws for something this small.
 */
const COLOURS: Readonly<Record<FastCarPart, number>> = {
  shell: PALETTE.markerSky,
  flash: PALETTE.markerLemon,
  seats: PALETTE.markerPink,
  bar: PALETTE.markerLemon,
  under: PALETTE.ink,
  nose: PALETTE.markerSky,
  nose_trim: PALETTE.markerLemon,
  screen: PALETTE.markerPink,
  tail: PALETTE.markerSky,
  fins: PALETTE.markerLemon,
};
const EVERY_CAR: readonly FastCarPart[] = ['shell', 'flash', 'seats', 'bar', 'under'];
const FIRST_CAR: readonly FastCarPart[] = ['nose', 'nose_trim', 'screen'];
const LAST_CAR: readonly FastCarPart[] = ['tail', 'fins'];

/** The train's cars, front to back: each its middle over the track at rail height, +z forward. */
export function createFastTrain(): Mesh[] {
  const parts = readGlbParts(modelBytes(fastCarUrl));
  const colour = new Color();
  const painted = (name: FastCarPart): BufferGeometry => {
    const part = parts.get(name);
    if (!part) throw new Error(`fastCar: the asset has no part named '${name}'. Re-run scripts/build-fast-car.mts.`);
    const whole = part.geometry.index ? part.geometry.toNonIndexed() : part.geometry.clone();
    for (const attribute of Object.keys(whole.attributes)) {
      if (attribute !== 'position' && attribute !== 'normal') whole.deleteAttribute(attribute);
    }
    whole.applyMatrix4(new Matrix4().compose(part.position, part.quaternion, part.scale));
    colour.set(COLOURS[name]);
    const paint = new Float32Array(whole.getAttribute('position').count * 3);
    for (let i = 0; i < paint.length; i += 3) colour.toArray(paint, i);
    whole.setAttribute('color', new BufferAttribute(paint, 3));
    return whole;
  };
  const material = toonMaterial(0xffffff);
  material.vertexColors = true;
  return Array.from({ length: FAST_CARS }, (_, i) => {
    const names = [...EVERY_CAR, ...(i === 0 ? FIRST_CAR : []), ...(i === FAST_CARS - 1 ? LAST_CAR : [])];
    const car = solid(new Mesh(mergeGeometries(names.map(painted)), material));
    addSmoothOutline(car, 0.018, inkTint(PALETTE.markerSky));
    return car;
  });
}
