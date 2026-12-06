import {
  BoxGeometry,
  BufferAttribute,
  BufferGeometry,
  Group,
  Matrix4,
  Mesh,
  Quaternion,
  Vector3,
  type Material,
} from 'three';
import type { TrainRoute } from './route';
import type { LevelCrossing } from './crossings';
import {
  BRIDGE_DECK_DEPTH,
  BRIDGE_DECK_SLAB,
  BRIDGE_RISE,
  BRIDGE_ROAD_BED_DROP,
  FENCE_HALF_THICKNESS,
  FENCE_OFFSET,
  FENCE_RAIL_TOP,
} from './clearance';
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
import { TRACK_CLEARANCE } from './route';
import { BUILDING_STEP_UP, PATH_CARRIER_SLACK, PATH_KERB_OVERHANG } from '../../core/constants';
import { planetRadiusAt, terrainHeight, upAt, yAtAltitude, yAtRadius } from '../terrain';
import { Geo, altitude, scratchGeo, worldYAtAltitude } from '../geo';
import { PALETTE } from '../../core/palette';
import { archStoneTexture, pinkStoneTexture } from '../../core/textures';
import { toonMaterial } from '../../art/style/materials';
import {
  ARCH_CROWN_DIP,
  type ArchCurve,
  archCurve,
  buildCopingRun,
  buildVoussoirRing,
  haunchRadius,
  voussoirLayout,
} from './bridgeStonework';
import { COPING_HEIGHT, COPING_SINK, VOUSSOIR_TAPER_RADIUS } from '../../art/models/bridgeStones';
import type { MovingPlatform } from '../building/surfaces';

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
 * Hump-back masonry bridges over the railway (issue #116, Decision 8;
 * reworked to Jim's 2026-08-23 feedback against a reference photo of a real
 * model-railway humpback bridge kit).
 *
 * The family's ruling of 28 July is that a path crosses the railway on a
 * bridge, never a level crossing. `world/train/crossings.ts` finds every
 * place a drawn path meets the solved rail loop — this module is only about
 * what gets *built* there, and what gets built is now a genuine humpback
 * bridge:
 *
 * - **The road surface is one smooth, continuous hump** — no flat deck, no
 *   stepped ramp treads. The path's own surface rises into a gentle hill
 *   and comes back down ({@link surfaceProfile}, a smooth curve with
 *   zero slope at the crown and both feet), so walking it reads as "the
 *   path goes up and over", never "stairs, platform, stairs".
 * - **Exactly as wide as the path it carries** — `roadHalf` is the drawn
 *   path's own `pathHalfWidth` (`crossings.ts` reads it off the paving
 *   samples), with only the masonry parapet walls outside it. The old
 *   geometry keyed its width off `halfGap` (a fence-gap length measured
 *   along the *rail*) and shipped 12.9–15.8 m decks over ~4 m paths.
 * - **It follows the path's own curve** — every mesh, collider and height
 *   answer goes through the crossing's `SpineFrame`
 *   (`bridgeSpine.ts`), which walks the drawn centreline instead of
 *   forcing a straight line.
 * - **A real arched stone tunnel underneath** — the masonry mass carries a
 *   genuine opening over the rail corridor: short abutment walls and a
 *   **three-centred arch**, continuously curved from crown to springing
 *   (`bridgeStonework.ts`, the one owner of that shape), whose soffit
 *   clears the train and its riders by the same `TRAIN_CLEARANCE_Y`
 *   everything else respects. It replaced a flat crown span with
 *   quarter-round haunches, which had a tangent break at the join and read
 *   flat from the mouth — Jim, 2026-08-29: *"a genuine arch-shaped
 *   tunnel"*. The soffit is one continuous surface swept
 *   along the frame by {@link buildShellGeometry}; an invisible `deck`
 *   marker mesh at the same height is all `test/procgen/invariants.ts`
 *   needs to measure the built clearance (`Box3`/`getObjectByName` both
 *   ignore `.visible`), so there is nothing drawn twice and no seam
 *   between two meshes claiming the same span (see that function's own
 *   note — this used to be a separate, rigidly-transformed box, and Jim's
 *   2026-08-24 "there's still a big hole in the mesh" was daylight through
 *   the gap it opened on a curving spine). Nothing else of the bridge
 *   enters the swept rail corridor: the
 *   old geometry stood two support beams *across the track* (they ran the
 *   deck's full length at its outer edges — i.e. down the rail line either
 *   side of the crossing), which is the "walls covering the train track"
 *   bug of the same feedback round.
 * - **Pink stone, the park's own** — `pinkStoneTexture`/`PALETTE.stonePink`
 *   exactly as the garden walls and the rail fence already use, never a
 *   new colour.
 * - **A modelled voussoir ring frames each mouth, and modelled coping caps
 *   both parapets** — real geometry from `art/blend/bridgeStones.blend`, not
 *   a painted stripe. Jim, 2026-08-24, asked for *"a texture giving arch
 *   stones around the tunnel"*; on 2026-08-29, looking at it, he asked
 *   instead for *"modelled stoneworks (not just textures) around the tops of
 *   the walls"* and *"modelled archway masonry around its edge"*. A texture
 *   contributes nothing to a silhouette, and a silhouette is most of what a
 *   six-year-old reads a stone bridge by. `archStoneTexture` stays on the
 *   soffit *inside* the tunnel, where it is the coursing of the barrel
 *   rather than a stand-in for the ring.
 *
 * ## The road a child sees is the park's own path, not a second surface
 *
 * Jim, 2026-08-24: *"the 'floor' on the bridge should be the normal path
 * texture — it should read as a continuous path that goes over a bridge."*
 * It now literally is the same surface: `pathGraph.ts` draws ONE sandy
 * ribbon and ONE cream kerb for the whole park, and
 * `drapePathsOverBridges` lifts the stretch of that ribbon a bridge
 * carries onto {@link Bridge.pavingHeightAt} instead of the terrain. So
 * there is no bridge-deck material, no second set of UVs and no seam to
 * keep in step — the texture, the tiling and the kerb are the same mesh
 * they are a metre before the ramp foot (CLAUDE.md's "one surface, one
 * texture", the same fix the hood faces got).
 *
 * That also closes the old ribbon-through-the-tunnel bug: paths are drawn
 * before the train exists, so the ground ribbon used to drape straight
 * down through the arch while the bridge stood over it. Nothing here
 * moved; the ribbon did.
 *
 * The masonry keeps a road *bed* — the swept shell's own top surface —
 * `BRIDGE_ROAD_BED_DROP` below the walkable height, exactly the way the
 * terrain sits below the paving it carries everywhere else in the park.
 *
 * ## Walkability: one height-varying platform, not stacked treads
 *
 * `WalkSurfaces` asks a registered `MovingPlatform` where its top is; the
 * old ramps were dozens of small flat platforms (the hotel-stair idiom).
 * The hump is instead ONE platform per bridge whose `surfaceYAt` answers
 * the smooth profile — `building/surfaces.ts` grew that optional method
 * for exactly this. `NavGrid` needs nothing new: a bridge cell already
 * takes its single level from the sampler, which now reads the smooth
 * height.
 *
 * ## The fence runs on through the tunnel
 *
 * The rail fence (`fence.ts`) runs on beneath every bridge at its own knee
 * height, solid as it is drawn, and the closure the router keeps off the
 * track keeps its seam just under the *local* road surface (not one flat
 * deck height — the hump's surface at the fence line is what a walker's
 * feet are actually at there).
 *
 * ## Parapets are walls, the tunnel is a tunnel, and both are solid as drawn
 *
 * Each side wall (spandrel + parapet, one visual piece) gets real collision
 * for its whole length, its top the drawn coping — so nobody walks through
 * the masonry from the lawn and nobody steps off the hump into the air over
 * the train, CLAUDE.md's "anything that looks solid must be solid". Beside
 * the bridge it stands from the ground; **over the tunnel's opening it is the
 * arch's face and stands on the soffit**, so the opening is open (Jim, 19 Oct
 * 2026: *"they should have a modelled tunnel"*). The line is hers to walk
 * since that day — she may hop its fence, and the train stops for her — so
 * the tunnel is modelled as drawn: the vault over the opening is solid from
 * the soffit up to the road bed, slice by slice along the arch's curve, and
 * each abutment is solid at its inner face (`ARCH_SPAN_HALF`). She walks the
 * line under the bridge as the train runs it; where the haunch comes lower
 * than her head it bumps her, and nothing lets her into the masonry
 * (`check:solids` clause 12 walks every tunnel both ways). Between each fence
 * and its abutment a plinth fills what was a slot she could wedge in
 * (`buildPlinths`, issue #813).
 */

/** How high the parapet stands above the local road surface. Low enough
 * never to hide a walking child (GAME_DESIGN.md's "a small bridge does not
 * obscure a player walking on it"), high enough to read as a real stone
 * parapet rather than a kerb. */
export const PARAPET_HEIGHT = 0.72;

/**
 * The hump height (above the local ground beside it) below which the
 * parapet tapers away — `BUILDING_STEP_UP`: below one step, the hump's
 * edge is an ordinary kerb a walker can step off, exactly like every other
 * path edge in the park, and a wing wall there does active harm. Found
 * live on the canonical seed, first full build of this geometry: the ramp
 * feet meet ordinary path junctions (the crossing leg merges into the
 * network right past each foot, `paths.ts` promises nothing further out),
 * and full-length parapets walled the junction off — 39 poiGraph
 * waypoints, the whole strip south of the rail, stranded behind a wing
 * wall standing 0.72 m over a hump that was itself barely ankle height.
 * Above one step the drop is a real fall onto (eventually) the fenced
 * rail corridor, and the parapet is load-bearing safety — so the taper is
 * tied to the game's own step, never a styling choice.
 */
const PARAPET_MIN_HUMP = BUILDING_STEP_UP;

/**
 * The hump height at which the parapet has tapered away to **nothing at all**
 * — the bottom of {@link parapetHeightFor}'s taper window.
 *
 * Named rather than left as a literal inside that function because anything
 * asking "is a parapet supposed to be standing here?" has to ask the same
 * question the geometry answers, and there is exactly one right answer. The
 * see-through probe (`scripts/measure-bridge-parapet.mts`) and #489's invariant
 * both ask: below this the wall is deliberately absent, and counting its
 * absence as a hole would be a check failing on correct geometry.
 */
export const PARAPET_GONE_HUMP = 0.25;

/** How the visible parapet fades out as the hump shrinks toward the taper
 * threshold — full height at {@link PARAPET_MIN_HUMP} (where its collision
 * wall also starts existing), gone by ankle height. One owner for the
 * shell geometry so the drawn wall and the collider agree about where a
 * parapet is. */
function parapetHeightFor(humpHeight: number): number {
  // Taper to nothing at the feet, where the hump is barely above the ground
  // and a wall would sever the path junctions the ramps land in.
  const t = (humpHeight - PARAPET_GONE_HUMP) / (PARAPET_MIN_HUMP - PARAPET_GONE_HUMP);
  const taper = t < 0 ? 0 : t > 1 ? 1 : t;
  // …and grow with how high the hump stands, so the parapet's own top line
  // arcs *above* the road's profile instead of running parallel to it.
  const arc = clamp01(humpHeight / BRIDGE_RISE);
  return (PARAPET_HEIGHT + PARAPET_CROWN_LIFT * arc) * taper;
}

/**
 * **How much taller the parapet stands at the crown than at the feet — the
 * pronounced hump, put where it costs nothing.**
 *
 * Jim, 2026-08-29, asked for *"a more pronounced 'hump' shape to the bridge"*.
 * The obvious way to give him one is to arc the road, and the Engineer's
 * measurement of the 40%-shorter bridge says that is exactly what cannot be
 * done: a sprinting child at the intended blend already rises past
 * `BUILDING_STEP_UP` in one clamped frame and falls through the deck (issue
 * #358). Arcing the *drawn* road above the *walkable* one is refused for a
 * different and better reason — CLAUDE.md's "anything that looks solid must be
 * solid" — because a child on the crown would sink into stone she can see.
 *
 * But **the hump a player reads from beside a bridge is the parapet top line
 * and the coping on it, and nothing walks on those.** So they get the arc and
 * the road does not. Nothing walkable is misrepresented: the road surface, the
 * platform and the collider all still answer the same profile they always did.
 *
 * **Keyed on the hump's own height, not on distance along the ramp.** Those are
 * near enough the same thing on level ground and are not the same thing at all
 * on a slope, where a fraction-along-the-ramp arc would lift the parapet just
 * as high over a stretch where the bridge is barely off the ground. It also
 * means the arc tracks `HUMP_BLEND` for free: when issue #358 lands and the
 * blend goes back to 0.25, the top line follows the new road shape without
 * anyone remembering to retune this.
 *
 * **Why 0.45 and not more.** GAME_DESIGN.md: a small bridge does not obscure a
 * player walking on it. At the crown this stands the coping's top
 * `PARAPET_HEIGHT + this + COPING_STAND` = 1.37 m over the road. The park's
 * camera looks down at about 45°, so a sight line grazing the near parapet has
 * fallen 1.9 m — the road's own half-width — by the time it reaches her, i.e.
 * below the road: she is not occluded at all from the game's own view. In a
 * pure side elevation half a metre of a 1.86 m child still stands clear above
 * the coping, which is what a child on a real humpback bridge looks like.
 * Going much past this starts eating her from the game's camera too.
 */
export const PARAPET_CROWN_LIFT = 0.45;

/**
 * Half-span (along the path) of the arch's flat crown — the stretch of
 * soffit that must clear the train at full height, and the extent of the
 * mesh named `deck` the invariants measure. The train's own swept
 * half-width (`TRACK_CLEARANCE`) plus a stride, so a slightly oblique or
 * gently curving rail line under the bridge still keeps every part of the
 * train under the full-height crown.
 */
export const ARCH_CLEAR_HALF = TRACK_CLEARANCE + 0.5;

/** Half-span (along the path) of the whole arch opening — abutment inner
 * faces stand here, solid from the ground (`BridgeVault`). `DECK_HALF_LENGTH`
 * clears both fence lines with margin (its own doc), so the whole fenced
 * corridor runs through the tunnel.
 *
 * That leaves a slot between each fence and its abutment, 1.2 m less the
 * fence's half-thickness on a square crossing (0.73 to 1.23 m on oblique and
 * curving ones), narrower than she is. This comment once said the haunch over
 * the slot bumps her head and keeps her out. It does not: where her middle
 * can be, the vault is more than 3 m up. A hop back over the fence from the
 * line brought her down in the slot, wedged between the rail and the face
 * (issue #813). The slot is filled by a plinth (`buildPlinths`), and the
 * procgen invariant `aChildNeverWedgesBetweenTheFenceAndABridgeAbutment`
 * drops her into it on every park. */
export const ARCH_SPAN_HALF = DECK_HALF_LENGTH;

/**
 * The authored voussoir is cut as a wedge for one particular ring radius
 * (`bridgeStones.ts`'s `VOUSSOIR_TAPER_RADIUS`); the arch this module builds
 * derives its own haunch radius from the two spans above. They have to be the
 * same number, and a comment saying so is not a mechanism — so it is checked,
 * once, at module load, and says which number moved.
 */
const authoredRadius = haunchRadius(ARCH_CLEAR_HALF, ARCH_SPAN_HALF);
if (Math.abs(authoredRadius - VOUSSOIR_TAPER_RADIUS) > 0.005) {
  throw new Error(
    `bridges: the arch's haunch radius is ${authoredRadius.toFixed(3)} m but the ` +
      `voussoir in the kit is cut for ${VOUSSOIR_TAPER_RADIUS} m. Set ` +
      `VOUSSOIR_TAPER_RADIUS in src/art/models/bridgeStones.ts to ` +
      `${authoredRadius.toFixed(3)} and re-run \`npm run blend:bridge-stones\`.`,
  );
}

/**
 * Safety margin added on top of the worst (highest) ground sampled across
 * the crown's own footprint, before it counts as clearing
 * {@link BRIDGE_RISE}.
 *
 * **Sampling error, not a guess at the terrain.** The old note here read
 * *"a route can cross the rail anywhere across the corridor, and the
 * terrain wanders (~1.4 m park-wide), so the crown is derived from the
 * worst sampled ground, plus this"* — but the wander is exactly what the
 * worst-sampled figure already answers, so a further 0.15 m was a second,
 * blind allowance for the same thing, and every bridge in the park stood
 * that much taller than it needed to for it. What a margin here *can*
 * honestly cover is the gap between the ground at the points sampled and
 * the highest ground between them, so the sampling below now walks a fixed
 * {@link GROUND_SAMPLE_STEP} pitch instead of five points per axis, and
 * this is that residue.
 *
 * **Measured on the built park rather than assumed** (canonical seed, both
 * bridges' own crown footprints): refining the pitch from the old 0.9 m to
 * 0.3 m moved the worst ground found by **0.0028 m**, and refining it again
 * to 0.05 m moved it a further **0.0018 m** — under half a centimetre in
 * total, on terrain the old note was allowing 0.15 m for. So this leaves an
 * order of magnitude of daylight over everything the sampling can still
 * miss, which is the honest size for it.
 */
const HEIGHT_MARGIN = 0.05;

/** Pitch the ground under a crown's own footprint is sampled at — see
 * {@link HEIGHT_MARGIN}, which is what is left over once this is fine
 * enough that the worst ground found stops moving. */
const GROUND_SAMPLE_STEP = 0.3;

/** Along-axis sampling pitch of the built shell, metres. */
const SHELL_STEP = 0.6;


/**
 * Height of one masonry course on the bridge's outer flank.
 *
 * Chunky, and deliberately larger than the coursing `pinkStoneTexture` paints
 * on the same wall: this is geometry, and geometry that reads at the distance
 * the texture already covers would only be a second, more expensive copy of
 * it. What the texture cannot do is survive into a silhouette or catch a
 * shadow, and at 0.7 m a course does both from right across the park.
 */
export const COURSE_HEIGHT = 0.7;

/**
 * How far alternate courses are recessed **inward** from the wall's own outer
 * face. Inward is not an aesthetic choice: `halfAcross` is the width the
 * footprint search proved clear, so the wall may get thinner than it but never
 * fatter.
 */
export const COURSE_RECESS = 0.06;

/**
 * **A course boundary this close under a ring's own wall top is that wall
 * top** — the ladder snaps to it, so no sliver of a course is ever laid at
 * the top of a wall.
 *
 * The coursing is one ladder per bridge, struck from `highestTop` — the
 * tallest wall top anywhere on it. Every *other* ring's wall top therefore
 * falls at an arbitrary point between two rungs, and the topmost course there
 * is clamped to whatever is left: a stone of any height from zero to a full
 * `COURSE_HEIGHT`, decided by nothing but where the ladder happened to land.
 * Where that leftover is a hair, the reveal under it is a horizontal shelf a
 * hair below the `wallTop` cap, in the cap's plane to within the depth buffer's
 * ability to tell them apart — 0.052 m² of it on pool seed 326's `bridge-0.0`,
 * 7.6 mm under the cap, found by `check:coplanar` the day the sphere ground
 * moved the terrain under these walls.
 *
 * **This is deliberately not another threshold on the reveal-deletion clause
 * below, and the measurement is why.** Instrumented across all ten pool seeds,
 * 16856 reveals, 3372 of them where no coping stone is laid, the height of the
 * course above the reveal comes out as a *continuum* — 2723 at exactly zero (a
 * course collapsed clean onto the wall top), then 1 in 4–7 mm, 3 in 7–10 mm, 5
 * in 10–20 mm, 13 in 20–40 mm, 14 in 40–60 mm, and on up through 206 between
 * 0.4 and 0.7 m. The two populations that clause's own comment separated ("the
 * strays sat 16–77 mm below the wall top, a reveal actually fighting the cap
 * sits 1.5 mm under it") **no longer have a gap between them**, so no line
 * drawn through them is a measurement — it is a number tuned to today's park.
 * Two such lines were tried and rejected on the numbers: making the clause an
 * OR over the ring pair would newly delete 82 reveals whose other end is a real
 * ledge up to 0.549 m tall, and raising its sink to `COURSE_RECESS` would delete
 * 35 more with open slots up to 60 mm — both of them reopening the see-through
 * holes #489 was reported for.
 *
 * Snapping the ladder instead removes the sliver rather than arguing about it.
 * The leftover course collapses to nothing, so the existing clause deletes its
 * reveal by the rule it already had; the course *below* grows to reach the wall
 * top, so the wall stays closed and no slot is opened. That makes this number
 * benign in both directions — too large and a course reads up to 9% taller than
 * its neighbours, too small and the seam comes back — which is exactly what a
 * threshold on the deletion clause could not be.
 *
 * `COURSE_RECESS` is the size to use, and it is the same argument the
 * `revealInGround` clause below already makes for the same constant: a shelf
 * standing less than its own depth out of anything is not reading as masonry to
 * anybody. A stone shallower than the reveal beneath it is deep is not a course;
 * it is where the ladder fell.
 */
function snapToWallTop(level: number, topY: number): number {
  return level < topY && topY - level < COURSE_RECESS ? topY : level;
}

/** Pitch of the parapet collision-wall segments, metres. */
const WALL_SEGMENT = 2.0;
/** How finely the tunnel's masonry follows the arch: the vault's slices, and the side walls' pieces over the opening, metres. */
const TUNNEL_CUT = 0.2;
/** How deep an abutment's inner face is modelled into the masonry behind it, metres. */
const ABUTMENT_FACE = 0.3;

/**
 * Built on first use, never at module load: `pinkStoneTexture` paints a
 * real 2D canvas, and this module is imported (via the train's own leaf
 * chain) by Node check scripts that never install the headless-canvas shim
 * and never build a bridge — a module-level call broke `check:space-night`
 * with `document is not defined` without a single bridge being asked for.
 */
let materialsCache: { stone: Material; archStone: Material; coping: Material } | null = null;
function bridgeMaterials(): { stone: Material; archStone: Material; coping: Material } {
  if (!materialsCache) {
    materialsCache = {
      stone: toonMaterial(0xffffff, { map: pinkStoneTexture(1, 1) }),
      // The voussoir ring — see `archStoneTexture`'s own header. Same `(1,
      // 1)` non-repeat as `stone`: the soffit's own UVs (`u` = along/
      // `TEXTURE_METRES`) are what tiles it, exactly as they tile the wall.
      archStone: toonMaterial(0xffffff, { map: archStoneTexture(1, 1) }),
      coping: toonMaterial(PALETTE.stonePinkLight),
    };
  }
  return materialsCache;
}

/** Metres of masonry per texture tile — sized so a stone course reads at
 * about half a metre, the same chunkiness the garden walls carry. */
const TEXTURE_METRES = 2.4;

/** A wall this module wants registered with `CollisionWorld`, deferred so
 * the caller (`ParkTrain`) controls exactly when colliders are added.
 * Solid from the ground with an ABSOLUTE top: the masonry blocks anyone
 * beside the bridge at ground level, and its top — local road surface plus
 * parapet — stops anyone on the hump stepping over the side. */
export interface BridgeWall {
  readonly x1: number;
  readonly z1: number;
  readonly x2: number;
  readonly z2: number;
  /**
   * Absolute world height of the parapet's top over `(x1, z1)`, and over
   * `(x2, z2)`: the drawn top runs from one to the other (`TopSlope`). One
   * height for the whole 2 m segment was the higher end's, and on a ramp's
   * taper that stood the solid's top 0.57 m over the coping at the segment's
   * middle — the census stood her there, on air.
   */
  readonly topHeight: number;
  readonly topHeightEnd: number;
  /**
   * World height of the wall's foot: `-Infinity`, standing on the ground —
   * except over the tunnel's opening, where it is the arch's own face and
   * stands on the soffit (the lowest of it over the piece), so the line runs
   * on under the bridge as the train does (Jim, 19 Oct 2026: *"they should
   * have a modelled tunnel"*).
   */
  readonly base: number;
}

/**
 * **A filled box of the bridge's masonry, round the tunnel** — a slice of the
 * vault over the opening, from the soffit up to the road bed, or an
 * abutment's inner face, from the ground up — ready for `collision.addBox`.
 */
export interface BridgeVault {
  /** What it is, for the solid's kind: the vault over the opening, an abutment's face, or the plinth at its foot ({@link buildPlinths}). */
  readonly kind: 'bridge arch' | 'bridge abutment' | 'bridge plinth';
  readonly cx: number;
  readonly cz: number;
  /** Half its extent across the bridge (along the line through the tunnel), and along it. */
  readonly halfX: number;
  readonly halfZ: number;
  /** The yaw that turns its local X onto the across direction. */
  readonly yaw: number;
  /** World heights of its top (the road bed) and its foot (the soffit, or `-Infinity`: the ground). */
  readonly top: number;
  readonly base: number;
}

export interface Bridge {
  /** World height of the hump's crown — the highest point of the road. */
  readonly deckY: number;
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
  /**
   * **Does a disc of `radius` at `(x, z)` reach into one of this bridge's
   * plinths, or the fence's run in front of one?** ({@link buildPlinths},
   * issue #813; the run in front is {@link PLINTH_FENCE_REACH}.) `fence.ts`
   * asks it of every railway fence post: such a post is left out, because the
   * plinth's top is a ledge she walks on and a stub of post standing up out of
   * it, or at its edge, is a thing she can neither step onto (too narrow) nor
   * hop under the haunch, which held her against it (seeds 9 and 15). The
   * rail is taken out there too ({@link Bridge.plinthSpans}).
   */
  plinthReaches(x: number, z: number, radius: number): boolean;
  /**
   * **Where the segment from `(ax, az)` to `(bx, bz)` runs along one of this
   * bridge's plinths** — inside it, or in the fence's run in front of it
   * ({@link PLINTH_FENCE_REACH}) — as fractions of the way along it, one
   * `[enter, leave]` per plinth (none if it meets none). `fence.ts` asks it
   * of every bay and takes the rail out there: along a plinth the plinth is
   * the fence (see the note on `buildPlinths`).
   */
  plinthSpans(ax: number, az: number, bx: number, bz: number): [number, number][];
}

export interface BuiltBridges {
  readonly group: Group;
  readonly bridges: readonly Bridge[];
  /** One height-varying platform per bridge, for `WalkSurfaces.addPlatform`. */
  readonly platforms: readonly MovingPlatform[];
  /** Every parapet/spandrel wall, ready for `collision.addWall`. */
  readonly guardRails: readonly BridgeWall[];
  /** Every bridge's tunnel masonry — its vault, its abutments' faces and their plinths — ready for `collision.addBox`. */
  readonly vaults: readonly BridgeVault[];
}

function clamp01(value: number): number {
  return value < 0 ? 0 : value > 1 ? 1 : value;
}

// `HUMP_BLEND` now lives in `bridgeFootprint.ts`, because the footprint
// planner needs it to work out how steep a ramp of a given length really gets
// (see `MAX_RAMP_GRADIENT`) and `bridges.ts` already imports from there — the
// other direction would be a cycle. Re-exported so its many references here
// and in the invariants keep resolving.
export { HUMP_BLEND };

/**
 * Normalised drop of the hump profile: 0 at the crown (`q = 0`), 1 at the
 * foot (`q = 1`), zero slope at both ends, cosine-blended trapezoid slope
 * in between — see {@link HUMP_BLEND}. The ONE owner of the hump's shape.
 */
export function profileDrop(q: number): number {
  const u = clamp01(q);
  const b = HUMP_BLEND;
  const total = 1 - b; // integral of the slope shape over [0, 1]
  let w: number;
  if (u < b) {
    w = u / 2 - (b / (2 * Math.PI)) * Math.sin((Math.PI * u) / b);
  } else if (u <= 1 - b) {
    w = b / 2 + (u - b);
  } else {
    const v = u - (1 - b);
    w = b / 2 + (1 - 2 * b) + v / 2 + (b / (2 * Math.PI)) * Math.sin((Math.PI * v) / b);
  }
  return w / total;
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
  // ground-plane number below, shared with whatever keeps scenery off the
  // hump before it exists (`bridgeKeepout.ts`, the early conservative
  // pass). A `null` entry is a crossing the real, backtracking search found
  // no walkable, collision-clear bridge for at all.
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
    const built = buildOneBridge(crossing, footprint, route);
    bridges.push(built.bridge);
    platforms.push(built.platform);
    guardRails.push(...built.walls);
    vaults.push(...built.vaults);
    group.add(built.group);
  }

  return { group, bridges, platforms, guardRails, vaults };
}

