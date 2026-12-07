/**
 * **The railway bridges as the game draws them, to OBJ** — for
 * `art/blend/bridge_shell_check.py`, an instrument independent of
 * `check:bridge-shell`'s own: Blender's mesh, not this repo's edge census.
 * On seed 5 it reads the bent bridge as 1 piece, 0 open edges; on main
 * 676cba47's bridge (the swept shell, coping strip and stone kit) it read 4
 * meshes, 148 pieces, 453 open edges and 171 edges shared by more than two
 * faces — its control.
 *
 *   LGP_SEED=5 node --no-warnings --import ./scripts/ts-extension-resolver-register.mjs \
 *     scripts/export-bridge-obj.mts <out-dir>
 *
 * Per bridge `i`, two files, in game world coordinates (`y` up — import into
 * Blender with forward `-Z`, up `Y` to land in the frame
 * `bridge_shell_build.py` builds in):
 *
 * - `bridge-<i>.obj` — every visible, drawn mesh of that bridge's group (the
 *   invisible `deck` marker carries no faces and is skipped), one OBJ object per
 *   mesh, its material groups as OBJ groups, with its UVs;
 * - `context-<i>.obj` — everything else the park draws within
 *   {@link CONTEXT_REACH} of the bridge (terrain, paving, rails, fence, trees),
 *   clipped by triangle, one OBJ object per mesh named `<name>#<hex colour>`, so
 *   a render shows the bridge standing in its own ground rather than floating
 *   with its foundations on show.
 *
 * Adapted from the last bridge engineer's scratch `diag-tmp-export-arch.mts`.
 */
import './headless-canvas.mjs';
import { mkdirSync, writeFileSync } from 'node:fs';
import {
  Box3,
  Matrix4,
  Vector3,
  type BufferGeometry,
  type InstancedMesh,
  type Material,
  type Mesh,
  type Object3D,
} from 'three';

const OUT = process.argv[2];
if (!OUT) throw new Error('usage: export-bridge-obj.mts <out-dir>');
const { buildHeadlessPark } = await import('./park-harness.mts');

/** How far past the bridge's own plan bounds the context reaches, metres. */
const CONTEXT_REACH = 14;

const park = buildHeadlessPark();
park.scene.updateMatrixWorld(true);
const bridges = (park.world.train as unknown as { group: Object3D }).group.getObjectByName('railway-bridges');
if (!bridges) throw new Error('export-bridge-obj: no railway-bridges group');
mkdirSync(OUT, { recursive: true });

function shown(object: Object3D): boolean {
  for (let o: Object3D | null = object; o; o = o.parent) if (!o.visible) return false;
  return true;
}
function colourOf(material: Material | Material[] | undefined): string {
  const m = (Array.isArray(material) ? material[0] : material) as { color?: { getHexString(): string } } | undefined;
  return m?.color ? m.color.getHexString() : 'cccccc';
}
function isUnder(object: Object3D, ancestor: Object3D): boolean {
  for (let o: Object3D | null = object; o; o = o.parent) if (o === ancestor) return true;
  return false;
}

