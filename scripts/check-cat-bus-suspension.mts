/**
 * **Do the cat bus's doubled wheels sit on the road, stay out of the bus, and
 * stay clear of their own mudguards — through the whole range of the bob?**
 *
 * ```
 * npm run check:cat-bus-suspension
 * ```
 *
 * `check:cat-bus` owns whether the arrival *plays* and whether the children
 * survive it. This owns the one thing that got harder when the wheels doubled
 * (#364): whether the vehicle's own parts still clear each other **while it is
 * moving**, which is a question no still frame can answer and no bounding box
 * measured at rest can either.
 *
 * ## Why "at rest" is not good enough, in one number
 *
 * A tyre 2.13 m tall and a mudguard 0.69 m above it clear each other by 0.69 m
 * standing still. The body drops up to `CAT_BUS_MAX_HEAVE` on a bump, tips up
 * to `CAT_BUS_MAX_PITCH` about the middle — another 0.133 m at the rear axle —
 * and leans `CAT_BUS_MAX_ROLL`, another 0.161 m out at the track. Add them and
 * **0.53 m of that 0.69 m is eaten at the worst corner**, leaving 0.159 m. That
 * margin is real but it is not large, and every one of those three limits is a
 * number somebody could raise later while looking only at how it feels — as
 * indeed happened, when the bob was raised eight-fold to make it visible.
 *
 * So this measures the **built meshes at the corners of the travel envelope**,
 * and separately drives the real `animate()` hard enough to prove the envelope
 * is actually enforced. Either half alone would pass a bus that bottoms out.
 *
 * ## And why it measures a bob at all
 *
 * Issue #328's lesson, from `check:cat-bus`'s own pinned-kid branch: a
 * clearance assertion is trivially satisfied by there being no motion. **A bus
 * that never moves clears everything.** So the drive below asserts a *floor* on
 * how much the body actually travels as well as a ceiling — a suspension that
 * silently stopped working fails here rather than passing with room to spare.
 */
import './headless-canvas.mjs';
import { Box3, Mesh, Object3D, Vector3 } from 'three';
import {
  CAT_BUS_ARCH_GAP,
  CAT_BUS_MAX_HEAVE,
  CAT_BUS_MAX_PITCH,
  CAT_BUS_MAX_ROLL,
  CAT_BUS_RIDE_LIFT,
  CAT_BUS_SWEPT_HALF_WIDTH,
  CAT_BUS_TRACK_WIDTH,
  CAT_BUS_WHEEL_SCALE,
  CAT_BUS_WIDTH,
  createCatBus,
} from '../src/world/entrance/catBus.ts';
import { ROAD_HALF_WIDTH } from '../src/world/entrance/road.ts';

const failures: string[] = [];
const notes: string[] = [];

function check(ok: boolean, message: string): void {
  if (!ok) failures.push(message);
}

function note(message: string): void {
  notes.push(message);
}

const bus = createCatBus();
const root = bus.root;
root.updateMatrixWorld(true);

// ---------------------------------------------------------------- find things

function collect(from: Object3D, name: string): Object3D[] {
  const found: Object3D[] = [];
  from.traverse((object) => {
    if (object.name === name) found.push(object);
  });
  return found;
}

/** Every world-space vertex of a mesh, and of every mesh under an object. */
function worldVertices(object: Object3D): Vector3[] {
  const points: Vector3[] = [];
  const scratch = new Vector3();
  object.updateMatrixWorld(true);
  object.traverse((child) => {
    const mesh = child as Mesh;
    if (!(mesh as Partial<Mesh>).isMesh) return;
    const position = mesh.geometry.getAttribute('position');
    if (!position) return;
    for (let i = 0; i < position.count; i += 1) {
      scratch.fromBufferAttribute(position, i).applyMatrix4(mesh.matrixWorld);
      points.push(scratch.clone());
    }
  });
  return points;
}

/**
 * A mesh's **surface**, sampled — not just the corners of it.
 *
 * **Vertices are not a surface, and measuring them instead of one hid a real
 * hole for two shapes running.** The mudguard is now a single `ExtrudeGeometry`
 * swept round the wheel, and an extrusion carries vertices only on its two end
 * caps: there is not one vertex anywhere on the tyre's own centre plane, which
 * is precisely where a mudguard is nearest the tyre it covers. Measured at the
 * vertices the tightest gap came out *larger* than the arch gap the shape was
 * built with — the check could no longer see the closest point at all, and it
 * still said OK.
 *
 * It had only ever worked by luck: `RoundedBoxGeometry`, which the plates used,
 * happens to carry interior vertices across each face. Swap in any shape that
 * does not and the assertion quietly stops describing anything, which is this
 * repo's oldest bug (CLAUDE.md, "A check can pass without checking anything").
 *
 * So every triangle is sampled on a barycentric grid as well as at its corners,
 * as fine as it takes for no point of it to be further than {@link SAMPLE_GAP}
 * from a sample: the wall inside a wheel arch is a few triangles metres long.
 * Returned in the mesh's **own** space, with its matrix, so the poses below can
 * transform a fixed set of points twenty-seven times rather than re-deriving
 * them.
 */
