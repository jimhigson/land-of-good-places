import {
  CAMERA_PITCH_DEGREES,
  CAMERA_YAW_DEGREES,
  HOTEL_BREAKFAST_Z,
  HOTEL_CORRIDOR_Z,
  HOTEL_GARDEN_Z,
  HOTEL_LOBBY_Z,
  HOTEL_OCEAN_Z,
  HOTEL_ORIGIN_X,
  HOTEL_SUITE_Z,
  PLAYER_RADIUS,
} from '../../core/constants';
import { PALETTE } from '../../core/palette';
import {
  SPACE_HOTEL_BREAKFAST,
  SPACE_HOTEL_CORRIDOR,
  SPACE_HOTEL_GARDEN,
  SPACE_HOTEL_LOBBY,
  SPACE_HOTEL_OCEAN,
  SPACE_HOTEL_SUITE,
  type SpaceId,
} from '../spaces';
import type { PortalBand } from '../tapSpacing';
import { petBedFit } from './petBedFit';

/**
 * The Land Hotel's floor plan — rooms as data, in each room's own local
 * metres (origin at the room's centre; +Z is the same world +Z everywhere,
 * so nothing ever rotates between spaces).
 *
 * Eleri's brief (issue #236) mapped onto Jim's ruling that **every room is
 * its own disjoint space**: fifty storeys exist in the fiction — the lift
 * panel, the HUD pill and the tower's window rows all say so — and four
 * rooms exist in the world, which is all a six-year-old ever visits:
 *
 *  - the **lobby** (ground): reception that gives you your key, the giant
 *    RiPika statue with a disco ball above it, and a small café corner;
 *  - the **breakfast room** (Floor 1): the big one — seven tables and a
 *    twelve-metre buffet with somebody serving behind it;
 *  - the **corridor** (floor 50): life-sized statues of the cute pets, and
 *    the door that says "yours";
 *  - **your suite**, behind that door: rainbow walls, its own disco ball,
 *    and three beds to sleep on or go jumpy-jumpy between.
 *
 * **Breakfast is on Floor 1, and Floor 1 is the one above the ground** — the
 * British numbering, which is the numbering the family uses (Jim, 6 August
 * 2026, having played it: *"Breakfast should be on the 1st floor (British: the
 * floor ABOVE ground, not 25)"*). The lobby is therefore storey **0**, and the
 * lift's indicator says "Ground" rather than "Floor 0" while it passes it.
 */

/**
 * A floor's own colours — what makes stepping out of the lift read instantly
 * as *a different floor*.
 *
 * Jim, 6 August 2026: *"each floor gets its own theme, and decorate it
 * accordingly."* Four rooms of pale pink walls and one crystal floor is a
 * hotel where every storey is the same storey, and the lift's whole promise is
 * that it takes you somewhere.
 *
 * Five colours, all from `PALETTE` (ART_DIRECTION §5 — no colour is invented
 * here), and the room shell reads all five: `wall` and `floor` are the plate
 * and the walls, `trim` is the lift alcove you literally step out of, `accent`
 * dresses the soft furnishings and `glow` is what every lamp on that floor
 * burns. Dressing code takes its colours from **here** rather than naming
 * them again, so re-theming a floor is one edit in one place.
 */
export interface HotelTheme {
  readonly wall: number;
  readonly floor: number;
  /** The lift alcove, and anything that frames a way through. */
  readonly trim: number;
  /** Rugs, sofas, planters. */
  readonly accent: number;
  /** Sconces, crystals, lamps. */
  readonly glow: number;
}

/**
 * WCAG relative luminance of a `PALETTE` colour — how bright it reads,
 * 0 (black) to 1 (white), through the standard sRGB linearisation.
 */
export function relativeLuminance(hex: number): number {
  const linear = (channel: number): number => {
    const c = channel / 255;
    return c <= 0.04045 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4);
  };
  return (
    0.2126 * linear((hex >> 16) & 255) +
    0.7152 * linear((hex >> 8) & 255) +
    0.0722 * linear(hex & 255)
  );
}

/**
 * The least a theme's wall and floor may differ in {@link relativeLuminance}.
 *
 * Jim, looking at the suite, 8 Aug 2026: *"The walls and floor colours are
 * too similar — hard to distinguish."* Where a wall meets the floor at the
 * iso camera's 38°, luminance separation is what draws the line; hue barely
 * helps when both are pastel.
 *
 * The number is **measured, not invented** — from this hotel's own floors on
 * the day the rule landed. The rooms that read well at a glance: lobby 0.274,
 * corridor 0.251, ocean 0.232, garden 0.186. The rooms that did not: the
 * suite Jim reported at 0.115, and the breakfast room — unreported but
 * measured twelve times worse at 0.009, cream on cream. 0.15 sits beneath
 * the weakest good reader and above both offenders. `check:hotel` probe 20
 * holds every theme to it, so a future floor cannot quietly go
 * wall-coloured.
 */
export const THEME_FLOOR_CONTRAST_MIN = 0.15;

/** A wall of a room. `north` is −Z, `west` is −X — the two the camera sees. */
export type WallSide = 'north' | 'south' | 'east' | 'west';

/**
 * The windows in one wall — **declared here, built by
 * `Hotel.buildRoomShell`**.
 *
 * Jim, having played it: *"a room without windows is not inviting"* and *"the
 * windowless building is weird and claustrophobic"*. The first answer to that
 * was one hand-built glowing band nailed to the breakfast room's north wall,
 * which is exactly the shape of problem this repo keeps filing: a fact about
 * a room, written down somewhere that is not the room, that only one room has
 * and no other room can inherit. It is gone. A room now *says* where its
 * windows are and the builder puts them there, so a new floor gets windows by
 * adding four numbers rather than by remembering to copy a block of geometry.
 *
 * The builder clips every pane to the wall's **own solid spans** — the spans
 * it is already computing to leave the doorways out — so a pane can never end
 * up floating across a doorway however carelessly `at` is written. That is the
 * part that makes this data safe to edit: the doorway is not repeated here,
 * it is respected automatically.
 */
export interface WindowWall {
  /**
   * Pane centres along the wall's own axis: x on the north and south walls,
   * z on the east and west ones.
   */
  readonly at: readonly number[];
  /** Pane width along that same axis. */
  readonly width: number;
  /** Bottom and top of the glass, metres above the floor. */
  readonly sill: number;
  readonly head: number;
  /**
   * The pane the wall's "Look out" zone stands at, when the default choice —
   * the middle-most pane a child can stand in front of, kept a finger clear
   * of every doorway band (`world/tapSpacing.ts`) — would land somewhere the
   * tap-spacing rule forbids for reasons the picker cannot see (the lobby's
   * café tables crowd its northern pane). `check:tap-spacing` measures the
   * chosen pane either way, so this cannot be used to break the rule.
   */
  readonly zoneAt?: number;
  /**
   * `false` when this wall's panes are **light only** — no "Look out" zone
   * may stand at any of them. The suite's west pane lights its bathroom, and
   * a stand spot inside that small privacy-roofed room cannot keep the tap
   * rule's finger of clearance from the room's own tap target (the pan) —
   * measured, not guessed: every candidate pairing came up 0.2–0.9 m short.
   * The suite's "Look out" lives on the north wall instead.
   */
  readonly lookZone?: false;
}

/**
 * One curved flight of the imperial staircase: a quarter-turn arc of treads,
 * swept about `(centreX, centreZ)` from `fromAngle` to `toAngle` (radians,
 * measured the way the rest of this game measures a yaw — 0 is +Z, turning
 * toward −X; a **descending** range is a left-hand flight). The last tread
 * lands level with the landing.
 */
export interface StairArc {
  readonly centreX: number;
  readonly centreZ: number;
  readonly innerRadius: number;
  readonly outerRadius: number;
  readonly fromAngle: number;
  readonly toAngle: number;
  readonly treads: number;
}

/**
 * The lobby's raised levels and the imperial staircase between them —
 * **declared here, built by `Hotel.buildMezzanine`**, exactly like
 * {@link WindowWall}.
 *
 * Jim's commission, 8 August 2026, from his reference photograph of a grand
 * resort lobby: two mirrored curved flights sweep up to an intermediate
 * **landing**, a single wide straight flight carries on to the **gallery**
 * (the true mezzanine level), and the arch *under* the landing is the whole
 * subject — you can see, and walk, straight through it along the room's axis.
 *
 * ## Why the landing may overhang now (the law changed)
 *
 * This used to be a solid mass, and the doc here said why: collision
 * was height-agnostic, so the balustrade holding a child on the deck was the
 * same collider that invisibly walled off the floor beneath it. The imperial
 * composition's entire point is the see-through arch, so the law grew a third
 * answer: a **banded solid** (one whose underside is above the floor) exists only
 * for movers at or above its own base. The landing's rails carry
 * `height − 0.5` — solid to a child stood on the landing, thin air to the
 * child walking under the arch below, unreachable by a ground jump. The
 * gallery is a **colonnade**: open underneath all the way to the north wall,
 * its deck held up by columns, so the axis genuinely goes through.
 *
 * The plan's numbers are the artist's, frozen here as data; `Hotel.ts`'s
 * `assertStairMatches` compares every one against `art/models/hotelAssets.ts`
 * at build time, so the two cannot drift apart silently (this file must stay
 * a leaf data module and cannot import the asset itself).
 */
export interface Mezzanine {
  /** The gallery deck — the true level — in room-local metres. */
  readonly minX: number;
  readonly maxX: number;
  readonly minZ: number;
  readonly maxZ: number;
  /** Height of the gallery's walking surface (`LOBBY_MEZZANINE_Y`). */
  readonly height: number;
  /**
   * The intermediate landing the curves gather onto. A true overhang: the
   * arch under it is open, walkable floor. `slab` is its visual thickness —
   * bounded by the asset's `LANDING_SLAB_MIN`/`MAX`, because past MAX the
   * arch stops clearing a hatted child and Jim's ruling is silently undone.
   */
  readonly landing: {
    readonly minX: number;
    readonly maxX: number;
    readonly minZ: number;
    readonly maxZ: number;
    readonly height: number;
    readonly slab: number;
  };
  /** The two mirrored curved flights, floor → landing. */
  readonly stairs: readonly StairArc[];
  /**
   * The wide straight flight, landing → gallery. Centred on `centreX`, its
   * bottom riser at `frontZ`, climbing toward −Z; it lands exactly on the
   * gallery's `minZ`-side edge at `height`. `flankX` is where its solid
   * flanks stand either side of the walk.
   */
  readonly straight: {
    readonly centreX: number;
    readonly frontZ: number;
    readonly walkWidth: number;
    readonly flankX: number;
    readonly treads: number;
    readonly rise: number;
  };
}

/**
 * How far past a stair's first and last tread its walk path stands, metres.
 *
 * Far enough that the endpoint clears the stair's own flank colliders once
 * they are fattened by the walker's radius (the flanks end 0.9 m either side
 * of the arc's centreline; `hypot(1.2, 0.9) = 1.5 m` beats the 0.84 m
 * fattened reach), close enough that "walk to the mouth, then up" reads as
 * one movement rather than a detour.
 */
export const CONNECTOR_APPROACH = 1.2;

/**
 * How far below its deck's walking surface a banded balustrade solid's
 * base sits — **none: a rail stands on its
 * deck.**
 *
 * It was half a metre, when a banded collider met a mover by her *feet*: a
 * walker whose damped `y` dipped below the deck plane (stepping off a flight's
 * last tread, landing from a bounce) had to be under the base to still be
 * held. Since the engine rework a mover is a body as tall as she is
 * (`KID_HEIGHT`), and a banded solid meets her once her **head** is above its
 * base — everyone stood on the deck, however her feet are damped, and nobody
 * under it. With the old half metre her head would have met the landing's rail
 * at the top of a jump from the arch below (her head reaches 3.40 m, the base
 * was 3.34 m); at the deck's own surface (3.84 m) nothing below can reach it.
 *
 * Here rather than in `Hotel.ts` because the edge schedule below is the one
 * owner of which edges are guarded, and `check:hotel` reads that schedule.
 */
export const RAIL_BASE_DROP = 0;

/**
 * The direction from any point in the world **towards the camera**.
 *
 * A single vector works because the camera is orthographic: it looks along
 * one fixed direction from everywhere, so "can the camera see this point" is
 * one ray, not a per-position calculation. Derived from the rig's own numbers
 * rather than transcribed — a hardcoded triple would go quietly stale the
 * first time anyone touched `CAMERA_PITCH_DEGREES`.
 */
/**
 * How far above a deck's walking surface its rails and furniture stand.
 *
 * Measured off the built room rather than guessed: the tallest thing on the
 * landing is a balustrade baluster whose box tops out at 4.65 m over a 3.84 m
 * deck, so 1.1 m clears it with a little room for the sofas and planters on
 * the gallery.
 */
const DECK_CLUTTER_HEIGHT = 1.1;

const TO_CAMERA = ((): { x: number; y: number; z: number } => {
  const yaw = (CAMERA_YAW_DEGREES * Math.PI) / 180;
  const pitch = (CAMERA_PITCH_DEGREES * Math.PI) / 180;
  const horizontal = Math.cos(pitch);
  const x = Math.sin(yaw) * horizontal;
  const z = Math.cos(yaw) * horizontal;
  const y = Math.sin(pitch);
  const length = Math.hypot(x, y, z);
  return { x: x / length, y: y / length, z: z / length };
})();

/**
 * Does the mezzanine stand between this point and the camera?
 *
 * Room-local metres. This is what decides whether the overhang ghosts itself
 * so a child can see where she is: under the arch and under the whole
 * colonnade she was drawn *behind* 4.8 m of gallery deck, and QA found only
 * her pet's head and a sliver of hat showing across roughly the northern
 * 10 m of a 24.8 m room. A theme park you cannot see yourself in is not a
 * theme park a six-year-old can play.
 *
 * Exact rather than approximate, because the camera is orthographic and the
 * decks are axis-aligned rectangles: march from the point along
 * {@link TO_CAMERA} to each deck's walking surface and ask whether it lands
 * inside that deck. `check:hotel` proves this against the *built meshes* with
 * a real raycast rather than against this arithmetic, so the two cannot agree
 * with each other while both being wrong.
 */
export function mezzanineHidesPoint(
  plan: Mezzanine,
  localX: number,
  localY: number,
  localZ: number,
): boolean {
  // Each deck is a **box**, not a plane, and it is taller than its slab.
  // Both of those were learned by raycasting the built room: a ray from the
  // colonnade meets the gallery slab on its *underside* at 5.04 m, 0.4 m
  // below the walking surface, and a ray from beside the landing meets a
  // balustrade baluster standing at 4.65 m — a metre above the landing it
  // guards. Marching to the walking surface alone missed 59 of 1,487
  // standable spots that the real geometry hides.
  const decks = [
    {
      minX: plan.minX,
      maxX: plan.maxX,
      minZ: plan.minZ,
      maxZ: plan.maxZ,
      minY: plan.height - plan.landing.slab,
      maxY: plan.height + DECK_CLUTTER_HEIGHT,
    },
    {
      minX: plan.landing.minX,
      maxX: plan.landing.maxX,
      minZ: plan.landing.minZ,
      maxZ: plan.landing.maxZ,
      minY: plan.landing.height - plan.landing.slab,
      maxY: plan.landing.height + DECK_CLUTTER_HEIGHT,
    },
  ];
  for (const deck of decks) {
    // Standing on it (or above it) is never standing under it.
    if (deck.minY <= localY + 0.05) continue;
    let near = 0;
    let far = Number.POSITIVE_INFINITY;
    const axes: readonly [number, number, number, number][] = [
      [localX, TO_CAMERA.x, deck.minX, deck.maxX],
      [localY, TO_CAMERA.y, deck.minY, deck.maxY],
      [localZ, TO_CAMERA.z, deck.minZ, deck.maxZ],
    ];
    let missed = false;
    for (const [origin, direction, low, high] of axes) {
      if (Math.abs(direction) < 1e-9) {
        if (origin < low || origin > high) missed = true;
        continue;
      }
      const t1 = (low - origin) / direction;
      const t2 = (high - origin) / direction;
      near = Math.max(near, Math.min(t1, t2));
      far = Math.min(far, Math.max(t1, t2));
    }
    if (!missed && far >= near) return true;
  }
  return false;
}

/**
 * One stretch of deck edge that a walker must not be able to step off.
 *
 * `outwardX`/`outwardZ` is the unit normal pointing **off** the deck — the
 * way a child walks when she walks over the edge — so a probe can push a
 * body that way and watch whether anything stops her.
 */
export interface DeckEdge {
  readonly what: string;
  readonly x1: number;
  readonly z1: number;
  readonly x2: number;
  readonly z2: number;
  /** The level a walker on this deck stands at. */
  readonly deckHeight: number;
  /** `baseHeight` for the collider that guards it. */
  readonly base: number;
  readonly outwardX: number;
  readonly outwardZ: number;
}

/**
 * Every edge of the mezzanine's two decks that is a **drop**, already split
 * around the openings the stairs need, derived from the plan alone.
 *
 * **One owner, because the alternative shipped a hole.** The rails used to be
 * five hand-written `addWall` calls in `Hotel.ts` and three hand-picked spot
 * checks in `check:hotel`, and the landing's *north* edge appeared in neither:
 * the gallery's front balustrade is drawn along that very line, but banded to
 * the gallery's own 4.94 m, so a child standing on the landing at 3.84 m
 * walked straight through the rail she could see and fell 3.84 m to the lobby
 * floor. The check was green throughout, because nothing had ever told it that
 * edge existed. Now the builder and the probe enumerate the same list, and an
 * edge that is not guarded is a red test rather than a silent hole.
 *
 * `railRadius` is `STAIR_RAIL_RADIUS`, passed in rather than imported so this
 * stays a leaf data module (see the file header).
 */
