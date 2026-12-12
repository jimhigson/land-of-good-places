/**
 * **How close the drawn paving comes to the ball pit**, on the park the seed
 * builds (`LGP_SEED=<n>`; the checked-in park unless `LGP_SOLVE=1`).
 *
 * Measures what was drawn, not what was planned: every triangle of the
 * `path-surface` and `path-kerb` meshes (ribbons, kerbs, junction and door
 * aprons, the plaza), as the nearest point of any of them to the pit's middle
 * in the ground plane, and which owner laid it. Beside it, the nearest drawn
 * centreline sample, which is the number a reader of a top-down view sees.
 * The pit's extent is the game's, read from its owners: `BALL_PIT_REACH` (the
 * rim's outer edge, as drawn) and the margin the generator keeps paving off
 * it, `BUILT_SOLID_MARGIN` (`paths.ts`'s `distanceToBuiltSolids`).
 *
 * ```
 * LGP_SEED=2 node --no-warnings --import ./scripts/ts-extension-resolver-register.mjs scripts/measure-pit-paving.mts
 * ```
 *
 * The last line on stdout is JSON.
 */
import './headless-canvas.mjs';
import { BufferAttribute, Mesh } from 'three';

const { buildHeadlessPark, quietly } = await import('./park-harness.mts');
// The namespace, not a destructure: the pit's position is a live binding, NaN until the park is built.
const layout = await import('../src/world/building/layout.ts');
const { BALL_PIT_RADIUS, BALL_PIT_REACH } = layout;
const { BUILT_SOLID_MARGIN } = await import('../src/core/constants.ts');
const { pathCentreline, ROUTES } = await import('../src/world/pathGraph.ts');
const { PARK_SEED_ASKED } = await import('../src/world/parkManifest.ts');

const park = quietly(() => buildHeadlessPark());
const BALL_PIT_X = layout.BALL_PIT_X;
const BALL_PIT_Z = layout.BALL_PIT_Z;
if (!Number.isFinite(BALL_PIT_X) || !Number.isFinite(BALL_PIT_Z)) throw new Error('measure-pit-paving: the pit was never placed');

/** Distance in the ground plane from (px, pz) to triangle abc. */
function toTriangle(px: number, pz: number, ax: number, az: number, bx: number, bz: number, cx: number, cz: number): number {
  const cross = (ux: number, uz: number, vx: number, vz: number): number => ux * vz - uz * vx;
  const d1 = cross(bx - ax, bz - az, px - ax, pz - az);
  const d2 = cross(cx - bx, cz - bz, px - bx, pz - bz);
  const d3 = cross(ax - cx, az - cz, px - cx, pz - cz);
  const neg = d1 < 0 || d2 < 0 || d3 < 0;
  const pos = d1 > 0 || d2 > 0 || d3 > 0;
  if (!(neg && pos)) return 0;
  const seg = (x0: number, z0: number, x1: number, z1: number): number => {
    const dx = x1 - x0;
    const dz = z1 - z0;
    const len = dx * dx + dz * dz;
    const t = len < 1e-12 ? 0 : Math.max(0, Math.min(1, ((px - x0) * dx + (pz - z0) * dz) / len));
    return Math.hypot(px - (x0 + dx * t), pz - (z0 + dz * t));
  };
  return Math.min(seg(ax, az, bx, bz), seg(bx, bz, cx, cz), seg(cx, cz, ax, az));
}

let nearestDrawn = Infinity;
let nearestOwner = '';
for (const name of ['path-surface', 'path-kerb']) {
  const mesh = park.scene.getObjectByName(name);
  if (!(mesh instanceof Mesh)) throw new Error(`measure-pit-paving: no ${name} mesh in the built park`);
  const position = mesh.geometry.getAttribute('position') as BufferAttribute;
  const index = mesh.geometry.getIndex();
  const owners = mesh.userData['vertexOwners'] as Int32Array;
  const names = mesh.userData['ownerNames'] as string[];
  const triangles = index ? index.count / 3 : position.count / 3;
  for (let t = 0; t < triangles; t += 1) {
    const [a, b, c] = [0, 1, 2].map((k) => (index ? index.getX(t * 3 + k) : t * 3 + k)) as [number, number, number];
    const d = toTriangle(
      BALL_PIT_X, BALL_PIT_Z,
      position.getX(a), position.getZ(a),
      position.getX(b), position.getZ(b),
      position.getX(c), position.getZ(c),
    );
    if (d < nearestDrawn) {
      nearestDrawn = d;
      const owner = owners[a] ?? 0;
      nearestOwner = `${name}:${owner >= 0 ? (names[owner] ?? `#${owner}`) : `owner ${owner}`}`;
    }
  }
}

let nearestSample = Infinity;
let sampleRoute = '';
for (const sample of pathCentreline()) {
  const d = Math.hypot(sample.x - BALL_PIT_X, sample.z - BALL_PIT_Z);
  if (d < nearestSample) {
    nearestSample = d;
    sampleRoute = ROUTES[sample.run]?.name ?? `run ${sample.run}`;
  }
}

const result = {
  seed: PARK_SEED_ASKED,
  pit: [Number(BALL_PIT_X.toFixed(2)), Number(BALL_PIT_Z.toFixed(2))],
  pitRadius: BALL_PIT_RADIUS,
  pitReach: BALL_PIT_REACH,
  keepOut: BALL_PIT_REACH + BUILT_SOLID_MARGIN,
  nearestDrawn: Number(nearestDrawn.toFixed(2)),
  nearestOwner,
  nearestSample: Number(nearestSample.toFixed(2)),
  sampleRoute,
  /** Paving over the rim or in the hole: the defect a child sees. */
  intoThePit: nearestDrawn < BALL_PIT_REACH,
  /** Inside the margin the generator keeps: its rule broken, if not visibly. */
  insideTheMargin: nearestDrawn < BALL_PIT_REACH + BUILT_SOLID_MARGIN,
};
console.log(JSON.stringify(result));
