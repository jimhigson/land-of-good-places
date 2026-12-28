import type { AnchorFootprint } from './anchors';
import { CHIP_FOOTPRINT_RADIUS } from './chipStall/dimensions';
import { KEEB_HOUSE_ARCH_FRONT_Z, KEEB_HOUSE_FOOTPRINT_RADIUS } from './keebHouse/dimensions';
import { KEEB_HOUSE_DOOR_REACH } from './keebHouse/layout';
import { PLANETARIUM_FOOTPRINT_RADIUS, PLANETARIUM_LEAVES_Z, PLANETARIUM_PORCH_FRONT_Z } from './planetarium/dimensions';
import { CASTLE_DOORMAT_LOCAL } from './building/frontDoor';
import { TOWER_DOORMAT_REACH, TOWER_DRAWN_DOOR_ALONG } from './hotel/towerDimensions';
import {
  REPTILE_DRAWN_DOOR_ALONG,
  REPTILE_FOOTPRINT_RADIUS,
  REPTILE_LIPS_REACH,
} from './reptileHouse/layout';
import { LIBRARY_DOORMAT_Z, LIBRARY_FOOTPRINT_RADIUS, LIBRARY_STEPS_FRONT_Z } from './library/layout';
import { ARCADE_FOOTPRINT_RADIUS } from './arcade/dimensions';
import {
  SPOOKY_HOUSE_DOOR_REACH,
  SPOOKY_HOUSE_FOOTPRINT_RADIUS,
} from './spookyHouse/layout';
import { SPOOKY_HOUSE_PORCH_FRONT } from './spookyHouse/dimensions';
import { ARCADE_DOOR_LEAVES_Z, ARCADE_FRAME_FRONT_Z } from './arcade/layout';
import {
  RAIL_RACE_STATION_PLOT_ID,
  STATION_BAND_MAX,
  STATION_BOUNDING_RADIUS,
  STATION_FOOTPRINT_RADIUS,
  STATION_NEAR_EDGE,
} from './railRace/stationPlot';
import { parkSeedAsked } from './parkSeedPool';
import {
  CRUISER_STATION_PLOT_ID,
  STATION_PLOT_RADIUS as CRUISER_STATION_RADIUS,
} from './coaster/stationPlot';
import {
  BALL_PIT_DEPTH,
  BALL_PIT_FLOOR_RADIUS,
  BALL_PIT_REACH,
  BALL_PIT_RIM_TOP,
  BALL_PIT_STEP_IN,
  BALL_PIT_WALL_FOOT_RADIUS,
} from './building/ballPitSize';
import { PLOT_RADII, type PlotId } from './plotRadii';
import { FAST_FOOTPRINT_RADIUS, FAST_STAIRS_REACH } from './fastCoaster/plot';
import { FLUME_FOOTPRINT_RADIUS, FLUME_STAIRS_REACH } from './flume/plot';
import { PARK_GROWTH } from './parkSize';
import { generationSeed, restartFor } from './parkRestart';
import { BUILT_SOLID_MARGIN, SPUR_PAVED_REACH } from '../core/constants';
import { PARK_SURFACE_SCALE } from './parkSize';
import { assertDeterministicMath } from '../core/deterministicMath';

// Every park is built from here, so refuse here: a park generated with the
// platform's own Math is a different park on an arm64 Mac than on the x64
// runner that ships it (core/deterministicMath.ts).
assertDeterministicMath('parkManifest');

/**
 * The park manifest — the single editable input to the layout generator.
 *
 * Decision 5 (ARCHITECTURE-DECISIONS.md): the park is generated, not
 * authored. This file is the API the family edits. **Adding an attraction is
 * adding an entry here; moving one is a re-roll or a `pin`.** Everything
 * without a `pin` is placed by the solver in `parkLayout.ts`,
 * deterministically from {@link PARK_SEED}, and `check:park` proves the
 * result is a working park.
 *
 * Only the entrance is conceptually pinned (family ruling, 02:40): it is a
 * hole in the boundary wall, not a manifest entry, and the generator keeps
 * the corridor from it clear instead of placing it.
 *
 * **Nothing here is pinned any more** (issue #241). The 28 July park was
 * held together by 15-decimal pasted pins because every entry drew from one
 * shared RNG stream, so any manifest edit re-rolled everything after it.
 * The solver now gives each entry a stream of its own
 * (`candidateRng(hashString(id), …)`), which is what makes an unpinned
 * manifest safe to edit: adding or removing an entry cannot move any other
 * entry's candidates, only (at worst) change which of them still fit.
 * `pin` survives in the type for the day the family wants to nail one thing
 * down, but the park itself is the seed's own — every park is unique
 * (Jim's ruling, 5 Aug 2026).
 */

