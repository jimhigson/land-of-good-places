# Better outlines (branch `feat/better-outlines`)

Lab: `outline-samples.html` (`?items=&techs=now,weld,screen,crease,full,join,post&far=200`), page code in `art/samples/outlineLab.ts`; technique in `src/art/style/inkLine.ts`.

Found: hulls split at hard edges (split normals); hulls draw no line on edges facing the camera; most parts have no line at all (stall 7 of 60, kid 9 of 21, floss 1 of 5); width follows mesh.scale.

Chosen: baked, one draw per part, no screen buffers: joined-up hull + sharp-edge ribbons + lines where parts meet, width held between limits on screen.
