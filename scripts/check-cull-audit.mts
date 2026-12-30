/**
 * **`check:cull-audit` — nothing off the screen is drawn** (120 fps plan, step
 * 10; `docs/perf/FRAME-DROPS-2026-11.md` on #746, "Per-object frustum culling
 * that actually works").
 *
 * Jim, November 2026: *"we shouldn't draw anything off the screen, not just
 * crowds — generalise it."* three.js already skips a mesh whose bounding sphere
 * misses the camera's frustum, but only if (a) the mesh lets it
 * (`frustumCulled`) and (b) the sphere is small enough to miss anything. One
 * `InstancedMesh` holding every bush in the park has a sphere the size of the
 * park, so it is drawn whole — every instance, behind the camera or not —
 * whenever she can see one bush. Nothing goes red when that happens; it just
 * costs triangles a phone does not have.
 *
 * ## What it measures
 *
 * For each space (park, every castle deck, hotel, library, reptile house, the
 * rides), at one fixed moment (below), it walks the scene exactly as three's
 * `projectObject` does — `visible`, layers, `frustumCulled`, the object's own
 * bounding sphere — so it knows which meshes three **will draw** this frame.
 * Then, for each of those, it asks the honest question three cannot: is any of
 * it actually on the screen? A plain mesh is tested by its geometry's world
 * sphere; an `InstancedMesh` **instance by instance** (its geometry's sphere
 * through that instance's matrix). It reports:
 *
 * - **off-screen draws / triangles**: draws three submits for meshes wholly
 *   outside the frustum, and triangles for every wholly-off-screen mesh and
 *   every off-screen instance of a partly visible one. This is the budget.
 * - **offenders**, by name and cause: `frustumCulled = false`, a bound wider
 *   than {@link OVERSIZED_RADIUS_M} (one sphere for most of the park), or a
 *   **stale bound** — an instanced mesh whose live instances have moved
 *   outside the sphere three cached, which is the opposite fault (something
 *   on screen could be culled) and fails outright. three caches that sphere on
 *   the mesh's first cull and never looks again, so a bound that holds at one
 *   instant can be broken a second later: after the audit the world runs on
 *   for {@link SWEEP_SECONDS} of its own seconds and every instanced mesh is
 *   looked at ten times a second ({@link installStaleSweep}).
 *
 * ## Which frame — the same one on every machine
 *
 * A scene is not audited "twenty frames after she got there": a frame is a
 * different amount of the world's time on every machine (on a GPU twenty are
 * a third of a second; on CI's SwiftShader each is clamped at 1/12 s), and a
 * ride's camera moves. That was the whole of CI run 43439027681's red: the sky
 * cruiser audited a fraction of a second into its ride on a Mac and seconds
 * into it on the runner, 210,420 off-screen triangles against 386,120 —
 * reproduced exactly here with `SWIFTSHADER=1`.
 *
 * Each scene names its moment instead ({@link Scene.clock}) and opens with
 * `?clock=<seconds>` (`core/checkClock.ts`): the world is held from the first
 * frame, stepped in fixed 1/60 s steps while nothing runs on the wall clock (an
 * iris, a lazy room, the ball pit's budgeted warm-up), and held at the moment.
 * Measured, 13 November 2026: all eleven scenes identical — every offender,
 * every count — on an Apple M4 Pro twice and on SwiftShader twice
 * (`SWIFTSHADER=1`, the runner's renderer); only the on-screen control's lit
 * pixel count differs, by a few pixels between the two rasterisers. A red run
 * can be opened in a browser at its moment — `/sky-cruiser?seed=5&clock=2` —
 * and looked at.
 *
 * ## Why the instrument can be trusted (its controls)
 *
 * CLAUDE.md: two agents got decisive, wrong answers from instruments that
 * measured the wrong thing, and only a control caught it. This one runs two
 * controls on **every** scene, and a failed control fails the check:
 *
 * 1. **The model of "what three draws" is three's own count.** It renders the
 *    scene once more, shadow pass off, and compares `renderer.info`'s draws
 *    and triangles with what the walk predicted. They must match exactly —
 *    if they do not, the walk is not describing the frame.
 * 2. **"Off-screen" really is off-screen.** It renders *only* what it called
 *    off-screen (every other mesh moved to a spare layer, every on-screen
 *    instance scaled to nothing) into a cleared target and counts pixels: it
 *    must be **zero**. And it renders only what it called on-screen, which
 *    must be **non-zero** — the positive control that the pixel read can see
 *    anything at all.
 *
 * ## Too small to draw
 *
 * Jim, 26 December 2026: *"the general rule that items hide when the size
 * would be tiny on the screen"*. After the audit, {@link tooSmallInPage}
 * measures all that is drawn, from the game's camera and, in the park, from
 * {@link FAR_UP} too, and fails on anything under the limit of
 * `core/tooSmall.ts`. It cannot see inside a mesh joined of many things
 * (`world/staticBatch.ts`): that is one thing to the rule as well.
 *
 * Proved red, 26 December 2026, seed 5, from 600 m up, three ways: the flowers
 * given no least size (`leastFor`), many-of-a-thing never asked
 * (`Filed.runsFor`), the crowd's children never asked (`InstancedCrowd`):
 * ```
 * park: drawn though only 0.96 px in radius, from 600 m up: /flowers/living-flower-heads   (and petals 1.21, stems 2.63)
 * park: drawn though only 0.51 px in radius, from 600 m up: /scenery/stone-walls/wall-collars:tiles/wall-collars   (and nine more)
 * park: drawn though only 2.45 px in radius, from 600 m up: /npcs/crowd/crowd:facePatch   (and the crowd's other parts)
 * ```
 *
 * ## The budgets
 *
 * {@link BUDGETS}: measured off-screen draws and triangles per space plus
 * {@link HEADROOM}, ratcheted by hand like `check:render-budget`'s. Lower one
 * when a change removes waste; never raise one to make a PR pass without
 * saying what it buys.
 *
 * ## Proved red (13 November 2026, `fix/cull-audit-ci` 84cd3f44, seed 5, 1000×700 DPR 1)
 *
 * Each clause broken on purpose and watched fail, with the inputs it failed
 * on — a transcript goes stale when the geometry under it moves, so the
 * geometry is written down with it. Every one restored and green after.
 *
 * - **Budgets.** Every tile's bound 50× too wide (`refreshInstanceBounds`,
 *   `sphere.radius = (radius + margin) * 50`), so no tiled bush, tree, bulb
 *   or flower can be culled — against the budgets above (park 36 / 256,628,
 *   sky cruiser 12 / 173,584; the crowd's level of detail, #768, in):
 *   ```
 *   park: 178 draws a frame for meshes wholly off the screen, ceiling 40 (measured 36)
 *   park: 518168 triangles a frame off the screen, ceiling 282291 (measured 256628)
 *   sky cruiser: 87 draws a frame for meshes wholly off the screen, ceiling 14 (measured 12)
 *   sky cruiser: 301848 triangles a frame off the screen, ceiling 190943 (measured 173584)
 *   ```
 * - **Stale bounds, the motes** (CI's red): the lobby's glints, then its
 *   motes, left to three's cached bound again (`createDiscoSparkle` without
 *   that mesh's `boundingSphere`; three cached the motes' at centre (0.566,
 *   −2.893, 0.405) r 4.956 and the glints' at r 0.627, in their own space, on
 *   the first draw). Neither is out at the audited moment, 1 s — which is why
 *   the sweep exists:
 *   ```
 *   hotel: stale bound — …/hotel.disco.glints: up to 8 of 90 instances outside the bound three culls by, first at 1.100 s, by up to 0.036 m
 *   hotel: stale bound — …/hotel.disco.motes: up to 3 of 40 instances outside the bound three culls by, first at 1.500 s, by up to 0.586 m
 *   ```
 * - **Stale bounds, the snakes**: `SnakeSegmentPool.holdWithin` made a no-op,
 *   so every pool's bound is three's cache again — the six this check used to
 *   tolerate, and four the sweep finds beside them:
 *   ```
 *   reptile house: stale bound — …/reptile-adults:segments: 1 of 66 instances outside the bound three culls by, at 1.000 s   (and :outline)
 *   reptile house: stale bound — …/toy.noodlePlush/…/snake.mint:segments: 1 of 19 instances … at 1.000 s                     (and :outline)
 *   reptile house: stale bound — …/hat.snake/…/snake.mint:segments: 2 of 20 instances … at 1.000 s                           (and :outline)
 *   reptile house: stale bound — …/reptile-babies:segments: up to 1 of 148 instances …, first at 2.300 s, by up to 0.007 m  (and :outline)
 *   reptile house: stale bound — …/balloon.snake/…/snake.coral:segments: up to 1 of 9 instances …, first at 3.800 s, by up to 0.004 m (and :outline)
 *   ```
 * - **Stale bounds, the ball pit**: `BallPit` without its own bound, on the
 *   slide, whose rider lands in the pit:
 *   ```
 *   slide: stale bound — anchor-plots/anchor:ballPit/ball-pit/balls: up to 20 of 900 instances outside the bound three culls by, first at 10.500 s, by up to 0.402 m
 *   ```
 * - **A second boot.** The page reloaded straight after its moment
 *   (`page.reload()` after `settle`):
 *   ```
 *   hotel: the page loaded again after its moment (0.7 s …/hotel?seed=5&perf=1&clock=1; 4.6 s …/hotel?seed=5&perf=1&clock=1) — the audit or the sweep ran on another boot
 *   ```
 *   Seen for real too: vite reloads the first page to connect after a source
 *   edit. A reload *before* the moment is harmless — the last boot is whole,
 *   its clock run from nothing — and is only noted.
 *
 * ```
 * pnpm run check:served-cull-audit              # starts its own dev server
 * CHECK_CULL_AUDIT_URL=http://127.0.0.1:5947 pnpm run check:cull-audit
 * MEASURE=1 …    # print counts, assert only the controls
 * ONLY=park,hotel …
 * OUT=/path/to/audit.json …   # every scene's offenders, for reading
 * SWIFTSHADER=1 …               # CI's software rasteriser, on a machine with a GPU
 * ```
 *
 * Open any scene's moment in a browser to look at it: `/slide?seed=5&clock=2`.
 */
import { writeFileSync } from 'node:fs';
import { chromium, type Page } from 'playwright-core';
import { launchServedBrowser } from './lib/devServerSocket.mts';
import { REFERENCE_HEIGHT_PX } from '../src/core/detail.ts';
import { TOO_SMALL_PX, UNSEEN_PX } from '../src/core/tooSmall.ts';
import { CANONICAL_PARK_SEED } from '../src/world/parkSeedPool.ts';

const BASE = (process.env.CHECK_CULL_AUDIT_URL ?? 'http://127.0.0.1:5173').replace(/\/$/, '');
const SEED = Number(process.env.CHECK_CULL_AUDIT_SEED ?? CANONICAL_PARK_SEED);
const MEASURE = process.env.MEASURE === '1';
const OUT = process.env.OUT;
/** Frames drawn with the world held at its moment before the audit — the frame audited is one three has drawn. */
const HELD_FRAMES = 3;
const BOOT_TIMEOUT_MS = 240_000;
/**
 * A bound this wide is one sphere over a large part of the park: it can only
 * miss the frustum when she is looking somewhere else entirely. Tiles from
 * `core/tiledInstances.ts` are well under it (a 24 m tile's sphere is ~20 m).
 */
const OVERSIZED_RADIUS_M = 40;
/**
 * Measured + 10 %, plus a small absolute floor so a space measured at zero can
 * still take a stray instance. **A ratchet margin, not a variance allowance**:
 * every scene is audited at a fixed moment of the world's own clock, and the
 * same commit measures the same numbers on a GPU and on SwiftShader (see
 * "Which frame" above). The margin is room for a change that adds a little,
 * so not every new prop has to touch this file; a change that adds a lot
 * says so here.
 */
const HEADROOM = 1.1;
const FLOOR_TRIS = 2_000;
const FLOOR_DRAWS = 2;

