import {
  BufferGeometry,
  CircleGeometry,
  CylinderGeometry,
  Float32BufferAttribute,
  Group,
  InstancedMesh,
  Matrix4,
  Mesh,
  Quaternion,
  ShapeUtils,
  Vector2,
  Vector3,
} from 'three';
import { BLADE_ROOT } from '../../core/bladeBend';
import { NOT_IN_SHADOW_MAP } from '../../core/detail';
import { RoofGrass } from './roofGrass';
import { INTERIOR_HALF_X, INTERIOR_HALF_Z, PLAYER_RADIUS } from '../../core/constants';
import { PALETTE } from '../../core/palette';
import { Rng } from '../../core/mathUtils';
import { softMaterial } from './parts';
import { BENCH_CLEAR_RADIUS, benchesOn, keepOutsFor, type KeepOut } from './dressing';
import {
  insideInterior,
  TOP_DECK,
  TRAMPOLINE_RADIUS,
  TRAMPOLINE_X,
  TRAMPOLINE_Z,
} from './layout';

/**
 * **The long grass on the roof garden** (issue #406).
 *
 * Jim, 30 August 2026: *"there should be wild animals of the same kinds as you
 * can have for pets roaming in the long grass."* This is the long grass. The
 * animals are in `WildPets.ts`, and they roam **this** region — one definition
 * of where the meadow is, asked by the thing that draws it and by the thing
 * that walks around in it, so a creature can never be found standing on bare
 * paving pretending to be hidden.
 *
 * ## Why it is a lawn with an edge, and not grass over the whole roof
 *
 * The roof has been reported sparse three times and answered twice with more
 * scenery. The temptation on the third go is to cover the plate — but grass
 * everywhere reads as *neglect*, and it would swallow the ten benches, the
 * pavilion and the slide's boarding marker, all of which are 0.44 m furniture
 * against 0.85 m grass.
 *
 * A meadow with a visible boundary reads as **deliberate**: a lawn somebody
 * let grow long, in a garden that is otherwise swept. It also gives the wild
 * animals somewhere that is legibly *theirs* — a child can see where the
 * animals live, which is most of why the roof becomes worth crossing.
 *
 * ## The region is derived, never written down
 *
 * #403 is halving the castle's floor area as this is written, and a hand-typed
 * patch centre would be a hole in the meadow or a meadow through the slide
 * entry the day it lands. So the patches are **found**: every candidate cell
 * scores its distance to the nearest thing it must keep off, and the patch
 * centres are the roomiest cells, greedily and deterministically. Shrink the
 * roof and the meadow moves to wherever the room now is.
 *
 * What it keeps off, all of it asked rather than restated:
 *
 * - **{@link keepOutsFor}** — the stairs, the lift lobby, the roundel, the
 *   pavilion, the ginormous slide's roof entry and the grown-up who waits by
 *   it. That list is the castle's one register of "somewhere a child must be
 *   able to stand", and `check:castle` already holds it to that.
 * - **{@link deckBenchSpots}** — the roof's own ten benches, which are placed
 *   by a seeded rejection sample and so exist nowhere as a list until asked.
 * - **The parapet trough border**, via {@link PARAPET_INSET}: the existing roof
 *   planting sits at 2.3 m in, so the grass starts outside it rather than
 *   growing up through it.
 *
 * ## Cost
 *
 * Two draw calls: one patch of bare earth ({@link meadowEarth}) and one
 * `InstancedMesh` of grass tufts, which bend (`roofGrass.ts`). Neither casts a
 * shadow.
 */

/** How far in from the parapet the grass starts — clear of the trough border
 *  (planted at 2.3 m in, 0.8 m deep, with a crown that spills over the rim). */
const PARAPET_INSET = 3.9;

/** Grid pitch of the meadow, in metres. The region
 *  the wild animals may stand in is resolved at this pitch — see
 *  {@link TUFTS_PER_CELL} for why the *grass* is no longer counted in cells. */
export const MEADOW_CELL = 1.05;

/**
 * **How many clumps of grass stand in each cell** (issue #459).
 *
 * Jim, on the roof garden: *"Long grass needs to be longer and more dense."*
 *
 * One clump per cell was a coincidence rather than a decision — {@link MEADOW_CELL} is the pitch
 * at which the *region* is resolved (which cells are meadow, where a creature
 * may stand, how coarse the patch outline is), and it had quietly become the
 * grass's density as well.
 *
 * The obvious way to get denser grass is to shrink the cell, and it is the
 * wrong one: it drags the region grid, the jitter, the
 * reach and therefore {@link KEEP_OUT_MARGIN} along with it, so a request to
 * make the grass look thicker silently re-derives where the grass is *allowed
 * to be*. Splitting the two apart means density is one number that changes one
 * thing. It costs no draw call — every clump is another instance in the same
 * {@link InstancedMesh} — and the jitter each already had is what spreads them
 * inside their cell, so three clumps in a cell do not stack up in its middle.
 */
const TUFTS_PER_CELL = 3;

