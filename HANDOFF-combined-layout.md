# HANDOFF — combined layout (#930 + #932 + #933 + #935 + #944)

Branch `feat/combined-layout`, worktree `.claude/worktrees/combined-layout`.
Goal: the four approved park-layout PRs plus multilevel-paths on main together,
all 16 parks re-solved once, CI green. Do not merge it; the Overseer does.

## Done
- Merged (`--no-ff`): multilevel-paths b87cf1a3c, rail-race-station 3022521e6,
  sky-cruiser-station 5fe629566, ferris-booth 5abcf361e, spooky-house-model 2fef3d8c8.
- `check` step set identical to main's after every merge (no branch adds a step).
- Conflict decisions:
  - Both station branches drop a booth: neither `railRacer` nor `skyCruiser`
    is a stall any more (stalls.ts, stallPlacement.ts, boothFootprint.ts,
    interact.ts verbs). `LAYOUT_VERSION` 8 (7 rail race, 8 sky cruiser + spooky).
  - stalls.ts: ferris's `StallDefinition.prop` / `StallProp.stand` and the
    spooky house's `BoothProp` + door band combined in `boothPropFor`.
  - Lazy models: cruiser car + station and ferris kiosk all in `loadGame`,
    `LAZY_MODULES` and `eagerInteriors.mts`.
  - ASSET_MANIFEST: spooky house renumbered #49 -> #53.
  - invariants.ts: both new invariants kept; Rail Race's riser imported as
    `RAIL_RACE_STATION_RISER` (clashed with the cruiser's `STATION_RISER`).
- tsc + typecheck:test green on 1d75140d6.

## Next
- Re-solve all 16: `LGP_SOLVE_ALL=1` is required with `--force` and no LGP_SEEDS.
  Log: scratchpad `combined/solve.log`.
- Draft PR, CI, fix reds (boot-chunk budget likely: spooky house model is in the boot set).
