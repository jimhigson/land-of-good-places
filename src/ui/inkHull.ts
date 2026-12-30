import {
  BufferAttribute,
  BufferGeometry,
  Color,
  DoubleSide,
  InstancedMesh,
  Mesh,
  ShaderMaterial,
  SkinnedMesh,
  Vector3,
  type Material,
  type Object3D,
} from 'three';
import { isOutlineMesh, markShared } from '../art/style/materials';
import { PALETTE } from '../core/palette';
import { notToon } from '../art/style/notToon';

/**
 * **The icons' ink line round a live model** — the Cute-o-dex's things, which
 * turn and hop in their spaces, so they cannot be outlined as pictures are
 * (`inkOutline.ts`, whose line this is in 3D).
 *
 * Every solid part gets a copy pushed outwards by the line and drawn in ink
 * **before** the thing, without marking its depth. So the whole thing is painted
 * on top of it, and what is left is one line round the silhouette, with none
 * across the inside. The push is made in the shader, where the size on screen
 * is known: the line is the same however big the model was built.
 */

/** Before the thing itself, and after nothing: what is behind it is drawn first ({@link BEHIND_HULLS}). */
const HULL_ORDER = -2;
/** The render order of anything a hull is seen against. */
export const BEHIND_HULLS = -3;

/** The hulls' one material for a view. {@link setHullLine} sizes its line. */
export function inkHullMaterial(): ShaderMaterial {
  return markShared(
    notToon('ink', new ShaderMaterial({
      uniforms: { ink: { value: new Color(PALETTE.ink) }, line: { value: 0 } },
      vertexShader: /* glsl */ `
        uniform float line;
        #include <common>
        #include <morphtarget_pars_vertex>
        #include <skinning_pars_vertex>
        void main() {
          #include <beginnormal_vertex>
          #include <morphnormal_vertex>
          #include <skinbase_vertex>
          #include <skinnormal_vertex>
          #include <defaultnormal_vertex>
          #include <begin_vertex>
          #include <morphtarget_vertex>
          #include <skinning_vertex>
          #include <project_vertex>
          // Across the view only: an edge's own direction may lean towards the eye, and the line would be thin there.
          // Its length says how much further than the line a corner goes.
          float away = length(objectNormal) / max(length(transformedNormal.xy), 1e-6);
          mvPosition.xy += transformedNormal.xy * away * line * -mvPosition.z / projectionMatrix[1][1];
          gl_Position = projectionMatrix * mvPosition;
        }`,
      fragmentShader: /* glsl */ `
        uniform vec3 ink;
        void main() {
          gl_FragColor = vec4(ink, 1.0);
          #include <colorspace_fragment>
        }`,
      side: DoubleSide,
      depthWrite: false,
      toneMapped: false,
    })),
  );
}

/** Makes the line `thick` in a view `viewHeight` high, in any one unit. */
export function setHullLine(material: ShaderMaterial, thick: number, viewHeight: number): void {
  material.uniforms.line!.value = (2 * thick) / viewHeight;
}

/** Gives `root` the ink line in place of its own edges. Returns what frees it. */
export function wearInkHull(root: Object3D, material: ShaderMaterial): () => void {
  const solid: Mesh[] = [];
  root.traverse((object) => {
    const mesh = object as Mesh;
    if (!mesh.isMesh) return;
    if (isOutlineMesh(mesh)) mesh.visible = false;
    // Glass, shines and painted-on faces are not the shape of the thing.
    else if (![mesh.material].flat().some((each: Material) => each.transparent)) solid.push(mesh);
  });
  const made: (() => void)[] = [];
  for (const mesh of solid) {
    const geometry = hullGeometry(mesh.geometry);
    if (!geometry) continue;
    const hull = hullMesh(mesh, geometry, material);
    hull.renderOrder = HULL_ORDER;
    hull.raycast = () => undefined;
    mesh.add(hull);
    made.push(() => {
      hull.removeFromParent();
      geometry.dispose();
    });
  }
  return () => made.forEach((free) => free());
}

function hullMesh(mesh: Mesh, geometry: BufferGeometry, material: ShaderMaterial): Mesh {
  if (mesh instanceof SkinnedMesh) {
    const hull = new SkinnedMesh(geometry, material);
    hull.bind(mesh.skeleton, mesh.bindMatrix);
    if (mesh.morphTargetInfluences) hull.morphTargetInfluences = mesh.morphTargetInfluences;
    hull.frustumCulled = mesh.frustumCulled;
    return hull;
  }
  if (mesh instanceof InstancedMesh) {
    const hull = new InstancedMesh(geometry, material, 0);
    hull.instanceMatrix = mesh.instanceMatrix;
    hull.count = mesh.count;
    return hull;
  }
  const hull = new Mesh(geometry, material);
  if (mesh.morphTargetInfluences) hull.morphTargetInfluences = mesh.morphTargetInfluences;
  return hull;
}

/** How much further than its sides a sharp corner may be pushed: past this it would be a spike. */
const LONGEST_CORNER = 2;

/**
 * How far out a point goes for the sides that meet there to clear by one line:
 * one, on a curve or along an edge, which the shader pushes square on; more at
 * a corner, where three sides or more meet. `least` is how nearly the furthest
 * of them agrees with their middle direction.
 */
