import { InstancedMesh, Matrix4, Mesh, Vector3, type Object3D } from 'three';

/** The lowest and highest visible points of a model, in metres about its origin. */
export interface VisibleBounds {
  /** Distance from the origin to the lowest visible vertex. Negative if below. */
  readonly bottom: number;
  /** Distance from the origin to the highest visible vertex. */
  readonly top: number;
}

/**
 * The vertical extent of everything visible in `root`, measured in its own
 * space — so `top` is the model's real height and `bottom` says whether its
 * origin is where the asset contract promises (ARCHITECTURE.md: 1 unit = 1 m,
 * origin at the feet).
 *
 * Measured rather than tabulated, because a written-down height is a claim and
 * a measured one is a fact. Three separate bugs came from trusting the claim;
 * the worst had every pet scaled from a "natural height" that stopped at the
 * top of the skull, leaving a bunny 2.12 m tall for weeks.
 *
 * Only *visible* meshes count, and only if every ancestor is visible too: the
 * crowd's prototype carries every hairstyle at once, and measuring the hidden
 * ones would report the spikes' height for a child in a bowl cut.
 *
 * **Vertices, not bounding boxes.** The obvious implementation — transform each
 * geometry's `boundingBox` by its world matrix — takes the axis-aligned box of
 * an axis-aligned box, and every rotation in the chain inflates it. On the kid,
 * whose hair sits inside a crown tipped back ten degrees, that reported 2.26 m
 * for a character who is actually 2.11 m: a name label floating a hand's width
 * above her head. Walking the position attribute is exact, and this runs at
 * construction or in a check script, never per frame.
 *
 * `InstancedMesh` is expanded per instance. A pet's ears are one instanced mesh
 * of two mirrored copies, and the copies live in `instanceMatrix`, not in the
 * geometry — walk the geometry alone and a bunny loses its ears, which is the
 * precise shape of the bug this exists to catch.
 *
 * **Posed, not bind-posed.** Each vertex is read through `getVertexPosition`,
 * which applies a mesh's morph targets and, on a `SkinnedMesh`, its bones. The
 * raw position attribute of a skinned mesh is where the Artist bound it, not
 * where it is drawn: read raw, a Keeb-Kerb pet (`keebKerbLow.glb`, #799) would
 * be measured with its ears where the file left them, wherever the ragdoll has
 * swung them since. For a mesh with neither — every mesh the park had before
 * that one — it is the same read as the attribute.
 */
export function visibleBounds(root: Object3D): VisibleBounds {
  let bottom = Number.POSITIVE_INFINITY;
  let top = Number.NEGATIVE_INFINITY;
  visiblePoints(root, (point) => {
    if (point.y < bottom) bottom = point.y;
    if (point.y > top) top = point.y;
  });
  if (top === Number.NEGATIVE_INFINITY) return { bottom: 0, top: 0 };
  return { bottom, top };
}

/**
 * Every visible vertex of `root`, in `frame`'s space — `root`'s own by default.
 *
 * The traversal {@link visibleBounds} is built on, exposed because measuring a
 * model in *another* object's frame is what fit questions are made of: a hat
 * against the skull under it, a brim against the wearer's eye line. Both
 * `check:hat-fit` and `hats.ts`'s own brow measurement had grown their own copy
 * of this loop, and a copied traversal is a copied set of rules about which
 * meshes count.
 *
 * The same rules apply as {@link visibleBounds}: hidden meshes and meshes under
 * a hidden parent are skipped, `InstancedMesh` is expanded per instance, and it
 * is vertices rather than bounding boxes. `point` is reused between calls —
 * copy it if you need to keep one.
 */
export function visiblePoints(
  root: Object3D,
  visit: (point: Vector3) => void,
  frame: Object3D = root,
): void {
  root.updateMatrixWorld(true);
  frame.updateMatrixWorld(true);
  const point = new Vector3();
  const instance = new Matrix4();
  const combined = new Matrix4();
  const toFrame = new Matrix4().copy(frame.matrixWorld).invert();

  root.traverse((object) => {
    if (!(object instanceof Mesh) || !object.visible) return;
    for (let node = object.parent; node; node = node.parent) {
      if (!node.visible) return;
    }
    const position = object.geometry.getAttribute('position');
    if (!position) return;

    const instances = object instanceof InstancedMesh ? object.count : 1;
    for (let n = 0; n < instances; n += 1) {
      if (object instanceof InstancedMesh) {
        object.getMatrixAt(n, instance);
        combined.multiplyMatrices(object.matrixWorld, instance);
      } else {
        combined.copy(object.matrixWorld);
      }
      // Back into the frame's own space, so a model measured while parented to
      // a moving ride reports the same numbers as one measured on the bench.
      combined.premultiply(toFrame);
      for (let i = 0; i < position.count; i += 1) {
        visit(object.getVertexPosition(i, point).applyMatrix4(combined));
      }
    }
  });
}

/**
 * The tallest visible point of a model, in metres above its origin — never
 * negative, so a name label placed from it always sits above the ground.
 *
 * See {@link visibleBounds} for how it is measured and why.
 */
export function visibleTop(root: Object3D): number {
  const { top } = visibleBounds(root);
  return top > 0 ? top : 0;
}

/**
 * **How far a model reaches out from its own vertical axis**, in metres — the
 * largest `hypot(x, z)` over every visible vertex of `root`, in `root`'s own
 * frame. 0 for a model with nothing visible.
 *
 * The radius of the disc a standing thing actually covers on the plan, which
 * is the honest radius for a collider that has to keep a child out of it: the
 * library owl's capsule (#718) and the dragon's nest (#719) are both sized by
 * this, so a head, a wing or the brim of a pair of glasses that sticks out past
 * the body is inside the solid rather than something she can walk her face
 * into.
 *
 * Built on {@link visiblePoints}, so it follows the same rules as
 * {@link visibleBounds}: hidden meshes and meshes under a hidden parent are
 * skipped, `InstancedMesh` is expanded per instance, and it is vertices rather
 * than bounding boxes (a rotated box's corners would overstate the reach).
 * Ink outlines are visible meshes and so count — they are drawn, so they are
 * part of what a child can walk into.
 */
export function visibleReachXZ(root: Object3D): number {
  let reach = 0;
  visiblePoints(root, (point) => {
    const r = Math.hypot(point.x, point.z);
    if (r > reach) reach = r;
  });
  return reach;
}
