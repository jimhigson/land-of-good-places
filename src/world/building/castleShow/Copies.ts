import { Color, Frustum, InstancedMesh, Matrix4, Sphere, Vector3, type BufferGeometry, type Camera, type Group, type Material } from 'three';
import { NOT_IN_SHADOW_MAP } from '../../../core/detail';

/** How far any part of a copy gets from where it is to begin with, metres: a turn on the spot, or an arm's wave. */
const STRAYS = 1.5;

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

  /** `at`: where they stand to begin with, and never stray more than {@link STRAYS} from. */
  constructor(into: Group, at: readonly Matrix4[], shapes: readonly CopiedShape[]) {
    this.reach = new Sphere();
    this.shapes = shapes.map(({ name, geometry, material, colours }) => {
      const mesh = new InstancedMesh(geometry, material, at.length);
      mesh.name = `castle-show:${name}`;
      mesh.userData[NOT_IN_SHADOW_MAP] = true;
      into.add(mesh);
      geometry.computeBoundingSphere();
      if (this.reach.isEmpty()) this.reach.copy(geometry.boundingSphere!);
      else this.reach.union(geometry.boundingSphere!);
      const own = colours?.map((colour) => new Color(colour)) ?? null;
      own?.forEach((colour, i) => mesh.setColorAt(i, colour));
      return { mesh, colours: own };
    });
    this.pose(at, null);
    // One ball round all of them wherever they turn or wave, for three's own
    // culling: which of them are in the picture is asked in {@link pose}.
    for (const { mesh } of this.shapes) {
      mesh.computeBoundingSphere();
      mesh.boundingSphere!.radius += STRAYS;
    }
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
