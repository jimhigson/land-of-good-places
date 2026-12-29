import { Color, Frustum, InstancedMesh, Matrix4, Sphere, Vector3, type BufferGeometry, type Camera, type Group, type Material } from 'three';
import { NOT_IN_SHADOW_MAP } from '../../../core/detail';

/** One of the shapes a thing is made of, and the colour each of its copies has over its own paint. */
export interface CopiedShape {
  readonly name: string;
  readonly geometry: BufferGeometry;
  readonly material: Material;
  readonly colours?: readonly number[];
}

/**
 * **Several of one thing, each of its shapes drawn once for the lot, and only
 * the ones in the picture**: a copy behind her or off to the side costs nothing.
 */
export class Copies {
  private readonly shapes: readonly { readonly mesh: InstancedMesh; readonly colours: readonly Color[] | null }[];
  private readonly reach: Sphere;

  constructor(into: Group, many: number, shapes: readonly CopiedShape[]) {
    this.reach = new Sphere();
    this.shapes = shapes.map(({ name, geometry, material, colours }) => {
      const mesh = new InstancedMesh(geometry, material, many);
      mesh.name = `castle-show:${name}`;
      mesh.userData[NOT_IN_SHADOW_MAP] = true;
      // Asked a copy at a time, in {@link pose}.
      mesh.frustumCulled = false;
      into.add(mesh);
      geometry.computeBoundingSphere();
      if (this.reach.isEmpty()) this.reach.copy(geometry.boundingSphere!);
      else this.reach.union(geometry.boundingSphere!);
      const own = colours?.map((colour) => new Color(colour)) ?? null;
      own?.forEach((colour, i) => mesh.setColorAt(i, colour));
      return { mesh, colours: own };
    });
  }

  /** Stands the copies at `at`, in the group's own frame, leaving out any not in `seen` (null: all of them). */
  pose(at: readonly Matrix4[], seen: Seen | null): void {
    let drawn = 0;
    for (let i = 0; i < at.length; i += 1) {
      if (seen && !seen.sphere(_sphere.copy(this.reach).applyMatrix4(at[i]!))) continue;
      for (const { mesh, colours } of this.shapes) {
        mesh.setMatrixAt(drawn, at[i]!);
        if (colours) mesh.setColorAt(drawn, colours[i]!);
      }
      drawn += 1;
    }
    for (const { mesh } of this.shapes) {
      mesh.count = drawn;
      mesh.visible = drawn > 0;
      mesh.instanceMatrix.needsUpdate = true;
      if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
    }
  }
}

/** What a camera has in its picture, asked in a root's own frame. */
export class Seen {
  readonly frustum = new Frustum();

  /** `camera`'s picture, for things under a root whose matrix is `root`. */
  by(camera: Camera, root: Matrix4): this {
    _view.copy(camera.matrixWorld).invert();
    this.frustum.setFromProjectionMatrix(_whole.multiplyMatrices(camera.projectionMatrix, _view).multiply(root));
    return this;
  }

  sphere(sphere: Sphere): boolean {
    return this.frustum.intersectsSphere(sphere);
  }
}

const _sphere = new Sphere(new Vector3(), -1);
const _view = new Matrix4();
const _whole = new Matrix4();
