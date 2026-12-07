# HANDOFF — railway bridge as one Blender shell (3D Artist)

Branch `art/bridge-one-shell`, worktree `.claude/worktrees/bridge-blender`.

## CURRENT (7 Dec 2026, late) — triangle cut + LOD brief

- **Part 1 done** (c4510281, merged e710e6f6, CI green, preview
  `pr-892-e710e6f`): 25 590 → 14 850 tris, GLB 707 → 430 KB, every stone kept.
  Ring thinning to `CHORD_TOLERANCE` 1 mm, passing seams cleared, grooves
  mitre. `top|bridge parapet` baseline 0.30 (end-post capsule now anchors on
  the coping chamfer). Shots uploaded: qa-screenshots
  `892-bridge-one-shell/part1-{before,after,compare}-{iso,mouth,foot}.png`.
- **Part 2 pushed** (the commit after e710e6f6): far level `bridge-far` built
  and baked in `bridge_shell_build.py` section 6 (`far_level`, `far_atlas`,
  `bake_far`; `Unroll` shared with `paint`); export packs every mesh;
  `bridgeShell.ts` `bridgeShellFarModel/Material`; `bridgeLod.ts` chooses by
  `projectedShare` with `lodLevelBetween` (0.52 / 0.62), hooked in
  `Game.noteView`; `shownAlone` on both meshes; check:bridge-shell measures
  both. Far: 1316 tris, 149 KB. Seed 5 at 118 m: tris 1 711 960 → 1 698 426,
  frame 8.3 ms both (vsync-capped), CPU p50 6.5 both.