/**
 * How tall a blade stands.
 *
 * The creatures are {@link PET_RENDER_HEIGHT} (1.46 m) and the brief asks for
 * them to be *half-hidden*: a pet's head and ears clear the grass while its
 * body is in it, which is the thing worth seeing, because a creature you can
 * only half see is a creature worth walking over to.
 *
 * **Raised from 0.85 m on #459** — *"long grass needs to be longer"*. 0.85 m
 * was set from the top of that window and read, on screen, as a lawn somebody
 * had been slightly late mowing. 1.08 m is 74% of a pet: its body is properly
 * buried, its head and ears are properly out, and the two halves of "half
 * hidden" are both true instead of the grass merely brushing its belly. Any
 * taller and the animals vanish, which fails the whole point of putting them
 * there.
 *
 * Nothing else needs telling. The roof's `sinkDepth` (`roofWildlife.ts`) is
 * already `MEADOW_GRASS_HEIGHT + 0.8`, so how far a diving creature sinks moves with
 * this; {@link TUFT_BLADE_REACH} and so {@link KEEP_OUT_MARGIN} are derived
 * from it, so taller grass keeps further off the things a child must reach.
 *
 * On a 2.12 m child it comes a little above the knee.
 */
export const MEADOW_GRASS_HEIGHT = 1.08;

/** How many patches of long grass, run together into one lawn. */
const PATCH_COUNT = 3;

/** Nominal patch radius, before the edge wobble. */
const PATCH_RADIUS = 8.4;

// ------------------------------------------- how far a drawn tuft reaches
//
// The numbers below are the *drawn* extents of one clump, and they exist so
// {@link KEEP_OUT_MARGIN} can be derived from them instead of guessed. Keep
// them beside `tuftGeometry` and `buildRoofMeadow`'s instance loop, which are
// their only other readers.

/** How far a tuft's instance is jittered off its cell centre, per axis, so
 *  three hundred clumps do not read as a grid. Worst case is both axes at
 *  once, hence the diagonal. */
const TUFT_JITTER = MEADOW_CELL * 0.44;
const TUFT_JITTER_RADIAL = TUFT_JITTER * Math.SQRT2;

/** The largest an instance is scaled in XZ. */
const TUFT_MAX_SCALE = 1.18;

/**
 * How far the furthest blade tip stands from the clump's own origin, before
 * that scale. The blades are drawn to it ({@link tuftGeometry}), so it is a
 * promise kept rather than a measurement copied.
 */
const TUFT_BLADE_REACH = 0.66;

/** The whole footprint of one drawn clump, measured from its cell's centre. */
const TUFT_REACH = TUFT_JITTER_RADIAL + TUFT_BLADE_REACH * TUFT_MAX_SCALE;

/**
 * Breathing room between a meadow **cell centre** and anything in
 * {@link keepOutsFor} — **derived from what is drawn, not chosen**.
 *
 * It was a typed `1.0`, and `check:castle` caught what that misses: it
 * measures **a prop's whole footprint** against `keep-out radius +
 * PLAYER_RADIUS`, and a cell centre is not a footprint. A tuft is jittered off
 * its centre and then leans and splays on top of that, so the grass a child
 * walks into stands up to {@link TUFT_REACH} further out than the point this
 * margin was protecting. Deck 2's grass came within **8.08 m** of the
 * pavilion's keep-out where **8.22 m** was needed — 0.14 m, and a margin
 * nobody could have arrived at by choosing a rounder number.
 *
 * `PLAYER_RADIUS` is the game's, not the generator's, exactly as the procgen
 * rules require: what matters is whether a child fits, not whether the
 * generator hit its own target.
 */
const KEEP_OUT_MARGIN = PLAYER_RADIUS + TUFT_REACH;

/**
 * How much room the trampoline gets, beyond its own pad.
 *
 * **The shafts this used to probe against no longer exist.** `BUILDING_SHAFTS`,
 * `DECK_HOLES` and `deckIsSolid` were deleted when the castle's floors became
 * three disjoint spaces (#377/#380): a shaft is a hole through a slab so that
 * something can travel between two storeys, and there are no two storeys left
 * to travel between. That deletion removed the whole class of fault this
 * feature tripped over three times — the meadow grew through the
 * helter-skelter's helix on its first run and `check:castle` said so.
 *
 * One neighbour survives the split, and it is a *surface* rather than a hole:
 * the trampoline is a toy on the roof garden now. It is not in
 * {@link keepOutsFor} — that list predates the trampoline being a roof
 * fixture — so the meadow names it here rather than growing 0.85 m grass up
 * through a pad a child bounces on. The pad is {@link TRAMPOLINE_RADIUS}
 * across; the margin is a stride, so she can land off the edge of it into
 * paving rather than into grass she cannot see her feet through.
 */
const TRAMPOLINE_MARGIN = 1.6;

export interface MeadowCell {
  readonly x: number;
  readonly z: number;
}