bridges.children.forEach((bridge, i) => {
  // --- the bridge, as drawn ----------------------------------------------------
  const lines: string[] = [`# ${bridge.name}: today's bridge, every drawn mesh, game world coordinates`];
  let base = 1;
  let uvBase = 1;
  const bounds = new Box3();
  bridge.traverse((object) => {
    const mesh = object as Mesh;
    if (!mesh.isMesh || !mesh.visible) return;
    const geometry = mesh.geometry as BufferGeometry;
    const position = geometry.getAttribute('position');
    const uv = geometry.getAttribute('uv');
    const index = geometry.getIndex();
    const count = index ? index.count : position.count;
    if (count === 0) return;
    const flip = mesh.matrixWorld.determinant() < 0;
    lines.push(`o ${mesh.name || 'unnamed'}`);
    const p = new Vector3();
    for (let v = 0; v < position.count; v += 1) {
      p.fromBufferAttribute(position, v).applyMatrix4(mesh.matrixWorld);
      bounds.expandByPoint(p);
      lines.push(`v ${p.x.toFixed(6)} ${p.y.toFixed(6)} ${p.z.toFixed(6)}`);
    }
    if (uv) for (let v = 0; v < uv.count; v += 1) lines.push(`vt ${uv.getX(v).toFixed(6)} ${uv.getY(v).toFixed(6)}`);
    const groups = geometry.groups.length > 0 ? geometry.groups : [{ start: 0, count, materialIndex: 0 }];
    for (const group of groups) {
      lines.push(`g ${mesh.name}-${group.materialIndex ?? 0}`);
      for (let t = group.start; t + 2 < group.start + group.count; t += 3) {
        const ids = [0, 1, 2].map((k) => (index ? index.getX(t + k) : t + k));
        const order = flip ? [ids[0]!, ids[2]!, ids[1]!] : ids;
        lines.push(`f ${order.map((id) => (uv ? `${id + base}/${id + uvBase}` : `${id + base}`)).join(' ')}`);
      }
    }
    base += position.count;
    if (uv) uvBase += uv.count;
  });
  writeFileSync(`${OUT}/bridge-${i}.obj`, `${lines.join('\n')}\n`);

  // --- everything round it -----------------------------------------------------
  const reach = bounds.clone().expandByVector(new Vector3(CONTEXT_REACH, 0, CONTEXT_REACH));
  const inReach = (p: Vector3): boolean => p.x >= reach.min.x && p.x <= reach.max.x && p.z >= reach.min.z && p.z <= reach.max.z;
  const ctx: string[] = [`# everything the park draws within ${CONTEXT_REACH} m of ${bridge.name}, game world coordinates`];
  let ctxBase = 1;
  let meshes = 0;
  park.scene.traverse((object) => {
    const mesh = object as Mesh;
    if (!mesh.isMesh || !shown(mesh) || isUnder(mesh, bridges)) return;
    const geometry = mesh.geometry as BufferGeometry;
    const position = geometry.getAttribute('position');
    if (!position) return;
    if (!geometry.boundingBox) geometry.computeBoundingBox();
    const instanced = (mesh as unknown as InstancedMesh).isInstancedMesh ? (mesh as unknown as InstancedMesh) : null;
    const instances = instanced ? instanced.count : 1;
    const index = geometry.getIndex();
    const count = index ? index.count : position.count;
    for (let n = 0; n < instances; n += 1) {
      const matrix = new Matrix4();
      if (instanced) {
        instanced.getMatrixAt(n, matrix);
        matrix.premultiply(mesh.matrixWorld);
      } else matrix.copy(mesh.matrixWorld);
      const box = (geometry.boundingBox as Box3).clone().applyMatrix4(matrix);
      if (box.max.x < reach.min.x || box.min.x > reach.max.x || box.max.z < reach.min.z || box.min.z > reach.max.z) continue;
      const flip = matrix.determinant() < 0;
      const verts: string[] = [];
      const faces: string[] = [];
      const remap = new Map<number, number>();
      const a = new Vector3();
      const b = new Vector3();
      const c = new Vector3();
      const want = (id: number, p: Vector3): number => {
        let at = remap.get(id);
        if (at === undefined) {
          at = verts.length + ctxBase;
          remap.set(id, at);
          verts.push(`v ${p.x.toFixed(5)} ${p.y.toFixed(5)} ${p.z.toFixed(5)}`);
        }
        return at;
      };
      for (let t = 0; t + 2 < count; t += 3) {
        const ia = index ? index.getX(t) : t;
        const ib = index ? index.getX(t + 1) : t + 1;
        const ic = index ? index.getX(t + 2) : t + 2;
        a.fromBufferAttribute(position, ia).applyMatrix4(matrix);
        b.fromBufferAttribute(position, ib).applyMatrix4(matrix);
        c.fromBufferAttribute(position, ic).applyMatrix4(matrix);
        if (!inReach(a.clone().add(b).add(c).multiplyScalar(1 / 3))) continue;
        const fa = want(ia, a);
        const fb = want(ib, b);
        const fc = want(ic, c);
        faces.push(flip ? `f ${fa} ${fc} ${fb}` : `f ${fa} ${fb} ${fc}`);
      }
      if (faces.length === 0) continue;
      meshes += 1;
      ctx.push(`o ${(mesh.name || mesh.parent?.name || 'mesh').replace(/\s+/g, '_')}#${colourOf(mesh.material)}`, ...verts, ...faces);
      ctxBase += verts.length;
    }
  });
  writeFileSync(`${OUT}/context-${i}.obj`, `${ctx.join('\n')}\n`);
  console.log(`export-bridge-obj: ${bridge.name} → ${OUT}/bridge-${i}.obj, context-${i}.obj (${meshes} meshes)`);
});
