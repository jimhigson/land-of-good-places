// First, before anything evaluates a Math function: see core/deterministicMath.ts.
import './core/installDeterministicMath';
// The game's styles, here and not only in main.ts: the update gate and the
// park-unavailable card are shown by this module when main never loads.
import './style.css';
import { startScreenLoop } from './core/input/screenLoop';
import { installCursors } from './game/pointer/cursors';
import { setupUpdateGate } from './updateGateSetup';
import { pathThisBuildAnswers } from './deepLinkPaths';
import { loadFarShapes } from './boot/farShapesFile';
import { loadingStep } from './boot/loadingBar';
import { loadPrebuiltPark } from './boot/prebuiltPark';
import { takeCrash } from './core/blackBox';
import { showBootFailure } from './ui/bootFailure';
import { showProblem } from './ui/ProblemScreen';
import { parkFileMissingReason } from './world/prebuilt/parkFileStore';
import { ParkUnavailable } from './world/prebuilt/parkUnavailable';
import { parkSeedAsked } from './world/parkSeedPool';

/**
 * **The page's entry: updates first, then the park's file, then the game.**
 *
 * 1. The update gate, before anything that can fail — a new version of the
 *    code must reach the family even on the day this version cannot open its
 *    park (`updateGateSetup.ts`). It also asks the server whether this build
 *    is still the current one, and **the game does not start until it has an
 *    answer** — bounded, and in parallel with the park file below. When a
 *    newer build is on its way, the gate goes up and this boot waits for it
 *    rather than starting a park she would be pulled out of; past the bounds
 *    she gets this one (issue #341, and Jim's iPhone on 15 Nov 2026).
 * 2. The park's file (`boot/prebuiltPark.ts`, `docs/design/PREBUILT-PARKS.md`),
 *    **before** the game's modules load: several of them ask about the park —
 *    its edge, its ring road — at module scope, and the game has no solver, so
 *    the only answer is the file. It is precached with this bundle, so this is
 *    a cache hit on an installed game. The file also names the restart of
 *    the seed to build (`parkRestart.ts`), which the park's modules read at
 *    load, so it is set here, before they load — and so nothing this module
 *    imports statically may import the park (`check:prebuilt-park`).
 * 3. The game (`main.ts`) — only when the park file arrived. When it did not
 *    (an unsupported seed, a missing or stale file, a failed download), the
 *    `ParkUnavailable` card is shown instead, before the character creator or
 *    anything else she could put work into.
 */
// The page's mouse cursors, drawn: before anything is on it to point at (`game/pointer/cursors.ts`).
installCursors();
void loadingStep('page');
startScreenLoop();
// A link this build does not answer is a newer build's: wait longer for it.
const updates = setupUpdateGate({ linkUnanswered: !pathThisBuildAnswers(location.pathname) });

// Wanted by the game itself, so on its way from now; `main.ts` waits for it.
void loadFarShapes();
await Promise.all([loadPrebuiltPark(), updates.readyToBoot]);
// No usable park file: say so now, before the game loads. Loading it would put
// the character creator up first, and a character made for a park that cannot
// open is a character thrown away (QA on #705, `/?seed=99`).
const missing = parkFileMissingReason();
// The page before this one died under her: say so before anything as heavy as
// the park loads again (`core/blackBox.ts`).
const crash = takeCrash();
if (crash) {
  showProblem('the browser closed the page without an error, most often because it ran out of memory', { crash });
} else if (missing !== null) {
  showBootFailure(new ParkUnavailable(parkSeedAsked(), missing));
} else {
  try {
    await import('./main');
  } catch (error) {
    showBootFailure(error);
  }
}
