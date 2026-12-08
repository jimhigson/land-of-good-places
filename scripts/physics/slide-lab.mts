/**
 * **The step 6 experiment, not yet a probe** (#891): a sliding body let go at
 * the top of the ginormous slide, under the planet's gravity (towards its
 * centre, applied here: the engine has none), in the chute as drawn — one
 * trimesh of the chute's meshes and rails, with Rapier's internal-edge fix
 * unless `--no-fix`. A ball held from rolling, so it slides; its own friction
 * rules (`CoefficientCombineRule.Min`). Prints where it stalls or how it
 * leaves the mouth, its speed every 10% (`--verbose`), and how far up the
 * walls it rode. Edit the sweep at the bottom.
 */
import '../headless-canvas.mjs';
import { Vector3, type Mesh, type Object3D } from 'three';
import { buildHeadlessPark, quietly } from '../park-harness.mts';
import { upFor } from '../../src/world/up.ts';
import { GIANT_SLIDE_SPEED } from '../../src/world/slide/planned.ts';
import { SlideFrame } from '../../src/world/building/SlideRide.ts';
import { drawnPieces } from '../../src/physics/solids.ts';

const park = quietly(() => buildHeadlessPark());
const physics = park.world.physics;
const R = physics.R;
const slide = (park.world.building as unknown as { ginormousSlide: { group: Object3D; length: number; frameAt(t: number, target?: SlideFrame): SlideFrame; pointAt(t: number, target?: Vector3): Vector3 } }).ginormousSlide;
const meshes: Mesh[] = [];
slide.group.traverse((o) => {
  if ((o as Mesh).isMesh && !o.name.endsWith('chute-clear-far')) meshes.push(o as Mesh);
});
console.log('chute meshes', meshes.map((m) => m.name || '(rail)').join(', '));
const FIX = !process.argv.includes('--no-fix');
{
  // The chute's triangles, as one trimesh, with (or without) Rapier's internal-edge fix.
  const vertices: number[] = [];
  const indices: number[] = [];
  const v = new Vector3();
  for (const piece of drawnPieces(meshes)) {
    const position = piece.geometry.getAttribute('position');
    const index = piece.geometry.getIndex();
    const base = vertices.length / 3;
    for (let i = 0; i < position.count; i += 1) {
      v.fromBufferAttribute(position, i).applyMatrix4(piece.matrix);
      vertices.push(v.x, v.y, v.z);
    }
    const count = index ? index.count : position.count;
    for (let i = 0; i < count; i += 1) indices.push(base + (index ? index.getX(i) : i));
  }
  const flags = R.TriMeshFlags.MERGE_DUPLICATE_VERTICES | R.TriMeshFlags.DELETE_DEGENERATE_TRIANGLES | R.TriMeshFlags.DELETE_DUPLICATE_TRIANGLES | (FIX ? R.TriMeshFlags.FIX_INTERNAL_EDGES : 0);
  physics.addStatic(R.ColliderDesc.trimesh(new Float32Array(vertices), new Uint32Array(indices), flags), 'slide chute');
}
physics.flush();
console.log(`internal-edge fix ${FIX ? 'on' : 'off'}`);
physics.world.forEachCollider((c) => {
  if (/^(child|companion): /.test(physics.infoOf(c)?.what ?? '')) c.setEnabled(false);
});
physics.stepWorld();

const top = slide.pointAt(0, new Vector3());
const bottom = slide.pointAt(1, new Vector3());
console.log(`length ${slide.length.toFixed(1)} m, from (${top.x.toFixed(1)}, ${top.y.toFixed(1)}, ${top.z.toFixed(1)}) to (${bottom.x.toFixed(1)}, ${bottom.y.toFixed(1)}, ${bottom.z.toFixed(1)}); scripted ride ${(slide.length / GIANT_SLIDE_SPEED).toFixed(1)} s`);

// The curve, finely sampled, to find where a body is along it.
const N = 4000;
const samples = [...Array(N + 1)].map((_, i) => slide.pointAt(i / N, new Vector3()).clone());
function nearestT(p: Vector3, near: number): number {
  let best = near;
  let bestD = Infinity;
  const from = Math.max(0, Math.floor(near * N) - 40);
  const to = Math.min(N, Math.ceil(near * N) + 120);
  for (let i = from; i <= to; i += 1) {
    const d = samples[i]!.distanceToSquared(p);
    if (d < bestD) {
      bestD = d;
      best = i / N;
    }
  }
  return best;
}

