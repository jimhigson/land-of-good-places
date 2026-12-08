import type { PortalBand } from '../tapSpacing';
import { BuildingFrame } from '../buildingFrame';
import { libraryBookcaseSize } from '../../art/models/libraryAssets';
import { END_HALF } from './props';
import {
  LIBRARY_DEN_DOOR_HALF,
  LIBRARY_DOOR_HALF,
  LIBRARY_DOOR_X,
  LIBRARY_ENTRY_BAND_INNER_INSET,
  LIBRARY_ENTRY_BAND_OUTER_REACH,
  LIBRARY_EXIT_BAND_HALF_ALONG,
  LIBRARY_FLOOR_Y,
  LIBRARY_HALF_X,
  LIBRARY_HALF_Z,
  LIBRARY_ORIGIN_X,
  LIBRARY_ORIGIN_Z,
  LIBRARY_SECRET_BOOKCASE,
  LIBRARY_WALL_HALF,
  type LibraryExteriorPlan,
  type LocalPoint,
} from './layout';

/**
 * **The Library's two shells** — the pillared building in the park, and the
 * reading room behind its door.
 *
 * The reading room is a hotel room in shape (`roomShell.ts`): one floor slab,
 * four walls per `wallRuns.ts` minus the south doorway, each span one drawn
 * box, the south and east walls hidden — not shortened — so the fixed camera
 * looks in.
 *
 * The exterior leans with the planet like everything else outdoors, so
 * **everything about it is asked in its own frame** ({@link LibraryFrame}):
 * a band is the world plan of a building-local point at its foot. Its solid
 * is the drawn building itself (#891, `Library.ts`), leant with it.
 */

// ---------------------------------------------------------------------------
// The exterior's frame
// ---------------------------------------------------------------------------

/**
 * The building's frame — {@link BuildingFrame}, which the arcade shares (#791).
 * Kept under this name so every library reader is unchanged.
 */
export { BuildingFrame as LibraryFrame };

/**
 * **What the old engine's exterior registered — now plain data** (#891).
 *
 * The building is solid as drawn (`Library.ts`: one mesh solid of the whole
 * exterior, and one of its skirt), so the cella's ring, its corner squares,
 * the plinth's traced edges, the column feet and the roof strips are gone.
 * This stays for one reader: the park's invariant
 * `aChildWalksUpTheLibraryStepsAndIn` (`test/procgen/invariants.ts`) holds
 * its walks up the steps `2 × edges[0].halfThickness` inside the plinth's
 * drawn side edges, so `edges[0].halfThickness` is the figure the traced
 * plinth edge had — {@link END_HALF}, 0.1 m — and nothing else.
 */
export interface LibraryShellSolids {
  /** One record: the plinth edge's old half-thickness, read by the park invariant. */
  readonly edges: readonly { readonly halfThickness: number }[];
}

/** {@link LibraryShellSolids}, the one value it ever has. */
export const LIBRARY_SHELL_SOLIDS: LibraryShellSolids = { edges: [{ halfThickness: END_HALF }] };

/**
 * The front door's walk-through band, from just out of the door leaves to past
 * the cella's front (`layout.ts`'s offsets on the measured doorway). World metres.
 */
export function libraryEntryBand(frame: BuildingFrame, plan: LibraryExteriorPlan): PortalBand {
  const inner = plan.recessBackZ + LIBRARY_ENTRY_BAND_INNER_INSET;
  const outer = plan.cellaFrontZ + LIBRARY_ENTRY_BAND_OUTER_REACH;
  const centre = frame.foot(0, (inner + outer) / 2);
  return {
    what: "the Library's front door",
    centreX: centre.x,
    centreZ: centre.z,
    halfAlong: (outer - inner) / 2,
    halfAcross: plan.doorHalf,
    yaw: frame.yaw,
    y: frame.toWorld(0, plan.plinthTop, 0).y,
    ownZoneId: 'library-entrance',
  };
}

// ---------------------------------------------------------------------------
// The reading room's shell
// ---------------------------------------------------------------------------

