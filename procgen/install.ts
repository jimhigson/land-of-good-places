/**
 * **Plugs the build-time park solver into the game's modules** — the only
 * caller of `installParkSolver` (`src/world/prebuilt/solverPort.ts`).
 *
 * Node scripts load it lazily through `scripts/ts-extension-resolver-register.mjs`;
 * a test that builds a park imports it after pinning its seed
 * (`test/procgen/parkFacts.ts`). The game as delivered never reaches it.
 */
import { installParkSolver } from '../src/world/prebuilt/solverPort';
// Installs the boundary's own solver on import (see that module).
import './world/boundaryRadii';
import { createPlanSolver } from './world/planSolver';
import { solveWorldPhase } from './world/worldPhaseSolver';
import { recordBuilt, searchBridgeFootprints } from './world/builtDecisions';
import { planSlideLegs } from './world/slide/legs';
import { planCruiserPylons } from './world/coaster/pylons';
import { planCruiserStation } from './world/coaster/station';
import { layLawnFills } from './world/lawnFills';
import { buriedKerb } from './world/kerbCover';

installParkSolver({
  buriedKerb,
  plan: createPlanSolver,
  worldPhase: solveWorldPhase,
  desirePaths: (view) => layLawnFills(view.relay),
  bridgeFootprints: searchBridgeFootprints,
  slideLegs: (points, isClear) => recordBuilt('slideLegs', planSlideLegs(points, isClear)),
  cruiserStation: (route, arrive, cartHalfWidth, world, plot, leave) => recordBuilt('cruiserStation', planCruiserStation(route, arrive, cartHalfWidth, world, plot, leave)),
  cruiserPylons: (route, isClear, clearTreesNear) => recordBuilt('pylons', planCruiserPylons(route, isClear, clearTreesNear)),
});
