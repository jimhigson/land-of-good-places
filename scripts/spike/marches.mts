/**
 * SPIKE, measurement 3: walking through solids.
 *
 * Up to three solids of every kind on seed 5 — the park and every interior —
 * that stand more than 0.7 m over the floor (neither engine steps onto them),
 * each marched at from 16 bearings: walking at 60 fps (0.12 m a frame) and
 * sprinting at 12 fps (0.93 m a frame, `PLAYER_LONGEST_STEP`). Each march
 * walks at the solid's middle for long enough to cross it twice.
 *
 * Read by the solids, not the engine: the deepest her body goes into anything
 * below its top on the way (`bodyDepth`), and whether she comes out on the far
 * side below its top ("through").
 *
 * Control (`--control`): the same marches on Rapier with the marched solid's
 * colliders switched off — a ghost. Every march must then read "into".
 */
import { setup, RAPIER, rng } from './setup.mts';
import { TodayBody, RapierBody, bodyDepth, IN_SOMETHING, type Body } from './bodies.mts';
import type { RawSolid, SolidView } from '../../src/world/Collision.ts';
import { spaceAt } from '../../src/world/spaces.ts';
import { GARDEN_PLAY_BOUNDARY } from '../../src/world/boundary.ts';

const control = process.argv.includes('--control');
const { park, kw } = await setup();
const collision = park.world.collision;
const sample = park.sample;
const floorAt = (x: number, z: number): number => sample(x, z, sample(x, z, 1e6) + 0.1);

// The solids, by kind, as views (for footprints and tops) and raw (for the ghost).
const byKind = new Map<string, { view: SolidView; raw: RawSolid }[]>();
const raws: RawSolid[] = [];
collision.forEachRawSolid((raw) => raws.push(raw));
let i = 0;
collision.forEachSolid((view) => {
  // forEachSolid and forEachRawSolid walk the same lists in the same order, closures skipped by both.
  const raw = raws[i] as RawSolid;
  i += 1;
  if (view.moving) return;
  const g = floorAt(view.centreX, view.centreZ);
  if (!Number.isFinite(g) || view.topAt(view.centreX, view.centreZ) - g < 0.7) return;
  if (view.banded) return;
  const kind = `${spaceAt(view.centreX, view.centreZ)}:${view.kind || view.shape}`;
  const list = byKind.get(kind) ?? [];
  list.push({ view, raw });
  byKind.set(kind, list);
});
const rand = rng(5);
const chosen: { view: SolidView; raw: RawSolid; kind: string }[] = [];
for (const [kind, list] of [...byKind.entries()].sort(([a], [b]) => a.localeCompare(b))) {
  const pool = [...list];
  for (let k = 0; k < 3 && pool.length > 0; k += 1) {
    const at = Math.floor(rand() * pool.length);
    const pick = pool.splice(at, 1)[0] as { view: SolidView; raw: RawSolid };
    chosen.push({ ...pick, kind });
  }
}
process.stderr.write(`${chosen.length} solids of ${byKind.size} kinds\n`);

const makers: Record<string, () => Body> = control
  ? { 'rapier (ghost)': () => new RapierBody(RAPIER, kw.world) }
  : { today: () => new TodayBody(collision, sample, { autoHop: false }), rapier: () => new RapierBody(RAPIER, kw.world) };

const strides = [
  { name: 'walk 60fps', dt: 1 / 60, sprint: false },
  { name: 'sprint 12fps', dt: 1 / 12, sprint: true },
];

for (const [name, make] of Object.entries(makers)) {
  let marches = 0, into = 0, through = 0, skipped = 0, deepest = 0;
  const examples: string[] = [];
  const started = performance.now();
  let steps = 0;
  for (const { view, raw, kind } of chosen) {
    const ghost = control ? [...kw.solidOf.entries()].filter(([, r]) => r.solid === raw.solid).map(([h]) => kw.world.getCollider(h)) : [];
    for (const c of ghost) c.setEnabled(false);
    if (control) kw.world.step();
    const cx = view.centreX;
    const cz = view.centreZ;
    const near = collision.near(cx, cz, view.reach + 5);
    for (let b = 0; b < 16; b += 1) {
      const a = (b / 16) * Math.PI * 2;
      const ux = Math.cos(a);
      const uz = Math.sin(a);
      const sx = cx + ux * (view.reach + 0.62 + 1.2);
      const sz = cz + uz * (view.reach + 0.62 + 1.2);
      if (spaceAt(sx, sz) === 'garden' && !GARDEN_PLAY_BOUNDARY.contains(sx, sz)) { skipped += 1; continue; }
      const g = floorAt(sx, sz);
      if (!Number.isFinite(g) || bodyDepth(near, { x: sx, z: sz, feet: g, profile: () => 0.62 }).depth > 0) { skipped += 1; continue; }
      for (const stride of strides) {
        const body = make();
        body.place(sx, g, sz);
        let worst = -Infinity;
        let worstWhat = '';
        const seconds = (2 * view.reach + 4) / (stride.sprint ? 11.1 : 7.4) + 0.4;
        for (let t = 0; t < seconds; t += stride.dt) {
          body.step(stride.dt, -ux, -uz, stride.sprint, false);
          steps += 1;
          const d = bodyDepth(near, body);
          if (d.depth > worst) { worst = d.depth; worstWhat = d.what; }
        }
        // Through: out past the far side, below its top.
        const past = (body.x - cx) * -ux + (body.z - cz) * -uz;
        const went = past > view.reach && body.feet < view.topAt(cx, cz) - 0.15;
        marches += 1;
        if (worst > IN_SOMETHING) into += 1;
        if (went) through += 1;
        deepest = Math.max(deepest, worst);
        if ((worst > IN_SOMETHING || went) && examples.length < 6) examples.push(`${kind} at (${cx.toFixed(1)}, ${cz.toFixed(1)}), bearing ${b}, ${stride.name}: ${worst.toFixed(3)} m into ${worstWhat}${went ? ', THROUGH' : ''}`);
        if ('mover' in body) (body as RapierBody).mover.dispose();
      }
    }
    for (const c of ghost) c.setEnabled(true);
    if (control) kw.world.step();
  }
  const ms = performance.now() - started;
  console.log(`${name}: ${marches} marches (${skipped} bearings skipped: no clear start), ${into} went >5 cm into a solid (deepest ${deepest.toFixed(3)} m), ${through} came out the far side; ${steps} steps in ${ms.toFixed(0)} ms`);
  for (const e of examples) console.log('   ', e);
}