interface Scene {
  readonly path: string;
  /**
   * **The moment audited**: seconds of the world's own clock (`?clock=`,
   * `core/checkClock.ts`) after she got there — the clock is held while the
   * iris, a lazy room or a ride's sky show is on its way, so for a ride this
   * is seconds after boarding.
   */
  readonly clock: number;
  /** What the probe must report at that moment: a space id, or its prefix. */
  readonly space: string;
  readonly riding?: boolean;
  /** Measured off-screen draws and triangles on the commit that set them, before {@link HEADROOM}. */
  readonly offDraws: number;
  readonly offTris: number;
  /**
   * The margin over what was measured, when it is not {@link HEADROOM}: `1`
   * for a figure re-measured on a new park with nothing added, which keeps no
   * room for anything to grow into (the Rail Race and the slide, #792).
   */
  readonly headroom?: number;
  /**
   * Instanced meshes whose bound three culls by is known to miss live
   * instances — at the audited moment or in the sweep after it. A ratchet like
   * the rest: the count may only fall, every one is named on stderr on every
   * run, and a space without this field tolerates none. None does today.
   */
  readonly knownStale?: number;
}

/**
 * **Measured, not guessed — and the same everywhere.** Each figure is the
 * off-screen count at its scene's moment, canonical seed 5, 1000×700 at DPR 1,
 * 13 November 2026, on `fix/cull-audit-ci`: identical, offender for offender,
 * on an Apple M4 Pro (Metal) twice and on SwiftShader — CI's renderer — twice.
 * Re-measure with `MEASURE=1` and lower these whenever a change removes more.
 *
 * Re-derived from the first figures (`perf-step10-instanced-tiles`, one run on
 * a GPU, each frozen ~0.4 s into its scene — on SwiftShader ~2.5 s in, which
 * is the whole of CI run 43439027681's red), and measured with the crowd's
 * level of detail (#768) merged, which took 41 k–224 k off-screen triangles
 * off the five scenes with children in view. **Every ceiling fell**; the old
 * ones also carried 5 draws and 25,000 triangles of slack for the moving ride
 * camera, which a fixed moment does not need. Old ceiling → new, triangles:
 * park 408,232 → 282,291; castle deck 1 423,209 → 123,993; sky cruiser
 * 256,463 → 190,943; ferris 439,472 → 333,173; slide 290,910 → 237,618. Castle
 * decks 0 and 2, the hotel, the library, the reptile house and the rail race
 * measure what they did before and lose only the slack.
 *
 * **Raised for the park and the Sky Cruiser by static batching**, on purpose
 * (`world/staticBatch.ts`, 120 fps plan step 14; `perf/rides-static-merge`).
 * A batch is culled as one object, so its merged sources are drawn whenever
 * the batch's sphere touches the view — including, near a corner of the
 * frustum, a batch none of whose sources is on screen. This audit now counts
 * every one of those sources (it looks inside batches), and every other
 * offender measured exactly what it did before. What the extra buys: park
 * 36 -> 50 off-screen draws and 256,628 -> 286,744 off-screen triangles, for
 * 590 -> 397 draws in all (`check:render-budget`); Sky Cruiser 12 -> 14 and
 * 173,584 -> 184,936. The Rail Race, ferris and slide measure what they did.
 *
 * The reptile house's six tolerated stale bounds (snakes) are fixed, and so are
 * the four the sweep then found beside them, the hotel's motes and the ball
 * pit's balls: no scene tolerates one any more (`knownStale` was 6, now unset).
 */
/*
 * **Re-measured for the grid of squares** (`world/cullSquares.ts`, 21 Dec
 * 2026; Jim: *"Don't we have a spatial index in this game?"*). The culler now
 * files the world once into 8 m squares and draws ranges of buffers already on
 * the card, so a square the edge of the view passes through is drawn by cell
 * (one bound per kind in it), not item by item: more of what it draws lies
 * just off the screen than when every item was tested, and nothing is
 * re-uploaded per frame (the coordinator accepted the trade). Meshes whose
 * instances are rewritten every frame (the reptiles, the ferris ride's clouds,
 * the castle roof's clouds) are handed back to three whole rather than culled
 * by a per-frame copy. Measured with `MEASURE=1 OUT=` on park 5, Apple M4 Pro,
 * every control passing, per-item culling -> squares (off-screen draws /
 * triangles):
 *
 *   park 1 / 6,559 -> 2 / 47,581           rail race 0 / 14,186 -> 0 / 51,014
 *   castle deck 0 0 / 10 -> 1 / 4,439      sky cruiser 29 / 18,482 -> 30 / 57,083
 *   castle deck 1 0 / 63,180 -> 1 / 67,813   ferris 0 / 871 -> 1 / 159,617
 *   castle deck 2 0 / 0 -> 0 / 33,579      slide 1 / 23,007 -> 2 / 90,801
 *   hotel 13 / 2,510 -> 9 / 4,007          library 0 / 0 -> 1 / 62,190
 *   reptile house 0 / 112 -> 2 / 122,477   arcade 0 / 1,821 -> 0 / 2,013
 *
 * Every one is still below main without culling (park 50 / 286,744, reptile
 * house 18 / 297,312, ferris 24 / 302,884 — the table below).
 */
/*
 * **Every figure re-measured for item culling** (`world/itemCull.ts`, branch
 * `perf/item-cull`, December 2026; Jim: *"throw batches in the bin completely
 * and treat everything as an individual item"*). The audit now measures the
 * park's main pass through the culler, as `Game.draw` draws it: every instance,
 * every piece of a big mesh and every prop a batch merged is tested on its
 * own, so what is left off the screen is the edges of pieces and props that
 * straddle the frustum (counted per drawn triangle, stricter than the culler),
 * and the meshes left to three (the crowd's children, hooks, skinned).
 * Measured with `MEASURE=1 OUT=` on park 5, Apple M4 Pro, every control
 * passing, before -> after (off-screen draws / triangles):
 *
 *   park 50 / 286,744 -> 1 / 6,559         rail race 9 / 153,818 -> 0 / 14,186
 *   castle deck 0 18 / 55,366 -> 0 / 10   sky cruiser 44 / 90,058 -> 29 / 18,482
 *   castle deck 1 18 / 112,720 -> 0 / 63,180   ferris 24 / 302,884 -> 0 / 871
 *   castle deck 2 17 / 120,438 -> 0 / 0   slide 21 / 170,562 -> 1 / 23,007
 *   hotel 17 / 52,288 -> 13 / 2,510       library 18 / 211,256 -> 0 / 0
 *   reptile house 18 / 297,312 -> 0 / 112   arcade 8 / 2,112 -> 0 / 1,821
 *
 * The notes below on each figure are its history before this.
 */
/*
 * **Re-measured on 25 December 2026**, on the same park 5, when the culler
 * began skipping a moving instanced mesh with no instance in view
 * (`itemCull.ts`'s `Unfiled`). Off-screen draws / triangles: reptile house
 * 2 / 122,477 -> 0 / 18,653 (the snake pools), sky cruiser 30 / 57,083 ->
 * 6 / 40,542 (parts of the child beside her), hotel 9 / 4,007 -> 8 / 2,087.
 *
 * Two rose, compared mesh by mesh with 2095994da, which still measures the old
 * figures exactly:
 *
 * - rail race 51,014 -> 53,166: the fireworks' picnic table (#1053) stands at
 *   the edge of the view, 1,576; the living flowers stand elsewhere, 576.
 * - slide 90,801 -> 91,180: the living flowers, 344; the station's batch, 35.
 *
 * The flowers are always drawn whole: about 24,000 of the slide's triangles
 * and 7,400 of the rail race's. They stand in no order in their buffer, so
 * ranges of it cannot leave them out; planting them square by square would.
 */