export function mezzanineGuardedEdges(plan: Mezzanine, railRadius: number): DeckEdge[] {
  const { landing, straight } = plan;
  const landingBase = landing.height - RAIL_BASE_DROP;
  const deckBase = plan.height - RAIL_BASE_DROP;
  const edges: DeckEdge[] = [];

  // The straight flight's mouth, which both the gallery's front edge and the
  // landing's north edge open onto. Same gap in both, from the same number.
  const mouthMin = straight.centreX - straight.flankX;
  const mouthMax = straight.centreX + straight.flankX;

  // The gallery's front (south) edge, minus that mouth. Below it is open
  // floor — the colonnade — so this is a genuine drop the whole way.
  edges.push({
    what: "the gallery's front balustrade, west of the flight",
    x1: plan.minX,
    z1: plan.maxZ,
    x2: mouthMin,
    z2: plan.maxZ,
    deckHeight: plan.height,
    base: deckBase,
    outwardX: 0,
    outwardZ: 1,
  });
  edges.push({
    what: "the gallery's front balustrade, east of the flight",
    x1: mouthMax,
    z1: plan.maxZ,
    x2: plan.maxX,
    z2: plan.maxZ,
    deckHeight: plan.height,
    base: deckBase,
    outwardX: 0,
    outwardZ: 1,
  });

  // **The landing's north edge** — the one that was missing. It lies on the
  // same line as the gallery's front edge, but what stands on it is a landing
  // walker at 3.84 m, so it needs its own, lower band.
  edges.push({
    what: "the landing's north balustrade, west of the flight",
    x1: landing.minX,
    z1: landing.minZ,
    x2: mouthMin,
    z2: landing.minZ,
    deckHeight: landing.height,
    base: landingBase,
    outwardX: 0,
    outwardZ: -1,
  });
  edges.push({
    what: "the landing's north balustrade, east of the flight",
    x1: mouthMax,
    z1: landing.minZ,
    x2: landing.maxX,
    z2: landing.minZ,
    deckHeight: landing.height,
    base: landingBase,
    outwardX: 0,
    outwardZ: -1,
  });

  // The landing's front (south) edge, between the two curves' top newels —
  // the gaps either side of it are where the curves arrive.
  const frontHalf = Math.abs(plan.stairs[0]?.centreX ?? 0) - railRadius;
  edges.push({
    what: "the landing's front balustrade",
    x1: -frontHalf,
    z1: landing.maxZ,
    x2: frontHalf,
    z2: landing.maxZ,
    deckHeight: landing.height,
    base: landingBase,
    outwardX: 0,
    outwardZ: 1,
  });

  // The landing's sides.
  edges.push({
    what: "the landing's west balustrade",
    x1: landing.minX,
    z1: landing.minZ,
    x2: landing.minX,
    z2: landing.maxZ,
    deckHeight: landing.height,
    base: landingBase,
    outwardX: -1,
    outwardZ: 0,
  });
  edges.push({
    what: "the landing's east balustrade",
    x1: landing.maxX,
    z1: landing.minZ,
    x2: landing.maxX,
    z2: landing.maxZ,
    deckHeight: landing.height,
    base: landingBase,
    outwardX: 1,
    outwardZ: 0,
  });

  return edges;
}

/** A point on a connector's walk path, room-local metres. */
export interface LocalConnectorPoint {
  readonly x: number;
  readonly y: number;
  readonly z: number;
}

/**
 * The walk paths between the lobby's three levels — **declared here,
 * registered by `Hotel.buildMezzanine`**, consumed by `NavGrid` as graph
 * edges (ARCHITECTURE-DECISIONS.md Decision 11).
 *
 * Three paths, one per flight, each derived from the plan that builds the
 * flight's treads: both curves (floor ↔ landing) and the straight flight
 * (landing ↔ gallery). Each is just an edge to the router, so
 * floor → landing → gallery multi-hops with no further declaration — the
 * exact property Decision 11 named this composition as the test of. Move a
 * flight and its path moves with it; there is no coordinate here to go stale.
 *
 * The climb direction along an arc at angle `a` is `(−cos a, −sin a)` for an
 * **ascending** sweep and its negation for a descending one — the left-hand
 * flight climbs through decreasing angles (the same fact that makes
 * hand-subdivided tread ranges silently fail `covers()`, per the asset's
 * `treadArc` warning). The first cut of this function assumed ascending and
 * put the left flight's floor approach on the wrong side of its foot —
 * *inside* the flight's own mass — so the sign is taken from the sweep, once,
 * here.
 */
export function mezzanineWalkConnectors(
  plan: Mezzanine,
): readonly (readonly LocalConnectorPoint[])[] {
  const paths: LocalConnectorPoint[][] = [];

  for (const stair of plan.stairs) {
    const midRadius = (stair.innerRadius + stair.outerRadius) / 2;
    const riser = plan.landing.height / stair.treads;
    const sweep = stair.toAngle - stair.fromAngle;
    const sign = Math.sign(sweep);
    const at = (angle: number): { x: number; z: number } => ({
      x: stair.centreX - Math.sin(angle) * midRadius,
      z: stair.centreZ + Math.cos(angle) * midRadius,
    });

    const points: LocalConnectorPoint[] = [];
    // One stride out from the bottom tread, on the floor — backwards along
    // the climb direction, whichever hand the flight is.
    const bottom = at(stair.fromAngle);
    points.push({
      x: bottom.x + Math.cos(stair.fromAngle) * CONNECTOR_APPROACH * sign,
      y: 0,
      z: bottom.z + Math.sin(stair.fromAngle) * CONNECTOR_APPROACH * sign,
    });
    for (let i = 0; i < stair.treads; i += 1) {
      const centre = at(stair.fromAngle + (sweep * (i + 0.5)) / stair.treads);
      points.push({ x: centre.x, y: riser * (i + 1), z: centre.z });
    }
    // One stride past the top tread, on the landing.
    const top = at(stair.toAngle);
    points.push({
      x: top.x - Math.cos(stair.toAngle) * CONNECTOR_APPROACH * sign,
      y: plan.landing.height,
      z: top.z - Math.sin(stair.toAngle) * CONNECTOR_APPROACH * sign,
    });
    paths.push(points);
  }

  // The straight flight: landing → gallery, climbing toward −Z.
  {
    const { straight, landing } = plan;
    // It lands on the gallery's near (maxZ) edge, so that is what the run is.
    const run = straight.frontZ - plan.maxZ;
    const going = run / straight.treads;
    const riser = straight.rise / straight.treads;
    const points: LocalConnectorPoint[] = [];
    points.push({
      x: straight.centreX,
      y: landing.height,
      z: straight.frontZ + CONNECTOR_APPROACH,
    });
    for (let i = 0; i < straight.treads; i += 1) {
      points.push({
        x: straight.centreX,
        y: landing.height + riser * (i + 1),
        z: straight.frontZ - going * (i + 0.5),
      });
    }
    points.push({
      x: straight.centreX,
      y: plan.height,
      z: straight.frontZ - run - CONNECTOR_APPROACH,
    });
    paths.push(points);
  }

  return paths;
}

export interface HotelRoom {
  readonly space: SpaceId;
  /** This floor's colours. See {@link HotelTheme}. */
  readonly theme: HotelTheme;
  readonly originX: number;
  readonly originZ: number;
  /** Half-extent of the floor plate, local metres. */
  readonly halfX: number;
  readonly halfZ: number;
  /** Wall height. Rooms are open-topped — the iso camera looks in. */
  readonly wallHeight: number;
  /**
   * When true, the **south and east** walls build at the full room
   * {@link wallHeight} like every other wall, but render invisible —
   * `mesh.visible = false`, not a fade or a transparency — while their
   * collision stays exactly as solid as any other
   * wall. Defaults to false: an ordinary room draws all four walls the same.
   *
   * The camera sits at focus + (+X, +Y, +Z) at a fixed 38° pitch — see
   * ARCHITECTURE.md, "One camera angle, forever" — so those two walls are
   * always the ones *between it and the room*: a wall of height H hides the
   * floor for 1.28·H metres behind it (`Hotel.ts`'s crystal-column comment
   * has the same rule applied to furniture). At the 3.0–3.4 m most rooms are
   * that used to read as a 4 m shadow nobody noticed. The lobby is 8.9 m tall
   * (the imperial composition stands 5.44 m to its gallery), so a *solid*
   * near wall at that height would hide eleven metres — a child standing in
   * her own hotel and seeing a wall.
   *
   * Before issue #307 the fix was to build these two walls shorter
   * (`nearWallHeight`, since removed) — cheap, but it meant the room's own
   * walls visibly stopped short of its true height, which read as unfinished
   * rather than open. Full height *and* fully hidden gets both: a genuinely
   * tall room, with the two walls that would otherwise blot it out simply not
   * drawn. This is safe for exactly this room shape because `CAMERA_DISTANCE`
   * (90 m) so far exceeds any hotel room's half-extents that the camera sits
   * beyond these two walls' own plane for every reachable player position —
   * there is no place inside the room from which they would ever read as the
   * *far* walls instead, so there is nothing to toggle back and forth as the
   * player moves. Whichever room sets this, its whole south and east run
   * simply never draws; `check:hotel` probe 29 proves the collision is still
   * there by walking a body straight at both hidden runs from outside.
   */
  readonly nearWallsHidden?: boolean;
  /** Gaps in the walls, per side, as [from, to] along that wall's axis. */
  readonly gaps: Partial<Record<WallSide, readonly [number, number]>>;
  /**
   * Where the daylight comes in. See {@link WindowWall}.
   *
   * The camera sits at focus + (+X, +Y, +Z), so it looks at the inside faces
   * of the **north and west** walls and at the *outside* of the other two —
   * a window on the south or east wall is a window nobody will ever look
   * through. Every room therefore declares north, west, or both, and where
   * one of those two is missing the room's own entry below says why.
   */
  readonly windows: Partial<Record<WallSide, WindowWall>>;
  /** An upper level, if this room has one. See {@link Mezzanine}. */
  readonly mezzanine?: Mezzanine;
  /** Internal walls dividing this room up. See {@link SuitePartition}. */
  readonly partitions?: readonly SuitePartition[];
  /** The lift alcove's centre on the west wall, local Z. */
  readonly liftZ: number | null;
  /** Which lift floor this room answers to (index into HOTEL_FLOORS). */
  readonly liftFloor: number | null;
  /** What the HUD's floor pill says here. */
  readonly floorLabel: string;
}

/** Half-width of every door gap. */
export const DOOR_HALF = 1.3;

/** Half-thickness of a room's outer walls. `Hotel.buildRoomShell` builds the
 *  boxes from it; {@link clearFloorAround} keeps the rugs off them. */
export const WALL_HALF_DEPTH = 0.25;

/** Half-thickness of an internal partition (`Hotel.partitionRoom`). */
export const SUITE_PARTITION_HALF = 0.2;

/**
 * The partition between the middle bedroom and the east one, its centre line
 * (`SUITE.partitions`). Her wardrobe stands in the corner it makes with the
 * north wall ({@link SUITE_WARDROBE}).
 */
export const SUITE_MIDDLE_EAST_PARTITION_X = 10.8;

/**
 * Half the suite's hall, north to south: the bedrooms' front wall stands at
 * minus this, the lounge's at plus ({@link SUITE}`.partitions`).
 */
export const SUITE_HALL_HALF_Z = 1.7;

/** A rectangle of a room's floor, local metres. */
export interface ClearRect {
  readonly minX: number;
  readonly maxX: number;
  readonly minZ: number;
  readonly maxZ: number;
}

/**
 * The clear floor around a point — the rectangle bounded by the nearest wall
 * *faces*: the outer walls, and every partition run whose line crosses the
 * point's own row or column.
 *
 * This exists so a rug's extents can be **derived** rather than hand-sized.
 * Jim, looking at the suite bedroom: *"The rainbow rug goes under the walls"*
 * — the hall's rug was a number typed next to a partition plan that did not
 * know about it, and the day the plan moved, nothing owned the disagreement.
 * Dressing code now asks this function for the floor it may cover, so a rug
 * *cannot* reach a wall and a partition move re-fits the rugs by itself
 * (`check:hotel` probe 19 measures the built scene either way).
 *
 * A doorway does not widen the answer: the run's whole `from`–`to` line
 * bounds it, because a rug poking through a doorway into the next room is
 * the same bug wearing a smaller hat.
 */
export function clearFloorAround(room: HotelRoom, x: number, z: number): ClearRect {
  let minX = -room.halfX + WALL_HALF_DEPTH;
  let maxX = room.halfX - WALL_HALF_DEPTH;
  let minZ = -room.halfZ + WALL_HALF_DEPTH;
  let maxZ = room.halfZ - WALL_HALF_DEPTH;
  for (const run of room.partitions ?? []) {
    if (run.along === 'x') {
      if (x < run.from || x > run.to) continue;
      if (run.at >= z) maxZ = Math.min(maxZ, run.at - SUITE_PARTITION_HALF);
      else minZ = Math.max(minZ, run.at + SUITE_PARTITION_HALF);
    } else {
      if (z < run.from || z > run.to) continue;
      if (run.at >= x) maxX = Math.min(maxX, run.at - SUITE_PARTITION_HALF);
      else minX = Math.max(minX, run.at + SUITE_PARTITION_HALF);
    }
  }
  return { minX, maxX, minZ, maxZ };
}

/**
 * A doorway's clearance zone, in the room's own local metres — an
 * axis-aligned rectangle a piece of furniture must never overlap. The same
 * shape as {@link ClearRect}; kept as its own name so a reader sees at the
 * call site that this rectangle is about a *doorway*, not a wall.
 */
export type DoorwayZone = ClearRect;

/**
 * How far past `clearance` a doorway's zone reaches **into the room**, on top
 * of the thin band hugging the wall itself.
 *
 * Jim, 18 Aug 2026, on `/hotel-suite`: *"is this a joke? … dumb furniture
 * clearly still in the way … non-functional by any degree."* The lounge
 * sofa's placement comment claimed a clean 0.28 m margin from the doorway —
 * true, but only of a zone that reached exactly `clearance` (0.62 m) past the
 * wall plane. A sofa is 2.6 m deep; parking its *front* edge 0.28 m past that
 * thin band still put its bulk squarely across most of the doorway's own
 * width, because nothing had ever asked "is there room to take a stride once
 * you're actually through" — only "is the wall's own opening clear". A
 * player-sized probe marched straight through the built doorway (the ground
 * truth this file's header insists on) got stuck 0.42 m short of the far
 * side, at the sofa's own edge — `scripts/check-hotel.mts`'s
 * doorway-crossing probe (`marchCrossing`, over every `doorwayCrossings`)
 * reproduces exactly that march on every doorway in the hotel now.
 *
 * One more player-width, so a body that has just cleared the wall can still
 * take a full stride before meeting anything solid, not just half of one.
 */
export const DOORWAY_THROUGH_DEPTH = PLAYER_RADIUS;

/**
 * Every doorway a body can walk through in this room — an outer wall's gap
 * or a partition's own door — widened by `clearance` **along** the wall (so a
 * body doesn't graze the jamb) and by `clearance + `{@link
 * DOORWAY_THROUGH_DEPTH} **through** it, into the room on both sides (so a
 * body has a real stride of clear floor once it's past the wall, not just
 * the width of the opening itself — see that constant's header).
 *
 * **Derived straight from {@link HotelRoom.gaps} and {@link
 * HotelRoom.partitions}, never re-typed.** Those two fields are already this
 * room's one description of where its walls have holes in them; a wall or a
 * partition that moves takes its doorway's clearance zone with it for free,
 * with nothing here that could go stale the way a hand-copied doorway list
 * would. `world/hotel/place.ts`'s `isClearOfDoorways` checks every solid
 * prop's footprint against this list as it goes down, so furniture that
 * would leave a doorway too narrow — or too shallow — to use is a thrown
 * error at hotel construction rather than a bug a child finds by walking
 * into a sofa (issue #273 — CLAUDE.md's "anything that looks solid must be
 * solid", aimed at the door instead of the wall).
 *
 * This is deliberately a **superset** of {@link hotelDoorBands}: that list
 * exists for the walk-through trigger and the tap-spacing rule, and leaves
 * out the suite's bedroom-to-hall doorways on purpose (banding them there
 * trips the bed zones by 0.03 m — a change for its own PR). A sofa does not
 * care about tap targets; it cares whether a body can get through the gap
 * *and keep walking*, so every gap counts here.
 */
export function doorwayClearanceZones(room: HotelRoom, clearance: number): DoorwayZone[] {
  const zones: DoorwayZone[] = [];
  const reach = clearance + DOORWAY_THROUGH_DEPTH;

  for (const side of ['north', 'south', 'east', 'west'] as const) {
    const gap = room.gaps[side];
    if (!gap) continue;
    const [from, to] = gap;
    if (side === 'north' || side === 'south') {
      const wallZ = side === 'north' ? -room.halfZ : room.halfZ;
      zones.push({
        minX: from - clearance,
        maxX: to + clearance,
        minZ: wallZ - reach,
        maxZ: wallZ + reach,
      });
    } else {
      const wallX = side === 'west' ? -room.halfX : room.halfX;
      zones.push({
        minX: wallX - reach,
        maxX: wallX + reach,
        minZ: from - clearance,
        maxZ: to + clearance,
      });
    }
  }

  for (const run of room.partitions ?? []) {
    const doorHalf = SUITE_DOOR_WIDTH / 2;
    for (const at of run.doors) {
      if (run.along === 'x') {
        zones.push({
          minX: at - doorHalf - clearance,
          maxX: at + doorHalf + clearance,
          minZ: run.at - reach,
          maxZ: run.at + reach,
        });
      } else {
        zones.push({
          minX: run.at - reach,
          maxX: run.at + reach,
          minZ: at - doorHalf - clearance,
          maxZ: at + doorHalf + clearance,
        });
      }
    }
  }

  return zones;
}

