# HANDOFF — The Adventures of Keeb-Kerb (#791, game only)

Branch `feat/keeb-kerb-791`, worktree `.claude/worktrees/keeb-kerb`. Engineer (Opus).
Scope: the sub-game only (`src/minigames/keebKerb/`), its checks, the `check`
chain entry, and the `/keeb-kerb` deep link. NOT the building, cabinet, save,
keychain or `/arcade` (branch `feat/arcade-791`, PR #792).

Dev server/preview: port 5841 `--strictPort`, kill by PID. Headless playwright-core only.

## Contract (src/minigames/keebKerb/api.ts) — pushed
- `loadKeebKerb({ reachedLevel, finished, onProgress?, onComplete?, startLevel? }): Promise<MiniGame>`
- levels 0-based; `KEEB_KERB_LEVELS` owns the count; `KEEB_KERB_ID = 'keebKerb'`.
- onProgress(reachedLevel) only grows; onComplete once per visit, final level only.
- finish({id, outcome:'finished'|'quit'}) to leave.

## Milestones
1. [x] api.ts pushed; look.ts pushed (keychain reads it)
2. [x] draft PR #795
3. [x] all 4 levels playable via /keeb-kerb (meadow polished; clouds/candy/night are first drafts)
4. [x] all levels, inhale/spit, float, checkpoints, celebration (finale card + sparkles)
5. [x] touch controls (portrait + landscape), checked at 390x844 and 844x390
6. [x] checks written + wired: check:keeb-kerb (shard 1, node) and check:served-keeb-kerb (shard 9,
       browser via with-dev-server; env CHECK_KEEB_KERB_URL). Raw: check:keeb-kerb-browser.
   - node check proved red x4 (top row blocked; float disabled; SWALLOW_DISTANCE=-1; flags never home).
   - browser check green locally (111 programs before == after; onComplete once; touch 390x844).
     First run caught a real bug: pad overlapped Inhale at 390 wide -> pad width min(8.6rem, 40vw).
   - browser red-proofs (dev server 5841, park seed 5):
     run 1, B1 onComplete on every level + B2 `new MeshNormalMaterial` on swallow -> EXIT=1:
       "after level 1: onComplete fired 1 time(s) (deep link saw 1), expected 0" ...
       "GL programs: 111 when the curtain opened, 112 after playing every level — 1 created mid-play"
     run 2, B3 controls.claim() without stopPropagation + B4 keyboard axis ignored -> EXIT=1:
       "level 1: the scripted run ended at 'play' (x=1.57, y=2.91) after 150.1 s" (B4)
       "portrait: holding ◀ moved her 0.27 m facing 1", "tapping Spit! while full did not spit",
       "holding ▶ and tapping Jump ended at 'play' (x=23.60)" (B3)
     restored -> green EXIT=0 at 443bd473 (all 4 levels ~22 s each by keyboard; 111 == 111 programs).
7. [x] screenshots on qa-screenshots: arcade-791/keeb-kerb/*.png (17 files; refreshed 992796b0 after the camera fix)
   https://raw.githubusercontent.com/jimhigson/land-of-good-places/qa-screenshots/arcade-791/keeb-kerb/00-title.png
8. [x] level polish pass: near-sky clouds/stars on every level, puffy cloud platforms, bigger night
       stars + moon, neutral bounce light (clouds were tinted green), scenery on clouds/night.
   9e60f6de camera: feet 60% down, but the view never rises past level top + 1.8 m — floating at the
       ceiling shows the level below; portrait 390x844 shows a whole level. Browser check green after.
   75978ac7 clear card says "made it across!" when no berries (was "found 0 berries").
9. [ ] sound (none yet). Levels 2-4 layouts are first drafts — playtest with Eleri.

## The look (Jim, 2 Dec): "like Kirby, but yellow and pink checks"
- look.ts: checkA 0xffe27a / checkB 0xff8fbf, shape.checksAround 8, cream face patch, round button
  eyes, long pink floppy ears, sprout, NO arms, mint boots + cream cuffs. Removed belly/limb/bodyFlare.
- figure.ts = the ONE builder (boot-safe: three, ./look, art/style/{materials,checkerSphere}; NOT in
  LAZY_MODULES): keebKerbBallGeometry(detail), keebKerbBallMaterial(), createKeebKerbFigure({size,
  detail, outlines}) with pose {facing,time,walk,stride,vy,onGround,puff,inhale,full,squash,blink,nod,grin}.
  hero.ts is a thin wrapper. Keychain (#792) and pet (#799) use it.
- art/style/checkerSphere.ts came byte-for-byte from feat/arcade-791 1f825dfe — do NOT edit without
  telling main (the placement engineer owns the copy on their branch too).
- (the stride side branch is merged and deleted.) Pose also has stride, earDroop (pet asked).
- Jim wants a playable sandbox to try the ENGINE first: do not polish levels 2-4 before his feedback.

## Jim's round 2 (2 Dec, after the sandbox): cute expressive hero, copy abilities, play faster
WAY OF WORKING: Jim's tweaks first, small steps, live dev server on 5841 (--host; LAN
http://192.168.0.99:5841/keeb-kerb), one or two lines to main after each step, push each step.
1. [x] faster — tuning.ts owns every feel number (old values in `was` comments). c3473fa0.
2. [x] expressive hero — figure.ts `expressive: true` (game only; charm + pet byte-identical: matrix
   snapshot cmp, scratchpad/keeb-kerb-795/droop.mts vs charm-baseline.txt). Bean body (LOOK.hero),
   bigger face, 6 expressions (calm/happy/determined/surprised/full/ouch), auto-blink, spring ears,
   squash spring in view.ts. 03ef8a71. Sheet: qa-screenshots arcade-791/keeb-kerb/keeb-kerb-hero-expressions.png
3. [x] copy abilities — abilities.ts (data: Bubble/Spark/Leaf/Boing, carried by Bubbo u, Zippit z,
   Leafling l, Boinker k), trinkets.ts (ONE owner of each ability's head trinket, worn by creature
   and by her; figure.ts `crown` anchor, expressive only), sim/view/hud. Meadow screens 0-2 have one of each.
   - Jim's tweak (ab806697): inhale puts it in her CHEEKS (full, hero.mouthful = its ability);
     X spits, DOWN (↓/S, phone: wide ▼ "Gulp!" key under the pad arrows) swallows and only then gives
     the ability (gulp squeeze + colour flash). Drop = Q or tap the badge. With an ability, tap X uses
     it ON RELEASE; hold X (TUNING.holdToInhale) inhales — so a bubble/zap never pops the target first.
   - HUD badge bottom left (icon + name, how-to line on desktop); on touch it sits above the pad,
     max-width = pad width (it overlapped Inhale once — proved red). Keyboard hint centres beside it.
   - fixed on the way: Mumbles' faces were buried inside their bodies (eyes z 0.30 < surface 0.366).
4. [x] check:flat-primitives (57bc15f2): control now excuses `Math.PI / 2 + angle`; minigame sites flat-ok.
5. [x] checks cover abilities (c4bc047c, 207122bb):
   - check:keeb-kerb section 6 plays them in the sim (meadow screen 0, ground y=2, her x=2, Bubbo 4.6,
     Mumble 6.5). Red by mutation: M1 catch grants at once + M4 no shake -> 7 failures; M2 use on press
     -> 5 ("blew 1 bubble(s) on the press", "pops 1 -> 2"); M2+M3 gulp grants nothing -> 7. Restored green.
   - check:keeb-kerb-browser: suck Bubbo -> Down -> badge Bubble -> bubble -> Q drop; portrait ▼ gulps
     Zippit; badge tap drops; badge never overlaps Inhale (red once at 390x844) nor the hint (red at
     1280x800 and 1024x700 with the old layout). Green at 207122bb, 111 == 111 programs.
   - screenshots: qa-screenshots arcade-791/keeb-kerb/keeb-kerb-{abilities-worn,abilities-used,
     ability-creatures,holding-desktop,gulp-flash,holding-phone,gained-phone}.png
6. [x] portrait framing (e65417fb, Jim: "bigger looks better sure"): view.ts PORTRAIT_* — aspect < 0.8 shows
   6.4 m across (was 8.2), feet 68% down, look-ahead 1.9 m. Before/after:
   qa-screenshots arcade-791/keeb-kerb/keeb-kerb-portrait-before-after.png. Browser check green after it.
7. [x] Jim's tweak "powers aren't distinctive enough ... not just a hat" (62f0aa71 + check):
   - outfits.ts = one owner of each power's whole-body look (palette via rig.paint: checks' vertex colours
     + material uniforms; ears swapped/raised; items; stance; face). figure.ts rig is expressive-only;
     charm byte-identical (cmp). Hero no longer wears head trinkets; creatures still do.
   - transform: hero.ts spin + pop over TRANSFORM_TIME 0.5 s, swap at halfway.
   - check:keeb-kerb section 7: pairwise front-silhouette change >= 0.25 (measured min 0.37), distinct
     check colours, exact revert. Red: M5 no paint-back + M7 sprout not reset -> 2 failures; M8 same
     palette -> 1; M6 recolour-only Spark -> "silhouettes differ by 0.00". Browser check 111 == 111.
   - shots: qa-screenshots arcade-791/keeb-kerb/keeb-kerb-powers-{5up,walking-5up,thumbnails}.png
8. [x] levels 2-4 content (c8205712, 5538eeeb): +1 screen each, every power placed (night has all four),
   candy's sealed berry crate, plain creatures recoloured off the power hues. New checks: every power
   creature catchable from a standing spot within 3.2 m (red: meadow Leafling at y=5, moved to row 8);
   plain-creature hue >= 12 deg from every power (red: old 3/4/2 deg). Browser check green, 111 programs.
   Shots: qa-screenshots arcade-791/keeb-kerb/keeb-kerb-level-{2,3,4}-screens.png
9. [ ] waiting on Jim's verdict on the power transformations (keeb-kerb-powers-5up.png).
   NOTE: a 3D Artist is remodelling Keeb-Kerb in Blender (branch art/keeb-kerb-blender, contract
   art/blend/KEEB_KERB_CONTRACT.md). Do NOT extend the primitive figure's look; keep KeebKerbPose stable so
   the glb swap is internal to figure.ts. Review the contract against everything figure.ts animates.
10. [x] Jim: "level 3 didn't load" = the HMR dev server (Safari "Importing a module script failed" 3 s after
   an edit reload; 1000+ unbundled modules from a Mac at load ~100), not level 3. Level 3 loads in dev and
   prod, Chromium and WebKit, phone and desktop.
   RULE NOW: Jim only ever gets a stable snapshot, never :5841.
   - scratchpad/keeb-kerb-795/snapshot/publish.sh: builds the clean HEAD to builds/<sha>, flips `current`.
   - snapshot/server.mjs <current> 5843 <log>: SPA fallback, 0.0.0.0, request log (time, IP), no-cache
     index/sw/version. Arm with `kill -USR1 <pid>` AFTER verifying the URL (phone + desktop): exits 10 min
     after arming with no non-Mac request, or 30 min after the last one. Mac's own requests don't count.
   - snapshot/reload.mts: persistent-profile check that a reload gets the new build (passed 00497f23 ->
     07cf2508 in 5.7 s with the service worker active on 127.0.0.1).
   - First snapshot: 07cf2508 on http://192.168.0.99:5843/keeb-kerb?level=3, server PID 24391.
11. [x] CI shard 9 red on b70d2e8b: HUD top row overflowed at 390 on CI's font, squeezing ✕ to 34 px off
   screen. 2777c1d9: level name ellipsises, ✕ never shrinks, <360 px phones get smaller thumbs; browser
   check fails a squeezed ✕ and lays out 320x640 (red 4 failures before, green after).
12. [x] RAGDOLL EARS (Jim: "if we can, do it - ragdoll ears"). f5feb3fe..835851b4.
   - earChain.ts: verlet chain per ear in WORLD space, fixed EAR_STEP 1/120; springs/limits/lengths/
     collision worked in the head's frame; head transform interpolated (lerp/slerp/lerp) for steps between
     frames; drag damps swing relative to the anchor only; teleport (>3 widths/frame) resets to rest.
     Hands back one direction per segment -> figure sets joint quaternions (fromUnitVectors from -Y).
   - figure.ts: opt-in `earPhysics: EarTuning` (hero passes TUNING; charm/pet path untouched, charm
     snapshot byte-identical). Ears cut into 3 capsules (+ inner strips) that lay out straight as the old
     one-piece ear. rig.earAt(index, distance) -> {joint, y} (Bubble wand rides the tip). Pose gains
     earStiffness/earDrag multipliers (outfits: Spark 3.5 stiff, Boing 0.7 + drag 0.85, Leaf 1.4, Bubble
     0.85). Ragdoll figures swivel to a new facing (TURN_EASE 0.04 s) instead of snapping: a snap is a
     jump no frame rate agrees on.
   - COLLISION RULE (root cause of "ears stick straight out"): the approved one-piece ear rests half sunk
     into her side (middle 0.049 in, inner edge 0.187). Margin is derived = -(approved middle-line sink),
     measured "in from the side" (sinkInto) both when derived and when enforced. Positive margin = the
     ears were levered out horizontal.
   - check:keeb-kerb section 8 (real hero, 5 looks, sim-recorded run, 30/60/144 fps): surface (vertices +
     points along long edges; capsules have no mid-side vertices) never sinks deeper than the approved ear
     (0.187) + 0.02 past 0.2 of the pivot [0.199]; >= 0.15 off the pose's own aim somewhere [1.50];
     every joint < 1e-3 widths/s within 4 s held still [5.2e-4]; chain alone: 240 fps == 120, 60/90 within
     0.07 [0.021], 30 within 0.13 [0.058], reruns identical.
   - RED proofs: no collision 0.498 in; no drag 1.3e-2 widths/s; one step per frame 0.957 drift; frozen
     chain 0.281 drift; always-at-aim 0.000 off the aim. (LESSON: commit before mutating; a
     `git checkout` restore once wiped uncommitted edits.)
   - 074f4af7 stiffer springs (1100/800: at 900/350 the tips curled in and lay against her); ed2a47e2
     gravity is EarDrive.down = holder's own -up (planet; check:flat-primitives caught world -Y).
   - Snapshot ed2a47e2 sent to main 15:05 (closed unvisited 15:15; superseded by fc4c13f8).
13. [x] PERSONALITIES (Jim: "boing should be excitable, spark angry etc"). b8abd9a3, fc4c13f8.
   - personas.ts: PERSONA_FACES per look (rest/going/bumped/treat) + Persona.act adds moves to the Stance
     and sets face/grin/nod. Idle beats are STATELESS functions of the pose clock (slot of its gap + hash)
     — a stateful first version broke check:keeb-kerb "losing a power puts her back exactly". State is
     only reaction ages (bump/treat/landing) and an idle ramp (SETTLE_IN 0.3 s).
   - figure.ts faces: + cheerful (smile x1.4), cross (narrowed lids 0.36, V brows 0.62, short pout, puff
     0.75), shy (^ ^ eyes, small smile, blush 0.45); gleeful grin wider. Outfits lost `face`.
   - HeroPose gains `walking` (0..1); HeroModel.acted exposes the face/nod for checks.
   - view.ts: Boing + berry = big sparkle burst.
   - check:keeb-kerb section 9 (red: no moves 18 failures, one face 9, cross-as-calm caught).
   - Snapshot fc4c13f8 sent to main 15:38 (server PID 55672 on :5843, armed).
14. [x] GLB SWAP (game hero is the Artist's figure). d24014dd..6ebfdf22.
   - glbAsset.ts: loadKeebKerbAsset('hero'|'pet') = chunkPart (retry) of the packed base64 module,
     GLTFLoader.parseAsync, cached per page; readKeebKerbAsset(kind, bytes, {images:false}) for Node.
   - glbFigure.ts: createKeebKerbGlbFigure(asset, {outlines, earPhysics}) -> KeebKerbFigure + rig
     (rig.authored, rig.wearLook). Reads keebKerbPersonas.json (Artist's: atlas, frames, expressions,
     slots, accents (PALETTE names), personas incl. quaternions). Pet = same call with the 'pet' asset.
   - hero.ts createHero(asset|null): glb when given (KeebKerb.ts awaits loadKeebKerbAsset('hero')
     behind the curtain); null = primitive (checks). Hero passes stride = walking (rest pose when still).
   - outfits.ts: on rig.authored builds no shape and holds no stance (palette, effects, motion only);
     stance.coil drives Boing's springs. personas.ts reads rest nod/tilt from the JSON (PERSONA_REST);
     tuning's baseTilt/bubbleNod/sparkNod/leafNod/leafTilt/boingNod removed. earBoingDrag 0.85 -> 1.
   - earChain.ts: bends (per-segment rest shape, carried with the parent), holds (springs bear gravity
     along her own up: rests in the modelled arch), rims + edgeMargin (flat ear edges kept out),
     collision now the SHORTEST way out of the solid of revolution (outline closed at both poles) -
     the old straight-in-from-the-side threw Spark's ear off the top of her head.
   - check:keeb-kerb: the Artist's figure section + glb ragdoll run. RED proofs (each alone, restored):
     no holds -> "rests 0.105 from the shape"; no rims -> "sank 0.057 into her"; packed byte changed ->
     "keebKerbLowGlb.ts does not hold keebKerbLow.glb"; coils always shown -> "shows another look's
     keebKerb-coil-*"; face slot = LOOK.face -> "610 of 61154 vertices not painted"; atlas col/row
     swapped -> "a blink shows cell 0,0.25, not 'shut'"; ear raise sign flipped -> "ear-L-0 rests 0.360
     rad from the Artist's pose". Green: 0.002 into her (most 0.02), 0.86 off aim, rest 0.040 (most 0.05).
   - Charm byte-identical (droop.mts + cmp) after all of this.
   - check:boot-chunk ok (glbs are lazy chunks: hero 1.38 MB, pet 305 KB; both in sw.js precache).
     check:keeb-kerb-browser green on 5841 (115 programs before == after). check:flat-primitives:
     two object-local expressions marked flat-ok (83226728).
   - PHONE MEMORY (scratchpad gpumem.mts wraps texStorage2D/texImage2D/bufferData, 390x844 dpr3):
     the atlas is ONE GL texture 2048x1024 = 10.7 MB with mips (eye/mouth clones share it);
     textures 101.1 -> 111.7 MB vs fc4c13f8 primitive; buffers 39.5 -> 39.6 MB; JS heap ~+2-3 MB.
   - Snapshot 83226728 on http://192.168.0.99:5843/keeb-kerb?level=1 (PID 20534, armed 17:3x), sent
     to main with the pet note (loadKeebKerbAsset('pet') + createKeebKerbGlbFigure(asset,
     {outlines, earPhysics: TUNING})). Screenshots: qa-screenshots arcade-791/keeb-kerb/keeb-kerb-glb-{looks,phone}.png
   - CI: GitHub creates NO pull_request check suites for PR #795 since be2afda5 (16:34): empty commit
     45eaeb91 and a close/reopen (main) both created nothing. WORKAROUND (main's instruction): after
     EVERY push run `gh workflow run ci.yml -R jimhigson/land-of-good-places --ref feat/keeb-kerb-791`.
     A dispatch skips the PR preview job (its if: needs event pull_request) - snapshot stands in.
   - be2afda5's red shard 1 was check:flat-primitives (fixed in 83226728).
   - 45eaeb91 GREEN: run 46934512706 (dispatch) 44 jobs success, Checks + Procgen invariants success.
   - Snapshot server idled out 17:36Z before Jim looked; restarted 20:18Z PID 60752, re-armed.
   - Mac load avg 252 (main, 20:1x): at most ONE heavy job at a time; no local "second witness" runs.
     Local check:node needs Node 26: `eval "$(fnm env --shell zsh)"; fnm use --install-if-missing`.
   - (old note) then personas (Jim approved the Blender personas: base cheerful, Bubble
     dreamy/giggly, Spark cross, Leaf shy, Boing excitable; behaviour + reactions, tuning in tuning.ts);
     then merge art/keeb-kerb-blender @2b0b3029 and swap to the glb (contract: 4 bones + tip per ear,
     ear-*-0 is the hinge, rest bend arches out then hangs -Y -> EarChain needs per-segment rest bends;
     glbs out of the boot chunk; keychain stays primitive).

Scratch files live in scratchpad/keeb-kerb-795/ (fleet rule: never at the scratchpad root).

## State / decisions
- three.js (not 2D canvas): host draws+warms a Scene; toon primitives = park look.
- sim.ts is pure (no three), fixed STEP 1/120; levels.ts ASCII screens 16 wide.
- ALL levels built at init (view.ts), shown one at a time -> no mid-play programs.
- MiniGameHost.openGame({id,accent,create}) added for booth-less games (deep link; cabinet reuses).
- /keeb-kerb (title card) and /keeb-kerb?level=N (1-based) in main.ts; deep link saves nothing.
- Touch harness gotcha: CDP Input.dispatchTouchEvent touchEnd's touchPoints = the points that
  ENDED (not the remaining set). To tap Jump while holding the pad: touchStart [jump id] then
  touchEnd [jump id].
- Window debug handle `__keebKerb` (DEV only): phase, levelIndex, sim, reached, progressCalls, completeCalls.
- Verified headless (dev server 5841): desktop keyboard + 390x844 touch both finish level 1, no console errors.
- 5420a9e4: KeebKerb.runSim reads the controls only on a frame that will step (a 120 Hz frame can take
  zero steps and would spend a tap's latch on nothing). Reasoned, typechecked, browser check green —
  NOT proven by a red run (can't force zero-step frames deterministically from playwright).

## CI
- Every shard red on this branch from 09:19 on 2 Dec is NOT this code: `Install Chromium` dies in dpkg
  (libasound2-data 1.2.15.3-1ubuntu1.2 vs installed 1ubuntu1.1) on every cache hit, all branches.
  Another agent's PR #796 (fix/ci-install-chromium) fixes it. Once it merges: merge main into this
  branch, push, and confirm shard 1 (check:keeb-kerb) and shard 9 (check:served-keeb-kerb) green on CI.

## Preview URLs
- newest: take it from PR #795's latest "Deploy PR preview" comment; never assemble one.
- b72a5d9 (all 4 levels, before polish/pad fix): https://pr-795-b72a5d9-land-of-good-places.blockstack.workers.dev/keeb-kerb
  loaded headless: desktop title -> Space -> meadow finished by keys in ~27 s; 390x844 card tap starts,
  thumb buttons visible; 0 console errors. Sent to main (SendMessage) for Jim.

## Review + QA round (2 Dec evening) - TODO, tick as done
Review comment 7358743467 (changes requested) + QA via main. ONE heavy job at a time (Mac load ~250).
Preview 63fff181 verified headless (phone+desktop, 0 errors): https://pr-795-63fff18-land-of-good-places.blockstack.workers.dev/keeb-kerb?level=1
- [x] R1 check:boot-chunk LAZY_MODULES += glbAsset.ts, glbFigure.ts, art/assets/keebKerbGlb.ts,
      keebKerbLowGlb.ts, keebKerbPersonas.json, personas.ts (66 asserted). RED: static import of
      glbFigure in main.ts -> "FAIL src/minigames/keebKerb/glbFigure.ts is in the boot set" + the JSON.
- [x] R2 skeleton.dispose() in glbFigure dispose. check:keeb-kerb-browser "visits": 3 open/leave cycles,
      green 75/75/75 textures, 754 geometries. RED (no skeleton.dispose): 80/85/90 -> "each visit leaves 5 texture(s)".
- [x] R3 08274604. whole-of-her, personality, ragdoll all on createHero(ARTIST_HERO), 30/60/90/120/144.
      FOUND + FIXED a real bug: EarChain.advance lerped decomposed head matrices; her matrix is sheared, so
      sub-steps saw a different head (joint drift 0.52 @144, 0.59 @30 vs 120). Now decomposes only the
      frame's move about the head's position (rigid), keeps shear: 0.062 @60/90/144 (EAR_RATE_DRIFT 0.07),
      0.215 @30 (HERO_RATE_DRIFT_30 0.3, Boing; others < 0.13). Silhouettes measured facing 1 (as drawn):
      closest 0.30 (0.24 straight on, a view the game never shows). Primitive ragdoll run removed.
      RED (3 mutations, one run, 76 failures): frameStep=drive.frame -> "at 60 fps an ear joint drifts 0.670";
      rig.paint(null) -> "no power and bubble paint her checks the same"; face always calm -> "personality:
      the figure draws 'cheerful' exactly as it draws 'calm'".
- [x] R5 58c5d077. Artist @98392e26 merged; EAR_ROOT/EAR_CLEAR = TABLES.earClearance (throws if missing/<=0).
      Power colours: PALETTE keeb* names (values unchanged); ABILITY is the one table (colour, accent,
      palette); outfits read ABILITY[x].palette + PALETTE names. slotColour throws (missing accent, unknown
      PALETTE name, unknown slot); base accent slots = ear colour on purpose (measured: all accent vertices
      are on power-only meshes). RED (probe, control NO THROW first): 5 JSON mutations all throw with names.
      NOT moved: look.ts (her own colours; a no-import leaf the charm/pet read; already one owner),
      levels.ts/view.ts/props.ts scenery hex (not power colours) -- report to main.
- [x] Q1 KeebKerb.cardAnswered() spends presses every frame of clear/finale; only after opensAt counts;
      TUNING.finaleLockout 2 s (cards keep 0.5). Browser clause mashThroughLockout (game clock, DEV handle
      phaseTime/cardPressesIgnored): green 13 + 37 presses thrown away. RED (old queue): "level 1's card:
      8 Space press(es) during its lockout closed it ('play', level 2)" + finale "('left the game')".
- [x] Q2 5dfbe05d touchTip per power + fall tip; toast wraps (max-content, max-width calc(100% - 2rem - safe areas)).
      Browser clause tipsFitThePhone (fb5dedbc): green "says 'Spark! Tap the Zap! button to zap!'; all 5 touch
      tips wrap inside 390 px". RED: keyboard tip -> "names a key"; nowrap -> "spans 28..770 px of 390".
- [x] visits clause re-instrumented (fb5dedbc): renderer texture count includes the PARK (bakedFace redraw,
      speech bubble) -> 75/75/76 with no leak = flaky. Now dispose listeners on the game's world; RED without
      skeleton.dispose: "visit 3 left 5 of the 348 things in its world undisposed: bone texture of ...".
- [x] Q3 Artist @4173e5fc (determined eye cell only, smiling squint); merged + repacked 400ee2f6.
- Review item 4 (enemies primitive): Jim says leave them. Should-fix (not required):
  [x] 120 fps cost: hero.pose+matrices, headless Chromium, 2880 frames 5 looks: 0.116 ms mean (Mac),
      0.474 mean / 1.0 p95 at CPU x4, 0.728 / 1.5 at x6 (scratch herocost.mts). Not a real phone.
  [x] load waterfall 8207de66 (api.ts HERO_GLB_CHUNK started with the game chunk).
  [x] PR body rewritten (review/QA section on top).
  [ ] sim-time deadlines in browser check, charm identity clause (not done; optional).
- PR had gone CONFLICTING with main (#793 shards 15/16) -> no pull_request CI. Merged main 9e68cd44,
  package.json rebuilt from main's scripts + mine, parsed: 0 lost steps. CI 46986766164 GREEN on 9e68cd44.
  Preview https://pr-795-9e68cd4-land-of-good-places.blockstack.workers.dev/keeb-kerb?level=1: desktop
  loads, 0 errors; phone run timed out under load avg 60-80 (screenshot shows curtain closing over park) --
  re-verifying. Dev server on 5841 restarted after the merge: pnpm PID 27893, vite node 27901.

## Re-review (comment 7372614169): 30 fps hero limit split
- HERO_RATE_DRIFT_30 0.3 removed. Hero at 30 fps: every look but Boing held to EAR_RATE_DRIFT_30 0.13
  (measured base 0.081, bubble 0.113, spark 0.059, leaf 0.068); Boing alone BOING_RATE_DRIFT_30 0.25
  (measured 0.215; soft ears + never-still stance). Summary now prints each look's 30 fps drift.
- RED, in the band the old 0.3 missed: (A) earChain `along` held to half-frames -> Spark 0.207 > 0.13;
  (B) steps between frames lag 10% (`along*0.9` when < 1) -> Boing 0.252 > 0.25 (no power 0.439, bubble 0.477).
- trinkets.ts leaf parasol stalk: LOOK.sproutStem instead of a typed 0x4caf50 (reviewer nit).
- Re-QA is on 75375ef7's preview; this push touches only the check and that one same-value colour.

## Figure kit for the pet (#801) - ddaf8e45
- Why: #801's pet and the game both statically imported glbAsset/glbFigure/tuning -> a 63 KB auto-named chunk
  shared by two lazy chunks -> check:boot-chunk clause 4 red on #801.
- `figureKit.ts` = the one lazy entry: re-exports loadKeebKerbAsset, createKeebKerbGlbFigure, TUNING,
  createKeebKerbFigure, KEEB_KERB_LOOK, KEEB_KERB_PERSONAS (the JSON). Reached ONLY via chunkPart +
  `await import()`. The game's door is `gameKit.ts` (top-level `await FIGURE_KIT.load()`, because sim.ts
  reads TUNING as it loads); every game module imports those from gameKit, never from the modules directly.
  figure.ts/look.ts had to go through the kit too: they are not boot on this branch (the keychain charm that puts them in the boot is on #801; clause 5 allows boot),
  so a direct import split them into a shared chunk (seen: figure-*.js, then look-*.js).
- check:boot-chunk clause 5 "lazy kits": each kit's modules must sit in its entry's chunk (or the boot),
  and that chunk must be a dynamic entry named after the kit. Green: "1 lazy kit(s) each one chunk".
- RED (a) sim.ts back to `import { TUNING } from './tuning'`: clause 4 on tuning-*.js from KeebKerb and
  figureKit, plus clause 5 "tuning.ts is in assets/tuning-*.js, not the kit's assets/figureKit-*.js".
  (b) gameKit importing the kit statically: "the kit ... is in assets/figureKit-*.js, which is not its own
  dynamic chunk - something imports it statically" (two figureKit chunks emitted).
- Verified locally on ddaf8e45: tsc 0, check:boot-chunk 0, check:keeb-kerb 0, check:keeb-kerb-browser 0
  (dev server 5841, PIDs 52540/52566, killed).
- Shape sent to the pet engineer af0661e19cb0ba6c6 (chunkPart source 'src/minigames/keebKerb/figureKit.ts').

## STOPPED 3 Dec ~09:15 (Jim halted all agents). Unfinished items for #795, all go in ONE push:
1. **Hooray hold (re-QA Q1 fail)**, WIP committed here and NOT verified:
   - tuning.ts `cardLockout` 0.5 -> 1.5 (finaleLockout 2 unchanged).
   - KeebKerb.ts: new `cardShownAt` (set at each showCard, null at every phase reset, on the debug surface);
     cardAnswered(…, hold) counts a press only when `phaseTime - cardShownAt > hold`.
   - check-keeb-kerb-browser.mts: `mashLikeAChild(page, label, phase, hold, 'key'|'thumb')` replaces
     mashThroughLockout. It presses IN THE PAGE (a rAF loop on the game's clock dispatches synthetic Space or
     Jump-button pointer events) every 0.2 s from the goal until 1 s past `.kk-card` appearing. It asserts the
     card is still up, then still up past the hold, with every press thrown away. It runs on level 1's card,
     the finale and the portrait card (thumb). `untilCardOpens(page, hold)` replaced the fixed 2000 ms waits
     before a card press, which a 1.5 s hold would have made flaky.
   - The earlier CDP-paced version passed locally (8 presses, still up at 2.20 s, finale 2.70 s, phone 2.13 s).
     The in-page version was mid-run when stopped. RUN IT FIRST.
   - TODO: prove red on 75375ef7. Make a detached worktree, copy in this check, serve it on its own port, and
     expect "it went on to 'play', level 2 while she was still mashing, ~0.6 s after it appeared; hold 0.5 s".
     Record the output in the PR body.
   - TODO: confirm with QA that check:keeb-kerb (the Node ear-drift check, the only guard for the shear bug) is
     in CI: package.json `check:shard-1` includes it, so parse the scripts to confirm.
2. **Drift limits**: DONE, pushed 810b96cf (EAR_RATE_DRIFT_30 0.13, BOING_RATE_DRIFT_30 0.25, both proved red).
3. **trinkets nit**: DONE, pushed 810b96cf (LOOK.sproutStem).
4. **figureKit**: DONE, pushed ddaf8e45 (see above). The pet #801 has adopted it (2e2dbad7), and their
   boot-chunk is green.
- CI: the runs on 810b96cf/ddaf8e45/debc6690 were cancelled by later pushes, so no head is green yet. After the
  Hooray push: wait for CI, send the coordinator the head sha, refresh the preview link and verify it headless.
- No processes running: dev server 57223/57235 killed, check run stopped.