const BUDGETS: Readonly<Record<string, Scene>> = {
  park: { path: '/spawn', clock: 1, space: 'garden', offDraws: 2, offTris: 47_581 },
  'castle deck 0': { path: '/castle?deck=0', clock: 1, space: 'castle.', offDraws: 1, offTris: 4_439 },
  'castle deck 1': { path: '/castle?deck=1', clock: 1, space: 'castle.', offDraws: 1, offTris: 67_813 },
  'castle deck 2': { path: '/castle?deck=2', clock: 1, space: 'castle.', offDraws: 0, offTris: 33_579 },
  hotel: { path: '/hotel', clock: 1, space: 'hotel.', offDraws: 8, offTris: 2_087 },
  library: { path: '/library', clock: 1, space: 'library', offDraws: 1, offTris: 62_190 },
  'reptile house': { path: '/reptile-house', clock: 1, space: 'reptileHouse', offDraws: 0, offTris: 18_653 },
  // The arcade (#791), measured on feat/arcade-791, seed 5, Apple M4 Pro: all
  // eight off-screen draws are the room's children's ponytails
  // (`npcs/kid/hair.ponytail`, frustumCulled=false), none the arcade's own.
  arcade: { path: '/arcade', clock: 1, space: 'arcade', offDraws: 0, offTris: 2_013 },
  // **The Rail Race and the slide, re-measured on #792's park, with no headroom.**
  // Their figures were measured on main's seed-5 park, and the arcade (#791,
  // PR #792) replaces that park: the arcade's plot moved the layout, and the
  // same park meshes now stand in different places relative to these two
  // rides' cameras. Compared mesh by mesh, main's park against #792's, with
  // the same culling fixes on both (6d2b190e: the ferris wheel, ponytails,
  // the race's sparks and the train's smoke):
  //
  //   slide, off-screen draws: main 7, #792 32. The 32 are the lamp posts
  //   (10: each part one instanced mesh across the whole park), 9 static
  //   batches (6 scenery, 3 fairy lights), the railway fence (2) and 11
  //   partly visible tiles (bushes, tree trunks, treeline, stone-wall finials
  //   and collars, fairy bulbs, the castle's tower finials, the park train's
  //   sleepers); main's 7 were castle facade parts, flower petals and a bush
  //   tile, none of them drawn off the screen on #792's.
  //   rail race, off-screen triangles: main 37,764, #792 71,186. The extra is
  //   foliage and treeline tiles in other grid cells (bushes 7,560 + 5,400,
  //   treeline canopies 3,360 + 2,720 + 2,080 + 1,120, …), the dodgems'
  //   batch 5,914, the race's own sleepers 13,428 against 8,520, the boundary
  //   wall, flowers, tree lights and lamp posts.
  //
  // Every one is built on main by code #792 does not touch; none is the
  // arcade's (no mesh of the arcade, inside or out, is drawn off the screen in
  // any of the twelve spaces). Measured on an Apple M4 Pro, and CI's
  // SwiftShader measured the same two figures on ff9ff98c (71,186 and 32).
  // The render budget and the frame-time tail pass on this park unchanged.
  // Lamp-post and sleeper tiling, which would take most of it back, is its
  // own ticket.
  //
  // Re-measured after the Rapier switch (#891), on the same park 5 (#891 did
  // not re-solve it): 72,698, the same five draws and the same offenders as
  // #792's list (sleepers, bush and treeline tiles, the dodgems' batch, the
  // boundary wall, flowers, tree lights, lamp posts), 1,512 triangles (2%)
  // more of them off the screen. Nothing new is drawn off it.
  //
  // **Re-measured on #895's park 5, with no headroom.** #895 (paving kept out
  // of the ball pit) re-solved all sixteen parks, park 5 with them (restart
  // 3), so the same park meshes stand somewhere else relative to these two
  // rides' cameras again. Compared mesh by mesh, main's park 5 against
  // #895's, both measured on SwiftShader with `MEASURE=1 OUT=` (off-screen
  // triangles, main -> #895):
  //
  //   rail race, 5 draws / 72,698 -> 8 / 183,512. Most of it is the lamp
  //   posts: each of the lamp's ten park-wide instanced meshes (nine parts and
  //   the bulbs) is drawn with 79-80 of its 100 instances off the screen, where
  //   on main's park it was 1 of 96 (724 -> 57,856). Then bush tiles 13,680
  //   -> 28,620, the dodgems' batch 5,914 -> 15,738, fairy lights and bulbs 716 -> 14,902,
  //   flower heads 2,576 -> 12,264, the race's own sleepers 13,428 -> 16,908;
  //   treeline tiles fell 15,216 -> 4,328. The eight draws are partly visible
  //   tiles and batches (bushes 2, scenery 3, the dodgems 1, fairy lights 1,
  //   fairy bulbs 1) where main's five were treeline and tree tiles.
  //   slide, 7 draws / 168,598 on main's park (ceiling 32 / 214,076, #792's)
  //   -> 19 / 215,980: the water fight's batch 0 -> 12,644, lamp posts 26,408
  //   -> 38,208, fairy bulbs and lights 6,386 -> 23,216 (5 draws), bushes
  //   21,960 -> 27,540, tree-light bulbs 8,000 -> 13,040; the ball pit's balls
  //   20,352 -> 12,672 and the stalls' batch 3,548 -> 0 fell. Its draw ceiling
  //   comes down from #792's 32 to the 19 measured.
  //
  // None is built by code #895 touches (it moves paving and Sky Cruiser posts,
  // and draws the ball pit's rim from layout.ts's constants): every offender
  // is a park-wide instanced mesh, a tile or a static batch caught at the edge
  // of the view. CI's SwiftShader measured the same two figures (run
  // 49152900053, Checks shard 11). Lamp-post and sleeper tiling is still the
  // ticket that would take most of it back.
  //
  // **Re-measured on #909's park 5, with no headroom.** #909 (the bigger ball
  // pit, #906) re-solved park 5 again (restart 3 -> 7), so the same park
  // meshes stand somewhere else relative to these two rides' cameras again.
  // Mesh by mesh, main's park 5 (17142b2d) against #909's (e985a52e), both
  // with `MEASURE=1 OUT=`, wholly off-screen draws:
  //
  //   rail race, 8 / 183,512 -> 9 / 153,818. In: the park train's sleepers
  //   (one mesh, 2,928 triangles), the stone walls' finials and collars tiles
  //   @0,0, a tree-canopy tile and a tree-trunk tile. Out: the dodgems' batch
  //   (15,738), a bush tile, a fairy-bulb tile and a fairy-lights batch. The
  //   scenery batches (3) and a bush tile are off it on both. Lamp posts
  //   46,656 -> 34,216 triangles.
  //   slide, 20 / 220,962 -> 21 / 170,562. In: the water fight's four batches
  //   (16,464; partly visible on main's park), three scenery batches, two bush
  //   tiles and three fairy-bulb tiles. Out: the ball pit's balls-9 and
  //   balls-11 (below), two bush tiles, two fairy-bulb tiles, a fairy-lights
  //   batch and four tree and treeline tiles. The castle facade's eight and
  //   one fairy-lights batch are off it on both. No mesh of the ball pit is
  //   drawn off the screen at all on #909's park.
  //
  // None is built by code #909 touches (the ball pit, the slide's body once
  // out of the mouth, the put-down rule, the hotel's colliders, a stall's
  // rotation): every offender is a park-wide tile, static batch or instanced
  // mesh caught at the edge of the view, and off-screen triangles fell on
  // both (16 % and 23 %). The step from #909's previous park 5 (restart 4,
  // 53a51625: 4 / 135,144 and 14 / 157,656) is the park too — #909's head
  // code on that park measures those figures exactly. CI's SwiftShader
  // measured the same two figures (run 49263929633, Checks shard 11).
  'rail race': { path: '/rail-race', clock: 2, space: '', riding: true, offDraws: 0, offTris: 53_166, headroom: 1 },
  // **Re-measured after #958 and #962, 14 / 184,936 -> 44 / 90,058.** The
  // Skyride's lens is now first person, and its bigger cars seat children
  // beside her: one of them, drawn in full detail, sits just off the edge of
  // the view with its 2.2 m bound poking into it, so all 29 of a child's part
  // meshes (`npcs/crowd/crowd:*`, one instance each) draw for nothing — 29 of
  // the 44. The rest are park tiles and batches at the edge of the view, as
  // before; triangles fell by half. Measured with `MEASURE=1 OUT=` on main's
  // park 5 on an M4 Pro and on CI's SwiftShader (run 50493750075, shard 11):
  // the same two figures. A child's bound cut to her own size would take the
  // 29 back.
  'sky cruiser': { path: '/sky-cruiser', clock: 2, space: '', riding: true, offDraws: 6, offTris: 40_542 },
  // 1 -> 3 draws, exact (27 Dec 2026): one child at the edge of the view, whose
  // 2 m ball reaches into it; three of her parts, 820 triangles.  Triangles: 118,598 and 5 %.
  ferris: { path: '/ferris?car=rocket', clock: 2, space: '', riding: true, offDraws: 3, offTris: 124_528, headroom: 1 },
  // Re-measured on #792's park, and again on #895's, with no headroom: see the
  // Rail Race's notes above. Then 19 / 215,980 -> 20 / 220,962 when her body
  // on the slide got its tumble damping 4 -> 10 (`slide/SlideBody.ts`, the
  // same PR): two seconds in, the chase camera following her stands a few
  // centimetres elsewhere, and two of the ball pit's ball batches (balls-9,
  // balls-11, 4,224 triangles each) go wholly off the screen where they were
  // at its edge. Measured the same on SwiftShader here and in CI. Then 21 /
  // 170,562 on #909's park 5, where no ball batch is off the screen: see the
  // Rail Race's notes above.
  slide: { path: '/slide', clock: 2, space: '', riding: true, offDraws: 2, offTris: 91_180, headroom: 1 },
};

const at = (scene: Scene): string =>
  `${BASE}${scene.path}${scene.path.includes('?') ? '&' : '?'}seed=${SEED}&perf=1&clock=${scene.clock}`;

/** One mesh three will draw this frame that is, wholly or in part, off the screen. */
interface Offender {
  readonly name: string;
  readonly type: string;
  /** Why it is drawn although off-screen. */
  readonly cause: 'frustumCulled=false' | 'oversized bound' | 'bound misses its contents' | 'partly visible' | 'a drawn square holds it';
  readonly offTris: number;
  readonly offDraws: number;
  readonly instances: number;
  readonly offInstances: number;
  readonly boundRadius: number;
}

interface Audit {
  readonly pass: string;
  readonly drawn: { readonly meshes: number; readonly draws: number; readonly tris: number };
  readonly off: { readonly draws: number; readonly tris: number };
  readonly control: {
    readonly infoDraws: number;
    readonly infoTris: number;
    readonly offPixels: number;
    /** When {@link offPixels} is not 0: the meshes whose off-screen part lit pixels drawn alone, most first. */
    readonly offLitBy: readonly string[];
    readonly onPixels: number;
    /** Objects three drew that the walk did not predict, and the reverse — both empty when the control holds. */
    readonly walkMissed: readonly string[];
    readonly walkInvented: readonly string[];
  };
  readonly offenders: readonly Offender[];
  /** Instanced meshes whose cached bound no longer contains their live instances, at the audited moment. */
  readonly stale: readonly { readonly name: string; readonly out: number; readonly of: number }[];
  /** Drawn meshes with `frustumCulled = false`, by name, whether or not they are off-screen. */
  readonly unculled: readonly string[];
  /** Drawn meshes whose bound is wider than {@link OVERSIZED_RADIUS_M}. */
  readonly oversized: readonly string[];
  /**
   * **The culler's registry, read back** (`ItemCull.census`): what every
   * drawable mesh is to it — filed in the grid, a declared mover, found
   * moving, left to three on purpose, or undecided. Null when nothing culls
   * this pass.
   */
  readonly registry: {
    readonly classes: Readonly<Record<string, { readonly meshes: number; readonly tris: number }>>;
    /** Drawable meshes the culler never heard of: the registry has a hole. */
    readonly undecided: readonly string[];
    /** Filed as still, then found moving: handed to three, and worth declaring. */
    readonly moving: readonly string[];
  } | null;
}

/**
 * The world's seconds the stale-bound sweep runs on for after the audited
 * moment, and how often (in `?clock=` steps) it looks. Ten seconds is most of
 * a mote's fall (7–15 s) and several of a snake's waves; every sixth step is
 * ten looks a world second, far finer than anything here moves past a bound.
 */
const SWEEP_SECONDS = 10;
const SWEEP_EVERY = 6;

/** Metres above the park {@link tooSmallInPage} looks down from: a bush is about two pixels there, a child three. */
const FAR_UP = 600;

/** An instanced mesh whose live instances left the bound three culls it by, during the sweep. */
interface StaleFinding {
  readonly name: string;
  /** World seconds (`?clock=`) at which it was first seen out. */
  readonly firstAt: number;
  /** The most instances out at one look, and of how many. */
  readonly worst: number;
  readonly of: number;
  /** The furthest an instance's sphere reached past the bound, metres in the mesh's own space. */
  readonly overshoot: number;
}

/**
 * Runs **in the page**: looks at every instanced mesh's bound against its live
 * instances on every `every`th step of the world's clock from now, until the
 * clock stops again. Self-contained for the same reason {@link auditInPage}
 * is; its containment test is that function's, so the two cannot disagree
 * about what "outside the bound" means.
 */
function installStaleSweep(every: number): void {
  type Any = any; // eslint-disable-line @typescript-eslint/no-explicit-any
  const w = window as unknown as { game: Any; __checkClock: Any; __staleSweep?: Any };
  const game = w.game;
  const clock = w.__checkClock;
  const scene = game.miniGames.hidesPark && game.miniGames.game ? game.miniGames.game.scene : game.engine.scene;
  const meshes: Any[] = [];
  scene.traverse((o: Any) => {
    if (o.isInstancedMesh) meshes.push(o);
  });
  const nameOf = (o: Any): string => {
    const parts: string[] = [];
    for (let n = o; n && n !== scene; n = n.parent) parts.push((n.name || n.type) + (n.userData?.tile ? `@${n.userData.tile}` : ''));
    return parts.reverse().join('/');
  };
  const drawable = (o: Any): boolean => {
    for (let n = o; n; n = n.parent) {
      if (!n.visible) return false;
      if (n === scene) return true;
    }
    return false;
  };
  const findings = new Map<Any, { name: string; firstAt: number; worst: number; of: number; overshoot: number }>();
  let steps = 0;
  let instanceMatrix: Any = null;
  let local: Any = null;
  clock.afterStep = () => {
    steps += 1;
    if (steps % every !== 0) return;
    const seconds = clock.state().seconds;
    for (const mesh of meshes) {
      // Only a bound three would cull by: a culled mesh, drawn, whose bound exists.
      if (!mesh.frustumCulled || !mesh.boundingSphere || !drawable(mesh)) continue;
      const geometry = mesh.geometry;
      if (geometry.boundingSphere === null) geometry.computeBoundingSphere();
      if (!instanceMatrix) {
        instanceMatrix = mesh.matrixWorld.clone();
        local = geometry.boundingSphere.clone();
      }
      const cached = mesh.boundingSphere;
      let out = 0;
      let overshoot = 0;
      for (let i = 0; i < mesh.count; i += 1) {
        mesh.getMatrixAt(i, instanceMatrix);
        const e = instanceMatrix.elements;
        if (e[0] === 0 && e[1] === 0 && e[2] === 0 && e[4] === 0 && e[5] === 0 && e[6] === 0 && e[8] === 0 && e[9] === 0 && e[10] === 0) continue;
        local.copy(geometry.boundingSphere).applyMatrix4(instanceMatrix);
        const d = local.center.distanceTo(cached.center) + local.radius;
        if (d > cached.radius * (1 + 1e-4) + 1e-4) {
          out += 1;
          overshoot = Math.max(overshoot, d - cached.radius);
        }
      }
      if (out === 0) continue;
      const seen = findings.get(mesh);
      if (!seen) findings.set(mesh, { name: nameOf(mesh), firstAt: seconds, worst: out, of: mesh.count, overshoot });
      else {
        seen.worst = Math.max(seen.worst, out);
        seen.overshoot = Math.max(seen.overshoot, overshoot);
      }
    }
  };
  w.__staleSweep = { findings: () => [...findings.values()], looks: () => Math.floor(steps / every) };
}

/** What {@link tooSmallInPage} found from one eye. */
interface Smalls {
  /** Drawn all the same, though the biggest of it is under the limit: left out of the rule. */
  readonly leftOut: readonly { readonly name: string; readonly px: number }[];
  /** Things the rule did leave out. Nought proves nothing. */
  readonly hidden: number;
  readonly drawn: number;
  /** Small and drawn on purpose: lights, whoever is never hidden, and what three itself never culls. */
  readonly kept: readonly string[];
}