export interface RoofMeadow {
  /** Every grid cell that is long grass. Also where the wild pets may stand. */
  readonly cells: readonly MeadowCell[];
  /** True if this world-XZ point is inside the long grass. */
  contains(x: number, z: number): boolean;
  /**
   * How much room this point has before it reaches anything the garden must
   * keep off — a keep-out, a bench, the parapet — in metres, negative inside.
   *
   * Exposed because **the grass and the burrows measure against the same
   * keep-outs**, and handing out the number rather than a second copy of the
   * rule is what stops the two drifting.
   *
   * The threshold this is measured at is the *tuft's* — {@link KEEP_OUT_MARGIN}
   * is `PLAYER_RADIUS + TUFT_REACH`, and a tuft reaches further than a burrow
   * mound does, because it is jittered off its cell centre and then leans and
   * splays. So a cell with any clearance at all can already hold a mound; see
   * {@link roofBurrows}, which used to add `BURROW_RADIUS + PLAYER_RADIUS` on
   * top of this and was charging the burrow for the tuft's jitter twice.
   */
  clearanceAt(x: number, z: number): number;
}

const meadowCache = new Map<number, RoofMeadow>();

/**
 * The meadow's *shape*, with no geometry built — what `WildPets.ts` asks so it
 * can keep its creatures in the grass, and what {@link buildRoofMeadow} asks so
 * it can draw them in the same place.
 *
 * Cached per deck because both callers want it and the search is a few
 * thousand distance tests; it is pure and deterministic, so one answer is the
 * only answer.
 */
export function roofMeadow(deck: number): RoofMeadow {
  const cached = meadowCache.get(deck);
  if (cached) return cached;
  const built = findMeadow(deck);
  meadowCache.set(deck, built);
  return built;
}

function findMeadow(deck: number): RoofMeadow {
  const isRoof = deck === TOP_DECK;
  const blocked: KeepOut[] = [...keepOutsFor(deck)];
  // The benches are sampled against the *castle's* keep-out list, so this has
  // to be asked for before the trampoline is added below, or the meadow and
  // the benches would disagree about what the roof contains. `benchesOn` is
  // what makes that a fact about the deck rather than about the order of the
  // two lines — it assembles the same list every consumer gets.
  const benches = benchesOn(deck);
  if (isRoof) {
    blocked.push({
      x: TRAMPOLINE_X,
      z: TRAMPOLINE_Z,
      radius: TRAMPOLINE_RADIUS + TRAMPOLINE_MARGIN,
    });
  }

  /** How far this point is from the nearest thing the grass must keep off —
   *  negative when it is inside one. The parapet counts as a thing. */
  const clearance = (x: number, z: number): number => {
    let best = Math.min(
      INTERIOR_HALF_X - PARAPET_INSET - Math.abs(x),
      INTERIOR_HALF_Z - PARAPET_INSET - Math.abs(z),
    );
    for (const k of blocked) {
      best = Math.min(best, Math.hypot(x - k.x, z - k.z) - (k.radius + KEEP_OUT_MARGIN));
    }
    for (const b of benches) {
      best = Math.min(best, Math.hypot(x - b.x, z - b.z) - BENCH_CLEAR_RADIUS);
    }
    return best;
  };

  // Every cell the grass is *allowed* to occupy, with its roominess.
  const free: { x: number; z: number; room: number }[] = [];
  const halfX = Math.floor((INTERIOR_HALF_X - PARAPET_INSET) / MEADOW_CELL);
  const halfZ = Math.floor((INTERIOR_HALF_Z - PARAPET_INSET) / MEADOW_CELL);
  for (let ix = -halfX; ix <= halfX; ix += 1) {
    for (let iz = -halfZ; iz <= halfZ; iz += 1) {
      const x = ix * MEADOW_CELL;
      const z = iz * MEADOW_CELL;
      // The plate has no holes in it any more, but the loop bounds are a grid
      // and the plate is a rectangle: ask the plate rather than trusting the
      // arithmetic that generated the indices.
      if (!insideInterior(x, z)) continue;
      const room = clearance(x, z);
      if (room <= 0) continue;
      free.push({ x, z, room });
    }
  }

  // Patch centres: the roomiest free cells, greedily, kept apart so three
  // patches are three patches rather than one blob counted three times.
  const centres: { x: number; z: number }[] = [];
  const byRoom = [...free].sort((a, b) => b.room - a.room || a.x - b.x || a.z - b.z);
  for (const cell of byRoom) {
    if (centres.length >= PATCH_COUNT) break;
    if (centres.some((c) => Math.hypot(cell.x - c.x, cell.z - c.z) < PATCH_RADIUS * 1.5)) continue;
    centres.push({ x: cell.x, z: cell.z });
  }

  // A wobbly edge, so a patch reads as a lawn rather than as a crop circle.
  // Seeded per patch and evaluated from the angle, so it is a property of the
  // shape and every caller gets the same boundary.
  const wobble = centres.map((_, i) => new Rng(0x6a55 + i * 131).range(0, Math.PI * 2));
  const radiusAt = (index: number, angle: number): number => {
    const phase = wobble[index] ?? 0;
    return PATCH_RADIUS * (0.78 + 0.22 * (0.5 + 0.5 * Math.sin(angle * 3 + phase)));
  };

  const contains = (x: number, z: number): boolean => {
    for (let i = 0; i < centres.length; i += 1) {
      const c = centres[i];
      if (!c) continue;
      const dx = x - c.x;
      const dz = z - c.z;
      const d = Math.hypot(dx, dz);
      if (d <= radiusAt(i, Math.atan2(dz, dx))) return true;
    }
    return false;
  };

  // **One lawn.** The patches run into each other, but for the odd corner the
  // keep-outs cut off on its own: Jim, 28 December 2026, asked for *"a single
  // brown patch of earth under all the grass, contiguous as a single surface"*,
  // so only the biggest piece that hangs together is planted.
  const kept = biggestPiece(free.filter((cell) => contains(cell.x, cell.z)));
  const cells = kept.map(({ x, z }): MeadowCell => ({ x, z }));
  const planted = new Set(cells.map(({ x, z }) => cellKey(x, z)));
  /** Beside a planted cell: in the lawn, and not in a piece that was left out. */
  const beside = (x: number, z: number): boolean => {
    for (let i = -1; i <= 1; i += 1) {
      for (let k = -1; k <= 1; k += 1) if (planted.has(cellKey(x + i * MEADOW_CELL, z + k * MEADOW_CELL))) return true;
    }
    return false;
  };

  return {
    cells,
    clearanceAt: clearance,
    // Asked of a creature's live position, which is never on a grid point, so
    // it must be the *shape* test and not a cell lookup — but it must also
    // agree with `cells`, which is why both go through the same `contains`
    // and the same `clearance`.
    contains: (x, z) => clearance(x, z) > 0 && contains(x, z) && beside(x, z),
  };
}