/**
 * **This park's seed, as asked for** — its identity, read once at module
 * load. Generators read {@link PARK_SEED}, which differs only on a restart.
 *
 * It is no longer one number for everyone. Since issue #426 a new game draws
 * from `parkSeedPool.ts`'s vetted pool, so a child gets a different park each
 * time she starts one, while the park she gets is still one that has been
 * proved sound. `resolveParkSeed()` is the single owner of the choice and its
 * doc comment is the whole story: pins first (`LGP_SEED`, then `?seed=`), then
 * the seed this profile already drew, then a fresh draw. Decided once per page
 * (`parkSeedAsked`), so the boot's park-file fetch and this agree.
 *
 * **In Node with nothing pinned this is still `CANONICAL_PARK_SEED`**,
 * so every check script measures the park it always did.
 *
 * A saved garden position carries the seed it was measured in
 * (`SavedPlace.seed`), so a position from another seed's park starts her at
 * the gate; within the same seed a re-found restart or a generator change
 * keeps her place, and the put-down rule moves her off anything that now
 * stands on it (`main.ts`'s `placeIsInThisPark`, `Game.restorePlace`).
 */
export const PARK_SEED_ASKED = parkSeedAsked();

/**
 * **The seed every generator draws from** — {@link PARK_SEED_ASKED} itself on
 * restart 0, which is every park that passes its acceptance first time, and a
 * different stream on a restart (`parkRestart.ts`: when the finished park
 * fails a measure, the root loop starts it again from zero). Identity — what a
 * profile remembers, what `?seed=` names, what a check asked for — is
 * {@link PARK_SEED_ASKED}; everything that *generates* reads this.
 */
/** Which start-again of {@link PARK_SEED_ASKED} this park is — see `parkRestart.ts`. */
export const PARK_RESTART = restartFor(PARK_SEED_ASKED);

export const PARK_SEED = generationSeed(PARK_SEED_ASKED, PARK_RESTART);

/**
 * Bump alongside PARK_SEED (or any generator change that moves things).
 *
 * 3: issue #241 — the pins are gone and plots spread across the whole
 * spline-bounded park, so every position from layout 2 is meaningless.
 *
 * 4: issues #119/#225 — the keychain stall's manifest entry. Per-entry RNG
 * streams (#241's own doc comment above) mean adding it cannot move any
 * *other* entry's candidates, but this still forces a fresh solve rather than
 * risk `cachedSolve` handing back a `localStorage` layout from before the
 * stall existed on some browser that visited an earlier build of this seed.
 *
 * 5: the castle's and the hotel's doormats moved to their real doors
 * (`ManifestEntry.door`), which moves their entrances on every seed.
 *
 * 6: the ball pit grew from 6 m to 8 (#906): a bigger plot further from the
 * castle, on level enough lawn (`ManifestEntry.level`).
 *
 * 7: the Rail Race station's plot, and no Rail Race booth — the ride prompt
 * is on the station's platform.
 *
 * 8: the Sky Cruiser's raised station has a plot of its own, the track's stop
 * derived from it, and no Sky Cruiser booth — its prompt is on the station's deck.
 * The Spooky House's plot grew to the whole house, with a door of its own.
 */
export const LAYOUT_VERSION = 8;

