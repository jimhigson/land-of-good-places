# Main green, 30 Dec 2026

Branch `fix/main-green-30-dec`. Finished; nothing in progress. Causes, fixes and proofs are in the PR text.

Left as they are, on Jim's word (30 Dec: finish what is in progress only):

- shard 9, `check:book-reader`: the long book's licence page on sideways phones, 45% and 44% of the least letter size against "more than 45%".
- shard 25, `check:mouse-hover`: the sauces' button jumps 63 px at 390x844 as her box sways into its row (`ActionChips.holdStill`).
- shard 19, `check:log-flume`: pets catch on the seams of the channel's triangles. `physics.solid(mesh, 'smooth', …)` in `flume/channel.ts` stops them leaving the fall, but she then slides at 17.4 m/s, over the check's 17.
- shard 14, `check:pet-personality`: hotel lobby, scene 8: the floor takes 5.03 s to clear, 3 at most, on every run. The rainbow snake is held up at the edge by two resting pets, then picks a spot across the floor and walks back over it (`petWander.ts`). Limiting its way over the floor to 2.4 m cleared that scene and left scene 3 at 3.20 s; taken out again.
- shard 19, `check:rail-race`: #1190.
