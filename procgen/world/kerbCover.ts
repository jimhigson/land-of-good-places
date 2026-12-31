import { CAMERA_PITCH_DEGREES, CAMERA_YAW_DEGREES, PATH_KERB_LIFT, PATH_SURFACE_LIFT } from '../../src/core/constants';
import { cameraOffset } from '../../src/core/cameraRig';
import { DEG } from '../../src/core/mathUtils';
import type { LaidPaths } from '../../src/world/pathGraph';

/** A convex polygon in plan, `(x, z)` corners in order. */
type PlanPolygon = readonly (readonly [number, number])[];

/** Pieces smaller than this in plan are dropped, m². A kerb sliver this thin is float noise. */
const KERB_SLIVER_AREA = 1e-6;

/**
 * **How far above the kerb paving may lie and still bury it**, metres: twice
 * the drawn difference between the two lifts (`PATH_SURFACE_LIFT -
 * PATH_KERB_LIFT`, 25 mm).
 *
 * Buried means *laid on top of it*, not *somewhere above it*. The paving is a
 * ribbon with no thickness and no skirt, so kerb under it is hidden only where
 * the gap is too thin to see into from the one camera: at its ~38° elevation a
 * gap of `h` shows kerb up to `h / tan 38°` in from the paving's edge — 3 cm
 * at the drawn 25 mm. Paving a metre overhead (a route carried over a bridge
 * across another route's kerb) hides nothing, and kerb *above* paving (a kerb
 * carried onto a deck over paving left on the ground) is the visible surface.
 * Both happen: #701's first version tested plan alone and dropped kerb up to
 * 2.03 m *above* its "cover" on the canonical seed, visible on 9 of 10 seeds.
 */
const KERB_BURY_MAX = 2 * (PATH_SURFACE_LIFT - PATH_KERB_LIFT);

/**
 * **How far the kerb may stand proud of other routes' paving and still be the
 * paving's to hide**, metres: the drawn difference between the two lifts, the
 * other way up.
 *
 * On the ground the kerb lies 25 mm under another route's paving, as drawn.
 * Over a bridge it cannot be trusted to: `drapePathsOverBridges` lifts each
 * mesh's *vertices* onto the hump, and the two meshes put their vertices in
 * different places, so between them each is a different chord of one curved
 * surface. On pool seed 24, where route 13's kerb band runs under another
 * route's paving on a ramp at (-7.8, -25.8), the paving's chords come out as
 * much as 2.8 mm *below* the kerb's — so the kerb pokes through the paving and
 * the two share a plane: `check:coplanar`'s `path-kerb|path-surface`, 0.222 m²
 * at 6.1 mm. This used to be a float tolerance of 0.1 mm, which read that kerb
 * as "above the paving, so visible" and kept it.
 *
 * A kerb that close is not a surface of its own: it is the same surface as the
 * paving it sits in, fighting it. The plan test has already proved the paving
 * covers all of it, so deleting it shows the paving that was meant to be there.
 * Kerb metres above paving — carried onto a deck over paving left on the
 * ground — is still well outside this, and still drawn.
 */
const KERB_PROUD_MAX = PATH_SURFACE_LIFT - PATH_KERB_LIFT;

/**
 * **How far above the kerb paving may lie and still bury it, where the plan
 * allows it**, metres: four times the drawn stand-off, 100 mm.
 *
 * The same drape error as {@link KERB_PROUD_MAX}, the other way. On the
 * canonical seed's steep ramp at (-35.6, -43.9), route 23's kerb triangle under
 * a junction's paving has three routes' triangles over it: one 8.7-11 mm above
 * (fighting it — `path-kerb|path-surface`, 0.200 m² at 9.9 mm) and two at
 * 42-63 mm, past {@link KERB_BURY_MAX}. Those two were refused as cover, so the
 * kerb was kept, and fought the third.
 *
 * Paving further overhead hides the kerb only if it also covers the wider strip
 * its sight-lines cross before they climb that high — {@link sightShadow} at
 * this height rather than at `KERB_BURY_MAX`. So this is asked only of a kerb
 * triangle whose wider strip other routes' paving covers in plan, and only after
 * the ordinary test has said no: it can drop more kerb, never less. Paving a
 * metre overhead (a deck over another route's kerb) is still well outside it.
 */
