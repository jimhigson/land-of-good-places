/**
 * **`check:stall-accommodate`, as a function** — one owner, asked by the script
 * and by the root acceptance loop (`scripts/park-attempt.mts`), which restarts
 * on the clauses the park's layout decides (a booth has room to step aside; a
 * moved counter can still be stood at and walked to) and stops on a void. Why
 * it lays a synthetic claim across a booth is the script's header.
 *
 * It takes a **builder**: it moves booths, so it is handed a fresh World.
 */
import type { HeadlessPark } from '../park-harness.mts';
import { NavGrid, MAX_ROUTE_WAYPOINTS } from '../../src/world/NavGrid.ts';
import { PLAYER_RADIUS } from '../../src/core/constants.ts';
import { PLAYER_PUT_DOWN } from '../../src/entities/Player.ts';
import { GARDEN_PLAY_BOUNDARY } from '../../src/world/boundary.ts';
import { KID_HEIGHT } from '../../src/art/models/kidHeight.ts';
import { terrainHeight } from '../../src/world/terrain.ts';
import { ENTRANCE_PLAYER_X, ENTRANCE_PLAYER_Z } from '../../src/world/entrance/layout.ts';
import { worldSolveStallBuilder } from '../../procgen/world/worldPhaseSolver.ts';
import { resumedStallBuilder } from '../../procgen/world/stallBuilder.ts';
import { offeredParkFile } from '../../src/world/prebuilt/parkFileStore.ts';
import { isRefusal } from '../../procgen/boot/featureBuilder.ts';
import { shapesOverlap, type Claim } from '../../src/boot/groundClaims.ts';
import { boothBoxFor } from '../../src/minigames/boothFootprint.ts';
import {
  KEEB_HOUSE_ARCH_FRONT_Z,
  KEEB_HOUSE_DOME_RADIUS,
  KEEB_HOUSE_DOOR_Z,
  KEEB_HOUSE_RING_RADIUS,
} from '../../src/world/keebHouse/dimensions.ts';
import {
  STALL_PLACEMENTS,
  STALL_STANDS_BY_ID,
  setStallShift,
  stallShift,
} from '../../src/minigames/stallPlacement.ts';
import type { ClauseKind } from './checkScope.mts';


/**
 * How far inside its claim a booth's own walls stand, metres, where they are not on
 * its outline. Keeb-Kerb's house is claimed out to its low ring of stone, which is a
 * step and not a wall; its dome stands inside that, and its door back in its arch.
 */
const WALL_SET_BACK: Readonly<Record<string, number>> = {
  keebHouse: Math.max(KEEB_HOUSE_RING_RADIUS - KEEB_HOUSE_DOME_RADIUS, KEEB_HOUSE_ARCH_FRONT_Z - KEEB_HOUSE_DOOR_Z),
};

/** The stalls whose own class stands them, once, where the layout says. */
const FIXED: readonly string[] = ['facePaint', 'keychain', 'chips'];

export interface SimFindings {
  /** The instrument could not measure — a void, never a restart. */
  readonly voids: readonly string[];
  /** Failed clauses a park's own decisions set. */
  readonly decisions: readonly string[];
  /** Failed clauses of code, the same on every park. */
  readonly code: readonly string[];
  /** The transcript lines the script prints. */
  readonly notes: readonly string[];
}

