# Her wardrobe looks like one

Branch `feat/real-wardrobe`, on `feat/new-shirts` (#1270).

- Case, door and hangers: `art/sculta/wardrobe.sculta`; `pnpm run sculpt:wardrobe` paints them and stands the game's own clothes in (`scripts/lib/wardrobeFill.mts`) into `wardrobe.glb`. Sizes: `src/art/models/wardrobePlan.ts`. Pictures: `wardrobeSheet.ts`.
- Three draws (inside, two doors), about 19,400 triangles. Run the script again when a hat, shoe, bag or skirt changes.
- Doors: `src/world/hotel/wardrobeDoors.ts`. Open pose is a static solid (her route map sees it), shut and turning pose a moving one (it does not).
- Seen in WebKit at 390x844 and 844x390: every tab, walking in, Escape, the button, let go in the middle, reduced motion. The view never comes nearer a door than 2.8 m.
- Drawn a frame, before and after: `/wardrobe` 246 to 204 draws, 41,000 to 78,000 triangles; her bedroom 312 to 246 draws, 25,000 to 63,000 (each thing is drawn twice a frame). Drawing the scene took the same 5 ms and 4 ms.
- `check:hotel` probe 35 has a section on the doors; red with `CHECK_HOTEL_PROVE=wardrobe-doors`.
- The shelf shows hats in their own colours; `feat/hat-colours` lets her colour some, and the shelf does not follow that.
- After "All done!" `src/ui/StepOut.ts` walks her out to `SUITE_WARDROBE_STAND` in 1.5 s, her pet beside her; let go in the middle, she is put there at once. `check:hotel` walks her off it in eight directions; red with `CHECK_HOTEL_PROVE=wardrobe-leave`.
- A door's solid for the pose it is not in is made with `solidPart(..., { off: true })`, so nothing ever stands on it before the first settle.
- Two of the shirts are football kits (red and white, green and white hoops). No club is named.
- The new flower crown is on `feat/hat-colours` (#1285): whichever of the two merges second runs `pnpm run sculpt:wardrobe` again.