/** How far the lift alcove pokes out of the west wall. */
export const LIFT_ALCOVE_DEPTH = 3.4;

/** Where the boarding pose is, out from the west wall. */
export const LIFT_CAR_X = -1.9;

/** **Ground — a grand crystal welcome.** Lilac walls, glass floor, gold lamps. */
const LOBBY_THEME: HotelTheme = {
  wall: PALETTE.flowerViolet,
  floor: PALETTE.glassTint,
  trim: PALETTE.markerLilac,
  accent: PALETTE.markerLilac,
  glow: PALETTE.liftFrame,
};

/**
 * **Floor 1 — a sunny morning.** Cream walls over a golden-toast floor,
 * honey-gold trim: the colours of toast and butter, which is the entire
 * point of the only room in the hotel you go to in order to eat.
 *
 * The floor was `buildingWall` — cream on cream, measured at 0.009
 * luminance apart from the walls, the worst reader in the hotel (see
 * {@link THEME_FLOOR_CONTRAST_MIN}) — nobody had reported it only because
 * seven tables and a buffet were doing the walls' job of drawing the room's
 * edges. `pathSandDark` keeps the toast and gives the floor its own value
 * (0.31 apart).
 */
const BREAKFAST_THEME: HotelTheme = {
  wall: PALETTE.signBoard,
  floor: PALETTE.pathSandDark,
  trim: PALETTE.liftFrame,
  accent: PALETTE.flowerYellow,
  glow: PALETTE.markerLemon,
};

/**
 * **Floor 50 — up among the clouds.** Sky-blue walls over a deeper sky floor,
 * because fifty storeys up is the one floor whose *number* is the interesting
 * thing about it. Stars and clouds do the rest (`dressCorridor`).
 */
const CORRIDOR_THEME: HotelTheme = {
  wall: PALETTE.skyDayBottom,
  floor: PALETTE.markerSky,
  trim: PALETTE.buildingRoofDeep,
  accent: PALETTE.flowerBlue,
  glow: PALETTE.flowerYellow,
};

/**
 * **Yours — the rainbow room.** Eleri's own spec, and the only theme here she
 * asked for by name: *"the room is rainbow coloured, only for the top room"*.
 * The walls stay near-white on purpose — the rainbow is the stripes, the rug
 * and the blankets, and a rainbow on a coloured wall is a rainbow you cannot
 * see.
 *
 * So when Jim found the room hard to read — *"the walls and floor colours
 * are too similar"* — the **floor** is what moved: `stonePinkLight` was
 * 0.115 of luminance from the white walls, `stonePink` is 0.27, the same
 * separation the lobby reads with, and still unmistakably the pink room.
 * See {@link THEME_FLOOR_CONTRAST_MIN}.
 */
const SUITE_THEME: HotelTheme = {
  wall: PALETTE.blossomWhite,
  floor: PALETTE.stonePink,
  trim: PALETTE.markerPink,
  accent: PALETTE.markerPink,
  glow: PALETTE.markerPink,
};

/**
 * **Floor 12 — the garden floor.** Pale meadow-green walls over a mossy
 * blue-green floor, deep-leaf trim, blossom-pink furnishings and sunny lamps:
 * an indoor meadow with planters, trellises and butterflies, twelve storeys
 * up.
 *
 * Jim, 7 August 2026: *"you should be able to go to certain other floors with
 * their own schemes."* The test a scheme has to pass is the one the lift makes
 * a promise about — step out and know instantly that this is **not** the floor
 * you were on — and a floor of grass under a floor of toast passes it before
 * you have looked at a single prop.
 */
const GARDEN_THEME: HotelTheme = {
  wall: PALETTE.grassLight,
  floor: PALETTE.leafBlue,
  trim: PALETTE.leafDeep,
  accent: PALETTE.blossomPink,
  glow: PALETTE.flowerYellow,
};

/**
 * **Floor 33 — the ocean floor.** Bright water-blue walls over the deep, with
 * foam-white trim, mint furnishings and a pale glow like light coming down
 * through the surface. Fish, seaweed and portholes do the rest
 * (`dressOcean`).
 *
 * Thirty-three, and not a rounder number, on purpose: it sits between Floor 12
 * and Floor 50 so the lift's indicator has a proper long count to do in both
 * directions, which is most of what makes a fifty-storey hotel feel tall.
 */
const OCEAN_THEME: HotelTheme = {
  wall: PALETTE.waterTop,
  floor: PALETTE.waterDeep,
  trim: PALETTE.waterFoam,
  accent: PALETTE.markerMint,
  glow: PALETTE.bubbleSkin,
};

/**
 * The gallery deck — the composition's **true level** — and the intermediate
 * landing under it, in metres above the lobby floor.
 *
 * These stopped being this file's choice on 8 August 2026 (the artist's
 * handoff calls it "the arrow turned round"): the landing is now derived from
 * how tall a child in a party hat is (`hotelAssets.ts`'s `ARCH_CLEAR`, twelve
 * 0.32 m risers → 3.84) and the gallery is wherever the five-tread straight
 * flight lands (another 1.60 → 5.44). They are written here as data because
 * this file must stay a leaf module; `Hotel.assertStairMatches` proves them
 * against the asset's own exports at build time.
 */
export const LOBBY_MEZZANINE_Y = 5.44;
export const LOBBY_LANDING_Y = 3.84;

/**
 * How thick the landing's slab is drawn: 0.40, the artist's recommended
 * build, leaving the arch 3.44 m clear — 0.07 m over `ARCH_CLEAR` and 7 cm
 * inside `LANDING_SLAB_MAX`, past which the arch stops clearing a hatted
 * child and Jim's ruling is undone by a thickness nobody thought was
 * load-bearing. `assertStairMatches` holds it inside the asset's range.
 */
export const LOBBY_LANDING_SLAB = 0.4;

/**
 * The arc centres stand at `(±STAIR_ARC_C, STAIR_ARC_Z)`: the artist's
 * `C = STAIR_RAIL_RADIUS + n·BRIDGE_RAIL_TILE/2` at n = 6, so the landing's
 * front balustrade between the two curves' top newels is exactly six whole
 * tiles (6.12 m), the clear archway between the flights' masses is 5.85 m,
 * and the whole composition spans 16.21 m — all measured off the placed
 * meshes in the artist's handoff.
 */
export const STAIR_ARC_C = 7.99;

/**
 * How much deeper the entrance foyer grew, 17 August 2026 — the fix to a
 * fix. Issue #271's own repair removed the lobby's two wall paintings
 * outright, because every candidate spot on both walls was spoken for:
 * north by the mezzanine's shadow (unfixable — {@link LOBBY.mezzanine}
 * reaches the whole width of that wall), west by the lift's own
 * tap-spacing exclusion (`|z − liftZ| ≥ 5.73`, from `LIFT_ALCOVE_DEPTH`'s
 * boarding band — `liftZ` was still 0 at the time) squeezed against the
 * crystal column, the seating group and the café already there. Jim's call:
 * don't drop the paintings, make room for them.
 *
 * **Both halves of the room move; only the foyer's own furniture does.**
 * `LOBBY.halfZ` grows by this constant and {@link HOTEL_LOBBY_Z}
 * (`core/constants.ts`) moves by it too — `originZ − halfZ` is the north
 * wall's world position, and adding the same number to both terms leaves
 * that subtraction, so the wall the room is *built* with (`Hotel.ts`'s
 * `buildRoomShell`, which places both outer walls at `±room.halfZ` — a
 * formula, not a literal) does not move in the world at all. `originZ +
 * halfZ` (the south wall, the front door) moves by **twice** this constant,
 * because both terms grew by it.
 *
 * **The mezzanine is not a formula, though — it is `LOBBY.mezzanine`'s own
 * set of literals, `minZ: −12.4` and everything derived from it, and
 * nothing makes a literal follow a wall that moved out from under it.**
 * The first cut of this fix left them alone, on the theory that "the north
 * wall doesn't move" meant "the hall doesn't move" — and shipped a 7 m gap
 * of genuinely walkable, genuinely mezzanine-shadowed floor between the
 * built wall and the built mezzanine, standable and *silently unfaded*:
 * `check:hotel`'s own probe 25 casts a ray at the **built meshes**, not this
 * arithmetic, and found six spots hidden with nothing fading them, exactly
 * because the overhang group's real geometry sat 7 m south of where the
 * fade's own box-model (`mezzanineHidesPoint`, reading `LOBBY.mezzanine`
 * unchanged) still thought it was. So `LOBBY.mezzanine` and every other
 * hall fixture keyed to the north wall (the lift, the foyer/hall partition,
 * the chandelier, the north runner, the west sconce that lit the old arch,
 * the hall-side crystal column and clusters) carry `− LOBBY_FOYER_GROWTH`
 * of their own, the same distance the wall moved, so the hall is
 * *translated*, not left behind: everything that answers to `check:nav-routes`
 * — the doorway off the statue's footprint, the stairs' own paired connector
 * clearances — moves as one rigid piece, and that suite is what re-proves
 * it still holds together at the new position.
 *
 * Every **foyer** fixture (south of the partition: the statue, the seating,
 * the café, the south crystal column, reception, the runner, the door) has
 * its own *local* z increased by this same constant — which, added to the
 * origin's own equal shift, lands it at twice this constant further from
 * the lift, matching how far the door moved. The whole room translates in
 * two rigid pieces meeting at the (also-moved) partition, rather than being
 * redesigned — the same pattern `SUITE.halfX`'s bedroom-widening PR used for
 * its own untouched bedrooms. The two returning paintings are new, not
 * translated: they hang in the gap this growth actually opens, between the
 * lift's exclusion line and the relocated seating group.
 */
export const LOBBY_FOYER_GROWTH = 7;

/**
 * Depth of the new reception room the front door now opens directly into,
 * south of {@link LOBBY_HALFZ_BEFORE_RECEPTION} (defined further down, once
 * the room's other geometry is in scope — this constant only needs its own
 * value).
 *
 * Jim explicitly authorized growing the floor's footprint rather than
 * cramming ("Growing the floor's overall footprint to fit is explicitly
 * authorized... don't cram"). 12 m gives real walking room: `RECEPTION_X/Z`
 * (`Hotel.ts`) put the desk dead centre, 6 m from both the new partition's
 * doorway and the front door — comfortably past `DOORWAY_THROUGH_DEPTH` +
 * `DOORWAY_CLEARANCE` (1.24 m) on both sides (`doorwayClearanceZones`,
 * `place.ts`), so the desk's own footprint (halfZ 0.45) can never be
 * flagged as blocking either doorway.
 *
 * **Not 9, which `check:hotel`'s own generic walk-through probe caught
 * live**: it starts every "back out to the park" walk 4 m inside whatever
 * the front door currently is (`scripts/check-hotel.mts`'s `portals`), and
 * at depth 9 that fixed 4 m offset landed her almost exactly on the desk's
 * own south edge (0.05 m clear against a 0.62 m player radius) — she spawned
 * embedded in the reception desk and the doorway-crossing walk failed on
 * every phase and stride. 12 m puts that same test point comfortably clear
 * of the desk (over 1.5 m) regardless of which side of the room a future
 * change nudges the desk toward.
 */
export const RECEPTION_ROOM_DEPTH = 12;

/**
 * How far the room's own local-coordinate origin moves south to make room
 * for {@link RECEPTION_ROOM_DEPTH} of new floor **without moving the north
 * wall** — half the new depth, the same halving `LOBBY_FOYER_GROWTH`'s own
 * doc explains (shift the origin and the half-extent by the same amount and
 * the north wall, `originZ − halfZ`, doesn't move at all; the south wall,
 * `originZ + halfZ`, moves by twice the shift).
 *
 * **Every existing local-z coordinate in `LOBBY` needs this subtracted** —
 * hall-side, foyer-side, and the handful with no `LOBBY_FOYER_GROWTH` term
 * at all (the two returning `#271` paintings) alike — to stay at the exact
 * world position it already had, because *all* of that content is now
 * "north of the new reception partition" from this shift's point of view,
 * unlike `LOBBY_FOYER_GROWTH` itself (which deliberately moves the foyer
 * one way and the hall the other).
 *
 * **Found live, not guessed**: the first cut of this fix grew `halfZ`
 * alone, moving the south wall out by `RECEPTION_ROOM_DEPTH` as intended
 * but also dragging the *north* wall out by the same amount, since
 * `buildRoomShell` builds both outer walls at `±room.halfZ` — a formula,
 * exactly the trap `LOBBY_FOYER_GROWTH`'s own doc already names ("the
 * mezzanine is not a formula... nothing makes a literal follow a wall that
 * moved out from under it"). That shipped two real bugs, both caught by
 * `check:hotel` without a browser: (1) 6 of several thousand standable
 * spots in the new gap between the mezzanine's own fixed box and the
 * (moved) wall were hidden from the camera by a `dressMezzanine` wall
 * sconce with nothing fading them — the exact `#271` failure mode, on a
 * *different* fixture; (2) that sconce, and the seating nook, and the
 * gallery planters — every hand-placed hall fixture that is a *literal*,
 * not derived from `plan` — were left standing exactly where they always
 * were, now floating in open air nowhere near the wall they used to be
 * flush against. This constant, subtracted everywhere alongside
 * {@link LOBBY_FOYER_GROWTH}, keeps every one of those fixtures — and the
 * room's own outer geometry — moving together as what
 * {@link LOBBY_FOYER_GROWTH}'s own doc calls "one rigid piece," the same
 * discipline applied a second time.
 */
export const RECEPTION_ORIGIN_SHIFT = RECEPTION_ROOM_DEPTH / 2;

const STAIR_ARC_Z = -2.5 - LOBBY_FOYER_GROWTH - RECEPTION_ORIGIN_SHIFT;

/**
 * Splits the lobby into the two rooms issue #270 asked for: the **entrance
 * foyer** south of this line — the front door, reception, the RiPika statue
 * and the café corner, exactly Eleri's own list at the top of this file — and
 * the **stairs and lifts hall** north of it, where the imperial staircase, the
 * mezzanine and the lift alcove stand.
 *
 * Jim, 17 August 2026: *"the reception desk is too far from where the player
 * enters. Rework the layout so the player enters directly into the lobby, then
 * proceeds onward to a separate room containing the stairs and lifts."* The
 * desk used to stand at local z −5.2, 17.6 m from the door and beside the
 * staircase — QA's own *"suggests getting a key near the staircase"* bug from
 * 7 August, reopened by the same layout. Reception now stands south of this
 * line, a few strides from the door; nothing north of it is reachable without
 * first passing through it.
 *
 * **Still one `SPACE_HOTEL_LOBBY`.** The suite already turns one space into
 * four rooms this exact way — an ordinary internal wall
 * ({@link SuitePartition}) with a doorway in it — so a fifth room reuses that
 * mechanism rather than inventing new space plumbing (NavGrid, save flags,
 * portals) for what is, underneath, still a floor a child never leaves.
 *
 * See {@link LOBBY_HALL_DOOR_X} for exactly where the doorway sits along
 * this line — it moved off the promenade axis and then back onto it as the
 * room's own geometry changed underneath it.
 *
 * **Carries `− LOBBY_FOYER_GROWTH`**, same as every other hall fixture keyed
 * to the north wall — see that constant's own doc. The line itself is still
 * 5.0 m south of the (translated) hall; it is the wall on both sides of it
 * that moved.
 *
 * **Moved 3.0 m further from the stairs, 18 August 2026** (from a base of 2.0
 * to 5.0), fixing a real CI failure: `check:hotel`'s doorway-crossing march
 * (#278) found the two "stair clearance" doors below led a body straight into
 * the curved flights' own outer-radius flank collider (`Hotel.ts`'s stair
 * builder, `for (const radius of [flight.innerRadius, flight.outerRadius])`).
 * That collider's closest point to this wall sits at local
 * `(STAIR_ARC_C, STAIR_ARC_Z + flight.outerRadius)` — with the *old* base of
 * 2.0 that point measured only 1.2 m past the wall plane, well inside the
 * march's own `CROSSING_APPROACH` (1.0 m) before the wall even starts, so a
 * body approaching the inner stair-clearance door from the foyer collided
 * with the balustrade before it ever reached the doorway. Measured directly
 * against the built physics world (not the rule that placed it): the old
 * base (2.0) left every bearing on both stair-clearance doors blocked; 4.0
 * already cleared every bearing with margin; 5.0 was chosen for headroom
 * beyond that minimum, still gives the hall a full `RECEPTION_ROOM_DEPTH`
 * scale of empty floor before the stairs, and touches nothing else — nothing
 * but this partition's own `at` reads {@link LOBBY_HALL_Z}.
 */
export const LOBBY_HALL_Z = 5.0 - LOBBY_FOYER_GROWTH - RECEPTION_ORIGIN_SHIFT;

