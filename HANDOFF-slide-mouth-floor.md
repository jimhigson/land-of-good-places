# HANDOFF: slide mouth at the pit floor + kick anywhere (feat/slide-mouth-floor)

Cut from feat/ballpit-deep @ 97e3e4c (#918, must not change). Own PR vs main.

## Asks (coordinator, 14 Dec)
1. Jim: "the slide should end at ground level, equal to the height of the ball
   pit floor, so walking up it doesn't need a jump onto it first". Pit floor wins
   (0.55 m under the grass). Change the chute's run-out, not the pit. Landing on
   16 parks x 60/120 fps as now. Re-solve only a rejected park, ask first.
   Proof: walk up from the pit floor on parks 2, 5, 9, no jump; red on old mouth;
   invariant. Sheets: walk onto slide; park 2 landing every 0.1 s (prod build).
2. Jim: "should be able to kick balls no matter where they are". Same fan, keyed
   on balls near her feet; stray counts; tidy-up stays; don't steal the button.
   check:ball-pit part 4. Sheet every 0.1 s, red first.

## Done
- bc2bc399c check:ball-pit part 4 (red on old kick, park 2).
- b11f49c9b kick anywhere: BallPit.inFront/kickable ungated; chip selectRank -1.
  Green park 2.

## Findings
- Old mouth: trough floor 1.27 m over the pit floor (0.72 over the grass at the
  middle) on park 2; all 16 parks 0.71-0.76 over the grass = 1.26-1.31 over floor.
- Park files store the chute's points: changing solve.ts's MOUTH_ALTITUDE would
  need all 16 re-solved. So the run-out is applied as a view over the plan.
- Rim crossing is 1.0-2.75 m back from the old mouth; room ahead to the landing
  limit (13 m + PLAYER_RADIUS) lets the mouth move ~0.25-1.9 m further in:
  about 3.0 m of run from the rim's outer edge to the new mouth on every park.
