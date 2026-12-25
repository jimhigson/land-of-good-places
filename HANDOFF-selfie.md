# Selfie (#1072)

- `src/selfie/Selfie.ts` (lazy chunk): the park paused, camera round to her face, pets posed for the drawing only (`pose`/`unpose`), photo drawn by `Game.picture` at 2048x1536 behind the flash, brightened by how dark her face measures against her own skin colour.
- `PhotoPrint.ts`: Save and Skip. `savePhoto.ts`: a download, or Apple's sheet in a home-screen web app on iPhone/iPad, where downloads fail (WebKit 275288, 290847).
- Button in `Hud.mountSelfiePill`; P and LB; `/selfie?pos=x,z&facing=deg`.
- `check:selfie` (served, shard 9), `test/selfie`. `SELFIE_BREAK=crowd|leave|anywhere` turn it red.
- The button is there only while `Game.selfieMayStart()` is true (not asleep, in a lift, on a ride, at the claw). The press is read in `Game.parkControls`, not in a curtain game. Other children close by are weighed in `frameUp` by `inTheWay`.
- Not tried on a real iPhone or iPad.
