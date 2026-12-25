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
    new ShaderMaterial({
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
          // The normal's length says how far a corner must go for its sides to clear by the line.
          float away = length(objectNormal) / max(length(transformedNormal), 1e-6);
          mvPosition.xyz += transformedNormal * away * line * -mvPosition.z / projectionMatrix[1][1];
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
    }),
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

/** How much further than its sides a sharp corner may be pushed. */
const LONGEST_CORNER = 2;

/**
 * `source`'s shape, with one direction for each point rather than one a side:
 * pushed along its own normals, a shape with hard edges comes apart at them.
 */
function hullGeometry(source: BufferGeometry): BufferGeometry | null {
  const position = source.getAttribute('position');
  const normal = source.getAttribute('normal');
  if (!position || !normal) return null;
  const points = new Map<string, number[]>();
  for (let i = 0; i < position.count; i += 1) {
    const key = `${Math.round(position.getX(i) * 1e4)},${Math.round(position.getY(i) * 1e4)},${Math.round(position.getZ(i) * 1e4)}`;
    const at = points.get(key);
    if (at) at.push(i);
    else points.set(key, [i]);
  }
  const directions = new Float32Array(position.count * 3);
  const sum = new Vector3();
  const one = new Vector3();
  for (const at of points.values()) {
    sum.set(0, 0, 0);
    for (const i of at) sum.add(one.fromBufferAttribute(normal, i));
    if (sum.lengthSq() < 1e-6) sum.fromBufferAttribute(normal, at[0]!);
    sum.normalize();
    let least = 1;
    for (const i of at) least = Math.min(least, one.fromBufferAttribute(normal, i).normalize().dot(sum));
    sum.multiplyScalar(Math.min(LONGEST_CORNER, 1 / Math.max(least, 1e-3)));
    for (const i of at) sum.toArray(directions, i * 3);
  }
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
