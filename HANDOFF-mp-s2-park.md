# HANDOFF: two players, the open park's reactions and small actions

Branch `mp/s2-park`, from `origin/mp/s2-seam` at `bff94b6a2`. 1 Jan 2027.
Part of `HANDOFF-multiplayer.md` and built on `HANDOFF-mp-s2-seam.md`: read
both first. The model is the session's own, chosen by the workflow that
started it: ask the session, it is not written here. Pushed after every
commit. No pull request: the integrator merges it.

Jim's words this answers: *"all dynamics that apply specifically to p1 are
wrong and need to be addressed"* and *"both players should be able to do
everything in their split."*

The area: the crowd, flowers, balls and kicking, snowballs, soft bushes, the
fountain, the axolotl and inviting pets, the pets menu, the weather show,
footprints, the Keeb house, what she carries, balloons, and the train
stopping for her.

## Every interaction and reaction in the area, and where it stands

| thing | was | now |
|---|---|---|
| **Crowd: steps aside** from her personal space (`NpcSystem.stepAside`) | player one | every child (`asideFrom`, once a player) |
| **Crowd: waves, copies her hop, chats to her, giggles** (`DriverContext.playerPosition / playerHopped / playerStationaryFor / playerWearingHat`) | player one's, from `FrameContext` | each child of the crowd is told of **whichever player is nearest her** (`NpcSystem.noticed`, `noticedBy`) |
| **Crowd: who is walking about** for a planned walk to pass (`tellVisitors`) | player one | every child |
| **Crowd: fliers keep over / never land on her** (`Outings.player`) | player one | the nearest player in the park |
| **Crowd: names and speech bubbles** up near the camera | player one's camera | the nearest few to **each** child's camera; a bubble is up where the camera of the child it is said to is looking |
| **Crowd lives, is stepped, is not frozen** for a child | already every child (`mp/s1-views`) | unchanged |
| **Flowers**: pick, smell, wear | already every child (seam) | unchanged |
| **Ball pit: kick** | already every child (seam) | unchanged |
| **Ball pit: balls run and are heard** near her (`fromHer`, `soundHits`) | player one | the nearest child (`BallPit.players`) |
| **Ball pit: the secret** for emptying it | player one's store | hers who kicked last (`onEmptied(by)`) |
| **Snowballs**: pick up snow, throw, be thrown at, be hit and smile, start the fight, the secret | player one | every child (`Snowballs.hers`, `handsOf(by)`, `mayScoopFor / mayThrowFor / scoop / throwIt(by)`); a child throws at either player in reach; a throw is aimed at the other player too |
| **SnowPrompt** chips | player one (`Game`) | a child after her has her own from `Snowballs.interactZones(by)` (`everyone`), offered through `parkZones` |
| **Soft bushes**: give way, slow her | already every child (seam) | unchanged |
| **Soft bushes: rustle, leaves thrown up** | player one | each child for herself (`SoftBushes.rustles`); a pet's thump is as loud as the nearest child hears it |
| **Fountain: wading** at the fountain's pace, beaming, splashes | player one | every child (`Fountain.wadeFor`, state per child) |
| **Axolotl**: there while she has none, swims on her side, hello, "Invite to join" | player one | there while **any** child has none; offered to whoever has none; joins whoever asked (`everyone`) |
| **Wild pets** (castle roof, arcade): mind her, look at her, "Invite to join" | player one | mind whichever child is nearest (`othersXZ`, from `FrameContext.players`); join whoever asked (`everyone`) |
| **The scene of asking a pet** (#1085) | player one (`Game.invites`) | a child after her has her own scene in her own half (`session/sessionInvites.ts`) |
| **PetPrompt** ("... return!") | already every child (seam) | unchanged |
| **Pets menu** (B / R3, top left) | player one (`Game.petMenu`) | a child after her has her own, in her half, over her own backpack (`session/sessionPets.ts`) |
| **Weather: umbrella up in the rain**, rain parts round her | player one | every child; a second child's is a plain one, after the crowd's (the rainbow one stays player one's); her pets part the rain too |
| **Footprints in snow** | her: every child (`mp/s1-views`); pets: player one's | every child's pets |
| **Keeb house**: he comes out for her; her own Keeb-Kerb asks her in | player one | whichever child is nearest his door; any child's own Keeb-Kerb |
| **What she carries** (`CarriedItem`) | player one (`Shopping`) | a child after her is seen carrying what her own character carries (`session/heldThing.ts`) |
| **Balloons on strings** (`HeldBalloons`), worn flower, hat, jet pack, keyring | already every child (`mp/w2-sessions`) | unchanged |
| **Train stops for her and her pets on the line** | already every child (seam) | unchanged |
| **Benches / seats in the open park** | there is no sit action in the park: the crowd's children sit, a player does not | nothing to convert |

## What was built (names, files)

- `entities/npc/NpcSystem.ts`: `attachPlayers(players)`; `noticed: Noticed[]`
  (one entry a player: `position`, `last`, `hopped`, `stationaryFor`,
  `wearingHat`), `noticeEverybody(context)`, `noticedBy(at)`,
  `playerInGarden(near?)`, `asideFrom(player)`, `rankNames(focus)`,
  `cameraNearest(at)`. Player one's entry is what `FrameContext` says of her,
  exactly as before. `Outings.player(near?)`.
- `world/Fountain.ts`: `attachPlayers`, `wade` loops, `wadeFor(player, state, dt)`.
- `world/snowballs/Snowballs.ts`: `attachPlayers`, `interactZones(by?)`,
  `mayScoopFor(by?)`, `mayThrowFor(by?)`, `scoop(by?)`, `throwIt(by?)`,
  `Person.actor`, `Person.plays`. The getters `mayScoop` / `mayThrow` and
  `player` still mean player one. `world/SnowPrompt.ts`: `new SnowPrompt(player
  | () => Player, snowballs, by?)`.
- `state/secrets.ts`: `discoverSecret(id, store = gameStore)`.
- `world/petInvite/invites.ts`: `askedBy(guest, by)` (a child after player
  one: her own scene if she has one, else hers at once), `invitesFor(index,
  ask | null)`, `InviteStage.store?`.
- `world/building/WildPets.ts`: `interactZones(by?)`, `ask(one, by?)`,
  `nearTo(x, z)`, `WildOne.offeredOther`. `world/fountainAxolotlHome.ts`:
  `attachPlayers`, `interactZones(by?)`, `everybodyHasOne()`.
- `world/building/BallPit.ts`: `players`, `kick(feet, forward, hers, by)`,
  `onEmptied(by)`, `nearestEar(at)`. `Building.attachPlayers` hands it the list.
- `world/weather/show.ts`: `attachPlayers`, `holderFor(player)`, one more
  umbrella of room. `world/SoftBushes.ts`: `rustles`. `world/Footprints.ts`:
  `update(player, players, otherParades)`. `world/keebHouse/host.ts`:
  `attachPlayers`, `anothers()`.
- `game/session/heldThing.ts` (`HeldThing`), `sessionPets.ts`
  (`SessionPetMenu`, on `PlayerSession.pets`), `sessionInvites.ts`
  (`SessionInvites`, on `PlayerSession.invites`, made in `seatInPark`).
  `PlayerSession.readControls` asks her pets menu and swallows her presses
  during her scene; `follow()` gives her camera the scene's focus.
  `ui/PetMenu.ts`: `PetMenuDeps.store?`.

### Edits outside the area's own files, exactly

- `world/players/parkZones.ts`: **seam gap**, one entry, `world.snowballs`
  (a second child's snow prompt had nowhere to be offered from). Its own commit.
- `world/World.ts`: one argument added to `this.footprints.update(parkAt,
  players, this.otherParades)`. No new line (2,175 still).
- `world/building/Building.ts`: `wildPets.interactZones(by)`; the kick hands
  on who kicked; `attachPlayers`; the secret's store.
- `game/hud/PlayerHalves.ts`: one line, `session.pets?.mount(hud)`.
- `game/session/PlayerSession.ts`, `parkWalks.ts`: her held thing, pets menu
  and invite scene.
- `Game.ts`, `main.ts`, `interact.ts`, `Selection.ts`, `SessionActions.ts`,
  `parkHosts.ts`: untouched.

## Decisions taken, say so if they are wrong

- **A child of the crowd reacts to the nearest player**, not to both. If the
  other walks closer mid-chat the chat is hers from then (it usually ends:
  she is not standing still).
- **The axolotl is in the water while any child has none.** A child who has
  hers is not offered it; after one asks it another swims in for the other.
- **A second child's umbrella is a plain one**: there is one rainbow cloth.
- **Her invite scene splits the screen** while it plays, however close the
  two stand (a camera claim on her own follow camera), so the other child's
  picture is never taken down to the pet.
- **The scene's bubble is one more label**, not the only one on the page
  (player one's scene hides every other label; hers would hide player one's).
- A wild pet's "near enough to be offered" is remembered once for player one
  and once for everybody after her: right for two players, shared by a third.

## Watched (M4 MacBook Pro, headless Chromium on Metal, park 5, dev server)

`/spawn?pos=0,0&seed=5&players=2&p2=keyboard` (+`&weather=snowy`), 1280x720.
Scripts in `/private/tmp/claude-501/s/436451223254/scratchpad/s2park/`
(`snow.mjs`, `one.mjs`, `pets.mjs`, `invite.mjs`, `invite1.mjs`, `crowd.mjs`).

- **Snow, player two** (60 m from player one, split): chip "Pick up snow"
  with an **E** keycap in her half; E: the snow is in her hand, player one's
  is empty; chip "Throw"; E: one in the air.
- **Fountain, player two**: speed 0.6 and beaming in the water, player one 1.
- **Axolotl, player two**: chip "Invite to join"; E: the scene plays in her
  half (ask, out, home), the screen splits for it and joins again after; her
  store has it, her line has it, player one's has not; another is in the
  water for player one; she walks again after.
- **Pets menu, player two**: two roof pets asked, put in her backpack: a paw
  button at the top of her half with **B**; B opens it, S moves down, E
  brings the kitten out, she stands still while it is open and walks after.
- **Crowd, player two** (60 m from player one): a child walked up and said
  "Want to race to the fountain?" within seconds, bubble up in her half at
  its proper size, names up near her.
- **Player one with two players** (`p2=pad1`): E picks up snow, E throws;
  0.6 in the fountain; exactly one snow zone each.
- **One player** `/spawn?pos=0,60&seed=5&weather=snowy`: as before: one
  chip, E picks up, E throws, 0.6 in the fountain, the axolotl's scene plays
  full screen; `noticed` has one entry, 25 umbrella holders (24 + her), no
  pane, no session pets menu.

Frame times were not measured: every new loop is one turn with one player
and nothing new is built for her but one more umbrella's worth of room in two
instanced meshes.

## Checks run

Exit 0 at the last commit: `tsc --noEmit`, `typecheck:test`,
`check:cycle-tdz`, `check:hot-path-churn`, and the others listed at the end
of this file under "Checks, as run".

New test: `test/multiplayer/parkForEach.test.ts` (9, the real park headless
in the snow with two real players; shard 2 of `test/procgenShards.ts`). Each
clause seen red by taking it out of the source; the messages are beside each.

## Found on the way, not touched

- **`test/snowballs/snowballs.test.ts` "has a child hit off the snow go to
  some and throw from there" fails on `origin/mp/s2-seam` too** (run with
  this branch's sources put back to the base's: the same failure). Not ours.
- In **one shared picture**, when both children have the same thing selected
  (the axolotl, or both stood on the same spot of snow), only one of the two
  chips is drawn; the other child's press still works.
- `views.split` stayed false for a second or two after a child was put 60 m
  away by a teleport.
- A pet's picture on a second child's pets menu is the paw: the pictures are
  made for player one's companions only (`companionThings`, `Game`).
- In a half, the invite scene's picture is composed for the half's shape and
  the child can be cut by its edge.

## Still player one's (this area, precisely)

- **The key ring stand** (`world/KeychainShop.ts`): not offered to a second
  child. It is a stall looked into (`StallView`: the game's one camera shot,
  shared with the chip stall and face paint) and it wears and collects into
  `gameStore`. It needs `StallView` given `claimCamera` first.
- **A pet asked at a shop's counter** (`building/shops`, the mall's stalls)
  is player one's: `askedBy` is there for it, the counters do not call it.
- **The arcade's wild Keeb-Kerb** is offered to a second child only while
  player one is in the arcade (`parkZones`: `world.arcade.playerIsInside`).
  `WildPets` itself serves her.
- **Two scenes at once**: the crowd and the wild pets keep off one scene's
  floor at a time (`NpcSystem.keepOffStage` is one slot). If both children
  ask a pet in the same seconds, the second scene's floor replaces the
  first's, and the first to end gives it back for both. Nobody is stuck.
- **Player one's invite scene** does not keep a second child's pets off its
  floor, nor look round the second child (`Game.ts`'s `InviteStage`).
- **A second child's name stays up** over her during her own invite scene.
- **The fireworks' crowd in the rain** (`WeatherShow.shelter`): only player
  one's umbrella is among the audience's.
- **`/snowballs`** (`Snowballs.requestStand`) and **`/axolotl`** and the Keeb
  house's `requestStand`: deep links, player one.
- **`Snowballs.hitsOnHer`** counts player one's hits only (a check reads it).
- **A pinned child of the crowd with a player's name is left out of the park
  for player one's name only** (`NpcSystem`'s constructor reads `gameStore`).
- **The ball pit's far-away levels** (`BallPit.chooseFor(camera)`) are chosen
  by whichever camera draws: not looked at here.
- **`HeldThing` is not rebound** when a second child's model is rebuilt
  (there is no wardrobe for her yet).
- **Crowd laughs and rustles are not panned or attenuated per child**: there
  is one pair of speakers; each is as loud as the nearest child hears it.
- Tree climbing, the selfie, the map, the Cute-o-dex, rides, stalls, doors'
  extras: other tracks.

## Checks, as run

Exit 0 at the last commit: `pnpm exec tsc --noEmit`, `pnpm run
typecheck:test`, `pnpm exec vitest run test/input test/ui test/setup
test/multiplayer test/store test/entities` (91 files, 927 tests),
`check:cycle-tdz`, `check:hot-path-churn`, `check:labels` (50 s),
`check:umbrella` (11 s), `check:umbrella-arm` (21 s), `check:ball-pit`
(21 s), `check:speech-bubbles` (33 s).

**Red, and red on the base the same way** (each run again with
`src/entities/npc` put back to `origin/mp/s2-seam`'s, and the two outputs
compared): `check:npc-separation` ("closest approach was 5.08 m ... this run
never actually tested stepping aside", the same 5.080 m at 12.33 s both
ways) and `check:path-passing` ("meeting on a path stops them 2.49 s a
meeting", the last twelve lines identical both ways). That the numbers are
the same to the millimetre is also the evidence that one player's crowd
walks exactly as it did. `test/snowballs` has the one failure noted above,
the base's too.

**Not run**: the full `check`, `check:exits`, `check:hotel`, `test:procgen`,
`check:soft-bushes` (25 minutes; it calls `softBushes.update(DT, player,
[])`, which is unchanged for one player), `check:invite-pets` (it opens its
own browser against a server on 5841: player one's scene was watched to its
end by hand instead, one player), `check:crowd`'s other parts,
`check:pets-in-bushes`, `check:npc-sim-lod`.

**Not watched**: a roof pet's scene for a second child standing on the roof
(the scene was watched at the fountain; a roof pet was asked from the park
only, by script); two umbrellas in real rain; the Keeb house's host coming
out for a second child; the ball pit heard by a second child; a second
child's carried toy (no save of hers carried one).