/** The cell a point is in, as one number. */
const cellKey = (x: number, z: number): number => (Math.round(x / MEADOW_CELL) + 512) * 1024 + Math.round(z / MEADOW_CELL) + 512;

/** The most cells that hang together, corners counting. */
function biggestPiece<T extends MeadowCell>(cells: readonly T[]): T[] {
  const left = new Map(cells.map((cell) => [cellKey(cell.x, cell.z), cell]));
  let best = new Set<T>();
  for (const start of cells) {
    if (!left.delete(cellKey(start.x, start.z))) continue;
    const piece = new Set<T>([start]);
    for (const cell of piece) {
      for (let i = -1; i <= 1; i += 1) {
        for (let k = -1; k <= 1; k += 1) {
          const key = cellKey(cell.x + i * MEADOW_CELL, cell.z + k * MEADOW_CELL);
          const next = left.get(key);
          if (!next) continue;
          left.delete(key);
          piece.add(next);
        }
      }
    }
    if (piece.size > best.size) best = piece;
  }
  return cells.filter((cell) => best.has(cell));
}

// ------------------------------------------------------------------- burrows

/**
 * How many burrows the long grass has.
 *
 * Five, against a live population of four (see `WildPets.ts`): there must
 * always be at least one hole that is *not* the one a creature came out of,
 * because the whole shape of the thing is "pops out of one, dives into a
 * different one". Four burrows and four creatures could deadlock into every
 * hole being spoken for.
 */
export const BURROW_COUNT = 5;

/**
 * How far apart two burrows would *like* to be — far enough that a creature
 * crossing between them is a *journey* a child can watch and cut off, rather
 * than a hop, and far enough that two holes do not read as one wide patch of
 * bare earth.
 *
 * **A preference, not a gate.** It was a gate, and the castle floor split
 * (#377/#380) is what showed why that was wrong. The meadow's own placement
 * absorbed the split exactly as it was designed to — it found new room and
 * moved — but this number did not move with it, and six metres of compulsory
 * spacing on the smaller plate silently returned **three** burrows where
 * {@link BURROW_COUNT} asks for five. Nothing was red. A hole that is never dug
 * looks precisely like a roof, and half the meadow had no burrow in it at all.
 *
 * That is the general trap in derived placement: deriving the *positions* is
 * only half of it, because a hard threshold measured against the old floor is
 * still a typed-in number, and it fails by producing *less* rather than by
 * failing. So the count is now the requirement and the spacing is what gets
 * relaxed to meet it, down to {@link BURROW_MIN_SPACING}.
 */
const BURROW_SPACING = 6;

/**
 * The spacing below which two burrows stop being two burrows.
 *
 * Two mounds {@link BURROW_RADIUS} across need to leave a child room to walk
 * between them, and `WildPets.burrowAwayFrom` treats anything within 2 m of a
 * creature as "the hole it came out of" — so holes closer together than that
 * would make one unreachable as a destination. Four metres clears both with
 * room over. If even this cannot seat {@link BURROW_COUNT}, fewer and
 * better-spaced burrows is the right answer and the meadow simply has fewer.
 */
export const BURROW_MIN_SPACING = 4;

/** The mound's outer radius — what a creature aims at, and what the grass and
 *  the tap target are sized from. */
export const BURROW_RADIUS = 0.85;

export interface Burrow {
  readonly x: number;
  readonly z: number;
}

const burrowCache = new Map<number, readonly Burrow[]>();