const SAMPLE_GAP = 0.08;
interface SampledMesh {
  readonly mesh: Mesh;
  readonly points: readonly Vector3[];
}

function localSurfaceSamples(object: Object3D, wanted: (a: Vector3, b: Vector3, c: Vector3) => boolean = () => true): SampledMesh[] {
  const sampled: SampledMesh[] = [];
  object.traverse((child) => {
    const mesh = child as Mesh;
    if (!(mesh as Partial<Mesh>).isMesh) return;
    const position = mesh.geometry.getAttribute('position');
    if (!position) return;
    const index = mesh.geometry.getIndex();
    const count = index ? index.count : position.count;
    const at = (i: number): number => (index ? index.getX(i) : i);
    const points: Vector3[] = [];
    const a = new Vector3();
    const b = new Vector3();
    const c = new Vector3();
    for (let i = 0; i + 2 < count; i += 3) {
      a.fromBufferAttribute(position, at(i));
      b.fromBufferAttribute(position, at(i + 1));
      c.fromBufferAttribute(position, at(i + 2));
      if (!wanted(a, b, c)) continue;
      const steps = Math.max(1, Math.ceil(Math.max(a.distanceTo(b), b.distanceTo(c), c.distanceTo(a)) / SAMPLE_GAP));
      for (let u = 0; u <= steps; u += 1) {
        for (let v = 0; u + v <= steps; v += 1) {
          const wu = u / steps;
          const wv = v / steps;
          points.push(
            new Vector3(
              a.x * (1 - wu - wv) + b.x * wu + c.x * wv,
              a.y * (1 - wu - wv) + b.y * wu + c.y * wv,
              a.z * (1 - wu - wv) + b.z * wu + c.z * wv,
            ),
          );
        }
      }
    }
    sampled.push({ mesh, points });
  });
  return sampled;
}

const wheels = collect(root, 'cat-bus-wheel') as Mesh[];
/**
 * Her skin: the coat and the head. Her haunches are part of it — one closed
 * surface wrapped round each wheel — so what guards a tyre is whatever of the
 * skin is near it, not an object with a name.
 */
const skin = ['cat-bus-coat', 'cat-bus-face'].flatMap((name) => collect(root, name)) as Mesh[];
const chassis = bus.chassis;
const axles = root.getObjectByName('axles');

check(
  wheels.length === 4,
  `found ${wheels.length} meshes named 'cat-bus-wheel', expected 4 — this check cannot measure a bus it cannot find the wheels of`,
);
check(skin.length === 2, `found ${skin.length} of the 2 meshes her skin is — nothing can say what is near a tyre`);
check(axles !== undefined, "the bus has no 'axles' group — the wheels are parented to the sprung body and will bob with it");
if (wheels.length !== 4 || skin.length !== 2) {
  report();
}

/**
 * Each wheel as the cylinder it is, **measured off its own vertices** rather
 * than read from the constant that built it.
 *
 * The radius is the furthest a vertex gets from the axle. `sides` is how many
 * facets the rim actually has, counted from the distinct angles its vertices
 * stand at — from which the sagitta `R * (1 - cos(PI / sides))` is the exact
 * amount a flat-bottomed polygon sits proud of the circle it approximates.
 *
 * That sagitta is the honest tolerance for "the tyre touches the road": a
 * faceted wheel genuinely does rest on a flat, and a picked tolerance would be
 * a number chosen to make the answer come out right.
 *
 * **Two wrong ways to get it were tried first, and both are instructive.** The
 * minimum radial distance over every vertex returns *zero*, because
 * `CylinderGeometry` carries a vertex at the dead centre of each end cap — so
 * the tolerance became the whole radius, a ceiling of "the wheel may float
 * 1.07 m above the road", which passes anything. Excluding the caps then
 * returns *R exactly*, because every rim vertex is on the circle: the flat is
 * between them and no vertex ever sits on it. Both were caught by reading the
 * number the check printed rather than its verdict.
 */
interface Tyre {
  readonly mesh: Mesh;
  readonly centre: Vector3;
  readonly axis: Vector3;
  readonly radius: number;
  readonly sides: number;
  readonly halfWidth: number;
}

