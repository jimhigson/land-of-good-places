import { terrainHeight } from '../terrain';
import { BufferAttribute, BufferGeometry, Group, Mesh } from 'three';
import { ModelFade } from '../../art/style/modelFade';
import type { WarmVariant } from '../../boot/shaderWarmup';
import type { TrainRoute } from './route';
import type { LevelCrossing } from './crossings';
import {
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
import { arrive } from '../../core/arrivals';
import { PATH_CARRIER_SLACK, PATH_KERB_OVERHANG } from '../../core/constants';
import { inSlices, type Slices } from '../../core/slices';
import {
  ARCH_SPAN_HALF,
  PLANET_GROUND,
  bridgeShape,
  parapetLineOf,
  type BridgeShape,
} from './bridgeShape';
import { bendGeometry, bendInSlices, bridgeBend, type BridgeBend } from './bridgeDeform';
import {
  BRIDGE_NEAR_GLB,
  bridgeShellFarMaterial,
  bridgeShellFarModel,
  bridgeShellMaterial,
  bridgeShellModel,
  bridgeShellModelInSlices,
  bridgeShellMaterialToCome,
  type BridgeStones,
  bridgeStonesDrawn,
} from '../../art/models/bridgeShell';
import { addBridgeLevels } from './bridgeLod';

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
 *   crossing's own tangent plane, clearing the train by `TRAIN_CLEARANCE_Y`,
 *   its side walls square across the path at `ARCH_SPAN_HALF` either side of
 *   the crown.
 * - **The road a child sees is the park's own path**: `pathGraph.ts` drapes
 *   its one ribbon over {@link Bridge.pavingHeightAt}, and the masonry keeps a
 *   road bed `BRIDGE_ROAD_BED_DROP` below it.
 * - **The fence runs on through the tunnel**, at its own knee height.
 *
 * ## Solid as drawn
 *
 * The bent model is the bridge's solid, triangle for triangle (`ParkTrain`:
 * `physics.solid(shell, 'mesh', …)`): the deck and ramps she walks, the
 * parapets beside her, the masonry round the tunnel and the tunnel itself
 * open, so what she bumps and stands on is what is drawn.
 */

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
  /** Every bridge's drawn model, bent onto its crossing: deck, ramps, parapets, arch and abutments in one mesh. */
  readonly solids: readonly Mesh[];
  /** Takes every bridge out of the level-of-detail choice (`bridgeLod.ts`) — for the train's `dispose`. */
  readonly forgetLevels: () => void;
}

/**
 * The highest bridge surface over `(x, z)`, or `null` off every bridge.
 * See the old geometry's note (issue #116): two close crossings can both
 * cover a point, and every consumer must agree on "highest surface wins",
 * as a ray down through the physics world does. The single owner both `World.ts` and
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
  _route: TrainRoute,
  crossings: readonly LevelCrossing[],
  real: RealWorldQuery,
): BuiltBridges {
  const group = new Group();
  group.name = 'railway-bridges';
  const bridges: Bridge[] = [];
  const solids: Mesh[] = [];
  const forget: (() => void)[] = [];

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
    const built = buildOneBridge(crossing, footprint);
    bridges.push(built.bridge);
    solids.push(built.solid);
    forget.push(built.forgetLevels);
    group.add(built.group);
  }

  const forgetLevels = (): void => {
    for (const f of forget.splice(0)) f();
  };
  return { group, bridges, solids, forgetLevels };
}

interface OneBridge {
  readonly bridge: Bridge;
  readonly solid: Mesh;
  readonly group: Group;
  readonly forgetLevels: () => void;
}

/** One crossing's bend: its shape on the planet. */
export function bendForCrossing(footprint: BridgeFootprint): BridgeBend {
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
  return bridgeBend(shape);
}

