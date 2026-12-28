# Modelled mall stalls

Jim, 28 Dec 2026: the seven mall stalls modelled in Sculta instead of run-time
primitives; one shared frame, everything on it made for each stall. No lumps of
the goods as decoration.

- `art/sculta/mall_stalls.sculta` + `pnpm run sculpt:mall-stalls [stall] [view]` -> `mallStalls.glb`.
- `mallStallStyles.ts` colours, `mallStalls.ts` loader, `shops/kiosk.ts` which parts make which stall (`PLANS`).
- All seven done; the old stalls' code (`stallShape.ts`) is gone. Left: the checks, and Jim's word.
- Triangles of all seven with what the goods stand on: about 12,400 before, 13,400 now; draws 111 -> 35.