/**
 * Where the burrows are — derived from the meadow, never typed.
 *
 * Same discipline as the meadow itself: these come out of {@link roofMeadow}'s
 * own cells, so a burrow is always *in* the long grass by construction rather
 * than by a coordinate somebody checked once. When the castle's floor split
 * (#377/#380) took the roof plate down to 21.21 x 15.56 m half-extents, the
 * meadow did move and the burrows moved with it — though see
 * {@link BURROW_SPACING} for the half of that claim which did *not* hold.
 *
 * This used to re-test each candidate against `BUILDING_SHAFTS` on top of what
 * the meadow already excluded, because a burrow is a hole a creature walks
 * *into* and a burrow inside the helter-skelter's shaft would be a creature
 * vanishing down a slide rather than a tuft of grass clipping a wall. **There
 * are no shafts now** (#377/#380), so that second test is gone with them and
 * the meadow's own clearance is the whole answer.
 */
export function roofBurrows(deck: number): readonly Burrow[] {
  const cached = burrowCache.get(deck);
  if (cached) return cached;

  const meadow = roofMeadow(deck);
  const cells = meadow.cells;
  const chosen: Burrow[] = [];
  /**
   * How much room a burrow needs **beyond what the grass around it already
   * has** — which, now that {@link KEEP_OUT_MARGIN} is derived, is none.
   *
   * `check:castle` measures a prop's whole footprint against
   * `keep-out radius + PLAYER_RADIUS`. For a mound that footprint is
   * {@link BURROW_RADIUS}, flat on the ground and centred on its cell. For a
   * tuft it is {@link TUFT_REACH} — larger, because a tuft is jittered off its
   * cell centre *and then* leans and splays. `clearanceAt` is measured against
   * the tuft's requirement, so **a cell that can hold grass can already hold a
   * mound**, and asking for `BURROW_RADIUS + PLAYER_RADIUS` on top of it was
   * charging the burrow for the tuft's jitter a second time.
   *
   * That double charge cost real burrows rather than being merely untidy: it
   * took the roof from five holes to four the moment the margin became honest.
   * The subtraction below is what the two footprints actually differ by, and
   * it clamps at zero rather than going negative, so a burrow is never allowed
   * *closer* than the grass it sits in.
   *
   * Still asked of {@link RoofMeadow.clearanceAt} rather than re-derived from
   * the keep-out list, which is the part that was always right: one
   * measurement, two thresholds, no second copy of the list to fall out of
   * step.
   */
  const needed = Math.max(0, BURROW_RADIUS - TUFT_REACH);
  const eligible = cells.filter((cell) => meadow.clearanceAt(cell.x, cell.z) >= needed);

  /**
   * **Farthest-point selection, not first-fit.**
   *
   * Walking the meadow's cells in their own order and taking the first that
   * clears its neighbours is the obvious loop, and it put all five burrows in
   * one corner: cells are generated `x` ascending, so the greedy pass fills the
   * westernmost patch and never reaches the others. Measured — the five landed
   * in x ∈ [-9.6, 1.2], on a plate 60 m across.
   *
   * That matters more than tidiness. The roof garden is the floor with no
   * shops and no hall, and #403's engineer still calls it *"a flat lilac
   * plain"*; five holes huddled in one quarter leave three quarters of it
   * exactly as empty as before. Spreading them is most of what makes the deck
   * feel inhabited, and it is also what makes a creature's walk from one
   * burrow to another cross the roof rather than shuffle across a corner.
   *
   * So: start at the roomiest cell, then repeatedly take the eligible cell
   * **farthest from everything chosen so far**. Deterministic, no seed needed,
   * and it naturally lands one burrow per patch before doubling up.
   */
  let first: { x: number; z: number } | null = null;
  let bestRoom = -Infinity;
  for (const cell of eligible) {
    const room = meadow.clearanceAt(cell.x, cell.z);
    if (room > bestRoom) {
      bestRoom = room;
      first = cell;
    }
  }

  const seatAt = (spacing: number): Burrow[] => {
    if (!first) return [];
    const seated: Burrow[] = [{ x: first.x, z: first.z }];
    while (seated.length < BURROW_COUNT) {
      let pick: { x: number; z: number } | null = null;
      let bestDistance = -Infinity;
      for (const cell of eligible) {
        let nearest = Infinity;
        for (const b of seated) nearest = Math.min(nearest, Math.hypot(cell.x - b.x, cell.z - b.z));
        if (nearest > bestDistance) {
          bestDistance = nearest;
          pick = cell;
        }
      }
      // Nothing left that is far enough from what is already down.
      if (!pick || bestDistance < spacing) break;
      seated.push({ x: pick.x, z: pick.z });
    }
    return seated;
  };

  /**
   * **Take the roomiest arrangement that seats them all**, relaxing the
   * spacing a metre at a time rather than accepting a short count.
   *
   * The first pass is the one that used to be the whole function, so a roof
   * with room for five well-spaced burrows gets exactly what it always got and
   * this loop stops after one iteration. It is only a smaller or busier
   * meadow that pays for the extra passes, and it pays a few thousand distance
   * tests once at construction.
   */
  let seated = seatAt(BURROW_SPACING);
  for (
    let spacing = BURROW_SPACING - 1;
    seated.length < BURROW_COUNT && spacing >= BURROW_MIN_SPACING;
    spacing -= 1
  ) {
    const relaxed = seatAt(spacing);
    if (relaxed.length > seated.length) seated = relaxed;
  }
  chosen.push(...seated);

  burrowCache.set(deck, chosen);
  return chosen;
}