- fdd917f3: CI green, preview `pr-892-fdd917f`, local test:procgen 2418/2418.
  Shots uploaded: `892-bridge-one-shell/part2-{iso,mouth,foot,switch-near,
  switch-far,switch-compare}.png`. Near views identical to part 1 (0.13 % /
  0 % px > 8/255); at the switch, near vs far differ only along mortar lines
  (mean 2/255 over the bridge's box). Reported to coordinator.

## RULING (Jim via coordinator, 7 Dec 2026, latest — supersedes the question below)

*"just fix the rendering and the rest will come when we get a real physics
engine, no need to model that crap"*. A collision mesh in Blender was asked
for and then dropped before any of it was written. So:
- **Option A stays** (the model's own coping on today's parapet line);
  colliders and walk surfaces byte-identical to main (census-proven, 277ae090).
- `check:collider-fit`: widen ONLY `top|bridge parapet` to the measured worst,
  comment quoting Jim + date + "goes away when colliders come from meshes
  under Rapier"; tighten the loose bridge keys; parse old vs new baseline and
  confirm no other key went up.
- Then milestone 1: merge main, check + test:procgen + build, draft PR, CI
  green, preview loaded, `/spawn` + `/view` onto seed 5's bridge, screenshots.

## Milestone 1 state (draft PR #892)

- First CI run (3e1277bf): `Park N still accepted` red on 8+ seeds, all
  `check:coplanar` NEW `garden|garden/terrain|park-train/railway-bridges/bridge/shell`
  (0.05–0.12 m², stand-off 5–9 mm). Cause: at a ramp toe the parapet has gone,
  the model's top = road surface → ground, zero slope, so the 0.25 m strips
  beside the road lay on the grass. Fix 4644a179: `bridgeDeform.ts` `realTop`
  sinks the top by `TOE_SINK` (drop − 1 cm = 5 cm) × (1 − smoothstep(hump /
  10 cm)), so the toe crosses the ground at an angle. Seed 13 sweep clean.
- The sink moved `check:collider-fit` `placeOne|bridge parapet` to 0.678
  (seed 0 (-60.9, -23.8), the first 0.39 m wall at a toe, 22/32 probes miss;
  0.374 on the same solid with TOE_SINK=0). Baseline set to 0.68 (d7310fff);
  vs main 1.13 it is still lower. Parsed compare: only `top|bridge parapet`
  raised.
- Merged origin/main #889 (ab626543); chain step sets = main + check:bridge-shell.
- **CI shard 6 red: `check:boot-chunk` boot set 5671 KB > 5120 KB budget.**
  Main is 4017 KB; `bridgeShellGlb.ts` (base64) is 1684 KB of the boot set.
  The model must come down to ≲ 1000 KB base64 (≈ 750 KB binary) to fit
  with headroom. Plan (in progress): export post-process writes POSITION
  int16 (node translation/scale), TEXCOORD_0 int16 (quantum in node extras +
  KHR_texture_transform), drops NORMAL (each copy's smoothing fan id rides in
  COLOR_0's alpha; `bendGeometry` groups by (point, fan)), images WebP.
  Estimated 1293 KB → ~760 KB binary → boot ≈ 4970 KB.
  **DONE (20a28acc, 141c95c9):** 707 KB; boot set 4909 KB; check:bridge-shell
  16/16 closed 0 folded (least cos 0.250), coplanar OK, collider-fit OK (0
  loose), flat-primitives OK. Local screenshots v3 identical to v2.
  Local test:procgen: 7 failures, all the same 240 s *timeout*, on a machine at
  load 26–45 (other agents) — not assertions; CI decides.
- Local `check:deep-links` timed out twice (120 s) while I was running heavy
  measurements alongside: rerun alone before believing it.
- **Local runs must use Node 26**: `fnm exec --using=26.14.0 pnpm run …`
  (default node is 25 and `check:node` fails the chain at once).

## SCOPE CHANGE (coordinator, 7 Dec 2026 — supersedes the phase-2 brief below)

Jim stopped all physics work (a third-party engine is being investigated).
**Dropped: #813 (tunnel walls on the fence line), #814 (vault colliders),
deleting `KNOWN_FAILURES.bridgeWedge`.** Keep: one canonical Blender model,
bent per crossing, closed-shell proof, the rendering (normal map, material,
ART_DIRECTION exception). **Today's colliders stay exactly as they are**;
`check:collider-fit` must pass against them. If the bent drawn surface would
sit away from today's colliders anywhere: STOP and tell the coordinator,
never change a collider.

Done since (pushed, e59cf323):
- `check-solids.mts` is main's (bridgeWedge restored).
- `bridges.ts` colliders/walk surfaces are main's construction on
  `bridgeShape`; `parapetLineOf(shape)` (bridgeShape.ts) is the one owner of
  the parapet line + coping rule (0.6 m rings, coped where ≥ 0.28 m at both
  rings, lift 0.2). ParkTrain/fence/route are main's.
- Census `scripts/tmp-bridge-census.mts` (scratch): raw walls/vaults, every
  registered bridge solid on a 0.25 m grid, every Bridge/platform query.
  Seed 5 identical to main (1e-10); a 0.1 mm coping mutation reads 1e-4.
  All-16 run: see below.
- Model: tunnel walls back at ARCH_SPAN_HALF (3.2), square across; footing
  seams removed; the bend's parapet top = the collider top (`bend.topAt`).
  Rebuilt: 25590 tris, 1293 KB, closed in Blender.

Measured since (pushed, b4891df1; main #870 merged in, 94f7b388):
- Census, all 16 parks: walls, vaults, registered solids, Bridge/platform
  queries identical to main (1e-10). Seed 5 mutation control red.
- check:bridge-shell: 16/16 closed, 0 folded, least cosine 0.250.
- Seed 5 screenshots (own server :5867): scratchpad `shots/v2-s5-*.png`.

**THE OPEN QUESTION — handed to the coordinator, waiting for a ruling.**
The model's coping is one fixed extent (±14.75 m, laid where the canonical
parapet is ≥ 0.28 m tall); today's colliders take the coping lift (+0.2 m)
from a per-bridge, per-side rule (±9.9 m … full length). One model cannot
carry per-bridge coping ends. Scratch instrument `scripts/tmp-parapet-fit.mts`
(drawn top under the wall line vs the parapet collider's top, every cm), all
16 parks, 32 sides:
- main today: drawn ABOVE collider by > 10 cm over 12.8 m (worst +0.33),
  BELOW by > 10 cm over 135.1 m (worst −0.34) (coping-block gaps).
- branch now (option A, model's coping on today's line): ABOVE over 38.1 m
  (worst +0.205: the model's coping where today's rule has none, 15 parks),
  BELOW over 27.1 m (worst −0.35).
- Option B tried (drawn top ramped onto the collider's at today's coping
  ends, patch in scratchpad `optionB-ramp.patch`): 6/16 parks fold (faces cut
  through by the ramp), and the model's own coping ends notch the top.
- Option C (needs the coordinator: a collider change): parapet colliders take
  the lift from the model's coping (0.2 m up/down on the stretches above);
  drawn == collider; was the branch's earlier state; 0 folds.

check:collider-fit on option A: **FAILS** — `WORSE top|bridge parapet: 0.280 m,
baseline 0.23 m — seed 5 (18.7, -44.0)` (along −15.6, side +1: today's
collider is coped there, the model's coping ends at −14.75, so the drawn top
is ~0.2 m under the collider). Four bridge keys got better (BASELINE LOOSE:
place/placeOne abutment within tolerance, placeOne parapet 0.412 vs 1.13,
side parapet 0.162 vs 0.25) — re-take once nothing is worse. STOPPED here per
the coordinator's instruction; no collider changed.

Not yet run: test:procgen, full check, build; draft PR; preview; frame time.
Dev server :5867 killed; ../bridge-control removed (recreate with
`git worktree add --detach ../bridge-control origin/main` + pnpm install).
Scratch (untracked, never commit): `scripts/tmp-{bridge-census,parapet-fit,
tri-probe,shots,...}.mts`; main control worktree `../bridge-control`.

## PHASE 2 — CURRENT (Jim's ruling, 7 Dec 2026: ONE canonical model, bent by the game)

Jim reversed phase 1's per-park bake: *"how can a bridge's RENDERING be so tied
into the park's DATA?"* / *"so we need a deformable mesh, right? ie, can bend
around corners, have a slight twist, whatever?"* / *"stretching the stones is
fine, they are just stones"*.

- ONE canonical bridge, authored once in Blender: closed shell, stonework in the
  surface, continuous UVs, the soft normal-map swells (keep them).
- The GAME bends it along each crossing's spine (curve, twist/lean, length,
  hump). No per-park GLBs; parks NOT regenerated.
- Colliders + walk surfaces from the SAME deformation (`check:collider-fit`).
- Prove closure on every bridge in all 16 parks (1 piece, 0 open edges) +
  control on the old bridge.
- Carry over: remove shell/wallTop/ring/coping/plinth meshes + stone kit; fix
  #814; DELETE `KNOWN_FAILURES.bridgeWedge`; #813 walls on the fence line
  (straight up to the arch, no ledge: `TUNNEL_WALL_OFFSET` 2.23 on the rail's
  offset curve) — visible, separate screenshot+link for Jim; toonMaterial
  normalMap option; ART_DIRECTION exception (painted texture); frame time vs
  120 fps.
- Milestone 1: seed 5 deformed in game, DRAFT PR, preview loaded myself,
  `/spawn` + `/view` links + playwright screenshots (own port, --strictPort,
  kill by PID) → coordinator. Milestone 2: all 16, check + test:procgen +
  build exit codes, CI green, same report.
- Scope: bridge only; file anything else and tell the coordinator in one line.

### Census of the 16 parks (scratch `scripts/tmp-bridge-census.mts`, never committed)

Exactly 1 bridge per park. ALL: square to the rail (90.0°), halfAcross 2.025,
roadHalf 1.725, shift 0, ramp length 18.36 each way. They differ only in:
plan bend (turn 0–14.5°, max deviation from straight 0.01–0.25 m), lean
across (−1.08..+1.00 m over the width), crown 4.42–4.65 m and springing
2.51–2.77 m over the ground, deckY −8.3..+1.8. So: no skew, along/across
scale = identity today (keep the mapping general), heights from the game's
own height functions.

### Deformation design

Canonical model coordinates (a = along, c = across, h = layered height).
Plan: `frame.worldAt(a, c, shift)`. Height: piecewise-linear between
reference levels the game already owns (ground−foundation, springing/soffit
via tangentY+archCurve, road bed = surfaceProfile − BED_DROP, road surface,
parapet top = parapetTopFor). Soffit maps exactly onto the rigid arch.
Topology is unchanged, so closure is by construction; the check proves it and
also counts folded (flipped, non-degenerate) triangles.

### Phase 2 state (keep this list current)

Done and pushed:
- `bridgeShape.ts` (levels, one owner), `bridgeCanonical.ts` (canonical
  bridge), `bridgeDeform.ts` (`tunnelWallsAt`, `bridgeBend`, `bendGeometry`,
  `bendSeams`), `src/art/models/bridgeShell.ts` (model + textures),
  `TrainRoute.offsetPointAt` (fence and tunnel walls share it), toonMaterial
  `normalMap`/`normalScale`/`vertexColors`, `glb.ts` `readGlbImages` /
  `readGlbNodeExtras`.
- `bridges.ts` rewritten: one bent `shell` mesh per crossing; colliders cut
  from the same shape/bend (parapets, tunnel walls `'bridge abutment'` on the
  fence line, vault slices); `Bridge.bend` exposed.
- Pipeline: `pnpm run blend:bridge-shell` = export:bridge-canonical → Blender
  build → export (quantized normals/colours, KHR_mesh_quantization) →
  pack:bridge-shell. 21352 tris, 1112 KB.
- `check:bridge-shell` (shard 18): all 16 parks 1 piece / 0 open / 0 crowded /
  0 folded, least face cosine 0.352, controls on every park, stale-skeleton
  refusal. Procgen invariant `everyBridgeIsOneClosedShell` shares
  `scripts/lib/bridge-shell-measure.mts`.
- Folds found and fixed IN THE BEND (not the check): parapet top ≥ road
  surface; soffit knot past the wall = springing's share of the band, eased
  into the ramp map by `SOFFIT_EASE_TO`; foundation straight across; along
  seams at 2.23/3.2; buried wall footing cut every 0.5 m. Cutting every
  across-standing face was tried and was WORSE (slivers on soffit strips).

To do (milestone 1 then 2):
- delete stone kit + bridgeStonework.ts + old scripts (export-bridge-skeleton,
  dump-bridge-constants, pack-bridge-stones, bridge_stones_*.py) + package
  scripts; fix CLAUDE.md line naming bridge_stones as the headless example.
- check-solids: delete `KNOWN_FAILURES.bridgeWedge`; collider-fit baseline
  re-take for bridge keys; measure-bridge-parapet / diag scripts that read
  'wallTop'; coplanar baseline.
- #813/#814 invariants; ART_DIRECTION exception; ASSET_MANIFEST #48/#32.
- screenshots (playwright, own port), draft PR, preview links; frame time.

## PHASE 1 (done, reported; per-park parts now obsolete)

## State

- [x] design note (below)
- [x] skeleton exporter `scripts/export-bridge-skeleton.mts` (TS → JSON)
- [x] control exporter `scripts/export-bridge-obj.mts` + checker `art/blend/bridge_shell_check.py`
- [x] Blender build script for seed 5 (`art/blend/bridge_shell_build.py`),
      export (`bridge_shell_export.py`), renders (`bridge_shell_render.py`),
      old textures painted by the game's own code
      (`scripts/export-bridge-old-textures.mts`)
- [x] manifold proof on the new bridge (the exported `.glb`) + control
- [x] comparison renders (`art/renders/bridge-shell/`)
- [x] report to the Overseer (SubagentHandback) — phase 1 STOPS here; phase 2 awaits the Overseer

## Findings worth keeping (phase 1)

- **Relief without folds**: joints are three bisect planes (joint ± JOINT_HALF),
  never an inset; depth is a function of distance to the stone's edge; fold
  vertices move by the least-squares offset over the planes they lie on;
  triangulate *before* displacing; relax depth where a face turns over (judged
  against its pre-relief normal and against `kind_normal`). 589 flipped faces
  → 0 (12 caught and relaxed on the way, printed every build).
- **outside_halfAcross 0.63 mm is the envelope's own chord**: the bare envelope's
  edge midpoints stand 0.66 mm past the analytic `halfAcross` (straight chords
  of a curved plan). Measured against the envelope's *surface*, nothing stands
  out more than 0.14 mm.
- **Determinism**: element order after `bisect_plane` varies run to run (memory
  addresses), and BMesh ops break ties by it (dissolve_limit, triangulate,
  link_faces order) → triangle counts differed between runs. Fixed by
  `canonical()` (rebuild the mesh sorted by position after the weld) and an
  order-free cluster sort in `inward()`; geometry hash now identical run to run.
  MikkTSpace tangents were the last non-reproducible bytes (1 float in 130,776),
  so the GLB carries no tangents (three derives them from derivatives).
- **Toon ramp × normal map**: the game's hard 4-band ramp turns any normal map
  into hard-edged patches wherever N·L sits near a band edge (and the sun moves,
  so every face does at some hour). Fine detail (4–40 cm, 18°) read as
  camouflage; now one broad band (0.4–1.3 m, 7°, super-Gaussian cut-off) so a
  band edge is a soft wavy line per stone. **Open art question for Jim.**

## Commands

```
LGP_SEED=5 node --no-warnings --import ./scripts/ts-extension-resolver-register.mjs \
  scripts/export-bridge-skeleton.mts art/blend/bridge_shell/seed-5.skeleton.json
LGP_SEED=5 node --no-warnings --import ./scripts/ts-extension-resolver-register.mjs \
  scripts/export-bridge-obj.mts <scratch>/old
blender --background --factory-startup --python-exit-code 1 \
  --python art/blend/bridge_shell_check.py -- <scratch>/old/bridge-0.obj
node --no-warnings --import ./scripts/ts-extension-resolver-register.mjs \
  scripts/export-bridge-old-textures.mts <scratch>/old

nice -n 15 blender --background --factory-startup --python-exit-code 1 \
  --python art/blend/bridge_shell_build.py          # → seed-5.blend (~70 s)
nice -n 15 blender ... --python art/blend/bridge_shell_export.py -- 5   # → seed-5.glb
blender ... --python art/blend/bridge_shell_check.py -- art/blend/bridge_shell/seed-5.glb
nice -n 15 blender ... --python art/blend/bridge_shell_render.py -- <scratch>/old 5
```

## Result (seed 5, `bridge-146.0`, build 6845377e78, GLB sha256 5261c20e…)

- `bridge_shell_check.py` on **the exported GLB**: **PASS** (exit 0) — 1 piece,
  0 boundary, 0 multi-face, 0 wire, 0 inconsistent winding, volume 350.56 m³,
  23,770 triangles. The 0.5 mm weld only rejoins glTF's seam splits (32,679 →
  11,887); the build itself has 0 vertex pairs within 0.5 mm.
- Controls: today's bridge **FAIL** (exit 1, numbers below); the new GLB with
  one triangle deleted **FAIL** (exit 1, exactly 3 boundary edges, 1 loop).
- `verify` (in the build): outside envelope surface 0.14 mm; past analytic
  halfAcross 0.63 mm (= envelope's own chord, 0.66 mm); above parapet 0.03 mm;
  into opening 0.18 mm; road bed 0.0 mm; coping top within 1 mm of the
  collider on 92.6 % of 3,659 samples (the rest are block-joint grooves);
  flipped faces 0 (12 relaxed during the build).
- 1 draw call (today 5). GLB 1.64 MB (no tangents).
- Renders: `art/renders/bridge-shell/{new,old}-{arch,flank,iso,close,deck}.png`
  and `{new,old}-uv-{iso,close,deck}.png`.

## Control (today's seed-5 bridge, main 0ef33c53) — RED, as it must be

`bridge_shell_check.py` on `bridge-0.obj` (all drawn meshes joined, welded at
0.5 mm): **FAIL** — 4 parts (`shell`, `wallTop`, `archRing`, `coping`), **148
pieces**, **453 boundary edges in 32 loops**, **171 edges with >2 faces**, 96
wire edges, 94 inconsistently wound edges, no volume (open). 9469 triangles.

## Design note: how one Blender-authored bridge serves 16 parks

**Choice: Blender builds every park's bridges from exported crossing data, and
the results are committed** (one `.glb` per park, ~1–3 bridges each; the 16
parks are solved at build time and checked in, so the set is finite and known).
Not a canonical model deformed along the spine in TS.

Why not deform a canonical model: every bridge has its own ramp lengths
(14–22 m), hump, lean (the planet tilts world `y` across the bridge — seed 5
leans 0.53 m across its 4 m width) and parapet taper. Masonry has level courses
cut against a sloping coping and a ring of voussoirs whose count is fixed by
the arch; a deformed mesh would stretch stones up to ~1.5× along and bend the
courses with the hump. Getting that right means assembling a kit of pieces at
runtime — which is exactly today's intersecting-solids bridge.

- **Continuous UVs**: authored on the bridge's real geometry, metric (one UV
  unit = a fixed number of metres everywhere), so density never varies and no
  deformation stretches them. Seams go where stone has a joint or an arris
  anyway (a stone's grain does not cross its own joint), and wrap continuously
  over the coping (outer face → top → inner face share one unrolled `v`).
- **Colliders stay one-owner**: the game keeps every number a child stands on
  or bumps into. The exporter asks the *built* bridge (`heightAt`,
  `soffitYAt`, the drawn parapet line, the colliders themselves); Blender only
  consumes those numbers and carves relief **inward** of that envelope, so the
  colliders (which already stop at the envelope) still match the drawn mesh.
  The exported skeleton's hash is stamped into the `.glb`; a cheap check in
  `pnpm run check` recomputes the skeleton from the park and goes red if a
  committed bridge is stale (CI cannot run Blender, but it can refuse a stale
  asset). Phase 2 moves the skeleton itself into `bridges.ts` (one function the
  game and the exporter both call) instead of the exporter re-asking the built
  park.
- **Cost**: Blender in the loop only when a park is re-solved or a bridge rule
  changes (parks are checked in and validated, not re-solved — 13 Nov ruling).
  A full rebuild is a scripted headless run. Runtime: **one draw call per
  bridge** (today: 5), one shared tiling texture pair (albedo grain + normal,
  512² — ART_DIRECTION's tiling-map budget) for all bridges; per-stone tone in
  vertex colours. Each park loads only its own bridges' `.glb`.

## Design note: #813, #814, `KNOWN_FAILURES.bridgeWedge` (phase 2)

Numbers measured on seed 5's bridge (`bridge-146.0`): the springing is
**2.32–2.53 m** over the ground at the abutment face (`KID_HEIGHT` 2.12);
the soffit is **3.94–4.09 m** over the ground at the fence line (|along|
2.19); her jump apex is `JUMP_SPEED²/2g` = **1.28 m**; the fence is ~0.67 m
tall, its outer face at `FENCE_OFFSET + FENCE_HALF_THICKNESS` = 2.18 m.

- **#813 (wedge slot)**: the slot is the 1.0 m between the fence's outer face
  (2.18) and the abutment face (`ARCH_SPAN_HALF` 3.2), under a 3.2 m arch that
  cannot narrow without a flatter arch (rejected 29 Aug) or a higher deck (no
  slope budget). So the **tunnel walls come in to the fence line, as part of
  the one shell**: from the ground to the springing the tunnel's side wall
  stands on the fence line (parallel to the *rail*, not square to the path, so
  oblique crossings close too — their slot is a 0.73–1.23 m wedge today); at
  the springing it steps back on an impost ledge to the arch's own springing
  at 3.2. The ledge is 2.3 m up, beyond any jump (1.28 m), so it is
  unreachable; there is no slot to wedge in. The fence ends at the bridge's
  flanks instead of running through (no fence posts against masonry); the
  wall is the fence under the bridge. **A visible change and a blocker under
  the bridge — Jim's call (engine-solids ruling: ask before any blocker).**
- **#814 (5 m push through the vault slices)**: with the walls on the fence
  line her disc can never be beyond |along| 2.18 − 0.62 = 1.56 under the
  bridge, where the soffit over her whole disc is ≥ 3.94 m up against a jumping
  head of 2.12 + 1.28 = 3.40 m. She can never touch the vault, so the slice
  chain cannot start. That is a *geometric* guarantee and gets an invariant in
  `test/procgen/invariants.ts` across all 16 parks: min over every bridge of
  (soffit over any reachable disc) − (floor + `KID_HEIGHT` +
  `JUMP_APEX_HEIGHT`) > 0, with the margin printed. The vault slices become one
  box per abutment mass plus the soffit as a ceiling, rather than a staircase
  of 0.2 m boxes whose descending bases hand her from one to the next.
- **`KNOWN_FAILURES.bridgeWedge`** (`scripts/check-solids.mts`, seed 5,
  (23.0, −3.35, −31.6) — this very bridge, 2.5 m along from its crown, in the
  slot): phase 2 **deletes** the entry and runs clause 4 on seed 5; it must
  come back clean with no exemption. Not moved, not re-owned.
