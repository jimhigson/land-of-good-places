/**
 * **She walks off every low solid in the park, and is never left wedged.**
 *
 * Issue #816. A child standing on a knee-high garden fence walked off it on a
 * slant, kept walking as she fell, and once her feet were a step under the
 * fence's top the fence began to hold her and pushed her off its face — into
 * a slot between it and two bushes 0.86 m wide, against her 1.24 m. She came
 * down 0.11 m inside both bushes (seed 9; 0.29 m on seed 11), stood there half
 * a second, and the wedge rescue snapped her 2.8 m away. `dropWedges` promises
 * she stays on the edge of a top over a crack she does not fit; it asked only
 * the column where she stepped off, which was clear.
 *
 * `check:solids-park` saw it, but its census runs on one seed in CI and only
 * from tops she reached. This asks the same question of every park, from
 * every solid she can stand on whose top is within her jump of the ground at
 * its middle — a fence, a bush, a post, a rim, a bench — in the game's own
 * movement (`SimPlayer`, `Player`'s copy name for name):
 *
 * - from just inside its edge, at points round its outline (`outline`, the
 *   census's own) where she stands on it and fits, she walks straight out
 *   along the outline's ray for 1.2 s at a walk — the census's walk-off —
 *   until she has come down, then lets go;
 * - **no wedge rescue**: never on her feet `WEDGE_DEPTH` deep in something for
 *   `WEDGE_SECONDS` — the rescue's own measure and its own wait
 *   (`standing.ts`), so a count here is a count of times the game would have
 *   snapped her somewhere;
 * - **no wedged landing**: where she settles, she is not wedged.
 *
 * Measured on the built park, never on the rule that is meant to hold.
 */
import { Vector3 } from 'three';
import type { CollisionWorld, SolidView } from '../../src/world/Collision.ts';
import { JUMP_CLEARANCE_GRACE } from '../../src/world/Collision.ts';
import { WEDGE_DEPTH, WEDGE_SECONDS, standingHeight, wedgeDepth } from '../../src/world/standing.ts';
import { SPACE_GARDEN, spaceAt } from '../../src/world/spaces.ts';
import { JUMP_APEX_HEIGHT, SimPlayer, playerHopProbe } from '../playerSim.mts';
import { outline } from './solidReach.mts';

/** One walk-off that ended badly: where she set off, which way, and where it left her. */
export interface WalkOffFault {
  /** The solid she walked off, by kind (or owner). */
  readonly kind: string;
  readonly from: { readonly x: number; readonly y: number; readonly z: number };
  readonly bearing: { readonly x: number; readonly z: number };
  /** Where she was when it was judged: the rescue's moment, or where she settled. */
  readonly at: { readonly x: number; readonly y: number; readonly z: number };
  /** How deep she was wedged there, metres (`wedgeDepth`). */
  readonly depth: number;
  /** Seconds since she set off. */
  readonly after: number;
}

export interface WalkOffSweep {
  /** The low solids walked off, by kind, and how many walk-offs each kind gave. */
  readonly byKind: ReadonlyMap<string, { solids: number; walks: number }>;
  readonly solids: number;
  readonly walks: number;
  /** Walk-offs that left the top and came down lower. */
  readonly cameDown: number;
  /** Walk-offs that ended still on the top (held at its edge, or it had no drop there). */
  readonly stayedOn: number;
  /** Every time the game's wedge rescue would have fired. */
  readonly rescues: readonly WalkOffFault[];
  /** Every walk-off that settled wedged. */
  readonly wedged: readonly WalkOffFault[];
  /** Low solids deliberately not walked off, by kind: how many, and why. */
  readonly notWalked: ReadonlyMap<string, { solids: number; why: string }>;
  /**
   * Points round an outline not walked off because she does not fit standing
   * there — wedged before she takes a step, so nothing a walk-off does is the
   * walk-off's fault (a booth's counter between its own side panels). Whether
   * she can get there at all is `check:solids`' census's question.
   */
  readonly unfitStarts: number;
  readonly ms: number;
}

/** Seconds she walks out: the census's walk-off. */
const WALK_SECONDS = 1.2;
/** Seconds she stands after coming down: past the rescue's wait, with a margin of frames. */
const SETTLE_SECONDS = WEDGE_SECONDS + 0.25;
/** Outline spacing, metres: the census's drop stage. */
const SPACING = 0.8;

/**
 * Low solids not walked off, each with its reason — handed back in
 * {@link WalkOffSweep.notWalked}, for the caller to say on every run.
 */
const NOT_WALKED_WHY: Readonly<Record<string, string>> = {
  'boundary wall': "the park's own edge: off its outer face is out of the park, `check:solids` clause 7's question",
};

/**
 * Is `solid` a low solid of the park's garden — one she can climb onto from
 * the ground beside it, so one she may be standing on to walk off? Its top
 * within her jump (and the clearance grace) of the ground at its middle,
 * standing out of the ground, finite, and not moving (the train has its own
 * clause in `check:solids`).
 */
function isLowSolid(solid: SolidView, sample: (x: number, z: number, y: number) => number): boolean {
  if (solid.moving) return false;
  if (spaceAt(solid.centreX, solid.centreZ) !== SPACE_GARDEN) return false;
  const top = solid.topAt(solid.centreX, solid.centreZ);
  if (!Number.isFinite(top)) return false;
  const rise = top - sample(solid.centreX, solid.centreZ, top);
  return rise > 0.05 && rise <= JUMP_APEX_HEIGHT + JUMP_CLEARANCE_GRACE;
}