/** The south doorway's clear gap along X, room-local. */
export function libraryDoorGap(): readonly [number, number] {
  return [LIBRARY_DOOR_X - LIBRARY_DOOR_HALF, LIBRARY_DOOR_X + LIBRARY_DOOR_HALF];
}

/** The exit band on the south wall — crossing it is leaving. World metres. */
export function libraryExitBand(): PortalBand {
  return {
    what: "the Library's way out",
    centreX: LIBRARY_ORIGIN_X + LIBRARY_DOOR_X,
    centreZ: LIBRARY_ORIGIN_Z + LIBRARY_HALF_Z,
    halfAlong: LIBRARY_EXIT_BAND_HALF_ALONG,
    halfAcross: LIBRARY_DOOR_HALF + 0.3,
    yaw: 0,
    y: LIBRARY_FLOOR_Y,
  };
}

/**
 * **The secret den's doorway** (#719): the gap in the reading room's west
 * wall, room-local z — the secret shelf's middle, half the drawn case's length
 * either way, so the shut shelf fills it exactly. Measured off the drawn case,
 * and held to `layout.ts`'s {@link LIBRARY_DEN_DOOR_HALF} — the figure the
 * den's walls are laid out from — within 2 cm: a case of another width throws
 * here rather than leaving a slit beside the shut shelf, or a shelf
 * overhanging the hole it is meant to fill.
 */
export function libraryDenGap(): readonly [number, number] {
  const half = libraryBookcaseSize(LIBRARY_SECRET_BOOKCASE.kind).length / 2;
  if (Math.abs(half - LIBRARY_DEN_DOOR_HALF) > 0.02) {
    throw new Error(
      `Library: the secret shelf measures ${(half * 2).toFixed(3)} m long, but the den's doorway is laid out for ` +
        `${(LIBRARY_DEN_DOOR_HALF * 2).toFixed(3)} m (layout.ts's LIBRARY_DEN_DOOR_HALF): move the den's walls with the shelf`,
    );
  }
  const z = LIBRARY_SECRET_BOOKCASE.at.z;
  return [z - half, z + half];
}

/**
 * The pull zone's id (#719) — the one chip allowed to sit over the den's
 * doorway. `Library.ts` offers the zone under it and {@link libraryDenDoorway}
 * names it as the band's own, so the two can never drift apart.
 */
export const LIBRARY_SECRET_BOOK_ZONE = 'library-secret-book';

/**
 * **The secret den's doorway, as a `PortalBand` that fires nothing** (#719,
 * plan Decision 36): the gap in the west wall, the wall's own thickness deep,
 * from the doorway's north edge to where the swung-open secret shelf lies
 * along the den's south wall — the leaf's measured depth short of the south
 * edge, so the band is the clear doorway and nothing else. Third in
 * `Library.doorBands()`, after the front door and the way out, so
 * `check:tap-spacing` holds every other chip clear of the doorway exactly as
 * it does for a door that changes space; the pull book's own zone is the one
 * allowed over it. Nothing asks `bandCrossed` of it: walking into the den is
 * walking, not a change of space. World metres.
 */
export function libraryDenDoorway(): PortalBand {
  const [gapNorth, gapSouth] = libraryDenGap();
  const leafDepth = libraryBookcaseSize(LIBRARY_SECRET_BOOKCASE.kind).depth;
  return {
    what: "the secret den's doorway",
    centreX: LIBRARY_ORIGIN_X - LIBRARY_HALF_X,
    centreZ: LIBRARY_ORIGIN_Z + (gapNorth + gapSouth - leafDepth) / 2,
    halfAlong: LIBRARY_WALL_HALF,
    halfAcross: (gapSouth - leafDepth - gapNorth) / 2,
    yaw: Math.PI / 2,
    y: LIBRARY_FLOOR_Y,
    ownZoneId: LIBRARY_SECRET_BOOK_ZONE,
  };
}

/** Room-local -> world plan. */
export function roomToWorld(point: LocalPoint): { x: number; z: number } {
  return { x: LIBRARY_ORIGIN_X + point.x, z: LIBRARY_ORIGIN_Z + point.z };
}