interface OneBridge {
  readonly bridge: Bridge;
  readonly platform: MovingPlatform;
  readonly walls: BridgeWall[];
  readonly vaults: BridgeVault[];
  readonly group: Group;
}

function buildOneBridge(crossing: LevelCrossing, footprint: BridgeFootprint, route: TrainRoute): OneBridge {
  const { frame, shift, halfAcross, roadHalf, walkHalf, rampRunPos, rampRunNeg } = footprint;
  // Asked of `bridgeFootprint.ts` rather than recomputed here: the
  // cross-crossing guard-rail exclusion clamps to this exact figure, and a
  // second copy of the formula is the bug #349 actually was.
  const lengthPos = parapetReachFor(rampRunPos);
  const lengthNeg = parapetReachFor(rampRunNeg);

  // --- the crown height ----------------------------------------------------
  // The worst (highest) ground sampled across the crown's own footprint —
  // any real route may cross the rail anywhere within this corridor, so
  // every point of the crown span has to clear `BRIDGE_RISE` over the worst
  // of it, not just the crossing's own centre point.
  //
  // **Measured as a rise above the crossing's own tangent plane, not as a world
  // `y`.** The crown span is the one genuinely rigid part of a bridge — a flat
  // slab, because the train needs its full height across its whole width — and
  // it is also small enough to be allowed to be rigid: `ARCH_CLEAR_HALF` is
  // 1.80 m, where `geo/Chart.ts`'s own table puts the departure of a flat patch
  // from this planet at **7.4 mm**. That is the declared flat chart this solve
  // works in. The ramps, at 14–18 m, are nowhere near qualifying and are bent
  // instead — see {@link surfaceProfile}.
  //
  // In world `y` this loop measured the planet rather than the ground: over a
  // 3.6 m span at the park's reach the dome alone falls 3.9 m, which is
  // twenty times the terrain wave the worst-case was ever about.
  const crownCentre = frame.worldAt(0, 0, shift);
  const crownCentreGeo = Geo.fromWorld(
    crownCentre.x,
    terrainHeight(crownCentre.x, crownCentre.z),
    crownCentre.z,
  );
  const crownUp = crownCentreGeo.up(new Vector3());
  const crownOrigin = crownCentreGeo.toWorld(new Vector3());
  const sampled = new Vector3();
  /** How far the ground at a plan point stands above the crossing's own
   * tangent plane. The planet cancels; what is left is the terrain wave. */
  const localRise = (x: number, z: number): number =>
    sampled.set(x, terrainHeight(x, z), z).sub(crownOrigin).dot(crownUp);

  /**
   * **World `y` at a plan point, `rise` metres above the crossing's own tangent
   * plane** — the conversion for the one genuinely *rigid* part of a bridge.
   *
   * The arch, the slab and the clearance marker are a single rigid object over
   * a hole, and rigid on this planet means **flat in the local frame, tilted in
   * world `y`** — not flat in world `y`, which is what they were. They may be
   * rigid at all only because they are small: `ARCH_CLEAR_HALF` is 1.80 m,
   * where `geo/Chart.ts` puts a flat patch's departure from this planet at
   * 7.4 mm. That is the declared chart, and it is why there is no
   * `worldYAtAltitude` here — a rigid object must *not* follow the terrain
   * under it, or it is not rigid.
   *
   * `rise / crownUp.y` rather than `rise`, because the height wanted is the
   * perpendicular distance from the plane, and stepping up the world `y` axis
   * by `δ` gains only `δ · crownUp.y` of it.
   */
  const tangentY = (x: number, z: number, rise: number): number =>
    crownOrigin.y -
    ((x - crownOrigin.x) * crownUp.x + (z - crownOrigin.z) * crownUp.z) / crownUp.y +
    rise / crownUp.y;

  /**
   * **How far a built surface stands above the ground beneath it, along the
   * local up** — the honest form of the world-`y` `surface − terrainHeight(x, z)`
   * this file used to write.
   *
   * The two are not the same number: a world-`y` difference over-reports the
   * real hump by `1 / cos θ`, up to 1.47× at the park's reach. Both readers
   * care: {@link parapetHeightFor} tapers a parapet away as the hump gets
   * small, and `PARAPET_MIN_HUMP` decides whether a collider wall stands there
   * at all — and a wall that stands where the hump is really below a step is
   * the thing that severs the path junctions a ramp foot lands in.
   */
  const humpAbove = (x: number, z: number, surfaceY: number): number =>
    altitude(scratchGeo().setFromWorld(x, surfaceY, z));

  let worstGroundRise = -Infinity;
  let lowestCrownEdgeRise = Infinity;
  const alongStep = Math.min(GROUND_SAMPLE_STEP, ARCH_CLEAR_HALF);
  const acrossStep = Math.min(GROUND_SAMPLE_STEP, halfAcross);
  for (let along = -ARCH_CLEAR_HALF; along <= ARCH_CLEAR_HALF + 1e-6; along += alongStep) {
    for (let across = -halfAcross; across <= halfAcross + 1e-6; across += acrossStep) {
      const { x, z } = frame.worldAt(along, across, shift);
      const rise = localRise(x, z);
      worstGroundRise = Math.max(worstGroundRise, rise);
      if (ARCH_CLEAR_HALF - Math.abs(along) < alongStep) {
        lowestCrownEdgeRise = Math.min(lowestCrownEdgeRise, rise);
      }
    }
  }
  // `ARCH_CROWN_DIP` on top, because the soffit is now an arch rather than a
  // flat plate: `BRIDGE_RISE` is the air the train needs, and an arch delivers
  // that at the *edge* of the clear span, where it has already dipped by that
  // much below its own crown. Without this term a genuine arch would have
  // eaten the clearance it was drawn inside. See `bridgeStonework.ts` for what
  // the three candidate arch shapes cost.
  //
  // **An altitude now, not a world `y`** — how far the crown stands above the
  // ground measured from the planet's centre, which is the air the train
  // actually has. Adding these metres to a world `y` instead delivers only
  // `cos θ` of them: measured, an asked-for 4.60 m arrives as 2.93 m at
  // (−99, 138). See `geo/ground.ts`'s `worldYAtAltitude`.
  const crownAltBase = worstGroundRise + BRIDGE_RISE + HEIGHT_MARGIN + ARCH_CROWN_DIP;
  // The hump's own surface has already begun to fall away by the far edge of
  // the flat crown span (±ARCH_CLEAR_HALF), and the slab under it does not:
  // it is flat, because the train needs full height across its whole width.
  // So the binding point is the crown's EDGE, not its middle — the road
  // there must still stand `BRIDGE_DECK_DEPTH` over the soffit, or the slab
  // comes up through the paving. (It did: measured 0.06 m of stone proud of
  // the roadway on the canonical seed's cramped bridge, where the old solve
  // only kept the shell's thinnest pinch over the *soffit* and knew nothing
  // about the slab's own thickness or the road bed under the paving.)
  //
  //   surface(edge) = crown − (crown − ground)·dip  ≥  soffit + BRIDGE_DECK_DEPTH
  //
  // solved for `crown`. Note this is the same height `crownAltBase` would put
  // the crown at if the road were flat — the dip is the whole reason a real
  // hump stands higher than the published `BRIDGE_RISE`, and the shorter the
  // ramps, the more it costs. Every term is a local rise, so the algebra is
  // unchanged from the world-`y` version it replaces.
  const shorterLength = Math.min(lengthPos, lengthNeg);
  const dipFraction = profileDrop(ARCH_CLEAR_HALF / Math.max(shorterLength, ARCH_CLEAR_HALF + 0.1));
  const needed = (crownAltBase - lowestCrownEdgeRise * dipFraction) / (1 - dipFraction);
  /** The crown's own height above the ground beneath it, along the local up. */
  const crownAlt = Math.max(crownAltBase, needed);
  /** The crown's world `y` at the crossing point — what the rigid arch, the
   * slab and the clearance marker are all built from, unchanged. */
  const crownY = worldYAtAltitude(crownCentre.x, crownCentre.z, crownAlt);
  /** The soffit's crown, as a rise in the crossing's own tangent frame — the
   * rigid arch is built and swept in that frame, never in world `y`. */
  const soffitCrownRise = crownAlt - BRIDGE_DECK_DEPTH;
  const soffitCrownY = tangentY(crownCentre.x, crownCentre.z, soffitCrownRise);

  // --- the surface profile — the ONE owner of the hump's shape -------------
  /**
   * **The hump bends with the planet, because its shape is stated in
   * altitudes.**
   *
   * Jim, 14 September 2026: *"down is variable along the length of the bridge,
   * effectively it needs to be bent to cover the curvature of the earth."*
   * This is that sentence as arithmetic. The blend it performs is exactly the
   * one it always performed — *lerp from the crown plane down to the ground,
   * by the hump profile* — but every term in it is now a height above the
   * ground measured from the planet's centre, and only the last step turns
   * the answer back into a world `y`.
   *
   * **What was wrong with the world-`y` version, precisely.** It read
   * `ground + (crownY − ground)·(1 − drop)`, which expands to
   * `crownY·(1 − drop) + ground·drop`. That second term drags the *ground's own
   * world-`y` slope* into the deck: differentiate it and the deck's height
   * above the ground picks up `g′·(drop − 1)`, where `g′` is how fast the park's
   * dome falls away in world `y` — up to 1.02 at the boundary. So a ramp
   * planned at a grade of 0.09 was built at 0.98–2.18 against a peak budget of
   * 0.512, and a sprinting child lost the deck under her feet and dropped
   * through it into the tunnel. Measured on the pool before this change:
   * **18 of 23 bridges over budget, worst 1.124**, every seed affected.
   *
   * Stated in altitudes the ground term is not there at all — the grade is
   * `crownAlt · drop′`, which is the grade the planner asked for and has
   * nothing to do with where on the dome the bridge stands. **That is why this
   * is a bug fix and not a beautification**: a bridge that bends meets the
   * ground at the same grade at both ends, so the ramp-length problem a
   * previous engineer could only solve by lengthening ramps (which left eight
   * parks in ten with no valid bridge site at all) stops existing.
   *
   * Both guarantees the old formula was built around survive intact:
   *
   * - **`q = 1` is the ground, exactly** — altitude zero is the ground by
   *   definition, so the feet still blend to the *local* ground rather than to
   *   a single "low end" reference.
   * - **`q = 0` is the rigid crown plane.** `crownAlt − localRise` is the
   *   height of that flat slab above whatever ground happens to be under it, so
   *   the flat crown stays flat and the worst-ground clearance solved for above
   *   is still what gets built.
   */
  const surfaceProfile = (x: number, z: number, along: number): number => {
    const length = along >= 0 ? lengthPos : lengthNeg;
    const q = length > 0 ? clamp01(Math.abs(along) / length) : 1;
    return worldYAtAltitude(x, z, (crownAlt - localRise(x, z)) * (1 - profileDrop(q)));
  };
  const heightAt = (x: number, z: number): number => {
    const projected = frame.project(x, z, shift);
    return surfaceProfile(x, z, projected.along);
  };

  // --- the arch soffit -----------------------------------------------------
  // A genuine three-centred arch, continuously curved from crown to
  // springing — `bridgeStonework.ts` owns the shape, and the voussoir ring
  // built below is laid on that same curve, so the stone a child sees and
  // the hole a train goes through cannot be two different arches.
  //
  // It replaces a flat crown span with quarter-round haunches, which had a
  // tangent break at the join and read flat from the mouth. Jim,
  // 2026-08-29: *"a genuine arch-shaped tunnel"*.
  //
  // **Built in the crossing's own tangent frame**, so every `y` it returns is a
  // *rise* above that plane rather than a world height — `tangentY` is what
  // turns one into the other, at the plan point that is asking. The arch is
  // rigid and it is allowed to be (`ARCH_CLEAR_HALF` 1.80 m, 7.4 mm of
  // departure), but rigid on this planet means flat in the local frame and
  // *tilted* in world `y`. It used to be flat in world `y`, which over a 3.6 m
  // span at the park's reach leaves one haunch 3.9 m out of place.
  const arch = archCurve(ARCH_CLEAR_HALF, ARCH_SPAN_HALF, soffitCrownRise);
  const soffitRiseAt = (alongAbs: number): number => arch.soffitAt(alongAbs);

  // --- meshes ---------------------------------------------------------------
  const bridgeGroup = new Group();
  // The same name the invariants find this crossing's own group under —
  // one owner (the crossing's `railDistance`) for both.
  bridgeGroup.name = bridgeGroupName(crossing.railDistance);

  // The crown-span clearance marker — NOT drawn (see below): the swept
  // shell built past this point is the one owner of everything visible,
  // flat crown span included, so a second, separately transformed mesh
  // covering the same span cannot open a seam against it. This box stays
  // only because the three raycasting probes across this repo
  // (`test/procgen/invariants.ts`, `test/procgen/parkFacts.ts`,
  // `scripts/measure-bridge-parapet.mts`) exclude it **by name**, and a
  // marker is not stone.
  //
  // **Nothing measures a height off it any more, and that is deliberate.**
  // Two invariants used to take `new Box3().setFromObject(...).min.y` from
  // it as the soffit over the track. That reading was a plate lying flat in
  // world `y` — this mesh carries a yaw about world `+Y` and nothing else —
  // and it stopped being true of a bridge the moment the bridge began to
  // bend with the planet: over `TRACK_CLEARANCE` the leaning road falls up
  // to 1.4 m past it, which put `the park's own paving rides over every
  // bridge` red on all five test seeds against geometry measured sound.
  // Issue #635. Both now ask {@link Bridge.soffitYAt}, which is built from
  // the same `soffitRiseAt` and `tangentY` the shell is drawn from.
  //
  // **Do not lean this marker to fix that.** Every reader took an AABB, and
  // the AABB of a tilted plate is far taller than the plate — measured
  // 0.050 m unleaned, exactly `BRIDGE_DECK_SLAB` — so leaning it took the
  // train-clearance clause from green to 3.19-3.60 m against 3.90 m on all
  // five seeds. (`scripts/diag-deck-soffit.mts` once carried a control on
  // this marker's thickness; it was retired with its finding recorded in
  // `HANDOFF-bridge-bend.md` and #635, because nothing reads a height off the
  // marker any more.)
  //
  // **And it carries no faces at all** — `setIndex([])` below. Hiding it was
  // not enough: `check:coplanar` buckets triangles by their plane and asks
  // what a *modeller drew*, and it has never consulted `.visible` (it cannot
  // — the hotel's rooms and the castle's floors are whole subtrees held
  // hidden until you walk into them, so a visibility test there would blind
  // the sweep to three and a half thousand meshes). So this marker's four
  // upright sides went on being reported against the shell's abutment
  // faces they sit exactly in the plane of, on 13 of the 16 pool seeds —
  // 0.0173 m² of "shared plane" between a drawn wall and a box nothing
  // renders, and on seed 208's `bridge-0.0` at *both* ends at once, which is
  // what the check calls a second seam.
  //
  // Deleting the faces is `ART_DIRECTION.md` §7's own remedy rather than a
  // dodge, because **nothing wanted them**. The two readers that took
  // `new Box3().setFromObject(...).min.y` computed it from the position
  // attribute, which does not look at the index at all, so the box they
  // measured was unchanged to the bit (they have since moved to
  // {@link Bridge.soffitYAt} — see above); and all three places that raycast
  // a bridge already exclude this object *by name* (`invariants.ts`,
  // `parkFacts.ts`, `measure-bridge-parapet.mts`), because a marker is not
  // stone. What is left is eight corners and a name — exactly what is
  // actually read.
  const at0 = frame.pointAt(0);
  const origin0 = frame.worldAt(0, 0, shift);
  const deckGeometry = new BoxGeometry(halfAcross * 2, BRIDGE_DECK_SLAB, ARCH_CLEAR_HALF * 2);
  deckGeometry.setIndex([]);
  const deckMesh = new Mesh(deckGeometry, bridgeMaterials().stone);
  deckMesh.name = 'deck';
  deckMesh.visible = false;
  const yaw = Math.atan2(at0.dirX, at0.dirZ);
  // flat-ok: the marker deliberately stays a flat plate (yaw only) so its AABB is one slab thick — see above; nothing reads a height off it
  const rotation = new Quaternion().setFromAxisAngle(new Vector3(0, 1, 0), yaw);
  // Sat at the arch's **binding** height — its crown less `ARCH_CROWN_DIP`,
  // the lowest the soffit gets anywhere over the train's swept width — not at
  // the crown itself. The invariants measure the built clearance off this box,
  // and a marker at the crown would report the roomiest point of an arch as if
  // it were the tightest, which is exactly the "a check can pass without
  // checking anything" failure CLAUDE.md catalogues.
  const matrix = new Matrix4().compose(
    new Vector3(origin0.x, soffitCrownY - ARCH_CROWN_DIP + BRIDGE_DECK_SLAB / 2, origin0.z),
    rotation,
    new Vector3(1, 1, 1),
  );
  deckMesh.applyMatrix4(matrix);
  bridgeGroup.add(deckMesh);

  // The masonry shell — road surface, spandrel/parapet walls, coping, the
  // arch haunches and the abutment faces — one BufferGeometry swept along
  // the frame so the whole thing follows the path's own curve.
  // **The single owner of where the top of the parapet is.** The shell draws
  // it, the collision walls stop at it, and the modelled coping sits on it —
  // three answers that used to be computed in three places and now cannot
  // disagree (CLAUDE.md: "two definitions of one thing, kept in step by hand").
  // The arc is the pronounced hump, put on the one part of the bridge nobody
  // walks on — see `PARAPET_CROWN_LIFT`.
  const parapetTopFor = (surface: number, outerX: number, outerZ: number): number =>
    surface + parapetHeightFor(humpAbove(outerX, outerZ, surface));

  const shell = buildShellGeometry(
    frame,
    shift,
    lengthNeg,
    lengthPos,
    roadHalf,
    halfAcross,
    surfaceProfile,
    arch,
    tangentY,
    parapetTopFor,
  );
  // Two materials, one geometry: group 0 (everything but the soffit) reads
  // `stone`, group 1 (the tunnel soffit `buildShellGeometry` built as its
  // own contiguous index run) reads `archStone` — the voussoir ring.
  const shellMesh = new Mesh(shell.stone, [bridgeMaterials().stone, bridgeMaterials().archStone]);
  // Named, like every other drawn part of a bridge, because
  // `nothingHangsIntoTheTunnel` reports *which* mesh it found overhead and
  // "unnamed mesh" is a worse bug report than no bug report.
  shellMesh.name = 'shell';
  shellMesh.castShadow = true;
  shellMesh.receiveShadow = true;
  // The parapet's own flat top face, flush with the wall. It used to be the
  // whole of the "coping" — a two-triangle strip 6 cm proud, which reads as a
  // painted line and vanishes in silhouette. It is now just the face that
  // stops the wall being open at the top; the coping proper is modelled stone,
  // laid on it below.
  const wallTopMesh = new Mesh(shell.coping, bridgeMaterials().coping);
  wallTopMesh.name = 'wallTop';
  wallTopMesh.castShadow = true;
  bridgeGroup.add(shellMesh, wallTopMesh);

  // --- the modelled stonework ----------------------------------------------
  // Jim, 2026-08-29: *"modelled stoneworks (not just textures) around the tops
  // of the walls"*, and *"modelled archway masonry around its edge"*. Both are
  // authored in Blender (`art/blend/bridge_stones_build.py`) and baked here
  // into one geometry apiece, so a bridge wearing sixty-odd stones still costs
  // two draw calls rather than sixty.
  const ringMesh = new Mesh(
    // The arch was built in the crossing's tangent frame, so the ring is placed
    // back into the world through the same lean — see `ArchPlacement`.
    buildVoussoirRing(frame, shift, halfAcross, arch, {
      y: tangentY,
      lean: new Quaternion().setFromUnitVectors(new Vector3(0, 1, 0), crownUp),
    }),
    bridgeMaterials().coping,
  );
  ringMesh.name = 'archRing';
  ringMesh.castShadow = true;
  ringMesh.receiveShadow = true;
  const copingMesh = new Mesh(
    // Fed the shell's own drawn parapet line, not the formula behind it — see
    // `ShellGeometry.parapetLine`.
    buildCopingRun(frame, shift, roadHalf + BRIDGE_WALL_THICKNESS / 2, shell.parapetLine),
    bridgeMaterials().coping,
  );
  copingMesh.name = 'coping';
  copingMesh.castShadow = true;
  copingMesh.receiveShadow = true;
  bridgeGroup.add(ringMesh, copingMesh);

  // --- collision: the parapet/spandrel walls -------------------------------
  // Only where the hump stands more than a step above the ground beside it
  // — see {@link PARAPET_MIN_HUMP}. Below that the edge is an ordinary
  // kerb, and a wall there severs the path junctions the ramp feet land in.
  const walls: BridgeWall[] = [];
  const wallLine = roadHalf + BRIDGE_WALL_THICKNESS / 2;
  for (const side of [1, -1] as const) {
    let previous = frame.worldAt(-lengthNeg, wallLine * side, shift);
    let previousAlong = -lengthNeg;
    for (let along = -lengthNeg + WALL_SEGMENT; along <= lengthPos + WALL_SEGMENT - 1e-6; along += WALL_SEGMENT) {
      const clamped = Math.min(along, lengthPos);
      const point = frame.worldAt(clamped, wallLine * side, shift);
      const topA = surfaceProfile(previous.x, previous.z, previousAlong);
      const topB = surfaceProfile(point.x, point.z, clamped);
      const humpA = humpAbove(previous.x, previous.z, topA);
      const humpB = humpAbove(point.x, point.z, topB);
      if (Math.max(humpA, humpB) > PARAPET_MIN_HUMP) {
        // The drawn parapet's own top, as the sweep drew it (`ShellGeometry.
        // parapetLine`, one owner: the coping's too) — not the formula behind
        // it, which near a ramp's foot stands up to half a metre off the
        // drawn stone. In pieces cut at every ring of the drawn line, each
        // its own top at each end (`TopSlope`), so its top bends exactly where
        // the drawn wall does; the pieces lie end to end on the segment's own
        // chord at its own width, so the solid they make is the segment's.
        //
        // And to the coping's top where a coping is laid on it — the stone a
        // child sees and stands on, `COPING_HEIGHT − COPING_SINK` over the
        // wall's own top, on a ring-to-ring stretch whose wall is a block tall
        // at both rings (the very test `buildCopingRun` makes, stretch by
        // stretch). Asked at each point instead, a piece over the stretch
        // where the coping stops stood its top a coping's height over the
        // bare wall (seeds 0 and 1, `check:solids`' drawn tops: 0.17 m).
        const si = side === 1 ? 0 : 1;
        const line = shell.parapetLine;
        /** The drawn line's stretch over `u`, its index: the one whose rings bracket it. */
        const stretchAt = (u: number): number => {
          let lo = 0;
          let hi = line.length - 2;
          while (lo < hi) {
            const mid = (lo + hi + 1) >> 1;
            if ((line[mid] as (typeof line)[number]).along <= u) lo = mid;
            else hi = mid - 1;
          }
          return Math.max(0, lo);
        };
        // Over the tunnel's opening, cut finer still, at the opening's own
        // edges and every `TUNNEL_CUT` between: there the wall is the arch's
        // face and stands on the soffit, which curves.
        const cuts = [previousAlong];
        for (const ring of line) if (ring.along > previousAlong + 1e-6 && ring.along < clamped - 1e-6) cuts.push(ring.along);
        for (let u = -ARCH_SPAN_HALF; u <= ARCH_SPAN_HALF + 1e-9; u += TUNNEL_CUT) {
          if (u > previousAlong + 1e-6 && u < clamped - 1e-6) cuts.push(u);
        }
        cuts.push(clamped);
        cuts.sort((p, q) => p - q);
        const span = clamped - previousAlong;
        for (let k = 0; k + 1 < cuts.length; k += 1) {
          const u0 = cuts[k] as number;
          const u1 = cuts[k + 1] as number;
          if (u1 - u0 < 1e-6) continue;
          const i = stretchAt((u0 + u1) / 2);
          const a = line[i] as (typeof line)[number];
          const b = (line[i + 1] ?? a) as (typeof line)[number];
          const coped = Math.min((a.top[si] as number) - a.surface, (b.top[si] as number) - b.surface) >= COPING_HEIGHT;
          const lift = coped ? COPING_HEIGHT - COPING_SINK : 0;
          const wallTop = (u: number): number => {
            const f = b.along - a.along > 1e-9 ? Math.min(1, Math.max(0, (u - a.along) / (b.along - a.along))) : 0;
            return (a.top[si] as number) + ((b.top[si] as number) - (a.top[si] as number)) * f;
          };
          const t0 = span > 1e-9 ? (u0 - previousAlong) / span : 0;
          const t1 = span > 1e-9 ? (u1 - previousAlong) / span : 1;
          const x1 = previous.x + (point.x - previous.x) * t0;
          const z1 = previous.z + (point.z - previous.z) * t0;
          const x2 = previous.x + (point.x - previous.x) * t1;
          const z2 = previous.z + (point.z - previous.z) * t1;
          // Over the opening, the arch's face: standing on the soffit — the
          // lowest of it over the piece, so no drawn stone is left open below
          // it — and not on the ground across the line.
          let base = -Infinity;
          if (u0 >= -ARCH_SPAN_HALF - 1e-6 && u1 <= ARCH_SPAN_HALF + 1e-6) {
            base = Infinity;
            for (const f of [0, 0.5, 1]) {
              const u = u0 + (u1 - u0) * f;
              base = Math.min(base, tangentY(x1 + (x2 - x1) * f, z1 + (z2 - z1) * f, soffitRiseAt(Math.abs(u))));
            }
          }
          walls.push({ x1, z1, x2, z2, topHeight: wallTop(u0) + lift, topHeightEnd: wallTop(u1) + lift, base });
        }
      }
      previous = point;
      previousAlong = clamped;
      if (clamped >= lengthPos) break;
    }
  }

  // --- collision: the tunnel ----------------------------------------------
  // **A modelled tunnel** (Jim, 19 Oct 2026: *"they should have a modelled
  // tunnel"*). The line is open to her (she may hop its fence, and the train
  // stops for her), so the masonry round the opening is solid as it is drawn
  // and the opening itself is clear: she walks the line under the bridge as
  // the train runs it. The side walls stand on the arch's face over the
  // opening (above); the vault over it, here, is solid from the soffit up to
  // the road bed, in slices along the span that follow the arch's curve, the
  // lowest of the soffit over each slice its foot — so where the haunch comes
  // lower than her head it bumps her, as stone does, and she never rises
  // into it; and each abutment is solid at its inner face, from the ground
  // up, so nothing gets into the masonry from the tunnel.
  const vaults: BridgeVault[] = [];
  const acrossAt = (along: number): { cx: number; cz: number; yaw: number } => {
    const c = frame.worldAt(along, 0, shift);
    const a = frame.worldAt(along, 1, shift);
    return { cx: c.x, cz: c.z, yaw: Math.atan2(a.z - c.z, a.x - c.x) };
  };
  /** The lowest of `height` over a slice's footprint: its two ends and middle, at the axis and both faces. */
  const lowestOver = (a0: number, a1: number, height: (x: number, z: number, along: number) => number): number => {
    let low = Infinity;
    for (const u of [a0, (a0 + a1) / 2, a1]) {
      for (const across of [-halfAcross, 0, halfAcross]) {
        const p = frame.worldAt(u, across, shift);
        low = Math.min(low, height(p.x, p.z, u));
      }
    }
    return low;
  };
  const roadBed = (x: number, z: number, along: number): number => surfaceProfile(x, z, along) - BRIDGE_ROAD_BED_DROP;
  for (let a0 = -ARCH_SPAN_HALF; a0 < ARCH_SPAN_HALF - 1e-6; a0 += TUNNEL_CUT) {
    const a1 = Math.min(ARCH_SPAN_HALF, a0 + TUNNEL_CUT);
    const at = acrossAt((a0 + a1) / 2);
    const base = lowestOver(a0, a1, (x, z, u) => tangentY(x, z, soffitRiseAt(Math.abs(u))));
    const top = lowestOver(a0, a1, roadBed);
    if (!(top > base)) continue;
    vaults.push({ kind: 'bridge arch', cx: at.cx, cz: at.cz, halfX: halfAcross, halfZ: (a1 - a0) / 2, yaw: at.yaw, top, base });
  }
  for (const side of [1, -1] as const) {
    const a0 = side * ARCH_SPAN_HALF;
    const a1 = side * (ARCH_SPAN_HALF + ABUTMENT_FACE);
    const at = acrossAt((a0 + a1) / 2);
    vaults.push({
      kind: 'bridge abutment',
      cx: at.cx,
      cz: at.cz,
      halfX: halfAcross,
      halfZ: ABUTMENT_FACE / 2,
      yaw: at.yaw,
      top: lowestOver(Math.min(a0, a1), Math.max(a0, a1), roadBed),
      base: -Infinity,
    });
  }
  // And at the foot of each abutment, the plinth that fills the slot between
  // it and the railway fence (issue #813), drawn and solid as one.
  const plinths = buildPlinths(frame, shift, halfAcross, shell.abutmentAlong, route);
  vaults.push(...plinths.solids);
  bridgeGroup.add(plinths.mesh);

  // --- the walkable surface -------------------------------------------------
  // One height-varying platform for the whole hump. Its own footprint is
  // the paved road (parapet inner faces), a little wider than the
  // *standable* extent `covers()` reports — a walker pressed against the
  // parapet still has floor under her feet.
  // Bounding circle for `pavingHeightAt`'s cheap reject, about the crossing
  // point: the longer ramp, the road's own half-width and the kerb's
  // overhang, plus the spine's own deviation cap (`bridgeSpine.ts`) since a
  // curved frame's far foot is not on the straight axis. Generous on
  // purpose — it only ever has to *contain* the footprint, and `covers`
  // below is what actually decides.
  const pavingReachSq =
    (Math.max(lengthPos, lengthNeg) + roadHalf + PATH_KERB_OVERHANG + PATH_CARRIER_SLACK + 4) ** 2;

  // **Where the stone really is, in plan** — the polygon the sweep drew, taken
  // from `shell.planEdge` rather than re-derived from the frame. Built once per
  // bridge; `pavingHeightAt` below asks it instead of asking `footprint.covers`
  // what the analytic `across` says. Even-odd ray crossing over the ring points
  // down one side and back up the other, which is exactly the outline of the
  // quads that were emitted.
  const edge = shell.planEdge;
  const outline: [number, number][] = [
    ...edge.map((r) => r.plus as [number, number]),
    ...[...edge].reverse().map((r) => r.minus as [number, number]),
  ];
  const insideDrawnStone = (x: number, z: number): boolean => {
    let inside = false;
    for (let i = 0, j = outline.length - 1; i < outline.length; j = i, i += 1) {
      const [xi, zi] = outline[i] as [number, number];
      const [xj, zj] = outline[j] as [number, number];
      if (zi > z !== zj > z && x < ((xj - xi) * (z - zi)) / (zj - zi) + xi) inside = !inside;
    }
    return inside;
  };

  const platform: MovingPlatform = {
    surfaceY: crownY,
    covers: (x: number, z: number): boolean => {
      const projected = frame.project(x, z, shift);
      if (Math.abs(projected.across) > roadHalf) return false;
      const length = projected.along >= 0 ? lengthPos : lengthNeg;
      return Math.abs(projected.along) <= length;
    },
    surfaceYAt: heightAt,
  };

  const bridge: Bridge = {
    plinthReaches: (x: number, z: number, radius: number): boolean =>
      plinths.solids.some((box) => {
        const cos = Math.cos(box.yaw);
        const sin = Math.sin(box.yaw);
        const dx = x - box.cx;
        const dz = z - box.cz;
        const along = Math.abs(dx * cos + dz * sin) - box.halfX;
        const across = Math.abs(-dx * sin + dz * cos) - box.halfZ - PLINTH_FENCE_REACH;
        return Math.hypot(Math.max(along, 0), Math.max(across, 0)) < radius;
      }),
    plinthSpans: (ax: number, az: number, bx: number, bz: number): [number, number][] =>
      plinths.solids.flatMap((box): [number, number][] => {
        // The segment clipped to the box's footprint and the fence's run in
        // front of it, in the box's own frame (the same frame as
        // `plinthReaches`): one slab per axis. Widened behind it as well as in
        // front, where nothing of the fence ever is, so as not to ask which
        // way the box's frame faces.
        const cos = Math.cos(box.yaw);
        const sin = Math.sin(box.yaw);
        const dx = ax - box.cx;
        const dz = az - box.cz;
        const ex = bx - ax;
        const ez = bz - az;
        let enter = 0;
        let leave = 1;
        for (const [from, by, half] of [
          [dx * cos + dz * sin, ex * cos + ez * sin, box.halfX],
          [-dx * sin + dz * cos, -ex * sin + ez * cos, box.halfZ + PLINTH_FENCE_REACH],
        ] as const) {
          if (Math.abs(by) < 1e-12) {
            if (Math.abs(from) > half) return [];
            continue;
          }
          const t0 = (-half - from) / by;
          const t1 = (half - from) / by;
          enter = Math.max(enter, Math.min(t0, t1));
          leave = Math.min(leave, Math.max(t0, t1));
        }
        return enter < leave ? [[enter, leave]] : [];
      }),
    deckY: crownY,
    covers: (x: number, z: number): boolean => footprint.covers(x, z),
    deckCovers: (x: number, z: number, margin = 0): boolean => {
      const projected = frame.project(x, z, shift);
      return (
        Math.abs(projected.along) <= DECK_HALF_LENGTH + margin &&
        Math.abs(projected.across) <= walkHalf + margin
      );
    },
    // Pads from the real masonry edge, not the standable extent `covers`
    // reports — the difference is the parapet's own width plus the body
    // margin `walkHalf` already subtracted.
    footprintNear: (x: number, z: number, margin: number): boolean =>
      footprint.covers(x, z, margin + (halfAcross - walkHalf)),
    heightAt,
    pavingHeightAt: (x: number, z: number): number | null => {
      // Cheap circle reject first: `SpineFrame.project` walks the whole
      // resampled spine, and this is asked once per vertex of the park's
      // entire path mesh at boot.
      if ((x - origin0.x) ** 2 + (z - origin0.z) ** 2 > pavingReachSq) return null;
      // The stone is the single authority on where carried paving ends. Asking
      // the drawn outline rather than the frame's `across` is what stops lifted
      // paving hanging past the masonry on a curve — see
      // {@link ShellGeometry.planEdge}.
      if (!insideDrawnStone(x, z)) return null;
      return heightAt(x, z);
    },
    soffitYAt: (x: number, z: number): number | null => {
      const projected = frame.project(x, z, shift);
      // Past the arch mouth along the spine, or outside the masonry across
      // it, there is no tunnel here — solid abutment, or open park.
      if (Math.abs(projected.along) >= ARCH_SPAN_HALF) return null;
      if (Math.abs(projected.across) > halfAcross) return null;
      // `tangentY`, not `worldYAtAltitude`: the arch is the rigid part of a
      // bridge, flat in the crossing's own tangent frame and tilted in world
      // `y`, and this must convert it back exactly the way the shell that
      // drew it did.
      return tangentY(x, z, soffitRiseAt(Math.abs(projected.along)));
    },
  };

  return { bridge, platform, walls, vaults, group: bridgeGroup };
}