const probe = new Vector3();

/** One walk-off's outcome, for a measuring rig comparing two builds walk for walk. */
export interface WalkOffOutcome {
  readonly kind: string;
  readonly from: { readonly x: number; readonly y: number; readonly z: number };
  readonly bearing: { readonly x: number; readonly z: number };
  readonly end: { readonly x: number; readonly y: number; readonly z: number };
  readonly cameDown: boolean;
  readonly rescued: boolean;
}

export function sweepWalkOffs(
  collision: CollisionWorld,
  sample: (x: number, z: number, y: number) => number,
  fps = 60,
  onWalk?: (outcome: WalkOffOutcome) => void,
): WalkOffSweep {
  const t0 = performance.now();
  const dt = 1 / fps;
  const walkFrames = Math.ceil(WALK_SECONDS / dt);
  const settleFrames = Math.ceil(SETTLE_SECONDS / dt);
  const rescueFrames = Math.ceil(WEDGE_SECONDS / dt);
  const hop = playerHopProbe(collision);
  const solids: SolidView[] = [];
  const notWalked = new Map<string, { solids: number; why: string }>();
  collision.forEachSolid((solid) => {
    if (!isLowSolid(solid, sample)) return;
    const why = NOT_WALKED_WHY[solid.kind];
    if (why === undefined) {
      solids.push(solid);
      return;
    }
    const entry = notWalked.get(solid.kind);
    if (entry) entry.solids += 1;
    else notWalked.set(solid.kind, { solids: 1, why });
  });
  const byKind = new Map<string, { solids: number; walks: number }>();
  const rescues: WalkOffFault[] = [];
  const wedged: WalkOffFault[] = [];
  let walks = 0;
  let cameDown = 0;
  let stayedOn = 0;
  let unfitStarts = 0;
  for (const source of solids) {
    const kind = source.kind || source.owner || 'a solid';
    let entry = byKind.get(kind);
    if (!entry) byKind.set(kind, (entry = { solids: 0, walks: 0 }));
    entry.solids += 1;
    for (const o of outline(source, SPACING)) {
      // From just inside its edge, where she really stands on it — as the
      // census's `walkOff` sets off.
      const x = o.x - o.nx * 0.1;
      const z = o.z - o.nz * 0.1;
      const top = source.topAt(x, z);
      if (!source.standsAt(x, z) || Math.abs(standingHeight(sample(x, z, top), collision, x, z, top) - top) > 0.05) continue;
      // Somewhere she fits standing: wedged already, a walk-off asks nothing.
      if (wedgeDepth(collision, probe.set(x, top, z), top) > WEDGE_DEPTH) {
        unfitStarts += 1;
        continue;
      }
      walks += 1;
      entry.walks += 1;
      const sim = new SimPlayer(collision, { ground: sample, hopProbe: hop });
      sim.position.set(x, top, z);
      sim.previousPosition.copy(sim.position);
      sim.groundHeight = top;
      sim.groundY = top;
      const fault = (frame: number, depth: number): WalkOffFault => ({
        kind,
        from: { x, y: top, z },
        bearing: { x: o.nx, z: o.nz },
        at: { x: sim.position.x, y: sim.groundHeight, z: sim.position.z },
        depth,
        after: (frame + 1) * dt,
      });
      let fell = false;
      let landedAt = -1;
      let wedgedFrames = 0;
      let rescued = false;
      for (let frame = 0; frame < walkFrames + settleFrames; frame += 1) {
        const walking = frame < walkFrames && landedAt < 0;
        const was = sim.airborne;
        sim.step(dt, walking ? o.nx : 0, walking ? o.nz : 0, false);
        if (sim.airborne) fell = true;
        else if (fell && (was || landedAt < 0)) landedAt = frame;
        // The rescue's own question, on her feet, every frame.
        const depth = sim.airborne ? 0 : wedgeDepth(collision, probe.set(sim.position.x, sim.position.y, sim.position.z), sim.groundHeight);
        wedgedFrames = depth > WEDGE_DEPTH ? wedgedFrames + 1 : 0;
        if (!rescued && wedgedFrames >= rescueFrames) {
          rescued = true;
          rescues.push(fault(frame, depth));
        }
        if (landedAt >= 0 && frame >= landedAt + settleFrames) break;
        if (!walking && landedAt < 0 && !sim.airborne && frame >= walkFrames + settleFrames - 1) break;
      }
      const here = source.topAt(sim.position.x, sim.position.z);
      const onIt = source.depthAt(sim.position.x, sim.position.z) >= -0.05 && Math.abs(sim.groundHeight - here) < 0.05;
      const down = !(onIt || !(sim.groundHeight < Math.min(top, here) - 0.05));
      if (down) cameDown += 1;
      else stayedOn += 1;
      onWalk?.({
        kind,
        from: { x, y: top, z },
        bearing: { x: o.nx, z: o.nz },
        end: { x: sim.position.x, y: sim.groundHeight, z: sim.position.z },
        cameDown: down,
        rescued,
      });
      if (!sim.airborne) {
        const depth = wedgeDepth(collision, probe.set(sim.position.x, sim.position.y, sim.position.z), sim.groundHeight);
        if (depth > WEDGE_DEPTH) wedged.push(fault(walkFrames + settleFrames - 1, depth));
      }
    }
  }
  return { byKind, solids: solids.length, walks, cameDown, stayedOn, rescues, wedged, notWalked, unfitStarts, ms: performance.now() - t0 };
}
