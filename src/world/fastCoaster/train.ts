import { BoxGeometry, Group, Mesh, SphereGeometry } from 'three';
import { PALETTE } from '../../core/palette';
import { addOutline, toonMaterial } from '../../art/style/materials';
import {
  FAST_CAR_HALF_WIDTH,
  FAST_CAR_LENGTH,
  FAST_CAR_PITCH,
  FAST_CAR_SIDE,
  FAST_FEET,
  FAST_NOSE,
  FAST_SEAT_X,
  FAST_SEAT_Z,
} from './dimensions';
import { KID_HIP_HEIGHT } from '../../art/models/kid';

/** One car of the train, first or following: a low shell, two seats, and on the first a long nose. */
export function createFastCar(first: boolean): Group {
  const car = new Group();
  const shell = toonMaterial(PALETTE.markerSky);
  const dark = toonMaterial(PALETTE.keebBoingEar);
  const seat = toonMaterial(PALETTE.markerLemon);
  const add = (mesh: Mesh): Mesh => {
    mesh.castShadow = true;
    car.add(mesh);
    return mesh;
  };
  const box = (w: number, h: number, d: number, x: number, y: number, z: number, material = shell): Mesh => {
    const mesh = new Mesh(new BoxGeometry(w, h, d), material);
    mesh.position.set(x, y, z);
    return add(mesh);
  };
  const length = FAST_CAR_LENGTH;
  // Each part set a little in from the last, so no two faces share a plane.
  box(2 * FAST_CAR_HALF_WIDTH - 0.06, 0.14, length - 0.06, 0, 0.13, 0, dark);
  for (const side of [-1, 1]) addOutline(box(0.12, FAST_CAR_SIDE - 0.1, length, side * (FAST_CAR_HALF_WIDTH - 0.06), 0.1 + (FAST_CAR_SIDE - 0.1) / 2, 0));
  box(2 * FAST_CAR_HALF_WIDTH - 0.1, 0.93, 0.14, 0, 0.12 + 0.465, -length / 2 + 0.1);
  for (const side of [-1, 1]) {
    box(0.9, FAST_FEET + KID_HIP_HEIGHT - 0.2, 0.62, side * FAST_SEAT_X, 0.2 + (FAST_FEET + KID_HIP_HEIGHT - 0.2) / 2, FAST_SEAT_Z - 0.1, seat);
  }
  box(0.16, 0.09, FAST_CAR_PITCH - length + 0.4, 0, 0.13, -length / 2 - (FAST_CAR_PITCH - length) / 2, dark);
  if (first) {
    const nose = new Mesh(new SphereGeometry(1, 24, 12, 0, Math.PI), shell);
    nose.scale.set(FAST_CAR_HALF_WIDTH, 0.42, FAST_NOSE + 0.25);
    nose.position.set(0, 0.42, length / 2 - 0.25);
    add(nose);
    addOutline(nose);
  }
  return car;
}