/**
 * Where the foyer/hall doorway sits along {@link LOBBY_HALL_Z}.
 *
 * **On the promenade axis (x = 0), which was not always true.** The first cut
 * of #270 put a doorway here, square with the statue and the arch beyond, and
 * `check:nav-routes` found a real bug hiding behind "square with the statue":
 * the statue's own collision footprint, fattened by a player's own radius,
 * reached to within about 0.6 m of the (then much closer) partition on that
 * exact line, leaving a dogleg not much wider than a child. The fix at the
 * time moved the doorway off-axis instead of re-tuning Eleri's own statue
 * placement.
 *
 * **#271's later foyer growth made that fix obsolete, and put a new one in
 * its place.** {@link LOBBY_FOYER_GROWTH} pushes the statue and the doorway
 * 16 m+ apart in world terms — nowhere near the 0.6 m clearance that forced
 * the move — so this went back to x = 0. But at x = 0 exactly, the *hall*
 * side of the doorway now grazes the **left curved stair's own outer
 * balustrade**, which sweeps to within about 0.13 m of x = −3, the old
 * doorway spot precisely: `check:hotel`'s "walker on the doorway line" probe
 * (the same one #270's original fix was proven against) is what caught this
 * one, pushed 0.71 m sideways rather than blocked outright. x = 0 clears both
 * the statue (by a wide margin now) and both stairs' balustrades (each
 * curve's own closest approach to the axis is ≈3.1 m) — the one spot that
 * was ever actually a problem was −3, not 0.
 */
export const LOBBY_HALL_DOOR_X = 0;

/**
 * Where each curved flight's own foot stands, along the partition — the
 * **second** reason this wall carries more than one doorway.
 *
 * `check:nav-routes` found this one after {@link LOBBY_HALL_DOOR_X}: a
 * flight's floor-level connector anchor (`mezzanineWalkConnectors`'
 * `CONNECTOR_APPROACH` point, one stride out from the bottom tread) sits at
 * `±(STAIR_ARC_C + CONNECTOR_APPROACH)`, and the wall — even pushed as far
 * from the statue as {@link LOBBY_HALL_Z} allows — still fattens, by a
 * walker's own radius, across that exact point. A blocked anchor is not a
 * detour, it is a connector with nowhere to start: `findRoute` never climbed
 * at all, ending every route to the gallery at floor level with the goal
 * still unreached (`lastRouteReachedGoal` false), which is what the multi-hop
 * probes in `check:nav-routes` exist to catch.
 *
 * So the wall does not run past either flight's own foot — the same
 * principle as the lift alcove's gap, just for a staircase instead of a car.
 * A grand staircase's own structure is where a dividing wall stops anyway;
 * nothing here is holding a door open beside the stairs, the stairs simply
 * are the opening.
 *
 * **A single {@link SUITE_DOOR_WIDTH} gap here is not enough**, and this one
 * doorway is why: `check:nav-routes`' walked leg (not just its planned route)
 * still wedged, 0.4 m off the jamb — a wall's own registered half-thickness
 * plus a walker's radius rounds a doorway's *corner* off by about 0.87 m, and
 * a route arriving at this doorway on the diagonal (from the foyer, off to
 * one side, to a point on the far side of the room) clips exactly that
 * corner rather than passing through the middle the way a square-on suite
 * doorway is normally crossed. Two doors, `±0.8` either side of the same
 * centre, give one continuous 4 m opening — plenty of room for a diagonal
 * crossing to clear both corners — where one alone gives 2.4 m with two
 * corners already eating most of it.
 */
export const LOBBY_HALL_STAIR_CLEARANCE_X = STAIR_ARC_C + CONNECTOR_APPROACH;
const STAIR_CLEARANCE_DOOR_SPREAD = 0.8;

/**
 * Where the (old) front door stood before this room grew a reception room of
 * its own — now the position of the **reception/lobby partition**, the wall
 * that used to be the room's own south outer wall.
 *
 * Jim, 18 August 2026, on PR #280: *"still way too hidden. The desk should be
 * in a separate ROOM (like the split rooms in the bedroom) and the lobby in
 * the next room. The desk should be dead centre of this new reception room
 * prior to the main lobby."* Two rounds of nudging `RECEPTION_X`/`RECEPTION_Z`
 * inside the one giant foyer never fixed it because the desk was never the
 * first thing in the room — the statue, the seating and the café all
 * competed with it for the same open floor. A genuinely separate room fixes
 * that structurally: nothing else can be sharing the frame, because nothing
 * else is in the room.
 *
 * **Same mechanism the suite bedroom split uses** ({@link SuitePartition}):
 * an ordinary internal wall with a doorway, inside the one
 * `SPACE_HOTEL_LOBBY` — not a new room/space/portal. Everything that used to
 * be "the foyer" (the statue, the seating, the café, both crystal columns,
 * the hall beyond) keeps its exact local position; only the desk moves, into
 * the new room this line and {@link RECEPTION_ROOM_DEPTH} carve out south of
 * it. This constant is exactly the room's old `halfZ`
 * (`12.4 + LOBBY_FOYER_GROWTH`), named rather than re-typed, so the wall it
 * places the new partition at can never drift from the position it is
 * replacing.
 */
export const LOBBY_HALFZ_BEFORE_RECEPTION = 12.4 + LOBBY_FOYER_GROWTH - RECEPTION_ORIGIN_SHIFT;

export const LOBBY: HotelRoom = {
  space: SPACE_HOTEL_LOBBY,
  theme: LOBBY_THEME,
  originX: HOTEL_ORIGIN_X,
  originZ: HOTEL_LOBBY_Z,
  // Held at 13 deliberately — issue #281's bathroom fix first tried widening
  // this, which moved the west wall (everything here is measured from
  // `±halfX`) far enough that the west window's own "Look out" stand-spot
  // search (pinned to this wall by `zoneAt: -6.6`) landed squarely on the
  // crystal column at local (-11.9, -6.6) from every candidate depth and
  // lateral offset it tried — `check:hotel` found the zone offering "Look
  // out" from nowhere a child could stand. The bathroom's own east-west room
  // comes from widening the *nook itself* into already-empty floor instead
  // (its west wall moved from local x = 9.4 to 7.0 — nothing else in this
  // room occupies x > 7 at z ≥ 9), which touches none of the room's outer
  // walls at all.
  halfX: 13,
  // Deepened from 10 by exactly the gallery's own 4.8 m, so the open floor of
  // the lobby is the room it always was and the mezzanine is *added* space
  // rather than space taken off a child; deepened again by
  // {@link LOBBY_FOYER_GROWTH} for the entrance foyer's own paintings (see
  // that constant's doc for why the south wall actually moves by twice
  // this), and deepened once more by {@link RECEPTION_ROOM_DEPTH} for the
  // new reception room the front door now opens into — see
  // {@link LOBBY_HALFZ_BEFORE_RECEPTION}'s own doc.
  halfZ: LOBBY_HALFZ_BEFORE_RECEPTION + RECEPTION_ROOM_DEPTH,
  // The imperial composition stands 5.44 m to the gallery and a child on it
  // wants `ARCH_CLEAR` of air over her head, so the two far walls rise to
  // 8.9 — over the asset's `LOBBY_MIN_WALL_HEIGHT` (8.81), which
  // `assertStairMatches` enforces. Only the two far walls are this tall; see
  // `nearWallHeight` for why the two the camera looks through are not.
  wallHeight: 8.9,
  // Issue #307, Jim playing the lobby: *"extend the walls upwards, but hide
  // them ... when they are near the camera - on the side where they'd be
  // obscuring the room."* See {@link HotelRoom.nearWallsHidden} for the full
  // reasoning; this used to be `nearWallHeight: 3.4` (a shorter wall) and is
  // now a full 8.9 m wall that simply is not drawn.
  nearWallsHidden: true,
  // South: the front door back out to the park (formula-derived from
  // `halfZ`, so it needs no edit of its own — `Hotel.ts`'s `buildRoomShell`
  // builds both outer walls at `±room.halfZ`). West: the lift, centred on
  // `liftZ` — this gap must track that field by hand (nothing derives one
  // from the other), so it carries `LOBBY_FOYER_GROWTH` the same way.
  gaps: {
    south: [-DOOR_HALF, DOOR_HALF],
    west: [
      -1.6 - LOBBY_FOYER_GROWTH - RECEPTION_ORIGIN_SHIFT,
      1.6 - LOBBY_FOYER_GROWTH - RECEPTION_ORIGIN_SHIFT,
    ],
  },
  // **Clerestory.** The north row sits above the gallery deck (5.44), so the
  // panes read as the windows the gallery looks out of and throw the room's
  // brightest band high across the double-height space. `lookZone: false`:
  // a ground-level "Look out" stand spot for a pane 6 m up would put a child
  // in the colonnade staring at a wall — the west wall carries the zone.
  windows: {
    north: { at: [-11, -6, -1, 4, 9], width: 2.2, sill: 5.9, head: 7.7, lookZone: false },
    // West: the stretch south of the colonnade — plus the lift gap, which
    // `glazeWall` clips these to automatically. The northernmost pane used to
    // sit at -3.8; it moved to -6.6 (8 Aug 2026) so one pane stands a clear
    // finger outside the lift's boarding band, and `zoneAt` pins "Look out"
    // to it — the default picker's other candidates are the pane over the
    // lift band and the pane the café tables crowd.
    //
    // **3.2 stays put; 9.6 moves with the café it lights.** The foyer's
    // {@link LOBBY_FOYER_GROWTH} translates every foyer *fixture* south, and
    // every hall fixture (this pane included — it lights the old arch, not
    // anything in the foyer) north by the same constant, in lockstep (see
    // that constant's doc). The one exception, kept deliberately unmoved: 3.2
    // lights the statue's end of the promenade regardless of how much
    // further south the room now reaches, so moving it would only separate
    // it from what it lights. 9.6 lights the café table it was placed beside
    // (`dressLobby`'s `lobby-a`/`-b`), which *did* move, so this pane follows
    // it — 9.6 + growth.
    west: {
      at: [
        -6.6 - LOBBY_FOYER_GROWTH - RECEPTION_ORIGIN_SHIFT,
        3.2 - RECEPTION_ORIGIN_SHIFT,
        9.6 + LOBBY_FOYER_GROWTH - RECEPTION_ORIGIN_SHIFT,
        // The reception room's own pane — north of the desk (which sits
        // dead centre, `RECEPTION_Z`), so it lights the walk in from the
        // partition doorway without competing with the desk's own "Look!"
        // stand spot for floor space. Same style as the rest of the foyer's
        // west glazing.
        LOBBY_HALFZ_BEFORE_RECEPTION + 2.5,
      ],
      width: 1.8,
      sill: 1.2,
      head: 3.6,
      zoneAt: -6.6 - LOBBY_FOYER_GROWTH - RECEPTION_ORIGIN_SHIFT,
    },
  },
  // Four partitions, three purposes:
  //
  // 1. **The reception/lobby divide** — issue #280's room split (18 August
  //    2026, Jim: *"the desk should be in a separate ROOM ... dead centre of
  //    this new reception room prior to the main lobby"*). A single centred
  //    doorway, on the promenade axis like every other doorway in this room:
  //    nothing this side of it competes for space with the desk, so a single
  //    {@link SUITE_DOOR_WIDTH} gap is plenty — no stair, no statue, nothing
  //    to dogleg around.
  // 2. **The foyer/hall divide** — see {@link LOBBY_HALL_Z}. Five doorways:
  //    {@link LOBBY_HALL_DOOR_X} for foot traffic, {@link SUITE_DOOR_WIDTH}
  //    wide like every other room doorway in the hotel, and a paired,
  //    double-wide one either side at ±{@link LOBBY_HALL_STAIR_CLEARANCE_X}
  //    where the wall would otherwise fatten across a stair's own connector
  //    anchor (see that constant's own doc for why one doorway's width was
  //    not enough there).
  // 3. **The bathroom** (issue #272, own-room rewrite issue #281 — Jim: "make
  //    the bathrooms … a new room adjoining the existing floorplan, don't try
  //    to squeeze it into the existing"). South-east corner of the *foyer*
  //    (#280's split put this whole area — statue, seating, café — south of
  //    {@link LOBBY_HALL_Z}, so the bathroom is a foyer fixture and every one
  //    of its z-literals carries the same
  //    `+ LOBBY_FOYER_GROWTH − RECEPTION_ORIGIN_SHIFT` every other foyer
  //    fixture does; see that constant's own doc for why). Two runs: the
  //    room's own east wall (x = 13, untouched by #280) closes one side for
  //    free; the *south* side no longer does, though — #280 moved the real
  //    south (front-door) wall out to `halfZ` = 25.4, so what used to be the
  //    room's outer wall at old z = 12.4 is now
  //    {@link LOBBY_HALFZ_BEFORE_RECEPTION}, the reception/lobby partition
  //    above. It closes for free just the same (solid there — its only door
  //    is at x = 0, 7 m clear of this bathroom), so `to` below reads that
  //    constant directly rather than re-deriving the same number, the same
  //    reasoning {@link LOBBY_HALFZ_BEFORE_RECEPTION}'s own doc gives for
  //    referencing it instead of retyping `12.4 + LOBBY_FOYER_GROWTH −
  //    RECEPTION_ORIGIN_SHIFT`. The other run closes the remaining two sides
  //    — the door sits on the west wall, well clear of both corners (0.5 m of
  //    solid wall either side of it, `check:hotel` probe 18's "every
  //    partition end reaches a wall or a doorway jamb" — untouched by the
  //    shift, since it is a rigid translation). **The west wall sits at
  //    x = 7.0, not the doorway's original 9.4** — widened into open floor
  //    nobody else uses south of (old) z = 9, now `9.0 + LOBBY_FOYER_GROWTH −
  //    RECEPTION_ORIGIN_SHIFT` (the seating groups, breakfast tables and
  //    planters all sit north of it, and none of them reach x > 3.4, well
  //    clear of this bathroom's x ≥ 7). `check:tap-spacing` ruled out every
  //    narrower version: the "Use" zone needs a finger clear of the doorway's
  //    own tap-spacing band *and* of the east wall's face at once, and the
  //    old 3.6 m nook could satisfy one only by failing the other (`halfX`'s
  //    own comment has the version of this fix that tried widening the
  //    *room* instead, and what that broke).
  //
  // All four runs reach both outer walls or another partition (CLAUDE.md's
  // own lesson from the suite — a partition that stops short of a wall is a
  // free-standing wall end you can see, and walk, around).
  partitions: [
    {
      along: 'x',
      at: LOBBY_HALFZ_BEFORE_RECEPTION,
      from: -13,
      to: 13,
      doors: [0],
    },
    {
      along: 'x',
      at: LOBBY_HALL_Z,
      from: -13,
      to: 13,
      doors: [
        LOBBY_HALL_DOOR_X,
        LOBBY_HALL_STAIR_CLEARANCE_X - STAIR_CLEARANCE_DOOR_SPREAD,
        LOBBY_HALL_STAIR_CLEARANCE_X + STAIR_CLEARANCE_DOOR_SPREAD,
        -LOBBY_HALL_STAIR_CLEARANCE_X - STAIR_CLEARANCE_DOOR_SPREAD,
        -LOBBY_HALL_STAIR_CLEARANCE_X + STAIR_CLEARANCE_DOOR_SPREAD,
      ],
    },
    {
      along: 'z',
      at: 7.0,
      from: 9.0 + LOBBY_FOYER_GROWTH - RECEPTION_ORIGIN_SHIFT,
      to: LOBBY_HALFZ_BEFORE_RECEPTION,
      doors: [10.7 + LOBBY_FOYER_GROWTH - RECEPTION_ORIGIN_SHIFT],
    },
    {
      along: 'x',
      at: 9.0 + LOBBY_FOYER_GROWTH - RECEPTION_ORIGIN_SHIFT,
      from: 7.0,
      to: 13,
      doors: [],
    },
  ],
  // The imperial plan — see {@link Mezzanine} for what each piece is, and
  // HANDOFF-lobby-art.md for where every number comes from. The derivations,
  // for the reader (assertStairMatches proves them, and none of them cares
  // about absolute z — only relative heights, radii and sweeps — so the
  // whole plan carries `LOBBY_FOYER_GROWTH` below without disturbing any of
  // it, per that constant's own doc):
  //   arc centres (±7.99, −2.5); radii 3.06/4.86; twelve treads over ±90°;
  //   landing x ±4.93 (= C − innerRadius, lapping 3 cm into each curve's
  //   inner string — the designed STAIR_STRING_BITE overlap), z −7.6…−2.5
  //   (five balustrade tiles deep), at 3.84;
  //   straight flight centred on the axis, bottom riser at
  //   −7.6 + STRAIGHT_RUN (2.592) = −5.008, landing on the gallery at −7.6;
  //   gallery full-width at 5.44, a colonnade — open underneath to the
  //   north wall, which is what makes the arch a genuine see-through.
  mezzanine: {
    minX: -13,
    maxX: 13,
    minZ: -12.4 - LOBBY_FOYER_GROWTH - RECEPTION_ORIGIN_SHIFT,
    maxZ: -7.6 - LOBBY_FOYER_GROWTH - RECEPTION_ORIGIN_SHIFT,
    height: LOBBY_MEZZANINE_Y,
    landing: {
      minX: -4.93,
      maxX: 4.93,
      minZ: -7.6 - LOBBY_FOYER_GROWTH - RECEPTION_ORIGIN_SHIFT,
      maxZ: STAIR_ARC_Z,
      height: LOBBY_LANDING_Y,
      slab: LOBBY_LANDING_SLAB,
    },
    stairs: [
      // 'right' — the flight that turns right as you climb it — on +X, and
      // its mirror on −X, both at fromAngle 0 (no rotation at all): at a
      // quarter turn a flight's foot is square to the room AND its top square
      // to the landing, which is the whole reason the sweep is 90°.
      {
        centreX: STAIR_ARC_C,
        centreZ: STAIR_ARC_Z,
        innerRadius: 3.06,
        outerRadius: 4.86,
        fromAngle: 0,
        toAngle: Math.PI / 2,
        treads: 12,
      },
      {
        centreX: -STAIR_ARC_C,
        centreZ: STAIR_ARC_Z,
        innerRadius: 3.06,
        outerRadius: 4.86,
        fromAngle: 0,
        toAngle: -Math.PI / 2,
        treads: 12,
      },
    ],
    straight: {
      centreX: 0,
      frontZ: -5.008 - LOBBY_FOYER_GROWTH - RECEPTION_ORIGIN_SHIFT,
      walkWidth: 3.6,
      flankX: 2.01,
      treads: 5,
      rise: LOBBY_MEZZANINE_Y - LOBBY_LANDING_Y,
    },
  },
  // Carries `− LOBBY_FOYER_GROWTH`, same as every other hall fixture keyed
  // to the north wall — the lift alcove is a hall feature.
  liftZ: 0 - LOBBY_FOYER_GROWTH - RECEPTION_ORIGIN_SHIFT,
  liftFloor: 0,
  floorLabel: 'Lobby',
};