/**
 * **Whether anything too small to draw is drawn** (`core/tooSmall.ts`). Runs in
 * the page, after {@link auditInPage}. `up`: how many metres above the middle
 * of the park to look down from, where almost everything is too small; 0 for
 * the game's own camera.
 *
 * It measures for itself, never through the culler: the biggest of what is
 * drawn of each mesh, one by one where there are many, by its shape's bound,
 * the lens and the depth. The rule may measure a square of many at its nearest
 * corner, so only what is under eight tenths of the limit is called small.
 */
function tooSmallInPage([up, limit, unseen, tall]: [number, number, number, number]): Smalls | null {
  type Any = any; // eslint-disable-line @typescript-eslint/no-explicit-any
  const game = (window as unknown as { game: Any }).game;
  const cull = game.itemCull;
  if (!cull?.enabled || game.miniGames.hidesPark) return null;
  const scene = game.engine.scene;
  const before = game.cameraOverride;
  const own = before ?? game.camera.camera;
  if (up > 0) {
    const camera = own.clone(false);
    camera.fov = 50;
    camera.near = 1;
    camera.far = up * 4;
    camera.position.set(0, up, 0);
    camera.up.set(0, 0, -1);
    camera.lookAt(0, 0, 0);
    camera.updateProjectionMatrix();
    game.cameraOverride = camera;
  }
  const leftOut: { name: string; px: number }[] = [];
  const kept = new Map<string, number>();
  let hidden = 0;
  let drawn = 0;
  try {
    const camera = game.noteView();
    scene.updateMatrixWorld();
    camera.updateMatrixWorld();
    cull.apply(scene, camera, game.engine.renderer);
    const v = camera.matrixWorldInverse.elements;
    const share = (Math.min(1, game.engine.renderer.domElement.clientHeight / (tall / 2)) * camera.projectionMatrix.elements[5] * tall) / 2;
    const scaleOf = (e: Any): number => Math.max(Math.hypot(e[0], e[1], e[2]), Math.hypot(e[4], e[5], e[6]), Math.hypot(e[8], e[9], e[10]));
    const at = camera.position.clone();
    /** A sphere of a shape's own, seen through `matrix`: its radius on the screen. */
    const px = (centre: Any, radius: number, matrix: Any): number => {
      at.copy(centre).applyMatrix4(matrix);
      const depth = Math.abs(v[2] * at.x + v[6] * at.y + v[10] * at.z + v[14]);
      return (radius * scaleOf(matrix.elements) * share) / Math.max(1e-6, depth);
    };
    const one = camera.matrixWorld.clone();
    const world = camera.matrixWorld.clone();
    const shines = (m: Any): boolean =>
      m.isMeshBasicMaterial === true || m.blending === 2 || (m.emissive !== undefined && (m.emissiveIntensity ?? 1) > 0 && m.emissive.r + m.emissive.g + m.emissive.b > 0);
    const lit = new Set(game.highlights.targets.map((target: Any) => target.object));
    const walk = (object: Any, name: string, never: string | null, child = false): void => {
      if (object.visible === false) return;
      if (object === game.player.group) never = 'her';
      if (object === game.parade.group) never = 'her pets';
      if (object.name === 'heldBalloons') never = 'the balloons in her hand';
      if (object.name === 'railRace:cart') never = 'the riders';
      if (lit.has(object)) never = 'what the rainbow is round';
      if (object.name === 'kid') child = true;
      const here = `${name}/${object.name || object.type}`;
      if (object.isMesh && object.layers.test(camera.layers) && !cull.shadowJoin.owns(object) && object.material && object.geometry.attributes.position) {
        const plan = cull.plannedDraw(object);
        if (object.isInstancedMesh && object.count === 0) {
          // Nothing of it to be any size: a crowd's part is packed down to the children who are drawn.
        } else if (plan.kind === 'none') hidden += 1;
        else {
          if (object.geometry.boundingSphere === null) object.geometry.computeBoundingSphere();
          const bound = object.geometry.boundingSphere;
          let biggest = 0;
          // The parts of a child are small, and she is left out whole: a metre, near enough.
          const radius = child || object.name.startsWith('crowd:') ? 1 : 0;
          if (object.isInstancedMesh) {
            const runs = plan.kind === 'instances' ? Array.from({ length: plan.n }, (_, r) => [plan.start[r], plan.count[r]]) : [[0, object.count]];
            for (const [from, n] of runs as [number, number][]) {
              for (let i = from; i < from + n; i += 1) {
                object.getMatrixAt(i, one);
                if (scaleOf(one.elements) === 0) continue;
                world.copy(object.matrixWorld).multiply(one);
                biggest = Math.max(biggest, px(bound.center, Math.max(bound.radius, radius / scaleOf(world.elements)), world));
              }
            }
          } else biggest = px(bound.center, Math.max(bound.radius, radius / scaleOf(object.matrixWorld.elements)), object.matrixWorld);
          drawn += 1;
          if (biggest > 0 && biggest < limit * 0.8) {
            const why = never ?? (!object.frustumCulled ? 'never culled by three' : [object.material].flat().some(shines) && biggest > unseen * 0.8 ? 'lights' : null);
            if (why) kept.set(why, (kept.get(why) ?? 0) + 1);
            else leftOut.push({ name: here, px: biggest });
          }
        }
      }
      for (const part of object.children) walk(part, here, never, child);
    };
    for (const child of scene.children) walk(child, '', null);
  } finally {
    cull.restore();
    game.cameraOverride = before;
    game.noteView();
  }
  leftOut.sort((a, b) => a.px - b.px);
  return { leftOut, hidden, drawn, kept: [...kept].map(([why, n]) => `${n} ${why}`) };
}

/**
 * Runs **in the page**. Serialised by playwright, so it imports nothing: every
 * three.js type it touches arrives on the objects themselves (`isMesh`,
 * `Sphere.applyMatrix4`, `Matrix4.multiplyMatrices`), and the frustum planes
 * are extracted by hand exactly as `Frustum.setFromProjectionMatrix` does.
 */