const KERB_HIDE_MAX = 4 * (PATH_SURFACE_LIFT - PATH_KERB_LIFT);

/** A kerb triangle whose plan another route's paving covers, and by what. */
interface KerbCandidate {
  /** Its triangle number in the kerb's full index. */
  readonly triangle: number;
  /** Its three kerb vertex indices. */
  readonly corners: readonly [number, number, number];
  readonly plan: [number, number][];
  /** The triangle and its {@link sightShadow} — what has to be covered for it to be out of sight. */
  readonly sight: [number, number][];
  /**
   * The same for paving up to {@link KERB_HIDE_MAX} overhead — or `null` if
   * other routes' paving does not cover that wider strip in plan, when only
   * `sight` can ever be asked.
   */
  readonly deepSight: [number, number][] | null;
  /**
   * Every other-owner paving triangle overlapping `deepSight` in plan (a
   * superset of `sight`), with both overlap polygons; `overlap` is empty when
   * it reaches only the wider strip.
   */
  readonly covers: readonly {
    readonly corners: readonly [number, number, number];
    readonly plan: PlanPolygon;
    readonly overlap: PlanPolygon;
    readonly deepOverlap: PlanPolygon;
  }[];
}

/**
 * **Where the paving lies on top of the kerb, so the kerb is not drawn there.**
 *
 * Each route's kerb is two bands along its own edges, and at a junction those
 * bands run on under the *other* route's surface, 25 mm down. That is a buried
 * face, invisible only while 25 mm stays 25 mm: over a bridge the drape lifts
 * vertices one by one, and the triangles straddling the deck's edge become
 * steep ramps — two routes' ramps meeting at a junction there come out within
 * a centimetre of one plane, same way up. `check:coplanar`:
 * `path-kerb|path-surface`, 0.651 m² at 7.7 mm on seed 24 and 0.200 m² at
 * 9.9 mm on the canonical seed. `ART_DIRECTION.md` §7's cure is to delete the
 * face nobody can see.
 *
 * A kerb triangle is dropped only when other routes' face-up paving covers
 * **all** of it in plan — and the strip its sight-lines cross on the way to the
 * camera, {@link sightShadow} — **and** lies on top of it — from {@link KERB_PROUD_MAX} below it to {@link KERB_BURY_MAX}
 * above it — over every part of the overlap. Both are exact: the plan test is a
 * convex polygon difference (never a capsule, which overstates the ribbon), and
 * the height test compares the two triangles' planes at every corner of their
 * overlap polygon, which bounds it everywhere between (both are linear there).
 * Only paving that passes the height test counts towards the cover.
 *
 * Asked once, by `settlePaths`, when the paths have been drawn for the last time
 * and `drapePathsOverBridges` has moved them, and saved in the park's file: the
 * game never works it out. Only the kerb's index is written from it; every
 * vertex stays where it was laid. A route's own surface is never subtracted from its own
 * kerb: the two share an edge by construction.
 *
 * **Whole triangles only.** Cutting partly covered triangles down to their
 * uncovered part was tried and is worse: `check:coplanar` measures a pair of
 * triangles by their furthest vertices, so small pieces of kerb that were
 * always within a few millimetres of the coarse terrain mesh became findings
 * the whole triangle had hidden (0.755 m² of `path-kerb|terrain` on seed 11).
 */
