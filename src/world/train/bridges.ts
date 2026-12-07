import { Group, Mesh } from 'three';
import type { TrainRoute } from './route';
import type { LevelCrossing } from './crossings';
import {
  BRIDGE_WALL_THICKNESS,
  DECK_HALF_LENGTH,
  parapetReachFor,
  footprintFromDecision,
  type BridgeFootprint,
  type PlannedFootprint,
  type RealWorldQuery,
  HUMP_BLEND,
} from './bridgeFootprint';
import { PARK_SEED_ASKED } from '../parkManifest';
import { offeredParkFile, parkFileMissingReason } from '../prebuilt/parkFileStore';
import { ParkUnavailable } from '../prebuilt/parkUnavailable';
import { parkSolver } from '../prebuilt/solverPort';
import { readBridges } from '../prebuilt/parkFile';
import { BUILDING_STEP_UP, PATH_CARRIER_SLACK, PATH_KERB_OVERHANG } from '../../core/constants';
import { PLANET_GROUND, bridgeShape, type BridgeShape } from './bridgeShape';
import { bendGeometry, bridgeBend, tunnelWallsAt, type BridgeBend } from './bridgeDeform';
import { bridgeShellMaterial, bridgeShellModel } from '../../art/models/bridgeShell';
import type { MovingPlatform } from '../building/surfaces';

export {
  ARCH_CLEAR_HALF,
  ARCH_CROWN_DIP,
  ARCH_SPAN_HALF,
  PARAPET_CROWN_LIFT,
  PARAPET_GONE_HUMP,
  PARAPET_HEIGHT,
  archCurve,
  profileDrop,
} from './bridgeShape';
// `HUMP_BLEND` lives in `bridgeFootprint.ts` (the footprint planner needs it to
// work out how steep a ramp really gets); re-exported for its readers here.
export { HUMP_BLEND };

/**
 * Every bridge's footprint: read from the park file, or — in build tooling
 * only — searched by the installed solver (`bridgeFootprint.ts`'s width and
 * shift search). The game as delivered carries no search.
 */
function decideBridgeFootprints(crossings: readonly LevelCrossing[], real: RealWorldQuery): PlannedFootprint[] {
  const file = offeredParkFile();
  if (file) {
    const decisions = readBridges(file);
    if (decisions.length !== crossings.length) {
      throw new ParkUnavailable(
        PARK_SEED_ASKED,
        `its park file has ${decisions.length} bridge(s) for ${crossings.length} crossing(s)`,
      );
    }
    return decisions.map((decision, i) => (decision ? footprintFromDecision(crossings[i] as LevelCrossing, decision) : null));
  }
  const solver = parkSolver();
  if (!solver) throw new ParkUnavailable(PARK_SEED_ASKED, parkFileMissingReason() ?? 'no park file was loaded');
  return solver.bridgeFootprints(crossings, real);
}


/**
 * **What a bridge's group is called, and how to recognise one.**
 *
 * The name carries the crossing's `railDistance` so a group can be traced back
 * to the crossing that built it — which makes it a *position*, and positions
 * belong nowhere near anything that has to be stable. `check:coplanar`'s
 * ratchet key learned that the hard way (#481): it keyed seams on the full
 * object path, so the identical `deck`-against-`shell` seam was recorded under
 * eleven different bridge names and read as NEW the moment a loop moved.
 *
 * `scripts/check-coplanar.mts` strips the distance back out again. It needs to
 * know the convention to do that, and a regex over there restating the template
 * over here is two definitions of one thing — this file's own comment two lines
 * down is about avoiding exactly that. So both live here: the builder calls
 * {@link bridgeGroupName} and the ratchet calls {@link BRIDGE_GROUP_NAME_RE},
 * and neither can drift from a convention it does not own.
 */
export function bridgeGroupName(railDistance: number): string {
  return `bridge-${railDistance.toFixed(1)}`;
}

/** Matches what {@link bridgeGroupName} produces, as one path segment. */
export const BRIDGE_GROUP_NAME_RE = /\/bridge-\d+(?:\.\d+)?\//g;