export interface ManifestEntry {
  readonly id: PlotId;
  readonly footprint: AnchorFootprint;
  /** Radius used for path routing, scenery exclusion and solver spacing. */
  readonly boundingRadius: number;
  /** Preferred distance band of the plot's centre from the park's middle. */
  readonly band: { readonly min: number; readonly max: number };
  /**
   * Fix this entry at a position instead of letting the solver choose.
   * The solver still validates it — a pin that breaks an invariant fails
   * the build rather than silently producing a broken park.
   */
  readonly pin?: readonly [number, number];
  /**
   * Keep this entry's centre within [min, max] metres of another entry —
   * e.g. the ball pit must stay where the ginormous slide can reach it.
   * A near-pair is *exempt from the corridor gap* between the two of them:
   * relations exist precisely to put things deliberately close (the slide
   * flies over the ground between building and pit), so the manifest's own
   * min is the whole rule for that one pair.
   */
  readonly near?: { readonly id: string; readonly min: number; readonly max: number };
  /**
   * **A plot sunk into the lawn, square to the planet** — the ball pit (#906):
   * its floor `under` metres below the grass at its middle and its kerb `over`
   * metres above it, both along the middle's own up, while the lawn round it
   * rises and falls with the ground's waves and the planet's curve. The lawn
   * from `from` to `to` metres out (`terrain.ts`'s `lawnOffLevel`) must stay
   * between them, so the floor is under the lawn and the kerb over it on every
   * bearing. Asked of every candidate, so the solver puts the plot somewhere
   * level enough rather than the park finding out afterwards
   * (`scripts/physics/ball-pit.mts`, section 1, and the procgen invariant
   * `theBallPitFloorStaysUnderTheLawn`).
   */
  readonly level?: { readonly from: number; readonly to: number; readonly under: number; readonly over: number };
  /**
   * Keep this entry's *edge* within [min, max] metres of the park boundary —
   * for the things whose whole point is the rim. Distance is measured from
   * the plot's bounding circle to the spline edge, per candidate, so "near
   * the edge" stays true on every bearing of every seed even though the
   * edge is 57 m out at the pinch and 100+ at the bulge. The Rail Race
   * stall is the first user: its ride is a ring *outside* the wall, so what
   * "close to the rails" means for the booth is small distance-to-edge —
   * a radius band stopped meaning that when the park stopped being a circle.
   */
  readonly nearEdge?: { readonly min: number; readonly max: number };
  /**
   * Placement priority: lower places earlier. Default is by size (largest
   * first, which packs reliably). The fountain overrides this to place
   * FIRST: it is the park's middle, and everything else arranges around it —
   * placed fifth, the big plots carve its central band down to nothing.
   */
  readonly solveOrder?: number;
  /**
   * This entry's front faces the CAMERA (roughly +Z), not the park middle.
   *
   * GAME_DESIGN #16 is absolute: a stall's counter must face the one
   * direction the fixed isometric camera can read. The booths have always
   * been built that way (`stallPlacement.ts`), but the solver used to put
   * every doormat on the middle side regardless — two authorities for which
   * side of a booth is the front, which agreed by luck on the old pinned
   * park and disagreed the moment stalls spread (issue #241): stand points
   * ended up behind their own counters and their waypoints stranded.
   */
  readonly cameraFacing?: boolean;
  /**
   * **Where this plot's door actually is**, when that is not on the plot's
   * edge — so the doormat, and the path that arrives at it, are at the door.
   *
   * Without it the doormat goes `1.4 m` past the plot's edge, which is right
   * for a ride whose fence gap is built facing the doormat, and wrong for a
   * building with its own door: the hotel's plot edge is its crystal skirt, so
   * its path stopped 3.4 m short across the lawn, and the castle's front door
   * faces +Z on every bearing, so its path arrived 12 m away round the side
   * (seed 0, 1 Oct 2026 — `drawnPavingReachesEveryDoor`).
   *
   * - `{ reach, pavedTo? }` — the doormat stands `reach` metres from the plot
   *   centre on the line it would have anyway (the camera's, or the middle's);
   *   with `pavedTo`, the paving runs on past it towards the centre to there —
   *   for a door drawn at the back of a recess the child is let in before.
   * - `{ local, facing }` — the doormat stands at `local` from the *drawn*
   *   centre (`footprintAsPlaced`'s nudge applied), and is approached along
   *   `facing`, whatever bearing the plot stands on.
   */
  readonly door?:
    | {
        readonly reach: number;
        readonly pavedTo?: number;
        /**
         * The paving between the doormat and `pavedTo` is **lawn she walks
         * across** to reach the door — the library's forecourt up to the foot of
         * its steps — rather than ground behind the trigger she is let in
         * before reaching (the hotel's recess, the default when `pavedTo` stands
         * short of `reach`). Walked paving is recorded like any route, so the
         * scatter, the router and the waypoints all know it is path
         * (`parkLayout.ts`'s `doorApronOf`).
         */
        readonly apronWalked?: true;
      }
    | { readonly local: readonly [number, number]; readonly facing: readonly [number, number] };
}

/** Half-width of the corridor kept clear from the gate to the plaza. */
export const GATE_CORRIDOR_HALF_WIDTH = 7;

/**
 * Walkable ground kept between a plot's edge and the boundary spline, so the
 * perimeter lane survives whatever the solver does: wide enough for the
 * player (2 x PLAYER_RADIUS = 1.24) plus the boundary wall's own footing.
 * This replaces `PLOT_EXTENT_LIMIT = 52`, which capped every plot to the old
 * circular park and left the added ground empty (issue #241) — the limit is
 * now the park's real edge, asked per bearing.
 */
export const BOUNDARY_CLEARANCE = 2.5;

/**
 * The attractions. Copy (sign titles, notes, accents) stays in `anchors.ts`,
 * keyed by id — this file owns only *where things may go*.
 *
 * Bands are preferences, not the limit: the spline boundary is the limit,
 * asked per candidate in `parkLayout.ts`. A band's `min` is what keeps the
 * middle legible (the plaza stays a plaza); a generous `max` is what lets
 * the solver use the park that now exists.
 */
const ANYWHERE = 130 * PARK_GROWTH;
/** How far past a ride's plot its doormat stands, metres. */
const DOORMAT_STAND_OFF = 1.4;