/** How finely a plinth's ends are sought along the fence, and its drawn top follows the planet, metres. */
const PLINTH_CUT = 0.25;
/** How far the plinth's top runs past the drawn abutment face into the masonry, metres, so that no hairline opens at the join. */
const PLINTH_EMBED = 0.02;
/**
 * How far a plinth's solid stops short of the bridge's outer faces, metres.
 * Its drawn ends stop further in (`PLINTH_INSET`), and the solid does not
 * follow them: at the mouth it fills the slot to 3 cm from the outer plane,
 * and a solid that stopped where the drawing does left a 9 cm gap at each end
 * that `aChildNeverWedgesBetweenTheFenceAndABridgeAbutment` comes down in
 * wedged, on nine of the sixteen parks. The 6 cm it stands past the drawn end
 * is in the air of the mouth or within the flank's outer plane, and within
 * the width of her foot (`FOOT_HALF_WIDTH`), the tolerance
 * `check:collider-fit` holds a side to.
 */
const PLINTH_SOLID_INSET = 0.03;
/**
 * How far a plinth's drawn ends stop short of the bridge's outer faces,
 * metres: three centimetres inside the flank's **deepest** course, not its
 * outermost.
 *
 * The flank is coursed, and every other course is cut `COURSE_RECESS` into it
 * (see the course levels in `buildShellGeometry`). This was once 3 cm measured
 * from the outer plane alone, which left each end standing 3 cm proud of every
 * recessed course its height crossed. Behind the abutment face, where the
 * plinth is buried in the pier and its ends are not drawn, that showed through
 * the wall: a lit sliver of its top along the facade at the pier's foot, open
 * at the end. Jim, on #820's preview, 6 December 2026: *"there's a new hole in
 * the mesh for the bridge under the arch that's visible at some rotations"*.
 * Measured on seed 5's bridge, of 69,360 sightlines from outside the flank at
 * the buried part near each end, 9,938 saw plinth at 3 cm; at this inset, none
 * (and with the ends 5 cm proud of the outer plane, the control, 39,225). The
 * solid keeps the 3 cm (`PLINTH_SOLID_INSET`).
 *
 * The margin past the recess is the same as before, and for the same reason:
 * flush with a course, the two faces would fight for the same pixels.
 */