function auditInPage(oversizedRadius: number): Audit[] {
  type Any = any; // eslint-disable-line @typescript-eslint/no-explicit-any
  const game = (window as unknown as { game: Any }).game;
  const renderer = game.engine.renderer;
  const passes: { name: string; scene: Any; camera: Any }[] = [];
  if (!game.miniGames.hidesPark) {
    passes.push({ name: 'park scene', scene: game.engine.scene, camera: game.cameraOverride ?? game.camera.camera });
  } else if (game.miniGames.game) {
    passes.push({ name: 'mini-game scene', scene: game.miniGames.game.scene, camera: game.miniGames.game.camera });
  }

  const results: Audit[] = [];
  for (const pass of passes) {
    const { scene, camera } = pass;
    scene.updateMatrixWorld();
    camera.updateMatrixWorld();
    // **The frame as the game draws it.** The park's main pass is culled by
    // square (`world/itemCull.ts`): of a filed mesh, only the ranges of its
    // triangles or instances in squares the view can see are drawn, and a
    // mover's whole sweep may be skipped. Applied here exactly as `Game.draw`
    // applies it, so the walk and control 1 describe what that pass submits;
    // put back before control 2, which draws chosen subsets itself.
    const cull = scene === game.engine.scene && game.itemCull?.enabled ? game.itemCull : null;
    if (cull) cull.apply(scene, camera, renderer);
    /** What the culler draws of each mesh it does not draw whole (`ItemCull.plannedDraw`). */
    const plans = new Map<Any, Any>();
    /** Of a mesh drawn in ranges of corners: the index the ranges are of (null: vertices), and each drawn triangle's first corner. */
    const triangleSets = new Map<Any, { index: Any; corners: Int32Array }>();
    const pv = camera.projectionMatrix.clone().multiply(camera.matrixWorldInverse).elements as number[];
    const me = pv;
    const raw = [
      [me[3]! - me[0]!, me[7]! - me[4]!, me[11]! - me[8]!, me[15]! - me[12]!],
      [me[3]! + me[0]!, me[7]! + me[4]!, me[11]! + me[8]!, me[15]! + me[12]!],
      [me[3]! + me[1]!, me[7]! + me[5]!, me[11]! + me[9]!, me[15]! + me[13]!],
      [me[3]! - me[1]!, me[7]! - me[5]!, me[11]! - me[9]!, me[15]! - me[13]!],
      [me[3]! - me[2]!, me[7]! - me[6]!, me[11]! - me[10]!, me[15]! - me[14]!],
      [me[3]! + me[2]!, me[7]! + me[6]!, me[11]! + me[10]!, me[15]! + me[14]!],
    ];
    const planes = raw.map(([a, b, c, d]) => {
      const l = Math.hypot(a!, b!, c!);
      return [a! / l, b! / l, c! / l, d! / l] as const;
    });
    const sphereIn = (cx: number, cy: number, cz: number, r: number): boolean => {
      for (const [a, b, c, d] of planes) if (a * cx + b * cy + c * cz + d < -r) return false;
      return true;
    };
    const SphereCtor = (() => {
      // Borrow three's Sphere class from any geometry; there is always one.
      let ctor: Any = null;
      scene.traverse((o: Any) => {
        if (ctor || !o.geometry) return;
        if (!o.geometry.boundingSphere) o.geometry.computeBoundingSphere();
        ctor = o.geometry.boundingSphere.constructor;
      });
      return ctor;
    })();
    const Matrix4Ctor = camera.matrixWorld.constructor;
    const scratch = new SphereCtor();
    const instanceMatrix = new Matrix4Ctor();
    const world = new Matrix4Ctor();

    const nameOf = (o: Any): string => {
      const parts: string[] = [];
      // A tile of `core/tiledInstances.ts` keeps its mesh's original name; its key tells tiles apart.
      for (let n = o; n && n !== scene; n = n.parent) parts.push((n.name || n.type) + (n.userData?.tile ? `@${n.userData.tile}` : ''));
      return parts.reverse().join('/');
    };

    /**
     * Triangles three counts for one draw of `group` (or the whole geometry), as
     * `renderBufferDirect` does; -1 when it issues no draw at all.
     */
    const drawTris = (object: Any, group: Any): number => {
      const geometry = object.geometry;
      const index = geometry.index;
      const position = geometry.attributes.position;
      if (!position) return 0;
      const dataCount = index ? index.count : position.count;
      const rangeStart = geometry.drawRange.start;
      const rangeCount = geometry.drawRange.count;
      const groupStart = group ? group.start : 0;
      const groupCount = group ? group.count : Infinity;
      const drawStart = Math.max(rangeStart, groupStart);
      const drawEnd = Math.min(dataCount, rangeStart + rangeCount, groupStart + groupCount) - 1;
      const drawCount = Math.max(0, drawEnd - drawStart + 1);
      if (drawCount === 0) return -1;
      const instances = object.isInstancedMesh ? object.count : 1;
      if (object.isInstancedMesh && instances === 0) return -1;
      if (object.isSprite) return drawCount / 3; // a sprite is a quad: three counts its two triangles
      if (!object.isMesh) return 0; // lines and points are counted as draws, not triangles
      return (drawCount / 3) * instances;
    };
    /**
     * How many times three draws one item: a transparent, double-sided material
     * is drawn twice — back faces, then front (`WebGLRenderer.renderObject`,
     * unless `forceSinglePass`). `2` is three's `DoubleSide`.
     */
    const passes = (m: Any): number => (m.transparent === true && m.side === 2 && m.forceSinglePass === false ? 2 : 1);
    /** Draw items three pushes for one object: one per visible material group, or one. */
    const drawItems = (object: Any): { draws: number; tris: number; trisPerInstanceSet: number } => {
      const material = object.material;
      if (Array.isArray(material)) {
        let draws = 0;
        let tris = 0;
        for (const group of object.geometry.groups) {
          const m = material[group.materialIndex];
          if (m && m.visible) {
            const t = drawTris(object, group);
            if (t >= 0) {
              draws += passes(m);
              tris += t * passes(m);
            }
          }
        }
        return { draws, tris, trisPerInstanceSet: tris };
      }
      if (!material || !material.visible) return { draws: 0, tris: 0, trisPerInstanceSet: 0 };
      const t = drawTris(object, null);
      if (t < 0) return { draws: 0, tris: 0, trisPerInstanceSet: 0 };
      return { draws: passes(material), tris: t * passes(material), trisPerInstanceSet: t * passes(material) };
    };
    /** Draw items for a mesh the culler draws in ranges: one draw per run (or one multi-draw after the first; of instances, as many as they are packed into), the runs' triangles. */
    const plannedItems = (object: Any, plan: Any): { draws: number; tris: number; trisPerInstanceSet: number } => {
      const material = object.material;
      if (plan.kind === 'none' || !material || !material.visible) return { draws: 0, tris: 0, trisPerInstanceSet: 0 };
      const p = passes(material);
      if (plan.kind === 'whole') {
        const tris = (plan.corners / 3) * (object.isInstancedMesh ? object.count : 1) * p;
        return { draws: object.isInstancedMesh && object.count === 0 ? 0 : p, tris, trisPerInstanceSet: tris };
      }
      let total = 0;
      for (let i = 0; i < plan.n; i += 1) total += plan.count[i];
      if (plan.kind === 'instances') {
        const geometry = object.geometry;
        const corners = geometry.index ? geometry.index.count : geometry.attributes.position.count;
        const draws = plan.draws;
        // Each run at its own level of detail, where the shape has levels.
        let tris = 0;
        for (let i = 0; i < plan.n; i += 1) tris += ((plan.corners ? plan.corners[i] : corners) / 3) * plan.count[i] * p;
        return { draws: draws * p, tris, trisPerInstanceSet: tris };
      }
      const draws = plan.n === 1 ? 1 : 1 + (cull.multiDraw ? 1 : plan.n - 1);
      return { draws: draws * p, tris: (total / 3) * p, trisPerInstanceSet: (total / 3) * p };
    };
    /** The sphere three culls this object by, in world space — `Frustum.intersectsObject`. */
    const cullSphere = (object: Any): Any => {
      if (object.boundingSphere !== undefined) {
        if (object.boundingSphere === null) object.computeBoundingSphere();
        return scratch.copy(object.boundingSphere).applyMatrix4(object.matrixWorld);
      }
      if (object.geometry.boundingSphere === null) object.geometry.computeBoundingSphere();
      return scratch.copy(object.geometry.boundingSphere).applyMatrix4(object.matrixWorld);
    };

    const drawnMeshes: Any[] = [];
    let drawnDraws = 0;
    let drawnTris = 0;
    const project = (object: Any): void => {
      if (object.visible === false) return;
      if (object.layers.test(camera.layers)) {
        if (object.isSprite) {
          // `Frustum.intersectsSprite`: a unit quad's half-diagonal, wider by how far its centre is offset.
          let drawn = !object.frustumCulled;
          if (!drawn) {
            const offset = Math.hypot((object.center?.x ?? 0.5) - 0.5, (object.center?.y ?? 0.5) - 0.5);
            scratch.center.set(0, 0, 0);
            scratch.radius = 0.7071067811865476 + offset;
            scratch.applyMatrix4(object.matrixWorld);
            drawn = sphereIn(scratch.center.x, scratch.center.y, scratch.center.z, scratch.radius);
          }
          const items = drawn ? drawItems(object) : { draws: 0, tris: 0 };
          if (items.draws > 0) {
            drawnMeshes.push(object);
            drawnDraws += items.draws;
            drawnTris += items.tris;
          }
        } else if (object.isMesh || object.isLine || object.isPoints) {
          // The joined shadows (`world/shadowJoin.ts`) draw into the shadow map only: nothing in the picture.
          // CONTROL below would be out by their draws if that stopped being so.
          if (cull?.shadowJoin.owns(object)) return;
          if (object.isBatchedMesh) throw new Error(`BatchedMesh ${nameOf(object)} — the audit does not model it yet`);
          let drawn = !object.frustumCulled;
          if (!drawn) {
            const s = cullSphere(object);
            drawn = sphereIn(s.center.x, s.center.y, s.center.z, s.radius);
          }
          if (drawn) {
            // Three would draw it; the culler may draw only ranges of it, or nothing.
            const plan = cull ? cull.plannedDraw(object) : null;
            const ranged = plan && (plan.kind !== 'whole' || plan.corners !== undefined);
            if (ranged) plans.set(object, plan);
            const items = ranged ? plannedItems(object, plan) : drawItems(object);
            if (items.draws > 0) {
              drawnMeshes.push(object);
              drawnDraws += items.draws;
              drawnTris += items.tris;
            }
          }
        }
      }
      for (const child of object.children) project(child);
    };
    project(scene);

    // ------------------------------------------------ what is really on screen
    const offenders: Offender[] = [];
    const stale: { name: string; out: number; of: number }[] = [];
    const unculled: string[] = [];
    const oversized: string[] = [];
    let offDraws = 0;
    let offTris = 0;
    /** Per object: on-screen instance flags (instanced) or whole-object flag. */
    const onScreen = new Map<Any, boolean | Uint8Array>();
    for (const object of drawnMeshes) {
      const name = nameOf(object);
      const plan = plans.get(object);
      // What the pass submits of it: the culler's ranges, or the whole of it.
      const items = plan ? plannedItems(object, plan) : drawItems(object);
      const boundRadius = object.frustumCulled ? cullSphere(object).radius : Infinity;
      const perItem = plan !== undefined && plan.kind !== 'whole';
      if (perItem) {
        // Drawn in ranges by square: three's whole-mesh bound decides
        // nothing past its first test, and no one bound is too big.
      } else if (!object.frustumCulled) unculled.push(name);
      else if (boundRadius > oversizedRadius) oversized.push(`${name} (${boundRadius.toFixed(0)} m)`);
      if (plan && plan.kind === 'corners') {
        // **Drawn in ranges of triangles**: each drawn triangle is tested by
        // its own sphere, so a triangle of a square the edge of the screen
        // passes through counts as off it — stricter than the square test that
        // drew it, on purpose.
        const geometry = object.geometry;
        const index = plan.index;
        const position = geometry.attributes.position;
        const e = object.matrixWorld.elements as number[];
        let n = 0;
        for (let r = 0; r < plan.n; r += 1) n += Math.floor(plan.count[r] / 3);
        const corners = new Int32Array(n);
        const flags = new Uint8Array(n);
        const xs = [0, 0, 0], ys = [0, 0, 0], zs = [0, 0, 0];
        let off = 0;
        let t = 0;
        for (let r = 0; r < plan.n; r += 1) {
          for (let c = plan.start[r]; c + 2 < plan.start[r] + plan.count[r]; c += 3) {
            corners[t] = c;
            for (let k = 0; k < 3; k += 1) {
              const v = index ? index.getX(c + k) : c + k;
              const x = position.getX(v), y = position.getY(v), z = position.getZ(v);
              xs[k] = e[0]! * x + e[4]! * y + e[8]! * z + e[12]!;
              ys[k] = e[1]! * x + e[5]! * y + e[9]! * z + e[13]!;
              zs[k] = e[2]! * x + e[6]! * y + e[10]! * z + e[14]!;
            }
            const cx = (xs[0]! + xs[1]! + xs[2]!) / 3, cy = (ys[0]! + ys[1]! + ys[2]!) / 3, cz = (zs[0]! + zs[1]! + zs[2]!) / 3;
            let rad = 0;
            for (let k = 0; k < 3; k += 1) rad = Math.max(rad, Math.hypot(xs[k]! - cx, ys[k]! - cy, zs[k]! - cz));
            if (sphereIn(cx, cy, cz, rad)) flags[t] = 1;
            else off += 1;
            t += 1;
          }
        }
        onScreen.set(object, flags);
        triangleSets.set(object, { index, corners });
        if (off > 0) {
          const whole = off === n;
          const tris = off * passes(object.material);
          offTris += tris;
          if (whole) offDraws += items.draws;
          offenders.push({
            name,
            type: 'ranges',
            cause: whole ? 'a drawn square holds it' : 'partly visible',
            offTris: tris,
            offDraws: whole ? items.draws : 0,
            instances: n,
            offInstances: off,
            boundRadius,
          });
        }
      } else if (object.isInstancedMesh) {
        const geometry = object.geometry;
        if (geometry.boundingSphere === null) geometry.computeBoundingSphere();
        const n = object.count;
        // Drawn in ranges by square: an instance outside every range is not
        // drawn at all (2), neither on nor off the screen.
        const flags = new Uint8Array(n);
        let drawnInstances = n;
        if (plan && plan.kind === 'instances') {
          flags.fill(2);
          drawnInstances = 0;
          for (let r = 0; r < plan.n; r += 1) {
            flags.fill(0, plan.start[r], plan.start[r] + plan.count[r]);
            drawnInstances += plan.count[r];
          }
        }
        let off = 0;
        let escaped = 0;
        const cached = object.frustumCulled && object.boundingSphere ? scratch.clone().copy(object.boundingSphere) : null;
        for (let i = 0; i < n; i += 1) {
          if (flags[i] === 2) continue;
          object.getMatrixAt(i, instanceMatrix);
          const e = instanceMatrix.elements;
          const zero = e[0] === 0 && e[1] === 0 && e[2] === 0 && e[4] === 0 && e[5] === 0 && e[6] === 0 && e[8] === 0 && e[9] === 0 && e[10] === 0;
          if (zero) {
            off += 1;
            continue;
          }
          const local = scratch.copy(geometry.boundingSphere).applyMatrix4(instanceMatrix);
          if (cached) {
            const d = local.center.distanceTo(cached.center) + local.radius;
            if (d > cached.radius * (1 + 1e-4) + 1e-4) escaped += 1;
          }
          world.copy(object.matrixWorld).multiply(instanceMatrix);
          const s = scratch.copy(geometry.boundingSphere).applyMatrix4(world);
          if (sphereIn(s.center.x, s.center.y, s.center.z, s.radius)) flags[i] = 1;
          else off += 1;
        }
        if (escaped > 0) stale.push({ name, out: escaped, of: n });
        onScreen.set(object, flags);
        if (off > 0) {
          const perInstance = drawnInstances > 0 ? items.tris / drawnInstances : 0;
          const whole = off === drawnInstances;
          const t = Math.round(perInstance * off);
          offTris += t;
          if (whole) offDraws += items.draws;
          offenders.push({
            name,
            type: object.type,
            cause: perItem
              ? 'a drawn square holds it'
              : !object.frustumCulled
              ? 'frustumCulled=false'
              : escaped > 0
                ? 'bound misses its contents'
                : boundRadius > oversizedRadius
                  ? 'oversized bound'
                  : 'partly visible',
            offTris: t,
            offDraws: whole ? items.draws : 0,
            instances: drawnInstances,
            offInstances: off,
            boundRadius,
          });
        }
      } else if (object[Symbol.for('lgp.staticBatch')]) {
        // **A static batch** (`world/staticBatch.ts`, 120 fps plan step 14) is
        // culled as one object, so a merged source that is off the screen is
        // drawn whenever any of its batch is on it. Each source is tested by
        // its own sphere, as an instance is, and its triangles counted.
        const record = object[Symbol.for('lgp.staticBatch')];
        const n = record.sources.length;
        const flags = new Uint8Array(n);
        let off = 0;
        let t = 0;
        for (let i = 0; i < n; i += 1) {
          const [cx, cy, cz, r] = record.sources[i].sphere;
          scratch.center.set(cx, cy, cz);
          scratch.radius = r;
          scratch.applyMatrix4(object.matrixWorld);
          if (sphereIn(scratch.center.x, scratch.center.y, scratch.center.z, scratch.radius)) flags[i] = 1;
          else {
            off += 1;
            t += (record.sources[i].triangles[1] / 3) * passes(object.material);
          }
        }
        onScreen.set(object, flags);
        if (off > 0) {
          const whole = off === n;
          offTris += t;
          if (whole) offDraws += items.draws;
          offenders.push({
            name,
            type: 'static batch',
            cause: whole ? 'bound misses its contents' : 'partly visible',
            offTris: t,
            offDraws: whole ? items.draws : 0,
            instances: n,
            offInstances: off,
            boundRadius,
          });
        }
      } else {
        let visible: boolean;
        if (object.isSprite) {
          visible = true;
        } else {
          const geometry = object.geometry;
          const sphere =
            object.boundingSphere !== undefined && object.boundingSphere !== null
              ? scratch.copy(object.boundingSphere).applyMatrix4(object.matrixWorld)
              : (geometry.boundingSphere === null && geometry.computeBoundingSphere(),
                scratch.copy(geometry.boundingSphere).applyMatrix4(object.matrixWorld));
          visible = sphereIn(sphere.center.x, sphere.center.y, sphere.center.z, sphere.radius);
        }
        onScreen.set(object, visible);
        if (!visible) {
          offDraws += items.draws;
          offTris += items.tris;
          offenders.push({
            name,
            type: object.type,
            cause: !object.frustumCulled ? 'frustumCulled=false' : boundRadius > oversizedRadius ? 'oversized bound' : 'bound misses its contents',
            offTris: items.tris,
            offDraws: items.draws,
            instances: 1,
            offInstances: 1,
            boundRadius,
          });
        }
      }
    }

    // ------------------------------------------------ control 1: three's own count
    const shadowAuto = renderer.shadowMap.autoUpdate;
    const shadowNeeds = renderer.shadowMap.needsUpdate;
    const autoReset = renderer.info.autoReset;
    const target0 = renderer.getRenderTarget();
    renderer.shadowMap.autoUpdate = false;
    renderer.shadowMap.needsUpdate = false;
    renderer.info.autoReset = true;
    const W = 400;
    const H = Math.max(1, Math.round(W / (camera.aspect ?? 1)));
    const RT = renderer.getRenderTarget()?.constructor;
    // The target class: borrow it from the renderer's shadow maps if none is bound.
    let TargetCtor: Any = RT ?? null;
    if (!TargetCtor) {
      game.engine.scene.traverse((o: Any) => {
        if (!TargetCtor && o.isLight && o.shadow && o.shadow.map) TargetCtor = o.shadow.map.constructor;
      });
    }
    // **No shadow map anywhere yet** — a deep link that starts inside a room
    // whose lights cast none (the hotel, the library, the reptile house) never
    // draws the park now: the boot's first frames are held until the room is
    // warm (`core/viewWarmup.ts`), so the sun's map has never been made. Make
    // it, once, by drawing the frame with the sun's key light on; nothing of
    // that frame is measured (control 1 was read above, control 2 draws into
    // its own target).
    if (!TargetCtor) {
      const key = game.world.dayNight.keyLight;
      const wasVisible = key.visible;
      key.visible = true;
      renderer.shadowMap.needsUpdate = true;
      try {
        renderer.render(scene, camera);
      } finally {
        key.visible = wasVisible;
        renderer.shadowMap.needsUpdate = false;
      }
      TargetCtor = key.shadow.map?.constructor ?? null;
    }
    // Record what three really hands to the GPU, so a failed control names the
    // objects the walk got wrong instead of two numbers that differ.
    const reallyDrawn = new Set<Any>();
    const renderBufferDirect = renderer.renderBufferDirect;
    renderer.renderBufferDirect = function (this: Any, ...args: Any[]): Any {
      // Only a call that drew: the culler's wrap may be asked and draw nothing.
      const before = renderer.info.render.calls;
      const drew = renderBufferDirect.apply(this, args);
      if (renderer.info.render.calls > before) reallyDrawn.add(args[4]);
      return drew;
    };
    try {
      renderer.render(scene, camera);
    } finally {
      renderer.renderBufferDirect = renderBufferDirect;
    }
    const infoDraws = renderer.info.render.calls;
    const infoTris = renderer.info.render.triangles;
    const predicted = new Set<Any>(drawnMeshes);
    const describe = (o: Any): string => `${nameOf(o) || o.type}${o.parent ? '' : ' (not in the scene graph)'}`;
    const walkMissed = [...reallyDrawn].filter((o) => !predicted.has(o) && !(o.isInstancedMesh && o.count === 0)).map(describe);
    const walkInvented = drawnMeshes.filter((o: Any) => !reallyDrawn.has(o)).map(describe);

    // ------------------------------------------------ the registry, read back
    let registry: Audit['registry'] = null;
    if (cull) {
      const classes: Record<string, { meshes: number; tris: number }> = {};
      const undecided: string[] = [];
      const moving: string[] = [];
      for (const [object, cls] of cull.census(scene) as Map<Any, string>) {
        let shown = true;
        for (let n = object; n; n = n.parent) if (!n.visible) shown = false;
        if (!shown) continue;
        const items = drawItems(object);
        const entry = classes[cls] ?? (classes[cls] = { meshes: 0, tris: 0 });
        entry.meshes += 1;
        entry.tris += items.tris;
        if (cls.startsWith('undecided:')) undecided.push(`${nameOf(object)} (${cls})`);
        if (cls.startsWith('moving:')) moving.push(`${nameOf(object)} (${cls})`);
      }
      registry = { classes, undecided, moving };
    }
    // Control 2 draws subsets of its own choosing: the culler stands down.
    cull?.restore();

    // ------------------------------------------------ control 2: off-screen draws nothing
    let offPixels = -1;
    let offLitBy: string[] = [];
    let onPixels = -1;
    if (TargetCtor) {
      const target = new TargetCtor(W, H);
      const pixels = new Uint8Array(W * H * 4);
      const SPARE = 31;
      const savedCameraLayers = camera.layers.mask;
      const savedBackground = scene.background;
      const savedFog = scene.fog;
      const restoreMatrices: (() => void)[] = [];
      /** Draws `objects` (their parts of the wanted kind) alone, and marks the pixels they light in `lit`. */
      const renderSet = (wantOn: boolean, objects: readonly Any[], lit: Uint8Array): void => {
        const enabled: Any[] = [];
        for (const object of objects) {
          const flags = onScreen.get(object);
          if (flags instanceof Uint8Array) {
            const want = Array.from(flags).some((f) => f !== 2 && (f === 1) === wantOn);
            if (!want) continue;
            const batch = object[Symbol.for('lgp.staticBatch')];
            const triangles = triangleSets.get(object);
            if (triangles) {
              // Drawn in ranges: only the drawn triangles of the wanted kind,
              // read from the index the ranges were of.
              const geometry = object.geometry;
              const savedIndex = geometry.index;
              const source = triangles.index ? triangles.index.array : null;
              const subset: number[] = [];
              for (let t = 0; t < flags.length; t += 1) {
                if ((flags[t] === 1) !== wantOn) continue;
                const c = triangles.corners[t]!;
                for (let k = 0; k < 3; k += 1) subset.push(source ? source[c + k] : c + k);
              }
              geometry.setIndex(subset);
              restoreMatrices.push(() => geometry.setIndex(savedIndex));
            } else if (batch) {
              // A static batch: draw only the sources of the wanted kind, by
              // handing it an index of just their triangles for this render.
              const geometry = object.geometry;
              const savedIndex = geometry.index;
              const parts = batch.sources.filter((_source: Any, i: number) => (flags[i] === 1) === wantOn).map((source: Any) => source.triangles);
              const subset = new savedIndex.array.constructor(parts.reduce((sum: number, part: [number, number]) => sum + part[1], 0));
              let at = 0;
              for (const [first, count] of parts) {
                subset.set(savedIndex.array.subarray(first, first + count), at);
                at += count;
              }
              geometry.setIndex(new savedIndex.constructor(subset, 1));
              restoreMatrices.push(() => geometry.setIndex(savedIndex));
            } else {
              // Keep the array, then scale every instance of the wrong kind to nothing.
              const saved = object.instanceMatrix.array.slice();
              restoreMatrices.push(() => {
                object.instanceMatrix.array.set(saved);
                object.instanceMatrix.needsUpdate = true;
              });
              const arr = object.instanceMatrix.array;
              for (let i = 0; i < flags.length; i += 1) {
                if (flags[i] === 2 || (flags[i] === 1) !== wantOn) for (let k = 0; k < 16; k += 1) arr[i * 16 + k] = 0;
              }
              object.instanceMatrix.needsUpdate = true;
            }
          } else if (flags !== wantOn) continue;
          enabled.push(object);
          object.layers.enable(SPARE);
        }
        camera.layers.set(SPARE);
        scene.background = null;
        scene.fog = null;
        renderer.setRenderTarget(target);
        renderer.setClearColor(0x000000, 0);
        renderer.clear(true, true, true);
        // Frustum culling off for the control: it must not hide what we are asking about.
        const culled: [Any, boolean][] = [];
        for (const object of enabled) {
          culled.push([object, object.frustumCulled]);
          object.frustumCulled = false;
        }
        renderer.render(scene, camera);
        renderer.readRenderTargetPixels(target, 0, 0, W, H, pixels);
        for (const [object, was] of culled) object.frustumCulled = was;
        for (const object of enabled) object.layers.disable(SPARE);
        for (const restore of restoreMatrices.splice(0)) restore();
        for (let i = 0, p = 0; i < pixels.length; i += 4, p += 1) {
          if (pixels[i]! | pixels[i + 1]! | pixels[i + 2]! | pixels[i + 3]!) lit[p] = 1;
        }
      };
      /**
       * Pixels lit by the wanted kind (of `only`, or of everything). Meshes
       * that share a geometry are drawn in separate renders: each is handed
       * an index of its own for the render, and one geometry holds one index.
       */
      const renderOnly = (wantOn: boolean, only: Any = null): number => {
        const sets: { geometries: Set<Any>; objects: Any[] }[] = [];
        for (const object of onScreen.keys()) {
          if (only !== null && object !== only) continue;
          let set = sets.find((s) => !s.geometries.has(object.geometry));
          if (!set) sets.push((set = { geometries: new Set(), objects: [] }));
          set.geometries.add(object.geometry);
          set.objects.push(object);
        }
        const lit = new Uint8Array(W * H);
        for (const set of sets) renderSet(wantOn, set.objects, lit);
        let n = 0;
        for (let p = 0; p < lit.length; p += 1) n += lit[p]!;
        return n;
      };
      const ColorCtor = game.engine.scene.fog.color.constructor;
      const clearColor = renderer.getClearColor(new ColorCtor());
      const clearAlpha = renderer.getClearAlpha();
      // The matrices the walk measured, not recomposed: an `onBeforeRender`
      // that moves something during control 1 must not move it here.
      const autoWorld = scene.matrixWorldAutoUpdate;
      scene.matrixWorldAutoUpdate = false;
      try {
        offPixels = renderOnly(false);
        if (offPixels > 0) {
          // Name what lit them: each mesh's off-screen part drawn alone.
          const lit: [string, number][] = [];
          for (const [object, flags] of onScreen) {
            const any = flags instanceof Uint8Array ? Array.from(flags).some((f) => f === 0) : flags === false;
            if (!any) continue;
            const n = renderOnly(false, object);
            if (n > 0) lit.push([`${nameOf(object)} (${n} px)`, n]);
          }
          offLitBy = lit.sort((a, b) => b[1] - a[1]).slice(0, 8).map(([name]) => name);
        }
        onPixels = renderOnly(true);
      } finally {
        scene.matrixWorldAutoUpdate = autoWorld;
        camera.layers.mask = savedCameraLayers;
        scene.background = savedBackground;
        scene.fog = savedFog;
        renderer.setClearColor(clearColor, clearAlpha);
        target.dispose();
      }
    }
    renderer.setRenderTarget(target0);
    renderer.shadowMap.autoUpdate = shadowAuto;
    renderer.shadowMap.needsUpdate = shadowNeeds;
    renderer.info.autoReset = autoReset;

    offenders.sort((a, b) => b.offTris - a.offTris || b.offDraws - a.offDraws);
    results.push({
      pass: pass.name,
      drawn: { meshes: drawnMeshes.length, draws: drawnDraws, tris: drawnTris },
      off: { draws: offDraws, tris: offTris },
      control: { infoDraws, infoTris, offPixels, offLitBy, onPixels, walkMissed, walkInvented },
      offenders,
      stale,
      unculled,
      oversized,
      registry,
    });
  }
  return results;
}