function cornerReach(sides: readonly Vector3[], least: number): number {
  if (least > 0.95) return 1;
  const axis = new Vector3();
  const one = new Vector3();
  for (const side of sides) {
    one.crossVectors(side, sides[0]!);
    if (one.lengthSq() > axis.lengthSq()) axis.copy(one);
  }
  if (axis.lengthSq() < 1e-3) return 1;
  axis.normalize();
  let third = 0;
  for (const side of sides) third = Math.max(third, Math.abs(side.dot(axis)));
  // Seen square on, one of a box corner's three sides faces the eye: only the other two need clearing.
  const reach = Math.min(LONGEST_CORNER, Math.max(1, 1 / Math.max(least, 1e-3) / Math.sqrt(1.5)));
  return 1 + (reach - 1) * Math.min(1, third);
}

/**
 * `source`'s shape, with one direction for each point rather than one a side:
 * pushed along its own normals, a shape with hard edges comes apart at them.
 */
function hullGeometry(source: BufferGeometry): BufferGeometry | null {
  const position = source.getAttribute('position');
  const normal = source.getAttribute('normal');
  if (!position || !normal) return null;
  // Every vertex's point, and every side that meets at each point.
  const ids = new Map<string, number>();
  const pointOf = new Uint32Array(position.count);
  const sides: Vector3[][] = [];
  for (let i = 0; i < position.count; i += 1) {
    const key = `${Math.round(position.getX(i) * 1e4)},${Math.round(position.getY(i) * 1e4)},${Math.round(position.getZ(i) * 1e4)}`;
    let id = ids.get(key);
    if (id === undefined) {
      id = sides.length;
      ids.set(key, id);
      sides.push([]);
    }
    pointOf[i] = id;
    sides[id]!.push(new Vector3().fromBufferAttribute(normal, i).normalize());
  }
  addRims(source, pointOf, sides);

  const reached = sides.map((all) => {
    // Each way a side faces once: a side cut into two triangles here would pull the corner its own way.
    const at = all.filter((side, i) => !all.slice(0, i).some((other) => other.dot(side) > 0.9999));
    const sum = new Vector3();
    for (const side of at) sum.add(side);
    if (sum.lengthSq() < 1e-6) sum.copy(at[0]!);
    sum.normalize();
    // The two faces of a thin thing, a petal or a leaf, are never both beside its line: only its rim is.
    const rim = at.filter((side) => !at.some((other) => other.dot(side) < -0.7));
    const clear = rim.length > 0 ? rim : at;
    let least = 1;
    for (const side of clear) least = Math.min(least, side.dot(sum));
    return sum.multiplyScalar(cornerReach(clear, least));
  });
  const directions = new Float32Array(position.count * 3);
  for (let i = 0; i < position.count; i += 1) reached[pointOf[i]!]!.toArray(directions, i * 3);

  const hull = new BufferGeometry();
  hull.setIndex(source.index);
  hull.setAttribute('position', position);
  hull.setAttribute('normal', new BufferAttribute(directions, 3));
  for (const name of ['skinIndex', 'skinWeight']) {
    const attribute = source.getAttribute(name);
    if (attribute) hull.setAttribute(name, attribute);
  }
  hull.morphAttributes = source.morphAttributes;
  hull.morphTargetsRelative = source.morphTargetsRelative;
  hull.setDrawRange(source.drawRange.start, source.drawRange.count);
  return hull;
}

/**
 * Where a surface just stops — the bottom of a hat, which has no underside —
 * its rim faces outwards too, or there would be no line along it.
 */
function addRims(source: BufferGeometry, pointOf: Uint32Array, sides: Vector3[][]): void {
  const position = source.getAttribute('position');
  const index = source.index;
  const count = index ? index.count : position.count;
  const corner = (i: number): number => (index ? index.getX(i) : i);
  /** Each edge met once so far, by its two points: its corners and the triangle's third. */
  const lone = new Map<number, readonly [number, number, number] | null>();
  for (let t = 0; t + 2 < count; t += 3) {
    const triangle = [corner(t), corner(t + 1), corner(t + 2)] as const;
    for (let k = 0; k < 3; k += 1) {
      const [a, b, c] = [triangle[k]!, triangle[(k + 1) % 3]!, triangle[(k + 2) % 3]!];
      const [p, q] = [pointOf[a]!, pointOf[b]!];
      if (p === q) continue;
      const key = Math.min(p, q) * sides.length + Math.max(p, q);
      lone.set(key, lone.has(key) ? null : [a, b, c]);
    }
  }
  const [a, b, c] = [new Vector3(), new Vector3(), new Vector3()];
  for (const edge of lone.values()) {
    if (!edge) continue;
    a.fromBufferAttribute(position, edge[0]);
    b.fromBufferAttribute(position, edge[1]).sub(a);
    c.fromBufferAttribute(position, edge[2]).sub(a);
    // Away from the third corner, square to the edge.
    const out = c.addScaledVector(b, -c.dot(b) / Math.max(b.lengthSq(), 1e-12)).negate();
    if (out.lengthSq() < 1e-12) continue;
    out.normalize();
    for (const end of [edge[0], edge[1]]) sides[pointOf[end]!]!.push(out.clone());
  }
}