export function buriedKerb({ surface, surfaceOwners, kerb, kerbOwners, kerbMesh, surfaceMesh, rise }: LaidPaths): number[] {
  const candidates: KerbCandidate[] = [];
  // The paving, in a plan grid.
  const paving: { owner: number; corners: [number, number, number]; plan: PlanPolygon; box: Box }[] = [];
  const grid = new Map<number, number[]>();
  for (let t = 0; t < surface.triangleCount; t += 1) {
    const corners = surface.triangleAt(t);
    const plan = corners.map((i) => surface.planAt(i));
    // Only paving the camera sees the top of can hide anything: `FrontSide`
    // culls a face-down triangle, so kerb under one is on screen. A ribbon
    // folding over itself at a hairpin used to lay those (pool seed 451, at
    // (-9.0, -4.4)); `ribbonEdges` no longer does, and
    // `noDrawnPavingFacesTheGround` says so — this stays so a fold that
    // slipped past it could never also delete the kerb beneath it.
    if (facesUp(plan) <= 0) continue;
    const box = boxOf(plan);
    const id = paving.push({ owner: surfaceOwners[t] as number, corners, plan, box }) - 1;
    for (const key of cellsOf(box)) {
      const list = grid.get(key);
      if (list) list.push(id);
      else grid.set(key, [id]);
    }
  }

  // Which kerb triangle last looked at each piece of paving, plus one.
  const seen = new Int32Array(paving.length);
  // Every kerb triangle that the union of other routes' paving covers in plan.
  for (let t = 0; t < kerb.triangleCount; t += 1) {
    const corners = kerb.triangleAt(t);
    const plan = corners.map((i) => kerb.planAt(i));
    const owner = kerbOwners[t] as number;
    const box = shadowBox(plan, KERB_HIDE_MAX);
    const cells = cellsOf(box);
    // Most kerb has no other route's paving anywhere near it, and is drawn:
    // asked first, before any shape is made for it.
    if (!cells.some((key) => (grid.get(key) ?? []).some((id) => paving[id]!.owner !== owner && boxesOverlap(paving[id]!.box, box)))) continue;
    const sight = sightShadow(plan, KERB_BURY_MAX);
    // Contains `sight`: both are the triangle swept towards the camera, this one further.
    const deep = sightShadow(plan, KERB_HIDE_MAX);
    const covers: KerbCandidate['covers'][number][] = [];
    let uncovered: [number, number][][] = [sight];
    let deepUncovered: [number, number][][] = [deep];
    for (const key of cells) {
      for (const id of grid.get(key) ?? []) {
        if (seen[id] === t + 1) continue;
        seen[id] = t + 1;
        const cover = paving[id]!;
        if (cover.owner === owner || !boxesOverlap(cover.box, box) || whollyOutside(deep, cover.plan)) continue;
        const deepOverlap = intersectConvex(deep, cover.plan);
        if (deepOverlap.length < 3 || Math.abs(signedArea(deepOverlap)) < KERB_SLIVER_AREA) continue;
        deepUncovered = deepUncovered.flatMap((piece) => subtractConvex(piece, cover.plan) ?? [piece]);
        const near = intersectConvex(sight, cover.plan);
        const overlap = near.length < 3 || Math.abs(signedArea(near)) < KERB_SLIVER_AREA ? [] : near;
        covers.push({ corners: cover.corners, plan: cover.plan, overlap, deepOverlap });
        if (overlap.length > 0) {
          uncovered = uncovered.flatMap((piece) => subtractConvex(piece, cover.plan) ?? [piece]);
        }
      }
    }
    if (uncovered.length === 0) {
      const deepSight = deepUncovered.length === 0 ? deep : null;
      candidates.push({ triangle: t, corners, plan, sight, deepSight, covers });
    }
  }

  // The round of the paving is taken off its height: it hides what it would lying flat, being higher only further in.
  const kerbY = kerbMesh.geometry.getAttribute('position');
  const surfaceY = surfaceMesh.geometry.getAttribute('position');
  const kerbAt = (corners: readonly [number, number, number], plan: PlanPolygon) =>
    planeHeight(plan, corners.map((i) => kerbY.getY(i)) as [number, number, number]);
  const dropped: number[] = [];
  for (const candidate of candidates) {
    const kerbHeight = kerbAt(candidate.corners, candidate.plan);
    // Hidden if the paving over it covers the strip its sight-lines cross
    // while they are still under that paving: first asked of paving within
    // the drawn stand-off's reach, then — where the plan allows — of paving
    // lying higher over it, which has to cover a wider strip.
    const hiddenUnder = (shadow: [number, number][], deep: boolean, most: number): boolean => {
      let uncovered: [number, number][][] = [shadow];
      for (const cover of candidate.covers) {
        const overlap = deep ? cover.deepOverlap : cover.overlap;
        if (overlap.length === 0) continue;
        const coverHeight = planeHeight(
          cover.plan,
          cover.corners.map((i) => surfaceY.getY(i) - rise(...surface.planAt(i))) as [number, number, number],
        );
        const onTop = overlap.every(([x, z]) => {
          const gap = coverHeight(x, z) - kerbHeight(x, z);
          return gap >= -KERB_PROUD_MAX && gap <= most;
        });
        if (!onTop) continue;
        uncovered = uncovered.flatMap((piece) => subtractConvex(piece, cover.plan) ?? [piece]);
        if (uncovered.length === 0) return true;
      }
      return false;
    };
    if (
      hiddenUnder(candidate.sight, false, KERB_BURY_MAX) ||
      (candidate.deepSight !== null && hiddenUnder(candidate.deepSight, true, KERB_HIDE_MAX))
    ) {
      dropped.push(candidate.triangle);
    }
  }
  return dropped;
}