function measureTyre(mesh: Mesh): Tyre {
  // The hub's own world position, not a bounding-box centre. A bounding box
  // round a *spinning* faceted cylinder wanders — three builds it from the
  // geometry's box corners, so a wheel a third of a turn round reports an AABB
  // half a metre taller than the wheel is. That is how this check first claimed
  // the wheels were 'riding the suspension' by 0.447 m, which is exactly
  // `R * (sqrt(2) - 1)` and nothing to do with the suspension at all.
  const centre = mesh.getWorldPosition(new Vector3());
  // **The axle is the bus's own x, taken from the axle group's frame.** Taken
  // from the wheel mesh's frame it comes out as world *y*: the wheel is a
  // cylinder rolled onto its side, so its local x is not its axis. That gave a
  // 1.129 m 'radius', a 0.759 m 'faceting' and a mudguard reported 0.70 m
  // inside a tyre it does not touch.
  const axis = new Vector3(1, 0, 0)
    .transformDirection((axles ?? mesh).matrixWorld)
    .normalize();
  let radius = 0;
  let halfWidth = 0;
  const offset = new Vector3();
  const points = worldVertices(mesh);
  for (const point of points) {
    offset.copy(point).sub(centre);
    const along = offset.dot(axis);
    const radial = Math.sqrt(Math.max(0, offset.lengthSq() - along * along));
    radius = Math.max(radius, radial);
    halfWidth = Math.max(halfWidth, Math.abs(along));
  }
  // Two axes across the wheel, so a rim vertex's angle round it can be read.
  const acrossA = new Vector3(0, 1, 0).cross(axis).normalize();
  const acrossB = new Vector3().copy(axis).cross(acrossA).normalize();
  const angles = new Set<string>();
  for (const point of points) {
    offset.copy(point).sub(centre);
    const along = offset.dot(axis);
    const radial = Math.sqrt(Math.max(0, offset.lengthSq() - along * along));
    // Rim vertices only — see the note above about the end caps' hub vertex.
    if (radial < radius * 0.99) continue;
    // Wrapped into [0, 2*PI) before rounding: `atan2` returns the seam column's
    // two coincident vertices as -PI and +PI, which are the same angle and
    // would otherwise be counted as two facets — an 18-sided wheel reported as
    // 19-sided, and a sagitta 10% short of the truth.
    const raw = Math.atan2(offset.dot(acrossB), offset.dot(acrossA));
    angles.add((((raw % (Math.PI * 2)) + Math.PI * 2) % (Math.PI * 2)).toFixed(4));
  }
  return { mesh, centre, axis, radius, sides: angles.size, halfWidth };
}

/** How far a faceted wheel's flat sits proud of the circle it approximates. */
function sagitta(tyre: Tyre): number {
  if (tyre.sides < 3) return 0;
  return tyre.radius * (1 - Math.cos(Math.PI / tyre.sides));
}

const tyres = wheels.map(measureTyre);

/** The shortest distance from `point` to a tyre's surface. Negative is inside. */
function distanceToTyre(tyre: Tyre, point: Vector3): number {
  const offset = point.clone().sub(tyre.centre);
  const along = offset.dot(tyre.axis);
  const radial = Math.sqrt(Math.max(0, offset.lengthSq() - along * along));
  // Beside the tyre rather than over it: the gap is measured to the rim of the
  // sidewall, which is what a mudguard overhanging the tread is doing.
  const outsideAxially = Math.max(0, Math.abs(along) - tyre.halfWidth);
  const outsideRadially = radial - tyre.radius;
  if (outsideAxially > 0) {
    return outsideRadially > 0
      ? Math.hypot(outsideAxially, outsideRadially)
      : outsideAxially;
  }
  return outsideRadially;
}

/** The skin round each tyre at rest: every triangle within a wheel's width of it, sampled in its own mesh's space. */
const guards = tyres.map((tyre) => {
  const middle = new Vector3();
  const sampled = skin.flatMap((mesh) =>
    localSurfaceSamples(mesh, (a, b, c) => {
      const near = new Box3().setFromPoints([a, b, c]);
      middle.copy(tyre.centre);
      mesh.worldToLocal(middle);
      return near.distanceToPoint(middle) < tyre.radius + CAT_BUS_ARCH_GAP + 0.6;
    }),
  );
  return { tyre, sampled };
});
/** Of that, the arch over the top: what rises and falls towards the tread. */
const arches = guards.map(({ tyre, sampled }) => ({
  tyre,
  sampled: sampled.map(({ mesh, points }) => ({
    mesh,
    points: points.filter((point) => {
      const at = mesh.localToWorld(point.clone()).sub(tyre.centre);
      return Math.abs(at.dot(tyre.axis)) < tyre.halfWidth && at.y > Math.hypot(at.x, at.z) * 0.8; // flat-ok: the bus at rest on her own flat frame
    }),
  })),
}));
for (const { tyre, sampled } of arches) {
  const points = sampled.reduce((sum, { points: some }) => sum + some.length, 0);
  check(points > 0, `there is no skin over the wheel at z=${tyre.centre.z.toFixed(2)} — nothing is guarding that tyre`);
}