/**
 * Draws the burrows: a ring of turned earth with a dark mouth in it.
 *
 * Two instanced meshes for however many holes there are. The mouth is a flat
 * disc rather than a modelled tunnel — at this camera you never see into it,
 * and a creature is hidden by the grass long before it reaches the hole.
 */
export function buildBurrows(deck: number): Group | null {
  const burrows = roofBurrows(deck);
  if (burrows.length === 0) return null;

  const group = new Group();
  group.name = `castle-roof-burrows-${deck}`;

  const mounds = new InstancedMesh(
    // Wider at the bottom than the top: a heap of earth, not a plant pot.
    new CylinderGeometry(BURROW_RADIUS * 0.72, BURROW_RADIUS, 0.24, 12),
    softMaterial(PALETTE.barkDark, 0.85),
    burrows.length,
  );
  mounds.name = `castle-roof-burrow-mounds-${deck}`;
  mounds.castShadow = false;
  mounds.receiveShadow = true;

  const mouthGeometry = new CircleGeometry(BURROW_RADIUS * 0.52, 14);
  mouthGeometry.rotateX(-Math.PI / 2);
  const mouths = new InstancedMesh(mouthGeometry, softMaterial(PALETTE.ink, 0.9), burrows.length);
  mouths.name = `castle-roof-burrow-mouths-${deck}`;
  mouths.castShadow = false;
  mouths.receiveShadow = false;

  const matrix = new Matrix4();
  const flat = new Quaternion();
  const position = new Vector3();
  const unit = new Vector3(1, 1, 1);
  burrows.forEach((burrow, index) => {
    position.set(burrow.x, 0.12, burrow.z);
    matrix.compose(position, flat, unit);
    mounds.setMatrixAt(index, matrix);
    // Just proud of the mound's flat top (0.24), so it reads as a hole in the
    // earth rather than z-fighting with it.
    position.set(burrow.x, 0.245, burrow.z);
    matrix.compose(position, flat, unit);
    mouths.setMatrixAt(index, matrix);
  });
  mounds.instanceMatrix.needsUpdate = true;
  mouths.instanceMatrix.needsUpdate = true;

  group.add(mounds, mouths);
  return group;
}

// ------------------------------------------------------------------ the tufts

/** One tuft of grass: where it grows, how it is turned, and how big. */
export interface PlantedTuft {
  readonly x: number;
  readonly z: number;
  readonly yaw: number;
  /** Across, and up. */
  readonly size: number;
  readonly tall: number;
}

/** Nothing grows this near the middle of a burrow, metres: in its mouth, or up through its mound. */
const BURROW_BARE = BURROW_RADIUS * 0.95;

const tuftCache = new Map<number, readonly PlantedTuft[]>();

/**
 * **Where every tuft grows**: the one list. The grass is drawn from it, the
 * springs stand on it (`roofGrass.ts`) and the earth is shaped by it
 * ({@link meadowEarth}), so none of them can be anywhere the others are not.
 *
 * {@link TUFTS_PER_CELL} to a cell, each rolled separately: the jitter is what
 * stops them stacking up in the middle of their cell, and it is the jitter
 * {@link TUFT_REACH}, and so {@link KEEP_OUT_MARGIN}, is derived from.
 */
export function roofTufts(deck: number): readonly PlantedTuft[] {
  const cached = tuftCache.get(deck);
  if (cached) return cached;
  const burrows = roofBurrows(deck);
  const rng = new Rng(0x6a5511 + deck);
  const tufts: PlantedTuft[] = [];
  for (const cell of roofMeadow(deck).cells) {
    for (let n = 0; n < TUFTS_PER_CELL; n += 1) {
      const tuft = {
        yaw: rng.range(0, Math.PI * 2),
        x: cell.x + rng.range(-TUFT_JITTER, TUFT_JITTER),
        z: cell.z + rng.range(-TUFT_JITTER, TUFT_JITTER),
        size: rng.range(0.82, TUFT_MAX_SCALE),
        tall: rng.range(0.86, 1.14),
      };
      if (burrows.some((b) => Math.hypot(b.x - tuft.x, b.z - tuft.z) < BURROW_BARE)) continue;
      tufts.push(tuft);
    }
  }
  tuftCache.set(deck, tufts);
  return tufts;
}

/** Blades in a tuft that stand up long and curve over at the top, and short ones about its foot. */
const LONG_BLADES = 5;
const SHORT_BLADES = 1;
/** How wide a blade is at its root, metres: chunky, since from the walking camera it is a few pixels. */
const BLADE_WIDE = 0.15;

/**
 * One tuft: flat blades, each {@link LONG_BLADES long one} three pieces up its
 * length so that it can curve, at uneven bearings and heights and mostly
 * upright (matched leans made a field of little teepees; wide ones, thistles).
 * Merged, so that a tuft is one instance and the lawn one draw.
 *
 * Each corner carries where its blade is rooted and how far up it is, for the
 * bend (`core/bladeBend.ts`). Its normal is mostly up: grass is lit as a field,
 * not as a hundred separate cards.
 */