/**
 * The camera's direction, unit length — the same derivation `IsoCamera` and
 * `check:coplanar` use, from the one yaw and pitch this game has.
 */
const EYE = cameraOffset(CAMERA_YAW_DEGREES * DEG, CAMERA_PITCH_DEGREES * DEG, 1);

/**
 * **A kerb triangle together with the ground its sight-lines to the camera
 * cross while they are still under paving `height` above it** — asked at
 * {@link KERB_BURY_MAX}, and at {@link KERB_HIDE_MAX} for paving lying higher.
 *
 * Paving is a ribbon with no skirt, so kerb under it is hidden only if every
 * line from the kerb to the camera meets the paving before it climbs out from
 * under its edge. A sight-line rises `EYE.y` per unit and runs `EYE.xz` across
 * the ground, so by the time it is `KERB_BURY_MAX` up it has moved
 * `KERB_BURY_MAX · EYE.xz / EYE.y` in plan — about 3 cm at 38°. Requiring the
 * paving to cover the triangle swept that far towards the camera, not just the
 * triangle, is what keeps a kerb triangle hard against a paving edge from
 * being dropped while it still shows through the slot under it (one such, on
 * pool seed 451, 22 mm under paving and in view).
 */
function sightShadow(plan: readonly [number, number][], height: number): [number, number][] {
  const reach = height / EYE.y;
  const shifted = plan.map(([x, z]) => [x + EYE.x * reach, z + EYE.z * reach] as [number, number]);
  return convexHull([...plan, ...shifted]);
}

/** The box round {@link sightShadow}, without making it: the triangle's own, stretched by the sweep. */
function shadowBox(plan: readonly [number, number][], height: number): Box {
  const reach = height / EYE.y;
  const box = boxOf(plan);
  const shifted = boxOf(plan.map(([x, z]) => [x + EYE.x * reach, z + EYE.z * reach]));
  return {
    minX: Math.min(box.minX, shifted.minX),
    maxX: Math.max(box.maxX, shifted.maxX),
    minZ: Math.min(box.minZ, shifted.minZ),
    maxZ: Math.max(box.maxZ, shifted.maxZ),
  };
}