const AUTHORED_MANIFEST: readonly ManifestEntry[] = [
  // The fountain plaza: the park's social middle. Held near the centre so
  // the park stays legible to a six-year-old.
  {
    id: 'fountain',
    footprint: { kind: 'circle', radius: 9.4 },
    boundingRadius: PLOT_RADII.fountain,
    band: { min: 0, max: 12 },
    solveOrder: 0,
  },
  {
    id: 'building',
    // The corner turrets are NOT declared here: the drawn castle is nudged off
    // its plot centre by an amount only known once the plot is placed, so the
    // discs are written into the *placed* footprint instead — see
    // `parkLayout.ts`'s `footprintAsPlaced`.
    footprint: { kind: 'rect', halfX: 15, halfZ: 11 },
    // Derived from the castle's own geometry, never typed: the turrets, the
    // nudge off the plot centre and the widest turret radius, summed on the
    // worst bearing. See `CASTLE_PLOT_REACH`, and `check:park`'s
    // `anchor.reach:building`, which holds every drawn vertex inside it.
    boundingRadius: PLOT_RADII.building,
    band: { min: 26, max: 60 },
    // The front door faces +Z on every bearing (`building/frontDoor.ts`): the
    // doormat is at the foot of its steps, not on the plot edge facing the middle.
    door: { local: CASTLE_DOORMAT_LOCAL, facing: [0, 1] },
  },
  // Bounding radii for these two were set from a measured build-out (water
  // fight 16.3 m, dodgems 18.8 m, in 2026-08) rather than the plot rectangle.
  // **Both are now over-declared, not under**: `anchor.reach` measuring every
  // drawn vertex in the plan frame found, across seeds 0..15 (25 Sep 2026),
  // water fight 15.84–16.24 m and dodgems 9.37–9.48 m (the rink is a disc now).
  // Over-declaring costs lawn, not correctness; left as they are so the layout
  // does not move for a non-fix. Deriving them from each ride's own geometry
  // owner, as the castle's is, is the follow-up.
  {
    id: 'waterFight',
    footprint: { kind: 'rect', halfX: 12, halfZ: 11 },
    // What varied per park was never the pools or a lean: it was the water-gun
    // rack, placed at a fixed world offset from the door, which is on whichever
    // edge faces the park middle — up to 20.6 m out on a corner bearing, past
    // this number (`anchor.reach:waterFight` forced restarts at 0.1–1.1 m over).
    // The rack is now held inside the plot rectangle by construction
    // (`waterFight/plot.ts`), so the furthest thing built is the rectangle's own
    // corner (~16.9 m); 19 is kept so the layout every seed has does not move.
    // `check:park`'s `anchor.reach:waterFight` holds this at zero allowance.
    boundingRadius: PLOT_RADII.waterFight,
    band: { min: 24, max: 80 },
  },
  {
    id: 'dodgems',
    footprint: { kind: 'rect', halfX: 12, halfZ: 10 },
    boundingRadius: PLOT_RADII.dodgems,
    band: { min: 24, max: 80 },
  },
  {
    id: 'ferrisWheel',
    footprint: { kind: 'circle', radius: 11 },
    boundingRadius: PLOT_RADII.ferrisWheel,
    band: { min: 24, max: 80 },
  },
  // The ginormous slide leaves the building's roof and lands here, so the
  // pit must stay within a slide's reach of the building whatever the seed.
  //
  // **Sized from the pit as drawn** (`building/ballPitSize.ts`), so it follows
  // the pit when the pit changes size: its plot 0.95 m past the rim's reach and
  // its bounding circle 2.45 m past it, which is what they were round the 6 m
  // pit (7.5 and 9), and its middle 17.45-19.95 m plus its reach from the
  // castle's — the 6 m pit's 24-26.5. When it grew to 8 m (#906) it grew away
  // from the castle: its near edge stands where it did, so the chute's mouth
  // over it does too, with 4 m more pit ahead of her.
  {
    id: 'ballPit',
    footprint: { kind: 'circle', radius: BALL_PIT_REACH + 0.95 },
    boundingRadius: PLOT_RADII.ballPit,
    band: { min: 10, max: 80 },
    // The far end 2.5 m past the near, from 4 m and 6 before it (issue #241):
    // the slide's chute has a 75 m rideable ceiling (length is gradient — see
    // slide/plan.ts), and every time the rides re-solve, the seeds whose pit
    // rolled the far end of the ring are the ones whose every solvable route
    // comes out 80-90 m — the chute detours round whatever the cruiser grew
    // between castle and pit. Each 1.5 m off the relation's far end has bought
    // a failing seed back without costing the near end anything a player can
    // see.
    near: { id: 'building', min: BALL_PIT_REACH + 17.45, max: BALL_PIT_REACH + 19.95 },
    // The floor 3 cm under the lawn at least, and the kerb 2 cm over it: the
    // margins the 6 m pit had on the worst of the sixteen parks (park 2, the
    // lawn 0.29 m under the middle's level). And the lawn no further under
    // the rim than she steps up onto it from there (`BALL_PIT_STEP_IN`): the
    // lower of the two since the rim went up (14 Dec 2026), and the same 0.29.
    level: {
      from: BALL_PIT_WALL_FOOT_RADIUS,
      to: BALL_PIT_FLOOR_RADIUS,
      under: Math.min(BALL_PIT_DEPTH - 0.03, BALL_PIT_STEP_IN - (BALL_PIT_RIM_TOP - BALL_PIT_DEPTH)),
      over: BALL_PIT_RIM_TOP - BALL_PIT_DEPTH - 0.02,
    },
  },
  // The Land Hotel (issue #236, Eleri's own spec): a crystal tower CLOSE TO
  // THE CASTLE — the near relation is her requirement verbatim. Fifty
  // storeys in the fiction; the inside is four disjoint spaces reached
  // through the door (see world/hotel/). min 28 keeps the tower's crystal
  // skirt clear of the castle rect's corner; max 42 keeps "close" honest.
  {
    id: 'hotel',
    footprint: { kind: 'circle', radius: 8 },
    boundingRadius: PLOT_RADII.hotel,
    band: { min: 10, max: 90 },
    near: { id: 'building', min: 28, max: 42 },
    // The doormat just outside the doorway's jambs — not past the crystal
    // skirt the plot's radius describes — and the paving on into the recess
    // to the sliding doors themselves.
    door: { reach: TOWER_DOORMAT_REACH, pavedTo: TOWER_DRAWN_DOOR_ALONG },
    // Jim's ruling, 7 Aug: ALL assets face the camera. The tower's door, its
    // awning and its doormat all derive from this one flag, exactly like a
    // stall's counter — without it the solver faced the door at the park
    // middle, which from most placements is straight away from the camera:
    // a hotel you could walk all round without ever seeing a way in.
    cameraFacing: true,
  },
  // The Reptile House (Jim, 2 Oct 2026): "just another building". Sunny the
  // snake is coiled round a greenhouse on a 16-gon plinth; her open mouth is
  // the door and her tongue the doormat. Every number is the building's own
  // (`reptileHouse/layout.ts`): the doormat stands on the tongue just past the
  // door band, and the paving runs on up the tongue into the mouth to the
  // drawn doorway (plus `DOOR_PAVING_OVERLAP`, as for every door). The doormat
  // stands a spur's paved half-width (plus the router's `BUILT_SOLID_MARGIN`)
  // past the lips and cheeks — the hotel's `TOWER_DOORMAT_REACH` rule — so a
  // spur arriving at it from any bearing
  // lays no paving under them (seed 5 restarts 4, 8, 9: 0.14-5.8 m² under a
  // cheek disc, the tail base or a shell chord).
  {
    id: 'reptileHouse',
    footprint: { kind: 'circle', radius: REPTILE_FOOTPRINT_RADIUS },
    boundingRadius: PLOT_RADII.reptileHouse,
    band: { min: 24, max: 90 },
    door: { reach: REPTILE_LIPS_REACH + SPUR_PAVED_REACH + BUILT_SOLID_MARGIN, pavedTo: REPTILE_DRAWN_DOOR_ALONG },
    // ALL assets face the camera (Jim, 7 Aug): the mouth, the tongue and the
    // sign all derive from this, exactly as the hotel's door does.
    cameraFacing: true,
  },
  // The Library (#714/#716, Jim, 13 Oct 2026): a classic pillared library —
  // steps, six fat columns, a pediment with a book carved in it — whose door
  // leads to a dim one-floor reading room that is its own space
  // (`world/library/`). Every size here is the drawn shell's own, measured off
  // `library.glb` (`art/models/libraryKit.ts`); plots are axis-aligned and the
  // camera-facing door turns the building 45 degrees, so the plot is the circle
  // that holds the plinth at any turn (`LIBRARY_FOOTPRINT_RADIUS`). The doormat
  // stands a spur's paved half-width (plus the router's margin) out past the
  // foot of the steps, and the paving runs on across the forecourt to the
  // steps and `DOOR_PAVING_OVERLAP` in under the lower tread — lawn she walks,
  // so `apronWalked`.
  {
    id: 'library',
    footprint: { kind: 'circle', radius: LIBRARY_FOOTPRINT_RADIUS },
    boundingRadius: PLOT_RADII.library,
    band: { min: 24, max: 90 },
    door: {
      reach: LIBRARY_DOORMAT_Z,
      pavedTo: LIBRARY_STEPS_FRONT_Z,
      apronWalked: true,
    },
    // ALL assets face the camera (Jim, 7 Aug): the portico, the steps and the
    // doormat all derive from this one flag, as the hotel's door does.
    cameraFacing: true,
  },
  // The video game arcade (#791, Jim, 2 Dec 2026): a giant walk-in arcade
  // cabinet whose coin-door leads to a room of arcade cabinets that is its own
  // space (`world/arcade/`), one of them The Adventures of Keeb-Kerb. Every
  // size is the drawn building's own (`arcade/dimensions.ts`, the Artist's,
  // asserted against `arcade.glb`): the plot is the circle holding every
  // vertex at any camera-facing turn. The doormat stands a spur's paved
  // half-width (plus the router's margin) out past the door frame's front,
  // and the paving runs on into the vestibule to the inner doors, which she is
  // let in before reaching — the Reptile House's mouth, the hotel's recess.
  {
    id: 'arcade',
    footprint: { kind: 'circle', radius: ARCADE_FOOTPRINT_RADIUS },
    boundingRadius: PLOT_RADII.arcade,
    band: { min: 24, max: 90 },
    door: { reach: ARCADE_FRAME_FRONT_Z + SPUR_PAVED_REACH + BUILT_SOLID_MARGIN, pavedTo: ARCADE_DOOR_LEAVES_Z },
    // ALL assets face the camera (Jim, 7 Aug): the coin-door, the canopy and
    // the doormat all derive from this one flag, as the hotel's door does.
    cameraFacing: true,
  },
  // The planetarium (Jim, 26 Dec 2026): a dome whose porch is the way into a
  // room that is its own space (`world/planetarium/`). The paving runs in
  // through the porch to the inner doors, as the arcade's does.
  {
    id: 'planetarium',
    footprint: { kind: 'circle', radius: PLANETARIUM_FOOTPRINT_RADIUS },
    boundingRadius: PLOT_RADII.planetarium,
    band: { min: 24, max: 90 },
    // Placed after every other plot: each draws from its own stream, so the
    // others stand where a park without a planetarium would have them.
    solveOrder: 99,
    door: { reach: PLANETARIUM_PORCH_FRONT_Z + SPUR_PAVED_REACH + BUILT_SOLID_MARGIN, pavedTo: PLANETARIUM_LEAVES_Z },
    cameraFacing: true,
  },
  // The fast rollercoaster and the log flume (Jim, 25 Dec 2026, #1073). Each
  // is one fixed circuit filling its plot, its station to the camera; the park
  // grew to hold them (`parkSize.ts`), so they may stand anywhere in it that
  // is clear of the plaza. The walk in from the path crosses their lawn to the
  // foot of the station's stairs.
  {
    id: 'fastCoaster',
    footprint: { kind: 'circle', radius: FAST_FOOTPRINT_RADIUS },
    boundingRadius: PLOT_RADII.fastCoaster,
    band: { min: 40, max: ANYWHERE },
    door: { reach: FAST_FOOTPRINT_RADIUS + DOORMAT_STAND_OFF, pavedTo: FAST_STAIRS_REACH, apronWalked: true },
    cameraFacing: true,
  },
  {
    id: 'logFlume',
    footprint: { kind: 'circle', radius: FLUME_FOOTPRINT_RADIUS },
    boundingRadius: PLOT_RADII.logFlume,
    band: { min: 30, max: ANYWHERE },
    door: { reach: FLUME_FOOTPRINT_RADIUS + DOORMAT_STAND_OFF, pavedTo: FLUME_STAIRS_REACH, apronWalked: true },
    cameraFacing: true,
  },
  // Fun-fair stalls: doorways into mini-games, small plots near the paths.
  //
  // The Rail Race station (Jim, 16 Dec 2026: "the rail race needs a platform
  // and stairs leading up to it (over the park wall) ... with the entrance
  // stall at the bottom of the stairs"): a tower of back-and-forth flights a
  // fixed distance in from the edge, its bridge landing a platform on the edge
  // line over the wall (`railRace/stationPlot.ts`, `railRace/station.ts`).
  // The ride is a ring OUTSIDE the boundary wall, and its finish arch starts
  // from this plot's bearing (`procgen/world/railRace/plan.ts`).
  {
    id: RAIL_RACE_STATION_PLOT_ID,
    footprint: { kind: 'circle', radius: STATION_FOOTPRINT_RADIUS },
    boundingRadius: STATION_BOUNDING_RADIUS,
    band: { min: 13, max: STATION_BAND_MAX },
    nearEdge: STATION_NEAR_EDGE,
  },
  // No booth (Jim, 17 Dec 2026: "just walking up the steps and onto the
  // platform should provide a 'ride it' option"): she climbs the station and
  // the ride prompt is on its platform (`RailRace.interactZones`).
  //
  // The Spooky House is a whole house, not a booth (Jim, 16 Dec 2026: *"the
  // spooky house should look like it looks on the map"*): a two-storey haunted
  // house modelled in Blender, its sizes its own (`spookyHouse/layout.ts`). The
  // plot is the circle holding it at child height at any camera-facing turn;
  // the doormat is where she stands to go in, and the paving runs on across
  // the lawn, in under the porch's hood and on under the door — lawn she
  // walks, so `apronWalked`. Paved to the porch's front, not the walls', so
  // the hood and the front eaves she walks under lie over the door's own
  // allowance (`pathGraph.ts`'s `doorAprons`).
  {
    id: 'stall.spookyHouse',
    cameraFacing: true,
    footprint: { kind: 'circle', radius: SPOOKY_HOUSE_FOOTPRINT_RADIUS },
    boundingRadius: PLOT_RADII['stall.spookyHouse'],
    band: { min: 13, max: 60 },
    door: { reach: SPOOKY_HOUSE_DOOR_REACH, pavedTo: SPOOKY_HOUSE_PORCH_FRONT, apronWalked: true },
  },
  // Keeb-Kerb's house (Jim, 26 Dec 2026), a house like the Spooky House: the
  // paving runs up to its arch, and its own overlap in under it.
  {
    id: 'stall.keebHouse',
    cameraFacing: true,
    footprint: { kind: 'circle', radius: KEEB_HOUSE_FOOTPRINT_RADIUS },
    boundingRadius: PLOT_RADII['stall.keebHouse'],
    band: { min: 13, max: 100 },
    // After every other plot: each draws from its own stream, so the others
    // stand where a park without this house would have them.
    solveOrder: 99,
    door: { reach: KEEB_HOUSE_DOOR_REACH, pavedTo: KEEB_HOUSE_ARCH_FRONT_Z, apronWalked: true },
  },
  // The chips stall and the table beside it (Jim, 27 Dec 2026). After the
  // house, for the house's reason.
  {
    id: 'stall.chips',
    cameraFacing: true,
    footprint: { kind: 'circle', radius: CHIP_FOOTPRINT_RADIUS },
    boundingRadius: PLOT_RADII['stall.chips'],
    // In among the paths: further out it is in the way of the railway and the big rides' tracks.
    band: { min: 13, max: 60 },
    solveOrder: 100,
  },
  // The Sky Cruiser's raised station (Jim, 16 Dec 2026: "a raised platform
  // with a staircase that goes back-and-forth to get up to it"; no booth, 17
  // Dec: "just walking up the steps and onto the platform should provide a
  // 'ride it' option"): its own plot, so the layout keeps its ground and paths
  // and scenery keep off it like any plot's, and the track's stop is derived
  // from it (`coaster/stationPlot.ts`, `procgen/world/coaster/route.ts`'s
  // `stationSpots`). Near the castle, which the loop is woven round
  // (Decision 7's influence) — but a loop's length clear of it: the castle's
  // level run and its ramps must end 25 m of track short of the deck either
  // way round (`STATION_CLEAR_OF_CASTLE`), and from a plot 24-32 m off the
  // castle's middle almost no loop could (seed 5: 16 layouts a restart, every
  // loop refused).
  {
    id: CRUISER_STATION_PLOT_ID,
    footprint: { kind: 'circle', radius: CRUISER_STATION_RADIUS },
    boundingRadius: PLOT_RADII.cruiserStation,
    band: { min: 13, max: 90 },
    near: { id: 'building', min: 32, max: 48 },
  },
  {
    id: 'stall.facePaint',
    cameraFacing: true,
    footprint: { kind: 'circle', radius: 2.8 },
    boundingRadius: PLOT_RADII['stall.facePaint'],
    band: { min: 13, max: 60 },
  },
  // The keychain stall (#119/#225): a garden cart, not a walk-in booth, so it
  // sizes like the mini-game stalls above rather than the wider face-paint
  // booth — see `world/KeychainShop.ts`'s own `STALL_WIDTH`.
  //
  // **`near: fountain`, at this exact tightness, is load-bearing — found the
  // hard way, not chosen up front.** `poiGraph.ts` seeds its NPC-wander graph
  // straight off `STALL_STANDS`, and `paths.ts` grows a real spur to every
  // stall including this one; a new spur reshapes nearby paved ground, which
  // changes what scenery can grow where, which is the ferris-kiosk bug
  // (#114) running in the opposite direction — adding a legitimate
  // destination, rather than missing one, still perturbs a neighbour. Every
  // placement tried before this one broke something *else*, measured on a
  // full build, on some CI seed:
  //
  //  - free `band: { min: 13, max: 60 }` (facePaint's own band, the obvious
  //    default): clean on the canonical seed, but degrades the Sky Cruiser's
  //    own support search on seed 2 (24→12 pylons, 26 m→103 m worst gap,
  //    `skyCruiserStandsOnItsOwnSupports`) — not a local clearance issue a
  //    wider pylon-nudge search could route around (tried, widening
  //    `coaster/pylons.ts`'s `NUDGES` to ±12 m; the 100 m gap did not move a
  //    metre), so the route's *shape* is different, not just where its
  //    pylons can stand.
  //  - free `{ 13, 35 }` and `{ 30, 70 }`: `RailRouteUnsolvable` on seed 2 —
  //    the train's own route search finding no legal loop at all.
  //  - `near: fountain { 5, 14 }` / `{ 6, 13 }`, band `{ 13, 22 }` /
  //    `{ 13, 20 }`: clean on all five CI seeds' `test:procgen`, but strands
  //    one `poiGraph` waypoint in the 'garden' pocket on the *canonical*
  //    seed (`check:park`'s `poi.stranded`, a separate, stricter gate that
  //    also runs on every `npm run build`).
  //  - `nearEdge: { 2, 10 }` (literally `stall.railRacer`'s own recipe,
  //    already proven to coexist with the Sky Cruiser and the rail route on
  //    every CI seed today): clean on the canonical seed's `check:park`, but
  //    on seed 2 the Sky Cruiser's route closes *without* crossing the
  //    castle at all (`skyCruiserAlwaysFliesThroughTheCastle` — a different
  //    failure again, not the support-spacing one, which is the clearest
  //    sign this is the route search's own shape being sensitive to *any*
  //    change to the park, not a property of any one placement).
  //
  // This tight a tie to the fountain — always within centimetres of the
  // park's own middle, the one thing every seed places first
  // (`solveOrder: 0`) and never moves — is the one configuration that
  // passed everything: the full `test:procgen` suite clean on all five CI
  // seeds (canonical, 2, 5, 11, 18 — 61/61 each, run individually) *and*
  // `check:park` clean on the canonical seed. Thematically it fits too: a
  // little keyring cart right by the wishing fountain is exactly the kind of
  // thing that stands there. If this ever needs to move again, re-run both
  // gates on all five seeds before trusting a new number — this file's own
  // history says a single-seed pass proves nothing.
  //
  // **Known open issue, disclosed rather than chased further**: this exact
  // config fails `check:slide-rider` on the canonical seed alone — one
  // trackside-camera sample during the ginormous slide's ride (beat 1,
  // frame 240) shows her body at 0.11% of frame against a 0.40% floor. The
  // free `band: { 13, 60 }` config above passes `check:slide-rider` clean
  // (1.31%+ on every sample) but fails `test:procgen` on seed 2, which is the
  // one CLAUDE.md names as the actual CI-blocking gate ("not optional");
  // `check:slide-rider` is bundled into `npm run build`'s wider chain, not
  // named there the same way. Given the choice between a config that passes
  // the mandatory gate and fails one camera-framing sample, and one that
  // fails the mandatory gate outright, this PR ships the former and reports
  // the slide-rider regression plainly rather than silently. Whoever picks
  // this up: it is very likely the same mechanism as the rest of this
  // comment — the slide's chute route reacts to occupied ground near the
  // plaza — so it is a candidate for the same fix this file never fully
  // found: either a placement that clears all three known-fragile systems
  // at once, or resilience added to the systems themselves.
  {
    id: 'stall.keychain',
    cameraFacing: true,
    footprint: { kind: 'circle', radius: 2.6 },
    boundingRadius: PLOT_RADII['stall.keychain'],
    band: { min: 13, max: 26 },
    // Just OUTSIDE the statue ring (issue #269: a true circle at
    // `RING_RADIUS` = fountain radius + 5.5 now runs round the plaza, and
    // the solver keeps every plot `RING_PLOT_CLEARANCE` off its line). The
    // old `min: 4, max: 10` predates the ring and stopped being satisfiable
    // the day it landed: the only ground both inside the ring's clear
    // annulus and 4-10 m from the fountain's centre is the fountain's own
    // basin, and the solver dutifully stood the stall in the water
    // (canonical seed: its stand point spawned against the basin wall and
    // stranded). 21.5 is the nearest a 3.4 m stall can stand past the ring
    // line with the ring's own clearance intact — still the stall on the
    // plaza's doorstep, now facing the circle from without.
    near: { id: 'fountain', min: 21.5, max: 25 },
  },
];

