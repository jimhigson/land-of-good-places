/**
 * **Was any solid built from its drawing before the drawing was put where it
 * stands?** A placement question (`Physics.groundClear`) builds every solid
 * registered so far, mid-park. A builder that made a solid and *then* moved
 * its drawing would leave the solid where the drawing used to be. This builds
 * the park, notes each solid's drawn pieces at the moment it was built, and
 * asks the drawing again once the park is finished: any piece that moved is
 * a solid built too early.
 *
 * `--control`: moves one built drawing after the park is finished; the probe
 * must name it.
 */
import '../headless-canvas.mjs';
import { Matrix4 } from 'three';
import { Physics } from '../../src/physics/Physics.ts';
import { buildHeadlessPark, quietly } from '../park-harness.mts';

interface Seen {
  readonly name: string;
  readonly pieces: () => { matrix: Matrix4 }[];
  readonly then: Matrix4[];
  readonly flushNo: number;
}
const seen: Seen[] = [];
let flushes = 0;
const proto = Physics.prototype as unknown as { flush(): void; pending: { solid: { what: string }; owner: string; pieces: () => { matrix: Matrix4 }[] }[] };
const flush = proto.flush;
proto.flush = function (this: typeof proto) {
  if (this.pending.length > 0) {
    flushes += 1;
    for (const p of this.pending) seen.push({ name: `${p.owner}: ${p.solid.what}`, pieces: p.pieces, then: p.pieces().map((x) => x.matrix.clone()), flushNo: flushes });
  }
  flush.call(this);
};
const park = quietly(() => buildHeadlessPark());
park.world.physics.flush();
const control = process.argv.includes('--control');
if (control) {
  const lamp = park.world.lampPosts.group;
  lamp.position.x += 0.5;
  lamp.updateMatrixWorld(true);
}
const moved = new Map<string, { n: number; worst: number; flushNo: number }>();
for (const s of seen) {
  const now = s.pieces();
  let worst = 0;
  if (now.length !== s.then.length) worst = Infinity;
  else for (let i = 0; i < now.length; i += 1) {
    const a = now[i]!.matrix.elements, b = s.then[i]!.elements;
    for (let k = 0; k < 16; k += 1) worst = Math.max(worst, Math.abs(a[k]! - b[k]!));
  }
  if (worst > 1e-6) {
    const e = moved.get(s.name) ?? { n: 0, worst: 0, flushNo: s.flushNo };
    e.n += 1; e.worst = Math.max(e.worst, worst);
    moved.set(s.name, e);
  }
}
console.log(`${seen.length} solids built over ${flushes} builds; ${moved.size} kinds with a piece moved since`);
for (const [k, e] of moved) console.log(`  MOVED ${k}: ${e.n} solids, worst matrix element ${e.worst.toFixed(3)} (built at build ${e.flushNo})`);
process.exit(moved.size === 0 ? 0 : 1);