/** Andrew's monotone chain; anticlockwise in (x, z). */
function convexHull(points: readonly [number, number][]): [number, number][] {
  const sorted = [...points].sort((a, b) => a[0] - b[0] || a[1] - b[1]);
  const cross = (o: [number, number], a: [number, number], b: [number, number]) =>
    (a[0] - o[0]) * (b[1] - o[1]) - (a[1] - o[1]) * (b[0] - o[0]);
  const half = (list: [number, number][]): [number, number][] => {
    const out: [number, number][] = [];
    for (const p of list) {
      while (out.length >= 2 && cross(out[out.length - 2]!, out[out.length - 1]!, p) <= 0) out.pop();
      out.push(p);
    }
    out.pop();
    return out;
  };
  return [...half(sorted), ...half([...sorted].reverse())];
}

interface Box {
  readonly minX: number;
  readonly maxX: number;
  readonly minZ: number;
  readonly maxZ: number;
}

function boxOf(plan: readonly (readonly [number, number])[]): Box {
  let minX = Infinity;
  let maxX = -Infinity;
  let minZ = Infinity;
  let maxZ = -Infinity;
  for (let i = 0; i < plan.length; i += 1) {
    const p = plan[i]!;
    minX = Math.min(minX, p[0]);
    maxX = Math.max(maxX, p[0]);
    minZ = Math.min(minZ, p[1]);
    maxZ = Math.max(maxZ, p[1]);
  }
  return { minX, maxX, minZ, maxZ };
}

function boxesOverlap(a: Box, b: Box): boolean {
  return a.maxX > b.minX && a.minX < b.maxX && a.maxZ > b.minZ && a.minZ < b.maxZ;
}

/** The height of the plane through a triangle's three corners, as a function of plan position. */
function planeHeight(
  plan: PlanPolygon,
  heights: readonly [number, number, number],
): (x: number, z: number) => number {
  const [[x0, z0], [x1, z1], [x2, z2]] = plan as [[number, number], [number, number], [number, number]];
  const det = (x1 - x0) * (z2 - z0) - (x2 - x0) * (z1 - z0);
  const [h0, h1, h2] = heights;
  if (Math.abs(det) < 1e-12) return () => Math.max(h0, h1, h2);
  return (x, z) => {
    const w1 = ((x - x0) * (z2 - z0) - (x2 - x0) * (z - z0)) / det;
    const w2 = ((x1 - x0) * (z - z0) - (x - x0) * (z1 - z0)) / det;
    return (1 - w1 - w2) * h0 + w1 * h1 + w2 * h2;
  };
}

/**
 * Positive when a triangle given in plan, in its index order, is wound to face
 * the sky — the `y` of `(b - a) × (c - a)`.
 */
function facesUp(plan: readonly (readonly [number, number])[]): number {
  const [[ax, az], [bx, bz], [cx, cz]] = plan as [[number, number], [number, number], [number, number]];
  return (bz - az) * (cx - ax) - (bx - ax) * (cz - az);
}

/** The intersection of two convex polygons in plan. */
function intersectConvex(piece: readonly [number, number][], cover: PlanPolygon): [number, number][] {
  const orientation = Math.sign(signedArea(cover));
  if (orientation === 0) return [];
  let rest: [number, number][] = [...piece];
  for (let k = 0; k < cover.length && rest.length >= 3; k += 1) {
    const [ax, az] = cover[k]!;
    const [bx, bz] = cover[(k + 1) % cover.length]!;
    rest = clipToSide(rest, ax, az, bx, bz, orientation);
  }
  return rest;
}

/** Grid cell side for {@link buriedKerb}'s lookup, metres. */
const KERB_COVER_CELL = 4;

function cellsOf(box: Box): number[] {
  const keys: number[] = [];
  for (let i = Math.floor(box.minX / KERB_COVER_CELL); i <= Math.floor(box.maxX / KERB_COVER_CELL); i += 1) {
    for (let j = Math.floor(box.minZ / KERB_COVER_CELL); j <= Math.floor(box.maxZ / KERB_COVER_CELL); j += 1) {
      keys.push((i + 32768) * 65536 + j + 32768);
    }
  }
  return keys;
}

