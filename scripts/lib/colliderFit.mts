/**
 * **What `measure-collider-fit.mts`'s documents say, one owner** — the shapes
 * of its JSON, how a solid's side is classed and how far it drifts, and the
 * per-kind worst `check:collider-fit` ratchets. Read by that check and by the
 * human report (`measure-collider-fit-report.mts`), so the number the gate
 * holds and the number a person ranks by are one number (#832).
 */
import { FOOT_HALF_WIDTH } from '../../src/world/measuredTop.ts';
import { BOUNDARY_MASONRY_SOLIDS } from '../../src/world/boundary.ts';

/**
 * **Kinds this ratchet does not hold, and what does instead** — measured by
 * `measure-collider-fit.mts` like any solid (the instrument is unchanged),
 * left out of {@link fitWorsts} and out of `check:collider-fit`'s coverage
 * count, and each announced on every run of that check (on stderr, so a
 * passing run says it too), never silently missing from it.
 *
 * - **The boundary wall's stone.** Its colliders are the convex hulls of its
 *   own drawn corners, one per stretch between two sections (`Garden.ts`'
 *   `buildWallStone`), so they match the drawing by construction —
 *   `check:boundary-wall` asserts that every collider vertex is a drawn
 *   vertex of the stone. This instrument cannot see that: it reads a solid's
 *   sides along level lines at one ankle height for the whole solid, and holds
 *   every face of a collider against a drawn face. The stone's stretches meet
 *   on mitre faces inside the wall, which nothing draws, and lean 20° and more
 *   with the planet on ground falling metres along a run, so a level line
 *   meets their undersides — both read as a solid off its drawing when it is
 *   not (#832, 15 Dec 2026: seed 15 (49.9, 68.5) read 0.22 m off a hull of its
 *   own corners). Whether she can get through it is `check:boundary-wall`'s
 *   720-bearing walk at both strides on every park.
 */
export const NOT_MEASURED_BY_FIT: Readonly<Record<string, string>> = {
  [BOUNDARY_MASONRY_SOLIDS.block]: 'not measured by collider-fit (hull of its drawn corners); solidity is check:boundary-wall',
};

/**
 * **How far a drawn top may sit off where it is measured and still be that
 * top**, metres: the drop she is still stood on, which a walk surface or a
 * solid's top is held to against its drawing.
 */
export const STEP_DOWN_ASKED = 0.1;

export interface TopFit {
  anchored: boolean;
  centre: number | null;
  lean: number;
  n: number;
  beyond: number;
  worst: number;
  worstAt: [number, number];
  mesh: string;
}
export interface SideFit {
  probes: number;
  miss: number;
  worstOut: number;
  worstIn: number;
  shift: number | null;
  shiftToPlanet: number | null;
  grow: number | null;
  lean: number | null;
  toPlanet: number | null;
  taper: number | null;
  worldLean: number | null;
  worldToPlanet: number | null;
  /** Against the collider's own lean; absent in documents written before #832's slice 1, where it equals `worldLean`. */
  relLean?: number | null;
  spread: number;
  meshes: string[];
}
export interface FitSolid {
  shape: string;
  kind: string;
  owner: string;
  moving: boolean;
  /** Part of a thing warped onto the planet: `check:collider-fit` leaves its kind out (absent in documents measured before 15 Dec 2026). */
  warped?: boolean;
  banded: boolean;
  x: number;
  z: number;
  space: string;
  tilt: number;
  sheared?: boolean;
  soft: boolean;
  height: number;
  top: TopFit | null;
  side: SideFit | null;
}
export interface FitSurface {
  label: string;
  space: string;
  x: number;
  z: number;
  tilt: number;
  reach: number;
  top: TopFit;
}
export interface FitDocument {
  seed: number;
  mutate: string;
  solids: FitSolid[];
  surfaces: FitSurface[];
}

/** Below this the planet is too level for a lean to tell plumb from leaned, degrees. */
export const TILT_FLOOR = 3;
/** A side lean below this many degrees is noise in the fit, not a lean. */
export const LEAN_FLOOR = 2;
/** A world lean within this many degrees (plus a fifth of the tilt) of the planet's tilt leans with the planet. */
export const WITH_PLANET = 3;
/** Her ankle, and her feet at a jump's apex: the band a side's drift acts over, metres. */
export const ANKLE = 0.1;
export const APEX = 1.25;

/** What a solid is called in every table and baseline key. */
export function kindOf(solid: FitSolid): string {
  return solid.kind || solid.owner || `(unnamed ${solid.shape})`;
}

/** A walk surface's name: its label, and its space where that is not the park. */
export function surfaceLabel(surface: FitSurface): string {
  return `${surface.label}${surface.space === 'garden' ? '' : ` (${surface.space.split('.')[0]})`}`;
}

/**
 * **How a solid's drawn side stands** — `with planet` (it leans as the planet
 * does there, and as she does), `plumb` (upright where the planet tilts), or
 * `other`: a shape the lean fit reads as a lean (a curved rim, a battered
 * coping). `null` with no fit.
 */