/** `window.__perf.context().clock` — `CheckClockState` in `core/checkClock.ts`. */
interface ClockState {
  readonly seconds: number;
  readonly stopAt: number;
  readonly stopped: boolean;
  readonly heldFrames: number;
  readonly heldBy: Readonly<Record<string, number>>;
}

/**
 * Waits for the world's clock to stop at the scene's moment, then for
 * {@link HELD_FRAMES} more frames drawn with it held, and checks she is where
 * the scene says she is at that moment. Nothing here is timed: the moment is
 * the page's own (`?clock=`), so how fast this machine draws changes how long
 * the wait is and nothing else.
 */
async function settle(page: Page, scene: Scene, loads: readonly string[]): Promise<{ clock: ClockState; loadsAtStop: number }> {
  type Perf = { frameCount: number; context(): Record<string, unknown> };
  const stoppedAt = await page.waitForFunction(
    () => {
      const perf = (window as unknown as { __perf?: Perf }).__perf;
      if (!perf) return false;
      const clock = perf.context()['clock'] as ClockState | null | undefined;
      // A game without `?clock=` would never stop; say so rather than time out.
      if (clock === undefined || clock === null) return { missing: true, frame: 0 };
      return clock.stopped ? { missing: false, frame: perf.frameCount } : false;
    },
    undefined,
    { timeout: BOOT_TIMEOUT_MS, polling: 200 },
  );
  const { missing, frame } = (await stoppedAt.jsonValue()) as { missing: boolean; frame: number };
  // A boot that reloaded before its clock stopped is harmless — the page
  // audited is the last, whole one, its clock run from nothing — but one that
  // reloads after this is not: see `runScene`.
  const loadsAtStop = loads.length;
  if (missing) {
    throw new Error('the page reports no `clock` — this game has no `?clock=` (core/checkClock.ts), so no moment can be pinned');
  }
  await page.waitForFunction(
    (until) => ((window as unknown as { __perf?: Perf }).__perf?.frameCount ?? 0) >= until,
    frame + HELD_FRAMES,
    { timeout: BOOT_TIMEOUT_MS, polling: 100 },
  );
  const context = await page.evaluate(() => (window as unknown as { __perf: Perf }).__perf.context());
  const clock = context['clock'] as ClockState;
  if (!clock.stopped || Math.abs(clock.seconds - scene.clock) > 1e-6) {
    throw new Error(`the world's clock reads ${clock.seconds.toFixed(3)} s (${clock.stopped ? 'stopped' : 'running'}), not stopped at ${scene.clock} s — not the moment asked for`);
  }
  const where = String(context['space']);
  if (!where.startsWith(scene.space)) {
    throw new Error(`at ${clock.seconds.toFixed(3)} s on the world's clock she is in '${where}', not '${scene.space}…' — the moment audited is not in this space`);
  }
  if (scene.riding && context['riding'] !== true) {
    throw new Error(`at ${clock.seconds.toFixed(3)} s on the world's clock she is not riding — the moment audited is not on the ride`);
  }
  return { clock, loadsAtStop };
}