function signedArea(polygon: readonly (readonly [number, number])[]): number {
  let area = 0;
  for (let i = 0; i < polygon.length; i += 1) {
    const [ax, az] = polygon[i]!;
    const [bx, bz] = polygon[(i + 1) % polygon.length]!;
    area += ax * bz - bx * az;
  }
  return area / 2;
}

/**
 * `piece` minus the convex `cover`, as convex pieces in `piece`'s own winding
 * — or `null` if the cover takes nothing measurable from it.
 *
 * The standard split: walking the cover's edges, whatever of the piece lies
 * outside edge *k* but inside edges *0..k-1* is one piece of the answer, and
 * whatever is inside every edge is the part covered.
 */
function subtractConvex(
  piece: readonly [number, number][],
  cover: PlanPolygon,
): [number, number][][] | null {
  const orientation = Math.sign(signedArea(cover));
  if (orientation === 0) return null;
  const out: [number, number][][] = [];
  let rest: [number, number][] = [...piece];
  for (let k = 0; k < cover.length && rest.length >= 3; k += 1) {
    const [ax, az] = cover[k]!;
    const [bx, bz] = cover[(k + 1) % cover.length]!;
    const outside = clipToSide(rest, ax, az, bx, bz, -orientation);
    if (outside.length >= 3 && Math.abs(signedArea(outside)) >= KERB_SLIVER_AREA) out.push(outside);
    rest = clipToSide(rest, ax, az, bx, bz, orientation);
  }
  if (rest.length < 3 || Math.abs(signedArea(rest)) < KERB_SLIVER_AREA) return null;
  return out;
}

/**
 * Sutherland–Hodgman against one half-plane, the edge from a to b's: keeps
 * where `sideOf` is not negative. `sense` is the sign of the winding whose
 * inside is kept.
 */
function clipToSide(
  polygon: readonly [number, number][],
  ax: number,
  az: number,
  bx: number,
  bz: number,
  sense: number,
): [number, number][] {
  const out: [number, number][] = [];
  for (let i = 0; i < polygon.length; i += 1) {
    const p = polygon[i]!;
    const q = polygon[(i + 1) % polygon.length]!;
    const sp = sideOf(p, ax, az, bx, bz, sense);
    const sq = sideOf(q, ax, az, bx, bz, sense);
    if (sp >= 0) out.push(p);
    if ((sp > 0 && sq < 0) || (sp < 0 && sq > 0)) {
      const t = sp / (sp - sq);
      out.push([p[0] + (q[0] - p[0]) * t, p[1] + (q[1] - p[1]) * t]);
    }
  }
  return out;
}

/** Positive where `p` is inside the edge from a to b, wound the way `sense` says. */
function sideOf(p: readonly [number, number], ax: number, az: number, bx: number, bz: number, sense: number): number {
  return sense * ((bx - ax) * (p[1] - az) - (bz - az) * (p[0] - ax));
}

/**
 * Is the whole of `piece` outside one edge of the convex `cover`, so that they
 * meet nowhere? Most pairs {@link buriedKerb} finds in one another's boxes are,
 * and this makes nothing to say so.
 */
function whollyOutside(piece: readonly (readonly [number, number])[], cover: PlanPolygon): boolean {
  const orientation = Math.sign(signedArea(cover));
  for (let k = 0; k < cover.length; k += 1) {
    const a = cover[k]!;
    const b = cover[(k + 1) % cover.length]!;
    let outside = true;
    for (let i = 0; outside && i < piece.length; i += 1) {
      outside = sideOf(piece[i] as [number, number], a[0], a[1], b[0], b[1], orientation) < -1e-9;
    }
    if (outside) return true;
  }
  return false;
}