/**
 * Hump-back masonry bridges over the railway (issue #116, Decision 8). The
 * family's ruling of 28 July is that a path crosses the railway on a bridge,
 * never a level crossing; `crossings.ts` finds every place a drawn path meets
 * the rail loop, and this module builds the bridge there.
 *
 * ## One bridge, bent onto every crossing
 *
 * Jim, 7 Dec 2026: the old bridge was *"a mess of intersecting solids that
 * only renders correctly due to z-buffer"* — a swept shell, a coping strip, a
 * kit of voussoirs and coping blocks, all overlapping. And, on baking one per
 * park instead: *"how can a bridge's RENDERING be so tied into the park's
 * DATA?"* So there is **one bridge model**, a single closed masonry shell
 * with every stone cut into its surface, authored once in Blender on the
 * canonical bridge (`bridgeCanonical.ts`, `src/art/models/bridgeShell.ts`),
 * and **the game bends it onto each crossing** (`bridgeDeform.ts`): along the
 * path's own curve, to the crossing's length, over its hump, leaning with the
 * planet across the road. *"stretching the stones is fine, they are just
 * stones."* One mesh, one draw call per bridge.
 *
 * - **The road is one smooth, continuous hump** — the path goes up and over,
 *   never stairs. Its shape is `bridgeShape.ts`'s, stated in altitudes so it
 *   bends with the planet.
 * - **Exactly as wide as the path it carries**, with the parapets outside it.
 * - **A real arched tunnel underneath** — a three-centred arch, rigid in the
 *   crossing's own tangent plane, clearing the train by `TRAIN_CLEARANCE_Y`.
 *   Its side walls stand on the railway fence's own line (#813), so there is
 *   no slot between the fence and the masonry for a child to come down in.
 * - **The road a child sees is the park's own path**: `pathGraph.ts` drapes
 *   its one ribbon over {@link Bridge.pavingHeightAt}, and the masonry keeps a
 *   road bed `BRIDGE_ROAD_BED_DROP` below it.
 * - **One height-varying platform** per bridge answers the hump for
 *   `WalkSurfaces`.
 * - **The fence runs on through the tunnel**, at its own knee height, the
 *   tunnel's walls just outside it.
 *
 * ## Solid as drawn
 *
 * Every collider is cut from the same levels the mesh is bent between — the
 * road bed, the parapet's top, the soffit, the tunnel walls' line — so what
 * she bumps and stands on is what is drawn (`check:collider-fit`). Each
 * parapet is a wall from the ground (over the opening, from the soffit) to
 * its drawn top; each tunnel wall is solid from the ground to the road bed;
 * the vault over the opening is solid from the soffit up, slice by slice
 * along the arch. With the walls on the fence line, nowhere she can stand
 * under a bridge brings her head to the vault, even at the top of a jump
 * (#814; `test/procgen/invariants.ts` measures the margin on every park).
 */

/**
 * **A wall of a bridge's masonry**, deferred so the caller (`ParkTrain`)
 * decides when colliders are added: a parapet (`kind` `'bridge parapet'`) or a
 * tunnel wall (`'bridge abutment'`). Solid from its `base` to an ABSOLUTE top
 * running from `topHeight` over `(x1, z1)` to `topHeightEnd` over `(x2, z2)`
 * (`TopSlope`).
 */
export interface BridgeWall {
  readonly kind: 'bridge parapet' | 'bridge abutment';
  readonly x1: number;
  readonly z1: number;
  readonly x2: number;
  readonly z2: number;
  readonly halfThickness: number;
  readonly topHeight: number;
  readonly topHeightEnd: number;
  /**
   * World height of the wall's foot: `-Infinity`, standing on the ground —
   * except over the tunnel's opening, where a parapet is the arch's own face
   * and stands on the soffit (the lowest of it over the piece), so the line
   * runs on under the bridge as the train does (Jim, 19 Oct 2026: *"they
   * should have a modelled tunnel"*).
   */
  readonly base: number;
}