/**
 * The attractions, with every **band** scaled to the park the sphere actually
 * has — see `PARK_SURFACE_SCALE`.
 *
 * A band says *where in the park* a thing belongs: the fountain in the middle,
 * the castle a third of the way out, the little stalls anywhere. Those are
 * proportions of the park, written as metres because for a long time the park
 * was one fixed size. The moment `GARDEN_PLAY_RADIUS` started moving with the
 * sphere they became a **second definition of how big the park is**, kept in
 * step with the first by hand — this repo's commonest bug, and it failed
 * exactly as that bug always does: measured on three seeds, the layout solver
 * went *unsolvable in 240 restarts* on every one of them, because the whole
 * manifest was still crowded into the middle 100 m of a 225 m park.
 *
 * **`footprint` and `boundingRadius` are deliberately not scaled.** They are
 * how big the thing physically *is* — a castle reaches 21.3 m whatever the
 * park does — and scaling them would grow the buildings along with the lawn.
 * Only "where does it go" is a proportion; "how big is it" is a fact.
 */
//
// **By `PARK_SURFACE_SCALE`, not `PARK_EXTENT_SCALE`: the bands do not grow
// with `PARK_GROWTH`.** The growth makes room at the rim; it does not push the
// attractions outward. Scaled with it, every band moved 4% out while the
// metre-valued relations that tie plots to each other (`near`: castle-hotel
// 28-42 m, ball pit-castle 24-26.5 m) and the ring round the fountain stayed
// put, so the two sets of constraints pulled against each other. Measured on
// #708 (seeds 0-15 x restarts 0-3, real park-attempt, every measure): built
// parks accepted 16% with grown bands, 33% with bands at this scale — base
// (#706) 30%.
export const PARK_MANIFEST: readonly ManifestEntry[] = AUTHORED_MANIFEST.map((entry) => ({
  ...entry,
  band: {
    min: entry.band.min * PARK_SURFACE_SCALE,
    max: entry.band.max * PARK_SURFACE_SCALE,
  },
}));