// ------------------------------------------- 1. the wheels really did double

const nominalRadius = tyres.reduce((most, tyre) => Math.max(most, tyre.radius), 0);
note(`tyre radius ${nominalRadius.toFixed(3)} m (${(nominalRadius * 2).toFixed(2)} m tall)`);
check(
  CAT_BUS_WHEEL_SCALE === 2,
  `CAT_BUS_WHEEL_SCALE is ${CAT_BUS_WHEEL_SCALE}, not 2 — Jim asked for wheels double their old size, corrected from "50% larger" on 29 August 2026`,
);
// The wheels were `BODY_BOTTOM_Y * 0.86` = 0.5332 m before #364. Held against
// the built model rather than against the formula, so a change that quietly
// re-derived the radius from something else has to say so here.
const OLD_WHEEL_RADIUS = 0.5332;
check(
  Math.abs(nominalRadius - OLD_WHEEL_RADIUS * 2) < 0.01,
  `the built tyre measures ${nominalRadius.toFixed(3)} m, but double the old 0.533 m wheel is ${(OLD_WHEEL_RADIUS * 2).toFixed(3)} m`,
);

// -------------------------------------------- 2. the wheels are on the road

for (const tyre of tyres) {
  const lowest = worldVertices(tyre.mesh).reduce((low, p) => Math.min(low, p.y), Infinity);
  // A faceted wheel rests on a flat, so its lowest *vertex* is the polygon's
  // inradius below the axle, not its radius. Measured, not assumed.
  const faceting = sagitta(tyre);
  check(
    lowest >= -1e-6,
    `a wheel at z=${tyre.centre.z.toFixed(2)} is ${(-lowest).toFixed(4)} m below the road`,
  );
  check(
    lowest <= faceting + 1e-6,
    `a wheel at z=${tyre.centre.z.toFixed(2)} floats ${lowest.toFixed(4)} m above the road (its own faceting only accounts for ${faceting.toFixed(4)} m)`,
  );
}
note(
  `wheels rest ${(tyres[0] as Tyre).radius.toFixed(3)} m up on ${(tyres[0] as Tyre).sides}-sided rims, touching within their own ${sagitta(tyres[0] as Tyre).toFixed(4)} m sagitta`,
);

// ------------------------------- 3. no wheel is inside the bus, at any pose

/**
 * **The wheels stand clear of her, measured against the skin that got built.**
 *
 * Asked of the skin's own triangles at **every pose**: she rolls and heaves, the
 * tyres do not, and it is at full roll that a flank leans furthest over a wheel.
 * The haunch closes in on a tyre from above, from in front, from behind and from
 * the inboard side, and `distanceToTyre` measures from all of them.
 *
 * Two earlier forms of this could not see a wheel sunk into the cabin: one
 * compared a number typed here, the other sampled a flank whose triangles had
 * no point near an axle. Hence {@link SAMPLE_GAP}.
 */
let worstBodyworkGap = Infinity;
let worstBodyworkPose = '';
const scratchPoint = new Vector3();
for (const p of posesToTest()) {
  pose(p.heave, p.pitch, p.roll);
  for (const { tyre, sampled } of guards) {
    for (const { mesh, points } of sampled) {
      for (const local of points) {
        const gap = distanceToTyre(tyre, scratchPoint.copy(local).applyMatrix4(mesh.matrixWorld));
        if (gap < worstBodyworkGap) {
          worstBodyworkGap = gap;
          worstBodyworkPose = p.label;
        }
      }
    }
  }
}
pose(0, 0, 0);
check(
  worstBodyworkGap > 0,
  `a tyre reaches ${(-worstBodyworkGap).toFixed(4)} m INSIDE the bodywork at "${worstBodyworkPose}" — there is a wheel standing in the bus, which is the one thing doubling the wheels had to avoid`,
);
note(
  `closest a tyre comes to the built bodywork, over the whole envelope: ${worstBodyworkGap.toFixed(4)} m, at "${worstBodyworkPose}"`,
);
note(
  `track ${CAT_BUS_TRACK_WIDTH.toFixed(2)} m over a ${CAT_BUS_WIDTH.toFixed(2)} m body`,
);

// ------------------------------ 3b. the tyres are on the road, not the verge

/**
 * **The bus fits the road it drives down.**
 *
 * The road is made from {@link CAT_BUS_SWEPT_HALF_WIDTH}, so what has to be held
 * is that the bus as drawn stays inside it, at every pose she can lean to.
 */