const PLINTH_INSET = COURSE_RECESS + 0.03;
/**
 * How far in front of a plinth the fence is taken out as well, metres: the
 * fence's own fattened width. The plinth's front stands at the fence's
 * line-side face where that is furthest from the line, so along an oblique
 * slot the fence runs up to this far in front of it (measured over the
 * sixteen parks: 0.345 m, seed 11). Left there, a rail whose top is a strip
 * she cannot stand on would run along the plinth's edge — the strip the census
 * once came down wedged in (seed 5) — and a post would stand up at its edge.
 */
const PLINTH_FENCE_REACH = 2 * FENCE_HALF_THICKNESS;
/**
 * How far a plinth's hidden back runs past each of its ends, metres. Ending
 * exactly at the end's plane, the back leaves an edge a ray along that plane
 * slips past: `check:collider-fit` probes each corner along the end's plane,
 * and one such ray slipped by into the masonry behind, reading the flank's far
 * side 1.92 m off as the plinth's (seed 6). It is inside the masonry, where
 * nobody sees.
 */
const PLINTH_LAP = 0.01;
/**
 * How far the plinth's top stands above the fence rail's, metres.
 *
 * Level with it, the two tops share a plane. The fence is drawn leaning with
 * the planet (`placeOnSphere`), so a rail's top stands out over the plinth's
 * inner edge on the side away from the park's middle. Measured there by
 * `check:coplanar`, via `validate:parks`, the plinth's top was a few
 * millimetres off the rail's:
 *
 * | plinth proud by | seed | rail below the plinth's top | shared area |
 * |---|---|---|---|
 * | 0 cm | 0 | 3.3 mm | 0.003 m² |
 * | 2 cm | 4 | 9.1 mm | 0.035 m² |
 * | 5 cm | 4 | 39.1 mm | — |
 * | 5 cm | 0 | 46.3 mm | — |
 *
 * `check:coplanar` lets nothing within 1 cm pass. At five centimetres the
 * rail's top tucks under the plinth's lip with room to spare. Standing on the
 * plinth, the rail is then just under her feet, never a lip in front of them.
 */
