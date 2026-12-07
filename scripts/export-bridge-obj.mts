/**
 * **Today's railway bridges as the game draws them, to OBJ** — the control for
 * `art/blend/bridge_shell_check.py`, and the "before" in the comparison renders.
 *
 *   LGP_SEED=5 node --no-warnings --import ./scripts/ts-extension-resolver-register.mjs \
 *     scripts/export-bridge-obj.mts <out-dir>
 *
 * Writes `<out-dir>/bridge-<i>.obj` per bridge: every visible, drawn mesh of
 * that bridge's group (the invisible `deck` marker carries no faces and is
 * skipped), one OBJ object per mesh, each with its material groups as OBJ
 * groups, in game world coordinates (`y` up). Import into Blender with
 * forward `-Z`, up `Y` to land in the same frame `bridge_shell_build.py`
 * builds in. Adapted from the last bridge engineer's scratch
 * `diag-tmp-export-arch.mts`.
 */
import './headless-canvas.mjs';
import { mkdirSync, writeFileSync } from 'node:fs';
import { Vector3, type BufferGeometry, type Mesh, type Object3D } from 'three';

const OUT = process.argv[2];
if (!OUT) throw new Error('usage: export-bridge-obj.mts <out-dir>');
const { buildHeadlessPark } = await import('./park-harness.mts');

const park = buildHeadlessPark();
const bridges = (park.world.train as unknown as { group: Object3D }).group.getObjectByName('railway-bridges');
if (!bridges) throw new Error('export-bridge-obj: no railway-bridges group');
bridges.updateMatrixWorld(true);
mkdirSync(OUT, { recursive: true });

bridges.children.forEach((bridge, i) => {
  const lines: string[] = [`# ${bridge.name}: today's bridge, every drawn mesh, game world coordinates`];
  let base = 1;
  bridge.traverse((object) => {
    const mesh = object as Mesh;
    if (!mesh.isMesh || !mesh.visible) return;
    const geometry = mesh.geometry as BufferGeometry;
    const position = geometry.getAttribute('position');
    const index = geometry.getIndex();
    const count = index ? index.count : position.count;
    if (count === 0) return;
    const flip = mesh.matrixWorld.determinant() < 0;
    lines.push(`o ${mesh.name || 'unnamed'}`);
    const p = new Vector3();
    for (let v = 0; v < position.count; v += 1) {
      p.fromBufferAttribute(position, v).applyMatrix4(mesh.matrixWorld);
      lines.push(`v ${p.x.toFixed(6)} ${p.y.toFixed(6)} ${p.z.toFixed(6)}`);
    }
    const groups = geometry.groups.length > 0 ? geometry.groups : [{ start: 0, count, materialIndex: 0 }];
    for (const group of groups) {
      lines.push(`g ${mesh.name}-${group.materialIndex ?? 0}`);
      for (let t = group.start; t + 2 < group.start + group.count; t += 3) {
        const a = (index ? index.getX(t) : t) + base;
        const b = (index ? index.getX(t + 1) : t + 1) + base;
        const c = (index ? index.getX(t + 2) : t + 2) + base;
        lines.push(flip ? `f ${a} ${c} ${b}` : `f ${a} ${b} ${c}`);
      }
    }
    base += position.count;
  });
  writeFileSync(`${OUT}/bridge-${i}.obj`, `${lines.join('\n')}\n`);
  console.log(`export-bridge-obj: ${bridge.name} → ${OUT}/bridge-${i}.obj`);
});
