# Modelled mall stalls

Jim, 28 Dec 2026: the seven mall stalls modelled in Sculta instead of run-time
primitives; one shared frame, everything on it made for each stall.

- `art/sculta/mall_stalls.sculta` + `pnpm run sculpt:mall-stalls [stall] [view]` -> `mallStalls.glb`.
- `mallStallStyles.ts` colours, `mallStalls.ts` loader, `modelledStall.ts` which parts make which stall (`PLANS`).
- `kiosk.ts` uses the old primitives for any stall without a plan. Delete them, `stallShape.ts`
  and `MallStall.ts`'s `addUnder` boxes when all seven have one.
- Done: candy floss. **Wait for the coordinator's word before the other six.**
- Triangles, all stalls: 11,174 before, 11,588 with candy floss modelled; draws 111 -> 99.
