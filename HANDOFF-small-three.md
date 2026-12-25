# HANDOFF small-three (issue #1044), branch feat/small-three

1. Cute-o-dex item up front: DONE (commit 3e78bf3). DexReveal gets a `view` mode (RevealItem.view);
   CuteODex.view(id) on tap / pressChosen of a found thing; Game.ts routes A to use while viewing.
2. Axolotl film secret `secret.axolotlFilm`: DONE. Film 102.75 s. TvShow.takeFinished/seekToEnd,
   SuiteTv discovers it; model via Secret.model 'axolotl' in dexShelfModels. Test link /hotel-tv?filmEnd=8.
   secrets.md updated (9 secrets).
3. Ride look with a pad: measuring. Harness in scratchpad small-three/rides2.mjs (finds RideCamera
   instances via window.game.world, reads heading). Plan: add left stick to src/core/rideLook.ts.