/**
 * **Stale bounds over time, not at one instant.** A cached bound goes stale as
 * the instances move, so one frame can miss it: on CI the hotel's motes were
 * outside theirs about two seconds in, and inside it at one. After the audit
 * the world runs on for {@link SWEEP_SECONDS} of its own seconds and is looked
 * at every {@link SWEEP_EVERY} steps ({@link installStaleSweep}).
 */
async function sweepStale(page: Page): Promise<{ findings: StaleFinding[]; looks: number; from: number; to: number }> {
  type Clock = { state(): ClockState; extend(seconds: number): void };
  await page.evaluate(installStaleSweep, SWEEP_EVERY);
  const from = await page.evaluate((seconds) => {
    const clock = (window as unknown as { __checkClock: Clock }).__checkClock;
    clock.extend(seconds);
    return clock.state().seconds;
  }, SWEEP_SECONDS);
  await page.waitForFunction(() => (window as unknown as { __checkClock: Clock }).__checkClock.state().stopped, undefined, {
    timeout: BOOT_TIMEOUT_MS,
    polling: 200,
  });
  const swept = await page.evaluate(() => {
    const w = window as unknown as { __checkClock: Clock; __staleSweep: { findings(): StaleFinding[]; looks(): number } };
    return { findings: w.__staleSweep.findings(), looks: w.__staleSweep.looks(), to: w.__checkClock.state().seconds };
  });
  return { ...swept, from };
}

async function runScene(
  name: string,
  scene: Scene,
): Promise<{
  result?: Audit[];
  space?: string;
  clock?: ClockState;
  gpu?: string;
  /** What is drawn though too small: from the game's camera, then from {@link FAR_UP}. */
  smalls?: readonly Smalls[];
  sweep?: { findings: StaleFinding[]; looks: number; from: number; to: number };
  /** Loads before the moment, when there was more than one: the last is the boot audited. */
  reloadedBefore?: readonly string[];
  error?: string;
}> {
  const args = ['--mute-audio', ...(process.env.SWIFTSHADER === '1' ? ['--use-angle=swiftshader', '--enable-unsafe-swiftshader'] : [])];
  const browser = await launchServedBrowser(chromium, { channel: 'chromium', headless: true, args });
  const errors: string[] = [];
  const seeds: number[] = [];
  const loads: string[] = [];
  const opened = Date.now();
  /** Loads seen when the clock stopped at the moment; any after it are another boot. */
  let loadsAtStop = Number.POSITIVE_INFINITY;
  const reloadedAfter = (): string | null =>
    loads.length > loadsAtStop ? `the page loaded again after its moment (${loads.join('; ')}) — the audit or the sweep ran on another boot` : null;
  try {
    const context = await browser.newContext({ viewport: { width: 1000, height: 700 }, deviceScaleFactor: 1 });
    const page = await context.newPage();
    page.on('pageerror', (e) => errors.push(String((e as Error)?.message ?? e)));
    page.on('console', (message) => {
      const said = /park seed (\d+)/.exec(message.text());
      if (said) seeds.push(Number(said[1]));
    });
    // Every load of the page, so a reload cannot pass unseen: a dev server's
    // full reload (vite sends one to the first page after a source edit), an
    // update gate. One after the moment would mean the audit or the sweep ran
    // on a boot that was not at it.
    page.on('load', () => loads.push(`${((Date.now() - opened) / 1000).toFixed(1)} s ${page.url()}`));
    await page.goto(at(scene), { waitUntil: 'domcontentloaded', timeout: 60_000 });
    const settled = await settle(page, scene, loads);
    const clock = settled.clock;
    loadsAtStop = settled.loadsAtStop;
    // The culler is a lazy chunk that files the world over its first frames:
    // the audit is of the frame it draws once that is done.
    await page.waitForFunction(
      () => {
        const g = (window as unknown as { game?: { itemCull: { enabled: boolean; last: { filed: number; queued: number } } | null; miniGames: { hidesPark: boolean } } }).game;
        const c = g?.itemCull;
        if (!g || c === null || c === undefined) return false;
        return !c.enabled || g.miniGames.hidesPark || (c.last.filed > 0 && c.last.queued === 0);
      },
      undefined,
      { timeout: BOOT_TIMEOUT_MS, polling: 200 },
    );
    const result = await page.evaluate(auditInPage, OVERSIZED_RADIUS_M);
    const facts = await page.evaluate(() => {
      const context = (window as unknown as { __perf: { context(): Record<string, unknown> } }).__perf.context();
      return { space: String(context['space']), gpu: String(context['gpu']) };
    });
    const smalls: Smalls[] = [];
    for (const up of name === 'park' ? [0, FAR_UP] : [0]) {
      const found = await page.evaluate(tooSmallInPage, [up, TOO_SMALL_PX, UNSEEN_PX, REFERENCE_HEIGHT_PX] as [number, number, number, number]);
      if (found) smalls.push(found);
    }
    // After the audit, which it must not disturb: it runs the world on.
    const sweep = await sweepStale(page);
    const wrong = seeds.filter((s) => s !== SEED);
    if (seeds.length === 0) return { error: `${name}: the page never reported its park seed, so the pin to ${SEED} is unproven` };
    if (wrong.length > 0) return { error: `${name}: asked for park seed ${SEED}, the page built ${wrong.join(', ')}` };
    if (errors.length > 0) return { error: `${name}: page errors: ${errors.slice(0, 3).join(' | ')}` };
    const reloaded = reloadedAfter();
    if (reloaded) return { error: `${name}: ${reloaded}` };
    return { result, space: facts.space, gpu: facts.gpu, clock, sweep, smalls, ...(loads.length > 1 ? { reloadedBefore: [...loads] } : {}) };
  } catch (error) {
    // A reload under the audit usually surfaces as a page that has lost its
    // game half way through an evaluate; say which, not just the symptom.
    const reloaded = reloadedAfter();
    if (reloaded) return { error: `${name}: ${reloaded} (it surfaced as: ${String((error as Error)?.message ?? error).split('\n')[0]})` };
    return { error: `${name} (${scene.path}): ${String((error as Error)?.message ?? error).split('\n')[0]}${errors.length ? ` — page errors: ${errors.slice(0, 3).join(' | ')}` : ''}` };
  } finally {
    await browser.close().catch(() => {});
  }
}

const say = (line: string): void => {
  process.stderr.write(`[cull-audit] ${line}\n`);
};

try {
  const response = await fetch(`${BASE}/`);
  if (!response.ok) throw new Error(`HTTP ${response.status}`);
} catch (error) {
  throw new Error(
    `check:cull-audit: nothing is serving ${BASE} (${String(error)}). ` +
      'Run `pnpm run check:served-cull-audit`, or point CHECK_CULL_AUDIT_URL at your own dev server.',
  );
}

/**
 * **In the castle's hall, nothing of the park is drawn that cannot be seen**
 * (`core/shutIn.ts`). At each moment the frame is drawn with the rule and
 * without it: the two pictures must be the same, and what is drawn with it is
 * the hall's own while the door ahead is shut, and has the park in it, but
 * less than all of it, while that door is part open.
 */
const HALL_MOMENTS = [
  { clock: 30, ahead: 'shut' },
  { clock: 40, ahead: 'part open' },
] as const;
/** What there is to see in the hall: its own, the castle's walls round it, the track and its cars, and her. The ground is cut under the trench. */
const HALLS_OWN = ['castle-show', 'castle-doors', 'skyCruiser', 'player', 'parade', 'highlights', 'inkPass', 'anchor-plots/anchor:building', 'garden/terrain'];
/** Pixels of 700,000 that may differ: a crack at a shut door has no daylight behind it to show. */
const HALL_SPARE_PIXELS = 150;