export function tuftGeometry(): BufferGeometry {
  // Seeded here, not passed in: every tuft shares one geometry, so this runs
  // once and must be the same on every reload (ART_DIRECTION §7).
  const rng = new Rng(0x6a55c1);
  const position: number[] = [];
  const normal: number[] = [];
  const root: number[] = [];
  const index: number[] = [];
  const count = LONG_BLADES + SHORT_BLADES;
  for (let i = 0; i < count; i += 1) {
    const long = i < LONG_BLADES;
    const angle = (i / (long ? LONG_BLADES : SHORT_BLADES)) * Math.PI * 2 + rng.range(-0.6, 0.6) + (long ? 0 : 0.8);
    const height = MEADOW_GRASS_HEIGHT * (long ? rng.range(0.98, 1.24) : rng.range(0.5, 0.66));
    const from = long ? rng.range(0.03, 0.12) : rng.range(0.1, 0.17);
    const over = long ? rng.range(0.3, 0.52) : rng.range(0.2, 0.3);
    const [ox, oz] = [Math.cos(angle), Math.sin(angle)];
    // Across the blade: near enough square to the way it leans, never edge-on to it.
    const twist = angle + Math.PI / 2 + rng.range(-0.5, 0.5);
    const [ax, az] = [Math.cos(twist), Math.sin(twist)];
    const up: readonly number[] = long ? [0, 0.38, 0.72, 1] : [0, 0.5, 1];
    const first = position.length / 3;
    up.forEach((u, ring) => {
      const out = from + over * u * u;
      const y = height * (u - 0.1 * u * u);
      const half = (BLADE_WIDE / 2) * (long ? 1 : 0.85) * (1 - u * u);
      const sides = ring === up.length - 1 ? [0] : [-1, 1];
      for (const side of sides) {
        position.push(ox * out + ax * half * side, y, oz * out + az * half * side);
        normal.push(ox * 0.45 + ax * 0.25 * side, 1, oz * 0.45 + az * 0.25 * side);
        root.push(ox * from, oz * from, u);
      }
      if (ring === 0) return;
      const a = first + (ring - 1) * 2;
      if (sides.length === 1) index.push(a, a + 1, a + 2);
      else index.push(a, a + 1, a + 2, a + 2, a + 1, a + 3);
    });
  }
  const tuft = new BufferGeometry();
  tuft.setAttribute('position', new Float32BufferAttribute(position, 3));
  tuft.setAttribute('normal', new Float32BufferAttribute(normal, 3));
  tuft.setAttribute(BLADE_ROOT, new Float32BufferAttribute(root, 3));
  tuft.setIndex(index);
  tuft.normalizeNormals();
  return tuft;
}

// ------------------------------------------------------------------- the earth

/** The earth goes at least this far out round every tuft's root and every burrow's mound, metres. */
export const EARTH_MARGIN = 0.42;
/** How sharply a tuft's share of the earth falls away: gentle enough that neighbours' run together. */
const EARTH_FALL = 3;
/** The grid the edge is found on, metres, and how far apart its corners end up. */
const EARTH_GRID = 0.3;
const EARTH_CORNER = 0.42;
/** Over the paving, metres: no lip to see or trip on, and enough that neither shows through the other. */
const EARTH_UP = 0.02;

const earthCache = new Map<number, readonly Vector2[]>();

/**
 * **The edge of the earth under the grass**, once round, floor-local.
 *
 * Each of {@link earthSeeds} adds a soft round hill to a field, and the edge is where the field has fallen to what one tuft alone has
 * at {@link EARTH_MARGIN}. So it is at least that far from every root, it is
 * smooth, it wanders as the tufts do, and hills near each other are one.
 */
export function meadowEarth(deck: number): readonly Vector2[] {
  const cached = earthCache.get(deck);
  if (cached) return cached;
  // Once round and no more: the longest edge there is.
  const longest = edgesOf(earthSeeds(deck)).reduce<Vector2[]>((best, loop) => (loop.length > best.length ? loop : best), []);
  const edge = evenly(longest, EARTH_CORNER);
  earthCache.set(deck, edge);
  return edge;
}

/** What the earth is shaped by: every tuft, every mound's rim, and the middle of every cell, so that no gap between tufts is a hole. */
export function earthSeeds(deck: number): MeadowCell[] {
  const seeds: MeadowCell[] = [...roofTufts(deck), ...roofMeadow(deck).cells];
  for (const { x, z } of roofBurrows(deck)) {
    for (let k = 0; k < 8; k += 1) {
      const way = (k / 8) * Math.PI * 2;
      seeds.push({ x: x + Math.cos(way) * BURROW_RADIUS * 0.9, z: z + Math.sin(way) * BURROW_RADIUS * 0.9 });
    }
  }
  return seeds;
}