let sweptHalf = 0;
let sweptPose = '';
for (const p of posesToTest()) {
  pose(p.heave, p.pitch, p.roll);
  const box = new Box3().setFromObject(root, true);
  const half = Math.max(-box.min.x, box.max.x);
  if (half > sweptHalf) {
    sweptHalf = half;
    sweptPose = p.label;
  }
}
pose(0, 0, 0);
check(
  sweptHalf <= CAT_BUS_SWEPT_HALF_WIDTH,
  `the bus reaches ${sweptHalf.toFixed(3)} m from her middle at "${sweptPose}", and says she keeps within ${CAT_BUS_SWEPT_HALF_WIDTH.toFixed(3)} m — the road is made from that number`,
);
const verge = ROAD_HALF_WIDTH - sweptHalf;
check(verge > 0.9, `the road leaves ${verge.toFixed(2)} m either side of the bus as she leans, not the metre it is made to`);
note(`leaning as far as she can she reaches ${sweptHalf.toFixed(3)} m from her middle, "${sweptPose}": ${verge.toFixed(3)} m to spare each side of a ${(ROAD_HALF_WIDTH * 2).toFixed(2)} m road`);

// ---------------- 4. the mudguards clear the tyres across the WHOLE bob range

/**
 * The corners of the travel envelope.
 *
 * Every combination of the three limits at full deflection, both ways — eight
 * poses, of which one is the worst case at each corner of the bus. Sampling the
 * *corners* rather than the middle of a drive is the point: a bob that only
 * ever reaches half its clamp on the journey this check happens to simulate
 * would sail through, and then bottom out the first time the game gave it a
 * rougher ride.
 */
function posesToTest(): { label: string; heave: number; pitch: number; roll: number }[] {
  const poses: { label: string; heave: number; pitch: number; roll: number }[] = [];
  for (const h of [-1, 0, 1]) {
    for (const p of [-1, 0, 1]) {
      for (const r of [-1, 0, 1]) {
        poses.push({
          label: `heave ${h > 0 ? '+' : h < 0 ? '-' : '0'} pitch ${p > 0 ? '+' : p < 0 ? '-' : '0'} roll ${r > 0 ? '+' : r < 0 ? '-' : '0'}`,
          heave: h * CAT_BUS_MAX_HEAVE,
          pitch: p * CAT_BUS_MAX_PITCH,
          roll: r * CAT_BUS_MAX_ROLL,
        });
      }
    }
  }
  return poses;
}

function pose(heave: number, pitch: number, roll: number): void {
  chassis.position.y = CAT_BUS_RIDE_LIFT + heave;
  chassis.rotation.x = -pitch;
  chassis.rotation.z = roll;
  root.updateMatrixWorld(true);
}

/** The tightest a mudguard comes to its tyre at one pose. */
function tightestGuardGap(heave: number, pitch: number, roll: number): number {
  pose(heave, pitch, roll);
  let tightest = Infinity;
  for (const { tyre, sampled } of arches) {
    for (const { mesh, points } of sampled) {
      for (const local of points) {
        scratchPoint.copy(local).applyMatrix4(mesh.matrixWorld);
        tightest = Math.min(tightest, distanceToTyre(tyre, scratchPoint));
      }
    }
  }
  return tightest;
}

let worstGap = Infinity;
let worstPose = '';
for (const p of posesToTest()) {
  const gap = tightestGuardGap(p.heave, p.pitch, p.roll);
  if (gap < worstGap) {
    worstGap = gap;
    worstPose = p.label;
  }
}
check(
  worstGap > 0,
  `a mudguard is ${(-worstGap).toFixed(4)} m INSIDE its tyre at "${worstPose}" — the bus bottoms out and drives its own arch through its own wheel`,
);
note(
  `tightest mudguard-to-tyre gap over the whole travel envelope: ${worstGap.toFixed(4)} m, at "${worstPose}" (arch gap at rest ${CAT_BUS_ARCH_GAP.toFixed(4)} m)`,
);

/**
 * **The mudguards ride the sprung body, so the gap opens and closes.**
 *
 * `catBus.ts` says *"the arch rides on the chassis, so this gap genuinely
 * opens and closes as the bus bobs — that is what makes the suspension visible
 * from outside"*. Nothing was checking it, and the review proved the sentence
 * unguarded by hanging the arch off `axles` instead of the chassis: it
 * then moves with the wheel, and every clearance
 * assertion above stays green while the one visible symptom of the whole
 * feature quietly disappears.
 *
 * Two poses is all it takes. On the chassis the gap differs by twice the heave
 * between them; on the axles it is the same number twice.
 */