/**
 * The breakfast room — the biggest space in the hotel, and on purpose.
 *
 * 24 × 18 m against the lobby's 26 × 20: Jim asked for *"a large room with lots
 * of tables and a buffet with breakfast foods"*, and rooms are disjoint spaces,
 * so floor area here costs nothing anywhere else. The one real bound is
 * `HOTEL_PLAY_RADIUS` (30 m from the room's origin, the room's edge
 * as `playBoundsAt` gives it): the far corner of this plate is 15 m out and the
 * lift alcove's back wall 15.4 m, both comfortably inside it.
 */
export const BREAKFAST: HotelRoom = {
  space: SPACE_HOTEL_BREAKFAST,
  theme: BREAKFAST_THEME,
  originX: HOTEL_ORIGIN_X,
  originZ: HOTEL_BREAKFAST_Z,
  // Held at 12 deliberately — issue #281's own bathroom fix first tried
  // growing this too, which moved the west wall (everything here is
  // measured from `±halfX`) close enough to the crystal cluster at local
  // (-10.6, -7.4) to put a painting's "Look" stand spot inside it
  // (`check:hotel` found this). The bathroom's east-west room comes from
  // `halfZ` and the door's own position instead — see below.
  halfX: 12,
  // Grown from 9 (issue #281). The south-east nook's own doorway needs
  // distance from table b1-d (local 8.8, 4.6) that a 9 m room did not have:
  // with the run only 3.2 m long the door could not sit far enough south of
  // the table to clear the tap-spacing rule for either the table's own
  // chairs or the bathroom's "Use" zone (`check:tap-spacing`), nor the
  // doorway-clearance check for a chair's footprint (`check:hotel`). The
  // extra 2.3 m — split evenly, so it also opens up welcome floor between
  // the buffet and the north wall — gives the run enough length to push the
  // door within a stride of the south wall, well clear of the table.
  //
  // A further 0.6 m south (PR #281 review, 18 Aug 2026): the bathroom's own
  // NW corner — where `partitions[0]`'s west wall meets `partitions[1]`'s
  // north wall — sat only 0.226 m from table b1-d's own chair (local 8.49,
  // 5.60; a real 0.324 m disc-into-wall overlap, measured against the wall's
  // collision as it was then, whose corner was a capsule cap, not just two
  // flat faces). The whole bathroom sub-room (both
  // partitions, the door, `buildBathroomFixtures`' rect query and every
  // fixture coordinate in `dressBreakfast`) is translated south by the same
  // 0.6 m together, so its own internal layout — door position, fixture
  // spacing, rug sizing — is unchanged; only its distance from the chair
  // moves. Verified against the real collision — see
  // `check-hotel.mts`'s furniture-vs-wall probe.
  halfZ: 11.9,
  wallHeight: 3.0,
  gaps: { west: [-1.6, 1.6] },
  // Seven of them along the north wall, above the buffet — this is the room
  // you eat breakfast in, so it is the room that has to read as *morning*.
  // They replace the one hand-built glowing band that used to be nailed here,
  // and which no other room could have.
  windows: {
    north: { at: [-10, -6.6, -3.2, 0.2, 3.6, 7, 10.4], width: 2.2, sill: 1.5, head: 2.75 },
    west: { at: [-8.1, -3, 2.9, 8.1], width: 1.4, sill: 1.1, head: 2.6 },
  },
  // The bathroom (issue #272/#281) — south-east corner, same shape as the
  // lobby's. The door sits on the west wall, jamb touching the (now further
  // south) south outer wall exactly (a valid, zero-length jamb —
  // `check:hotel` probe 18 skips a jamb end's own wall-touching check, the
  // same pattern the suite's own hall-to-bathroom door already uses), which
  // puts it a full 5.5 m south of table b1-d — comfortably clear of both its
  // footprint and its chairs' "Sit" zones. **The whole room is a further
  // 0.6 m south of that** (`halfZ`'s own comment) — the room's own NW corner,
  // not its west wall's face, is what actually sits closest to b1-d's own
  // chair, and needed the margin the corner (not the face) was short of.
  partitions: [
    { along: 'z', at: 8.6, from: 6.4, to: 11.9, doors: [10.7] },
    { along: 'x', at: 6.4, from: 8.6, to: 12, doors: [] },
  ],
  liftZ: 0,
  liftFloor: 1,
  floorLabel: 'Floor 1',
};

export const CORRIDOR: HotelRoom = {
  space: SPACE_HOTEL_CORRIDOR,
  theme: CORRIDOR_THEME,
  originX: HOTEL_ORIGIN_X,
  originZ: HOTEL_CORRIDOR_Z,
  halfX: 11,
  halfZ: 4,
  wallHeight: 3.0,
  // East: the "yours" door into the suite. West: the lift.
  gaps: { east: [-1.1, 1.1], west: [-1.6, 1.6] },
  // Fifty storeys up, so these are the windows with the view — set between the
  // wall's five stars and below them, with a pet statue silhouetted against
  // each. **No west windows**: that wall is 8 m deep, has the lift gap through
  // the middle of it and a sconce in each remaining 2.4 m span, and a pane
  // squeezed into what is left would read as a mistake rather than a window.
  windows: {
    north: { at: [-7.3, -2.5, 2.5, 7.3], width: 2, sill: 0.9, head: 1.95 },
  },
  liftZ: 0,
  liftFloor: 4,
  floorLabel: 'Floor 50',
};

/**
 * The suite's internal partitions — **declared here, built by
 * `Hotel.partitionSuite`**, the same way windows and the mezzanine are.
 *
 * Jim, 7 August 2026: *"four sub-rooms in the ONE suite space — three rainbow
 * bedrooms + a lounge."* One space, four rooms: the partitions are ordinary
 * walls inside it, so nothing about portals, saves or `spaceAt` changes — it
 * is still `hotel.suite` wherever you stand.
 *
 * A partition is a run along one axis with a **doorway** taken out of it, and
 * the doorway is generous (2.4 m) on purpose: a child does not aim, and a
 * standard 1.1 m door that she has to line herself up with is exactly the
 * fiddliness the lift's auto-boarding exists to delete.
 */
export interface SuitePartition {
  /** `'x'` for a wall running along X (so it separates north from south). */
  readonly along: 'x' | 'z';
  /** Where it sits on the other axis. */
  readonly at: number;
  /** Its extent along `along`. */
  readonly from: number;
  readonly to: number;
  /** Doorway centres along `along`. Each is {@link SUITE_DOOR_WIDTH} wide. */
  readonly doors: readonly number[];
}

/** How wide a doorway inside the suite is. Generous — see {@link SuitePartition}. */
export const SUITE_DOOR_WIDTH = 2.4;

/**
 * Where the three beds stand, one per bedroom, in the suite's local metres.
 *
 * **Here rather than in `Hotel.dressSuite`, because two things need them**:
 * the dressing that builds them, and `check:hotel`, which asserts each one is
 * soft (a bed is a walk surface — a collider round its edge would shove a
 * jumping child off it) and standable. The check used to carry its own copy of
 * these three pairs, and the day the suite was split into four rooms all three
 * went stale at once and it failed with six problems about beds that were
 * simply somewhere else. One list, two readers — CLAUDE.md's opening rule.
 *
 * Each bed's own bedroom is the strip of floor between the partitions either
 * side of it, so moving a bed without moving its partition is a bed in a wall;
 * `check:hotel` measures that too.
 */
// **Every bedroom grew 1.5× across and 1.5× deep on 19 Dec 2026** (see
// `SUITE.halfX`), and each bed's x scaled with its bedroom: -10.7, -0.4 and
// 11.0 became -16.05, -0.6 and 16.5. Its z, -6.35, stands it in the middle
// of its bedroom's clear floor, 3.55 m clear behind its head and 3.45 m in
// front of its foot — nothing behind it to be wedged in. (Not the exact middle,
// -6.425: -6.35 keeps the bed where the old -4.85 was on the router's
// half-metre lattice, so the spot off its foot she stands on to lie down
// stays on a cell of open floor rather than one inside the bed.)
// (The 9 Dec 2026 lesson still holds: a lane behind a bed only a little wider
// than she is reads as isolated cells to the router, and one her width plus
// two skins hangs her. This one is three of her across.)
export const SUITE_BED_SPOTS: readonly (readonly [number, number])[] = [
  [-16.05, -6.35],
  [-0.6, -6.35],
  [16.5, -6.35],
];

/**
 * Which of {@link SUITE_BED_SPOTS} is the **middle** bedroom — the wide one
 * issue #274 doubled the suite's width for, and therefore the only bedroom
 * with floor for more than a couple of pet beds.
 *
 * It is `1` in three places that must agree: {@link petBedSlots}'s default
 * `bedIndex`, and — since 6 Sep 2026 (issue #582) — `Hotel.sendPetsToBed`,
 * which sends a companion with no bed in the room she napped in to its bed
 * **here** instead. A bare `1` written out at each of those is exactly the
 * "two definitions of one thing" CLAUDE.md opens with, and the middle bedroom
 * is a thing a future layout change could genuinely move.
 */
export const MIDDLE_BEDROOM_INDEX = 1;

/**
 * Where the bedside tables stand — beside each bed, same reasoning as above:
 * 1.5 m east of its bed's middle, level with it. Read off the beds rather than
 * typed beside them, so a bed that moves takes its table with it.
 */
export const SUITE_BEDSIDE_X: readonly number[] = SUITE_BED_SPOTS.map(([x]) => x + 1.5);
export const SUITE_BEDSIDE_Z = SUITE_BED_SPOTS[0]?.[1] ?? 0;

/**
 * A human bed's own footprint half-extents — `Hotel.dressSuite`'s
 * `props.place` call and its matching `Plate`, and {@link petBedSlots}'s own
 * keep-out rectangle around it, all read this rather than each carrying its
 * own copy of 0.7/1 (found duplicated three ways in review on #279).
 */
export const SUITE_BED_HALF_X = 0.7;
export const SUITE_BED_HALF_Z = 1;

/**
 * **A bedside table's half-extents** — the box `dressing.ts`'s `bedsideTable`
 * draws, and so the box it is solid as (`HotelProps`' `drawn`). Front on +Z.
 */
export const BEDSIDE_TABLE_HALF_X = 0.28;
export const BEDSIDE_TABLE_HALF_Z = 0.25;

/**
 * **A bedside table's keep-out radius**: the circle round its drawn box, out
 * to the corners — what its doorway check, a guest's keep-out and the suite's
 * pet beds keep clear of. Read off the same half-extents the table is drawn
 * with, never typed beside them: a hand-written 0.36 stood 1.5 cm inside the
 * box's corners, so the doorway check no longer bounded the collider (#870's
 * review). `HotelProps.place` throws if a drawn solid reaches past it.
 */
export const BEDSIDE_TABLE_RADIUS = Math.hypot(BEDSIDE_TABLE_HALF_X, BEDSIDE_TABLE_HALF_Z);

/**
 * The suite's three crystal props, in the suite's local metres: a cluster in
 * the middle and east bedrooms and a planter in the bathroom. `Hotel.dressSuite`
 * stands them here, each at its own `scale` with its own footprint `radius`.
 *
 * **Here, not literals in `dressSuite`, because {@link petBedSlots} keeps every
 * pet bed clear of them**, and `check:hotel` (3c) asks it of every bedroom.
 *
 * **The west cluster stands full size in the middle bedroom's north-west
 * corner, (-10.95, -10.1)**, against the partition it shares with the west
 * bedroom. (It was (-6.95, -6.95) until the suite grew 1.5× on 19 Dec 2026;
 * all three props kept their distances from the walls of their own corner, so
 * every point below about walls still holds.) It is chosen to be *seen*: the default camera looks north-west, so
 * a prop with a partition or a pet bed between it and the camera is a prop
 * nobody sees, and this corner has neither. It is in the frame she arrives to
 * at the suite door, and in every frame of the middle bedroom.
 * - Its `radius` is the drawn plan reach, 0.69 m, so the collider covers
 *   every crystal; the drawn crystals reach 0.70 m west and 0.67 m north.
 * - The collider clears the partition's and the north wall's bands (0.25 m
 *   and 0.3 m from their lines), which is `check:hotel`'s
 *   furniture-against-wall pass.
 * - The nearest pet bed, the middle bedroom's westmost at (-7.55, -9.96), is
 *   a walkway off it ({@link PET_BED_WALKWAY}), and no pet bed slot moves for
 *   it: {@link petBedSlots} never reaches this corner.
 * - It is too close to the corner for her to get behind it, and the floor in
 *   front of it is open down to the hall partition, so it shuts no strip.
 *
 * **Not in the west bedroom, where main stands it.** Every spot there either
 * trapped her or was hidden (these are the pre-19-Dec coordinates):
 * - Full size in the north-west corner, at (-13.4, -7), the pet bed laid
 *   there — 1.69 m across at (-13.14, -6.81) — went 0.33 m from its middle; a
 *   jump off the bedside table onto that bed left her wedged in the crystals
 *   (check:solids on #792, the suite).
 * - At 0.45 scale tucked into that corner it trapped nothing, but the pet bed
 *   stands between it and the camera: two crystal tips showed through the
 *   bed's canopy. At 0.48 its radius reached into the walls; at 0.52 the
 *   crystals went through the pet bed.
 * - (-11.6, -7.1), between that pet bed and the head of the bed, shut the west
 *   end of the strip between the bed's head and the north wall, whose east end
 *   the bedside table already shuts (it leaves 0.44 m and 0.64 m against her
 *   1.24 m): a child put down in the strip walked 1.48 m at most (check:exits,
 *   "off the lattice").
 * - (-8.85, -7), behind the bedside table, as the east bedroom's stands: the
 *   table's top is 0.72 m across under her 1.24 m, and a hop onto it from the
 *   bed held her at its north-east edge against the cluster and the partition,
 *   where every walk ends at the same spot (check:hotel, probe 33).
 * - (-13.8, -2.7), the south-west corner, trapped nothing, but the hall
 *   partition stands between it and the camera: a child saw one crystal tip.
 */
export const SUITE_CRYSTAL_SPOTS = {
  westCluster: { x: -10.95, z: -10.1, scale: 1, radius: 0.69 },
  eastCluster: { x: 21.0, z: -10.15, scale: 1, radius: 0.6 },
  bathroomPlanter: { x: -20.8, z: 6.6, scale: 1, radius: 0.6 },
} as const;

/**
 * A pet bed's whole footprint radius, **as built** — half its own base, at the
 * scale {@link petBedFit} sizes it to.
 *
 * It used to be the literal `0.62`, which happened to match the raw asset's
 * base (1.236 m across) but had no mechanism keeping it there, and no
 * relationship at all to the animal that lies in the bed. See `petBedFit.ts`
 * for what replaced it and why.
 */
export function petBedFootprintRadius(): number {
  return petBedFit().footprintRadius;
}

/**
 * Centre-to-centre spacing {@link petBedSlots} tiles pet beds at — measured,
 * not chosen: wide enough that two neighbouring beds clear each other at their
 * widest part *and* that the companions asleep in them clear each other, with
 * a companion's own walking width of floor left between (`petBedFit.ts`).
 *
 * It used to be a flat 1.3 m, derived from the bed's own footprint and never
 * from the 1.53 m animal lying in it, so two companions in neighbouring rows
 * overlapped by ~0.19 m at ear and tail — Jim, 23–24 Aug 2026.
 *
 * `Hotel.petBedtimeRunUp` takes half of it: the spot a companion stands on to
 * trot into its own bed has to be clear of that bed *and* of the next row's,
 * and halfway between the two rows is the only place that is. A hand-picked
 * distance there would be a second number to keep in step with this one.
 */
export function petBedPitch(): number {
  return petBedFit().pitch;
}

/**
 * How far short of the hall doorway's own line (the bedroom's `maxZ` from
 * {@link clearFloorAround}) the last pet-bed row must stay — a flat safety
 * margin well past `PLAYER_RADIUS`'s real clearance, chosen so this function
 * never has to import `place.ts`'s doorway math (and risk the circular
 * import that would make) just to reason about one specific door.
 * `HotelProps.place`'s own doorway check (issue #273) is still the real,
 * load-bearing proof that every placed bed clears it — this is what keeps
 * {@link petBedSlots} from wasting rows it would only have to throw away.
 */
const PET_BED_DOORWAY_MARGIN = 0.6;