const PLINTH_PROUD = 0.05;

/** Both of one bridge's plinths: their solids, and the mesh that draws them. */
interface Plinths {
  readonly solids: BridgeVault[];
  readonly mesh: Mesh;
}

/**
 * **The plinth at the foot of each abutment.** It fills the slot between the
 * railway fence and the abutment's inner face, up to the fence rail's top
 * (issue #813).
 *
 * The fence runs on under every bridge at `FENCE_OFFSET`. The abutment's
 * face stands at `ARCH_SPAN_HALF`, about a metre further out. That left a
 * slot about 1.0 m wide (0.73 to 1.23 m on oblique and curving crossings),
 * open to the sky under the haunch. She is 1.24 m across. She could hop the
 * fence onto the line, jump back at the abutment and come down in the slot,
 * held between the fence (its rail is higher than a step) and the face.
 * No walk gets her out of that, and the haunch never closed the slot over her
 * head: where her middle can be, the vault is more than 3 m up.
 *
 * So the slot is filled. The plinth is pink stone like the abutment it stands
 * against, and along it the plinth is the fence: its top, five centimetres
 * over the rail's (`PLINTH_PROUD`), is one ledge from the line to the
 * abutment, and the fence's rail and posts are taken out along it
 * ({@link Bridge.plinthSpans}, {@link Bridge.plinthReaches}). On top she
 * stands with the abutment behind her and the line in front, and steps off
 * or hops down onto the line. The
 * procgen invariant
 * `aChildNeverWedgesBetweenTheFenceAndABridgeAbutment` drops her body into
 * every slot on the built park and asserts she comes down free.
 *
 * **Why over the fence, and why one box.** Measured, both, once the vault
 * stopped throwing her about (#814):
 *
 * - Stopped at the fence's outer face, the plinth left a strip of the fence's
 *   width beside it with nothing to stand on (the rail's top is 9 cm of a
 *   36 cm solid). Walking off the plinth towards the line she fell into it,
 *   held between the plinth and the fence below both their tops:
 *   `check:solids`' census came down wedged there, seed 5.
 * - Cut into 0.25 m slices along the slot, its insides were faces between
 *   slices, and `resolve` pushes a body inside a box out by its nearest face:
 *   along the slot, into the next slice, one slice after another — 3.5 m in
 *   one call, which `resolveMovement`'s carry guard now refuses, leaving her
 *   where she was, wedged.
 *
 * So it is one box per abutment, square to the abutment's drawn face, its
 * ends within the bridge's outer faces. Square to the face, not along the
 * fence: on an oblique crossing the fence and the face are not parallel, and
 * a box along the fence left a corner of the slot open at one mouth (seeds 4,
 * 7 and 13, wedged there).
 *
 * **Its front is never proud of the fence towards the line.** Beside a
 * stopped train the fence's line-side face leaves her a few centimetres more
 * than her width, and no more: the engine's cab stands 0.53 m from the rail,
 * the face 1.82 m. Square to an oblique face, a front at the fence's most
 * line-ward point stood up to 0.345 m proud of it at the slot's other end
 * (seed 11), and on seed 10 she came down between it and a stopped engine,
 * 1.238 m apart, frozen whichever way she pushed. So the front is at the
 * fence's line-side face where that is furthest from the line, which is
 * still in front of the fence's slot-side face everywhere (the fence is
 * 0.36 m thick), so the slot is filled; and the fence is taken out along the
 * whole plinth and as far in front of it as it runs
 * ({@link PLINTH_FENCE_REACH}), so that no rail runs along the plinth's edge.
 *
 * Behind the face it runs on, hidden in the masonry, as deep again as it
 * shows and through the abutment's solid face (`ABUTMENT_FACE`) too: from
 * anywhere inside it, its nearest face is the front, so whatever puts her
 * inside is answered by a push onto the line. Stopped at the face, a body
 * inside its back half was pushed back into the abutment's face and forward
 * again by that, and stayed (the arcade's park, #792, seed 5). Behind the
 * face the masonry is a shell over open ground under the ramp, so the hidden
 * part is drawn too: its top, because `check:solids`' census stands her on it
 * from the ground there, which it counts as reached; and its back, because
 * `check:collider-fit` holds every collider against what is drawn, and with
 * nothing drawn behind the face it read the shell's far side, up to 1.92 m
 * off, as the plinth's (seed 6). Its ends behind the face are not drawn: the
 * bridge's flanks are drawn at least three centimetres outside them, on every
 * course (`PLINTH_INSET`), and the abutment's own solid face lies inside the
 * hidden part, so drawn ends there were taken for the abutment's sides (its
 * median placement went from 0.11 m to 0.49 m). Nobody sees any of it — which
 * holds only while the ends clear the recessed courses too: when they did not,
 * the buried part showed through the wall (see `PLINTH_INSET`).
 *
 * Measured on the built geometry, not assumed: the fence's faces are found
 * from the rail's own centre line (`FENCE_OFFSET ± FENCE_HALF_THICKNESS`),
 * and the back is the face the shell actually drew, which stands at or behind
 * the abutment's collider (`ShellGeometry.abutmentAlong`).
 */
