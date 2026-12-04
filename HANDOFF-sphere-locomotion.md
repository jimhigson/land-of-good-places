# Handoff: locomotion on the sphere, re-ported (supersedes #621)

**Model: Opus 5.5.** A replacement runs the same model.
**Branch** `eng/sphere-locomotion-2`, from `origin/main` b4b8b4be.
**Worktree** `.claude/worktrees/sphere-locomotion-2`. Node 26:
`export PATH=$HOME/.local/share/fnm/node-versions/v26.14.0/installation/bin:$PATH`.
Baselines run in a detached worktree `.claude/worktrees/sphere-base` (main
b4b8b4be); copy a check script in, run it, delete it. Remove that worktree at the end.

Jim approved re-porting #621 on 4 Dec 2026, for #832 (leaning colliders need
her airborne motion to follow the local up). #621's branch is
`eng/sphere-locomotion`. This is a re-port, not a merge.

## Coordination

- #832 engineer `a949256f305b678e5`. Slice 3 (collider kinds) is theirs, not mine.
- #820 (`fix/bridge-abutment-slot`, `a44b39a2ce66c340a`): carry guard in
  `resolveMovement` (one resolve per frame), `riseUnder` gains `radius` and uses
  `ceilingOver`. Rebase when it merges; keep the pre-rise feet as the ceiling section.
- #826 MERGED to main (6c92ac0d) — `Player.resolveMove`. REBASED onto it: resolveMove
  takes `from` (in flight: previousPosition.y) and sets resolvedFeet post-resolve.
- PR **#842** (draft). Mutation worktree `.claude/worktrees/sphere-mut` (detached; remove at end).

## Design (final)

One owner: `src/entities/movement/gravity.ts` (altitudeAbove, riseInColumn,
flightSideways, radialTravel, chartStep, realStep; `UpField`, `FLAT_UP`).
Used by Player, NpcCharacter, SimPlayer.