/**
 * **The floor she walks between two pet beds, and between a pet bed and the bed
 * she sleeps in** — three of her radius, the walkway the lounge's old sofa
 * kept along its north side (gone 21 Dec 2026) and for the same reason: a gap
 * one body wide is a coin toss for the router's half-metre lattice, and one a
 * little over her width hangs her.
 *
 * Jim, 19 Dec 2026: *"can get stuck in the hotel bedroom behind the beds."*
 * The pet beds stood 0.9 m off the human bed and 0.6 m off each other, gaps
 * her 1.24 m cannot pass, so the floor behind the bed's head was walled in by
 * the north wall, the bed and a pet bed at each end: a hop off a bed put her
 * in it and no walk got her out. Making the room bigger alone would not have
 * opened it — the slots were tiled off the furniture, not off the walls, and
 * would have packed round the bed as tightly in a bigger room. Every gap
 * {@link petBedSlots} leaves is now either this wide or too narrow to enter.
 */
export const PET_BED_WALKWAY = 3 * PLAYER_RADIUS;

/** How far off a wall a pet bed's drawing stands when it stands against one. */
const PET_BED_WALL_GAP = 0.1;

/**
 * Centre-to-centre spacing of pet-bed rows (`'z'`) or columns (`'x'`): never
 * closer than the companions asleep in them need ({@link petBedPitch}), and
 * never so close that the floor between two beds, as drawn (`planBox`, toy
 * and all), is narrower than {@link PET_BED_WALKWAY}.
 */
function petBedStep(axis: 'x' | 'z'): number {
  const box = petBedFit().planBox;
  const span = axis === 'x' ? box.maxX - box.minX : box.maxZ - box.minZ;
  return Math.max(petBedPitch(), span + PET_BED_WALKWAY);
}

/**
 * The span of x around a bedroom's own human bed and bedside table (both
 * {@link SUITE_BED_SPOTS}`[bedIndex]` and {@link SUITE_BEDSIDE_X}`[bedIndex]`)
 * that a pet bed's centre must stay out of: the furniture, widened by a
 * {@link PET_BED_WALKWAY} and by how far the drawn pet bed reaches on the side
 * it turns to it (`PetBedFit.planBox`), so the whole bed stands a walkway
 * clear of it, not just its centre.
 *
 * Takes `bedIndex` rather than always reading bedroom 2 (issue #279's
 * original shape) because issue #274/#275's follow-up bug (Jim, 18 Aug 2026:
 * *"the pet didn't get into any bed when I went to sleep"*) traced to every
 * pet bed living in bedroom 2 alone: a nap taken from bedroom 1 or 3 — the
 * first bedroom door a child actually reaches from the corridor, per
 * `Hotel.enterSuite`'s own doc comment — is a solid partition and the fixed
 * camera's whole field of view away from where any pet lies down, so it
 * looked exactly like nothing had happened. See {@link petBedSlots}.
 */
function humanFurnitureKeepOutX(bedIndex: number): { readonly minX: number; readonly maxX: number } {
  const [bedX] = SUITE_BED_SPOTS[bedIndex] ?? [0, 0];
  const bedsideX = SUITE_BEDSIDE_X[bedIndex] ?? 0;
  // A pet bed west of the furniture turns its +X side (its toy) to it, one
  // east of it its -X side: each kept a walkway off as drawn.
  const box = petBedFit().planBox;
  return {
    minX: Math.min(bedX - SUITE_BED_HALF_X, bedsideX - BEDSIDE_TABLE_RADIUS) - PET_BED_WALKWAY - box.maxX,
    maxX: Math.max(bedX + SUITE_BED_HALF_X, bedsideX + BEDSIDE_TABLE_RADIUS) + PET_BED_WALKWAY - box.minX,
  };
}

/**
 * One row's pet-bed columns on one side of the human furniture, nearest
 * first: from `start` (a {@link humanFurnitureKeepOutX} edge) out toward
 * `wall` (the bedroom's clear floor edge on that side) every
 * {@link petBedStep}, while a bed still fits. **The outermost is pushed flat
 * against the wall when the floor it would leave there is narrower than a
 * {@link PET_BED_WALKWAY}** — a strip she can only just get into is the one
 * shape of floor this layout exists not to make, and against the wall there
 * is no strip at all.
 */
function petBedColumns(start: number, wall: number, direction: -1 | 1): number[] {
  // How far the drawn bed reaches toward this wall: its toy, on +X, is 0.2 m
  // further out than its bolster on -X (`PetBedFit.planBox`).
  const box = petBedFit().planBox;
  const reach = direction > 0 ? box.maxX : -box.minX;
  const step = petBedStep('x');
  const xs: number[] = [];
  for (let x = start; direction * (wall - x) >= reach + PET_BED_WALL_GAP; x += direction * step) xs.push(x);
  const last = xs.length - 1;
  const outer = xs[last];
  if (outer !== undefined) {
    const gap = direction * (wall - outer) - reach;
    if (gap < PET_BED_WALKWAY) xs[last] = wall - direction * (reach + PET_BED_WALL_GAP);
  }
  return xs;
}

/**
 * Every pet-bed row's z in `bedIndex`'s own bedroom, tiled from the
 * bedroom's own north wall down to {@link PET_BED_DOORWAY_MARGIN} short of
 * the hall doorway — derived from {@link clearFloorAround} rather than the
 * wall positions themselves (any point in the bedroom's own column gives the
 * same answer, since nothing inside it subdivides the room further), so a
 * future move of any wall re-fits every row automatically. The representative
 * x is the bedroom's own bed — always inside its own bedroom's column by
 * construction, whichever of the three bedrooms `bedIndex` names.
 */
function petBedRowsZ(bedIndex: number): number[] {
  const [bedX, bedZ] = SUITE_BED_SPOTS[bedIndex] ?? [0, 0];
  const rect = clearFloorAround(SUITE, bedX, bedZ);
  const southLimit = rect.maxZ - PET_BED_DOORWAY_MARGIN;
  const box = petBedFit().planBox;
  const rows: number[] = [];
  for (
    let z = rect.minZ - box.minZ + PET_BED_WALL_GAP;
    z + box.maxZ <= southLimit;
    z += petBedStep('z')
  ) {
    rows.push(z);
  }
  return rows;
}

/**
 * Does a pet bed centred at `(x, z)` clear every zone in `doors`? The same
 * clamped-point-to-rectangle test `place.ts`'s `isClearOfDoorways` uses for
 * every other prop, reimplemented here (four lines of pure geometry) rather
 * than imported — `place.ts` already imports {@link doorwayClearanceZones}
 * *from* this file, so importing back would be circular.
 *
 * {@link PET_BED_DOORWAY_MARGIN} only ever bounded the row's own *z*, one
 * doorway at a flat distance; it stayed blind to a row's *columns*, which
 * can sit close enough to a doorway's own width to graze its zone on the
 * diagonal even while comfortably clear on z alone (found on #279's rebase
 * over #278's widened `DOORWAY_THROUGH_DEPTH`: the innermost west column of
 * the bedroom's last row, 0.57 m off the door's own edge in x and 0.19 m in
 * z, at 0.601 m from the zone's corner — inside the bed's own 0.62 m
 * radius). Checking every candidate against the real zones this room's own
 * doorways produce is what actually proves the whole footprint clears them,
 * not just the row that carries it.
 */
function clearsDoorways(x: number, z: number, doors: readonly DoorwayZone[]): boolean {
  const radius = petBedFootprintRadius();
  return doors.every((door) => {
    const nearestX = Math.max(door.minX, Math.min(x, door.maxX));
    const nearestZ = Math.max(door.minZ, Math.min(z, door.maxZ));
    return Math.hypot(x - nearestX, z - nearestZ) >= radius;
  });
}

/**
 * Does a pet bed centred at `(x, z)` stand clear of every one of
 * {@link SUITE_CRYSTAL_SPOTS}? Footprint to footprint: the bed's own radius
 * and the crystal prop's.
 */
function clearsCrystals(x: number, z: number): boolean {
  const bed = petBedFootprintRadius();
  return Object.values(SUITE_CRYSTAL_SPOTS).every((crystal) => Math.hypot(x - crystal.x, z - crystal.z) >= bed + crystal.radius);
}

/**
 * Enough non-overlapping pet-bed slots for `count` pets, in one bedroom's own
 * local metres — one per pet the player owns, see `Hotel.dressPetBeds`
 * (issue #275). **Here, not a hand-typed list in `Hotel.ts`, for the same
 * reason {@link SUITE_BED_SPOTS} is a list and not a literal in
 * `Hotel.dressSuite`**: `check:hotel` needs this function too, to prove it
 * never overlaps, and `store.ts` puts **no ceiling at all** on how many pets
 * a child can own — a fixed, hand-typed slot list silently started placing
 * every pet past its own length at the exact same coordinates as the last
 * slot (issue #275's original review bug: identical overlapping bed and pet
 * meshes, not graceful degradation).
 *
 * `bedIndex` picks which of {@link SUITE_BED_SPOTS}' three bedrooms the row
 * tiles across — **default 1, the middle bedroom**, exactly the original
 * (and still primary) behaviour: that room alone was doubled by issue #274
 * for this. `Hotel.dressPetBeds` passes 0 or 2 for the two side bedrooms —
 * see the doc comment on {@link humanFurnitureKeepOutX} for why a second
 * bedroom's worth of calls exists at all now.
 *
 * **Capacity is whatever the rooms and {@link petBedPitch} work out to, and
 * no number here restates it** — ask `petBedSlots(large, bedIndex).length`.
 * (At the geometry of 24 Aug 2026 that was 10 in the middle bedroom and 2 in
 * each side one; it was 27 and 3 while a pet bed was still 1.24 m across and
 * too small for the animal in it. By 16 Dec 2026 the middle bedroom held 8,
 * and 6 once her walk-in wardrobe took its east column — {@link SUITE_WARDROBE}.) `check:hotel` derives the same way rather
 * than carrying a copy, because a copied capacity is a check that goes red
 * for a bed that got bigger rather than for a generator that broke.
 *
 * Tiles every row {@link petBedRowsZ} finds for that bedroom — north of its
 * own human bed and bedside table, south of them down to short of the hall
 * doorway — outward from that furniture, west then east, across the
 * bedroom's own **real** clear floor at each row ({@link clearFloorAround},
 * never a hand-typed wall position), then drops any candidate
 * {@link clearsDoorways}, {@link clearsCrystals} or {@link clearsWardrobe} rejects. A `count` past a bedroom's own capacity is
 * capped rather than reusing a slot: nothing drawn is safer than something
 * drawn twice in the same spot, and a companion with no bed in the room she
 * chose simply stays standing in the line for the nap, which is what it does
 * everywhere else in the park.
 */
export function petBedSlots(
  count: number,
  bedIndex = MIDDLE_BEDROOM_INDEX,
): readonly { readonly x: number; readonly z: number }[] {
  const keepOut = humanFurnitureKeepOutX(bedIndex);
  const bedX = (SUITE_BED_SPOTS[bedIndex] ?? [0, 0])[0];
  const doors = doorwayClearanceZones(SUITE, PLAYER_RADIUS);
  const slots: { readonly x: number; readonly z: number }[] = [];
  for (const z of petBedRowsZ(bedIndex)) {
    const rect = clearFloorAround(SUITE, bedX, z);
    // Her wardrobe only where it stands: in the corner of the middle bedroom
    // its keep-clear reaches within a walkway of the east bedroom's beds, but
    // with the partition between them (20 Dec 2026, it took all of them).
    const wardrobeHere = SUITE_WARDROBE.x >= rect.minX && SUITE_WARDROBE.x <= rect.maxX;
    const clear = (x: number): boolean =>
      clearsDoorways(x, z, doors) &&
      clearsCrystals(x, z) &&
      (!wardrobeHere || clearsWardrobe(x, z)) &&
      clearsPetWardrobe(x, z);
    const west = petBedColumns(keepOut.minX, rect.minX, -1).filter(clear);
    const east = petBedColumns(keepOut.maxX, rect.maxX, 1).filter(clear);
    // Closest to the human furniture first, alternating west and east.
    const columns = Math.max(west.length, east.length);
    for (let i = 0; i < columns && slots.length < count; i += 1) {
      if (west[i] !== undefined) slots.push({ x: west[i]!, z });
      if (east[i] !== undefined && slots.length < count) slots.push({ x: east[i]!, z });
    }
    if (slots.length >= count) break;
  }
  return slots.slice(0, count);
}

/**
 * How tall the suite's internal partitions are.
 *
 * **Lower than the room's own walls, and that is a camera decision.** At the
 * fixed 38° pitch a wall hides 1.28·H metres of floor behind it, and an
 * internal wall is always between the camera and *something*: at the outer
 * walls' 3.0 m each partition would black out 3.8 m of the room behind it,
 * which in a 6.4 m deep bedroom is most of the bedroom. At 2.2 m it hides
 * 2.8 m, which clears the bed. Partitions in a child's suite reading as
 * room dividers rather than as full walls is also simply truer to what this
 * is — a big room divided up, not a corridor of cells.
 */
export const SUITE_PARTITION_HEIGHT = 2.2;

/** **How tall the suite's outer walls stand** — `SUITE.wallHeight`, and the most anything in it may. */
export const SUITE_WALL_HEIGHT = 3.0;

/**
 * **Her walk-in wardrobe** — Jim, 16 December 2026: *"I want the 'look' menu
 * item removing from the menu, and instead should be a walk-in-wardrobe in the
 * player's room where they can change their clothes."* Walking into it stands
 * her inside it facing out ({@link SUITE_WARDROBE_DRESSING_SPOT}), the camera
 * sweeps in to her and the creator's clothes buttons come up along the bottom
 * (`Game.openWardrobe`, `ui/DressUpScene.ts`); "All done!" leaves her there, to
 * walk out.
 *
 * **Her room is the suite's middle bedroom** — the one "Next day" wakes her in
 * (`HotelInterior.wakeTomorrowBehindTheIris`, {@link MIDDLE_BEDROOM_INDEX}).
 * The wardrobe stands at the east end of its north wall, its back to the wall
 * and **open to the south**: the camera looks north-west, so a south-facing
 * opening is one it looks straight into, and the doors swung open either side
 * of it are the first thing she sees of it.
 *
 * **A little room, cut away like every room here** — walls the suite's own
 * partition height ({@link SUITE_PARTITION_HEIGHT}) and no roof, so the camera
 * looks down into it at the rail of rainbow clothes. Built first as a closed
 * cabinet 2.8 m tall, it read from the game's camera as a cream box: the roof
 * hid the clothes, and nothing said "wardrobe". It stands well west of the
 * partition to its east, because that partition (2.2 m, 1.6 m off, before the
 * room grew) hid the whole of its mouth and her feet in front of it; since
 * the suite grew 1.5× (19 Dec 2026) it is 4.2 m off.
 *
 * **Twice the size it was built at** — Jim, 20 December 2026: *"The
 * wardrobe should be twice its current size in the hotel room."* Doubled
 * across and deep ({@link SUITE_WARDROBE}`.scale`), its back still against
 * the north wall; and as tall as the room allows,
 * not twice: 4.4 m would stand 1.4 m over the suite's 3.0 m walls, a pillar
 * out of a room with no ceiling (`check:hotel`, "No prop is a pillar").
 *
 * **In the corner, and easy to walk into** — Jim, 20 December 2026: *"Also
 * make the wardrobe in the corner and more sensitive to walking into it so
 * that it is easier to trigger."* Its back on the north wall and its east side
 * on the partition to the east bedroom ({@link SUITE_MIDDLE_EAST_PARTITION_X}),
 * doors open into the room; and the walk-in band starts outside its doors'
 * tips ({@link suiteWardrobeBand}), so walking into the doorway opens it.
 *
 * **What it cost: both east columns of pet beds.** {@link petBedSlots} keeps
 * every bed a walkway ({@link PET_BED_WALKWAY}) clear of
 * {@link wardrobeKeepClear}; the room holds four.
 *
 * Every number about it is here and everything else asks — the model
 * (`dressing.ts`'s `walkInWardrobe`), its solids and keep-out
 * (`HotelInterior.dressSuite`), the walk-in band ({@link suiteWardrobeBand}),
 * where she is stood after ({@link SUITE_WARDROBE_STAND}), the pet beds and
 * `check:hotel`'s probe 35. All in the suite's local metres.
 */
/** Its outside width across ({@link SUITE_WARDROBE}`.width`). */
const WARDROBE_WIDTH = 4.4;
/**
 * How far its east side stands off the partition's face
 * ({@link SUITE_WARDROBE}`.wallGap`): a stand-off over `check:coplanar`'s
 * 1 cm for its side and its open east door, ink included.
 */
const WARDROBE_WALL_GAP = 0.05;