/**
 * **A slice of the vault over the tunnel**, from the soffit up to the road
 * bed, ready for `collision.addBox`.
 */
export interface BridgeVault {
  readonly kind: 'bridge arch';
  readonly cx: number;
  readonly cz: number;
  /** Half its extent across the bridge (along the line through the tunnel), and along it. */
  readonly halfX: number;
  readonly halfZ: number;
  /** The yaw that turns its local X onto the across direction. */
  readonly yaw: number;
  /** World heights of its top (the road bed) and its foot (the soffit). */
  readonly top: number;
  readonly base: number;
}

export interface Bridge {
  /** World height of the hump's crown — the highest point of the road. */
  readonly deckY: number;
  /**
   * **How the one bridge model is bent onto this crossing** — the function
   * every drawn point and every collider level came from. Read by the checks
   * that prove the bent model closed and unfolded (`check:bridge-shell`,
   * `test/procgen/invariants.ts`).
   */
  readonly bend: BridgeBend;
  /** True over the whole hump — everything this bridge makes walkable. */
  covers(x: number, z: number): boolean;
  /**
   * True over the central span alone (the stretch standing over the rail
   * corridor) — what the fence seam keys off. `margin` pads outward;
   * `fence.ts` is the caller that needs one (its walls have their own
   * half-thickness — see that file).
   */
  deckCovers(x: number, z: number, margin?: number): boolean;
  /**
   * True over the hump padded `margin` past the bridge's own real, final
   * masonry edge — for a caller built *after* `ParkTrain` (`World.ts`'s own
   * order) that wants a genuine keepout around this specific bridge.
   * `coaster/Coaster.ts`'s pylon search is the one caller — see PR #330's
   * finding on the over-wide early reservation.
   */
  footprintNear(x: number, z: number, margin: number): boolean;
  /** The smooth, continuous height of the hump's own surface at this point
   * — the single owner of the profile. Callers must check {@link covers}
   * first; beyond the hump it clamps to the local terrain. */
  heightAt(x: number, z: number): number;
  /**
   * **The ground the park's drawn path should be draped on here**, or
   * `null` where this bridge does not carry the path — what
   * `pathGraph.ts`'s `drapePathsOverBridges` asks so the one sandy ribbon
   * runs up and over instead of through the arch.
   *
   * Deliberately *not* {@link covers}: that reports where a walker's own
   * centre can stand, which is the paving less her body radius, and a
   * ribbon trimmed to that would tear away from both parapets. This
   * reaches the full masonry width plus the kerb's own overhang
   * ({@link PATH_KERB_OVERHANG}) instead — the honest question "is the
   * paving here carried by this bridge?", which is a different question
   * from "can she stand here?" and so gets its own answer rather than a
   * padded reuse of that one.
   */
  pavingHeightAt(x: number, z: number): number | null;
  /**
   * **World `y` of the drawn tunnel soffit in this plan column** — the
   * underside of the arch a train passes beneath — or `null` where this
   * bridge has no tunnel over that point (outside the arch mouth, or wider
   * than the masonry, where what is underfoot is solid abutment or open
   * park).
   *
   * **The single owner of "how high is the soffit here", and it exists
   * because the old answer could not lean.** Both readers of it used to take
   * `new Box3().setFromObject(deckMesh).min.y` off the invisible `deck`
   * marker, which is a `BoxGeometry` carrying a yaw about world `+Y` and
   * nothing else — a plate lying flat in world `y`. That was a fair
   * approximation while a bridge was flat in world `y` too. It stopped being
   * one when the bridge began to bend with the planet: the road beside that
   * plate now leans at `tan(r / GROUND_SPHERE_RADIUS)`, so over
   * `TRACK_CLEARANCE` it falls up to 1.4 m past a marker that does not lean
   * at all, and `the park's own paving rides over every bridge` went red on
   * all five test seeds against geometry that was measured sound — the road
   * clearing the drawn stone under it by 0.23–0.33 m with open sky or its
   * own parapet overhead. Issue #635.
   *
   * It is built from `soffitRiseAt` and `tangentY` — the very functions
   * `buildShellGeometry` draws the soffit from — so the stone a child sees
   * and the height a check reads cannot be two different arches.
   *
   * **Leaning the marker instead is a measured dead end.** Every reader took
   * `Box3.min.y`, and the AABB of a tilted plate is far taller than the plate
   * (0.050 m unleaned, exactly `BRIDGE_DECK_SLAB`), so `min.y` became the low
   * corner rather than the underside and the train-clearance clause went from
   * green to 3.19–3.60 m against 3.90 m on all five seeds.
   */
  soffitYAt(x: number, z: number): number | null;
}