- **A frame already in flight does its vertical work before its one resolve**:
  gravity/thrust, then `rise` = `riseInColumn(v·dt)` with `riseUnder` reading
  the ceiling section at the pre-rise feet; its sideways half (`flightSideways`
  = up.xz × radial travel) goes into the frame's single resolve with the walk,
  with `deltaY` = the rise (#834). The carry (#643) keeps her radius over the
  sideways move, so the two land exactly on P + up·d. NOT up.y·d (gains d·cos²θ).
- **Take-off frame** rises after its resolve (jump on the frame pressed); its
  sideways half is held for the next step (`heldSideways`).
- **A fall stops at the surface it began the frame over** (`fallStoppedAt`,
  b80f4806): ground = last frame's `groundHeight` (Player/Sim), NPC's
  `flightGround`; take-off-frame rise uses this frame's `groundY`. Removes the
  landing's column clamp beside a leaning face: 12 fps downhill wedge
  0.1475 -> 0.0000. Asked by the #832 engineer (MAX_FRAME_DELTA = 1/12 is reachable).
- **Landing** onto a surface higher than the one begun over still overshoots
  and gives back the overshoot's sideways part via held.
- **In flight the ground is sampled from the frame-start feet, carried**
  (`previousPosition.y`): with the fall before the step, sampling from post-fall
  y missed a deck she fell past (deck-fallthrough down 0.9 at 15 fps). This is
  main's semantics exactly (main sampled before its rise).
- Walk: `chartStep` before the resolve, `realStep` on the read-back (less the
  carried sideways). Fall test and hop height use `altitudeAbove`.
- Indoors / flat sim / origin: up is +Y, everything collapses to flat arithmetic.

## Measurements (branch vs main b4b8b4be)

- check:radial-hop: apex 1.2267 m everywhere incl. 157 m and the rim, sideways
  err 0.0000, drift ≤0.0005. Main: apex 0.8616 at 157 m, 1.1095 at the 94 m rim, sideways 0.
- check:walk-metric: worst radial 0.0112, tangential 0.0007. Main: 1.5824x outward at 157 m, 1.07–1.09x at rim.
- check:npc-hop (real NpcCharacter): apex 0.5844 everywhere, sideways exact,
  walk worst 0.0111. Main: apex 0.4101 at 157 m, sideways 0, walk 1.4726x at 157 m.
- check:hop-clearance green, apex 1.2812 still matches MEASURED_HOP_APEX.
- check:wall-tunnelling: hoppable old-integration tunnels 344 -> 0 (rise now
  precedes the step, a real zero); control changed to "hop withheld, every wall
  met on foot". Ordinary movement identical at one sub-step.
- check:deck-fallthrough: origin 1.670 (same as main); hole rows equal to main
  (7/76, 21/163, 36/94 main vs 7/75, 21/163, 36/95). Extended to x0 = -157
  (45.5°) and 127; each off-origin prediction now from the pieces she actually
  walked climbing (chartStep shortens steps; an accelerating step can land
  just under one sub-step: 0.409 m x cos 15.8° = 0.394 m in one piece -> lost at 1.6).

## Status

- [x] gravity.ts owner + unit tests (test/entities/gravity.test.ts, shard 6)
- [x] SimPlayer, Player, NpcCharacter
- [x] check:radial-hop, check:walk-metric, check:npc-hop (red on main, green here), in shard 1
- [x] deck-fallthrough rim run green (ceilings -60/60/-157: 1.400, 127: 1.600, each = prediction)
- [x] rebase onto main (#826 resolveMove)
- [x] mutation table (scratchpad mutate.py, on 036eef77; every one red):

| mutation | red in | numbers |
|---|---|---|
| altitudeAbove -> y - groundY | gravity.test | 1.7179 m read for a 1.2 m radial height at 157 m |
| riseInColumn -> metres | radial-hop, npc-hop, gravity.test | apex 1.1424 at 80 m (-0.0842); NPC 0.4097 at 157 m |
| riseInColumn -> up.y*d | radial-hop, npc-hop, gravity.test | apex 1.0640 at 80 m; NPC 0.2872 at 157 m |
| flightSideways -> 0 | radial-hop, npc-hop, lean test | across 0 (wanted 0.2227 at 40 m); lean push 0.5818 |
| radialTravel unclamped | gravity.test | 0.162 m sideways on a landing put up onto a top (wanted 0) |
| landing give-back removed (sim+NPC) | radial-hop, npc-hop, lean test | drift 0.0163 at 80 m; NPC 0.0285 at 157 m |
| realStep dropped | walk-metric, npc-hop, gravity.test | outward at 157 m covers 0.3366; NPC 0.3907 |
| chartStep divides | walk-metric, npc-hop, gravity.test | outward 1.5539 at 120 m; NPC 2.2023 at 157 m |
| chartStep scales whole step | walk-metric, npc-hop, gravity.test | tangential 0.2431 at 157 m |
| indoor branch dropped (radial up indoors) | gravity.test | lobby altitude 0.377 for 1.5; rise 1.194 for 0.3 |
| flight ground sampled post-rise (Player/Sim) | deck-fallthrough | before the fix: ceiling 0.800, "down a 0.900 deck at 15 fps lost the surface at x=1.51: deck 7.450, sampler 0.121" (origin ramp, x0=0) |
- [x] unit-world #832 clause: test/collision/radialFallBesideLean.test.ts. 60 fps: push <1 mm,
  wedge 0 (< 1 mm asserted). world-y 0.5214 m, held-lag 0.0493 m. Since b80f4806 the
  wedge is asserted < 1 mm at 12 (MAX_FRAME_DELTA), 30, 120 fps; mutation (fallStoppedAt ->
  metres) red: 0.0119 at 60, 0.1475 at 12. Push below 60 fps announced, not asserted:
  0.0331 (12), 0.0081 (30), away from the box, on the longest single frames.
- check:solids clause 12 (jumps under the bridge) measured `y` rise vs radial apex: false
  "capped" at (25.3,-30.5). Fixed to measure radius from take-off (14704fb5).
- Main 6c92ac0d is RED in check:solids (core: station bench march) and solids-park (bridge
  wedge 23.6,-3.44,-31.7; station canopy; station bench step-up) since #792. #841 exempts
  them narrowly (seed 5, own spot within 3 cm). Branch (pre-fall-stop) had the same plus a
  SECOND wedge in the same #820 slot: run-and-jump came down at /spawn?pos=21.5,-3.15,-31.3
  — #820 fills that slot; recheck after rebasing on #820.
- After the fall stop (b80f4806) the 21.5 wedge is gone; a different one appears:
  wall-and-bush slot at (-27.5,-10.05,61.6). REAL ON MAIN TOO (sprint from
  (-23.89,59.81) wedges 0.244 on 6c92ac0d) — main's census never tries that run-up.
  Filed #843. Coordinator's ruling: narrow #841-style exemption `wallBushSqueeze` on
  #842, owned by #843, links #741; do NOT fix placement here. Built and proven on
  sphere-mut (my branch + #841 merged; copy in scratchpad check-solids.843.mts).
  With #841 merged, the five #841 exemptions all match on my branch.
- #841 MERGED (main 8ba10e08). Merged main into the branch (218cf74a; step sets: main 111,
  mine 114, none missing, added radial-hop/walk-metric/npc-hop) and added `wallBushSqueeze`
  to KNOWN_FAILURES (3d335ec4, the file proven on sphere-mut, byte-identical apart from the
  entry's hunks).
- check:flat-primitives: FLAT_UP and the horizon guard marked flat-ok; 3 baseline entries removed.
- [x] frame cost (scratchpad zz-bench.mts, 120 NPCs + SimPlayer, 120 Hz, interleaved x2, nice 15,
  machine loaded): main 103.3/104.5 us/frame, branch (6cccfc51) 142.2/140.6 -> +37 us (+36%),
  0.45% of the 8.3 ms budget.
- [x] #843 exemption proven on sphere-mut (#842 + #841): green with it; entry moved 1 m -> 2 red
  (the wedge, and "did not happen").
- [x] test:procgen on the fall-stop code (c744b118; the main merge touched only check-solids and
  collider-fit-baseline, which it does not read): exit 0, 62 files, 2310 tests passed.
- [x] validate:parks, same code: exit 0, 16 of 16 checked-in parks accepted (1243 s).
- [x] On the fall-stop code: radial-hop, walk-metric, npc-hop, hop-clearance, deck-fallthrough,
  wall-tunnelling, jitter all exit 0. check:solids + solids-park green with #841 + #843 entry.

## STOPPED 4 Dec ~19:50 (Jim: all agents stop for Keeb-Kerb feedback)

**Head 3d335ec4 + this handoff commit. PR #842 is still DRAFT.** Nothing running; no dev
server, no browser was opened.

Where it stands:
- Full `pnpm run check` on 3d335ec4 was STOPPED mid-run: shards 1-2 and shard 3 up to
  check:solids-park passed with 0 failures (log: scratchpad check-full2.log, may be gone).
  `build` not yet run on this head.
- CI on 3d335ec4 was pending (queued behind the fleet); no "Deploy PR preview" comment seen
  for any recent sha yet.
- #820 (bridge slot) still OPEN — not rebased onto it.

Next steps, in order:
1. `git fetch origin && git merge origin/main` (merge, not rebase: the branch is pushed with
   merges now). If #820 has merged: keep riseUnder reading the ceiling at the PRE-RISE feet
   (its new `radius`/`ceilingOver` args), keep #820's carry guard (one resolve per frame —
   the flight's sideways half already rides that one resolve), and re-run bridgeCarry,
   trainUnderVault, slots tests + check:solids-park; #820 must delete `bridgeWedge`.
   Check the chain by parsing scripts (compare step SETS).
2. `pnpm run check`, `pnpm run test:procgen`, `pnpm run build` under `nice -n 15`, one at a
   time; check exit codes (no tail/head pipes).
3. Wait for CI + the PR's "Deploy PR preview" comment (each push cancels in-flight CI; don't
   push needlessly). Load `<preview>/spawn?pos=91,0&facing=90` (rim, 0°) yourself (curl or
   headless) — never construct the URL.
4. PR body: scratchpad pr-body2.md is a draft (fill MUTATION_TABLE from the table above plus
   the row "fallStoppedAt -> metres | lean test | 0.0119 at 60 fps, 0.1475 at 12 fps", and
   RESULTS). Mark ready. Close #621 with a pointer to #842.
5. SendMessage "main": PR #842, sha, newest preview URL + `/spawn?pos=91,0&facing=90`, one
   sentence ("hop at the park's rim: the hop goes up along the ground's own up, and walking
   outward covers the ground it should"), <=5 lines of numbers.
6. Remove worktrees `.claude/worktrees/sphere-base` and `.claude/worktrees/sphere-mut`
   (sphere-mut is detached at a local merge of #841 + the exemption; nothing to keep).