export const SUITE_WARDROBE = {
  /**
   * **How much bigger than its first design it stands** (Jim, 20 Dec 2026).
   * Every size below is the one it stands at; the model (`dressing.ts`'s
   * `walkInWardrobe`) draws the first design and is scaled by this, so its
   * clothes, mirror and knobs grow with it. Only its height is not twice
   * the first design's — see {@link height}.
   */
  scale: 2,
  /**
   * The middle of it, across: its east side `wallGap` off the east
   * partition's face, so it stands in the north-east corner.
   */
  x: SUITE_MIDDLE_EAST_PARTITION_X - SUITE_PARTITION_HALF - WARDROBE_WALL_GAP - WARDROBE_WIDTH / 2,
  /**
   * Its back panel's outside face. In front of the rainbow stripes on the
   * north wall (`SUITE.halfZ` 11.15), which stand 0.4 m off its line, 0.12 m
   * deep (`dressSuite`).
   */
  backZ: -10.65,
  /**
   * Outside width across, and depth from the back to the front of its sides.
   * Inside, 4.0 m across: her 1.24 m and the router's half-metre lattice with
   * plenty to spare, so a tap inside it walks her in.
   */
  width: WARDROBE_WIDTH,
  depth: 4.0,
  /** How far its east side stands off the partition's face. */
  wallGap: WARDROBE_WALL_GAP,
  /**
   * How tall its walls are: up to the room's own and a hand short of them —
   * never over (`check:hotel`'s "No prop is a pillar"; twice its first design
   * would have been 4.4 m in a 3.0 m room).
   */
  height: SUITE_WALL_HEIGHT - 0.1,
  /** Every panel's thickness: back and sides. */
  panel: 0.2,
  /** The doors' thickness. They stand open square to the front, one each side. */
  door: 0.16,
  /** How deep the clothes hanging along the back are, from the back panel's inside face. */
  rail: 0.9,
} as const;

/** The wardrobe's front: the line its sides end on and its doors hinge from. */
export const SUITE_WARDROBE_FRONT_Z = SUITE_WARDROBE.backZ + SUITE_WARDROBE.depth;

/** How far into the room its open doors reach past {@link SUITE_WARDROBE_FRONT_Z}: each is half the opening wide. */
export const SUITE_WARDROBE_DOOR_REACH = (SUITE_WARDROBE.width - 2 * SUITE_WARDROBE.panel) / 2;

/**
 * **The floor it stands on, doors included** — its keep-out for the guests and
 * the doorway check (`HotelProps.place`), as the box round it. Its inside is in
 * here too, which is why `check:hotel`'s whole-room flood (probe 31) cannot see
 * whether she can get in, and probe 35 asks that itself.
 */
export function wardrobeFootprint(): ClearRect {
  const w = SUITE_WARDROBE;
  return {
    minX: w.x - w.width / 2,
    maxX: w.x + w.width / 2,
    minZ: w.backZ,
    maxZ: SUITE_WARDROBE_FRONT_Z + SUITE_WARDROBE_DOOR_REACH,
  };
}

/**
 * **How far out past its doors' tips the walk-in band reaches**: her radius,
 * so it opens as her front reaches the doorway rather than once she is deep
 * between the doors ({@link suiteWardrobeBand}).
 */
export const SUITE_WARDROBE_APRON = PLAYER_RADIUS;

/**
 * **In front of its open doors**, `facing` the room (`facing` 0 looks along +Z,
 * `Player.facing`): outside the walk-in band by her radius and a little. The
 * deep link `/hotel-wardrobe` stands her here turned the other way, facing it,
 * a step from the band. (It was where "All done!" left her, before her
 * wardrobe became a camera scene that leaves her where she was dressed —
 * {@link SUITE_WARDROBE_DRESSING_SPOT}.)
 */
export const SUITE_WARDROBE_STAND = {
  x: SUITE_WARDROBE.x,
  z: SUITE_WARDROBE_FRONT_Z + SUITE_WARDROBE_DOOR_REACH + SUITE_WARDROBE_APRON + PLAYER_RADIUS + 0.2,
  facing: 0,
} as const;

/**
 * **Where she is dressed: inside it, facing out** — Jim, 21 Dec 2026: *"the
 * camera should sweep into the player standing in their wardrobe looking out
 * to the camera"* (`ui/DressUpScene.ts`). In the middle of it across, clear of
 * the clothes on the rail at its back by her radius and a little, so they hang
 * behind her in the picture; as far back as that allows, so the camera has
 * the whole room in front of her to stand in. Inside the walk-in band, so
 * stood here when she is done she does not walk straight back in — she has to
 * walk out first.
 */
export const SUITE_WARDROBE_DRESSING_SPOT = {
  x: SUITE_WARDROBE.x,
  z: SUITE_WARDROBE.backZ + SUITE_WARDROBE.panel + SUITE_WARDROBE.rail + PLAYER_RADIUS + 0.4,
  facing: 0,
} as const;

/**
 * **How far out in front of {@link SUITE_WARDROBE_DRESSING_SPOT} the camera may
 * stand** while she is dressed: to half a metre short of the bedroom's front
 * wall ({@link SUITE_HALL_HALF_Z}). Framing all of her on a phone held upright
 * wants further than that; the camera opens its lens instead
 * (`PreviewWindow.maxReach`).
 */
export const SUITE_WARDROBE_DRESSING_REACH = -SUITE_HALL_HALF_Z - SUITE_PARTITION_HALF - 0.5 - SUITE_WARDROBE_DRESSING_SPOT.z;

/**
 * **What the pet beds keep clear of**: its footprint, and the floor in front of
 * it that she walks up to it on — across its whole width, from its doors' ends
 * to her own width and a half-metre lane past them, and past where
 * `/hotel-wardrobe` stands her ({@link SUITE_WARDROBE_STAND}), so the way in is never a squeeze
 * between a pet bed and a door.
 */
export function wardrobeKeepClear(): ClearRect {
  const foot = wardrobeFootprint();
  const lane = Math.max(foot.maxZ + 2 * PLAYER_RADIUS + 0.5, SUITE_WARDROBE_STAND.z + PLAYER_RADIUS);
  return { ...foot, maxZ: lane };
}

/**
 * **The walk-in band**: the inside of the wardrobe and the doorway its open
 * doors make, wall to wall, from its back panel out to a little past the
 * doors' tips ({@link SUITE_WARDROBE_APRON}). Walking into it —
 * `bandWalkedThrough` along the line she walked, from outside it — is what
 * opens the clothes. World metres, like every portal band.
 *
 * **Out to the doors' tips and past them** (Jim, 20 Dec 2026: *"more
 * sensitive to walking into it so that it is easier to trigger"*). It used to
 * start 0.3 m inside the front, so at twice the size she had to walk 2.3 m in
 * between the doors before anything happened.
 *
 * All the way to the back, not to the clothes' front: at twice its size the
 * rail hangs 0.9 m deep, and her middle reaches 0.28 m past the clothes'
 * front before the back panel stops her (her 0.62 m radius off its inside
 * face). A band ending at the clothes let her stand behind it, so walking
 * back out crossed it from outside and opened the clothes again
 * (`check:hotel` probe 35, on #989).
 */
export function suiteWardrobeBand(): PortalBand {
  const w = SUITE_WARDROBE;
  const back = w.backZ + w.panel;
  const mouth = SUITE_WARDROBE_FRONT_Z + SUITE_WARDROBE_DOOR_REACH + SUITE_WARDROBE_APRON;
  return {
    what: 'her walk-in wardrobe',
    centreX: SUITE.originX + w.x,
    centreZ: SUITE.originZ + (back + mouth) / 2,
    halfAlong: (mouth - back) / 2,
    halfAcross: w.width / 2 - w.panel,
    yaw: 0,
    y: 0,
  };
}

/**
 * Does a pet bed centred at `(x, z)` stand a walkway ({@link PET_BED_WALKWAY})
 * clear of {@link wardrobeKeepClear}, measured from the bed as drawn
 * (`planBox`)? Not merely clear of it: at twice its size (20 Dec 2026) the
 * wardrobe's east side came 0.96 m off the next column of beds, a gap under
 * her width, which walled in the floor between that column's two rows.
 */
function clearsWardrobe(x: number, z: number): boolean {
  const box = petBedFit().planBox;
  const rect = wardrobeKeepClear();
  return (
    x + box.maxX + PET_BED_WALKWAY <= rect.minX ||
    x + box.minX - PET_BED_WALKWAY >= rect.maxX ||
    z + box.maxZ + PET_BED_WALKWAY <= rect.minZ ||
    z + box.minZ - PET_BED_WALKWAY >= rect.maxZ
  );
}

/**
 * **The pets' wardrobe** — Jim, 20 Dec 2026: *"have a smaller [wardrobe] for
 * the pets. The pets choose their own clothes themselves."* A pet-sized
 * cabinet of little jackets, dresses, hats and shoes that her pets walk up to
 * by themselves, now and then, and come away from dressed (`petWardrobe.ts`).
 *
 * **Behind her bed's head, against the north wall** of her (middle) bedroom,
 * on the same wall line as her own wardrobe ({@link SUITE_WARDROBE}`.backZ`)
 * and, like it, **open to the south**: the camera looks north-west, so it sees
 * a south face square on. Not the room's east end, where her wardrobe's own
 * doc found the east partition hides everything within a metre and a half of
 * it from the camera. Her bed keeps 3.55 m clear behind its head; this takes
 * its doors' reach out of that and leaves 2 m, more than a walkway.
 *
 * **Built only behind `/hotel-pet-wardrobe`** (`petClothesLive`) until the
 * Artist's clothes land. The pet beds keep clear of it whether it is built or
 * not ({@link petWardrobeKeepClear}), so switching it on moves nothing.
 *
 * Suite-local metres, like everything here.
 */
export const SUITE_PET_WARDROBE = {
  /**
   * The middle of it, across. East of the west pet beds' walkway (which ends
   * at x −1.30) and west of her bedside table (from 0.62), so neither the beds
   * nor the table are crowded by it.
   */
  x: -0.3,
  /** Its back panel's outside face: the wall line her own wardrobe stands on. */
  backZ: SUITE_WARDROBE.backZ,
  /** Across and front to back: a pet's own size, not hers. */
  width: 1.4,
  depth: 0.55,
  /** Taller than a pet (1.46 m) by a hat shelf, and a good deal shorter than her. */
  height: 1.8,
  panel: 0.06,
  door: 0.05,
} as const;

/** The pets' wardrobe's front: the line its sides end on and its doors hinge from. */
export const SUITE_PET_WARDROBE_FRONT_Z = SUITE_PET_WARDROBE.backZ + SUITE_PET_WARDROBE.depth;

/** How far its open doors reach into the room past the front: each half the opening. */
export const SUITE_PET_WARDROBE_DOOR_REACH = (SUITE_PET_WARDROBE.width - 2 * SUITE_PET_WARDROBE.panel) / 2;

/** **The floor it stands on, doors included** — its collider box and keep-out. */
export function petWardrobeFootprint(): ClearRect {
  const w = SUITE_PET_WARDROBE;
  return {
    minX: w.x - w.width / 2,
    maxX: w.x + w.width / 2,
    minZ: w.backZ,
    maxZ: SUITE_PET_WARDROBE_FRONT_Z + SUITE_PET_WARDROBE_DOOR_REACH,
  };
}

/**
 * **Where a pet stands to choose**: in front of the open doors, facing in
 * (`facing` π looks along −Z, at the wall). Outside the doors' ends rather
 * than between them, because the widest pet (the puff, 1.23 m across at full
 * size) would only just fit between them.
 */
export const SUITE_PET_WARDROBE_STAND = {
  x: SUITE_PET_WARDROBE.x,
  z: SUITE_PET_WARDROBE_FRONT_Z + SUITE_PET_WARDROBE_DOOR_REACH + 0.6,
  facing: Math.PI,
} as const;

/**
 * **What the pet beds keep clear of**: its footprint, and the floor in front
 * of it a pet stands on to choose, out to a walkway past that.
 */
export function petWardrobeKeepClear(): ClearRect {
  const foot = petWardrobeFootprint();
  return { ...foot, maxZ: SUITE_PET_WARDROBE_STAND.z + PET_BED_WALKWAY / 2 };
}

/** Does a pet bed centred at `(x, z)` stand clear of {@link petWardrobeKeepClear}? Footprint to rectangle. */
function clearsPetWardrobe(x: number, z: number): boolean {
  const radius = petBedFootprintRadius();
  const rect = petWardrobeKeepClear();
  const nearestX = Math.max(rect.minX, Math.min(x, rect.maxX));
  const nearestZ = Math.max(rect.minZ, Math.min(z, rect.maxZ));
  return Math.hypot(x - nearestX, z - nearestZ) >= radius;
}

export const SUITE: HotelRoom = {
  space: SPACE_HOTEL_SUITE,
  theme: SUITE_THEME,
  originX: HOTEL_ORIGIN_X,
  originZ: HOTEL_SUITE_Z,
  // Grown from 8 × 6 to hold four rooms, then widened again (issue #274,
  // 17 Aug 2026: *"the hotel bedroom should be roughly double its current
  // size"*) so the middle bedroom — the one with the pet's own furniture,
  // see {@link SUITE.partitions} — could hold a small bed for each pet the
  // player owns rather than one shared four-poster (issue #275).
  //
  // **Width only, and by exactly the middle bedroom's own old width.** The
  // west and east bedrooms keep their existing footprint and furniture,
  // simply translated outward by 3.8 m each; every extra metre of the 7.6 m
  // `halfX` grew by goes to the middle bedroom alone, taking it from 7.6 to
  // 15.2 m wide — literally double, area included, since its 6.3 m depth is
  // untouched. Depth was deliberately left alone: the room is one rectangle,
  // so growing `halfZ` too would have grown the hall, lounge and bathroom's
  // *depth* by the same amount for free, which is a much bigger change than
  // "the bedroom" asked for. The far corner is now 17 m from the origin,
  // still comfortably inside `HOTEL_PLAY_RADIUS`'s 24 m.
  //
  // **`halfX` alone still could not be made free of side effects — the room
  // is one rectangle, so both outer walls move for every row, not just the
  // bedrooms'.** The bathroom keeps its own old footprint anyway, because
  // its own dividing wall is deliberately re-anchored to the bedroom1/2
  // divider it grids with (see `partitions` below) and moves the same 3.8 m
  // with it. The **lounge did not get an equivalent anchor and genuinely
  // grew** — both its walls (the bathroom wall on the west, `SUITE`'s own
  // outer wall on the east) moved away from it — which review on #279 found
  // `Hotel.dressLounge` had not been redressed for: its furniture was still
  // at the old fixed coordinates, sitting in the middle of several new bare
  // metres of floor on both sides. `dressLounge` now redresses that
  // properly (its own comments explain how) rather than this file adding a
  // second wall purely to keep the lounge the size it used to be.
  //
  // **Then 1.5× across and 1.5× deep, every room in it** — Jim, 19 Dec 2026:
  // *"can get stuck in the hotel bedroom behind the beds, for which the best
  // solution is probably to make this space 50% bigger in x and y to make it
  // less crowded."* `halfX` 14.8 → 22.2 and the bedroom dividers' x with it
  // (−8.0 → −12.0, 7.2 → 10.8), so each bedroom is 1.5× its old width.
  // `halfZ` 8 → 11.15 adds 3.15 m to each half while the hall stays z ±1.7,
  // so each bedroom is 1.5× its old 6.3 m depth (9.45 m). The furniture keeps
  // its size and is laid out in the bigger floor; the far corner is 24.8 m
  // from the origin, inside `HOTEL_PLAY_RADIUS`'s 30.
  //
  // **The bathroom keeps its old 6.8 × 6.3 m**, walled off in the south-west
  // corner where it always was, and the lounge takes the rest of the south
  // half, an alcove behind the bathroom included. Not grown with the rest
  // because a bathroom is roofed: the privacy lid (`buildPrivacyRoof`) is
  // 2.42 m up, under her 2.12 m plus the step the put-down rule drops her body
  // from (`BUILDING_STEP_UP`, 0.62 m), so nowhere under it is a spot the rule
  // can stand her, and in a 10 × 9.5 m bathroom the middle was further than
  // the rule's 4 m reach (`SEARCH_REACH`) from anywhere that is
  // (`check:exits`, "off the lattice": five exits round the pan, a trap).
  halfX: 22.2,
  halfZ: 11.15,
  wallHeight: SUITE_WALL_HEIGHT,
  // West: back out to the corridor.
  gaps: { west: [-1.1, 1.1] },
  // Three bedrooms across the north half, the lounge and the bathroom across
  // the south, and a hall between them that the corridor door opens straight
  // into. The hall is z ±1.7 and the door gap only z ±1.1, so the partitions
  // meeting the west wall leave the doorway untouched.
  //
  // **Every run reaches a wall or a doorway jamb — nothing ends in open
  // air.** The two long runs used to stop at −9.4, 1.6 m short of the west
  // wall, on the theory that this kept the hall clear; what it actually built
  // was a free-standing wall end past which you could see (and walk) around
  // every "room" — Jim, looking at the bedroom: *"The dividing walls don't go
  // to the edge of the space."* `check:hotel` probe 18 now measures every
  // partition end in the hotel against the built walls.
  partitions: [
    // Each bedroom door scaled with its bedroom (±10.4 → ±15.6). The lounge's
    // stays at 4.4: the table and rug are laid out from it (`dressLounge`).
    { along: 'x', at: -SUITE_HALL_HALF_Z, from: -22.2, to: 22.2, doors: [-15.6, 0, 15.6] },
    { along: 'x', at: SUITE_HALL_HALF_Z, from: -22.2, to: 22.2, doors: [4.4] },
    // Bedroom1/bedroom2 boundary — was x = −4.2, moved 3.8 m west so bedroom2
    // (east of here) gains that much extra width; −12.0 since the 1.5× growth.
    { along: 'z', at: -12.0, from: -11.15, to: -1.7, doors: [] },
    // Bedroom2/bedroom3 boundary — was x = 3.4, moved 3.8 m east for the
    // same reason, from the other side; 10.8 since the 1.5× growth.
    { along: 'z', at: SUITE_MIDDLE_EAST_PARTITION_X, from: -11.15, to: -1.7, doors: [] },
    // The bathroom's own wall — it moved with the bedroom1/2 divider
    // (−4.2 → −8.0) for #274, which is what kept the bathroom itself exactly
    // the size it always was; since the 1.5× growth it stands 6.8 m off the
    // west wall instead (−15.4), for the same reason (see `halfX`). **Its
    // doorway opens off the lounge, not the hall** — an en-suite off the
    // living room — because a hall-side door boxed the pan into corners the
    // fixed camera cannot see (a 2.2 m partition hides 2.8 m of floor behind
    // it) or into the door band's own finger of tap clearance; watched in
    // the browser, not guessed. The door's north jamb lands exactly on the
    // hall wall's line, so the run's built span is one clean piece from jamb
    // to the bathroom's own south wall.
    { along: 'z', at: -15.4, from: 1.7, to: 8.0, doors: [2.9] },
    // The bathroom's south wall, 6.3 m off the hall wall as the suite's own
    // south wall was before the growth; the lounge's alcove is beyond it.
    { along: 'x', at: 8.0, from: -22.2, to: -15.4, doors: [] },
  ],
  // **One per room.** The suite is four rooms now, and a bedroom with no
  // window is the thing Jim objected to in the first place (*"a room without
  // windows is not inviting"*) — so the north wall gets one per bedroom and
  // the west wall keeps the pair flanking your own front door. The rainbow
  // Eleri asked for by name is still painted right across the north and east
  // walls; these three panes are threaded between its bands rather than
  // through them (`dressSuite` lays the stripes to 2.6 m, the sills start at
  // 1.5 m on the wall's own upper half).
  windows: {
    // One per bedroom still, but between each bed and its partition rather
    // than dead over the bed (8 Aug 2026): a pane centred on a bed put the
    // wall's "Look out" zone and the bed's "Sleep" zone a quarter-metre
    // apart, and the tap-spacing rule (`world/tapSpacing.ts`) wants a full
    // finger between different actions.
    // `zoneAt` pins "Look out" to the third bedroom's pane: the middle one's
    // stand spot is blocked (the pet beds live in that bedroom — see
    // `Hotel.dressPetBeds`), so the default picker slid to the first
    // bedroom's pane — 3.04 m from the west wall's painting, inside the tap
    // rule's finger. Bedroom1's and bedroom3's panes shifted 3.8 m with their
    // bedrooms (see `SUITE.halfX`); bedroom2's is untouched, since bedroom2
    // grew symmetrically about its own centre. All three scaled 1.5× in x with
    // their bedrooms on 19 Dec 2026 (−13.3, −2.9, 13.5 before).
    north: { at: [-19.95, -4.35, 20.25], width: 2.2, sill: 1.5, head: 2.6, zoneAt: 20.25 },
    // One pane, lighting the bathroom — light only, no zone (see
    // {@link WindowWall.lookZone}). The pair that used to flank the front
    // door (±1.95) could not survive the partitions reaching the west wall:
    // the junctions land at z ±1.7, straight through the middle of each old
    // pane, and a wall running into a window is worse than no window. The
    // slot between the door gap (±1.1) and the junction (±1.5) is 0.4 m —
    // no pane fits there — so the west light moves to the one stretch of
    // that wall with room for it, which the bathroom is glad of. Bedroom 1
    // keeps its own north pane like the others.
    west: { at: [5.9], width: 1.5, sill: 0.9, head: 2.6, lookZone: false },
  },
  liftZ: null,
  liftFloor: 4,
  floorLabel: 'Floor 50',
};

