# HANDOFF — #891 reds (feat/physics-891-reds)

Branch off `origin/feat/physics-891` @ 60e223bd. Worktree `.claude/worktrees/physics-891-reds`.
Node 26.14.0 (`fnm use 26.14.0`; `fnm use` with no arg fails on the `26` dotfile). Logs: session scratchpad `reds/`.
Order: 1 exits arrivals, 2 shop counter, 3 station canopy, 4 library, 5 hotel, 6 the rest.

## Findings (as found)
- Station canopy item 3 (read, not yet measured): the failing clause is check:solids-park's "nothing she wears goes
  through a station's canopy"; the lowest place is probably the bench BACK's top (0.66 + 0.22 = 0.88 over the deck), not
  the seat (0.47), which `CANOPY_HEIGHT` derives from.

## Item 1 - check:exits (seed 5, 11 min, 11 problems at 60e223bd; the lead's list of "arrivals inside solids" was stale)
Arrivals are clean: every `arrived at ... out=true`; inside-something walks 34 -> 2 (both pet shoves). Current reds:
- rule (e) stool: FIXED 97329649 (measured across the ground as up leans; red 0.249 m / green 0 m).
- router agreement 1/3088: library cushion-4 top (-597.25, 0.35, -609.25), rule moves 0.25 m. Cause: Physics.clearAt knife-edge:
  a body dropped on a CONVEX HULL (cushion-4 is rounded) rests 7.6 mm off it (cast aimed at 10 mm), `fitsAt` wants >= 9 mm.
  Not mine (clearAt is the nav agent's).
- inside-something (breakfast, (-588.91, 859.61) heading +x; arcade): PET SHOVE THROUGH A WALL. Trace: pushed (0.202, 0.001, 0.247)
  in ONE frame (t=0.13) from Keeb-Kerb overlapping her; she rests flush on the east wall (inner face -588.25, her edge -588.26,
  inside the 1 cm skin) and ends 0.19 m inside it. `CharacterBody.pushOut` -> `castAlong` passes stopAtPenetration=false, so a
  wall already within the target distance (skin) is ignored and the push goes through. Body agent's (CharacterBody).
- "one frame carried her 1.28 m" (park) + off-lattice walks 0.5 m (park (68.20,-17.19,50.95): stall booth + Keeb-Kerb) + corridor
  lift door niche (-610.45, 1119.66): all three pets formed up ON/at her spot (Parade.formUpBehind finds no clear run in a bush
  corner / a lift niche 1.0 m wide), so `pushOut` shoves her 0.7-1.3 m in a frame, or the pets (0.9 m centres) leave a 1.2 m gap
  against her 1.24 m. Parade/body, not arrival spots. Lab: scripts/zz-exits-lab*.mts (scratch, untracked).
- Leave breakfast lobby-a-1 (full-run only; in isolation it passes): pets (Trilla, bunny, kitten) within 5 cm in the café strip.
- Next day pets (lobby, arcade): pets up 5.6-8.8 m from her after the wait: Parade/pets.

## Item 2 - shop counter
Not a floating collider. check-solids clause 9 measured interior rises with `terrain.altitudeAt`, the SPHERE's height, which its doc
says is outdoors-only: counter plank y -5.751 over floor y -6.791 read 0.279/0.235 m, so the 1.04 m plank was classed a 0.28 m
"step" and "stopped her dead" (6 faces). Fixed: `altitudeAt` in check-solids is `y` indoors (isOutdoors). After: 0 counter faces;
control SOLIDS_PROVE=low-step on the mall still stops her at 6 deck-bench faces 0.44 m. The plank's 0.096 m overhang is drawn.

## State
- 97329649 rule (e); altitude fix (next commit).