/** The stones up close bent onto a bridge, a bit at a time, and their pictures with them; `null` if the park has gone meanwhile. */
function* laidLater(stones: BridgeStones, bend: BridgeBend, gone: () => boolean): Slices<BufferGeometry | null> {
  if (gone()) return null;
  const geometry = yield* bendInSlices(yield* bridgeShellModelInSlices(stones), bend);
  if (!gone()) return geometry;
  geometry.dispose();
  return null;
}

/**
 * **What the park's warm-up makes for the stones that come after it**
 * (`Game.parkWarmup`), so that no shader is made for them once she is walking:
 * theirs, and that of the far level as it dissolves off them. Nothing if they
 * are here already.
 */
export function stonesToCome(): readonly WarmVariant[] {
  if (BRIDGE_NEAR_GLB.loaded) return [];
  const one = new BufferGeometry();
  for (const [name, size] of [['position', 3], ['normal', 3], ['color', 3], ['uv', 2]] as const) one.setAttribute(name, new BufferAttribute(new Float32Array(3 * size), size));
  const far = new Mesh(one, bridgeShellFarMaterial());
  const fade = new ModelFade(far, undefined, true);
  return [{ name: "the bridges' stones to come", roots: [new Mesh(one, bridgeShellMaterialToCome()), far], during: (fn) => fade.during(fn) }];
}