/** Every closed edge of the field `seeds` make. Exported for the test that there is only one. */
export function edgesOf(seeds: readonly { readonly x: number; readonly z: number }[]): Vector2[][] {
  if (seeds.length === 0) return [];
  const reach = 2;
  const least = Math.exp(-EARTH_FALL * EARTH_MARGIN * EARTH_MARGIN);
  const minX = Math.min(...seeds.map((s) => s.x)) - reach;
  const minZ = Math.min(...seeds.map((s) => s.z)) - reach;
  const nx = Math.ceil((Math.max(...seeds.map((s) => s.x)) + reach - minX) / EARTH_GRID) + 1;
  const nz = Math.ceil((Math.max(...seeds.map((s) => s.z)) + reach - minZ) / EARTH_GRID) + 1;
  const field = new Float32Array(nx * nz).fill(-least);
  const round = Math.ceil(reach / EARTH_GRID);
  for (const { x, z } of seeds) {
    const ci = Math.round((x - minX) / EARTH_GRID);
    const ck = Math.round((z - minZ) / EARTH_GRID);
    for (let k = Math.max(0, ck - round); k <= Math.min(nz - 1, ck + round); k += 1) {
      for (let i = Math.max(0, ci - round); i <= Math.min(nx - 1, ci + round); i += 1) {
        const dx = minX + i * EARTH_GRID - x;
        const dz = minZ + k * EARTH_GRID - z;
        field[k * nx + i]! += Math.exp(-EARTH_FALL * (dx * dx + dz * dz));
      }
    }
  }
  // Each square is cut into two triangles, so an edge goes through one just one
  // way: in by one side and out by another, the earth always on its left.
  const next = new Map<number, number>();
  const at = new Map<number, Vector2>();
  const cross = (a: number, b: number): number => {
    const [low, high] = a < b ? [a, b] : [b, a];
    const key = low * nx * nz + high;
    if (!at.has(key)) {
      const t = field[low]! / (field[low]! - field[high]!);
      const [i, k, i2, k2] = [low % nx, Math.floor(low / nx), high % nx, Math.floor(high / nx)];
      at.set(key, new Vector2(minX + (i + (i2 - i) * t) * EARTH_GRID, minZ + (k + (k2 - k) * t) * EARTH_GRID));
    }
    return key;
  };
  const triangle = (a: number, b: number, c: number): void => {
    const corners = [a, b, c];
    const inside = corners.filter((v) => field[v]! > 0);
    if (inside.length === 0 || inside.length === 3) return;
    const lone = corners.findIndex((v) => field[v]! > 0 === (inside.length === 1));
    const [p, q, r] = [corners[lone]!, corners[(lone + 1) % 3]!, corners[(lone + 2) % 3]!];
    if (inside.length === 1) next.set(cross(p, q), cross(p, r));
    else next.set(cross(p, r), cross(p, q));
  };
  for (let k = 0; k + 1 < nz; k += 1) {
    for (let i = 0; i + 1 < nx; i += 1) {
      const v = k * nx + i;
      triangle(v, v + 1, v + nx + 1);
      triangle(v, v + nx + 1, v + nx);
    }
  }
  const loops: Vector2[][] = [];
  for (const [start] of next) {
    const loop: Vector2[] = [];
    for (let here: number | undefined = start; here !== undefined && next.has(here); ) {
      loop.push(at.get(here)!);
      const after: number = next.get(here)!;
      next.delete(here);
      here = after;
    }
    if (loop.length > 2) loops.push(loop);
  }
  return loops;
}

/** A closed edge again, with corners evenly `apart`. */
function evenly(loop: readonly Vector2[], apart: number): Vector2[] {
  const long = loop.reduce((sum, p, i) => sum + p.distanceTo(loop[(i + 1) % loop.length]!), 0);
  const many = Math.round(long / apart);
  const out: Vector2[] = [];
  let gone = 0;
  for (let i = 0; i < loop.length && out.length < many; i += 1) {
    const [a, b] = [loop[i]!, loop[(i + 1) % loop.length]!];
    const step = a.distanceTo(b);
    while (out.length < many && out.length * (long / many) <= gone + step) {
      out.push(a.clone().lerp(b, step === 0 ? 0 : (out.length * (long / many) - gone) / step));
    }
    gone += step;
  }
  return out;
}

/** The earth: one flat sheet to its {@link meadowEarth edge}. She walks on the paving it lies on. */
function buildEarth(deck: number): Mesh {
  const edge = meadowEarth(deck);
  const sheet = new BufferGeometry();
  sheet.setAttribute('position', new Float32BufferAttribute(edge.flatMap((p) => [p.x, EARTH_UP, p.y]), 3));
  sheet.setAttribute('normal', new Float32BufferAttribute(edge.flatMap(() => [0, 1, 0]), 3));
  // Wound for x and z, which from above is the other way round.
  sheet.setIndex(ShapeUtils.triangulateShape([...edge], []).flatMap(([a, b, c]) => [a!, c!, b!]));
  const earth = new Mesh(sheet, softMaterial(PALETTE.bark));
  earth.name = `castle-roof-earth-${deck}`;
  earth.castShadow = false;
  earth.receiveShadow = true;
  earth.userData[NOT_IN_SHADOW_MAP] = true;
  return earth;
}

/** Draws the long grass: the earth, and the grass on it. */
export function buildRoofMeadow(deck: number): Group | null {
  const tufts = roofTufts(deck);
  if (tufts.length === 0) return null;
  const group = new Group();
  group.name = `castle-roof-meadow-${deck}`;
  group.add(buildEarth(deck), new RoofGrass(deck, tufts, tuftGeometry()));
  return group;
}
