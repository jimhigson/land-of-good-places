import { Shape, ShapeGeometry, Vector2, type BufferGeometry } from 'three';
import { TessellateModifier } from 'three/examples/jsm/modifiers/TessellateModifier.js';
import { POOL_EDGE } from './pool';

/** The longest edge in it, metres: short enough that it bends with the park and does not cut under the curve. */
const EDGE = 5;

/** The whole of the pool at height `y`: its water, and its floor. */
export function poolSurface(y: number): BufferGeometry {
  const flat = new ShapeGeometry(new Shape(POOL_EDGE.map(([x, z]) => new Vector2(x, -z))));
  const surface = new TessellateModifier(EDGE, 10).modify(flat);
  flat.dispose();
  // flat-ok: the ride is drawn flat in its own design frame, which RidePlace.curve lays on the sphere
  return surface.rotateX(-Math.PI / 2).translate(0, y, 0);
}
