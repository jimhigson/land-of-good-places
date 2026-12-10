# HANDOFF — physics-891-petslide

Branch `feat/physics-891-petslide` off `origin/feat/physics-891` (a595d5c94). Task: `check:pet-slide` red on
seed 3 restart 0 (13 failures) and seed 0 restart 3 (18). Run one park with
`LGP_SOLVE=1 LGP_SEED=3 LGP_PARK_RESTART=0 pnpm run check:pet-slide` (about 6 min, all 10 riders + control).

## Causes (all measured)

1. **Chase lens jump (19 mm/frame², every rider, same frame).** Lens hung off `body.t`, her ragdoll
   *middle's* place on the chute. The middle's along-chute step changes by 18.6 mm/frame² in the frame
   she is knocked on the outside of a bend (ridden frame 669, seed 3); her centre of mass 9.7, her legs 8.6.
   `boom back` second difference was 0 — the boom easing was never the problem.
   Fix: `Building.lensMount` — the lens's own anchor, `ride.distance` eased (two 20 ms stages, speed change capped
   at 14.4 m/s², `easeLensAnchor`), while `rideMount` stays the true seat (slide-rider asserts it against the
   child) and the solve frames her from where she is (`solveChaseEye(..., anchor)`).
   Result: worst 3.5-7.0 mm/frame² on seed 3, seed 0 r3, canonical 5 (was 19.0 / 17.8 / —).
   Simulated on the recorded t series first: half-life 20 ms + cap -> 4.0 mm, mean lag 0.19 m, max 0.29.
2. **Lens aimed off the line (Trilla 32.9°).** The solve bounds the pet's *seat* (feet origin) at 0.75 of the
   half-fov; the drawn centre of a big animal is up-slope and above it. Where the near bound has raised the lens
   (puff: +1.65 m), seat 14° vs drawn centre 29.9° off axis, for tens of frames. Fix: `BODY_CENTRE_REACH = 0.85`,
   a second, looser bound on the drawn centre (`chaseEye.ts`), acting only where it was about to leave the picture.
   Tried first and rejected: aiming at / bounding the drawn centre at 0.75 — passes, but lens +0.7 m higher on
   average (RiPika 2.42 -> 3.10 m) and smallest pet share of frame roughly halves (a visible camera change).
3+4. **Pet not drawn / not in shot (Minty Snake seed 3; Trilla, Keeb-Kerb, Noodle Plush, Minty Snake seed 0 r3).**
   The one companion that rides was `waitingForRoom` (hopped into her backpack for want of room in her line):
   `ParadeMember.updatePop` targets pop 0 while waiting, and `rideSlide` never cleared it, so the animal rode
   every frame hidden (diag: `waiting=true, pop=0` on all 1031 frames). Fix: `rideSlide`'s boarding frame ends the
   wait and pops it in at once (she boards behind a closed iris). `rideSeat` has the same latent condition; not
   touched (scope), noted for whoever owns the ride companions.

## Not mine / still open
- check:slide-rider on seed 0 restart 0 (reported failing by the coordinator).
- Temporary diagnostics in `scripts/lib/petSlide.mts` are marked `DIAG-TEMP` and must NOT be committed
  (`git checkout -- scripts/lib/petSlide.mts`).
