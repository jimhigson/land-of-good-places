import {
  BufferAttribute,
  Color,
  Matrix4,
  Quaternion,
  Vector3,
  type BufferGeometry,
} from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';

/**
 * A little batcher: primitives placed, coloured and **merged into one
 * geometry**, drawn with one vertex-coloured material. Every level's ground,
 * platforms and scenery are one of these, so a whole level is a couple of draw
 * calls whatever is in it — the 120 fps budget on a phone is spent on the
 * characters, not on the grass.
 */
export class Batch {
  private readonly parts: BufferGeometry[] = [];
  private readonly matrix = new Matrix4();
  private readonly quaternion = new Quaternion();
  private readonly euler = new Vector3();
  private readonly colour = new Color();

  /**
   * Adds `geometry` (consumed: it is transformed in place and disposed after
   * the merge) at a position, a scale and an optional z-rotation, in one colour.
   */
  add(
    geometry: BufferGeometry,
    colour: number,
    x: number,
    y: number,
    z: number,
    sx = 1,
    sy = 1,
    sz = 1,
    rotateZ = 0,
  ): void {
    this.euler.set(0, 0, 1);
    this.quaternion.setFromAxisAngle(this.euler, rotateZ);
    this.matrix.compose(new Vector3(x, y, z), this.quaternion, new Vector3(sx, sy, sz));
    geometry.applyMatrix4(this.matrix);
    if (geometry.getAttribute('uv')) geometry.deleteAttribute('uv');
    const count = geometry.getAttribute('position').count;
    const colours = new Float32Array(count * 3);
    this.colour.setHex(colour);
    for (let i = 0; i < count; i++) {
      colours[i * 3] = this.colour.r;
      colours[i * 3 + 1] = this.colour.g;
      colours[i * 3 + 2] = this.colour.b;
    }
    geometry.setAttribute('color', new BufferAttribute(colours, 3));
    const indexed = geometry.index ? geometry.toNonIndexed() : geometry;
    if (indexed !== geometry) geometry.dispose();
    this.parts.push(indexed);
  }

  get empty(): boolean {
    return this.parts.length === 0;
  }

  /** Merges everything added into one geometry and frees the parts. */
  build(): BufferGeometry | null {
    if (this.parts.length === 0) return null;
    const merged = mergeGeometries(this.parts, false);
    for (const part of this.parts) part.dispose();
    this.parts.length = 0;
    return merged;
  }
}