const gapAtTop = tightestGuardGap(CAT_BUS_MAX_HEAVE, 0, 0);
const gapAtBottom = tightestGuardGap(-CAT_BUS_MAX_HEAVE, 0, 0);
const gapSwing = Math.abs(gapAtTop - gapAtBottom);
check(
  gapSwing > CAT_BUS_MAX_HEAVE,
  `the mudguard-to-tyre gap only changes by ${gapSwing.toFixed(5)} m between full bump and full droop (a chassis-mounted arch swings well over ${CAT_BUS_MAX_HEAVE.toFixed(2)} m; one bolted to the axle swings nothing at all) — the mudguards are not riding the sprung body, so the suspension is invisible from outside however far the chassis moves`,
);
note(
  `mudguard-to-tyre gap swings ${gapAtBottom.toFixed(3)}..${gapAtTop.toFixed(3)} m across the bob — ${gapSwing.toFixed(3)} m of visible travel`,
);
pose(0, 0, 0);

// ----------------------------- 5. nothing on the sprung body touches the road

let lowestChassis = Infinity;
let lowestPose = '';
for (const p of posesToTest()) {
  pose(p.heave, p.pitch, p.roll);
  // `true`: the points themselves. The box of a leaning mesh's own box reaches
  // well below anything that is drawn.
  const box = new Box3().setFromObject(chassis, true);
  if (box.min.y < lowestChassis) {
    lowestChassis = box.min.y;
    lowestPose = p.label;
  }
}
check(
  lowestChassis > 0,
  `the bodywork reaches y=${lowestChassis.toFixed(4)} at "${lowestPose}" — the bus grounds out on the road`,
);
note(`lowest point of the sprung body over the envelope: ${lowestChassis.toFixed(3)} m, at "${lowestPose}"`);

pose(0, 0, 0);

// ------------------------------------- 6. drive it, and watch what it does

/**
 * A minute of driving with everything in it: pulling away, cruising, braking to
 * a stop, sitting still with the door open, then pulling away again round a
 * bend. The speeds and the heading are what the two real callers hand over —
 * `ArrivalSequence` a measured speed and a fixed `rotation.y`, `BusJourney` a
 * constant speed and a heading set by `lookAt`.
 */
const DT = 1 / 60;
const SECONDS = 60;
let elapsed = 0;
let peakHeave = 0;
let peakPitch = 0;
let peakRoll = 0;
let travelLow = Infinity;
let travelHigh = -Infinity;
// The hubs' own heights, for the same reason `measureTyre` uses them.
const wheelYAtStart = tyres.map((tyre) => tyre.mesh.getWorldPosition(new Vector3()).y);
let wheelDrift = 0;
/** Peak-to-peak heave over the last second, used twice below. */
const recentHeave: number[] = [];
let stoppedPeakToPeak = Number.NaN;
let drivingPeakToPeak = 0;
/** The same, for pitch — see 6e. */
const recentPitch: number[] = [];
let drivingPitchPeakToPeak = 0;
let stoppedPitchPeakToPeak = Number.NaN;

for (let frame = 0; frame < SECONDS / DT; frame += 1) {
  elapsed += DT;
  // 0-8 s pulling away, 8-24 s cruising, 24-30 s braking, 30-38 s stopped,
  // 38-60 s away again and turning.
  let speed = 0;
  if (elapsed < 8) speed = (elapsed / 8) * 6;
  else if (elapsed < 24) speed = 6;
  else if (elapsed < 30) speed = 6 * (1 - (elapsed - 24) / 6);
  else if (elapsed < 38) speed = 0;
  else speed = Math.min(6, (elapsed - 38) * 2);
  if (elapsed > 44) root.rotation.y += 0.35 * DT;

  bus.animate(DT, speed);
  root.updateMatrixWorld(true);

  peakHeave = Math.max(peakHeave, Math.abs(chassis.position.y - CAT_BUS_RIDE_LIFT));
  peakPitch = Math.max(peakPitch, Math.abs(chassis.rotation.x));
  peakRoll = Math.max(peakRoll, Math.abs(chassis.rotation.z));
  travelLow = Math.min(travelLow, chassis.position.y - CAT_BUS_RIDE_LIFT);
  travelHigh = Math.max(travelHigh, chassis.position.y - CAT_BUS_RIDE_LIFT);

  for (let i = 0; i < tyres.length; i += 1) {
    const at = (tyres[i] as Tyre).mesh.getWorldPosition(new Vector3()).y;
    wheelDrift = Math.max(wheelDrift, Math.abs(at - (wheelYAtStart[i] as number)));
  }

  recentHeave.push(chassis.position.y - CAT_BUS_RIDE_LIFT);
  if (recentHeave.length > 60) recentHeave.shift();
  const spread = Math.max(...recentHeave) - Math.min(...recentHeave);
  if (elapsed > 20 && elapsed < 24) drivingPeakToPeak = Math.max(drivingPeakToPeak, spread);
  // Sampled at the very end of the stopped stretch, by which time an
  // under-damped spring has had eight seconds to settle.
  if (elapsed > 37.9 && elapsed < 38) stoppedPeakToPeak = spread;

  recentPitch.push(chassis.rotation.x);
  if (recentPitch.length > 60) recentPitch.shift();
  const pitchSpread = Math.max(...recentPitch) - Math.min(...recentPitch);
  if (elapsed > 20 && elapsed < 24) {
    drivingPitchPeakToPeak = Math.max(drivingPitchPeakToPeak, pitchSpread);
  }
  if (elapsed > 37.9 && elapsed < 38) stoppedPitchPeakToPeak = pitchSpread;
}

