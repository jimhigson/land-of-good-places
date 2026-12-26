# HANDOFF: main green (26 Dec 2026)

Branch `fix/main-green-dec26`, worktree `.claude/worktrees/main-green-dec26`.
(`fix/main-green` and its worktree are older work, left alone.)
Logs of the red run (main b3217b249, through PR 1119): `/tmp/k/red/*.log`.

**A shard stops at its first failure**, so more may be red behind each of these.

| job | check | what it is | state |
|---|---|---|---|
| shard 1 | pow-operator | check right: four `**` in the flume splash and the pet scene | fixed |
| shard 4 | hotel | out of date: frames passed with no input, which the hotel now reads | fixed, passes locally (20m45s) |
| shard 7 | ground-claims | out of date: the big rides claim ground (#1073) | fixed, passes locally |
| shard 9 | selfie | out of date: `catchWildPetOnce` is now `givePetOnce` (#1107) | fixed, passes locally |
| shards 13, 14 | no-midwalk-links | real fault: first fountain splash makes a shader mid-walk | PR 1110's commit cherry-picked, not run here |
| An update keeps her place | update-keeps-place | out of date: imports a module that now needs the resolver (#1005) | edited, not run yet |
| procgen 1 | scatterDecoupling | too slow: solved retired park 10 for a control that never runs | fixed, not timed yet |
| procgen 1 | railRace tests | out of date: read retired park 1 | fixed, pass locally |
| procgen 2 | geo, groundClaims | out of date: numbers of the 220 m planet; it is 272.9 m (#1073) | fixed, pass locally |
| procgen 2 | stepAnywhere | the test's bench, not the game: she starts exactly touching a ball | fixed, passes locally |
| shard 2 | pet-slide | **real fault, small**: over the crest near the slide's end the pet's body swings 0.36-0.39 m in one frame (0.12 m either side of it) | not changed: it is seen. Report |
| shard 8 | walking | out of date: the old page saved over the check's patched flags as it closed, so she was back on the bus | fixed, passes locally |
| shard 10 | render-budget | park 418 draws / 377; arcade 100014 tris / 99444 | budgets left alone: triangles are feat/fewer-triangles; **the 418 draws are not triangles** |
| shard 11 | cull-audit | castle deck 0, hotel, library, sky cruiser over on triangles; slide 3 draws / 2 | budgets left alone, same |
| shard 12 | keeb-kerb-pet-browser | out of date: she joins the line only once the card is put away (#1107), and the check waited the other way round | fixed, passes locally |
| shard 17 | map-indoors | out of date since the park moved: the Library's door is 13.8 m from the gate, so the keyring rack is picked there instead | fixed, passes locally |
| shard 19 | tap-dash | out of date: pinned journey no longer routes on the new park 5 | red; looking for a route the hop still bites on |
| shard 20 | collider-fit | the measure, not the game: the ramp over a flight's noses was held to one tread, 0 to a riser off by design. Held to the noses now (`MUTATE=lift-ramp` goes red, 0.203 m); baseline re-taken, only tighter | fixed, passes locally |
| shards 3, 6, 18 | exits; climb-wave + prebuilt-park; solids-park | too slow: the park has 1.54x the ground (#1073) | cap raised 30 to 50 min; splitting 3 and 18 still to do |