export async function stallAccommodate(
  build: () => HeadlessPark,
  options: { readonly quiet?: boolean; readonly clauses?: 'all' | 'decisions' } = {},
): Promise<SimFindings> {
  const quiet = options.quiet ?? false;
  const all = (options.clauses ?? 'all') === 'all';
  void all;
  let lastError = '';
  const log = (...parts: unknown[]): void => {
    if (!quiet) console.log(...parts);
  };
  const err = (...parts: unknown[]): void => {
    lastError = parts.map(String).join(' ');
    if (!quiet) console.error(...parts);
  };
  const write = (text: string): void => {
    if (!quiet) process.stderr.write(text);
  };
  // The booths this moves are recorded in a module-level table every later
  // World reads (`stallPlacement.ts`): put it back as it was before returning,
  // so a World built after this one is the park a fresh process builds.
  const shiftsBefore = Object.keys(STALL_PLACEMENTS).map((id) => [id, stallShift(id)] as const);
  const restoreShifts = (): void => {
    for (const [id, [dx, dz]] of shiftsBefore) setStallShift(id, dx, dz);
  };
  try {
    const decisions: string[] = [];
    const code: string[] = [];
    const notes: string[] = [];
    /**
     * One failed clause. `decision` where the park's own layout decides it —
     * whether any booth has room to step aside, and whether a moved counter can
     * still be stood at and walked to; `code` (the default) where it is the
     * mechanism itself — claims, colliders and the refusal path, the same on every
     * park.
     */
    const fail = (message: string, kind: ClauseKind = 'code'): void => {
      (kind === 'decision' ? decisions : code).push(message);
      log(`FAIL  ${message}${kind === 'code' ? ' (code)' : ''}`);
    };
    const pass = (message: string): void => {
      log(`ok    ${message}`);
    };
    /** The instrument cannot measure: thrown, so a helper deep in the check can stop it. */
    class Void extends Error {}
    const die = (message: string): never => {
      log(`VOID  ${message}`);
      throw new Void(message);
    };

    const seed = process.env['LGP_SEED'] ?? 'canonical';
    const { world, scene, lawn } = build();
    const physics = world.physics;
    const claims = world.groundClaims;

    log(`check:stall-accommodate — seed ${seed}`);

    // --------------------------------------------------------------- instrument

    const routeBuffer = new Float32Array(MAX_ROUTE_WAYPOINTS * 2);
    /**
     * The real nav lattice, built the way `check:park` and `Game` build one, so
     * "reachable" here means what it means in play. Rebuilt from scratch whenever
     * the world has changed under it — a lattice is a snapshot of the colliders it
     * was made over, and a booth that moved makes the old one a description of a
     * park that no longer exists.
     */
    function reachabilityFromEntrance(): (x: number, z: number) => boolean {
      const grid = new NavGrid(world.physics, PLAYER_PUT_DOWN, GARDEN_PLAY_BOUNDARY, world.routeConnectors);
      return (x: number, z: number): boolean => {
        const count = grid.findRoute(
          ENTRANCE_PLAYER_X,
          ENTRANCE_PLAYER_Z,
          lawn(ENTRANCE_PLAYER_X, ENTRANCE_PLAYER_Z),
          x,
          z,
          lawn(x, z),
          routeBuffer,
        );
        if (count === 0) return false;
        const endX = routeBuffer[(count - 1) * 2] ?? Infinity;
        const endZ = routeBuffer[(count - 1) * 2 + 1] ?? Infinity;
        return Math.hypot(endX - x, endZ - z) < 1.5;
      };
    }

    // ------------------------------------------------- CONTROL, before anything

    {
      const reachable = reachabilityFromEntrance();
      // Known yes: the spot the entrance itself stands a child on.
      if (!reachable(ENTRANCE_PLAYER_X, ENTRANCE_PLAYER_Z)) {
        die(
          'the reachability instrument says the park entrance cannot reach itself — it is measuring ' +
            'something other than what a child can walk to, and every answer below would be worthless',
        );
      }
      // Known no: a spot far outside the boundary wall, where no child can stand.
      const outside = 400;
      if (reachable(outside, outside)) {
        die(
          `the reachability instrument says (${outside}, ${outside}) — hundreds of metres outside the ` +
            'park — is reachable from the entrance. It cannot say no, so its yes means nothing',
        );
      }
      pass('control: the reachability instrument says yes to the entrance and no to 400 m outside the park');
    }

    // ------------------------------------------------------- the booth to drive

    // **Searched or hydrated, the same builder class.** A searched park hands
    // over the very builder its world phase drove. A park hydrated from its
    // file (`validate:parks`, every checked-in park) drove none, so the stalls
    // builder is resumed over the hydrated park's own collision world, registry
    // and booths, with the booths its registry holds already committed
    // (`resumedStallBuilder`) — what lets this be asked of a checked-in park
    // without solving it again. Which one was measured is said on every run.
    const hydrated = offeredParkFile() !== null;
    const builder = hydrated
      ? resumedStallBuilder(physics, claims, (id) => world.stalls.boothPlacement(id))
      : worldSolveStallBuilder();
    if (!builder || !builder.accommodate) {
      die(
        hydrated
          ? "the hydrated park's registry holds no stalls ledger to resume a builder over — nothing to prove"
          : 'the world phase exposed no stalls builder with an accommodate — nothing to prove',
      );
    }
    write(
      `  check:stall-accommodate seed ${seed}: driving ${hydrated ? 'a stalls builder resumed over the park hydrated from its file' : 'the stalls builder the world phase searched with'}\n`,
    );
    const accommodate = builder.accommodate.bind(builder);

    /** Where a booth's prop is actually drawn, off the scene graph. */
    function drawnAt(id: string): { x: number; z: number } {
      const names: Record<string, string> = { facePaint: 'facePaintStall', keychain: 'keychainShop', chips: 'chipStall' };
      const group = scene.getObjectByName(names[id] ?? `stall:${id}`);
      if (!group) die(`no scene group for stall '${id}' — the park did not build the booth`);
      group.updateMatrixWorld(true);
      const m = group.matrixWorld.elements;
      return { x: m[12] as number, z: m[14] as number };
    }

    /** This booth's four wall claims, found in the registry by where it is drawn. */
    function wallClaimsOf(id: string): { claim: Claim; index: number }[] {
      const box = boothBoxFor(id);
      const at = drawnAt(id);
      const reach = Math.hypot(box.halfWidth, Math.max(box.front, -box.back)) + 1e-3;
      const out: { claim: Claim; index: number }[] = [];
      claims.claimsOf('stalls').forEach((claim, index) => {
        const shape = claim.shape;
        if (claim.kind !== 'footprint' || shape.shape !== 'capsule') return;
        const midX = (shape.x1 + shape.x2) / 2;
        const midZ = (shape.z1 + shape.z2) / 2;
        if (Math.hypot(midX - at.x, midZ - at.z) <= reach) out.push({ claim, index });
      });
      return out;
    }

    /** How many solids the booths have in the physics world (made from their drawn parts). */
    function wallCount(): number {
      physics.flush();
      let count = 0;
      physics.world.forEachCollider((c) => {
        if (physics.infoOf(c)?.owner === 'booth') count += 1;
      });
      return count;
    }

    /**
     * Is the booth solid where this wall claim says it is: a booth's own
     * physics solid (made from its drawing) in a column the claim's width,
     * a child's height tall, on the middle of the claim — or as far in from it
     * as this booth's walls stand ({@link WALL_SET_BACK})?
     */
    function hasMatchingCollider(id: string, claim: Claim): boolean {
      const shape = claim.shape;
      if (shape.shape !== 'capsule') return false;
      const x = (shape.x1 + shape.x2) / 2;
      const z = (shape.z1 + shape.z2) / 2;
      const near = physics.groundBlockers(x, z, shape.halfWidth + (WALL_SET_BACK[id] ?? 0), KID_HEIGHT) ?? [];
      return near.some((c) => physics.infoOf(c)?.owner === 'booth');
    }

    /**
     * The claim a refused feature would hand over: a lamp-sized disc sitting on the
     * middle of this booth's front wall. Nothing about it is special — it is the
     * shape of every `keepClearOf` the driver passes.
     */
    function askerClaimOn(wall: Claim): Claim {
      const shape = wall.shape as { x1: number; z1: number; x2: number; z2: number };
      return {
        kind: 'footprint',
        shape: { shape: 'disc', x: (shape.x1 + shape.x2) / 2, z: (shape.z1 + shape.z2) / 2, radius: 0.5 },
      };
    }

    // The five mini-game booths are the ones that move; {@link FIXED}
    // are built from world coordinates in too many places and answer "no" by
    // design, which clause 5 below covers.
    //
    // **Every one of the five is asked, not just the first that says yes.** The
    // first cut stopped at the first booth that moved, which meant the ferris
    // kiosk — the one booth placed by relation to the wheel rather than on a plot
    // of its own, and so the one whose spur end is found by a different route —
    // was never exercised at all. Asking all five also reaches the branch where a
    // booth tries every ring and refuses, which is the one place a booth could be
    // left with its mesh and its colliders apart.
    const movableIds = Object.keys(STALL_PLACEMENTS).filter((id) => !FIXED.includes(id));

    let proved = false;
    let movedCount = 0;
    let refusedAfterSearch = 0;
    for (const id of movableIds) {
      const before = drawnAt(id);
      const mine = wallClaimsOf(id);
      if (mine.length !== 4) {
        fail(`'${id}': the registry holds ${mine.length} wall claims where it is drawn, not 4`);
        continue;
      }
      const front = mine[0] as { claim: Claim; index: number };
      const asker = askerClaimOn(front.claim);
      const wallsBefore = wallCount();

      const outcome = accommodate(front.index, 1, [asker]);
      if (isRefusal(outcome)) {
        refusedAfterSearch += 1;
        log(`      '${id}' refused: ${outcome.reason}`);
        // A refusal must leave the booth exactly as it was — clause 5, run here
        // because a refusal is what we have in hand.
        const after = drawnAt(id);
        const moved = Math.hypot(after.x - before.x, after.z - before.z);
        if (moved > 1e-6) {
          fail(`'${id}' refused to move and moved ${moved.toFixed(3)} m anyway`);
        } else if (wallCount() !== wallsBefore) {
          fail(
            `'${id}' refused to move and the booths went from ${wallsBefore} solids to ${wallCount()} — ` +
              'its solids were taken out and not put back',
          );
        } else if (!mine.every(({ claim }) => hasMatchingCollider(id, claim))) {
          fail(`'${id}' refused to move and one of its original walls is no longer solid`);
        } else {
          pass(`'${id}' refused and is exactly where it was: ${wallsBefore} booth solids, all four sides still solid`);
        }
        continue;
      }

      // The driver commits the returned increment into the section it moved.
      const section = claims.sectionOfClaim('stalls', front.index);
      claims.commitSection('stalls', section, { claims: outcome.claims });

      const after = drawnAt(id);
      const shift = Math.hypot(after.x - before.x, after.z - before.z);
      if (shift <= 1e-6) {
        fail(`'${id}' returned an increment but its prop is still at (${before.x.toFixed(2)}, ${before.z.toFixed(2)})`);
        continue;
      }
      pass(
        `'${id}' stepped aside ${shift.toFixed(2)} m: (${before.x.toFixed(2)}, ${before.z.toFixed(2)}) → ` +
          `(${after.x.toFixed(2)}, ${after.z.toFixed(2)}) — ${outcome.label ?? ''}`,
      );

      // 2. it actually cleared the thing it was asked to clear
      const stillFouling = outcome.claims.filter((claim) => shapesOverlap(claim.shape, asker.shape));
      if (stillFouling.length > 0) {
        fail(`'${id}' moved but ${stillFouling.length} of its claims still sit on the claim it was asked to clear`);
      } else {
        pass(`'${id}' is clear of the asker's claim it was refused against`);
      }

      // 3. mesh, collider and claim moved together
      const nowWalls = outcome.claims.filter((claim) => claim.kind === 'footprint');
      const unsolid = nowWalls.filter((claim) => !hasMatchingCollider(id, claim));
      if (unsolid.length > 0) {
        fail(`'${id}' moved and ${unsolid.length} of its four new sides have no solid under them — drawn but not solid`);
      } else {
        pass(`'${id}': all ${nowWalls.length} new wall claims have the booth's own solid under them`);
      }
      if (wallCount() !== wallsBefore) {
        fail(`'${id}' moved and the booths went from ${wallsBefore} solids to ${wallCount()} — not taken back and remade one for one`);
      } else {
        pass(`'${id}': the booths still have ${wallsBefore} solids — the old ones were taken back`);
      }
      const claimedNear = wallClaimsOf(id);
      if (claimedNear.length !== 4) {
        fail(`'${id}' moved and the registry holds ${claimedNear.length} wall claims where it is now drawn, not 4`);
      } else {
        pass(`'${id}': the registry describes the booth at its new spot`);
      }

      // 4a. room to stand at the new counter, now; the walk to it is asked once
      // at the end, over the world every booth has finished moving in.
      const stand = STALL_STANDS_BY_ID.get(id);
      if (!stand) {
        fail(`'${id}' moved and has no stand point at all`, 'decision');
      } else if (physics.standingSpot({ radius: PLAYER_RADIUS, height: KID_HEIGHT }, stand.x, terrainHeight(stand.x, stand.z), stand.z, 0, { people: false }) === null) {
        fail(
          `'${id}' moved and its stand point (${stand.x.toFixed(2)}, ${stand.z.toFixed(2)}) has no room ` +
            `for a ${PLAYER_RADIUS} m body`,
          'decision',
        );
      } else {
        pass(`'${id}': its counter at (${stand.x.toFixed(2)}, ${stand.z.toFixed(2)}) has room to stand`);
      }
      movedCount += 1;
      proved = true;
    }

    if (!proved) {
      fail(
        'no booth in the park would step aside for a claim laid across its own counter — the ' +
          'mechanism is unexercised, so nothing above proves it works',
        'decision',
      );
    }

    // 4b. **Every stall's counter is still walkable to**, on one lattice rebuilt
    // over the world as all the moves left it — not per booth, because a lattice
    // is a snapshot and the interesting question is the finished park.
    {
      const reachable = reachabilityFromEntrance();
      const ids = Object.keys(STALL_PLACEMENTS);
      // Counted, not assumed: the summary line below may only claim the counters
      // it actually reached. It used to be printed unconditionally after the loop,
      // so a run with a stranded counter said both "FAIL … can no longer be walked
      // to" and "ok every one of the 8 counters is still walkable" — a green line
      // claiming cover it had not got, which is the fault CLAUDE.md gives a whole
      // section to.
      let walkable = 0;
      for (const id of ids) {
        const stand = STALL_STANDS_BY_ID.get(id);
        if (!stand) {
          fail(`'${id}' has no stand point at all`);
          continue;
        }
        if (reachable(stand.x, stand.z)) {
          walkable += 1;
          continue;
        }
        fail(
          `'${id}': its counter at (${stand.x.toFixed(2)}, ${stand.z.toFixed(2)}) can no longer be ` +
            'walked to from the park entrance after the booths moved',
          'decision',
        );
      }
      if (walkable === ids.length) {
        pass(
          `every one of the ${ids.length} counters is still walkable to from the entrance with ` +
            `${movedCount} booth(s) moved`,
        );
      } else {
        log(`      ${walkable} of ${ids.length} counters are still walkable to from the entrance`);
      }
    }

    // **Coverage, said out loud on every run** — CLAUDE.md: a check that stops
    // covering something must say so, on stderr, where a passing run still shows
    // it. `refusedAfterSearch` is the branch where a booth tried every ring, found
    // nothing and put itself back; it is the one place a booth could be left with
    // its mesh and its colliders apart, so a run where it never fired must not
    // read as though it proved that path.
    write(
      `  check:stall-accommodate seed ${seed}: ${movedCount} of ${movableIds.length} movable booths ` +
        `stepped aside; ${refusedAfterSearch} exhausted every ring and restored itself` +
        (refusedAfterSearch === 0
          ? ' — so the EXHAUSTED-SEARCH RESTORE PATH WAS NOT EXERCISED by this run, and nothing above ' +
            'covers it. It needs a test of its own.'
          : '.') +
        '\n',
    );

    // ------------------------------------------- clause 5: the ones that say no

    for (const id of FIXED) {
      const mine = wallClaimsOf(id);
      if (mine.length !== 4) {
        fail(`'${id}': the registry holds ${mine.length} wall claims where it is drawn, not 4`);
        continue;
      }
      const before = drawnAt(id);
      const wallsBefore = wallCount();
      const outcome = accommodate((mine[0] as { index: number }).index, 1, [askerClaimOn((mine[0] as { claim: Claim }).claim)]);
      const after = drawnAt(id);
      if (!isRefusal(outcome)) {
        fail(`'${id}' says it does not move and then moved`);
      } else if (Math.hypot(after.x - before.x, after.z - before.z) > 1e-6 || wallCount() !== wallsBefore) {
        fail(`'${id}' refused and something about it changed anyway`);
      } else {
        pass(`'${id}' refuses and stays put: ${outcome.reason}`);
      }
    }
    return { voids: [], decisions, code, notes };
  } catch (error) {
    if (error instanceof Error && error.constructor.name === 'Void') {
      return { voids: [error.message], decisions: [], code: [], notes: [] };
    }
    throw error;
  } finally {
    restoreShifts();
  }
}