async function auditHall(): Promise<string[]> {
  const wrong: string[] = [];
  const browser = await launchServedBrowser(chromium, { channel: 'chromium', headless: true, args: ['--mute-audio', ...(process.env.SWIFTSHADER === '1' ? ['--use-angle=swiftshader', '--enable-unsafe-swiftshader'] : [])] });
  try {
    const page = await (await browser.newContext({ viewport: { width: 1000, height: 700 }, deviceScaleFactor: 1 })).newPage();
    let was = 0;
    for (const { clock, ahead } of HALL_MOMENTS) {
      const scene: Scene = { path: '/skyride-castle', clock, space: '', riding: true, offDraws: 0, offTris: 0 };
      if (was === 0) await page.goto(at(scene), { waitUntil: 'domcontentloaded', timeout: 60_000 });
      else await page.evaluate((more) => (window as unknown as { __checkClock: { extend(s: number): void } }).__checkClock.extend(more), clock - was);
      was = clock;
      await settle(page, scene, []);
      const seen = await page.evaluate((own) => {
        type Any = any; // eslint-disable-line @typescript-eslint/no-explicit-any
        const game = (window as Any).game;
        const show = game.world.castleShow;
        const renderer = game.engine.renderer;
        const gl = renderer.getContext();
        const drawn = (rule: boolean): { park: Map<string, number>; draws: number; pixels: Uint8Array } => {
          const park = new Map<string, number>();
          let draws = 0;
          const direct = renderer.renderBufferDirect;
          const [w, h] = [gl.drawingBufferWidth, gl.drawingBufferHeight];
          const pixels = new Uint8Array(w * h * 4);
          show.wallsAreGlass = !rule;
          // Outside the culler's own wrap, so each is counted by what the graphics card is then given.
          renderer.renderBufferDirect = (camera: Any, scene: Any, geometry: Any, material: Any, object: Any, group: Any): void => {
            const before = renderer.info.render.calls;
            direct.call(renderer, camera, scene, geometry, material, object, group);
            const more = renderer.info.render.calls - before;
            if (more === 0 || camera !== game.view) return;
            draws += more;
            const path: string[] = [];
            for (let up = object; up && !up.isScene; up = up.parent) path.unshift(up.name || up.type);
            const where = path.slice(0, 2).join('/');
            if (!own.some((one) => where === one || where.startsWith(`${one}/`))) park.set(where, (park.get(where) ?? 0) + more);
          };
          try {
            game.render();
            gl.readPixels(0, 0, w, h, gl.RGBA, gl.UNSIGNED_BYTE, pixels);
          } finally {
            renderer.renderBufferDirect = direct;
            show.wallsAreGlass = false;
          }
          return { park, draws, pixels };
        };
        const all = drawn(false);
        const cut = drawn(true);
        let differ = 0;
        let lit = 0;
        for (let i = 0; i < cut.pixels.length; i += 4) {
          if (cut.pixels[i]! + cut.pixels[i + 1]! + cut.pixels[i + 2]! > 60) lit += 1;
          if (Math.max(Math.abs(cut.pixels[i]! - all.pixels[i]!), Math.abs(cut.pixels[i + 1]! - all.pixels[i + 1]!), Math.abs(cut.pixels[i + 2]! - all.pixels[i + 2]!)) > 6) differ += 1;
        }
        const sum = (park: Map<string, number>): number => [...park.values()].reduce((a, b) => a + b, 0);
        return { doors: [show.doors.openness(0), show.doors.openness(1)] as number[], differ, lit, park: [...cut.park.keys()], parkDraws: sum(cut.park), allParkDraws: sum(all.park), draws: cut.draws, allDraws: all.draws };
      }, HALLS_OWN);
      const open = seen.doors[1]!;
      say(`the hall       at ${clock} s, the door ahead ${(open * 100).toFixed(0)}% open: ${seen.draws} draws where there were ${seen.allDraws}; of the park ${seen.parkDraws} of ${seen.allParkDraws}; ${seen.differ} pixels differ, ${seen.lit} lit`);
      if (ahead === 'shut' ? open !== 0 : !(open > 0.2 && open < 0.8)) wrong.push(`the hall: at ${clock} s the door ahead is ${(open * 100).toFixed(0)}% open, not ${ahead}, so this measures nothing`);
      if (!(seen.lit > 1000) || seen.allParkDraws < 50) wrong.push(`the hall: CONTROL — at ${clock} s only ${seen.lit} pixels were lit and ${seen.allParkDraws} draws of the park are made without the rule`);
      if (seen.differ > HALL_SPARE_PIXELS) wrong.push(`the hall: at ${clock} s, the door ahead ${ahead}, ${seen.differ} pixels change when what cannot be seen is left out (${HALL_SPARE_PIXELS} at most): something seen is not drawn`);
      if (ahead === 'shut' && seen.parkDraws > 0) wrong.push(`the hall: ${seen.parkDraws} draws of the park behind shut doors: ${seen.park.slice(0, 6).join(', ')}`);
      if (ahead !== 'shut' && (seen.parkDraws === 0 || seen.parkDraws >= seen.allParkDraws)) wrong.push(`the hall: ${seen.parkDraws} of ${seen.allParkDraws} draws of the park through a part-open door, where some and not all can be seen`);
    }
  } catch (error) {
    wrong.push(`the hall: ${String((error as Error)?.message ?? error).split('\n')[0]}`);
  } finally {
    await browser.close().catch(() => {});
  }
  return wrong;
}

const only = process.env.ONLY ? new Set(process.env.ONLY.split(',')) : null;
const failures: string[] = [];
const dump: Record<string, unknown> = {};
let measured = 0;
if (!only || only.has('hall')) {
  measured += 1;
  failures.push(...(await auditHall()));
}
for (const [name, scene] of Object.entries(BUDGETS)) {
  if (only && !only.has(name)) continue;
  const started = Date.now();
  const { result, space, clock, gpu, sweep, smalls, reloadedBefore, error } = await runScene(name, scene);
  const secs = ((Date.now() - started) / 1000).toFixed(0);
  if (error || !result || !clock || !sweep) {
    failures.push(error ?? `${name}: no result`);
    say(`${name}: FAILED to measure (${secs} s) — ${error}`);
    continue;
  }
  if (result.length === 0) {
    failures.push(`${name}: no scene was being drawn, so nothing was audited`);
    continue;
  }
  measured += 1;
  dump[name] = { space, clock, gpu, passes: result, sweep };
  const held = Object.entries(clock.heldBy).map(([on, frames]) => `${on} for ${frames} frames`).join(', ') || 'nothing';
  say(`${name.padEnd(14)} the moment: ${clock.seconds.toFixed(3)} s on the world's clock (asked ${scene.clock} s; it waited on ${held}) — ${gpu}`);
  if (reloadedBefore) say(`  the page loaded ${reloadedBefore.length} times before its moment (${reloadedBefore.join('; ')}); audited the last, whole boot`);
  let offDraws = 0;
  let offTris = 0;
  for (const audit of result) {
    offDraws += audit.off.draws;
    offTris += audit.off.tris;
    const c = audit.control;
    say(
      `${name.padEnd(14)} ${String(space).padEnd(14)} ${audit.pass}: drawn ${audit.drawn.meshes} meshes, ${audit.drawn.draws} draws, ${audit.drawn.tris} tris` +
        ` | OFF-SCREEN ${audit.off.draws} draws, ${audit.off.tris} tris | ${secs} s`,
    );
    say(`  control: three counted ${c.infoDraws} draws, ${c.infoTris} tris; pixels from off-screen set ${c.offPixels}, from on-screen set ${c.onPixels}`);
    for (const o of audit.offenders.slice(0, 8)) {
      say(
        `    ${o.offTris.toString().padStart(9)} tris ${o.offDraws.toString().padStart(3)} draws  ${o.cause.padEnd(26)} ` +
          `${o.offInstances}/${o.instances} inst, r ${Number.isFinite(o.boundRadius) ? o.boundRadius.toFixed(0) : '∞'} m  ${o.name}`,
      );
    }
    if (audit.offenders.length > 8) say(`    … ${audit.offenders.length - 8} more offenders`);
    if (audit.unculled.length) say(`  frustumCulled=false and drawn: ${audit.unculled.length} (${audit.unculled.slice(0, 6).join(', ')}${audit.unculled.length > 6 ? ', …' : ''})`);
    if (audit.oversized.length) say(`  bound wider than ${OVERSIZED_RADIUS_M} m: ${audit.oversized.join(', ')}`);
    // Controls fail the check whatever MEASURE says: an instrument that fails its control measured nothing.
    if (c.infoDraws !== audit.drawn.draws || c.infoTris !== audit.drawn.tris) {
      failures.push(
        `${name}: CONTROL — the walk predicted ${audit.drawn.draws} draws / ${audit.drawn.tris} tris, three drew ${c.infoDraws} / ${c.infoTris}; the audit is not describing the frame` +
          ` (three drew but the walk missed: ${c.walkMissed.slice(0, 5).join(', ') || 'nothing'}; the walk predicted but three skipped: ${c.walkInvented.slice(0, 5).join(', ') || 'nothing'})`,
      );
    }
    if (audit.registry) {
      const r = audit.registry;
      const classes = Object.entries(r.classes).sort((a, b) => b[1].tris - a[1].tris);
      say(`  registry: ${classes.map(([cls, v]) => `${cls} ${v.meshes} (${v.tris} tris)`).join(', ')}`);
      if (r.moving.length > 0) say(`  NOT COVERED by the grid: ${r.moving.length} mesh(es) found moving, drawn whole by three — declare them (itemCullRoots): ${r.moving.slice(0, 6).join(', ')}${r.moving.length > 6 ? ', …' : ''}`);
      if (r.undecided.length > 0) failures.push(`${name}: the culler's registry has never heard of ${r.undecided.length} drawable mesh(es): ${r.undecided.slice(0, 6).join(', ')}`);
    } else if (name !== 'mini-game scene') {
      say(`  registry: NOT CHECKED — no culler on this pass`);
    }
    if (c.offPixels !== 0) failures.push(`${name}: CONTROL — what the audit called off-screen lit ${c.offPixels} pixels; its "off-screen" is wrong (lit by: ${c.offLitBy.join(', ') || 'no one mesh alone'})`);
    if (!(c.onPixels > 0)) failures.push(`${name}: CONTROL — what the audit called on-screen lit ${c.onPixels} pixels; the pixel read cannot see anything`);
  }
  // **Too small to draw** (`core/tooSmall.ts`).
  for (const [i, found] of (smalls ?? []).entries()) {
    const from = i === 0 ? 'the game\'s camera' : `${FAR_UP} m up`;
    say(`  too small, from ${from}: ${found.hidden} left out, ${found.drawn} drawn, ${found.leftOut.length} of them under ${TOO_SMALL_PX} px; kept on purpose: ${found.kept.join(', ') || 'none'}`);
    for (const { name: what, px } of found.leftOut) failures.push(`${name}: drawn though only ${px.toFixed(2)} px in radius, from ${from}: ${what} — every small thing is left out by one rule (core/tooSmall.ts)`);
    if (i > 0 && found.hidden < 100) failures.push(`${name}: CONTROL — from ${from} only ${found.hidden} things were too small to draw; the view is not a far one`);
  }
  // **Stale bounds**: at the audited moment, and over the sweep after it. One
  // line per mesh, however often it was seen out.
  const stale = new Map<string, string>();
  for (const audit of result) {
    for (const s of audit.stale) stale.set(s.name, `${s.out} of ${s.of} instances outside the bound three culls by, at ${clock.seconds.toFixed(3)} s`);
  }
  for (const f of sweep.findings) {
    if (!stale.has(f.name)) {
      stale.set(f.name, `up to ${f.worst} of ${f.of} instances outside the bound three culls by, first at ${f.firstAt.toFixed(3)} s, by up to ${f.overshoot.toFixed(3)} m`);
    }
  }
  say(
    `  stale bounds: swept ${sweep.from.toFixed(3)}–${sweep.to.toFixed(3)} s of the world's clock, ${sweep.looks} looks — ` +
      (stale.size === 0 ? 'none' : `${stale.size} mesh(es)`),
  );
  const knownStale = scene.knownStale ?? 0;
  if (stale.size > knownStale) {
    for (const [mesh, how] of stale) failures.push(`${name}: stale bound — ${mesh}: ${how} (three may cull it while on screen); ${stale.size} found, ${knownStale} tolerated`);
  } else if (stale.size > 0) {
    say(`  NOT COVERED: ${stale.size} stale bound(s) tolerated here (ceiling ${knownStale}) — three may cull these while on screen; fix them and lower the ceiling:`);
    for (const [mesh, how] of stale) say(`    ${mesh}: ${how}`);
  }
  if (MEASURE) continue;
  const headroom = scene.headroom ?? HEADROOM;
  const drawCeiling = Math.max(FLOOR_DRAWS, Math.ceil(scene.offDraws * headroom));
  const triCeiling = Math.max(FLOOR_TRIS, Math.ceil(scene.offTris * headroom));
  say(`  budget: off-screen draws ${offDraws} / ceiling ${drawCeiling}, off-screen tris ${offTris} / ceiling ${triCeiling}`);
  if (offDraws > drawCeiling) failures.push(`${name}: ${offDraws} draws a frame for meshes wholly off the screen, ceiling ${drawCeiling} (measured ${scene.offDraws})`);
  if (offTris > triCeiling) failures.push(`${name}: ${offTris} triangles a frame off the screen, ceiling ${triCeiling} (measured ${scene.offTris})`);
}

if (OUT) writeFileSync(OUT, JSON.stringify(dump, null, 2));
say(`audited ${measured} of ${Object.keys(BUDGETS).length} spaces on park seed ${SEED}; the game camera's frustum only (the shadow pass culls against the light's)`);
if (failures.length > 0) {
  console.error(`\ncheck:cull-audit FAILED:\n  - ${failures.join('\n  - ')}`);
  process.exitCode = 1;
} else if (MEASURE) {
  say('MEASURE=1: counts printed, budgets not asserted (controls were)');
} else {
  console.log('check:cull-audit: every space is within its off-screen budget, and both controls held.');
}