/**
 * **Floor 12, the garden floor** — an indoor meadow.
 *
 * Wide and shallow like the breakfast room, because what this floor is *for*
 * is walking through a meadow: a lawn down the middle, planters and trellises
 * either side, and a little pond. Windows on both visible walls — a garden
 * with no sky is a cellar.
 */
export const GARDEN_FLOOR: HotelRoom = {
  space: SPACE_HOTEL_GARDEN,
  theme: GARDEN_THEME,
  originX: HOTEL_ORIGIN_X,
  originZ: HOTEL_GARDEN_Z,
  // Grown from 11 (issue #281 — Jim: "it is fine to make the floor bigger")
  // so the bathroom's own east-wall room has real depth for a doorway rather
  // than the old two-wall nook squeezed against the existing east wall. The
  // extra 1.4 m lands on both the east (the bathroom's own gain) and west
  // (empty, past the lift alcove) sides — nothing else in this room is
  // positioned relative to the old halfX, so nothing else moves.
  halfX: 12.4,
  halfZ: 8,
  wallHeight: 3.2,
  gaps: { west: [-1.6, 1.6] },
  windows: {
    north: { at: [-8.4, -4.2, 0, 4.2, 8.4], width: 2.4, sill: 1.1, head: 2.75 },
    west: { at: [-5.6, 5.6], width: 1.6, sill: 1.1, head: 2.6 },
  },
  // The bathroom (issue #272/#281) — against the (new, further-out) east
  // wall, between the two hedges, now a real four-sided room: the two
  // north/south partitions that used to be the nook's only walls, closed on
  // the west (open) side by a third partition carrying the door. That run is
  // only 3.0 m, so the door (2.4 m) leaves a thinner 0.3 m jamb each side
  // than the lobby's — still real wall, not a corner-touching jamb, so
  // `check:hotel` probe 18 (partition ends must reach a wall) has something
  // to reach.
  partitions: [
    { along: 'x', at: -4.6, from: 8.35, to: 12.4, doors: [] },
    { along: 'x', at: -1.6, from: 8.35, to: 12.4, doors: [] },
    { along: 'z', at: 8.35, from: -4.6, to: -1.6, doors: [-3.1] },
  ],
  liftZ: 0,
  liftFloor: 2,
  floorLabel: 'Floor 12',
};

/**
 * **Floor 33, the ocean floor** — under the sea.
 *
 * Squarer than the garden, so the shoal of fish overhead has somewhere to
 * swim, and the shallowest wall in the hotel apart from the corridor: the
 * things worth seeing here are *above* the wall line, the way Floor 50's
 * clouds are.
 */
export const OCEAN_FLOOR: HotelRoom = {
  space: SPACE_HOTEL_OCEAN,
  theme: OCEAN_THEME,
  originX: HOTEL_ORIGIN_X,
  originZ: HOTEL_OCEAN_Z,
  // Grown from 10 (issue #281 — "it is fine to make the floor bigger"), the
  // same reasoning as the garden floor: real depth for the bathroom's own
  // doorway rather than a nook with no fourth wall. The gain lands on the
  // west side (the bathroom's own, plus the lift alcove which re-derives its
  // position from halfX for free) and the east (empty, unused).
  halfX: 11.4,
  halfZ: 8.5,
  wallHeight: 3.1,
  gaps: { west: [-1.6, 1.6] },
  // Round portholes are hung over these by `dressOcean` — the pane is the
  // window and the brass ring round it is dressing, one surface each, rather
  // than a second glowing mesh trying to line itself up with the first.
  windows: {
    north: { at: [-7, -2.4, 2.4, 7], width: 1.7, sill: 1.15, head: 2.55 },
    west: { at: [-5.4, 5.4], width: 1.7, sill: 1.15, head: 2.55 },
  },
  // The bathroom (issue #272/#281) — against the west wall, now a real
  // four-sided room: two horizontal partitions (the north one shifted from
  // the old nook's z = 1.6 to 2.0, clearing the outer wall's own lift gap,
  // `gaps.west` z ±1.6, by a clean 0.4 m rather than sitting flush on its
  // very edge the way the old two-wall nook silently did —
  // `buildBathroomWall` built its own collider straight into the
  // collision world and was never checked against the lift gap at all)
  // closed on the east (open) side by a third partition carrying the door.
  // The south wall sits at z = 6.8, not the old nook's 5.6 — `check:hotel`
  // and `check:tap-spacing` between them ruled out every position for the
  // pan closer to the door: too close to the door's own doorway band, too
  // close to the lift's boarding band, or (at exactly z = 6.0) close enough
  // to the wall's own face to shove a standing child sideways. There was
  // room to spare between the old nook's south wall and `halfZ` (8.5), so
  // the wall moved rather than the room.
  //
  // **The south wall at 6.625 (it was 6.8; 9 Dec 2026, #891).** Behind it, between its north face (7.0) and the
  // room's north wall (inner face 8.25), ran a strip 1.25 m wide — a hair wider than she is (1.24 m) and
  // narrower than she is with her skins (1.26 m). A child who walked off the privacy roof (2.64 m up, one jump
  // from the pan) dropped into it and hung there, 1.69 m up, touching both walls and neither floor: `check:hotel`
  // probe 33, 15 ways in, none out (a `Walker` off the roof's north edge, 100 frames, never grounded, y 1.687
  // from frame 24). A gap narrower than she is hangs her too (1.15 m, wall at 6.9: y 1.934, still hung); at
  // 6.625 it is 1.425 m and she drops to the floor (grounded at frame 30) and walks out east, 0.165 m to
  // spare. (1.35 m, wall at 6.7, also lets her fall free — but `check:solids`' census asks her on a 0.5 m grid
  // and its flood found no cell centre in a strip that narrow, so it called four places in it "jumped to, not
  // walked back from"; at 1.425 m one cell centre fits.)
  partitions: [
    { along: 'x', at: 2.0, from: -11.4, to: -7.6, doors: [] },
    { along: 'x', at: 6.625, from: -11.4, to: -7.6, doors: [] },
    { along: 'z', at: -7.6, from: 2.0, to: 6.625, doors: [4.0] },
  ],
  liftZ: 0,
  liftFloor: 3,
  floorLabel: 'Floor 33',
};

export const ROOMS: readonly HotelRoom[] = [
  LOBBY,
  BREAKFAST,
  GARDEN_FLOOR,
  OCEAN_FLOOR,
  CORRIDOR,
  SUITE,
];

/**
 * The walk-through trigger bands of every doorway in the hotel — **the** list,
 * in world metres.
 *
 * `Hotel.checkDoorways` and `Hotel.atLiftDoors` fire on exactly these
 * rectangles, and `scripts/check-tap-spacing.mts` holds every interact zone
 * clear of them (the tap-spacing rule, `world/tapSpacing.ts`). They were
 * inline comparisons in `checkDoorways` until 8 August 2026, which meant the
 * only way a check could know where the doors were was to copy the
 * arithmetic — the "two definitions of one thing" trap, resolved the usual
 * way: one owner, everyone else asks.
 */
export interface HotelDoorBand extends PortalBand {
  /**
   * `room-door` is an internal doorway between sub-rooms — no walk-through
   * trigger fires on it (`Hotel.checkDoorways` looks bands up by the kinds
   * that change space), it exists so `check:tap-spacing` holds every zone a
   * finger clear of it: a doorway a zone's pick area covers is a doorway a
   * phone cannot use, which is the exact bug the tap rule was written for.
   */
  readonly kind:
    | 'exit'
    | 'suite-door'
    | 'suite-portal'
    | 'corridor-door'
    | 'lift'
    | 'room-door';
}

export function hotelDoorBands(room: HotelRoom): HotelDoorBand[] {
  const bands: HotelDoorBand[] = [];
  if (room === LOBBY) {
    // The front door out to the park: the south wall's gap, 0.6 m deep.
    bands.push({
      kind: 'exit',
      what: "the lobby's front door",
      centreX: room.originX,
      centreZ: room.originZ + room.halfZ,
      halfAlong: 0.6,
      halfAcross: DOOR_HALF + 0.4,
      yaw: 0,
      y: 0,
    });
    // The foyer/hall doorway — straight off the partition data (see
    // {@link LOBBY_HALL_Z}) so the two can never disagree, exactly the
    // suite's own bathroom-doorway derivation below. `yaw: 0` because this
    // wall runs along X (an `along: 'x'` run), the same orientation as the
    // front door above, not the suite's `Math.PI / 2` internal walls.
    for (const run of room.partitions ?? []) {
      if (run.along !== 'x') continue;
      for (const door of run.doors) {
        bands.push({
          kind: 'room-door',
          what: "the lobby's doorway through to the stairs and lifts",
          centreX: room.originX + door,
          centreZ: room.originZ + run.at,
          halfAlong: 0.6,
          halfAcross: SUITE_DOOR_WIDTH / 2 + 0.4,
          yaw: 0,
          y: 0,
        });
      }
    }
  }
  if (room === CORRIDOR) {
    // The "yours" door into the suite, as **two** rectangles, because the
    // door does two different things at two different distances and the
    // depths are not a detail somebody should re-derive in `checkDoorways`:
    //
    //  * `suite-door` is the refusal envelope — a keyless child is turned
    //    away from 1.6 m out, because `Hotel`'s lock wall stops her at
    //    `halfX − 0.92` and a refusal she cannot reach is a mute wall;
    //  * `suite-portal` is the doorway itself, the 0.6 m either side of the
    //    wall plane that she actually steps *through* once she has the key —
    //    the same depth every other portal in the hotel uses.
    //
    // Both carry `ownZoneId`, because the "yours" sign is this door's own
    // handle and may sit on it. The portal is a strict subset of the
    // refusal envelope, so the tap-spacing rule sees no new keep-out.
    bands.push({
      kind: 'suite-door',
      what: 'the suite door',
      centreX: room.originX + room.halfX - 0.5,
      centreZ: room.originZ,
      halfAlong: 1.1,
      halfAcross: 1.5,
      yaw: Math.PI / 2,
      y: 0,
      ownZoneId: 'hotel-yours-door',
    });
    bands.push({
      kind: 'suite-portal',
      what: "the suite door's own threshold",
      centreX: room.originX + room.halfX,
      centreZ: room.originZ,
      halfAlong: 0.6,
      halfAcross: 1.5,
      yaw: Math.PI / 2,
      y: 0,
      ownZoneId: 'hotel-yours-door',
    });
  }
  if (room === SUITE) {
    bands.push({
      kind: 'corridor-door',
      what: "the suite's door back to the corridor",
      centreX: room.originX - room.halfX,
      centreZ: room.originZ,
      halfAlong: 0.6,
      halfAcross: 1.5,
      yaw: Math.PI / 2,
      y: 0,
    });
  }
  // Every partitioned room's own bathroom doorway, straight off the
  // partition data so the two can never disagree — the suite's bathroom
  // originally (issue #278), and now every guest floor's own-room bathroom
  // too (issue #281: "a new room adjoining the existing floorplan"). Only
  // the doored **z-runs** are banded. For the suite specifically that also
  // means the x-runs' bedroom doorways stay unbanded: measured once, and
  // banding them trips the bed zones by 0.03 m — the beds and their signs
  // would all have to shuffle, which is a reform for its own PR, not a rider
  // on this one. The four floor bathrooms have no x-run doors at all (their
  // "north"/"south" walls are solid, no-door runs), so this loop bands
  // exactly one doorway per floor, same as it always banded exactly one for
  // the suite.
  for (const run of room.partitions ?? []) {
    if (run.along !== 'z') continue;
    for (const door of run.doors) {
      bands.push({
        kind: 'room-door',
        what: `${room.floorLabel}'s bathroom doorway`,
        centreX: room.originX + run.at,
        centreZ: room.originZ + door,
        halfAlong: 0.6,
        halfAcross: SUITE_DOOR_WIDTH / 2 + 0.4,
        yaw: Math.PI / 2,
        y: 0,
      });
    }
  }
  if (room.liftZ !== null) {
    // The lift's auto-boarding band: the alcove and the floor in front of it.
    bands.push({
      kind: 'lift',
      what: `${room.floorLabel}'s lift alcove`,
      centreX: room.originX - room.halfX,
      centreZ: room.originZ + room.liftZ,
      halfAlong: LIFT_ALCOVE_DEPTH,
      halfAcross: 2.6,
      yaw: Math.PI / 2,
      y: 0,
    });
  }
  return bands;
}

export function roomFor(space: SpaceId): HotelRoom | null {
  return ROOMS.find((room) => room.space === space) ?? null;
}

/**
 * The lift's floor list, bottom to top. Fifty storeys in the fiction; the
 * **five** a child can press. "Yours" on the top button is Eleri's own spec:
 * *"it says 'yours' ... on the lift button for your floor"*.
 *
 * `storey` is the number the lift's indicator counts through on the way, and
 * it is **British**: the ground floor is 0, so breakfast on Floor 1 is one
 * above it and the suite is still fifty up. Nothing but the indicator reads
 * these numbers — the rooms themselves are `room`, and the buttons are
 * `glyph` — which is exactly why renumbering the hotel is a data edit.
 *
 * **Every button on this panel is always pressable**, floor 50 included. It
 * used to refuse without the key, which meant a child who had walked past
 * reception met a dead button and no explanation. Jim, 7 August 2026: *"go to
 * level 50 before you have your key but not through the door to the room."*
 * The lift is now transport and the **suite door** is the lock — see
 * `Hotel.checkDoorways`, which turns her away at the door itself, where the
 * sign that tells her what to do next is standing.
 *
 * `liftFloor` on a room is an **index into this array**, so inserting a floor
 * here means fixing the indexes there. They are written out on each room
 * rather than derived so that a room can share a button with another (the
 * suite and its corridor both answer to ★).
 */
export const HOTEL_FLOORS: readonly {
  readonly name: string;
  readonly glyph: string;
  readonly storey: number;
  readonly room: HotelRoom;
}[] = [
  { name: 'Lobby', glyph: 'G', storey: 0, room: LOBBY },
  { name: 'Breakfast · Floor 1', glyph: '1', storey: 1, room: BREAKFAST },
  { name: 'Garden · Floor 12', glyph: '12', storey: 12, room: GARDEN_FLOOR },
  { name: 'Ocean · Floor 33', glyph: '33', storey: 33, room: OCEAN_FLOOR },
  { name: 'Yours! · Floor 50', glyph: '★', storey: 50, room: CORRIDOR },
];