export function sideClass(solid: FitSolid): 'with planet' | 'plumb' | 'other' | null {
  const side = solid.side;
  if (!side || side.worldLean === null || side.lean === null) return null;
  if (Math.abs(side.worldLean - solid.tilt) <= WITH_PLANET + 0.2 * solid.tilt && side.lean < WITH_PLANET && side.worldLean >= LEAN_FLOOR) return 'with planet';
  if (side.worldLean < LEAN_FLOOR) return 'plumb';
  return 'other';
}

/**
 * **How far a solid's drawn side drifts off its collider across the band her
 * feet use beside it** — ankle to a jump's apex, or to its top if lower —
 * metres: the drawn side's lean against the solid's own up (`relLean`) over
 * that band. 0 for a side the fit reads as a shape rather than a lean, unless
 * the collider was registered leaning: then any lean left is a mismatch.
 */
export function sideDrift(solid: FitSolid): number {
  const side = solid.side;
  const cls = sideClass(solid);
  if (!side || cls === null) return 0;
  if (cls === 'other' && !solid.sheared) return 0;
  const lean = side.relLean ?? side.worldLean ?? 0;
  const band = Math.min(Number.isFinite(solid.height) ? Math.max(solid.height, ANKLE) : APEX, APEX) - ANKLE;
  return Math.max(0, band) * Math.tan((lean * Math.PI) / 180);
}

/** What one ratchet key measures, and the most it may read and still match what is drawn. */
export const MEASURES = {
  /** A walk surface's height against the drawn top under her: she sinks into it or stands on air. */
  surface: { threshold: STEP_DOWN_ASKED, says: 'walk surface height off its drawn top' },
  /** A solid's top against its drawn top, where that top is drawn. */
  top: { threshold: STEP_DOWN_ASKED, says: 'top off its drawn top' },
  /** A solid's side drifting off its collider between her ankle and a jump's apex. */
  side: { threshold: FOOT_HALF_WIDTH, says: 'side drift across her feet\'s band' },
  /** The drawn section's displacement from the footprint at her ankle (median over the kind). */
  place: { threshold: FOOT_HALF_WIDTH, says: 'median placement off the footprint' },
  /**
   * The same, of the kind's **worst single solid**: one misplaced collider
   * among hundreds of its kind moves no median, and is caught here (#834
   * review: one crate of 288 moved 0.15 m passed).
   */
  placeOne: { threshold: FOOT_HALF_WIDTH, says: "one solid's placement off its footprint (the kind's worst)" },
} as const;
export type Measure = keyof typeof MEASURES;

/** One key's worst, and where it was seen. */
export interface FitWorst {
  value: number;
  where: string;
}

/** `measure|name` — a kind, or a walk surface's label. */
export function fitKey(measure: Measure, name: string): string {
  return `${measure}|${name}`;
}

/**
 * **The worst each kind (and each walk surface) reads, over every document** —
 * the numbers `check:collider-fit` holds. Tops of soft-topped kinds
 * (`SOFT_TOPPED`: foliage over a collider by a ruling) are not counted; a top
 * with no drawn top found near its middle is not measured at all (the coverage
 * line says how many).
 */
export function fitWorsts(docs: readonly FitDocument[]): Map<string, FitWorst> {
  const worst = new Map<string, FitWorst>();
  const note = (key: string, value: number, where: string): void => {
    const was = worst.get(key);
    if (!was || value > was.value) worst.set(key, { value, where });
  };
  const at = (seed: number, x: number, z: number): string => `seed ${seed} (${x.toFixed(1)}, ${z.toFixed(1)})`;
  const shifts = new Map<string, { shift: number; where: string }[]>();
  for (const doc of docs) {
    for (const surface of doc.surfaces) {
      if (!surface.top.anchored) continue;
      note(fitKey('surface', surfaceLabel(surface)), Math.abs(surface.top.worst), at(doc.seed, surface.top.worstAt[0], surface.top.worstAt[1]));
    }
    for (const solid of doc.solids) {
      const kind = kindOf(solid);
      if (kind in NOT_MEASURED_BY_FIT) continue;
      if (solid.top?.anchored && !solid.soft) note(fitKey('top', kind), Math.abs(solid.top.worst), at(doc.seed, solid.top.worstAt[0], solid.top.worstAt[1]));
      const drift = sideDrift(solid);
      if (drift > 0) note(fitKey('side', kind), drift, at(doc.seed, solid.x, solid.z));
      if (solid.side?.shift !== null && solid.side?.shift !== undefined) {
        const list = shifts.get(kind) ?? [];
        list.push({ shift: solid.side.shift, where: at(doc.seed, solid.x, solid.z) });
        shifts.set(kind, list);
        note(fitKey('placeOne', kind), Math.abs(solid.side.shift), at(doc.seed, solid.x, solid.z));
      }
    }
  }
  for (const [kind, list] of shifts) {
    const sorted = [...list].sort((a, b) => a.shift - b.shift);
    const middle = sorted[Math.floor(sorted.length / 2)]!;
    note(fitKey('place', kind), middle.shift, `median of ${sorted.length}, e.g. ${middle.where}`);
  }
  return worst;
}

/** How much worse than its baseline a key may read before it is a regression, metres: a mesh moved by a hair is not a new mismatch. */
export const RATCHET_SLACK = 0.02;