function buildPlinths(
  frame: import('./bridgeSpine').SpineFrame,
  shift: number,
  halfAcross: number,
  abutmentAlong: ShellGeometry['abutmentAlong'],
  route: TrainRoute,
): Plinths {
  const railPoint = new Vector3();
  const fromRail = (x: number, z: number): number => {
    route.pointAt(route.distanceNear(x, z), railPoint);
    return Math.hypot(x - railPoint.x, z - railPoint.z);
  };
  const positions: number[] = [];
  const uvs: number[] = [];
  const indices: number[] = [];
  const corner = new Vector3();
  const edgeA = new Vector3();
  const edgeB = new Vector3();
  const normal = new Vector3();
  /** A vertex: world `x`, `y`, `z`, then `u`, `v`. */
  type Vertex = readonly [number, number, number, number, number];
  /** One quad of four fresh vertices, wound so that it faces `want`. */
  const quad = (points: readonly [Vertex, Vertex, Vertex, Vertex], want: Vector3): void => {
    const base = positions.length / 3;
    for (const [x, y, z, u, v] of points) {
      positions.push(x, y, z);
      uvs.push(u, v);
    }
    const [a, b, c] = points as readonly [Vertex, Vertex, Vertex, Vertex];
    corner.set(a[0], a[1], a[2]);
    edgeA.set(b[0], b[1], b[2]).sub(corner);
    edgeB.set(c[0], c[1], c[2]).sub(corner);
    normal.crossVectors(edgeA, edgeB);
    if (normal.dot(want) >= 0) indices.push(base, base + 1, base + 2, base, base + 2, base + 3);
    else indices.push(base, base + 2, base + 1, base, base + 3, base + 2);
  };
  const up = new Vector3();
  const want = new Vector3();
  const solids: BridgeVault[] = [];
  const reach = halfAcross - PLINTH_SOLID_INSET;
  const drawnReach = halfAcross - PLINTH_INSET;
  const cuts = Math.max(1, Math.ceil((2 * reach) / PLINTH_CUT));

  for (const side of [1, -1] as const) {
    const faceAbs = Math.abs(side > 0 ? abutmentAlong.plus : abutmentAlong.minus);
    const backAbs = faceAbs + PLINTH_EMBED;
    /**
     * How far along the frame the fence's face `fenceFace` from the rail is,
     * at `across`: found from the abutment's face inward, so it is the first
     * fence met coming out of the abutment. `faceAbs` means the fence is at or
     * behind the face here.
     */
    const fenceAbs = (across: number, fenceFace: number): number => {
      const at = (u: number): number => {
        const p = frame.worldAt(side * u, across, shift);
        return fromRail(p.x, p.z) - fenceFace;
      };
      if (at(faceAbs) <= 0) return faceAbs;
      let clear = faceAbs;
      let reached = 0;
      for (let u = faceAbs - 0.05; u > 0; u -= 0.05) {
        if (at(u) <= 0) {
          reached = u;
          break;
        }
        clear = u;
      }
      for (let k = 0; k < 24; k += 1) {
        const mid = (clear + reached) / 2;
        if (at(mid) <= 0) reached = mid;
        else clear = mid;
      }
      return clear;
    };

    // Along the slot: the fence's line-side face and the abutment's drawn face,
    // every `PLINTH_CUT` across the bridge, and the fence rail's top over each.
    const front: Vector3[] = [];
    const inner: Vector3[] = [];
    const back: Vector3[] = [];
    let radius = -Infinity;
    for (let k = 0; k <= cuts; k += 1) {
      const across = -reach + (2 * reach * k) / cuts;
      const f = frame.worldAt(side * fenceAbs(across, FENCE_OFFSET - FENCE_HALF_THICKNESS), across, shift);
      const fence = frame.worldAt(side * fenceAbs(across, FENCE_OFFSET), across, shift);
      const i = frame.worldAt(side * fenceAbs(across, FENCE_OFFSET + FENCE_HALF_THICKNESS), across, shift);
      front.push(new Vector3(f.x, 0, f.z));
      inner.push(new Vector3(i.x, 0, i.z));
      const b = frame.worldAt(side * backAbs, across, shift);
      back.push(new Vector3(b.x, 0, b.z));
      radius = Math.max(radius, planetRadiusAt(fence.x, yAtAltitude(fence.x, fence.z, FENCE_RAIL_TOP + PLINTH_PROUD), fence.z));
    }
    const first = back[0] as Vector3;
    const last = back[cuts] as Vector3;
    if (first.distanceTo(last) < 1e-6) continue;

    // The box's own frame: `t` along the abutment's drawn face, `n` square to
    // it, from the line towards the abutment. One box per abutment, so that
    // nothing inside it is a face between two of its own pieces, and square to
    // the face, so its back lies along the face and its ends along the
    // bridge's outer faces (see the note on `buildPlinths`).
    const t = last.clone().sub(first).normalize();
    const n = new Vector3(-t.z, 0, t.x);
    const line = front[0] as Vector3;
    if ((first.x - line.x) * n.x + (first.z - line.z) * n.z < 0) n.negate();
    const tOf = (p: Vector3): number => (p.x - first.x) * t.x + (p.z - first.z) * t.z;
    const nOf = (p: Vector3): number => (p.x - first.x) * n.x + (p.z - first.z) * n.z;
    // Its front, the fence's line-side face where that is furthest from the
    // line: never proud of the fence towards the line, where a stopped train
    // leaves her only the fence's own few centimetres to spare (see the note
    // on `buildPlinths`). Still in front of the fence's slot-side face
    // everywhere, so the slot is filled; along the plinth the fence is taken
    // out ({@link Bridge.plinthSpans}), so the plinth is the fence there.
    const nFront = Math.min(Math.max(...front.map(nOf)), Math.min(...inner.map(nOf)) - PLINTH_EMBED);
    // Its drawn back, the abutment's drawn face, `PLINTH_EMBED` into it.
    const nBack = Math.max(...back.map(nOf));
    // Hidden behind the face, as deep again as it shows and through the
    // abutment's solid face as well: from anywhere in the drawn plinth, and
    // from anywhere in that face, the box's nearest way out is its front.
    const hiddenDepth = nBack - nFront + ABUTMENT_FACE;
    const nHidden = nBack + hiddenDepth;
    // Its ends: within the bridge's outer faces at every depth it reaches.
    const endCorners = (k: number): Vector3[] => {
      const across = -reach + (2 * reach * k) / cuts;
      const hidden = frame.worldAt(side * (backAbs + hiddenDepth), across, shift);
      return [front[k] as Vector3, back[k] as Vector3, new Vector3(hidden.x, 0, hidden.z)];
    };
    const tMin = Math.max(...endCorners(0).map(tOf));
    const tMax = Math.min(...endCorners(cuts).map(tOf));
    if (tMax - tMin < PLINTH_CUT) continue;
    // Its drawn ends: the same, at the drawing's own reach (see `PLINTH_INSET`).
    const drawnCorners = (across: number): Vector3[] => {
      const f = frame.worldAt(side * fenceAbs(across, FENCE_OFFSET - FENCE_HALF_THICKNESS), across, shift);
      const b = frame.worldAt(side * backAbs, across, shift);
      const hidden = frame.worldAt(side * (backAbs + hiddenDepth), across, shift);
      return [new Vector3(f.x, 0, f.z), new Vector3(b.x, 0, b.z), new Vector3(hidden.x, 0, hidden.z)];
    };
    const drawnMin = Math.max(...drawnCorners(-drawnReach).map(tOf));
    const drawnMax = Math.min(...drawnCorners(drawnReach).map(tOf));

    const at = (tt: number, nn: number): Vector3 => new Vector3(first.x + t.x * tt + n.x * nn, 0, first.z + t.z * tt + n.z * nn);
    const centre = at((tMin + tMax) / 2, (nFront + nHidden) / 2);
    solids.push({
      kind: 'bridge plinth',
      cx: centre.x,
      cz: centre.z,
      halfX: (tMax - tMin) / 2,
      halfZ: (nHidden - nFront) / 2,
      yaw: Math.atan2(t.z, t.x),
      top: yAtRadius(centre.x, centre.z, radius),
      base: -Infinity,
    });

    // Drawn: its whole top, on the same radius as the solid's, in strips so it
    // follows the planet; its front, the face the line looks at; its ends as
    // far as the abutment's face; and its back, hidden in the masonry. Behind
    // the face its ends are not drawn: the bridge's flanks are, at least
    // three centimetres outside them on every course (see `PLINTH_INSET`).
    const top = (p: Vector3): number => yAtRadius(p.x, p.z, radius);
    const foot = (p: Vector3): number => yAtAltitude(p.x, p.z, -0.5);
    const strips = Math.max(1, Math.ceil((drawnMax - drawnMin) / PLINTH_CUT));
    for (let j = 0; j < strips; j += 1) {
      const ta = drawnMin + ((drawnMax - drawnMin) * j) / strips;
      const tb = drawnMin + ((drawnMax - drawnMin) * (j + 1)) / strips;
      const fa = at(ta, nFront);
      const fb = at(tb, nFront);
      const ha = at(ta, nHidden);
      const hb = at(tb, nHidden);
      quad(
        [
          [fa.x, top(fa), fa.z, ta / TEXTURE_METRES, nFront / TEXTURE_METRES],
          [fb.x, top(fb), fb.z, tb / TEXTURE_METRES, nFront / TEXTURE_METRES],
          [hb.x, top(hb), hb.z, tb / TEXTURE_METRES, nHidden / TEXTURE_METRES],
          [ha.x, top(ha), ha.z, ta / TEXTURE_METRES, nHidden / TEXTURE_METRES],
        ],
        upAt(fa.x, top(fa), fa.z, up),
      );
      want.set(-n.x, 0, -n.z);
      quad(
        [
          [fa.x, foot(fa), fa.z, ta / TEXTURE_METRES, foot(fa) / TEXTURE_METRES],
          [fb.x, foot(fb), fb.z, tb / TEXTURE_METRES, foot(fb) / TEXTURE_METRES],
          [fb.x, top(fb), fb.z, tb / TEXTURE_METRES, top(fb) / TEXTURE_METRES],
          [fa.x, top(fa), fa.z, ta / TEXTURE_METRES, top(fa) / TEXTURE_METRES],
        ],
        want,
      );
      // The back, past each end by a lap (see `PLINTH_LAP`).
      const la = at(j === 0 ? ta - PLINTH_LAP : ta, nHidden);
      const lb = at(j === strips - 1 ? tb + PLINTH_LAP : tb, nHidden);
      want.set(n.x, 0, n.z);
      quad(
        [
          [la.x, foot(la), la.z, ta / TEXTURE_METRES, foot(la) / TEXTURE_METRES],
          [lb.x, foot(lb), lb.z, tb / TEXTURE_METRES, foot(lb) / TEXTURE_METRES],
          [lb.x, top(lb), lb.z, tb / TEXTURE_METRES, top(lb) / TEXTURE_METRES],
          [la.x, top(la), la.z, ta / TEXTURE_METRES, top(la) / TEXTURE_METRES],
        ],
        want,
      );
    }
    for (const [tt, outward] of [[drawnMin, -1], [drawnMax, 1]] as const) {
      const f = at(tt, nFront);
      const b = at(tt, nBack);
      want.set(t.x * outward, 0, t.z * outward);
      quad(
        [
          [f.x, foot(f), f.z, nFront / TEXTURE_METRES, foot(f) / TEXTURE_METRES],
          [b.x, foot(b), b.z, nBack / TEXTURE_METRES, foot(b) / TEXTURE_METRES],
          [b.x, top(b), b.z, nBack / TEXTURE_METRES, top(b) / TEXTURE_METRES],
          [f.x, top(f), f.z, nFront / TEXTURE_METRES, top(f) / TEXTURE_METRES],
        ],
        want,
      );
    }
  }

  const geometry = new BufferGeometry();
  geometry.setAttribute('position', new BufferAttribute(new Float32Array(positions), 3));
  geometry.setAttribute('uv', new BufferAttribute(new Float32Array(uvs), 2));
  geometry.setIndex(indices);
  geometry.computeVertexNormals();
  const mesh = new Mesh(geometry, bridgeMaterials().stone);
  mesh.name = 'plinth';
  mesh.castShadow = true;
  mesh.receiveShadow = true;
  return { solids, mesh };
}

interface ShellGeometry {
  /**
   * **Where the shell drew each abutment face**, as `along`: `plus` on the
   * positive side, `minus` (negative) on the other.
   *
   * The face is drawn at the first ring outside the opening, and the rings are
   * spread evenly over the bridge (see the note on `alongs`). So a drawn face
   * stands at or behind `ARCH_SPAN_HALF`, by anything up to one ring's
   * spacing, while the abutment's collider stands exactly at
   * `ARCH_SPAN_HALF`. {@link buildPlinths} reaches back to the drawn face,
   * so that no daylight shows between the plinth and the face above it.
   */
  readonly abutmentAlong: { readonly plus: number; readonly minus: number };
  readonly stone: BufferGeometry;
  readonly coping: BufferGeometry;
  /**
   * **The outer face of the masonry, in plan, as the sweep actually drew it** —
   * one entry per ring, `[x, z]` on each side.
   *
   * The same medicine `parapetLine` below is for the coping, applied to the
   * paving. `pavingHeightAt` used to decide where lifted paving stops by asking
   * the *analytic* frame (`footprint.covers`, an `across` measured on a curved
   * spine), while the stone is **drawn** as a polyline of straight chords
   * between these points. On the outside of a curve a chord sits inside the arc
   * it approximates, so a point the frame calls "inside the bridge" can be
   * outside the triangles that were really drawn — and the error grows with
   * ramp length, because a longer ramp accumulates more curve: measured
   * **0.371 m** of paving hanging past the stone on a 22 m bridge against
   * **0.513 m** on a 36.7 m one.
   *
   * That length-dependence is why the bug survived a whole PR's worth of
   * measurement: it was all taken on the short geometry. One owner now — the
   * paving is lifted exactly where this polygon says there is stone under it.
   */
  readonly planEdge: readonly {
    readonly plus: readonly [number, number];
    readonly minus: readonly [number, number];
  }[];

  /**
   * **The parapet top line the shell actually drew**, one entry per ring:
   * `[side +1, side -1]` world heights at that `along`.
   *
   * Handed to `bridgeStonework.ts`'s `buildCopingRun` so the modelled coping
   * sits on the wall that *exists* rather than on the wall the formula
   * describes. Those are not the same thing: the drawn wall is this polyline,
   * sampled every `SHELL_STEP`, and near a ramp foot `parapetHeightFor`
   * collapses across its whole taper window inside a single 0.6 m step. Asking
   * the continuous function where to put a stone put blocks up to **0.505 m**
   * above the stone they were supposed to be sitting on (measured, canonical
   * seed, both bridges) — invisible in code, and exactly the "two definitions
   * of one thing" this file keeps being bitten by. One owner: whatever the
   * sweep drew.
   */
  readonly parapetLine: readonly {
    readonly along: number;
    /** Parapet top, world height, `[side +1, side -1]`. */
    readonly top: readonly [number, number];
    /** The road surface at that ring — so a consumer can tell how much parapet
     * there actually is here without re-deriving the taper. */
    readonly surface: number;
  }[];
}

/**
 * Sweeps the masonry shell along the frame: road top, both spandrel/parapet
 * walls (outer and inner faces), the tunnel soffit (flat crown span and
 * curved haunches alike, one continuous surface — see the soffit-quad note
 * below), and the abutment faces at the tunnel mouths. Indexed quads;
 * normals computed at the end (toon shading forgives averaged normals on
 * near-planar strips).
 */
