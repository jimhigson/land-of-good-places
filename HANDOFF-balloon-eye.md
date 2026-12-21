# HANDOFF: the balloon's first-person eye (part 2 of the /balloon job)

Branch `fix/balloon-eye-above-rim`, from main. Separate from #1014, as the coordinator asked.

The spec comes from the coordinator, 21 Dec, relaying Jim's 19 Dec ask:
- first person, with a see-through basket;
- the eye raised above the rim and pitched down;
- the envelope overhead;
- the camera sweep in kept;
- no part of the basket fills the screen;
- no clipping;
- works in portrait and landscape;
- any existing look-around kept.

## Done

- `src/world/balloon/eye.ts` is the one owner of the eye's pose and lens.
  - Pose: 0.9 m above the rim, leant 0.6 m forward of her spot.
  - Lens: fov 62, startPitch -0.36, pitchMin -0.95, pitchMax 1.1.
- BalloonRide mounts the RideCamera there with that lens. Look-around is unchanged.
- The sweep ends at the camera's own world pose. Game hides her within CRUISER_HIDE_HER_WITHIN.
- `test/balloonEye.test.ts` raycasts the real model through a 24-column grid, in portrait (390x844) and landscape (844x390).
  - Control: the old eye (her eye height, pitch -0.16) is 33% basket in portrait.
  - Now: 8% portrait / 0% landscape at rest; 42% / 29% looking fully down. Looking up, the envelope is 47% / 25%.
  - Clearance to every part of the balloon is 0.48 m.
- `diag-balloon`'s "eye left her" bound now comes from eye.ts. It was a hand-set 2.2 m, and the new eye is 2.15 m from her feet.

## Open sides (Jim, 21 Dec: "make the sides more open, and only the woven latice on the floor")

- The basket is now posts plus top rail, and a woven floor: a two-layer lattice inside an extruded frame.
- The collider is unchanged: the hull of the basket, the same box.
- The test's side-panel rays: 0/117 blocked on every side. Proved red on main's model: 47/117 on the front.
- The eye's control is now her feet on the floor (54%). The old eye over the open sides measures only 15%.

## Still to do

- Run diag-balloon (under the lock).
- Screenshots of boarding, mid-climb and at height, in portrait and landscape: local build first, then the PR preview.
- PR #1017 is open. Send screenshots from its preview at /balloon: `scratch/eyeshots.mjs <previewUrl> <out> portrait|landscape`.
