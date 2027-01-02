# Architecture

How **Land of Good Places** is put together, and where to add things.

This is a browser game built with [three.js](https://threejs.org) and Vite, in
strict TypeScript with no runtime dependencies beyond three. The whole park is
generated in code — there are no model or image files to load, which is why it
boots instantly.

---

## The shape of it

```
src/
  main.ts            entry point: finds the canvas, builds Game, hides the splash
  Game.ts            owns the frame; wires every system together

  core/              engine-level things that know nothing about the park
    Engine.ts        renderer + scene + resize handling
    Loop.ts          requestAnimationFrame loop, fixed-ish delta, FPS counter
    IsoCamera.ts     orthographic isometric rig at one fixed angle: follow, zoom
    RideCamera.ts    the one first-person look-around, for rides you sit inside
    rideLook.ts      what RideCamera reads: drag-to-turn + keys, one deadzone
    constants.ts     every tuning number in the game
    palette.ts       every colour in the game
    mathUtils.ts     lerp/damp/smoothstep/angles + the seeded Rng
    textures.ts      procedural canvas textures (grass, wood, stone, signs)
    types.ts         FrameContext and the GameSystem interface
    input/           every device, unified behind named actions — see "Input"

  state/             plain observable store: park name, player, clock, money
  world/             the park itself (see below)
  entities/          things that move — currently just the Player
  ui/                DOM overlay (HUD) and the floating name label
```

### The frame

`Game.tick()` runs the same order every frame, and the order is deliberate:

1. **`input.update()`** — snapshot the devices once. Every system then sees
   identical input, and edge queries like `justPressed` behave. Then
   `controls.give()` decides who has them this frame: see "Input".
2. **`player.update()`** — the player moves first, because the camera and the
   sun's shadow frustum both follow wherever they end up.
3. **`camera.update()`** — follows the player, handles zoom.
4. **`world.update()`** — clock, sky, water ripples, fairy lights, signs.
5. **extra systems** registered with `game.addSystem()`.
6. **render** — the sky backdrop pass, then the world on top.

### GameSystem

Anything with per-frame behaviour implements `GameSystem` (`core/types.ts`):

```ts
interface GameSystem {
  readonly name: string;
  update(context: FrameContext): void;
  dispose?(): void;
}
```

`FrameContext` is allocated once and rewritten each frame — systems receive it
fully `readonly`, so nobody can stash it and mutate it later. It carries `dt`,
`elapsed`, `frame`, the `input` snapshot, `playerPosition` and `cameraForward`.

To add a system: build it, expose a `group` if it has geometry, add the group to
the scene, and call `game.addSystem(it)`.

### Input

**Everything she does goes through `core/input/`.** Code asks for what it
needs (use, back, move, zoom, map); the layer turns a keyboard, a controller, a
mouse and fingers into that. Nothing else looks at a key code or a pad button.

- **What there is to ask for** is `GameAction` in `actions.ts`, with one table
  per device beside it.
- **`PlayerControls`** (`PlayerControls.ts`) is what one player asks for this
  frame, and what every reader is handed (`FrameContext.input`, a
  `ControlOwner`): `justPressed`, `isDown`, `moveX`/`moveY` and the rest. The
  things that steer her controls from outside have a narrow interface each:
  `NavigationAssist` (tap-to-walk), `VirtualButtons` (an on-screen button joins
  in with `pressVirtual` or `holdVirtual`), `ControlGate` (`silence`, `swallow`,
  `claimKeys`) and `MouseCapture`.
- **`InputSystem`** is the one that is built: one player's controls. The
  hardware is read once a frame by `devices/` (`KeyboardDevice`, `GamepadHub`,
  `MouseButtons`, together `InputDevices`), which know nothing of players. A
  `ControlSource` under `sources/` is one device given to a player, and writes
  a plain `ControlFrame` (`ControlFrame.ts`: a push, a look, the actions held,
  the zoom's pull); `InputSystem` joins her sources and keeps the edges.
  `new InputSystem()` is one player with everything.
  `new InputSystem({ devices, keyboard: false, mouse: false, gamepad: 1 })` is a
  second player's, on the same devices. A player on another machine is a
  `RemoteSource` handed frames; a check can use a `ScriptedSource`.
- **`machineDevices`** (`devices/machineDevices.ts`) is this machine's one
  `InputDevices`: the screens before the park (`screenLoop.ts`), the screen
  where two players choose their controls and the game's players all read it.
- **Who plays with what** is a `PlaySetup` (`game/setup/playSetup.ts`): one
  player with everything, or two with a `DeviceChoice` each. It is chosen on
  "How many players?" and "Who has what?" (`ui/StartScreen.ts`,
  `ui/DeviceScreen.ts`, run by `game/setup/askPlaySetup.ts` at boot) and read
  from `playSetup()` (`game/setup/chosenPlaySetup.ts`). `controlsOf(choice)`
  is what to hand `new InputSystem` beside the devices.
- **`zoomStep(dt)`** is the one owner of how fast a held zoom goes
  (`HoldZoom.ts`). It answers in natural logs: multiply your zoom by `Math.exp`
  of it. Pass real seconds, not the frame context's `dt`, which is 0 in a pause.
- **`Controls`** decides who has the controls, once a frame. Its owners
  (`Game.controlOwners`: the book, the map, the pet menu and so on) are asked in
  order, most modal first. The first whose `control(input, dt)` returns true has
  them, and everything after it hears nothing. If nobody takes them they are the
  park's: `Game.parkControls`, her walking, and whatever she is riding.
- **The use button** (E, Enter, Y) goes through `world/InteractRouter.ts`, later
  in the frame, because what it means depends on what is selected. An owner that
  wants it adds a claim there.
- **`PointerControls`** turns fingers and the mouse on the canvas into taps,
  drags, pinches and hovers. A pointer acts on what is under it, whoever has the
  controls.

To add something that takes over the controls: implement `ControlOwner`, put it
in `Game.controlOwners` where it belongs in the order, and add its use claim.

To add something **made of buttons** (a shop, a menu, a card): nothing but
`screens.add({ name, root, isOpen, back })` (`core/input/Screens.ts`). A stick,
d-pad or the arrows then move between its buttons, the use button or A presses
the lit one, and B or Escape goes back. Anything that is more than a button (a
colour wheel, one to hold) says how it is worked with `workedBy`.

---

## The world

`world/World.ts` owns the build order, and the order matters: every builder
makes its solid parts in the one shared `Physics` world, so that is constructed
first and handed to each of them.

| File | What it is |
| --- | --- |
| `terrain.ts` | `terrainHeight(x, z)` — the single source of truth for ground height. Everything that sits on the ground calls it. |
| `paths.ts` | Catmull–Rom path ribbons draped over the terrain, plus `isOnPath()` used by scatter placement. |
| `Garden.ts` | The terrain disc, the paths, the pink boundary wall. |
| `Scenery.ts` | Trees, bushes, flowers, wooden hiding walls, stone walls, and the treeline. |
| `Fountain.ts` | The wishing fountain. Animated water, no shader. |
| `FairyLights.ts` | Strings of bulbs on poles around the plaza. |
| `AnchorPlots.ts` | The five reserved building plots and their "coming soon" signs. |
| `building/` | The big building: five decks, six ways between them, the ginormous slide and the ball pit (see below). |
| `Sky.ts` | Full-screen sky backdrop pass: gradient, sun, moon, stars. |
| `DayNight.ts` | The clock. Drives lights, fog, and every Sky uniform. |
| `../physics/` | The physics world (Rapier). `Physics.ts` holds every solid, every moving body and every character's capsule in one world; `solids.ts` makes a collider from a drawn object (a box, a hull, or its own triangles); `CharacterBody.ts` is the character controller: capsule along up, gravity, jump, step up, snap to ground, carried by what she stands on. |

### Three decisions worth knowing about

**The camera is orthographic, and that changes everything.** With parallel
projection there is no perspective convergence and no horizon. Two consequences
are baked into the design:

- *The sky cannot be a dome.* A dome would render as one flat colour and the sun
  would never appear on screen. `Sky.ts` is therefore a screen-space quad drawn
  before the world, with the sun and moon positioned by mapping their compass
  bearing relative to the camera onto the screen's x axis. It is a cheat —
  `cameraForward` is a fixed constant now (see "One camera angle, forever"
  below), so this is simpler than it looks, not a live recompute.
- *Distance moves things up the screen, not toward a horizon.* A point `d` metres
  further away at height `h` lands at `d·sin(pitch) + h·cos(pitch)` up the frame.
  An early build had a ring of distant hills; all that was ever visible was their
  sunken flanks. If you want a horizon, paint it into the Sky shader.

**The park is a diorama on a hilltop.** The camera shows only ~36 metres of
ground depth, so an endless ground plane fills the frame forever and the whole
day/night cycle goes unseen. Instead the terrain is a disc ending at
`TERRAIN_RADIUS`, and `terrainHeight` drops the ground away sharply between
`RIM_START` and `RIM_END` — steeper than the camera pitch, so the slope hides
itself and the horizon appears just above the boundary wall. The cut edge is
masked by the treeline in `Scenery.ts`.

**Fog is measured from the camera, not the player.** The orthographic rig parks
its camera `CAMERA_DISTANCE` back, so `FOG_NEAR`/`FOG_FAR` are expressed as
offsets from that. Setting them as if for a perspective camera puts the entire
park inside the fog and turns the game milky.

### One camera angle, forever

The camera never rotates — GAME_DESIGN.md #16, asked for twice by the family
before it landed. `IsoCamera` sits at one fixed pitch (`CAMERA_PITCH_DEGREES`)
and one fixed compass angle (`CAMERA_YAW_DEGREES`, 45°) for the entire life of
the app. There used to be a 90°-step rotate — Q/R, a shoulder button, two
on-screen turn arrows — and all of it is gone, along with the yaw state and
tweening inside `IsoCamera` that used to drive it.

That collapses what used to be a handful of separately-discovered "make this
face the camera" tricks into one rule, true everywhere: **the camera looks
back down the +X/+Z world diagonal, so anything with a painted front — a
sign, a shop counter, a stall awning, a station nameboard — should turn to
face back down that same diagonal.** Concretely, give it a `rotation.y`
somewhere in the quarter-turn between +Z (0°) and +X (90°), with **45°**
(`CAMERA_YAW_DEGREES` itself) reading dead-on; small variation either side of
that is fine and reads as natural, the way `world/anchors.ts`'s `signYaw`
values (each roughly 35°–55°) or `minigames/stalls.ts`'s per-stall `facing`
values do. Go much outside that arc and the camera sees the blank back of
whatever it is.

One trap worth naming because a builder already fell into it
(`world/FacePaintStall.ts`'s `STALL_FACING`): mirroring a prop's *position*
across the middle of the park does **not** mean mirroring its *facing* too.
The camera direction is one fixed absolute compass bearing, not something
relative to which side of the map a thing stands on — a stall built as the
mirror image of another, sign and all, still has to face the same way
everything else does.

Exempt from all of this: anything with its own dedicated camera — a
mini-game's play view (dodgems, rail racer, the space ferris wheel), and any
future ride camera. Those are separate rigs solving a separate problem and are
untouched by any of the above.

**Drag-to-look-around does not break this rule, and could not** (#419). Dragging
the screen during ordinary play slides the point the camera orbits — a bounded
offset from the character, `IsoCamera`'s `lookOffset` — and leaves the pitch and
the yaw exactly where they have always been. So a sign that faces 45° still
faces the camera when the view has been dragged twelve metres sideways, and
`screenBasis` is untouched: "up the screen" means the same ground direction
whether or not a finger is on the glass. That last part is not a nicety, it is
what keeps the feature on the right side of GAME_DESIGN.md's CONTROL RULE —
a translation cannot become a way to steer, whereas a rotation immediately
could.

### Colours and numbers

Every tunable number lives in `core/constants.ts`; every colour lives in
`core/palette.ts`. Neither imports anything, so any module can depend on them
without creating a cycle. If you find yourself typing a magic number into a
system, it probably belongs in `constants.ts` instead.

The day/night look is a small keyframe table (`SKY_KEYS` in `DayNight.ts`)
interpolated around the clock, rather than a physical sky model — art-directing
"sunset should be *this* orange" is far easier than deriving it. Note that the
sun is only above the horizon between `t = 0.25` and `t = 0.75`, so keys must sit
inside that window or their colours will only ever appear after dark.

### Rendering notes

- Tone mapping is `NeutralToneMapping`, not ACES. ACES desaturates bright colours
  toward white, which is the wrong look for a park made of sweets.
- Shadows are `VSMShadowMap` for genuinely soft edges (`PCFSoftShadowMap` is
  deprecated in current three).
- **Hand-written `ShaderMaterial`s must include `<tonemapping_fragment>` and
  `<colorspace_fragment>`.** Uniform `Color`s are linear and the framebuffer is
  sRGB; skip these and your shader renders dark and the wrong hue. This cost an
  hour on `Sky.ts`.
- Anything that appears many times is an `InstancedMesh`. The park's ~1,200
  trees, bushes and flowers cost a handful of draw calls.
- **Shadow casting is opt-out, not free.** `renderer.info.render.calls` counts
  the shadow pass too, so every caster is drawn twice. Interior fittings, applied
  decoration (windows, balustrades, escalator steps, signs) and anything sitting
  inside a hole are `castShadow = false`; the shell, the roof and the ginormous
  slide still cast, which is all the shadow the eye is looking for.
- Current budget with the building in: about **270 draw calls** indoors,
  **355–430** at default zoom, and **~540 / 400k triangles** in the worst case
  (the middle of the park at maximum zoom-out, with the whole park on screen).
  That runs at **~115 fps at device pixel ratio 2** on an M-series laptop.

### The big building

`world/building/` fills the `building` and `ballPit` anchors. Three ideas carry
the whole thing, and everything else is geometry.

**The floor plan is data, in `building/layout.ts`.** Deck holes, stair and
escalator ramps, doorways, shop-unit positions and the ball pit all live in one
table, in building-local metres with `y = 0` at the ground-floor deck. Geometry
and gameplay both read it, so a wall and the thing you walk on can never drift
apart. The one rule that must not be broken: **every hole in a deck is fully
spanned by a ramp, with solid deck at both ends** — otherwise walking towards the
stairs drops you through the floor.

**"How high is the ground?" is a question, not a constant.** `building/ground.ts`'s
`groundNear` answers it with the highest solid at a point that is within one step
(`BUILDING_STEP_UP`) *above the walker's feet* — a ray down the local up through
the physics world's floors, ramps, steps, bridge decks and terrain
(`Physics.groundBelow`) — which is what makes the same `(x, z)` mean "deck
three" or "the grass" depending on where you came from. `Player.groundSampler`
is set to it in `Building.attachPlayer`. Multi-storey floors, stairs, the lift
and falling through a hole are all consequences of that one rule, and of her
body standing on whatever solid is under her.

A moving floor is a kinematic body that follows its drawn object
(`Physics.movingSolid`): whatever stands on it is carried by its matrix delta.

**The cutaway is per-floor groups.** `BuildingShell` puts each deck in its own
`Group`; `building/floorFade.ts` fades away every floor above the one the player
is standing on, which is the Theme Park doll's-house look. It claims each
material for the first floor that uses one and clones it for the rest, so
builders can share materials freely.

Two consequences worth knowing:

- **`BUILDING_PARAPET` is the whole exterior look.** Low, and the tower reads as
  a grey glass office block; high, and the 38° camera cannot see over the near
  wall into the floor you are standing on.
- **Each castle floor is its own space** (#377/#380), spaced
  `FLOOR_SPACE_SPACING` = **300 m** apart (`floors.ts:64`; the nearest
  colliders of adjacent floors measured 279 m apart), so a shop counter on
  deck two blocks nothing on deck four (measured: 0 of 21250 swept points). The old exemption — "castle props get no collider because
  they would wall off every deck" — is dead, and every prop a child can see
  must be solid, on every floor. Several `src/` comments still reason from the
  dead version (#568); correct them where you meet them.

Riding a slide is scripted: `SlideRide` sweeps a chute along a curve *and* gives
the ride the same curve to drive the player along, so the geometry and the path
a child travels cannot disagree. `Player.beginRide` / `setRidePose` / `endRide`
take input, collision and gravity out of the loop while it happens.

To fit out a shop (build step 4):

```ts
const unit = game.world.building.shops.getGroup('toy');   // origin at the front
unit.add(myToyShop);                                       // of the unit, on its deck
game.world.building.shops.setPlaceholderVisible('toy', false);
```

### Placement is seeded

`Scenery` and `Garden` scatter using `Rng` from `core/mathUtils.ts` with fixed
seeds, so the park is laid out identically on every reload. No wandering trees
between playtests. Change a seed and you get a different park; change the count
and everything downstream of it shifts, so prefer adding a new seeded pass.

---

## Asset interface

Everything visible is currently generated from three.js primitives. This section
defines how to swap in authored models (from the `art/` pipeline) without
touching gameplay code.

### The contract

Every visual thing in the game is **a `THREE.Group` with its origin on the
ground, facing `+Z`, in metres.** That is the whole contract. If a supplied model
satisfies it, it drops in.

| Convention | Rule |
| --- | --- |
| **Units** | Metres. The player character is **1.86 m** tall — use it as the scale reference. |
| **Origin** | At the **feet / base**, centred in X and Z. Not the centre of the bounding box. A prop's origin sits where it meets the ground. |
| **Facing** | Model looks down **+Z** at zero rotation. `Player` sets `group.rotation.y` from `atan2(velocity.x, velocity.z)`, which assumes this. |
| **Up** | +Y. |
| **Ground** | Never bake in a height. Call `terrainHeight(x, z)` from `world/terrain.ts` and set `position.y` from it. |
| **Shadows** | Set `castShadow` and `receiveShadow` on meshes; nothing does it for you. |
| **Materials** | Everything light falls on uses `toonMaterial()` from `src/art/style/materials.ts`, or `groundMaterial()` for lawns, paths, water and glass. What lights itself (bulbs, signs, plot markers) is `toonMaterial(colour, { glow: GLOW })`. The few things that are no surface go through `notToon()`, and `check:all-toon` holds the list. See ART_DIRECTION.md §2. |
| **Colours** | From `core/palette.ts` where one fits. |

### The contract is checked

`pnpm run check:assets` (part of `pnpm run build`) builds every asset the shop
catalogue sells plus every character, hat, pet, balloon and prop, measures the
finished object with `art/style/measure.ts`'s `visibleBounds`, and compares it
against what the `AssetHandle` declares: total height, base at the origin, and
`root.scale` still at 1.

It exists because none of it was checked before, and a height is written by hand
a hundred lines from the geometry that decides it. `art/models/pets.ts` scaled
every pet from a hand-written natural height of 0.52 that was the top of the
*skull* — so the ears were left out of the sum and then scaled up along with
everything else, and the bunny stood 2.12 m tall against a 1.46 m standard for
weeks while a function called `sizeToStandard` reported success.

**A number an author writes down is a claim; a number derived from the built
object is a fact.** Prefer measuring: `visibleTop(root)` is one vertex walk at
construction, and `kid.ts` and `pets.ts` already do it.

Deviations that predate the check are written down in its `KNOWN_DRIFT` table,
which is a ratchet — an asset may not drift further than its recorded figure,
and a new asset gets no allowance. They are recorded, not accepted.

### Swapping the character model

`entities/CharacterModel.ts` is a thin adapter over `art/models/kid.ts`. It
exposes exactly what the animator in `Player.animate()` touches:

```ts
class CharacterModel {
  readonly root: Group;      // position this at the feet
  readonly body: Group;      // bobs, squashes, leans
  readonly head: Group;
  readonly leftArm, rightArm: Group;   // pivots at the shoulders
  readonly leftLeg, rightLeg: Group;   // pivots at the hips
  readonly height: number;             // used to place the name label
  readonly hatAnchor, holdAnchor, backpackAnchor: Group;
  setExpression(name: Expression): void;   // blink / happy / surprised / sad
  setWalkPhase(phase01: number, speed01: number): void;
  setSkinColour, setHairColour, setOutfitColour, setShoeColour(c: number): void;
}
```

**There are no eye meshes.** The face is a canvas texture on a curved patch
(ART_DIRECTION.md §3), so blinking is `setExpression('blink' | 'neutral')` — and
because it swaps a texture and flips `needsUpdate`, callers must only fire it on
a *transition*, never per frame.

An authored replacement must provide the same members. The important detail is
that **arm and leg pivots sit at the joint, not at the limb's centre** — a
rotation on `leftArm` swings the whole arm from the shoulder. If a supplied
model has limbs whose transform origin is at their midpoint, wrap each in an
empty `Group` positioned at the joint and re-parent.

`Player` never reaches past these members, so any model satisfying the interface
can be substituted by changing one line in the `Player` constructor.

### Dropping a build into an anchor plot

The five reserved plots are declared in `world/anchors.ts` (footprint, entrance,
sign text, accent colour) and built by `world/AnchorPlots.ts`. Each gets an empty
`Group` named `anchor:<id>`, positioned at the plot centre **with its origin on
the ground**, so contents are authored around `(0, 0, 0)`:

```ts
const plot = game.world.anchorPlots.getGroup('ferrisWheel');
plot.add(myFerrisWheel);                                  // local space
game.world.anchorPlots.setPlaceholderVisible('ferrisWheel', false);
```

Register anything solid with the shared collision world so the player cannot
walk through it:

```ts
game.world.collision.addCircle(x, z, radius);          // trunks, posts, rides
game.world.collision.addWall(x1, z1, x2, z2, 0.35);    // fences, walls
game.world.collision.addRectangle(cx, cz, hx, hz);     // buildings
```

Collision coordinates are **world space**, not plot-local.

**The contract is: what looks solid is solid, from every approach.** A mesh a
child can see and lean on has a collider that covers it, and the shell has no
gaps except the ones you meant — a door. Nothing infers a collider from a mesh,
so the two are only ever kept together on purpose; and a mesh with a hole in
its collider looks completely correct in code review, on screen and in a
screenshot. It shows up when somebody walks through the wall. See CLAUDE.md,
"Anything that looks solid must be solid".

### Invisible blockers

A solid nobody draws is the exception to "the collider is the drawing"
(`physics.solid`). It is made with `physics.addStatic(desc, what)` and **named
`… (not drawn)`**, which is how the censuses (`scripts/physics/castle.mts`,
`check:solids`) tell it from a drawing. **They are kept few, and this is the
list**: a new one goes in this table in the same commit, with the ruling or the
measurement that justified it, and a check that proves it holds with a control
(the solid taken out, and the check going red).

| solid | where | why it exists |
|---|---|---|
| `park edge (not drawn)` | `world/Garden.ts`, `PARK_EDGE_SOLID` | Holds her in on the edge line all the way round, from under the ground to 30 m. The drawn wall alone left the entrance arch and the places where the railway fence is a stair onto its top (`scripts/physics/edge-walks.mts`). |
| `castle roof guard (not drawn)` | `world/building/Shell.ts`, `addRoofGuard` | A wall over the roof garden's battlement, from the merlons' tops (1.60 m) up to a step over the highest her feet can reach from anything up there (`ROOF_GUARD_TOP`, 9.44 m: the trampoline's full bounce binds, a plain jump from the 0.55 m kerb needs only 2.5 m). **Jim, 9 December 2026** (ruling as relayed to the engineer), of the kerb standing beside the merlons, from which a jump landed on their tops and then off the castle — there is no ground under the roof garden: *an invisible wall above the battlements*, not raising them and not moving the kerb. **Its second piece restores the old roof edge at the slide's gap:** a wall on the plate's edge line (`ROOF_EDGE_Z`), floor to `ROOF_GUARD_TOP`, across the gap (`'castle roof guard, slide gap (not drawn)'`). The gap is a door — the slide boards her by arriving within 1.9 m of its pad — but a strip at its west end lies outside that circle, and walked out of it she fell for ever with no floor and no way back. The old engine's play bounds held her a body's radius inside the floor's edge at every height; this does the same, beyond the pad, so boarding is unchanged. Proof: `check:benches`, the rampart clauses (jumping, and bounces off the trampoline) and the slide-gap clause (14 lanes walked out: all stopped on the plate), each with its control run with the guard, or just its gap piece, taken out. |
| `castle lobby back wall (not drawn)` | `world/building/Building.ts`, `addLobbyBackWall` | Stops her 1.8 m into the facade's lobby while the door has not yet taken her anywhere (`refuseDoor`, `SpaceManager.holdOff`). |
| `arcade room wall (south, not drawn)`, `(east, not drawn)` | `world/arcade/room.ts` | The two walls on the camera's side, left out of the bake so the room can be seen. |
| `<room> ceiling (not drawn)` — `hotel.lobby`, `hotel.breakfast`, `hotel.garden`, `hotel.ocean`, `hotel.corridor`, `hotel.suite`, `the library's reading room`, `the library's secret den`, `the arcade's room`, `the castle's mall`, `the castle's great hall`, `the reptile house's hall` | `world/ceilings.ts`, `addCeiling` — called by `hotel/interior.ts`, `library/room.ts`, `arcade/room.ts`, `building/castleInterior.ts` and `reptileHouse/hall.ts`, each with **its own layout's** footprint, floor and wall top | **Jim, 10 December 2026**, of the hotel corridor, where a jump from between the ears of the RiPika statue (1.84 m; 1.4 m off a 3.0 m wall) took her onto the wall's top and off it onto a ledge she could not leave (88 places, `check:solids` core; 153 wall-top stands): *"why does that room not have a ceiling? I think having a ceiling in all rooms solves this and others (not rendered)"*. One slab over each room (floor plate, walls and lift alcove), not rendered; the camera looks down through it. Its underside is **derived, not typed**: at least `JUMP_APEX_HEIGHT + KID_HEIGHT + JUMP_APEX_HEIGHT + 0.1` over the floor (a jump onto furniture she is meant to use, a jump off it, her hat: 4.78 m), over every wall top and every solid in the room (the physics world is asked whether the slab would be inside anything, and it is lifted: the castle door's frame, the arcade's, the owl's cruise), and **less than `KID_HEIGHT` over the wall tops** so that she has no room to stand on one. A room that cannot meet all of that **throws at build time with the numbers**. Not the castle's roof garden (open air: it keeps its guard, above). Proof: `SOLIDS_PROVE=no-ceilings` takes them out and the corridor's 88-place one-way and 153 wall-top stands come back; with them in, 0 and 0. **The reptile house's hall** is the one slab with two named exceptions, both said in its plan (`reptileHouse/hall.ts`, `addHallCeiling`): it **passes through its three arched ribs** (`CeilingPlan.outOfReach`, by name, with the reason) — their crowns stand 7.12 m, over the 6.22 m the wall rule lets any slab stand (wall 4.2 m + her 2.12 m − a hat's 0.1 m), so a slab that lifted over them would be a place to stand on the wall tops — and it **stands as high as that rule allows** (`CeilingPlan.asHighAsAllowed`) because she walks up Noodle's coils (feet 2.51 m, so her hat after a jump there is 5.91 m, 0.31 m under the slab; a slab at the furniture rule's 4.78 m would be a head-bump in the middle of a jump). The ribs are out of her reach exactly when her hat is under the slab: `check:solids` clause 14 measures her hat from every place the census stood her under each ceiling, **asserted** for a ceiling that passes through a named solid and noted for the rest; `SOLIDS_PROVE=low-ceilings` (every slab 1.5 m lower) turns it red (hat 5.72 m, 1.00 m through). `check:reptile-house` "THE CEILING" measures the rest: one ceiling solid; the slab inside the ribs and nothing else (control: a slab a metre lower names six palms); a wall top is not somewhere (control: with no ceiling she fits on 82 of 82 wall-top places, with it on 0, the real ceiling taken out 82 of 82 again). Seed 5, `SOLIDS_SPACES=reptile`, ceiling in vs `no-ceilings`: the same 5295 places, 5063 home, 37 landings, 765 metre-squares; the hall had no wall-top problem, the ceiling is Jim's every-room ruling. |
| `reptile forecourt edge (not drawn)` | `world/reptileHouse/shell.ts` | A 4 m ring round the forecourt lawn on a park with no plot for the house: over a jump's apex and a step, so no jump clears it. |

**Not a blocker, though it is named like one:** `railway corridor (not drawn)`
(`world/closures.ts`, from `train/fence.ts`) is a *sensor*. It closes the line
for the router and the planner, never for her.

**An invisible blocker must not cost her a place to stand.** It stands where
nothing she is meant to reach is: the roof guard is *over* the merlons, so
nothing below 1.60 m changes, and it steps round the slide's and the lift's
doorways exactly as the parapet does. Measured on seed 5 over a 0.25 m grid of
the roof plate: 68 of 25 576 cells differ with the guard in, every one of them
beyond the merlons' inner face (off the roof), none on it.

### Textures

`core/textures.ts` generates and caches canvas textures by key. Authored image
textures should be added there behind the same cache so nothing is built twice,
and should set `colorSpace = SRGBColorSpace` for colour maps (not for roughness
or normal maps).

---

## Characters and drivers

The park has more than one child in it, and only one of them is you. What makes
that cheap is a split that is worth understanding before adding anything that
moves under its own steam.

**A character is a body with no opinion about where it should go.** It knows how
to accelerate, how to move through the physics world (her `CharacterBody`, or a posed
capsule for the crowd), how to ask a `GroundSampler` where the floor is, and how to drive a walk cycle off distance
travelled. It does not know whether it is being steered by a keyboard, a
behaviour script, or a recording.

**A driver supplies that opinion, one frame at a time**, as a `CharacterIntent`
(`entities/npc/driver.ts`):

```ts
interface CharacterIntent {
  moveX: number; moveZ: number;   // desired direction in WORLD space, 0..RUN_INTENT
  hop: boolean; interact: boolean; // edge-triggered
  lookAt: number | null;           // yaw to face while standing still
  expression: Expression;          // face hint; applied only on a transition
  wave: number;                    // 0..1 blend into the wave pose
}
```

`update(context, intent)` fills in an intent that is allocated once per
character and reused, so a driver never allocates. Implementations must write
**every** field — an NPC stuck mid-wave is always a driver that forgot to clear
`wave`.

The intent is deliberately shaped like a **gamepad snapshot rather than a
position**. That is the whole point:

| Driver | Character | Status |
| --- | --- | --- |
| local input | `entities/Player` | today, reading `InputSystem` directly |
| `WanderDriver` | `entities/npc/NpcCharacter` | today — the park's children |
| remote input, fed from packets | `entities/npc/NpcCharacter` | **a future networked player is not a new kind of character** |
| a recording | `NpcCharacter` | cut-scenes, ghost replays |

A networked player is the same body with a driver that fills the intent in from
the wire. Because both ends then run the *identical* movement and collision
code, a remote child accelerates, turns and bumps into the same wall in the same
place. Sending positions instead is what makes remote characters teleport and
slide.

`Player` predates this and still reads input directly. Converting it to a
`LocalInputDriver` is a small, obvious change and the point at which the two
bodies could merge into one.

### The children

`entities/npc/` is three pieces that barely know about each other:

| File | What it does |
| --- | --- |
| `kidCrowd.ts` | **Draws** them, by instancing a prototype of the same `createKid()` the player wears |
| `NpcCharacter.ts` | **Moves** them, with the player's movement code and collision world |
| `wanderDriver.ts` | **Decides** for them — the only file with anything to say about behaviour |
| `poiGraph.ts` | The waypoint graph they wander |
| `NpcSystem.ts` | Owns the crowd, spawns twelve children and two pets, ticks them |

**They walk a waypoint graph, not a steering behaviour.** There is no navmesh,
and a dozen children homing on the fountain across a park full of tree trunks
produces exactly what you would expect. Waypoints are authored to follow the
real path network in `world/paths.ts`; **edges are not authored**. Every
candidate pair is walked at build time and kept only if a character of NPC width
fits along the whole straight line, so a child cannot path through a wall, and
planting a tree across a shortcut removes the shortcut. That validation is why
`NpcSystem` is constructed last in `World` — it needs the finished collision
world.

**They are drawn by reading a prototype, never by re-authoring one.** A kid is
about twenty-five little meshes; twelve of them drawn the ordinary way is three
hundred draw calls. `InstancedCrowd` builds one throwaway kid, walks it, and
gives every *part* one `InstancedMesh` holding that part for every member. Each
member gets a **skeleton** — a mirror of the hierarchy made of empty
`Object3D`s — which you animate exactly as you would animate the real model;
`commit()` copies each proxy's world matrix into its instance slot.

The payoff is that the crowd inherits whatever the model file produces. Retune
the kid's proportions and the crowd picks it up on the next reload, because
nothing in `InstancedCrowd` knows what a kid *is*. Per-child colour comes from
`instanceColor` against one shared toon material, and the roles are discovered
by building the prototype with sentinel colours and seeing which materials come
back red, green or blue.

Three consequences worth knowing:

- **Colours are set at spawn, not per frame** — there is one material for the
  whole crowd, so a per-child colour change means rewriting an instance colour.
- **Instanced meshes are not frustum-culled.** An `InstancedMesh`'s bounding
  sphere is computed from where its instances *were*, and these walk about;
  culling against a stale sphere makes children blink out at the screen edge.
- **Only the three bulkiest parts cast shadows.** Every caster is drawn twice,
  and a child's shadow is a head and a body — nobody looks at the ground for
  their hair bobbles. The parts are chosen by bounding radius rather than by
  name, so a retune still picks whatever is now doing the silhouette's work.

Budget: **40 draw calls and ~310k triangles** for twelve children and two pets,
with no measurable frame-time cost on an M-series laptop. The triangle count is
the number to watch on a phone — the fix, if it bites, is packing visible
members to the front of the instance buffer and lowering `InstancedMesh.count`,
which is the only way to stop the GPU shading instances nobody can see.

---

## Adding things — quick recipes

**A new piece of scenery.** Build it in `world/`, take the `Physics` world in the
constructor if it is solid, and make its solids from what it draws (`physics.solid`), expose a `group`, add it in `World`'s constructor. If
it animates, implement `GameSystem` and call its `update` from `World.update`.

**A new input action.** Add it to `core/input/actions.ts` with its keys and
gamepad buttons; `input.isDown('name')` and `input.justPressed('name')` then work
everywhere. Don't read `KeyboardEvent` anywhere else.

**A new HUD element.** Add it in `ui/Hud.ts`. The HUD is a *subscriber* — it
reacts to `gameStore` and never reaches into game systems. Per-frame values too
noisy for the store (the clock face, FPS) are pushed in via setters.

**New persistent state.** Add it to `state/types.ts` and a setter in
`state/store.ts`. The store notifies subscribers; it has no dependency on three.

---

## Known follow-ups

- Sunset is dim on horizontal surfaces — physically right (the sun is grazing)
  but the grass could use an art-directed cheat.
- `dist/assets/index.js` is ~610 kB (159 kB gzipped), essentially all three.js.
  Worth code-splitting only if load time becomes a complaint.
- The children stay in the garden and on the building's ground floor. Stairs,
  the lift, the trampoline and the slides are all driven by `Building` against
  `Player` specifically, so letting an NPC ride one means generalising those
  hooks to any character — worth doing, and deliberately not done in the same
  change as introducing the NPCs.
- `Player` still reads `InputSystem` directly rather than through a
  `LocalInputDriver`; see "Characters and drivers".
- NPC tuning numbers (walk speed, spawn count, wave range) live in
  `entities/npc/` rather than in `core/constants.ts`, to keep a parallel branch
  out of a shared file. They should move.