export interface BuiltBridges {
  readonly group: Group;
  readonly bridges: readonly Bridge[];
  /** One height-varying platform per bridge, for `WalkSurfaces.addPlatform`. */
  readonly platforms: readonly MovingPlatform[];
  /** Every parapet and tunnel wall, ready for `collision.addWall`. */
  readonly guardRails: readonly BridgeWall[];
  /** Every bridge's vault over its tunnel, ready for `collision.addBox`. */
  readonly vaults: readonly BridgeVault[];
}

/**
 * The highest bridge surface over `(x, z)`, or `null` off every bridge.
 * See the old geometry's note (issue #116): two close crossings can both
 * cover a point, and every consumer must agree with `WalkSurfaces.sample`'s
 * "highest surface wins". The single owner both `World.ts` and
 * `check-park.mts` call.
 */
export function bridgeHeightAt(bridges: readonly Bridge[], x: number, z: number): number | null {
  let best: number | null = null;
  for (const bridge of bridges) {
    if (!bridge.covers(x, z)) continue;
    const height = bridge.heightAt(x, z);
    if (best === null || height > best) best = height;
  }
  return best;
}

/**
 * **Where the park's drawn paving sits at `(x, z)`, if a bridge carries it
 * there** — the highest answer across every bridge, `null` on plain ground.
 *
 * The one function `pathGraph.ts`'s `drapePathsOverBridges` asks, and the
 * paving twin of {@link bridgeHeightAt}: same "highest surface wins" rule
 * for two bridges that overlap, a different (wider) idea of *covered*. See
 * {@link Bridge.pavingHeightAt} for why the two questions are not the same
 * one with a margin on it.
 */
export function bridgePavingHeightAt(
  bridges: readonly Bridge[],
  x: number,
  z: number,
): number | null {
  let best: number | null = null;
  for (const bridge of bridges) {
    const height = bridge.pavingHeightAt(x, z);
    if (height !== null && (best === null || height > best)) best = height;
  }
  return best;
}


/**
 * Builds every bridge the park's crossings need, and the group holding all
 * of their geometry. `real` is the actual, already-mostly-built collision
 * world — see `bridgeFootprint.ts`'s header (issues #317, #319).
 */
export function buildBridges(
  route: TrainRoute,
  crossings: readonly LevelCrossing[],
  real: RealWorldQuery,
): BuiltBridges {
  const group = new Group();
  group.name = 'railway-bridges';
  const bridges: Bridge[] = [];
  const platforms: MovingPlatform[] = [];
  const guardRails: BridgeWall[] = [];
  const vaults: BridgeVault[] = [];

  // One footprint per crossing, same order — the single owner of every
  // ground-plane number below. A `null` entry is a crossing the real,
  // backtracking search found no walkable, collision-clear bridge for at all.
  const footprints = decideBridgeFootprints(crossings, real);

  for (let crossingIndex = 0; crossingIndex < crossings.length; crossingIndex += 1) {
    const crossing = crossings[crossingIndex] as LevelCrossing;
    const footprint = footprints[crossingIndex];
    if (!footprint) {
      // The site was proven by the planner, so the real search failing here
      // means the two have drifted — the exact #414 disease — and there is
      // no level tier to absorb it. A crossing without a bridge is a path
      // walking through a fence gap onto live rails; fail the build.
      throw new Error(
        `bridges: no walkable bridge fits at proven crossing railD ${crossing.railDistance.toFixed(1)} ` +
          `(${crossing.x.toFixed(1)}, ${crossing.z.toFixed(1)}). The planner proved this site; ` +
          'the real search refused it — find the drift between them (issue #414).',
      );
    }
    const built = buildOneBridge(route, crossing, footprint);
    bridges.push(built.bridge);
    platforms.push(built.platform);
    guardRails.push(...built.walls);
    vaults.push(...built.vaults);
    group.add(built.group);
  }

  return { group, bridges, platforms, guardRails, vaults };
}