// 6a. The clamps that `CAT_BUS_ARCH_GAP` is derived from are actually enforced.
check(
  peakHeave <= CAT_BUS_MAX_HEAVE + 1e-9,
  `the body heaved ${peakHeave.toFixed(4)} m, past its published limit of ${CAT_BUS_MAX_HEAVE} — the arch gap is derived from that limit, so the clearance measured above is a fiction`,
);
check(
  peakPitch <= CAT_BUS_MAX_PITCH + 1e-9,
  `the body pitched ${peakPitch.toFixed(5)} rad, past its published limit of ${CAT_BUS_MAX_PITCH}`,
);
check(
  peakRoll <= CAT_BUS_MAX_ROLL + 1e-9,
  `the body rolled ${peakRoll.toFixed(5)} rad, past its published limit of ${CAT_BUS_MAX_ROLL}`,
);

// 6b. The wheels stayed on the road while the body moved. This is what lets
// "the wheels touch the ground" be measured once, at rest, and still be true
// at every pose — and it is the whole reason they hang off `axles`.
check(
  wheelDrift < 1e-9,
  `a wheel moved ${wheelDrift.toFixed(5)} m vertically during the drive — the wheels are riding the suspension instead of the road`,
);

// 6c. **There is actually a bob.** Issue #328's zero-scale trap: every
// clearance assertion above is trivially satisfied by a bus that never moves.
// The floor is a third of the published travel, which a working spring clears
// comfortably on this road and a dead one cannot reach at all.
const HEAVE_FLOOR = CAT_BUS_MAX_HEAVE / 3;
check(
  drivingPeakToPeak > HEAVE_FLOOR,
  `the body only moved ${drivingPeakToPeak.toFixed(4)} m peak-to-peak while cruising at 6 m/s — that is not a suspension bob (expected more than ${HEAVE_FLOOR.toFixed(4)} m)`,
);
note(
  `cruising: ${drivingPeakToPeak.toFixed(4)} m peak-to-peak heave; envelope used ${travelLow.toFixed(4)}..${travelHigh.toFixed(4)} m of +/-${CAT_BUS_MAX_HEAVE}`,
);
note(`peak pitch ${peakPitch.toFixed(5)} / ${CAT_BUS_MAX_PITCH} rad, peak roll ${peakRoll.toFixed(5)} / ${CAT_BUS_MAX_ROLL} rad`);

// 6d. **And it stops when the bus stops.** The road is sampled on distance
// travelled rather than on the clock precisely so that a bus standing at the
// kerb with its door open is still. A fixed sine on `elapsed` — the obvious
// implementation, and the one the brief rules out — passes every other
// assertion in this file and fails this one.
check(
  stoppedPeakToPeak < HEAVE_FLOOR / 10,
  `the body was still moving ${stoppedPeakToPeak.toFixed(5)} m peak-to-peak after eight seconds parked — the bob is running off the clock rather than off the road`,
);
note(`parked and settled: ${stoppedPeakToPeak.toFixed(6)} m peak-to-peak`);

/**
 * 6e. **And it rocks as well as bobbing.**
 *
 * Jim, 29 August 2026: *"the bus's bob should also be a rocking back and forth,
 * since it has suspension at the front and back."* 6c above owns the bob and
 * cannot see this: heave is the *average* of the two corner springs, so a bus
 * whose axles moved in perfect lockstep — one spring, effectively — would pass
 * every assertion in this file with room to spare while being exactly the
 * vehicle Jim said it should not be. The rock is the *difference* between the
 * corners, and nothing was measuring the difference.
 *
 * This lives here rather than in a new check because it is the same motion, the
 * same drive and the same road; a second file describing the bus's bob would be
 * a second definition of it, kept in step by hand.
 *
 * Two floors, deliberately:
 *
 * - **it rocks at all**, at least a third of the published pitch limit
 *   peak-to-peak, the same fraction 6c asks of the heave;
 * - **and the rock is not merely the bob wearing a different name**. The road's
 *   pitch input is a wave two wheelbases long and its heave input one wheelbase
 *   long, so the nose's own travel — pitch about the middle, at the chin, plus
 *   heave — has to be a good deal larger than the heave alone. A "rock" that
 *   simply rose and fell with the body would satisfy the first floor and fail
 *   this one.
 *
 * Not a ceiling: 6a already caps pitch at `CAT_BUS_MAX_PITCH`, and the pose
 * sweep above proves the whole envelope clears.
 */