function buildShellGeometry(
  frame: import('./bridgeSpine').SpineFrame,
  shift: number,
  lengthNeg: number,
  lengthPos: number,
  roadHalf: number,
  halfAcross: number,
  surfaceProfile: (x: number, z: number, along: number) => number,
  arch: ArchCurve,
  tangentY: (x: number, z: number, rise: number) => number,
  parapetTopFor: (surface: number, outerX: number, outerZ: number) => number,
): ShellGeometry {
  const soffitRiseAt = (alongAbs: number): number => arch.soffitAt(alongAbs);
  const springRise = arch.springY;
  const positions: number[] = [];
  const uvs: number[] = [];
  const indices: number[] = [];
  const parapetLine: { along: number; top: [number, number]; surface: number }[] = [];
  const planEdge: { plus: [number, number]; minus: [number, number] }[] = [];
  const abutmentAlong = { plus: ARCH_SPAN_HALF, minus: -ARCH_SPAN_HALF };
  // The tunnel soffit's own triangles — kept apart from `indices` so they
  // land in one contiguous run at the end, ready for a second
  // `BufferGeometry` group carrying `archStoneTexture` (see the return
  // below). Same vertex buffer as everything else; only which draw call
  // reads which indices differs.
  const voussoirIndices: number[] = [];
  const copingPositions: number[] = [];
  const copingUvs: number[] = [];
  const copingIndices: number[] = [];

  const vertex = (x: number, y: number, z: number, u: number, v: number): number => {
    positions.push(x, y, z);
    uvs.push(u, v);
    return positions.length / 3 - 1;
  };
  const copingVertex = (x: number, y: number, z: number, u: number, v: number): number => {
    copingPositions.push(x, y, z);
    copingUvs.push(u, v);
    return copingPositions.length / 3 - 1;
  };
  const quad = (into: number[], a: number, b: number, c: number, d: number): void => {
    into.push(a, b, c, a, c, d);
  };

  // Ring samples along the hump. Each ring carries the indices of the
  // previous ring's vertices per strip, so strips join into quads.
  interface Ring {
    readonly outerBottom: [number, number]; // [side +1, side -1]
    // No `outerTop`. There was one, built at the parapet top and consumed by no
    // quad at all — it was an exact duplicate of course 0's top vertices, and it
    // is what made #489 look for a while like the top of the wall was drawn when
    // it was not. A vertex nothing reads is a false signal to the next person
    // holding a profiler or a diff, so it goes rather than staying as decoration.
    /** The coursed outer face: per side, two vertex indices per course (its
     * own top and bottom, at its own recess). See {@link COURSE_HEIGHT}. */
    readonly courses: [number[], number[]];
    /** The same columns' clamped world `y`, two per course, so the horizontal
     * reveal between two courses can ask what height it would be drawn at. */
    readonly courseYs: [number[], number[]];
    /** This ring's parapet top, per side — the plane the coping strip caps. */
    readonly top: [number, number];
    /** This ring's road surface — with {@link top}, how much parapet there
     * actually is here, which is what decides whether a coping block is laid. */
    readonly surface: number;
    /**
     * The terrain at this ring's own outer face, per side — or `-Infinity`
     * inside the tunnel, where the flank stands in open air over the railway
     * and nothing is buried. What the reveal below asks to find out whether it
     * is drawing a horizontal face underground.
     */
    readonly groundOuter: [number, number];
    readonly innerBottom: [number, number]; // parapet inner face, at road
    readonly innerTop: [number, number];
    readonly roadA: number; // road edge, side +1
    readonly roadB: number; // road edge, side -1
    readonly soffitA: number | null; // arch soffit edge, side +1 (across)
    readonly soffitB: number | null;
    readonly copingOuter: [number, number];
    readonly copingInner: [number, number];
  }

  // **Rings spread evenly over the bridge, not a fixed step with a remainder.**
  // Stepping by `SHELL_STEP` and then pushing `lengthPos` leaves a final
  // segment of whatever is left over — length `(lengthPos + lengthNeg) mod
  // SHELL_STEP`, which is arbitrarily small and, on the shortened bridges, was
  // 0.027 m on the canonical seed's `bridge-226.0`. That stub is harmless in
  // the swept shell (a thin quad) and *not* harmless downstream:
  // `bridgeStonework.ts`'s `buildCopingRun` lays one stone per segment and
  // scales it by `(length - COPING_JOINT) / (COPING_LENGTH - COPING_JOINT)`,
  // so a segment shorter than the 0.05 m joint scales the stone by a
  // **negative** factor — it turns inside out, its base stops following the
  // wall, and #360's coping invariant caught it floating 0.033 m over the
  // parapet on four of the five seeds.
  //
  // Dividing the span into a whole number of equal steps keeps every segment
  // within a quarter of `SHELL_STEP` of it and cannot produce a degenerate
  // one, so the stub cannot come back the next time a bridge changes length.
  // Fixed here rather than guarded in `buildCopingRun` because the sliver ring
  // is this function's own artefact, and every consumer of `parapetLine`
  // inherits it.
  const alongs: number[] = [];
  const spanTotal = lengthPos + lengthNeg;
  const ringSteps = Math.max(1, Math.round(spanTotal / SHELL_STEP));
  for (let i = 0; i <= ringSteps; i += 1) alongs.push(-lengthNeg + (spanTotal * i) / ringSteps);

  // --- the course levels ----------------------------------------------------
  //
  // **The flank is coursed masonry, not one smooth face.** The outer wall runs
  // from the parapet top all the way down to half a metre under the terrain,
  // which is right and stays — it is what stops a bridge floating over its own
  // ground with a seam. But drawn as a single quad it reads, at a child's eye
  // height at the ramp foot, as a bare embankment with a thin strip of parapet
  // balanced on it: Jim's *"the bridge also doesn't look great"*, 2026-08-29.
  //
  // So the face is stepped into courses at **fixed world heights** — every
  // course is genuinely level, right along the bridge and across both flanks,
  // the way a real coursed wall is. Levels are anchored on the **top of the
  // parapet** so the top course lands square under the coping rather than
  // wherever the arithmetic finished.
  //
  // **Anchored on `highestTop`, the drawn wall top — never on `crownY`, the
  // road's own crown.** That was issue #489: Jim, 2026-09-03, *"bridges have a
  // hole in them and their near side, above the arch where some of the wall is
  // missing"*. The ladder started at `crownY`, so no course level ever existed
  // above it, and `buildCourses` below clamps every column into the levels it
  // is given — which put the top of the drawn outer face at the road crown
  // while the wall it was meant to be facing carried on up to
  // `parapetTopFor(...)`, i.e. `PARAPET_HEIGHT + PARAPET_CROWN_LIFT` = 1.17 m
  // higher. That band had no outer face at all. The inner face and the
  // `wallTop` cap were drawn full height and are single-sided, so the game
  // camera looked straight through the missing face to the grass beyond.
  //
  // It read as an *arch* bug — and the issue reasonably guessed at one — purely
  // because the band is widest where the parapet stands highest, which is the
  // crown, which is directly over the arch. Measured on the built park it was
  // every bridge on all sixteen pool seeds, a 1.05 m contiguous see-through
  // band on all 23 of them, independent of span: the giveaway that the arch had
  // nothing to do with it, since spans vary and the band did not.
  // `pnpm run measure:bridge-parapet` is that measurement, and
  // `everyBridgeParapetHasAnOuterFace` in `test/procgen/invariants.ts` is what
  // stops it coming back.
  //
  // The collider was never wrong here: `guardRails` takes its `topHeight` from
  // `parapetTopFor` too, so the masonry stayed solid throughout — she could see
  // through the bridge but never walk through it.
  //
  // Alternate courses are recessed `COURSE_RECESS` inward. Inward, never
  // outward: `halfAcross` is the width the footprint search actually cleared
  // (`bridgeFootprint.ts`), and a course proud of it would put masonry on
  // ground nothing checked. So the widest the wall ever gets is exactly what
  // it was before, and the coursing is cut *into* that envelope.
  //
  // Every ring carries the same number of course vertices even where the wall
  // is short, each clamped into that ring's own top and bottom. The degenerate
  // (zero-height) courses that leaves cost two vertices and draw nothing; the
  // alternative — a per-ring course count — makes the strip between two
  // neighbouring rings unjoinable, which is a hole in the mesh, which is the
  // one thing this bridge has already been reported for twice.
  let highestTop = -Infinity;
  let lowestBottom = Infinity;
  for (const along of alongs) {
    for (const side of [1, -1] as const) {
      const outer = frame.worldAt(along, halfAcross * side, shift);
      const outerSurface = surfaceProfile(outer.x, outer.z, along);
      highestTop = Math.max(highestTop, parapetTopFor(outerSurface, outer.x, outer.z));
      lowestBottom = Math.min(lowestBottom, worldYAtAltitude(outer.x, outer.z, -0.5));
    }
  }
  {
    const mouth = frame.worldAt(0, 0, shift);
    lowestBottom = Math.min(lowestBottom, tangentY(mouth.x, mouth.z, soffitRiseAt(0) - 0.5));
  }
  const courseLevels: number[] = [];
  for (let y = highestTop; y > lowestBottom - COURSE_HEIGHT; y -= COURSE_HEIGHT) {
    courseLevels.push(y);
  }
  if (courseLevels.length < 2) courseLevels.push(lowestBottom);
  const courseCount = courseLevels.length - 1;

  let previous: Ring | null = null;
  let previousAlong = 0;
  for (const along of alongs) {
    const centre = frame.pointAt(along);
    const world = (across: number): { x: number; z: number } => ({
      x: centre.x + centre.acrossX * (across + shift),
      z: centre.z + centre.acrossZ * (across + shift),
    });
    const roadPlus = world(roadHalf);
    const roadMinus = world(-roadHalf);
    const outerPlus = world(halfAcross);
    const outerMinus = world(-halfAcross);
    const surface = surfaceProfile(
      centre.x + centre.acrossX * shift,
      centre.z + centre.acrossZ * shift,
      along,
    );
    // The stone the paving is laid on, not the surface a child walks at —
    // see `clearance.ts`'s `BRIDGE_ROAD_BED_DROP`, one of the three terms
    // `BRIDGE_DECK_DEPTH` is now derived from. The parapets' inner faces
    // start here too,
    // so no gap opens between the bed and the wall beside it.
    //
    // **Each point of the cross-section gets the surface at its OWN plan point,
    // not the centreline's.** A deck is flat across its width only on flat
    // ground; on this planet the ground leans across the bridge as well as
    // along it, so one centre-derived world `y` stretched across `2·halfAcross`
    // of leaning ground draws a road that is level in world space while the
    // walk surface under it is not. `heightAt` already answers per plan point,
    // so a shell built off the centre alone is the drawn stone disagreeing with
    // the surface a child actually stands on — this repo's "two definitions of
    // one thing", across the width instead of along the length.
    const surfaceRoadPlus = surfaceProfile(roadPlus.x, roadPlus.z, along);
    const surfaceRoadMinus = surfaceProfile(roadMinus.x, roadMinus.z, along);
    const surfaceOuterPlus = surfaceProfile(outerPlus.x, outerPlus.z, along);
    const surfaceOuterMinus = surfaceProfile(outerMinus.x, outerMinus.z, along);
    const roadBedPlus = surfaceRoadPlus - BRIDGE_ROAD_BED_DROP;
    const roadBedMinus = surfaceRoadMinus - BRIDGE_ROAD_BED_DROP;
    const inTunnel = Math.abs(along) < ARCH_SPAN_HALF;
    // A rise in the tangent frame; each reader converts it at its own plan
    // point, so the soffit leans with the ground the way the arch really does.
    const soffitRise = soffitRiseAt(Math.abs(along));
    const soffitPlus = tangentY(outerPlus.x, outerPlus.z, soffitRise);
    const soffitMinus = tangentY(outerMinus.x, outerMinus.z, soffitRise);
    // Buried half a metre along the LOCAL up, not down the world `y` axis —
    // `terrainHeight(x, z) - 0.5` buries only `0.5 · cos θ`, which at the
    // park's reach is 0.34 m and leaves a wall hovering over its own ground.
    const bottomPlus = inTunnel
      ? soffitPlus
      : Math.min(
          worldYAtAltitude(outerPlus.x, outerPlus.z, -0.5),
          worldYAtAltitude(roadPlus.x, roadPlus.z, -0.5),
        );
    const bottomMinus = inTunnel
      ? soffitMinus
      : Math.min(
          worldYAtAltitude(outerMinus.x, outerMinus.z, -0.5),
          worldYAtAltitude(roadMinus.x, roadMinus.z, -0.5),
        );
    // The parapet tapers out where the hump is barely above the ground —
    // see `parapetHeightFor`; the collision walls follow the same rule.
    const parapetTopPlus = parapetTopFor(surfaceOuterPlus, outerPlus.x, outerPlus.z);
    const parapetTopMinus = parapetTopFor(surfaceOuterMinus, outerMinus.x, outerMinus.z);
    const u = along / TEXTURE_METRES;

    // The coursed outer face for this ring — two vertices per course, at that
    // course's own recess, clamped into this ring's own wall. See the course
    // levels above.
    const buildCourses = (
      topY: number,
      bottomY: number,
      side: 1 | -1,
    ): { column: number[]; ys: number[] } => {
      const column: number[] = [];
      const ys: number[] = [];
      for (let course = 0; course < courseCount; course += 1) {
        const recess = course % 2 === 0 ? 0 : COURSE_RECESS;
        const face = frame.worldAt(along, (halfAcross - recess) * side, shift);
        const levelTop = snapToWallTop(courseLevels[course] as number, topY);
        const levelBottom = snapToWallTop(courseLevels[course + 1] as number, topY);
        const yTop = Math.min(topY, Math.max(bottomY, levelTop));
        const yBottom = Math.min(topY, Math.max(bottomY, levelBottom));
        column.push(
          vertex(face.x, yTop, face.z, u, yTop / TEXTURE_METRES),
          vertex(face.x, yBottom, face.z, u, yBottom / TEXTURE_METRES),
        );
        // Kept beside the indices so the reveal below can ask how high it is
        // about to be drawn without reading vertices back out of the buffer.
        ys.push(yTop, yBottom);
      }
      return { column, ys };
    };
    /** This ring's own wall top, per side — what a course clamps up against. */
    const ringTop: [number, number] = [parapetTopPlus, parapetTopMinus];

    const coursesPlus = buildCourses(parapetTopPlus, bottomPlus, 1);
    const coursesMinus = buildCourses(parapetTopMinus, bottomMinus, -1);

    const ring: Ring = {
      outerBottom: [
        vertex(outerPlus.x, bottomPlus, outerPlus.z, u, bottomPlus / TEXTURE_METRES),
        vertex(outerMinus.x, bottomMinus, outerMinus.z, u, bottomMinus / TEXTURE_METRES),
      ],
      courses: [coursesPlus.column, coursesMinus.column],
      courseYs: [coursesPlus.ys, coursesMinus.ys],
      top: ringTop,
      surface,
      groundOuter: inTunnel
        ? [-Infinity, -Infinity]
        : [terrainHeight(outerPlus.x, outerPlus.z), terrainHeight(outerMinus.x, outerMinus.z)],
      innerBottom: [
        vertex(roadPlus.x, roadBedPlus, roadPlus.z, u, roadBedPlus / TEXTURE_METRES),
        vertex(roadMinus.x, roadBedMinus, roadMinus.z, u, roadBedMinus / TEXTURE_METRES),
      ],
      innerTop: [
        vertex(roadPlus.x, parapetTopPlus, roadPlus.z, u, parapetTopPlus / TEXTURE_METRES),
        vertex(roadMinus.x, parapetTopMinus, roadMinus.z, u, parapetTopMinus / TEXTURE_METRES),
      ],
      roadA: vertex(roadPlus.x, roadBedPlus, roadPlus.z, u, roadHalf / TEXTURE_METRES),
      roadB: vertex(roadMinus.x, roadBedMinus, roadMinus.z, u, -roadHalf / TEXTURE_METRES),
      // `v` spans a flat 0..1 across the whole tunnel width, never scaled by
      // `TEXTURE_METRES` the way every other surface's `v` is: a voussoir is
      // ONE course, uninterrupted for the tunnel's full depth, so
      // `archStoneTexture` must never see more than one vertical repeat of
      // itself here regardless of how wide the tunnel is — a scaled `v`
      // reintroduced a phantom horizontal joint partway across every stone
      // the moment the width exceeded one texture tile.
      soffitA: inTunnel ? vertex(outerPlus.x, soffitPlus, outerPlus.z, u, 1) : null,
      soffitB: inTunnel ? vertex(outerMinus.x, soffitMinus, outerMinus.z, u, 0) : null,
      // Flush with the parapet top, not 6 cm proud of it: this is the wall's
      // own top *face* now, and the coping that stands on it is modelled
      // stone (`bridgeStonework.ts`), not this strip.
      copingOuter: [
        copingVertex(outerPlus.x, parapetTopPlus, outerPlus.z, u, 0),
        copingVertex(outerMinus.x, parapetTopMinus, outerMinus.z, u, 0),
      ],
      copingInner: [
        copingVertex(roadPlus.x, parapetTopPlus, roadPlus.z, u, 1),
        copingVertex(roadMinus.x, parapetTopMinus, roadMinus.z, u, 1),
      ],
    };

    if (previous) {
      // Road surface (up).
      quad(indices, previous.roadB, previous.roadA, ring.roadA, ring.roadB);
      for (const side of [0, 1] as const) {
        // Inner parapet face, and the spandrel underside. The outer face is
        // no longer one quad from bottom to top — it is the coursed column
        // built below, so that a 15 m flank reads as stonework rather than as
        // a smooth embankment (see the course levels above).
        if (side === 0) {
          // Inner parapet face, above the road.
          quad(indices, previous.innerTop[0], ring.innerTop[0], ring.innerBottom[0], previous.innerBottom[0]);
          // Spandrel underside: the solid stone between the road bed
          // (`innerBottom`, at the road's own edge) and the soffit/ground
          // (`outerBottom`, at the masonry's outer edge) had no face
          // closing its own bottom. Outside the tunnel `outerBottom` sits
          // underground, so the gap was never seen; inside the tunnel it
          // is the soffit itself, well below the road, and the gap stood
          // open — Jim's "there's still a big hole in the mesh"
          // (2026-08-24): looking up into the tunnel mouth from outside, a
          // sightline could pass the soffit's own outer edge and the
          // single-sided road-top plane both, with nothing behind either.
          quad(indices, previous.innerBottom[0], ring.innerBottom[0], ring.outerBottom[0], previous.outerBottom[0]);
        } else {
          quad(indices, previous.innerTop[1], previous.innerBottom[1], ring.innerBottom[1], ring.innerTop[1]);
          quad(indices, previous.innerBottom[1], previous.outerBottom[1], ring.outerBottom[1], ring.innerBottom[1]);
        }
        // The coursed outer face: one quad per course, plus the horizontal
        // reveal between a course and the recessed one under it. That reveal
        // is the whole point — it is the shadow line that makes the flank read
        // as masonry from the ground, and it is real geometry, so it survives
        // into the silhouette instead of living in a texture.
        const before = previous.courses[side];
        const now = ring.courses[side];
        for (let course = 0; course < courseCount; course += 1) {
          const bt = before[course * 2] as number;
          const bb = before[course * 2 + 1] as number;
          const nt = now[course * 2] as number;
          const nb = now[course * 2 + 1] as number;
          if (side === 0) quad(indices, bb, nb, nt, bt);
          else quad(indices, bb, bt, nt, nb);
          if (course + 1 < courseCount) {
            // **Not where the reveal would be drawn in the coping's own
            // plane** (#472).
            //
            // Every ring carries the same number of course vertices, clamped
            // into that ring's own wall, so a short wall leaves the upper
            // courses collapsed to zero height at the parapet top — which is
            // deliberate and stated above, because a per-ring course count
            // makes the strip between two rings unjoinable. What was not
            // intended is that the *reveal* under a collapsed course is a
            // horizontal quad sitting exactly at that parapet top, 6 cm wide,
            // running the whole length of the flank — and the `wallTop` coping
            // strip is a horizontal quad at the same height covering the same
            // 6 cm. That is 18 of the game's coplanar seams, one per bridge,
            // 4 m² of strobing along a wall a child walks beside; and where
            // `parapetHeightFor` has tapered the parapet away to nothing at
            // the ramp feet, the same face lands in the park terrain's plane
            // as well, which is 8 seams more.
            //
            // Deleting it loses nothing, which is why this is the fix
            // `ART_DIRECTION.md` §7 asks for rather than an offset: the coping
            // spans from `halfAcross` inward past every course's recess, so it
            // already closes the wall at exactly this height. The reveal is
            // surplus geometry that only exists because the collapsed course
            // above it has no face for it to step to.
            //
            // **Under the coping counts as at the top** (#489). The test was an
            // exact `>=` against the wall top, which catches a course collapsed
            // *precisely* there and misses one collapsed a millimetre under it —
            // and a millimetre under it the reveal is still a horizontal face
            // fighting the `wallTop` cap. #489 moved the course levels (they now
            // hang off the wall top rather than the road crown), which simply
            // reshuffled which rings land on that coincidence: four baselined
            // `shell|wallTop` seams went away and three fresh ones appeared.
            //
            // `COPING_SINK` is the honest depth to use rather than a tolerance
            // invented here: `buildCopingRun` seats every block that far below
            // the drawn wall top, so the band from `top - COPING_SINK` to `top`
            // is *inside the coping stone*. A face there is hidden by
            // construction, which is what makes deleting it the ART_DIRECTION §7
            // fix and not a maintained stand-off.
            //
            // **But only where there is actually a stone to hide under, and
            // that question has one owner.** `buildCopingRun` lays no block on a
            // segment whose parapet is shorter than the block is thick, so on a
            // tapered ramp foot the slack was deleting reveals with open sky
            // above them and no cap closing the step — 50 of them across 12 of
            // the 16 pool seeds, 16–77 mm below a wall top standing 0.00–0.10 m
            // proud of the road, every one introduced by this branch. Asking
            // `min(parapet) >= COPING_HEIGHT` here is the *same* test that
            // function makes, so the two cannot drift into two definitions of
            // "is there coping here" (CLAUDE.md's most-cited bug); where there
            // is no block, the exact `>= top` test is what applies, as it did
            // before.
            const copingHere =
              Math.min(
                (previous.top[side] as number) - previous.surface,
                (ring.top[side] as number) - ring.surface,
              ) >= COPING_HEIGHT;
            // Where no block is laid, the `wallTop` cap is still there — it is
            // drawn for every ring pair on both flanks, unconditionally — so a
            // reveal landing *in the cap's own plane* still fights it and still
            // has to go. What it must not do is take a genuine ledge with it.
            //
            // The two are cleanly separable, measured across the pool: the
            // strays this branch was deleting sat **16–77 mm** below the wall
            // top, while a reveal actually fighting the cap sits **1.5 mm**
            // under it (seed 225's `bridge-244.0`). So the test is a shape one —
            // *is the course above this reveal a real course, or a clamping
            // artefact?* — at a hundredth of `COURSE_HEIGHT`, which is 7 mm and
            // falls in the middle of that gap. A course 0.2% of a course tall is
            // the arithmetic landing on the wall top by coincidence; one 2–11%
            // of a course tall is masonry somebody can see.
            const artefact = COURSE_HEIGHT / 100;
            const sink = copingHere ? COPING_SINK : artefact;
            const revealAtTop =
              (previous.courseYs[side][course * 2 + 1] as number) >=
                (previous.top[side] as number) - sink &&
              (ring.courseYs[side][course * 2 + 1] as number) >=
                (ring.top[side] as number) - sink;
            // **And not where it would be drawn in the ground** (#489).
            //
            // The flank deliberately runs half a metre below the terrain so a
            // bridge does not float over its own ground with a seam. Course
            // levels are fixed world heights and the terrain undulates, so
            // somewhere along a 30 m flank one boundary always grazes the
            // grass — and a reveal is a horizontal 6 cm shelf, so where it
            // grazes it shares the ground's plane. That is the same seam the
            // baselined `terrain|<bridge>/wallTop` entries already record at
            // the ramp feet; re-anchoring the ladder for #489 moved which
            // level does the grazing, so it had to be closed properly rather
            // than re-baselined.
            //
            // `COURSE_RECESS` is the depth to use, and for the same reason
            // `COPING_SINK` is the right one above: it is the ledge's own
            // width, owned by the geometry rather than invented here. A 6 cm
            // shelf standing less than its own width out of the grass is not
            // reading as masonry to anybody, so deleting it is the
            // ART_DIRECTION §7 answer where nudging it would not be.
            //
            // **Measured across all sixteen pool seeds, and the threshold is
            // saturated — read this before changing anything near it.** Of
            // 2241 reveals this clause deletes, 209 stand *above* the terrain
            // rather than under it, 110 of those by more than 30 mm, and the
            // worst is **59.9 mm against the 60 mm threshold**. So there is
            // essentially no headroom: a face is being deleted within 0.1 mm of
            // the limit, and any change that lifts the coursing or moves the
            // terrain under a flank can push one back over and reopen the seam
            // `check:coplanar` is currently green on.
            //
            // This comment first said "2–19 mm", which was measured on two
            // bridges of one seed and read as 3× headroom where there is none.
            // The reviewer caught it. `scripts/measure-bridge-parapet.mts` is
            // the see-through half; the deletion counts above come from
            // instrumenting this clause directly across the pool, and anyone
            // touching it should re-run that rather than trust these numbers,
            // which are a measurement and will go stale like any other.
            //
            // Only the reveal goes. The vertical course faces stay: a wall does
            // not share a plane with a hillside, so they cost nothing and they
            // are what stops the buried stretch opening up on a slope.
            const revealInGround =
              (previous.courseYs[side][course * 2 + 1] as number) <=
                (previous.groundOuter[side] as number) + COURSE_RECESS &&
              (ring.courseYs[side][course * 2 + 1] as number) <=
                (ring.groundOuter[side] as number) + COURSE_RECESS;
            if (!revealAtTop && !revealInGround) {
              const bnt = before[(course + 1) * 2] as number;
              const nnt = now[(course + 1) * 2] as number;
              if (side === 0) quad(indices, bb, bnt, nnt, nb);
              else quad(indices, bb, nb, nnt, bnt);
            }
          }
        }

        // Coping (parapet top): outer edge to inner edge.
        quad(
          copingIndices,
          previous.copingOuter[side],
          ring.copingOuter[side],
          ring.copingInner[side],
          previous.copingInner[side],
        );
      }
      // Tunnel soffit (down) — one continuous swept surface, flat crown and
      // curved haunch alike, wherever both rings are in the tunnel at all.
      // `soffitAt` already returns the flat `soffitCrownY` for the crown
      // span, so this single sweep draws that span too; it used to stop
      // short of the crown and leave that span to a separately transformed
      // `deckMesh` box instead, which followed only the frame's tangent at
      // along=0. On a curving spine the box's straight edges parted company
      // with this sweep's curved ring at the very seam between them —
      // measured live, a wedge of daylight through the stonework at both
      // top corners of the tunnel mouth (Jim, 2026-08-24, "there's still a
      // big hole in the mesh"). One continuous ring cannot lose a face at a
      // seam it no longer has (CLAUDE.md: "build the shell as geometry, not
      // as trimmed angles").
      if (
        previous.soffitA !== null &&
        previous.soffitB !== null &&
        ring.soffitA !== null &&
        ring.soffitB !== null
      ) {
        quad(voussoirIndices, previous.soffitA, previous.soffitB, ring.soffitB, ring.soffitA);
      }
      // Abutment faces: the ring where the tunnel begins/ends gets a
      // vertical quad from the ground to the springing, closing the
      // masonry face a rider looks at from inside the tunnel.
      const wasTunnel = Math.abs(previousAlong) < ARCH_SPAN_HALF;
      const isTunnel = Math.abs(along) < ARCH_SPAN_HALF;
      if (wasTunnel !== isTunnel) {
        const edgeRing = isTunnel ? previous : ring;
        const face = isTunnel ? 1 : -1; // which way the face looks (into the tunnel)
        if (isTunnel) abutmentAlong.minus = previousAlong;
        else abutmentAlong.plus = along;
        const a = edgeRing.outerBottom[0];
        const b = edgeRing.outerBottom[1];
        // Rebuild two vertices at the springing height straight above the
        // bottom pair, then a quad between them.
        const ax = positions[a * 3] as number;
        const az = positions[a * 3 + 2] as number;
        const bx = positions[b * 3] as number;
        const bz = positions[b * 3 + 2] as number;
        const groundA = terrainHeight(ax, az) - 0.5;
        const groundB = terrainHeight(bx, bz) - 0.5;
        const v0 = vertex(ax, groundA, az, 0, groundA / TEXTURE_METRES);
        const v1 = vertex(bx, groundB, bz, halfAcross / TEXTURE_METRES, groundB / TEXTURE_METRES);
        const springB = tangentY(bx, bz, springRise);
        const springA = tangentY(ax, az, springRise);
        const v2 = vertex(bx, springB, bz, halfAcross / TEXTURE_METRES, springB / TEXTURE_METRES);
        const v3 = vertex(ax, springA, az, 0, springA / TEXTURE_METRES);
        if (face > 0) quad(indices, v0, v1, v2, v3);
        else quad(indices, v0, v3, v2, v1);

        // **The haunch: from the top of this face, through the springing, up
        // the arch to the first ring's soffit.** The rings are spread evenly
        // (see `alongs`), so none of them lands on the springing at
        // ±`ARCH_SPAN_HALF`. The sweep above therefore starts the soffit at
        // the first ring inside the tunnel, where a three-centred arch has
        // already climbed most of its haunch. Nothing used to draw the steep
        // foot of the vault below that ring: a slot the tunnel's full length,
        // 1.2-1.3 m tall and 0.6 m deep on seed 5, open to the sky through
        // the single-sided masonry behind it. Jim, 6 Dec 2026, on #820's
        // preview: *"the hole is still there, and it isn't thin, it is
        // obvious."* It was on main too. A manifold check found it, where
        // looking for it by eye had not: in headless Blender, after merging
        // by distance, this face's top edge and that ring's soffit edge were
        // both open boundaries with nothing between them.
        //
        // So the strip is drawn here, on the arch's own curve
        // (`ArchCurve.at`, by arc length, so the near-vertical foot gets as
        // many facets as the rest of it). It shares the inner ring's soffit
        // vertices, and its face-top vertices sit exactly on this face's.
        // The rings are left alone, because the coping run, `parapetLine`,
        // the plinths and the colliders are all keyed to them.
        //
        // **Its facets break at the voussoirs' middles and joints, never at
        // an even step.** Each stone's inner face is flat and touches the curve
        // at its middle. A facet centred there would lie parallel to it, a few
        // millimetres in front. Breaking at the middle and at each joint
        // instead puts every facet's own middle a quarter-pitch away, about
        // 3.4 degrees off the stone's face. An even 0.15 m step did land on
        // one stone exactly: `check:coplanar`, seed 8, 0.039 m² at 3.5 mm.
        const inner = isTunnel ? ring : previous;
        const innerAlong = isTunnel ? along : previousAlong;
        if (inner.soffitA !== null && inner.soffitB !== null) {
          const end = isTunnel ? -1 : 1; // which end of the tunnel this is, in `along`
          const faceAlong = isTunnel ? previousAlong : along;
          const reach = Math.abs(innerAlong);
          // The arc length to the inner ring: `at(s).along` rises with `s`.
          let lo = 0;
          let hi = arch.arcHalf;
          for (let k = 0; k < 48; k += 1) {
            const mid = (lo + hi) / 2;
            if (arch.at(mid).along < reach) lo = mid;
            else hi = mid;
          }
          const sInner = (lo + hi) / 2;
          interface Rung {
            readonly a: number;
            readonly b: number;
          }
          const u = (fromInner: number): number => (innerAlong + end * fromInner) / TEXTURE_METRES;
          const rungAt = (signedAlong: number, rise: number, fromInner: number): Rung => {
            const c = frame.pointAt(signedAlong);
            const plusX = c.x + c.acrossX * (halfAcross + shift);
            const plusZ = c.z + c.acrossZ * (halfAcross + shift);
            const minusX = c.x + c.acrossX * (-halfAcross + shift);
            const minusZ = c.z + c.acrossZ * (-halfAcross + shift);
            return {
              a: vertex(plusX, tangentY(plusX, plusZ, rise), plusZ, u(fromInner), 1),
              b: vertex(minusX, tangentY(minusX, minusZ, rise), minusZ, u(fromInner), 0),
            };
          };
          // Inner ring outward, then put into the sweep's own (increasing
          // `along`) order, so every quad winds the way the soffit's do.
          const rungs: Rung[] = [{ a: inner.soffitA, b: inner.soffitB }];
          const stones = voussoirLayout(arch);
          const half = stones.pitch / 2;
          const breaks = stones.arcs.flatMap((s) => [s - half, s]);
          const sliver = stones.pitch / 8;
          for (const s of breaks) {
            if (s <= sInner + sliver || s >= arch.arcHalf - sliver) continue;
            const point = arch.at(s);
            rungs.push(rungAt(end * point.along, point.y, s - sInner));
          }
          const springToFace = Math.abs(faceAlong) - ARCH_SPAN_HALF;
          const toSpring = arch.arcHalf - sInner;
          // The springing itself, unless the face already stands on it.
          if (springToFace > sliver / 4) rungs.push(rungAt(end * ARCH_SPAN_HALF, springRise, toSpring));
          rungs.push({
            a: vertex(ax, springA, az, u(toSpring + springToFace), 1),
            b: vertex(bx, springB, bz, u(toSpring + springToFace), 0),
          });
          if (isTunnel) rungs.reverse();
          for (let k = 1; k < rungs.length; k += 1) {
            const p = rungs[k - 1] as Rung;
            const q = rungs[k] as Rung;
            quad(voussoirIndices, p.a, p.b, q.b, q.a);
          }
        }
      }
    }
    parapetLine.push({ along, top: [parapetTopPlus, parapetTopMinus], surface });
    planEdge.push({ plus: [outerPlus.x, outerPlus.z], minus: [outerMinus.x, outerMinus.z] });
    previous = ring;
    previousAlong = along;
  }

  // Two draw groups sharing one vertex buffer: the plain wall/road coursing
  // first, then the voussoir ring as one contiguous run, so `shellMesh` can
  // carry `[stone, archStone]` and Three.js reads group 1 with the second
  // material — the same mechanism `Mesh.geometry.groups` always uses for a
  // multi-material mesh, never a second, separately-transformed mesh (this
  // file's own "one surface, one texture" rule).
  const voussoirStart = indices.length;
  indices.push(...voussoirIndices);

  const stone = new BufferGeometry();
  stone.setAttribute('position', new BufferAttribute(new Float32Array(positions), 3));
  stone.setAttribute('uv', new BufferAttribute(new Float32Array(uvs), 2));
  stone.setIndex(indices);
  stone.addGroup(0, voussoirStart, 0);
  stone.addGroup(voussoirStart, voussoirIndices.length, 1);
  stone.computeVertexNormals();

  const coping = new BufferGeometry();
  coping.setAttribute('position', new BufferAttribute(new Float32Array(copingPositions), 3));
  coping.setAttribute('uv', new BufferAttribute(new Float32Array(copingUvs), 2));
  coping.setIndex(copingIndices);
  coping.computeVertexNormals();

  return { stone, coping, parapetLine, planEdge, abutmentAlong };
}