/** How long a piece of parapet collider is at most: its top runs straight along it. */
const PARAPET_PIECE = 1.0;
/** How long a slice of the vault is along the arch, and a parapet piece over the opening. */
const TUNNEL_CUT = 0.2;
/** How many pieces a tunnel wall's collider is cut into across the bridge, to follow the fence's line. */
const TUNNEL_WALL_PIECES = 8;
/** The parapet must stand over a hump this tall for a collider (below it the road is a step off the ground). */
const PARAPET_MIN_HUMP = BUILDING_STEP_UP;

interface OneBridge {
  readonly bridge: Bridge;
  readonly platform: MovingPlatform;
  readonly walls: BridgeWall[];
  readonly vaults: BridgeVault[];
  readonly group: Group;
}

/** One crossing's bend: its shape on the planet, and its tunnel walls on the fence's line. */
export function bendForCrossing(route: TrainRoute, crossing: LevelCrossing, footprint: BridgeFootprint): BridgeBend {
  const { frame, shift, halfAcross, roadHalf, rampRunPos, rampRunNeg } = footprint;
  const shape = bridgeShape(
    {
      frame,
      shift,
      halfAcross,
      roadHalf,
      // Asked of `bridgeFootprint.ts` rather than recomputed here: the
      // cross-crossing guard-rail exclusion clamps to this exact figure.
      lengthNeg: parapetReachFor(rampRunNeg),
      lengthPos: parapetReachFor(rampRunPos),
    },
    PLANET_GROUND,
  );
  const walls = tunnelWallsAt(route, crossing.railDistance, shape, (r, d, o) => r.offsetPointAt(d, o));
  return bridgeBend(shape, walls);
}