function buildOneBridge(crossing: LevelCrossing, footprint: BridgeFootprint): OneBridge {
  const bend = bendForCrossing(footprint);
  const shape: BridgeShape = bend.shape;
  const { frame, shift, halfAcross, roadHalf, lengthNeg, lengthPos } = shape;
  const { walkHalf } = footprint;
  const soffitRiseAt = (alongAbs: number): number => shape.arch.soffitAt(alongAbs);

  // --- the mesh: the one model, bent -----------------------------------------
  const bridgeGroup = new Group();
  // The same name the invariants find this crossing's own group under.
  bridgeGroup.name = bridgeGroupName(crossing.railDistance);
  // First its far level: drawn instead of the model up close once the bridge is
  // small in the picture (`bridgeLod.ts`), and for as long as that is all there
  // is. It is what the bridge is solid as, too: the stones up close stand
  // nowhere more than a centimetre outside it.
  const far = new Mesh(bendGeometry(bridgeShellFarModel(), bend), bridgeShellFarMaterial());
  far.name = 'shell-far';
  far.castShadow = true;
  far.receiveShadow = true;
  bridgeGroup.add(far);
  far.userData['shownAlone'] = { set: bridgeGroup.name, member: 'far' };
  const levels = addBridgeLevels(far);
  let gone = false;
  const forgetLevels = (): void => {
    gone = true;
    levels.forget();
  };
  // And its stones up close, bent the same way. Never both at once, which the
  // coplanar sweep — blind to `visible` — is told (`shownAlone`).
  const stonesUpClose = (stones: BridgeStones, geometry: BufferGeometry): Mesh => {
    const shell = new Mesh(geometry, bridgeShellMaterial(stones));
    shell.name = 'shell';
    shell.castShadow = true;
    shell.receiveShadow = true;
    shell.userData['shownAlone'] = { set: bridgeGroup.name, member: 'near' };
    bridgeGroup.add(shell);
    return shell;
  };
  const here = BRIDGE_NEAR_GLB.loaded;
  if (here) levels.nearIsHere(stonesUpClose(here, bendGeometry(bridgeShellModel(here), bend)));
  else {
    BRIDGE_NEAR_GLB.whenHere((stones) => {
      void inSlices(laidLater(stones, bend, () => gone)).then((geometry) => {
        if (!geometry) return;
        const shell = stonesUpClose(stones, geometry);
        arrive(shell, { inPlaceOf: far, when: () => bridgeStonesDrawn(stones), then: () => levels.nearIsHere(shell) });
      });
    });
  }

  // --- the paving's lift ----------------------------------------------------
  const line = parapetLineOf(shape);
  // Bounding circle for `pavingHeightAt`'s cheap reject, about the crossing
  // point: the longer ramp, the road's own half-width and the kerb's
  // overhang, plus the spine's own deviation cap (`bridgeSpine.ts`) since a
  // curved frame's far foot is not on the straight axis. Generous on
  // purpose — it only ever has to *contain* the footprint, and `covers`
  // below is what actually decides.
  const pavingReachSq = (Math.max(lengthPos, lengthNeg) + roadHalf + PATH_KERB_OVERHANG + PATH_CARRIER_SLACK + 4) ** 2;
  const origin0 = frame.worldAt(0, 0, shift);
  // **The masonry's outer faces in plan**, a point each side at every ring of
  // the parapet line, straight between: the stone the paving is lifted over.
  // Asking the analytic frame (`footprint.covers`, an `across` measured on a
  // curved spine) instead left the paving hanging past the stone on the
  // outside of a curve — 0.371 m on a 22 m bridge, 0.513 m on a 36.7 m one.
  // Even-odd ray crossing over the ring points down one side and back up the
  // other.
  const outline: [number, number][] = [];
  for (const ring of line.rings) {
    const p = frame.worldAt(ring.along, halfAcross, shift);
    outline.push([p.x, p.z]);
  }
  for (let i = line.rings.length - 1; i >= 0; i -= 1) {
    const p = frame.worldAt((line.rings[i] as (typeof line.rings)[number]).along, -halfAcross, shift);
    outline.push([p.x, p.z]);
  }
  const insideDrawnStone = (x: number, z: number): boolean => {
    let inside = false;
    for (let i = 0, j = outline.length - 1; i < outline.length; j = i, i += 1) {
      const [xi, zi] = outline[i] as [number, number];
      const [xj, zj] = outline[j] as [number, number];
      if (zi > z !== zj > z && x < ((xj - xi) * (z - zi)) / (zj - zi) + xi) inside = !inside;
    }
    return inside;
  };

  const bridge: Bridge = {
    deckY: shape.crownY,
    bend,
    covers: (x: number, z: number): boolean => footprint.covers(x, z),
    deckCovers: (x: number, z: number, margin = 0): boolean => {
      const projected = frame.project(x, z, shift);
      return Math.abs(projected.along) <= DECK_HALF_LENGTH + margin && Math.abs(projected.across) <= walkHalf + margin;
    },
    // Pads from the real masonry edge, not the standable extent `covers`
    // reports — the difference is the parapet's own width plus the body
    // margin `walkHalf` already subtracted.
    footprintNear: (x: number, z: number, margin: number): boolean => footprint.covers(x, z, margin + (halfAcross - walkHalf)),
    heightAt: shape.heightAt,
    pavingHeightAt: (x: number, z: number): number | null => {
      // Cheap circle reject first: `SpineFrame.project` walks the whole
      // resampled spine, and this is asked once per vertex of the park's
      // entire path mesh at boot.
      if ((x - origin0.x) ** 2 + (z - origin0.z) ** 2 > pavingReachSq) return null;
      if (!insideDrawnStone(x, z)) return null;
      // At a ramp's foot the ground may roll up past the last of the hump.
      return Math.max(shape.heightAt(x, z), terrainHeight(x, z));
    },
    soffitYAt: (x: number, z: number): number | null => {
      const projected = frame.project(x, z, shift);
      // Past the arch mouth along the spine, or outside the masonry across
      // it, there is no tunnel here — solid abutment, or open park.
      if (Math.abs(projected.along) >= ARCH_SPAN_HALF) return null;
      if (Math.abs(projected.across) > halfAcross) return null;
      // `tangentY`, not `worldYAtAltitude`: the arch is the rigid part of a
      // bridge, flat in the crossing's own tangent frame and tilted in world
      // `y`, and this must convert it back exactly the way the bend that drew
      // it did.
      return shape.tangentY(x, z, soffitRiseAt(Math.abs(projected.along)));
    },
  };

  return { bridge, solid: far, group: bridgeGroup, forgetLevels };
}