const frame = new SlideFrame();
const up = new Vector3();
function run(radius: number, friction: number, drag: number, push: number, verbose: boolean): void {
  const start = slide.frameAt(0.004, frame);
  const at = start.position.clone().addScaledVector(start.up, radius - 0.06 + 0.02);
  const body = physics.world.createRigidBody(
    R.RigidBodyDesc.dynamic().setTranslation(at.x, at.y, at.z).lockRotations().setCcdEnabled(true).setLinvel(start.tangent.x * push, start.tangent.y * push, start.tangent.z * push),
  );
  const collider = physics.world.createCollider(R.ColliderDesc.ball(radius).setFriction(friction).setFrictionCombineRule(R.CoefficientCombineRule.Min).setRestitution(0), body);
  const dt = 1 / 60;
  let t = 0.004;
  let time = 0;
  let maxSpeed = 0;
  let maxAcross = 0;
  let maxUp = -Infinity;
  let stalled = 0;
  let out: string | null = null;
  const marks: string[] = [];
  let nextMark = 0.1;
  for (; time < 90; time += dt) {
    const p = body.translation();
    const v = body.linvel();
    upFor(p.x, p.y, p.z, up);
    const k = Math.exp(-drag * dt);
    body.setLinvel({ x: (v.x - up.x * 9.81 * dt) * k, y: (v.y - up.y * 9.81 * dt) * k, z: (v.z - up.z * 9.81 * dt) * k }, true);
    physics.stepWorld();
    const q = body.translation();
    const here = new Vector3(q.x, q.y, q.z);
    t = nearestT(here, t);
    slide.frameAt(t, frame);
    const off = here.clone().sub(frame.position);
    const across = off.dot(frame.right);
    const lift = off.dot(frame.up);
    const speed = Math.hypot(body.linvel().x, body.linvel().y, body.linvel().z);
    maxSpeed = Math.max(maxSpeed, speed);
    if (t < 0.995) {
      maxAcross = Math.max(maxAcross, Math.abs(across));
      maxUp = Math.max(maxUp, lift);
    }
    if (speed < 0.3) stalled += dt;
    else stalled = 0;
    if (t >= nextMark) {
      marks.push(`${Math.round(nextMark * 100)}% ${speed.toFixed(1)} m/s @${time.toFixed(1)}s across ${across.toFixed(2)}`);
      nextMark += 0.1;
    }
    if (t < 0.995 && off.length() > 1.6) {
      out = `left the chute at ${(t * 100).toFixed(1)}% (${off.length().toFixed(2)} m off its line, across ${across.toFixed(2)}, up ${lift.toFixed(2)}), ${speed.toFixed(1)} m/s`;
      break;
    }
    if (stalled > 1.5) {
      const touching = new Set<string>();
      physics.world.intersectionsWithShape(q, { x: 0, y: 0, z: 0, w: 1 }, new R.Ball(radius + 0.03), (c) => {
        if (c.handle !== collider.handle) touching.add(physics.infoOf(c)?.what ?? '?');
        return true;
      });
      out = `stalled at ${(t * 100).toFixed(1)}% (across ${across.toFixed(2)}, up ${lift.toFixed(2)}), touching ${[...touching].join(', ')}`;
      break;
    }
    if (t >= 0.999 && off.dot(frame.tangent) > 1.5) break;
  }
  console.log(`push ${push} μ ${friction} drag ${drag}: ${out ?? `out of the mouth at ${time.toFixed(1)} s`}; top speed ${maxSpeed.toFixed(1)} m/s; rode up to ${maxAcross.toFixed(2)} m across, ${maxUp.toFixed(2)} m up`);
  if (verbose) console.log(`   ${marks.join(' | ')}`);
  physics.world.removeCollider(collider, false);
  physics.world.removeRigidBody(body);
}

const VERBOSE = process.argv.includes('--verbose');
for (const push of [5.5]) for (const friction of [0]) for (const drag of [0]) run(0.3, friction, drag, push, VERBOSE);