function buildOneBridge(route: TrainRoute, crossing: LevelCrossing, footprint: BridgeFootprint): OneBridge {
  const bend = bendForCrossing(route, crossing, footprint);
  const shape: BridgeShape = bend.shape;
  const { frame, shift, halfAcross, roadHalf, lengthNeg, lengthPos } = shape;
  const { walkHalf } = footprint;

  // --- the mesh: the one model, bent -----------------------------------------
  const bridgeGroup = new Group();
  // The same name the invariants find this crossing's own group under.
  bridgeGroup.name = bridgeGroupName(crossing.railDistance);
  const shell = new Mesh(bendGeometry(bridgeShellModel(), bend), bridgeShellMaterial());
  shell.name = 'shell';
  shell.castShadow = true;
  shell.receiveShadow = true;
  bridgeGroup.add(shell);

  /** The tunnel wall's face on `side`, as a distance along from the crown, at `across`. */
  const wallAt = (across: number, side: 1 | -1): number => Math.abs(bend.walls.at(across, side));
  const inOpening = (along: number, across: number): boolean => Math.abs(along) < wallAt(across, along >= 0 ? 1 : -1);

  // --- the parapets ------------------------------------------------------------
  const walls: BridgeWall[] = [];
  const wallLine = roadHalf + BRIDGE_WALL_THICKNESS / 2;
  for (const side of [1, -1] as const) {
    const across = wallLine * side;
    const cuts = new Set<number>();
    const pieces = Math.ceil((lengthNeg + lengthPos) / PARAPET_PIECE);
    for (let i = 0; i <= pieces; i += 1) cuts.add(-lengthNeg + ((lengthNeg + lengthPos) * i) / pieces);
    const wallPos = wallAt(across, 1);
    const wallNeg = wallAt(across, -1);
    cuts.add(wallPos);
    cuts.add(-wallNeg);
    for (let u = -wallNeg; u < wallPos; u += TUNNEL_CUT) cuts.add(u);
    // Where the model's coping starts and stops: the top steps there.
    for (const step of bend.copingSteps(side)) cuts.add(bend.planOf(step, across).along);
    const sorted = [...cuts].filter((u) => u >= -lengthNeg - 1e-9 && u <= lengthPos + 1e-9).sort((p, q) => p - q);
    for (let k = 0; k + 1 < sorted.length; k += 1) {
      const u0 = sorted[k] as number;
      const u1 = sorted[k + 1] as number;
      if (u1 - u0 < 1e-4) continue;
      const p1 = frame.worldAt(u0, across, shift);
      const p2 = frame.worldAt(u1, across, shift);
      const hump = Math.max(
        shape.humpAbove(p1.x, p1.z, shape.surfaceY(p1.x, p1.z, u0)),
        shape.humpAbove(p2.x, p2.z, shape.surfaceY(p2.x, p2.z, u1)),
      );
      if (hump <= PARAPET_MIN_HUMP) continue;
      const mid = (u0 + u1) / 2;
      const coped = bend.copedAt(mid, across, side);
      let base = -Infinity;
      if (inOpening(mid, across)) {
        base = Infinity;
        for (const f of [0, 0.5, 1]) {
          const u = u0 + (u1 - u0) * f;
          const p = frame.worldAt(u, across, shift);
          base = Math.min(base, shape.soffitY(p.x, p.z, u));
        }
      }
      walls.push({
        kind: 'bridge parapet',
        x1: p1.x,
        z1: p1.z,
        x2: p2.x,
        z2: p2.z,
        halfThickness: BRIDGE_WALL_THICKNESS / 2,
        topHeight: bend.topAt(u0, across, side, coped),
        topHeightEnd: bend.topAt(u1, across, side, coped),
        base,
      });
    }
  }

  // --- the tunnel walls, on the fence's line (#813) ----------------------------
  // Solid from the ground to the road bed, the face exactly where the model's
  // is; between the parapets (a parapet's own collider covers the masonry
  // under it).
  const tunnelHalf = BRIDGE_WALL_THICKNESS / 2;
  for (const side of [1, -1] as const) {
    for (let k = 0; k < TUNNEL_WALL_PIECES; k += 1) {
      const c0 = -roadHalf + (2 * roadHalf * k) / TUNNEL_WALL_PIECES;
      const c1 = -roadHalf + (2 * roadHalf * (k + 1)) / TUNNEL_WALL_PIECES;
      const a0 = side * (wallAt(c0, side) + tunnelHalf);
      const a1 = side * (wallAt(c1, side) + tunnelHalf);
      const p1 = frame.worldAt(a0, c0, shift);
      const p2 = frame.worldAt(a1, c1, shift);
      let top = Infinity;
      for (const [a, c] of [
        [a0 - side * tunnelHalf, c0],
        [a1 - side * tunnelHalf, c1],
        [a0 + side * tunnelHalf, c0],
        [a1 + side * tunnelHalf, c1],
      ] as const) {
        const p = frame.worldAt(a, c, shift);
        top = Math.min(top, shape.roadBedY(p.x, p.z, a));
      }
      walls.push({ kind: 'bridge abutment', x1: p1.x, z1: p1.z, x2: p2.x, z2: p2.z, halfThickness: tunnelHalf, topHeight: top, topHeightEnd: top, base: -Infinity });
    }
  }

  // --- the vault over the opening ----------------------------------------------
  const vaults: BridgeVault[] = [];
  let openNeg = 0;
  let openPos = 0;
  for (let k = 0; k <= 8; k += 1) {
    const c = -halfAcross + (2 * halfAcross * k) / 8;
    openNeg = Math.max(openNeg, wallAt(c, -1));
    openPos = Math.max(openPos, wallAt(c, 1));
  }
  for (let a0 = -openNeg; a0 < openPos - 1e-6; a0 += TUNNEL_CUT) {
    const a1 = Math.min(openPos, a0 + TUNNEL_CUT);
    const c = frame.worldAt((a0 + a1) / 2, 0, shift);
    const e = frame.worldAt((a0 + a1) / 2, 1, shift);
    let base = Infinity;
    let top = Infinity;
    for (const u of [a0, (a0 + a1) / 2, a1]) {
      for (const across of [-halfAcross, 0, halfAcross]) {
        const p = frame.worldAt(u, across, shift);
        base = Math.min(base, shape.soffitY(p.x, p.z, u));
        top = Math.min(top, shape.roadBedY(p.x, p.z, u));
      }
    }
    if (!(top > base)) continue;
    vaults.push({ kind: 'bridge arch', cx: c.x, cz: c.z, halfX: halfAcross, halfZ: (a1 - a0) / 2, yaw: Math.atan2(e.z - c.z, e.x - c.x), top, base });
  }

  // --- the drawn outline, in plan ------------------------------------------------
  // The masonry's outer faces as the bend draws them, so the paving is lifted
  // exactly where there is stone under it.
  const outline: [number, number][] = [];
  const edge = bend.outline();
  for (const p of edge.plus) outline.push([p.x, p.z]);
  for (let i = edge.minus.length - 1; i >= 0; i -= 1) outline.push([(edge.minus[i] as { x: number }).x, (edge.minus[i] as { z: number }).z]);
  const insideDrawnStone = (x: number, z: number): boolean => {
    let inside = false;
    for (let i = 0, j = outline.length - 1; i < outline.length; j = i, i += 1) {
      const [xi, zi] = outline[i] as [number, number];
      const [xj, zj] = outline[j] as [number, number];
      if (zi > z !== zj > z && x < ((xj - xi) * (z - zi)) / (zj - zi) + xi) inside = !inside;
    }
    return inside;
  };
  const origin0 = frame.worldAt(0, 0, shift);
  const pavingReachSq = (Math.max(lengthPos, lengthNeg) + roadHalf + PATH_KERB_OVERHANG + PATH_CARRIER_SLACK + 4) ** 2;

  const platform: MovingPlatform = {
    surfaceY: shape.crownY,
    covers: (x: number, z: number): boolean => {
      const projected = frame.project(x, z, shift);
      if (Math.abs(projected.across) > roadHalf) return false;
      const length = projected.along >= 0 ? lengthPos : lengthNeg;
      return Math.abs(projected.along) <= length;
    },
    surfaceYAt: shape.heightAt,
  };

  const bridge: Bridge = {
    deckY: shape.crownY,
    bend,
    covers: (x: number, z: number): boolean => footprint.covers(x, z),
    deckCovers: (x: number, z: number, margin = 0): boolean => {
      const projected = frame.project(x, z, shift);
      return Math.abs(projected.along) <= DECK_HALF_LENGTH + margin && Math.abs(projected.across) <= walkHalf + margin;
    },
    footprintNear: (x: number, z: number, margin: number): boolean => footprint.covers(x, z, margin + (halfAcross - walkHalf)),
    heightAt: shape.heightAt,
    pavingHeightAt: (x: number, z: number): number | null => {
      if ((x - origin0.x) ** 2 + (z - origin0.z) ** 2 > pavingReachSq) return null;
      if (!insideDrawnStone(x, z)) return null;
      return shape.heightAt(x, z);
    },
    soffitYAt: (x: number, z: number): number | null => {
      const projected = frame.project(x, z, shift);
      if (Math.abs(projected.across) > halfAcross) return null;
      if (!inOpening(projected.along, projected.across)) return null;
      return shape.soffitY(x, z, projected.along);
    },
  };

  return { bridge, platform, walls, vaults, group: bridgeGroup };
}