const PITCH_FLOOR = CAT_BUS_MAX_PITCH / 3;
check(
  drivingPitchPeakToPeak > PITCH_FLOOR,
  `the body only pitched ${drivingPitchPeakToPeak.toFixed(5)} rad peak-to-peak while cruising at 6 m/s — ` +
    `it is bobbing but not rocking, which is a bus with one spring rather than an axle at each end ` +
    `(expected more than ${PITCH_FLOOR.toFixed(5)} rad)`,
);
/**
 * The chin, {@link NOSE_AHEAD} m in front of the middle, is where a rock is
 * actually seen — pitch is an angle, and an angle is only visible through the
 * lever it acts on. Read off the built model rather than restated: the same
 * bodywork box the ride-height derivation in `catBus.ts` is written against.
 */
const NOSE_AHEAD = new Box3().setFromObject(chassis).max.z;
const noseTravel = drivingPitchPeakToPeak * NOSE_AHEAD;
check(
  noseTravel > drivingPeakToPeak * 1.2,
  `the nose travels ${noseTravel.toFixed(3)} m peak-to-peak from pitch against ${drivingPeakToPeak.toFixed(3)} m of heave — ` +
    `the rock is not distinguishable from the bob, so the bus reads as rising and falling flat`,
);
note(
  `cruising: ${drivingPitchPeakToPeak.toFixed(5)} rad peak-to-peak pitch, which swings the nose at ` +
    `z=${NOSE_AHEAD.toFixed(2)} m through ${noseTravel.toFixed(3)} m against ${drivingPeakToPeak.toFixed(3)} m of heave`,
);
check(
  stoppedPitchPeakToPeak < PITCH_FLOOR / 10,
  `the body was still rocking ${stoppedPitchPeakToPeak.toFixed(6)} rad peak-to-peak after eight seconds parked — ` +
    `the rock is running off the clock rather than off the road`,
);

// --------------------------------- 7. the stripes are one pattern, one scale

const striped = ['cat-bus-coat', 'cat-bus-door-panel'].map(
  (name) => root.getObjectByName(name) as Mesh | undefined,
);

/**
 * How many texture tiles one metre along the bus covers, on a given mesh.
 *
 * The whole claim of the drape unwrap is that a stripe is the same width in
 * metres wherever it lands. Two meshes reporting different numbers here means
 * the door's stripes no longer run on into the flank it is cut from. Asked
 * ahead of the rump, where the stripes turn down her back.
 */
function tilesPerMetreAlong(mesh: Mesh): number {
  const position = mesh.geometry.getAttribute('position');
  const uv = mesh.geometry.getAttribute('uv');
  if (!position || !uv) return Number.NaN;
  let lowZ = Infinity;
  let highZ = -Infinity;
  let uAtLow = 0;
  let uAtHigh = 0;
  for (let i = 0; i < position.count; i += 1) {
    const z = position.getZ(i);
    if (z < -5) continue;
    if (z < lowZ) {
      lowZ = z;
      uAtLow = uv.getX(i);
    }
    if (z > highZ) {
      highZ = z;
      uAtHigh = uv.getX(i);
    }
  }
  return (uAtHigh - uAtLow) / (highZ - lowZ);
}

for (const part of striped) {
  check(part !== undefined, 'the coat or the door is missing — the stripes cannot be measured');
}
if (striped.every((part) => part !== undefined)) {
  const [coat, door] = striped as [Mesh, Mesh];
  for (const shell of [coat, door]) {
    const material = shell.material as { map?: unknown };
    check(
      material.map !== undefined && material.map !== null,
      `${shell.name} carries no texture map — the bus has no tiger stripes on it`,
    );
  }
  const coatScale = tilesPerMetreAlong(coat);
  const doorScale = tilesPerMetreAlong(door);
  check(
    Number.isFinite(coatScale) && Math.abs(coatScale - doorScale) < 1e-4,
    `the stripes run at ${coatScale.toFixed(5)} tiles/m on the coat and ${doorScale.toFixed(5)} on the door — two different stripe widths on one bus`,
  );
  note(`stripes run at ${(1 / coatScale).toFixed(2)} m per tile along the bus, on the coat and the door`);
}

// -------------------------------------------------------------------- report

function report(): never {
  for (const line of notes) console.log(`  ${line}`);
  if (failures.length === 0) {
    console.log(`\ncheck:cat-bus-suspension — OK (${notes.length} measurements)`);
    bus.dispose();
    process.exit(0);
  }
  console.error(`\ncheck:cat-bus-suspension — ${failures.length} problem(s):`);
  for (const line of failures) console.error(`  - ${line}`);
  process.exit(1);
}

report();
