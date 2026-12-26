# HANDOFF: main green (26 Dec 2026)

Branch `fix/main-green-dec26`, worktree `.claude/worktrees/main-green-dec26`.
(`fix/main-green` and its worktree are older work, left alone.)
Logs of the red run (main b3217b249, through PR 1119): `/tmp/k/red/*.log`.

**A shard stops at its first failure**, so more may be red behind each of these.

| job | check | what it is | state |
|---|---|---|---|
| shard 1 | pow-operator | check right: four `**` in the flume splash and the pet scene | fixed |
| shard 4 | hotel | out of date: frames passed with no input, which the hotel now reads | edited, full check not run yet |
| shard 7 | ground-claims | out of date: the big rides claim ground (#1073) | fixed, passes locally |
| shard 9 | selfie | out of date: `catchWildPetOnce` is now `givePetOnce` (#1107) | edited, not run yet |
| shards 13, 14 | no-midwalk-links | real fault: first fountain splash makes a shader mid-walk | PR 1110's commit cherry-picked, not run here |
| An update keeps her place | update-keeps-place | out of date: imports a module that now needs the resolver (#1005) | edited, not run yet |
| procgen 1 | scatterDecoupling | too slow: solved retired park 10 for a control that never runs | fixed, not timed yet |
| procgen 1 | railRace tests | out of date: read retired park 1 | fixed, pass locally |
| procgen 2 | geo, groundClaims | out of date: numbers of the 220 m planet; it is 272.9 m (#1073) | fixed, pass locally |
| procgen 2 | stepAnywhere | the test's bench, not the game: she starts exactly touching a ball | fixed, passes locally |
| shard 2 | pet-slide | pets jump 0.36-0.39 m in one frame at frame 935 (0.35 allowed) | to look into |
| shard 8 | walking | returning save: still `riding` when keys are pressed | to look into |
| shard 10 | render-budget | park 418 draws / 377; arcade 100014 tris / 99444 | to look into |
| shard 11 | cull-audit | castle deck 0, hotel, library, sky cruiser, slide over | to look into |
| shard 12 | keeb-kerb-pet-browser | invite pressed once, no Keeb-Kerb joined in 240 s | to look into |
| shard 17 | map-indoors | the Library's door is 13.8 m from the gate, too near for a "far pick" | to look into |
| shard 19 | tap-dash | pinned journey no longer routes on the new park 5 | to look into |
| shard 20 | collider-fit | rollercoaster stairs ramp 0.111 m off its drawn top (0.1 allowed) | to look into |
| shards 3, 6, 18 | exits; climb-wave + prebuilt-park; solids-park | out of time at about 26 min | to look into |
